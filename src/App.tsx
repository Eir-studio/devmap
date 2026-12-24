import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ReactFlow,
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  addEdge,
  getNodesBounds,
  getViewportForBounds,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type Edge,
} from "@xyflow/react";
import { toPng } from "html-to-image";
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
  LayoutGrid,
  Undo2,
  Redo2,
  Download,
  Image as ImageIcon,
  FileText,
  Trash2,
  X,
  Layers,
  ChevronRight,
  ArrowLeft,
  Home,
} from "lucide-react";
import { ModuleNode } from "./components/ModuleNode";
import { FlowEdge } from "./components/FlowEdge";
import { NodeInspector } from "./components/NodeInspector";
import { TabBar } from "./components/TabBar";
import {
  RecentProjectsSidebar,
  type RecentProject,
} from "./components/RecentProjectsSidebar";
import {
  STATUS_META,
  STATUS_ORDER,
  buildAiPromptForNode,
  buildAiPromptForProject,
  computeNextStepIds,
  deserializeDevMap,
  makeEdgeStyle,
  serializeDevMap,
  summarizeSubGraph,
  type ChecklistItem,
  type ModuleFlowNode,
  type NodeStatus,
  type SubGraphBoundaryLink,
} from "./types/devmap";
import { autoLayoutNodes } from "./utils/autoLayout";
import { exportProjectToMarkdown } from "./utils/exportMarkdown";

const RECENT_STORAGE_KEY = "devmap_recent_projects_v1";
const THEME_STORAGE_KEY = "devmap_theme_v1";
const LAST_FILE_STORAGE_KEY = "devmap_last_file_v1";
const OPEN_TABS_STORAGE_KEY = "devmap_open_tabs_v1";
const MAX_HISTORY = 40;

type HistorySnapshot = {
  nodes: ModuleFlowNode[];
  edges: Edge[];
};

type CadSelectionBox = {
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
  isCrossing: boolean;
  hitCount: number;
};

type BlueprintTab = {
  id: string;
  filePath: string | null;
  projectName: string;
  projectSummary: string;
  nodes: ModuleFlowNode[];
  edges: Edge[];
  isDirty: boolean;
  isStarter?: boolean;
};

type ScopeFrame = {
  subsystemNodeId: string;
  subsystemLabel: string;
  parentNodes: ModuleFlowNode[];
  parentEdges: Edge[];
};

function stripRuntimeCallbacks(nodes: ModuleFlowNode[]): ModuleFlowNode[] {
  return nodes.map((n) => ({
    ...n,
    position: { ...n.position },
    data: {
      label: n.data.label,
      description: n.data.description,
      status: n.data.status,
      checklist: n.data.checklist.map((c) => ({ ...c })),
      linkedFiles: [...(n.data.linkedFiles ?? [])],
      isExperiment: Boolean(n.data.isExperiment),
      archived: Boolean(n.data.archived),
      ...(n.data.subGraph
        ? {
            subGraph: {
              nodes: stripRuntimeCallbacks(n.data.subGraph.nodes),
              edges: cloneEdges(n.data.subGraph.edges),
              boundaryLinks: n.data.subGraph.boundaryLinks
                ? n.data.subGraph.boundaryLinks.map((b) => ({ ...b }))
                : [],
            },
          }
        : {}),
    },
  }));
}

function rebuildRootGraph(
  stack: ScopeFrame[],
  currentNodes: ModuleFlowNode[],
  currentEdges: Edge[]
): { nodes: ModuleFlowNode[]; edges: Edge[] } {
  let childNodes = stripRuntimeCallbacks(currentNodes);
  let childEdges = cloneEdges(currentEdges);

  for (let i = stack.length - 1; i >= 0; i--) {
    const frame = stack[i];
    const summary = summarizeSubGraph({ nodes: childNodes, edges: childEdges });
    const mergedParentNodes = stripRuntimeCallbacks(frame.parentNodes).map((n) => {
      if (n.id !== frame.subsystemNodeId) return n;
      return {
        ...n,
        data: {
          ...n.data,
          status: summary.total > 0 ? summary.status : n.data.status,
          subGraph: {
            nodes: childNodes,
            edges: childEdges,
            boundaryLinks: n.data.subGraph?.boundaryLinks ?? [],
          },
        },
      };
    });
    childNodes = mergedParentNodes;
    childEdges = cloneEdges(frame.parentEdges);
  }

  return { nodes: childNodes, edges: childEdges };
}

function cloneEdges(edges: Edge[]): Edge[] {
  return edges.map((e) => ({
    ...e,
    data: e.data ? { ...e.data } : undefined,
  }));
}

function createUniqueNodeId(
  prefix: "node" | "exp" | "group",
  existingNodes: ModuleFlowNode[]
): string {
  const existingIds = new Set(existingNodes.map((n) => n.id));
  let candidate = "";
  do {
    candidate = `${prefix}-${Date.now().toString(36).slice(-4)}${Math.random()
      .toString(36)
      .slice(2, 4)}`;
  } while (existingIds.has(candidate));
  return candidate;
}

function getNextModuleNumber(existingNodes: ModuleFlowNode[]): number {
  const activeMainNodes = existingNodes.filter(
    (n) => !n.data.isExperiment && !n.data.archived
  );
  const usedLabels = new Set(existingNodes.map((n) => n.data.label.trim()));
  let num = activeMainNodes.length + 1;
  while (usedLabels.has(`新模块 ${num}`)) {
    num += 1;
  }
  return num;
}

function findNonOverlappingPosition(
  basePos: { x: number; y: number },
  existingNodes: ModuleFlowNode[],
  stepX = 40,
  stepY = 40
): { x: number; y: number } {
  const activeNodes = existingNodes.filter((n) => !n.data.archived);
  const overlaps = (pos: { x: number; y: number }) =>
    activeNodes.some(
      (n) =>
        Math.abs(n.position.x - pos.x) < 250 &&
        Math.abs(n.position.y - pos.y) < 110
    );

  const roundedBase = { x: Math.round(basePos.x), y: Math.round(basePos.y) };
  if (!overlaps(roundedBase)) return roundedBase;

  for (let i = 1; i <= 24; i++) {
    const candidate = {
      x: Math.round(basePos.x + i * stepX),
      y: Math.round(basePos.y + i * stepY),
    };
    if (!overlaps(candidate)) return candidate;
  }
  return {
    x: Math.round(basePos.x + stepX),
    y: Math.round(basePos.y + stepY),
  };
}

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
      linkedFiles: [],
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
      linkedFiles: [],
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
      linkedFiles: [],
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
      linkedFiles: [],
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

function makeStarterTab(): BlueprintTab {
  return {
    id: `tab-starter-${Date.now().toString(36)}`,
    filePath: null,
    projectName: "我的示例项目",
    projectSummary:
      "点击右上角「保存」生成 devmap.json，即可复制路径发给 AI 协同开发",
    nodes: stripRuntimeCallbacks(STARTER_NODES),
    edges: cloneEdges(STARTER_EDGES),
    isDirty: false,
    isStarter: true,
  };
}

