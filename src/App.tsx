import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ReactFlow,
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  addEdge,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type Edge,
} from "@xyflow/react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open, save } from "@tauri-apps/plugin-dialog";
import {
  Plus,
  Maximize2,
  Compass,
  FolderOpen,
  Save,
  Copy,
  Check,
  Archive,
  Radio,
  Sparkles,
  Sun,
  Moon,
  PanelLeft,
} from "lucide-react";
import { ModuleNode } from "./components/ModuleNode";
import { NodeInspector } from "./components/NodeInspector";
import {
  RecentProjectsSidebar,
  type RecentProject,
} from "./components/RecentProjectsSidebar";
import {
  STATUS_ORDER,
  buildAiPromptForNode,
  buildAiPromptForProject,
  computeNextStepIds,
  deserializeDevMap,
  makeEdgeStyle,
  serializeDevMap,
  type ChecklistItem,
  type ModuleFlowNode,
  type NodeStatus,
} from "./types/devmap";

const RECENT_STORAGE_KEY = "devmap_recent_projects_v1";
const THEME_STORAGE_KEY = "devmap_theme_v1";

function loadRecentProjects(): RecentProject[] {
  try {
    const raw = localStorage.getItem(RECENT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

const STARTER_NODES: ModuleFlowNode[] = [
  {
    id: "node-1",
    type: "module",
    position: { x: 100, y: 190 },
    data: {
      label: "1. 明确项目目标与边界",
      description: "已完成需求梳理与技术选型，确定核心功能范围。",
      status: "done",
      checklist: [
        { id: "c1", text: "确定 MVP 核心功能", done: true },
        { id: "c2", text: "确认技术栈与存储方案", done: true },
      ],
      isExperiment: false,
      archived: false,
    },
  },
  {
    id: "node-2",
    type: "module",
    position: { x: 440, y: 150 },
    data: {
      label: "2. 开发核心主线模块",
      description: "前置已完成，系统已自动为你高亮为「推荐下一步」。",
      status: "todo",
      checklist: [
        { id: "c3", text: "搭建基础结构", done: false },
        { id: "c4", text: "验证核心交互", done: false },
      ],
      isExperiment: false,
      archived: false,
    },
  },
  {
    id: "node-3",
    type: "module",
    position: { x: 780, y: 190 },
    data: {
      label: "3. 打包并发布到 GitHub",
      description: "完善 README 使用说明，打包轻量 Windows 安装程序。",
      status: "todo",
      checklist: [],
      isExperiment: false,
      archived: false,
    },
  },
  {
    id: "exp-1",
    type: "module",
    position: { x: 460, y: 370 },
    data: {
      label: "想法试错：探索新交互动画",
      description: "虚线代表实验分支，试成了可一键转正，试废了可折叠归档。",
      status: "in_progress",
      checklist: [],
      isExperiment: true,
      archived: false,
    },
  },
];

const STARTER_EDGES: Edge[] = [
  {
    id: "e-1-2",
    source: "node-1",
    target: "node-2",
    ...makeEdgeStyle(false),
  },
  {
    id: "e-2-3",
    source: "node-2",
    target: "node-3",
    ...makeEdgeStyle(false),
  },
  {
    id: "e-2-exp1",
    source: "node-2",
    target: "exp-1",
    ...makeEdgeStyle(true),
  },
];

export default function App() {
  const { fitView } = useReactFlow();
  const nextIdRef = useRef(4);
  const skipAutoSaveRef = useRef(false);

  const [isDark, setIsDark] = useState<boolean>(() => {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    return saved ? saved === "dark" : true;
  });

  const [recentProjects, setRecentProjects] =
    useState<RecentProject[]>(loadRecentProjects);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [projectName, setProjectName] = useState("我的示例项目");
  const [projectSummary, setProjectSummary] = useState(
    "点击右上角「保存」生成 devmap.json，即可复制路径发给 AI 协同开发"
  );
  const [editingProjectName, setEditingProjectName] = useState(false);

  const [currentFilePath, setCurrentFilePath] = useState<string | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [copiedAi, setCopiedAi] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [nodes, setNodes, onNodesChange] =
    useNodesState<ModuleFlowNode>(STARTER_NODES);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(STARTER_EDGES);

  // Sync dark class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle("dark", isDark);
    localStorage.setItem(THEME_STORAGE_KEY, isDark ? "dark" : "light");
  }, [isDark]);

  const recordRecentProject = useCallback((name: string, path: string) => {
    setRecentProjects((prev) => {
      const filtered = prev.filter((p) => p.path !== path);
      const next: RecentProject[] = [
        { name, path, lastOpenedAt: new Date().toISOString() },
        ...filtered,
      ].slice(0, 15);
      localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  const handleRemoveRecent = useCallback((path: string) => {
    setRecentProjects((prev) => {
      const next = prev.filter((p) => p.path !== path);
      localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2600);
  }, []);

  const markDirty = useCallback(() => {
    setIsDirty(true);
  }, []);

  const handleRename = useCallback(
    (id: string, newLabel: string) => {
      setNodes((nds) =>
        nds.map((node) =>
          node.id === id
            ? { ...node, data: { ...node.data, label: newLabel } }
            : node
        )
      );
      markDirty();
    },
    [setNodes, markDirty]
  );

  const handleDelete = useCallback(
    (id: string) => {
      setNodes((nds) => nds.filter((node) => node.id !== id));
      setEdges((eds) =>
        eds.filter((edge) => edge.source !== id && edge.target !== id)
      );
      setSelectedNodeId((curr) => (curr === id ? null : curr));
      markDirty();
    },
    [setNodes, setEdges, markDirty]
  );

  const handleCycleStatus = useCallback(
    (id: string) => {
      setNodes((nds) =>
        nds.map((node) => {
          if (node.id !== id) return node;
          const idx = STATUS_ORDER.indexOf(node.data.status);
          const nextStatus = STATUS_ORDER[(idx + 1) % STATUS_ORDER.length];
          return { ...node, data: { ...node.data, status: nextStatus } };
        })
      );
      markDirty();
    },
    [setNodes, markDirty]
  );

  const handleUpdateNode = useCallback(
    (
      id: string,
      patch: Partial<{
        label: string;
        description: string;
        status: NodeStatus;
        checklist: ChecklistItem[];
        isExperiment: boolean;
        archived: boolean;
      }>
    ) => {
      setNodes((nds) =>
        nds.map((node) =>
          node.id === id ? { ...node, data: { ...node.data, ...patch } } : node
        )
      );
      markDirty();
    },
    [setNodes, markDirty]
  );

  const handleBranchExperiment = useCallback(
    (sourceId: string) => {
      const sourceNode = nodes.find((n) => n.id === sourceId);
      const expId = `exp-${Date.now().toString(36).slice(-4)}`;
      const baseX = sourceNode ? sourceNode.position.x + 60 : 360;
      const baseY = sourceNode ? sourceNode.position.y + 190 : 360;

      const expNode: ModuleFlowNode = {
        id: expId,
        type: "module",
        position: { x: baseX, y: baseY },
        data: {
          label: "新实验想法",
          description: "从主线拉出的独立试错分支，不会影响主线进度。",
          status: "in_progress",
          checklist: [],
          isExperiment: true,
          archived: false,
        },
      };

      const expEdge: Edge = {
        id: `e-${sourceId}-${expId}`,
        source: sourceId,
        target: expId,
        ...makeEdgeStyle(true),
      };

      setNodes((nds) => [...nds, expNode]);
      setEdges((eds) => [...eds, expEdge]);
      setSelectedNodeId(expId);
      markDirty();
      showToast("已拉出虚线实验分支，大胆试错吧！");
    },
    [nodes, setNodes, setEdges, markDirty, showToast]
  );

  const handlePromoteExperiment = useCallback(
    (id: string) => {
      setNodes((nds) =>
        nds.map((node) =>
          node.id === id
            ? {
                ...node,
                data: { ...node.data, isExperiment: false, archived: false },
              }
            : node
        )
      );
      setEdges((eds) =>
        eds.map((edge) =>
          edge.target === id || edge.source === id
            ? { ...edge, ...makeEdgeStyle(false) }
            : edge
        )
      );
      markDirty();
      showToast("实验分支已转正为主线模块！");
    },
    [setNodes, setEdges, markDirty, showToast]
  );

  const nextStepIds = useMemo(
    () => computeNextStepIds(nodes, edges),
    [nodes, edges]
  );

  const archivedCount = useMemo(
    () => nodes.filter((n) => n.data.archived).length,
    [nodes]
  );

  const visibleNodes = useMemo(() => {
    return nodes
      .filter((n) => showArchived || !n.data.archived)
      .map((node) => ({
        ...node,
        data: {
          ...node.data,
          isNextStep: nextStepIds.has(node.id),
          onRename: handleRename,
          onDelete: handleDelete,
          onBranchExperiment: handleBranchExperiment,
          onCycleStatus: handleCycleStatus,
        },
      }));
  }, [
    nodes,
    showArchived,
    nextStepIds,
    handleRename,
    handleDelete,
    handleBranchExperiment,
    handleCycleStatus,
  ]);

  const visibleNodeIdSet = useMemo(
    () => new Set(visibleNodes.map((n) => n.id)),
    [visibleNodes]
  );

  const visibleEdges = useMemo(
    () =>
      edges.filter(
        (e) => visibleNodeIdSet.has(e.source) && visibleNodeIdSet.has(e.target)
      ),
    [edges, visibleNodeIdSet]
  );

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) ?? null,
    [nodes, selectedNodeId]
  );

  const nodeTypes = useMemo(() => ({ module: ModuleNode }), []);

  const onConnect = useCallback(
    (connection: Connection) => {
      const targetNode = nodes.find((n) => n.id === connection.target);
      const isExp = Boolean(targetNode?.data.isExperiment);
      setEdges((eds) =>
        addEdge(
          {
            ...connection,
            ...makeEdgeStyle(isExp),
          },
          eds
        )
      );
      markDirty();
    },
    [nodes, setEdges, markDirty]
  );

  const handleAddNode = useCallback(() => {
    const idx = nextIdRef.current++;
    const offset = ((idx - 4) % 6) * 32;
    const newId = `node-${Date.now().toString(36).slice(-4)}`;
    const newNode: ModuleFlowNode = {
      id: newId,
      type: "module",
      position: { x: 320 + offset, y: 260 + offset },
      data: {
        label: `新模块 ${idx}`,
        description: "",
        status: "todo",
        checklist: [],
        isExperiment: false,
        archived: false,
      },
    };
    setNodes((nds) => [...nds, newNode]);
    setSelectedNodeId(newId);
    markDirty();
  }, [setNodes, markDirty]);

  const startWatching = useCallback(async (filePath: string) => {
    try {
      await invoke("watch_map_file", { path: filePath });
    } catch (err) {
      console.error("watch_map_file error:", err);
    }
  }, []);

  const loadFromPath = useCallback(
    async (filePath: string) => {
      try {
        const raw = await invoke<string>("read_map_file", { path: filePath });
        const loaded = deserializeDevMap(raw);

        skipAutoSaveRef.current = true;
        setCurrentFilePath(filePath);
        setProjectName(loaded.projectName);
        setProjectSummary(loaded.projectSummary);
        setNodes(loaded.nodes);
        setEdges(loaded.edges);
        setSelectedNodeId(null);
        setIsDirty(false);
        setSidebarOpen(false);
        recordRecentProject(loaded.projectName, filePath);
        await startWatching(filePath);

        setTimeout(() => {
          skipAutoSaveRef.current = false;
          fitView({ padding: 0.25, duration: 300 });
        }, 80);

        showToast(`已打开「${loaded.projectName}」并开启实时热监听`);
      } catch (err) {
        showToast(`打开失败：${String(err)}`);
      }
    },
    [setNodes, setEdges, recordRecentProject, startWatching, fitView, showToast]
  );

  const writeToPath = useCallback(
    async (filePath: string, silent = false) => {
      const payload = serializeDevMap(projectName, projectSummary, nodes, edges);
      const content = JSON.stringify(payload, null, 2);
      await invoke("write_map_file", { path: filePath, content });
      setIsDirty(false);
      recordRecentProject(projectName, filePath);
      if (!silent) {
        showToast("已保存到本地 JSON 蓝图");
      }
    },
    [
      projectName,
      projectSummary,
      nodes,
      edges,
      recordRecentProject,
      showToast,
    ]
  );

  const handleSave = useCallback(
    async (forceSaveAs = false) => {
      try {
        let targetPath = forceSaveAs ? null : currentFilePath;
        if (!targetPath) {
          const picked = await save({
            title: "保存 DevMap 项目蓝图",
            defaultPath: "devmap.json",
            filters: [{ name: "DevMap JSON", extensions: ["json"] }],
          });
          if (!picked) return;
          targetPath = picked;
          setCurrentFilePath(targetPath);
          await writeToPath(targetPath);
          await startWatching(targetPath);
        } else {
          await writeToPath(targetPath);
        }
      } catch (err) {
        showToast(`保存失败：${String(err)}`);
      }
    },
    [currentFilePath, writeToPath, startWatching, showToast]
  );

  const handleOpenFile = useCallback(async () => {
    const picked = await open({
      title: "打开 DevMap 项目蓝图 (devmap.json)",
      multiple: false,
      filters: [{ name: "DevMap JSON", extensions: ["json"] }],
    });
    if (!picked || Array.isArray(picked)) return;
    await loadFromPath(picked);
  }, [loadFromPath]);

  const handleNewBlankProject = useCallback(async () => {
    try {
      await invoke("unwatch_map_file");
    } catch {
      // ignore
    }
    skipAutoSaveRef.current = true;
    setCurrentFilePath(null);
    setProjectName("未命名新项目");
    setProjectSummary("");
    setNodes([
      {
        id: "node-1",
        type: "module",
        position: { x: 260, y: 220 },
        data: {
          label: "1. 项目起点模块",
          description: "双击改名，或点击右上角「新建模块」继续扩展你的蓝图。",
          status: "todo",
          checklist: [],
          isExperiment: false,
          archived: false,
        },
      },
    ]);
    setEdges([]);
    setSelectedNodeId(null);
    setIsDirty(false);
    setSidebarOpen(false);
    setTimeout(() => {
      skipAutoSaveRef.current = false;
      fitView({ padding: 0.35, duration: 250 });
    }, 60);
    showToast("已创建空白项目蓝图，记得点击「保存」生成 devmap.json");
  }, [setNodes, setEdges, fitView, showToast]);

  useEffect(() => {
    const unlistenPromise = listen<{ path: string; content: string }>(
      "devmap-file-changed",
      (event) => {
        try {
          const loaded = deserializeDevMap(event.payload.content);
          skipAutoSaveRef.current = true;
          setProjectName(loaded.projectName);
          setProjectSummary(loaded.projectSummary);
          setNodes(loaded.nodes);
          setEdges(loaded.edges);
          setIsDirty(false);
          setTimeout(() => {
            skipAutoSaveRef.current = false;
          }, 120);
          showToast("检测到外部 AI / 编辑器更新，画布已自动同步！");
        } catch (err) {
          console.warn("外部 JSON 暂未写完或格式无效:", err);
        }
      }
    );

    return () => {
      unlistenPromise.then((unlisten) => unlisten());
    };
  }, [setNodes, setEdges, showToast]);

  useEffect(() => {
    if (!currentFilePath || !isDirty || skipAutoSaveRef.current) return;
    const timer = setTimeout(() => {
      writeToPath(currentFilePath, true).catch((err) =>
        console.error("自动保存失败:", err)
      );
    }, 650);
    return () => clearTimeout(timer);
  }, [currentFilePath, isDirty, writeToPath]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        handleSave(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleSave]);

  const handleCopyProjectForAi = useCallback(async () => {
    if (!currentFilePath) {
      showToast("先点击「保存」生成本地 devmap.json，AI 就能直接读取啦！");
      await handleSave(false);
      return;
    }
    const prompt = buildAiPromptForProject(
      currentFilePath,
      projectName,
      nodes,
      nextStepIds
    );
    await navigator.clipboard.writeText(prompt);
    setCopiedAi(true);
    showToast("已复制文件链接与 AI 协作指令，直接发给 AI 即可开干！");
    setTimeout(() => setCopiedAi(false), 2000);
  }, [currentFilePath, projectName, nodes, nextStepIds, handleSave, showToast]);

  const handleCopyNodeForAi = useCallback(
    async (node: ModuleFlowNode) => {
      const incomingLabels = edges
        .filter((e) => e.target === node.id)
        .map((e) => nodes.find((n) => n.id === e.source)?.data.label)
        .filter((x): x is string => Boolean(x));
      const outgoingLabels = edges
        .filter((e) => e.source === node.id)
        .map((e) => nodes.find((n) => n.id === e.target)?.data.label)
        .filter((x): x is string => Boolean(x));

      const prompt = buildAiPromptForNode(
        currentFilePath,
        projectName,
        node,
        incomingLabels,
        outgoingLabels
      );
      await navigator.clipboard.writeText(prompt);
      showToast(`已复制模块「${node.data.label}」给 AI`);
    },
    [currentFilePath, projectName, nodes, edges, showToast]
  );

  const mainNodes = nodes.filter((n) => !n.data.archived && !n.data.isExperiment);
  const doneMainCount = mainNodes.filter((n) => n.data.status === "done").length;

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#F6F8FC] dark:bg-[#0B0D12]">
      {/* Floating Top Bar */}
      <header className="pointer-events-none absolute top-4 left-4 right-4 z-20 flex items-center justify-between gap-3">
        {/* Left: Sidebar toggle + Project Identity */}
        <div className="pointer-events-auto flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white/92 px-3 py-2 shadow-lg backdrop-blur-md dark:border-[#23293B] dark:bg-[#121621]/92 dark:shadow-xl">
          <button
            type="button"
            title="切换最近打开的项目列表"
            onClick={() => setSidebarOpen((v) => !v)}
            className={`rounded-lg p-2 transition ${
              sidebarOpen
                ? "bg-indigo-500/15 text-indigo-600 dark:text-indigo-400"
                : "text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-white"
            }`}
          >
            <PanelLeft className="h-4 w-4" />
          </button>

          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-400">
            <Compass className="h-4.5 w-4.5" />
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              {editingProjectName ? (
                <input
                  autoFocus
                  value={projectName}
                  onChange={(e) => {
                    setProjectName(e.target.value);
                    markDirty();
                  }}
                  onBlur={() => setEditingProjectName(false)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") setEditingProjectName(false);
                  }}
                  className="w-40 rounded border border-indigo-500 bg-slate-50 px-1.5 py-0.5 text-sm font-semibold text-slate-900 outline-none dark:bg-[#0B0D12] dark:text-white"
                />
              ) : (
                <h1
                  onDoubleClick={() => setEditingProjectName(true)}
                  title="双击修改项目名称"
                  className="cursor-text truncate text-sm font-semibold text-slate-800 dark:text-slate-100"
                >
                  {projectName}
                </h1>
              )}

              <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                进度 {doneMainCount}/{mainNodes.length}
              </span>

              {currentFilePath && (
                <span
                  title={`正在实时监听：${currentFilePath}`}
                  className="inline-flex items-center gap-1 rounded-md bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-medium text-sky-700 dark:text-sky-300"
                >
                  <Radio className="h-2.5 w-2.5 animate-pulse" />
                  热监听中
                </span>
              )}
            </div>
            <p className="max-w-[320px] truncate text-[11px] text-slate-500 dark:text-slate-400">
              {currentFilePath
                ? currentFilePath
                : "未绑定本地文件 · 点击「保存」创建 devmap.json"}
            </p>
          </div>
        </div>

        {/* Right: Primary Actions */}
        <div className="pointer-events-auto flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white/92 p-1.5 shadow-lg backdrop-blur-md dark:border-[#23293B] dark:bg-[#121621]/92 dark:shadow-xl">
          <button
            type="button"
            onClick={handleAddNode}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-500 px-3 py-1.5 text-xs font-medium text-white shadow-sm transition hover:bg-indigo-400 active:scale-[0.98]"
          >
            <Plus className="h-3.5 w-3.5" />
            新建模块
          </button>

          <div className="mx-0.5 h-5 w-px bg-slate-200 dark:bg-[#23293B]" />

          <button
            type="button"
            onClick={handleOpenFile}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/5 dark:hover:text-white"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            打开
          </button>

          <button
            type="button"
            onClick={() => handleSave(false)}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/5 dark:hover:text-white"
          >
            <Save className="h-3.5 w-3.5" />
            {isDirty ? "保存*" : "保存"}
          </button>

          <button
            type="button"
            onClick={handleCopyProjectForAi}
            title="复制 devmap.json 文件链接与项目上下文，直接发给反重力 / ChatGPT / DSH"
            className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/35 bg-indigo-50 px-2.5 py-1.5 text-xs font-medium text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-500/40 dark:bg-indigo-500/15 dark:text-indigo-200 dark:hover:bg-indigo-500/25"
          >
            {copiedAi ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-500 dark:text-emerald-400" />
                已复制给 AI
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                发给 AI 开发
              </>
            )}
          </button>

          {archivedCount > 0 && (
            <button
              type="button"
              onClick={() => setShowArchived((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                showArchived
                  ? "bg-amber-500/20 text-amber-700 dark:text-amber-300"
                  : "text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-slate-200"
              }`}
            >
              <Archive className="h-3.5 w-3.5" />
              已归档 ({archivedCount})
            </button>
          )}

          <button
            type="button"
            title={isDark ? "切换为浅色主题" : "切换为深色主题"}
            onClick={() => setIsDark((d) => !d)}
            className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-white"
          >
            {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            title="适配全局"
            onClick={() => fitView({ padding: 0.25, duration: 300 })}
            className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-white"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* Toast Notification */}
      {toast && (
        <div className="pointer-events-none absolute top-20 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-full border border-indigo-500/35 bg-white/95 px-4 py-2 text-xs font-medium text-indigo-700 shadow-xl backdrop-blur-md dark:border-indigo-500/40 dark:bg-[#151B2B]/95 dark:text-indigo-100">
          <Sparkles className="h-3.5 w-3.5 text-indigo-500 dark:text-indigo-400" />
          {toast}
        </div>
      )}

      {/* Subtle bottom-center hint */}
      <div className="pointer-events-none absolute bottom-4 left-1/2 z-10 -translate-x-1/2 rounded-full border border-slate-200 bg-white/85 px-4 py-1.5 text-[11px] text-slate-500 backdrop-blur-md dark:border-[#23293B] dark:bg-[#121621]/85 dark:text-slate-400">
        单击卡片打开详情 · 点击状态标签切换进度 · 点烧瓶拉出实验分支 · Ctrl+S 保存
      </div>

      {/* Main Infinite Canvas */}
      <ReactFlow
        nodes={visibleNodes}
        edges={visibleEdges}
        nodeTypes={nodeTypes}
        onNodesChange={(changes) => {
          onNodesChange(changes);
          if (changes.some((c) => c.type === "position" && c.dragging === false)) {
            markDirty();
          }
        }}
        onEdgesChange={(changes) => {
          onEdgesChange(changes);
          if (changes.some((c) => c.type === "remove")) {
            markDirty();
          }
        }}
        onConnect={onConnect}
        onNodeClick={(_e, node) => setSelectedNodeId(node.id)}
        onPaneClick={() => setSelectedNodeId(null)}
        fitView
        fitViewOptions={{ padding: 0.28 }}
        deleteKeyCode={["Backspace", "Delete"]}
        proOptions={{ hideAttribution: true }}
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={22}
          size={1.2}
          color={isDark ? "#232B3E" : "#CBD5E1"}
        />
        <Controls showInteractive={false} />
        <MiniMap
          nodeColor={(n) => {
            const data = n.data as { isExperiment?: boolean; status?: string };
            if (data?.isExperiment) return "#F59E0B";
            if (data?.status === "done") return "#10B981";
            if (data?.status === "in_progress") return "#38BDF8";
            if (data?.status === "blocked") return "#F43F5E";
            return "#6366F1";
          }}
          maskColor={
            isDark ? "rgba(11, 13, 18, 0.72)" : "rgba(241, 245, 249, 0.75)"
          }
          pannable
          zoomable
        />
      </ReactFlow>

      {/* Left Recent Projects Sidebar */}
      {sidebarOpen && (
        <RecentProjectsSidebar
          recentProjects={recentProjects}
          currentFilePath={currentFilePath}
          onSelectProject={loadFromPath}
          onRemoveProject={handleRemoveRecent}
          onNewProject={handleNewBlankProject}
          onClose={() => setSidebarOpen(false)}
        />
      )}

      {/* Right Slide-out Inspector Drawer */}
      {selectedNode && (
        <NodeInspector
          node={selectedNode}
          onClose={() => setSelectedNodeId(null)}
          onUpdateNode={handleUpdateNode}
          onBranchExperiment={handleBranchExperiment}
          onPromoteExperiment={handlePromoteExperiment}
          onCopyNodeForAi={handleCopyNodeForAi}
          onDeleteNode={handleDelete}
        />
      )}
    </div>
  );
}