function makeBlankTab(): BlueprintTab {
  return {
    id: `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    filePath: null,
    projectName: "未命名新项目",
    projectSummary: "",
    nodes: [
      {
        id: "node-1",
        type: "module",
        position: { x: 260, y: 220 },
        data: {
          label: "1. 项目起点模块",
          description: "双击改名，或点击右上角「新建模块」继续扩展你的蓝图。",
          status: "todo",
          checklist: [],
          linkedFiles: [],
          isExperiment: false,
          archived: false,
        },
      },
    ],
    edges: [],
    isDirty: false,
    isStarter: false,
  };
}

export default function App() {
  const { fitView, screenToFlowPosition, getNodes } = useReactFlow();
  const canvasWrapperRef = useRef<HTMLDivElement>(null);
  const skipAutoSaveRef = useRef(false);
  const justBoxSelectedRef = useRef(false);

  const [spacePressed, setSpacePressed] = useState(false);
  const [cadBox, setCadBox] = useState<CadSelectionBox | null>(null);
  const [scopeStack, setScopeStack] = useState<ScopeFrame[]>([]);
  const scopeStackRef = useRef<ScopeFrame[]>(scopeStack);

  const initialTab = useMemo(() => makeStarterTab(), []);
  const [tabs, setTabs] = useState<BlueprintTab[]>([initialTab]);
  const [activeTabId, setActiveTabId] = useState<string>(initialTab.id);

  const [isDark, setIsDark] = useState<boolean>(() => {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    return saved ? saved === "dark" : true;
  });

  const [recentProjects, setRecentProjects] =
    useState<RecentProject[]>(loadRecentProjects);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);

  const [projectName, setProjectName] = useState(initialTab.projectName);
  const [projectSummary, setProjectSummary] = useState(initialTab.projectSummary);
  const [editingProjectName, setEditingProjectName] = useState(false);

  const [currentFilePath, setCurrentFilePath] = useState<string | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [copiedAi, setCopiedAi] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [nodes, setNodes, onNodesChange] = useNodesState<ModuleFlowNode>(
    initialTab.nodes
  );
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(initialTab.edges);

  // Undo / Redo history stacks
  const [past, setPast] = useState<HistorySnapshot[]>([]);
  const [future, setFuture] = useState<HistorySnapshot[]>([]);

  const nodesRef = useRef(nodes);
  const edgesRef = useRef(edges);
  const projectNameRef = useRef(projectName);
  const projectSummaryRef = useRef(projectSummary);
  const currentFilePathRef = useRef(currentFilePath);
  const isDirtyRef = useRef(isDirty);
  const activeTabIdRef = useRef(activeTabId);
  const tabsRef = useRef(tabs);

  useEffect(() => {
    nodesRef.current = nodes;
    edgesRef.current = edges;
    projectNameRef.current = projectName;
    projectSummaryRef.current = projectSummary;
    currentFilePathRef.current = currentFilePath;
    isDirtyRef.current = isDirty;
    activeTabIdRef.current = activeTabId;
    tabsRef.current = tabs;
    scopeStackRef.current = scopeStack;
  }, [
    nodes,
    edges,
    projectName,
    projectSummary,
    currentFilePath,
    isDirty,
    activeTabId,
    tabs,
    scopeStack,
  ]);

  // Persist open file paths across restarts
  const persistOpenTabs = useCallback((nextTabs: BlueprintTab[], nextActiveId: string) => {
    const filePaths = nextTabs
      .map((t) => t.filePath)
      .filter((p): p is string => Boolean(p));
    const activeTab = nextTabs.find((t) => t.id === nextActiveId);
    localStorage.setItem(
      OPEN_TABS_STORAGE_KEY,
      JSON.stringify({
        paths: filePaths,
        activePath: activeTab?.filePath ?? null,
      })
    );
    if (activeTab?.filePath) {
      localStorage.setItem(LAST_FILE_STORAGE_KEY, activeTab.filePath);
    }
  }, []);

  // Snapshot active canvas into tabs state (always folding any open subsystem scope back to root)
  const snapshotActiveTabIntoList = useCallback(
    (list: BlueprintTab[]): BlueprintTab[] => {
      const aid = activeTabIdRef.current;
      const rootGraph = rebuildRootGraph(
        scopeStackRef.current,
        nodesRef.current,
        edgesRef.current
      );
      return list.map((t) =>
        t.id === aid
          ? {
              ...t,
              filePath: currentFilePathRef.current,
              projectName: projectNameRef.current,
              projectSummary: projectSummaryRef.current,
              nodes: rootGraph.nodes,
              edges: rootGraph.edges,
              isDirty: isDirtyRef.current,
              isStarter: false,
            }
          : t
      );
    },
    []
  );

  const pushHistory = useCallback(() => {
    const snap: HistorySnapshot = {
      nodes: stripRuntimeCallbacks(nodesRef.current),
      edges: cloneEdges(edgesRef.current),
    };
    setPast((prev) => [...prev.slice(-(MAX_HISTORY - 1)), snap]);
    setFuture([]);
  }, []);

  const clearHistory = useCallback(() => {
    setPast([]);
    setFuture([]);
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

  // Keep active tab metadata synced for TabBar display
  useEffect(() => {
    setTabs((prev) =>
      prev.map((t) =>
        t.id === activeTabId
          ? {
              ...t,
              projectName,
              filePath: currentFilePath,
              isDirty,
              isStarter: isDirty || currentFilePath ? false : t.isStarter,
            }
          : t
      )
    );
  }, [activeTabId, projectName, currentFilePath, isDirty]);

  const handleUndo = useCallback(() => {
    setPast((prev) => {
      if (prev.length === 0) return prev;
      const previous = prev[prev.length - 1];
      const currentSnap: HistorySnapshot = {
        nodes: stripRuntimeCallbacks(nodesRef.current),
        edges: cloneEdges(edgesRef.current),
      };
      setFuture((f) => [currentSnap, ...f.slice(0, MAX_HISTORY - 1)]);
      setNodes(previous.nodes);
      setEdges(previous.edges);
      markDirty();
      showToast("已撤销上一步操作");
      return prev.slice(0, -1);
    });
  }, [setNodes, setEdges, markDirty, showToast]);

  const handleRedo = useCallback(() => {
    setFuture((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[0];
      const currentSnap: HistorySnapshot = {
        nodes: stripRuntimeCallbacks(nodesRef.current),
        edges: cloneEdges(edgesRef.current),
      };
      setPast((p) => [...p.slice(-(MAX_HISTORY - 1)), currentSnap]);
      setNodes(next.nodes);
      setEdges(next.edges);
      markDirty();
      showToast("已重做操作");
      return prev.slice(1);
    });
  }, [setNodes, setEdges, markDirty, showToast]);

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

  const startWatching = useCallback(async (filePath: string) => {
    try {
      await invoke("watch_map_file", { path: filePath });
    } catch (err) {
      console.error("watch_map_file error:", err);
    }
  }, []);

  const stopWatching = useCallback(async () => {
    try {
      await invoke("unwatch_map_file");
    } catch {
      // ignore
    }
  }, []);

  const activateTab = useCallback(
    async (tab: BlueprintTab, nextTabsList: BlueprintTab[]) => {
      skipAutoSaveRef.current = true;
      setTabs(nextTabsList);
      setActiveTabId(tab.id);
      setCurrentFilePath(tab.filePath);
      setProjectName(tab.projectName);
      setProjectSummary(tab.projectSummary);
      setNodes(tab.nodes);
      setEdges(tab.edges);
      setScopeStack([]);
      setIsDirty(tab.isDirty);
      setSelectedNodeId(null);
      clearHistory();
      persistOpenTabs(nextTabsList, tab.id);

      if (tab.filePath) {
        await startWatching(tab.filePath);
      } else {
        await stopWatching();
      }

      setTimeout(() => {
        skipAutoSaveRef.current = false;
        fitView({ padding: 0.25, duration: 240 });
      }, 60);
    },
    [
      setNodes,
      setEdges,
      clearHistory,
      persistOpenTabs,
      startWatching,
      stopWatching,
      fitView,
    ]
  );

  const handleSelectTab = useCallback(
    async (tabId: string) => {
      if (tabId === activeTabIdRef.current) return;
      const savedList = snapshotActiveTabIntoList(tabsRef.current);
      const target = savedList.find((t) => t.id === tabId);
      if (!target) return;
      await activateTab(target, savedList);
    },
    [snapshotActiveTabIntoList, activateTab]
  );

  const handleNewTab = useCallback(async () => {
    const savedList = snapshotActiveTabIntoList(tabsRef.current);
    const blank = makeBlankTab();
    const nextList = [...savedList, blank];
    setSidebarOpen(false);
    await activateTab(blank, nextList);
    showToast("已新建项目标签页");
  }, [snapshotActiveTabIntoList, activateTab, showToast]);

  const handleCloseTab = useCallback(
    async (tabId: string) => {
      const savedList = snapshotActiveTabIntoList(tabsRef.current);
      const idx = savedList.findIndex((t) => t.id === tabId);
      if (idx === -1) return;

      const remaining = savedList.filter((t) => t.id !== tabId);
      if (remaining.length === 0) {
        const fresh = makeBlankTab();
        await activateTab(fresh, [fresh]);
        return;
      }

      if (tabId === activeTabIdRef.current) {
        const nextActive = remaining[Math.max(0, idx - 1)];
        await activateTab(nextActive, remaining);
      } else {
        setTabs(remaining);
        persistOpenTabs(remaining, activeTabIdRef.current);
      }
    },
    [snapshotActiveTabIntoList, activateTab, persistOpenTabs]
  );

  const handleRename = useCallback(
    (id: string, newLabel: string) => {
      pushHistory();
      setNodes((nds) =>
        nds.map((node) =>
          node.id === id
            ? { ...node, data: { ...node.data, label: newLabel } }
            : node
        )
      );
      markDirty();
    },
    [pushHistory, setNodes, markDirty]
  );

  const handleDelete = useCallback(
    (id: string) => {
      pushHistory();
      setNodes((nds) => nds.filter((node) => node.id !== id));
      setEdges((eds) =>
        eds.filter((edge) => edge.source !== id && edge.target !== id)
      );
      setSelectedNodeId((curr) => (curr === id ? null : curr));
      markDirty();
    },
    [pushHistory, setNodes, setEdges, markDirty]
  );

  const handleCycleStatus = useCallback(
    (id: string) => {
      pushHistory();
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
    [pushHistory, setNodes, markDirty]
  );

  const handleUpdateNode = useCallback(
    (
      id: string,
      patch: Partial<{
        label: string;
        description: string;
        status: NodeStatus;
        checklist: ChecklistItem[];
        linkedFiles: string[];
        isExperiment: boolean;
        archived: boolean;
      }>
    ) => {
      if (
        patch.status !== undefined ||
        patch.checklist !== undefined ||
        patch.linkedFiles !== undefined ||
        patch.archived !== undefined ||
        patch.isExperiment !== undefined
      ) {
        pushHistory();
      }
      setNodes((nds) =>
        nds.map((node) =>
          node.id === id ? { ...node, data: { ...node.data, ...patch } } : node
        )
      );
      markDirty();
    },
    [pushHistory, setNodes, markDirty]
  );

  const handleBranchExperiment = useCallback(
    (sourceId: string) => {
      pushHistory();
      const currentNodes = nodesRef.current;
      const sourceNode = currentNodes.find((n) => n.id === sourceId);
      const expId = createUniqueNodeId("exp", currentNodes);
      const basePos = {
        x: sourceNode ? sourceNode.position.x + 60 : 360,
        y: sourceNode ? sourceNode.position.y + 190 : 360,
      };
      const position = findNonOverlappingPosition(basePos, currentNodes, 290, 0);

      const expNode: ModuleFlowNode = {
        id: expId,
        type: "module",
        position,
        selected: true,
        data: {
          label: "新实验想法",
          description: "从主线拉出的独立试错分支，不会影响主线进度。",
          status: "in_progress",
          checklist: [],
          linkedFiles: [],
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

      const nextNodes = [
        ...currentNodes.map((n) => (n.selected ? { ...n, selected: false } : n)),
        expNode,
      ];
      nodesRef.current = nextNodes;
      setNodes(nextNodes);
      setEdges((eds) => [...eds, expEdge]);
      setSelectedNodeId(expId);
      markDirty();
      showToast("已拉出虚线实验分支，大胆试错吧！");
    },
    [pushHistory, setNodes, setEdges, markDirty, showToast]
  );

  const handlePromoteExperiment = useCallback(
    (id: string) => {
      pushHistory();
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
    [pushHistory, setNodes, setEdges, markDirty, showToast]
  );

  const handleAutoLayout = useCallback(() => {
    pushHistory();
    setNodes((nds) => autoLayoutNodes(nds, edgesRef.current));
    markDirty();
    setTimeout(() => fitView({ padding: 0.22, duration: 350 }), 40);
    showToast("画布已自动整齐排版（支持 Ctrl+Z 撤销）");
  }, [pushHistory, setNodes, markDirty, fitView, showToast]);

  const nextStepIds = useMemo(
    () => computeNextStepIds(nodes, edges),
    [nodes, edges]
  );

  const archivedCount = useMemo(
    () => nodes.filter((n) => n.data.archived).length,
    [nodes]
  );

  const handleEnterSubsystem = useCallback(
    (id: string) => {
      const currentNodes = nodesRef.current;
      const currentEdges = edgesRef.current;
      const target = currentNodes.find((n) => n.id === id);
      if (!target || !target.data.subGraph) return;

      const frame: ScopeFrame = {
        subsystemNodeId: target.id,
        subsystemLabel: target.data.label,
        parentNodes: stripRuntimeCallbacks(currentNodes),
        parentEdges: cloneEdges(currentEdges),
      };

      const nextStack = [...scopeStackRef.current, frame];
      scopeStackRef.current = nextStack;
      setScopeStack(nextStack);

      const subNodes = stripRuntimeCallbacks(target.data.subGraph.nodes);
      const subEdges = cloneEdges(target.data.subGraph.edges);
      nodesRef.current = subNodes;
      edgesRef.current = subEdges;
      setNodes(subNodes);
      setEdges(subEdges);
      setSelectedNodeId(null);
      clearHistory();

      setTimeout(() => {
        fitView({ padding: 0.28, duration: 240 });
      }, 40);
    },
    [setNodes, setEdges, clearHistory, fitView]
  );

  const handleNavigateScope = useCallback(
    (targetDepth: number) => {
      const currentStack = scopeStackRef.current;
      if (targetDepth < 0 || targetDepth >= currentStack.length) return;

      // Fold changes from current depth back up to targetDepth
      const framesToFold = currentStack.slice(targetDepth);
      const folded = rebuildRootGraph(
        framesToFold,
        nodesRef.current,
        edgesRef.current
      );
      const exitedNodeId = currentStack[targetDepth].subsystemNodeId;
      const nextStack = currentStack.slice(0, targetDepth);

      scopeStackRef.current = nextStack;
      setScopeStack(nextStack);

      const restoredNodes = folded.nodes.map((n) => ({
        ...n,
        selected: n.id === exitedNodeId,
      }));
      nodesRef.current = restoredNodes;
      edgesRef.current = folded.edges;
      setNodes(restoredNodes);
      setEdges(folded.edges);
      setSelectedNodeId(exitedNodeId);
      clearHistory();

      setTimeout(() => {
        fitView({ padding: 0.25, duration: 240 });
      }, 40);
    },
    [setNodes, setEdges, clearHistory, fitView]
  );

  const handleGroupSelected = useCallback(() => {
    const currentNodes = nodesRef.current;
    const currentEdges = edgesRef.current;
    const pickedNodes = currentNodes.filter(
      (n) => n.selected && (showArchived || !n.data.archived)
    );
    if (pickedNodes.length < 2) {
      showToast("请先框选至少 2 个模块再合并为模块组");
      return;
    }

    pushHistory();
    const pickedIds = new Set(pickedNodes.map((n) => n.id));
    const groupId = createUniqueNodeId("group", currentNodes);

    const avgX = Math.round(
      pickedNodes.reduce((sum, n) => sum + n.position.x, 0) / pickedNodes.length
    );
    const avgY = Math.round(
      pickedNodes.reduce((sum, n) => sum + n.position.y, 0) / pickedNodes.length
    );

    const internalEdges: Edge[] = [];
    const boundaryLinks: SubGraphBoundaryLink[] = [];
    const untouchedEdges: Edge[] = [];
    const incomingExternalMap = new Map<string, boolean>();
    const outgoingExternalMap = new Map<string, boolean>();

    for (const e of currentEdges) {
      const srcIn = pickedIds.has(e.source);
      const tgtIn = pickedIds.has(e.target);
      const isExp = Boolean(
        (e.data as { isExperiment?: boolean } | undefined)?.isExperiment
      );

      if (srcIn && tgtIn) {
        internalEdges.push(e);
      } else if (!srcIn && tgtIn) {
        boundaryLinks.push({
          direction: "in",
          externalNodeId: e.source,
          internalNodeId: e.target,
          isExperiment: isExp,
        });
        if (!incomingExternalMap.has(e.source)) {
          incomingExternalMap.set(e.source, isExp);
        }
      } else if (srcIn && !tgtIn) {
        boundaryLinks.push({
          direction: "out",
          externalNodeId: e.target,
          internalNodeId: e.source,
          isExperiment: isExp,
        });
        if (!outgoingExternalMap.has(e.target)) {
          outgoingExternalMap.set(e.target, isExp);
        }
      } else {
        untouchedEdges.push(e);
      }
    }

    const newExternalEdges: Edge[] = [];
    for (const [extSrc, isExp] of incomingExternalMap.entries()) {
      newExternalEdges.push({
        id: `e-${extSrc}-${groupId}`,
        source: extSrc,
        target: groupId,
        ...makeEdgeStyle(isExp),
      });
    }
    for (const [extTgt, isExp] of outgoingExternalMap.entries()) {
      newExternalEdges.push({
        id: `e-${groupId}-${extTgt}`,
        source: groupId,
        target: extTgt,
        ...makeEdgeStyle(isExp),
      });
    }

    const subNodes = stripRuntimeCallbacks(pickedNodes).map((n) => ({
      ...n,
      selected: false,
    }));
    const summary = summarizeSubGraph({
      nodes: subNodes,
      edges: cloneEdges(internalEdges),
    });

    const existingGroupCount = currentNodes.filter((n) =>
      Boolean(n.data.subGraph)
    ).length;

    const groupNode: ModuleFlowNode = {
      id: groupId,
      type: "module",
      position: { x: avgX, y: avgY },
      selected: true,
      data: {
        label: `模块组 ${existingGroupCount + 1}`,
        description: `包含 ${pickedNodes.length} 个合并模块，点击「进入子系统内部」可展开编辑。`,
        status: summary.status,
        checklist: [],
        linkedFiles: [],
        isExperiment: pickedNodes.every((n) => Boolean(n.data.isExperiment)),
        archived: false,
        subGraph: {
          nodes: subNodes,
          edges: cloneEdges(internalEdges),
          boundaryLinks,
        },
      },
    };

    const nextNodes = [
      ...currentNodes
        .filter((n) => !pickedIds.has(n.id))
        .map((n) => (n.selected ? { ...n, selected: false } : n)),
      groupNode,
    ];
    const nextEdges = [...untouchedEdges, ...newExternalEdges];

    nodesRef.current = nextNodes;
    edgesRef.current = nextEdges;
    setNodes(nextNodes);
    setEdges(nextEdges);
    setSelectedNodeId(groupId);
    markDirty();
    showToast(`已将 ${pickedNodes.length} 个模块合并为「${groupNode.data.label}」（支持 Ctrl+Z 撤销）`);
  }, [showArchived, pushHistory, setNodes, setEdges, markDirty, showToast]);

  const handleUngroupSubsystem = useCallback(
    (groupId: string) => {
      const currentNodes = nodesRef.current;
      const currentEdges = edgesRef.current;
      const groupNode = currentNodes.find((n) => n.id === groupId);
      if (!groupNode || !groupNode.data.subGraph) return;

      pushHistory();
      const subGraph = groupNode.data.subGraph;
      const subNodesRaw = stripRuntimeCallbacks(subGraph.nodes);

      // Re-center internal nodes around the group node's current position
      let offsetX = 0;
      let offsetY = 0;
      if (subNodesRaw.length > 0) {
        const subAvgX =
          subNodesRaw.reduce((s, n) => s + n.position.x, 0) / subNodesRaw.length;
        const subAvgY =
          subNodesRaw.reduce((s, n) => s + n.position.y, 0) / subNodesRaw.length;
        offsetX = Math.round(groupNode.position.x - subAvgX);
        offsetY = Math.round(groupNode.position.y - subAvgY);
      }

      const existingIds = new Set(
        currentNodes.filter((n) => n.id !== groupId).map((n) => n.id)
      );
      const idRemap = new Map<string, string>();

      const restoredNodes: ModuleFlowNode[] = subNodesRaw.map((n) => {
        let nextId = n.id;
        if (existingIds.has(nextId)) {
          nextId = createUniqueNodeId("node", [...currentNodes, ...subNodesRaw]);
        }
        existingIds.add(nextId);
        idRemap.set(n.id, nextId);
        return {
          ...n,
          id: nextId,
          position: {
            x: Math.round(n.position.x + offsetX),
            y: Math.round(n.position.y + offsetY),
          },
          selected: true,
        };
      });

      const restoredNodeIds = new Set(restoredNodes.map((n) => n.id));
      const restoredInternalEdges: Edge[] = cloneEdges(subGraph.edges).map((e) => ({
        ...e,
        source: idRemap.get(e.source) ?? e.source,
        target: idRemap.get(e.target) ?? e.target,
      }));

      // Restore boundary edges connecting external nodes back to their original internal nodes
      const remainingEdges: Edge[] = [];
      const groupIncomingExternals: Edge[] = [];
      const groupOutgoingExternals: Edge[] = [];

      for (const e of currentEdges) {
        if (e.target === groupId) {
          groupIncomingExternals.push(e);
        } else if (e.source === groupId) {
          groupOutgoingExternals.push(e);
        } else {
          remainingEdges.push(e);
        }
      }

      const boundaryLinks = subGraph.boundaryLinks ?? [];
      const restoredBoundaryEdges: Edge[] = [];
      const edgeDedup = new Set<string>();

      const addUniqueEdge = (source: string, target: string, isExp: boolean) => {
        const key = `${source}->${target}`;
        if (edgeDedup.has(key)) return;
        edgeDedup.add(key);
        restoredBoundaryEdges.push({
          id: `e-${source}-${target}`,
          source,
          target,
          ...makeEdgeStyle(isExp),
        });
      };

      const fallbackFirstId = restoredNodes[0]?.id;
      const fallbackLastId = restoredNodes[restoredNodes.length - 1]?.id;

      for (const extEdge of groupIncomingExternals) {
        const isExp = Boolean(
          (extEdge.data as { isExperiment?: boolean } | undefined)?.isExperiment
        );
        const matches = boundaryLinks.filter(
          (b) => b.direction === "in" && b.externalNodeId === extEdge.source
        );
        if (matches.length > 0) {
          for (const m of matches) {
            const mappedTarget = idRemap.get(m.internalNodeId) ?? m.internalNodeId;
            if (restoredNodeIds.has(mappedTarget)) {
              addUniqueEdge(extEdge.source, mappedTarget, Boolean(m.isExperiment ?? isExp));
            }
          }
        } else if (fallbackFirstId) {
          addUniqueEdge(extEdge.source, fallbackFirstId, isExp);
        }
      }

      for (const extEdge of groupOutgoingExternals) {
        const isExp = Boolean(
          (extEdge.data as { isExperiment?: boolean } | undefined)?.isExperiment
        );
        const matches = boundaryLinks.filter(
          (b) => b.direction === "out" && b.externalNodeId === extEdge.target
        );
        if (matches.length > 0) {
          for (const m of matches) {
            const mappedSource = idRemap.get(m.internalNodeId) ?? m.internalNodeId;
            if (restoredNodeIds.has(mappedSource)) {
              addUniqueEdge(mappedSource, extEdge.target, Boolean(m.isExperiment ?? isExp));
            }
          }
        } else if (fallbackLastId) {
          addUniqueEdge(fallbackLastId, extEdge.target, isExp);
        }
      }

      const nextNodes = [
        ...currentNodes
          .filter((n) => n.id !== groupId)
          .map((n) => (n.selected ? { ...n, selected: false } : n)),
        ...restoredNodes,
      ];
      const nextEdges = [
        ...remainingEdges,
        ...restoredInternalEdges,
        ...restoredBoundaryEdges,
      ];

      nodesRef.current = nextNodes;
      edgesRef.current = nextEdges;
      setNodes(nextNodes);
      setEdges(nextEdges);
      setSelectedNodeId(null);
      markDirty();
      showToast(`已拆解「${groupNode.data.label}」，还原了 ${restoredNodes.length} 个模块`);
    },
    [pushHistory, setNodes, setEdges, markDirty, showToast]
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
          onEnterSubsystem: handleEnterSubsystem,
          onUngroupSubsystem: handleUngroupSubsystem,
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
    handleEnterSubsystem,
    handleUngroupSubsystem,
  ]);

  const visibleNodeIdSet = useMemo(
    () => new Set(visibleNodes.map((n) => n.id)),
    [visibleNodes]
  );

  const visibleEdges = useMemo(
    () =>
      edges
        .filter(
          (e) => visibleNodeIdSet.has(e.source) && visibleNodeIdSet.has(e.target)
        )
        .map((e) => ({ ...e, type: "flow", markerEnd: undefined })),
    [edges, visibleNodeIdSet]
  );

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) ?? null,
    [nodes, selectedNodeId]
  );

  const selectedNodes = useMemo(
    () => nodes.filter((n) => n.selected && (showArchived || !n.data.archived)),
    [nodes, showArchived]
  );

  const handleClearSelection = useCallback(() => {
    setNodes((nds) => nds.map((n) => (n.selected ? { ...n, selected: false } : n)));
    setSelectedNodeId(null);
  }, [setNodes]);

  const handleBatchStatus = useCallback(
    (status: NodeStatus) => {
      const targetIds = new Set(
        nodesRef.current.filter((n) => n.selected).map((n) => n.id)
      );
      if (targetIds.size === 0) return;
      pushHistory();
      setNodes((nds) =>
        nds.map((n) =>
          targetIds.has(n.id) ? { ...n, data: { ...n.data, status } } : n
        )
      );
      markDirty();
      showToast(`已将选中的 ${targetIds.size} 个模块设为「${STATUS_META[status].label}」`);
    },
    [pushHistory, setNodes, markDirty, showToast]
  );

  const handleBatchDelete = useCallback(() => {
    const targetIds = new Set(
      nodesRef.current.filter((n) => n.selected).map((n) => n.id)
    );
    if (targetIds.size === 0) return;
    pushHistory();
    setNodes((nds) => nds.filter((n) => !targetIds.has(n.id)));
    setEdges((eds) =>
      eds.filter((e) => !targetIds.has(e.source) && !targetIds.has(e.target))
    );
    setSelectedNodeId(null);
    markDirty();
    showToast(`已删除 ${targetIds.size} 个模块（支持 Ctrl+Z 撤销）`);
  }, [pushHistory, setNodes, setEdges, markDirty, showToast]);

  // CAD-style bidirectional marquee selection on left-button drag on empty pane:
  // - Left -> Right (Window): blue solid box, selects nodes fully enclosed
  // - Right -> Left (Crossing): green dashed box, selects any node touched/intersected
  const handleCanvasPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 || spacePressed) return;
      const target = e.target as HTMLElement | null;
      if (!target) return;

      // Only start marquee when clicking on empty canvas pane (not nodes, edges, panels, or controls)
      const isPane =
        target.classList.contains("react-flow__pane") ||
        target.classList.contains("react-flow__background");
      if (!isPane) return;

      const wrapper = canvasWrapperRef.current;
      if (!wrapper) return;
      const rect = wrapper.getBoundingClientRect();

      const startClientX = e.clientX;
      const startClientY = e.clientY;
      const startX = startClientX - rect.left;
      const startY = startClientY - rect.top;
      const additive = e.shiftKey || e.ctrlKey || e.metaKey;
      const initialSelectedIds = new Set(
        nodesRef.current.filter((n) => n.selected).map((n) => n.id)
      );

      let active = false;
      let lastAppliedKey = "";
      let latestFinalIds = new Set<string>(additive ? initialSelectedIds : []);

      const applySelection = (nextIds: Set<string>) => {
        const sortedKey = Array.from(nextIds).sort().join("|");
        if (sortedKey === lastAppliedKey) return;
        lastAppliedKey = sortedKey;
        setNodes((nds) =>
          nds.map((n) => {
            const shouldSelect = nextIds.has(n.id);
            return Boolean(n.selected) === shouldSelect
              ? n
              : { ...n, selected: shouldSelect };
          })
        );
      };

      const onPointerMove = (moveEvent: PointerEvent) => {
        const dx = moveEvent.clientX - startClientX;
        const dy = moveEvent.clientY - startClientY;
        if (!active && Math.hypot(dx, dy) < 5) return;

        if (!active) {
          active = true;
          setExportMenuOpen(false);
        }

        const currentX = moveEvent.clientX - rect.left;
        const currentY = moveEvent.clientY - rect.top;
        const isCrossing = moveEvent.clientX < startClientX;

        const p1 = screenToFlowPosition({ x: startClientX, y: startClientY });
        const p2 = screenToFlowPosition({
          x: moveEvent.clientX,
          y: moveEvent.clientY,
        });
        const minX = Math.min(p1.x, p2.x);
        const maxX = Math.max(p1.x, p2.x);
        const minY = Math.min(p1.y, p2.y);
        const maxY = Math.max(p1.y, p2.y);

        const hitIds = new Set<string>();
        for (const node of getNodes()) {
          const width = node.measured?.width ?? 260;
          const height = node.measured?.height ?? 110;
          const nx1 = node.position.x;
          const ny1 = node.position.y;
          const nx2 = nx1 + width;
          const ny2 = ny1 + height;

          const matched = isCrossing
            ? nx1 <= maxX && nx2 >= minX && ny1 <= maxY && ny2 >= minY
            : nx1 >= minX && nx2 <= maxX && ny1 >= minY && ny2 <= maxY;

          if (matched) {
            hitIds.add(node.id);
          }
        }

        const finalIds = additive
          ? new Set<string>([...initialSelectedIds, ...hitIds])
          : hitIds;
        latestFinalIds = finalIds;

        applySelection(finalIds);
        setCadBox({
          startX,
          startY,
          currentX,
          currentY,
          isCrossing,
          hitCount: hitIds.size,
        });
      };

      const onPointerUp = () => {
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("pointerup", onPointerUp);
        setCadBox(null);

        if (active) {
          justBoxSelectedRef.current = true;
          const suppressClick = (clickEvent: MouseEvent) => {
            clickEvent.stopPropagation();
            clickEvent.preventDefault();
          };
          window.addEventListener("click", suppressClick, true);
          setTimeout(() => {
            window.removeEventListener("click", suppressClick, true);
            justBoxSelectedRef.current = false;
          }, 80);

          if (latestFinalIds.size === 1) {
            setSelectedNodeId(Array.from(latestFinalIds)[0]);
          } else {
            setSelectedNodeId(null);
          }
        }
      };

      window.addEventListener("pointermove", onPointerMove);
      window.addEventListener("pointerup", onPointerUp);
    },
    [spacePressed, screenToFlowPosition, getNodes, setNodes]
  );

  const nodeTypes = useMemo(() => ({ module: ModuleNode }), []);
  const edgeTypes = useMemo(() => ({ flow: FlowEdge }), []);

  const onConnect = useCallback(
    (connection: Connection) => {
      pushHistory();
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
    [pushHistory, nodes, setEdges, markDirty]
  );

  const handleAddNode = useCallback(() => {
    pushHistory();
    const currentNodes = nodesRef.current;
    const nextNum = getNextModuleNumber(currentNodes);
    const newId = createUniqueNodeId("node", currentNodes);

    // Place the new node at the center of the currently visible canvas viewport
    // (accounting for the right inspector drawer if open) and avoid overlapping existing nodes.
    let basePos = { x: 320, y: 240 };
    const rect = canvasWrapperRef.current?.getBoundingClientRect();
    if (rect && rect.width > 0 && rect.height > 0) {
      const inspectorReserve = 356; // Inspector opens on the right when the new node is selected
      const usableWidth = Math.max(320, rect.width - inspectorReserve);
      const centerScreen = {
        x: rect.left + usableWidth / 2,
        y: rect.top + rect.height / 2,
      };
      const flowCenter = screenToFlowPosition(centerScreen);
      basePos = {
        x: flowCenter.x - 130,
        y: flowCenter.y - 55,
      };
    }

    const position = findNonOverlappingPosition(basePos, currentNodes, 36, 36);

    const newNode: ModuleFlowNode = {
      id: newId,
      type: "module",
      position,
      selected: true,
      data: {
        label: `新模块 ${nextNum}`,
        description: "",
        status: "todo",
        checklist: [],
        linkedFiles: [],
        isExperiment: false,
        archived: false,
      },
    };
    const nextNodes = [
      ...currentNodes.map((n) => (n.selected ? { ...n, selected: false } : n)),
      newNode,
    ];
    nodesRef.current = nextNodes;
    setNodes(nextNodes);
    setSelectedNodeId(newId);
    markDirty();
  }, [pushHistory, screenToFlowPosition, setNodes, markDirty]);

  const loadFromPath = useCallback(
    async (filePath: string, silent = false) => {
      try {
        // If already open in a tab, switch directly to it
        const savedList = snapshotActiveTabIntoList(tabsRef.current);
        const existing = savedList.find((t) => t.filePath === filePath);
        if (existing) {
          setSidebarOpen(false);
          if (existing.id !== activeTabIdRef.current) {
            await activateTab(existing, savedList);
          }
          return;
        }

        const raw = await invoke<string>("read_map_file", { path: filePath });
        const loaded = deserializeDevMap(raw);

        const newTab: BlueprintTab = {
          id: `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
          filePath,
          projectName: loaded.projectName,
          projectSummary: loaded.projectSummary,
          nodes: loaded.nodes,
          edges: loaded.edges,
          isDirty: false,
          isStarter: false,
        };

        // Replace untouched starter tab if it's the only tab
        const shouldReplaceStarter =
          savedList.length === 1 &&
          savedList[0].isStarter &&
          !savedList[0].filePath &&
          !savedList[0].isDirty;

        const nextList = shouldReplaceStarter ? [newTab] : [...savedList, newTab];
        setSidebarOpen(false);
        recordRecentProject(loaded.projectName, filePath);
        await activateTab(newTab, nextList);

        if (!silent) {
          showToast(`已在新标签页打开「${loaded.projectName}」`);
        }
      } catch (err) {
        if (!silent) {
          showToast(`打开失败：${String(err)}`);
        }
      }
    },
    [snapshotActiveTabIntoList, activateTab, recordRecentProject, showToast]
  );

  const writeToPath = useCallback(
    async (filePath: string, silent = false) => {
      const rootGraph = rebuildRootGraph(
        scopeStackRef.current,
        nodesRef.current,
        edgesRef.current
      );
      const payload = serializeDevMap(
        projectName,
        projectSummary,
        rootGraph.nodes,
        rootGraph.edges
      );
      const content = JSON.stringify(payload, null, 2);
      await invoke("write_map_file", { path: filePath, content });
      setIsDirty(false);
      recordRecentProject(projectName, filePath);
      const updatedTabs = tabsRef.current.map((t) =>
        t.id === activeTabIdRef.current
          ? { ...t, filePath, projectName, isDirty: false }
          : t
      );
      persistOpenTabs(updatedTabs, activeTabIdRef.current);
      if (!silent) {
        showToast("已保存到本地 JSON 蓝图");
      }
    },
    [
      projectName,
      projectSummary,
      recordRecentProject,
      persistOpenTabs,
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

  // Export Markdown Roadmap
  const handleExportMarkdown = useCallback(async () => {
    setExportMenuOpen(false);
    try {
      const safeName = projectName.replace(/[\\/:*?"<>|]/g, "_") || "devmap";
      const picked = await save({
        title: "导出 Markdown 项目大纲",
        defaultPath: `${safeName}-roadmap.md`,
        filters: [{ name: "Markdown 文档", extensions: ["md"] }],
      });
      if (!picked) return;
      const rootGraph = rebuildRootGraph(
        scopeStackRef.current,
        nodesRef.current,
        edgesRef.current
      );
      const md = exportProjectToMarkdown(
        projectName,
        projectSummary,
        rootGraph.nodes,
        rootGraph.edges
      );
      await invoke("write_text_file", { path: picked, content: md });
      showToast("已成功导出 Markdown 项目大纲！");
    } catch (err) {
      showToast(`导出 Markdown 失败：${String(err)}`);
    }
  }, [projectName, projectSummary, nodes, edges, showToast]);

  // Export 2x Retina PNG
  const handleExportPng = useCallback(async () => {
    setExportMenuOpen(false);
    try {
      const viewportEl = document.querySelector(
        ".react-flow__viewport"
      ) as HTMLElement | null;
      if (!viewportEl || visibleNodes.length === 0) {
        showToast("画布为空，无法导出图片");
        return;
      }

      const safeName = projectName.replace(/[\\/:*?"<>|]/g, "_") || "devmap";
      const picked = await save({
        title: "导出高清 PNG 全景图",
        defaultPath: `${safeName}.png`,
        filters: [{ name: "PNG 高清图片", extensions: ["png"] }],
      });
      if (!picked) return;

      const nodesBounds = getNodesBounds(visibleNodes);
      const pad = 90;
      const imageWidth = Math.max(1200, Math.round(nodesBounds.width + pad * 2));
      const imageHeight = Math.max(720, Math.round(nodesBounds.height + pad * 2));
      const viewport = getViewportForBounds(
        nodesBounds,
        imageWidth,
        imageHeight,
        0.5,
        2,
        0.12
      );

      const dataUrl = await toPng(viewportEl, {
        backgroundColor: isDark ? "#0B0D12" : "#F6F8FC",
        width: imageWidth,
        height: imageHeight,
        pixelRatio: 2,
        style: {
          width: `${imageWidth}px`,
          height: `${imageHeight}px`,
          transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.zoom})`,
        },
      });

      const base64 = dataUrl.split(",")[1];
      const binaryStr = atob(base64);
      const bytes = new Array<number>(binaryStr.length);
      for (let i = 0; i < binaryStr.length; i++) {
        bytes[i] = binaryStr.charCodeAt(i);
      }
      await invoke("write_binary_file", { path: picked, data: bytes });
      showToast("已导出 2K 高清 PNG 全景图！");
    } catch (err) {
      showToast(`导出 PNG 失败：${String(err)}`);
    }
  }, [projectName, visibleNodes, isDark, showToast]);

  // Auto-restore all previously open tabs on startup
  const didAutoRestoreRef = useRef(false);
  useEffect(() => {
    if (didAutoRestoreRef.current) return;
    didAutoRestoreRef.current = true;

    const restore = async () => {
      try {
        const rawTabs = localStorage.getItem(OPEN_TABS_STORAGE_KEY);
        if (rawTabs) {
          const parsed = JSON.parse(rawTabs) as {
            paths?: string[];
            activePath?: string | null;
          };
          const paths = Array.isArray(parsed.paths) ? parsed.paths : [];
          if (paths.length > 0) {
            const loadedTabs: BlueprintTab[] = [];
            for (const p of paths) {
              try {
                const raw = await invoke<string>("read_map_file", { path: p });
                const loaded = deserializeDevMap(raw);
                loadedTabs.push({
                  id: `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
                  filePath: p,
                  projectName: loaded.projectName,
                  projectSummary: loaded.projectSummary,
                  nodes: loaded.nodes,
                  edges: loaded.edges,
                  isDirty: false,
                  isStarter: false,
                });
              } catch {
                // Skip deleted/moved files silently
              }
            }
            if (loadedTabs.length > 0) {
              const target =
                loadedTabs.find((t) => t.filePath === parsed.activePath) ??
                loadedTabs[0];
              await activateTab(target, loadedTabs);
              return;
            }
          }
        }
      } catch {
        // fallback to last single file
      }

      const lastPath = localStorage.getItem(LAST_FILE_STORAGE_KEY);
      if (lastPath) {
        await loadFromPath(lastPath, true);
      }
    };

    restore();
  }, [activateTab, loadFromPath]);

  useEffect(() => {
    const unlistenPromise = listen<{ path: string; content: string }>(
      "devmap-file-changed",
      (event) => {
        if (event.payload.path !== currentFilePathRef.current) return;
        try {
          const loaded = deserializeDevMap(event.payload.content);
          skipAutoSaveRef.current = true;
          setProjectName(loaded.projectName);
          setProjectSummary(loaded.projectSummary);
          setScopeStack([]);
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

  // Global keyboard shortcuts: Ctrl+S, Ctrl+Z, Ctrl+Y / Ctrl+Shift+Z, Space (pan), Esc (clear selection)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditingText =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        handleSave(false);
        return;
      }

      if (isEditingText) return;

      if (e.code === "Space" && !e.repeat) {
        e.preventDefault();
        setSpacePressed(true);
        return;
      }

      if (e.key === "Escape") {
        handleClearSelection();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "g") {
        e.preventDefault();
        handleGroupSelected();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        handleRedo();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        setSpacePressed(false);
      }
    };

    const onWindowBlur = () => {
      setSpacePressed(false);
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onWindowBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onWindowBlur);
    };
  }, [handleSave, handleUndo, handleRedo, handleClearSelection, handleGroupSelected]);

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
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#F6F8FC] dark:bg-[#0B0D12]">
      {/* Browser-style Multi-Blueprint Tab Bar */}
      <TabBar
        tabs={tabs}
        activeTabId={activeTabId}
        onSelectTab={handleSelectTab}
        onCloseTab={handleCloseTab}
        onNewTab={handleNewTab}
      />

      {/* Canvas Workspace */}
      <div
        ref={canvasWrapperRef}
        onPointerDown={handleCanvasPointerDown}
        className={`relative flex-1 overflow-hidden ${
          spacePressed ? "cad-pan-mode" : ""
        }`}
      >
        {/* Floating Top Bar */}
        <header className="pointer-events-none absolute top-3 left-4 right-4 z-20 flex items-center justify-between gap-3">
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
              <p className="max-w-[300px] truncate text-[11px] text-slate-500 dark:text-slate-400">
                {currentFilePath
                  ? currentFilePath
                  : "未绑定本地文件 · 点击「保存」创建 devmap.json"}
              </p>
            </div>
          </div>

          {/* Right: Primary Actions */}
          <div className="pointer-events-auto relative flex items-center gap-1 rounded-xl border border-slate-200 bg-white/92 p-1.5 shadow-lg backdrop-blur-md dark:border-[#23293B] dark:bg-[#121621]/92 dark:shadow-xl">
            <button
              type="button"
              onClick={handleAddNode}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-500 px-3 py-1.5 text-xs font-medium text-white shadow-sm transition hover:bg-indigo-400 active:scale-[0.98]"
            >
              <Plus className="h-3.5 w-3.5" />
              新建模块
            </button>

            <button
              type="button"
              title="一键自动整齐排版（主线分层 + 实验分支归位）"
              onClick={handleAutoLayout}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/5 dark:hover:text-white"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              自动排版
            </button>

            <div className="mx-0.5 h-5 w-px bg-slate-200 dark:bg-[#23293B]" />

            <button
              type="button"
              title="撤销 (Ctrl+Z)"
              disabled={past.length === 0}
              onClick={handleUndo}
              className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-35 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-white"
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              title="重做 (Ctrl+Y)"
              disabled={future.length === 0}
              onClick={handleRedo}
              className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-35 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-white"
            >
              <Redo2 className="h-3.5 w-3.5" />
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

            {/* Export dropdown */}
            <div className="relative">
              <button
                type="button"
                title="导出高清 PNG 图片或 Markdown 项目大纲"
                onClick={() => setExportMenuOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/5 dark:hover:text-white"
              >
                <Download className="h-3.5 w-3.5" />
                导出
              </button>

              {exportMenuOpen && (
                <div className="absolute right-0 mt-2 w-48 overflow-hidden rounded-xl border border-slate-200 bg-white p-1.5 shadow-2xl dark:border-[#23293B] dark:bg-[#141926]">
                  <button
                    type="button"
                    onClick={handleExportPng}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 transition hover:bg-indigo-50 hover:text-indigo-700 dark:text-slate-200 dark:hover:bg-indigo-500/15 dark:hover:text-indigo-200"
                  >
                    <ImageIcon className="h-3.5 w-3.5 text-indigo-500" />
                    导出高清 PNG 全景图
                  </button>
                  <button
                    type="button"
                    onClick={handleExportMarkdown}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 transition hover:bg-indigo-50 hover:text-indigo-700 dark:text-slate-200 dark:hover:bg-indigo-500/15 dark:hover:text-indigo-200"
                  >
                    <FileText className="h-3.5 w-3.5 text-emerald-500" />
                    导出 Markdown 大纲
                  </button>
                </div>
              )}
            </div>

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

        {/* Simulink-style Subsystem Scope Breadcrumb Bar */}
        {scopeStack.length > 0 && (
          <div className="pointer-events-auto absolute top-[68px] left-4 z-20 flex items-center gap-1.5 rounded-xl border border-violet-500/35 bg-white/95 px-3 py-1.5 text-xs shadow-lg backdrop-blur-md dark:border-violet-400/35 dark:bg-[#171429]/95">
            <button
              type="button"
              onClick={() => handleNavigateScope(scopeStack.length - 1)}
              className="inline-flex items-center gap-1 rounded-lg bg-violet-500/15 px-2 py-1 text-[11px] font-medium text-violet-700 transition hover:bg-violet-500/25 dark:text-violet-200"
            >
              <ArrowLeft className="h-3 w-3" />
              返回上一级
            </button>

            <div className="mx-1 h-4 w-px bg-violet-300/40 dark:bg-violet-500/30" />

            <button
              type="button"
              onClick={() => handleNavigateScope(0)}
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
            >
              <Home className="h-3 w-3" />
              主蓝图
            </button>

            {scopeStack.map((frame, idx) => {
              const isLast = idx === scopeStack.length - 1;
              return (
                <div key={frame.subsystemNodeId} className="flex items-center gap-1">
                  <ChevronRight className="h-3 w-3 text-slate-400" />
                  {isLast ? (
                    <span className="inline-flex items-center gap-1 rounded bg-violet-500/15 px-2 py-0.5 text-[11px] font-semibold text-violet-700 dark:text-violet-200">
                      <Layers className="h-3 w-3" />
                      {frame.subsystemLabel}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleNavigateScope(idx + 1)}
                      className="rounded px-1.5 py-0.5 text-[11px] font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
                    >
                      {frame.subsystemLabel}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Toast Notification */}
        {toast && (
          <div className="pointer-events-none absolute top-[72px] left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-full border border-indigo-500/35 bg-white/95 px-4 py-2 text-xs font-medium text-indigo-700 shadow-xl backdrop-blur-md dark:border-indigo-500/40 dark:bg-[#151B2B]/95 dark:text-indigo-100">
            <Sparkles className="h-3.5 w-3.5 text-indigo-500 dark:text-indigo-400" />
            {toast}
          </div>
        )}

        {/* Multi-selection Floating Action Bar */}
        {selectedNodes.length > 1 && (
          <div className="pointer-events-auto absolute bottom-12 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-2xl border border-indigo-500/35 bg-white/95 px-3.5 py-2 text-xs shadow-2xl backdrop-blur-md dark:border-indigo-400/35 dark:bg-[#141A29]/95">
            <span className="font-semibold text-indigo-600 dark:text-indigo-300">
              已选中 {selectedNodes.length} 个模块
            </span>
            <span className="text-[11px] text-slate-400 dark:text-slate-500">
              拖动任意已选卡片即可整体移动
            </span>

            <button
              type="button"
              title="将所选模块合并为一个子系统大节点 (Ctrl+G)"
              onClick={handleGroupSelected}
              className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-2.5 py-1 text-[11px] font-semibold text-white shadow-sm transition hover:bg-violet-500"
            >
              <Layers className="h-3 w-3" />
              合并为模块组 (Ctrl+G)
            </button>

            <div className="mx-1 h-4 w-px bg-slate-200 dark:bg-[#262F45]" />

            <div className="flex items-center gap-1">
              {STATUS_ORDER.map((st) => (
                <button
                  key={st}
                  type="button"
                  title={`批量设为「${STATUS_META[st].label}」`}
                  onClick={() => handleBatchStatus(st)}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${STATUS_META[st].dotClass}`} />
                  {STATUS_META[st].label}
                </button>
              ))}
            </div>

            <div className="mx-1 h-4 w-px bg-slate-200 dark:bg-[#262F45]" />

            <button
              type="button"
              title="批量删除所选模块"
              onClick={handleBatchDelete}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-rose-600 transition hover:bg-rose-500/15 dark:text-rose-400"
            >
              <Trash2 className="h-3 w-3" />
              删除
            </button>

            <button
              type="button"
              title="取消多选 (Esc)"
              onClick={handleClearSelection}
              className="rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* CAD Bidirectional Selection Box Overlay */}
        {cadBox && (
          <div
            className="pointer-events-none absolute z-30"
            style={{
              left: Math.min(cadBox.startX, cadBox.currentX),
              top: Math.min(cadBox.startY, cadBox.currentY),
              width: Math.abs(cadBox.currentX - cadBox.startX),
              height: Math.abs(cadBox.currentY - cadBox.startY),
              border: cadBox.isCrossing
                ? "1.5px dashed #10b981"
                : "1.5px solid #3b82f6",
              backgroundColor: cadBox.isCrossing
                ? "rgba(16, 185, 129, 0.14)"
                : "rgba(59, 130, 246, 0.14)",
              borderRadius: "4px",
            }}
          >
            <div
              className={`absolute -top-6 left-0 whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-medium shadow-sm ${
                cadBox.isCrossing
                  ? "bg-emerald-500 text-white"
                  : "bg-blue-500 text-white"
              }`}
            >
              {cadBox.isCrossing
                ? `交叉框选（碰触即选）· ${cadBox.hitCount}`
                : `窗口框选（完全包含）· ${cadBox.hitCount}`}
            </div>
          </div>
        )}

        {/* Subtle bottom-center hint */}
        <div className="pointer-events-none absolute bottom-4 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-full border border-slate-200 bg-white/85 px-4 py-1.5 text-[11px] text-slate-500 backdrop-blur-md dark:border-[#23293B] dark:bg-[#121621]/85 dark:text-slate-400">
          CAD 框选：左键左→右蓝框全包 / 右→左绿框碰触即选 · 中键/右键/空格+左键平移画布 · 选中后直接整体拖动
        </div>

        {/* Main Infinite Canvas */}
        <ReactFlow
          nodes={visibleNodes}
          edges={visibleEdges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          panOnDrag={spacePressed ? [0, 1, 2] : [1, 2]}
          selectionOnDrag={false}
          multiSelectionKeyCode={["Shift", "Control", "Meta"]}
          onNodeDragStart={() => pushHistory()}
          onSelectionDragStart={() => pushHistory()}
          onPaneContextMenu={(e) => e.preventDefault()}
          onNodesChange={(changes) => {
            const removedIds = changes
              .filter((c) => c.type === "remove")
              .map((c) => c.id);
            if (removedIds.length > 0) {
              pushHistory();
              markDirty();
              setSelectedNodeId((curr) =>
                curr && removedIds.includes(curr) ? null : curr
              );
            }
            onNodesChange(changes);
            if (changes.some((c) => c.type === "position" && c.dragging === false)) {
              markDirty();
            }
          }}
          onEdgesChange={(changes) => {
            if (changes.some((c) => c.type === "remove")) {
              pushHistory();
              markDirty();
            }
            onEdgesChange(changes);
          }}
          onConnect={onConnect}
          onSelectionChange={({ nodes: selNodes }) => {
            if (selNodes.length === 1) {
              setSelectedNodeId(selNodes[0].id);
            } else {
              setSelectedNodeId(null);
            }
          }}
          onNodeClick={(_e, node) => {
            setExportMenuOpen(false);
            if (!(_e.shiftKey || _e.ctrlKey || _e.metaKey)) {
              setSelectedNodeId(node.id);
            }
          }}
          onPaneClick={() => {
            if (justBoxSelectedRef.current) return;
            setSelectedNodeId(null);
            setExportMenuOpen(false);
          }}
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
            onNewProject={handleNewTab}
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
            onEnterSubsystem={handleEnterSubsystem}
            onUngroupSubsystem={handleUngroupSubsystem}
            onCopyNodeForAi={handleCopyNodeForAi}
            onDeleteNode={handleDelete}
          />
        )}
      </div>
    </div>
  );
}
