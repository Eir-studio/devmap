import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ReactFlow,
  Background,
  BackgroundVariant,
  MiniMap,
  addEdge,
  reconnectEdge,
  getNodesBounds,
  getViewportForBounds,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type Edge,
  type Viewport,
} from "@xyflow/react";
import { toPng } from "html-to-image";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open, save } from "@tauri-apps/plugin-dialog";
import {
  Copy,
  Sparkles,
  Trash2,
  X,
  Layers,
  Bookmark,
} from "lucide-react";
import { ModuleNode } from "./components/ModuleNode";
import {
  FlowEdge,
  FlowConnectionLine,
  ReconnectingEdgeContext,
} from "./components/FlowEdge";
import { NodeInspector } from "./components/NodeInspector";
import { NodeTemplatesPopover } from "./components/NodeTemplatesPopover";
import { TabBar, type BuildInfo } from "./components/TabBar";
import {
  RecentProjectsSidebar,
  type RecentProject,
} from "./components/RecentProjectsSidebar";
import {
  STATUS_META,
  STATUS_ORDER,
  computeNextStepIds,
  deserializeDevMap,
  makeEdgeStyle,
  serializeDevMap,
  summarizeSubGraph,
  type ChecklistItem,
  type ModuleFlowNode,
  type NodeStatus,
  type ProjectAiConfig,
  type SubGraphBoundaryLink,
} from "./types/devmap";
import { DEV_MAP_PLUGINS } from "./plugins/registry";
import type { DevMapPluginHost } from "./plugins/types";
import type { NodeNoteImage } from "./plugins/note-images/types";
import {
  FloatingBottomDock,
  FloatingTopIslands,
  FloatingZoomMinimapIsland,
  MINIMAP_OPEN_STORAGE_KEY,
  SpatialCanvasProvider,
  type CanvasToolMode,
} from "./plugins/spatial-ui";
import { autoLayoutNodes } from "./utils/autoLayout";
import { exportProjectToMarkdown } from "./utils/exportMarkdown";
import {
  NODE_CLIPBOARD_STORAGE_KEY,
  NODE_TEMPLATES_STORAGE_KEY,
  TEMPLATE_RESET_STATUS_KEY,
  buildClipboardPayload,
  createTemplateFromSelection,
  instantiateCopiedNodes,
  loadStoredClipboard,
  parseClipboardPayload,
  saveStoredClipboard,
  type DevMapClipboardPayload,
  type NodeTemplateItem,
} from "./utils/nodeClipboard";
import {
  buildDefaultSavePath,
  getFileName,
  sameFilePath,
} from "./utils/pathUtils";

const RECENT_STORAGE_KEY = "devmap_recent_projects_v1";
const THEME_STORAGE_KEY = "devmap_theme_v1";
const LAST_FILE_STORAGE_KEY = "devmap_last_file_v1";
const OPEN_TABS_STORAGE_KEY = "devmap_open_tabs_v1";
const SESSION_STORAGE_KEY = "devmap_session_v2";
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
  projectAiConfig?: ProjectAiConfig;
  nodes: ModuleFlowNode[];
  edges: Edge[];
  isDirty: boolean;
  isStarter?: boolean;
  scopePath?: string[];
  viewport?: Viewport;
  showArchived?: boolean;
};

type PersistedTab = {
  id: string;
  filePath: string | null;
  projectName: string;
  projectSummary: string;
  projectAiConfig?: ProjectAiConfig;
  draft?: {
    nodes: ReturnType<typeof serializeDevMap>["nodes"];
    edges: ReturnType<typeof serializeDevMap>["edges"];
  };
  scopePath?: string[];
  viewport?: Viewport;
  showArchived?: boolean;
  isStarter?: boolean;
};

type PersistedSession = {
  version: 2;
  activeTabIndex: number;
  tabs: PersistedTab[];
  updatedAt: string;
};

type ScopeFrame = {
  subsystemNodeId: string;
  subsystemLabel: string;
  parentNodes: ModuleFlowNode[];
  parentEdges: Edge[];
};

type TabSaveSnapshot = {
  tabId: string;
  filePath: string;
  projectName: string;
  projectSummary: string;
  projectAiConfig?: ProjectAiConfig;
  nodes: ModuleFlowNode[];
  edges: Edge[];
  dirtyVersion?: number;
};

function isValidViewport(vp: unknown): vp is Viewport {
  if (!vp || typeof vp !== "object") return false;
  const v = vp as Partial<Viewport>;
  return (
    typeof v.x === "number" &&
    Number.isFinite(v.x) &&
    typeof v.y === "number" &&
    Number.isFinite(v.y) &&
    typeof v.zoom === "number" &&
    Number.isFinite(v.zoom) &&
    v.zoom > 0
  );
}

function resolveScopeFromPath(
  rootNodes: ModuleFlowNode[],
  rootEdges: Edge[],
  scopePath?: string[]
): {
  stack: ScopeFrame[];
  nodes: ModuleFlowNode[];
  edges: Edge[];
} {
  let curNodes = stripRuntimeCallbacks(rootNodes);
  let curEdges = cloneEdges(rootEdges);
  const stack: ScopeFrame[] = [];

  if (!scopePath || scopePath.length === 0) {
    return { stack, nodes: curNodes, edges: curEdges };
  }

  for (const subId of scopePath) {
    const target = curNodes.find((n) => n.id === subId);
    if (!target || !target.data.subGraph) break;
    stack.push({
      subsystemNodeId: target.id,
      subsystemLabel: target.data.label,
      parentNodes: stripRuntimeCallbacks(curNodes),
      parentEdges: cloneEdges(curEdges),
    });
    curNodes = stripRuntimeCallbacks(target.data.subGraph.nodes);
    curEdges = cloneEdges(target.data.subGraph.edges);
  }

  return { stack, nodes: curNodes, edges: curEdges };
}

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
    data: e.data
      ? {
          isExperiment: Boolean(
            (e.data as { isExperiment?: boolean }).isExperiment
          ),
        }
      : undefined,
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
  const { fitView, screenToFlowPosition, getNodes, getViewport, setViewport } =
    useReactFlow();
  const canvasWrapperRef = useRef<HTMLDivElement>(null);
  const skipAutoSaveRef = useRef(false);
  const justBoxSelectedRef = useRef(false);
  const hasRestoredRef = useRef(false);
  const persistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [spacePressed, setSpacePressed] = useState(false);
  const [toolMode, setToolMode] = useState<CanvasToolMode>("select");
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [minimapOpen, setMinimapOpen] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(MINIMAP_OPEN_STORAGE_KEY);
      return saved === null ? true : saved === "true";
    } catch {
      return true;
    }
  });
  const effectivePanMode = toolMode === "pan" || spacePressed;
  const [cadBox, setCadBox] = useState<CadSelectionBox | null>(null);
  const [isReconnectingEdge, setIsReconnectingEdge] = useState(false);
  const edgeReconnectSuccessfulRef = useRef(true);
  const isReconnectingEdgeRef = useRef(false);
  const reconnectCancelledRef = useRef(false);
  const isConnectingRef = useRef(false);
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
  const [templatesMenuOpen, setTemplatesMenuOpen] = useState(false);
  const [clipboardPayload, setClipboardPayload] =
    useState<DevMapClipboardPayload | null>(() => loadStoredClipboard());
  const [nodeTemplates, setNodeTemplates] = useState<NodeTemplateItem[]>([]);
  const [resetStatusOnInsert, setResetStatusOnInsert] = useState<boolean>(() => {
    const saved = localStorage.getItem(TEMPLATE_RESET_STATUS_KEY);
    return saved === null ? true : saved === "true";
  });

  const [projectName, setProjectName] = useState(initialTab.projectName);
  const [projectSummary, setProjectSummary] = useState(initialTab.projectSummary);
  const [projectAiConfig, setProjectAiConfig] = useState<
    ProjectAiConfig | undefined
  >(initialTab.projectAiConfig);
  const [editingProjectName, setEditingProjectName] = useState(false);

  const [currentFilePath, setCurrentFilePath] = useState<string | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [dirtyVersion, setDirtyVersion] = useState(0);
  const [showArchived, setShowArchived] = useState(false);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [menuCloseTick, setMenuCloseTick] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [buildInfo, setBuildInfo] = useState<BuildInfo | null>(null);

  useEffect(() => {
    let disposed = false;
    invoke<BuildInfo>("get_build_info")
      .then((info) => {
        if (!disposed) setBuildInfo(info);
      })
      .catch(() => {
        // Ignore when running outside Tauri
      });
    return () => {
      disposed = true;
    };
  }, []);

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
  const projectAiConfigRef = useRef(projectAiConfig);
  const currentFilePathRef = useRef(currentFilePath);
  const isDirtyRef = useRef(isDirty);
  const dirtyVersionRef = useRef(dirtyVersion);
  const showArchivedRef = useRef(showArchived);
  const activeTabIdRef = useRef(activeTabId);
  const tabsRef = useRef(tabs);
  const selectedNodeIdRef = useRef(selectedNodeId);
  const clipboardPayloadRef = useRef(clipboardPayload);

  useEffect(() => {
    nodesRef.current = nodes;
    edgesRef.current = edges;
    projectNameRef.current = projectName;
    projectSummaryRef.current = projectSummary;
    projectAiConfigRef.current = projectAiConfig;
    currentFilePathRef.current = currentFilePath;
    isDirtyRef.current = isDirty;
    dirtyVersionRef.current = dirtyVersion;
    showArchivedRef.current = showArchived;
    activeTabIdRef.current = activeTabId;
    tabsRef.current = tabs;
    scopeStackRef.current = scopeStack;
    selectedNodeIdRef.current = selectedNodeId;
    clipboardPayloadRef.current = clipboardPayload;
  }, [
    nodes,
    edges,
    projectName,
    projectSummary,
    projectAiConfig,
    currentFilePath,
    isDirty,
    dirtyVersion,
    showArchived,
    activeTabId,
    tabs,
    scopeStack,
    selectedNodeId,
    clipboardPayload,
  ]);

  const buildPersistedSession = useCallback(
    (nextTabs: BlueprintTab[], nextActiveId: string): PersistedSession => {
      const activeIdx = Math.max(
        0,
        nextTabs.findIndex((t) => t.id === nextActiveId)
      );
      const persistedTabs: PersistedTab[] = nextTabs.map((t) => {
        const base: PersistedTab = {
          id: t.id,
          filePath: t.filePath,
          projectName: t.projectName,
          projectSummary: t.projectSummary,
          ...(t.projectAiConfig ? { projectAiConfig: t.projectAiConfig } : {}),
          scopePath: t.scopePath && t.scopePath.length > 0 ? [...t.scopePath] : [],
          viewport: isValidViewport(t.viewport) ? { ...t.viewport } : undefined,
          showArchived: Boolean(t.showArchived),
          isStarter: Boolean(t.isStarter),
        };
        if (!t.filePath && !t.isStarter) {
          const serialized = serializeDevMap(
            t.projectName,
            t.projectSummary,
            t.nodes,
            t.edges,
            t.projectAiConfig
          );
          base.draft = {
            nodes: serialized.nodes,
            edges: serialized.edges,
          };
        }
        return base;
      });
      return {
        version: 2,
        activeTabIndex: activeIdx,
        tabs: persistedTabs,
        updatedAt: new Date().toISOString(),
      };
    },
    []
  );

  // Persist complete session (tabs, active tab, drafts, subsystem scope, viewport)
  // to both localStorage and Tauri app_data_dir/session.json
  const persistSessionNow = useCallback(
    async (nextTabs: BlueprintTab[], nextActiveId: string) => {
      if (!hasRestoredRef.current) return;
      const session = buildPersistedSession(nextTabs, nextActiveId);
      const json = JSON.stringify(session);

      try {
        localStorage.setItem(SESSION_STORAGE_KEY, json);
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
        } else if (filePaths.length === 0) {
          localStorage.removeItem(LAST_FILE_STORAGE_KEY);
        }
      } catch {
        // Ignore storage quota errors
      }

      try {
        await invoke("save_session_state", { content: json });
      } catch (err) {
        console.warn("save_session_state error:", err);
      }
    },
    [buildPersistedSession]
  );

  const persistOpenTabs = useCallback(
    (nextTabs: BlueprintTab[], nextActiveId: string) => {
      void persistSessionNow(nextTabs, nextActiveId);
    },
    [persistSessionNow]
  );

  // Snapshot active canvas into tabs state (always folding any open subsystem scope back to root)
  const snapshotActiveTabIntoList = useCallback(
    (list: BlueprintTab[]): BlueprintTab[] => {
      const aid = activeTabIdRef.current;
      const rootGraph = rebuildRootGraph(
        scopeStackRef.current,
        nodesRef.current,
        edgesRef.current
      );
      let currentViewport: Viewport | undefined;
      try {
        const vp = getViewport();
        if (isValidViewport(vp)) {
          currentViewport = { x: vp.x, y: vp.y, zoom: vp.zoom };
        }
      } catch {
        // Ignore if ReactFlow is not ready yet
      }
      const currentScopePath = scopeStackRef.current.map(
        (f) => f.subsystemNodeId
      );
      return list.map((t) =>
        t.id === aid
          ? {
              ...t,
              filePath: currentFilePathRef.current,
              projectName: projectNameRef.current,
              projectSummary: projectSummaryRef.current,
              projectAiConfig: projectAiConfigRef.current,
              nodes: rootGraph.nodes,
              edges: rootGraph.edges,
              isDirty: isDirtyRef.current,
              isStarter:
                Boolean(t.isStarter) &&
                !currentFilePathRef.current &&
                !isDirtyRef.current,
              scopePath: currentScopePath,
              viewport: currentViewport ?? t.viewport,
              showArchived: showArchivedRef.current,
            }
          : t
      );
    },
    [getViewport]
  );

  const schedulePersistSession = useCallback(
    (delayMs = 260) => {
      if (!hasRestoredRef.current) return;
      if (persistTimerRef.current) {
        clearTimeout(persistTimerRef.current);
      }
      persistTimerRef.current = setTimeout(() => {
        persistTimerRef.current = null;
        const latestList = snapshotActiveTabIntoList(tabsRef.current);
        void persistSessionNow(latestList, activeTabIdRef.current);
      }, delayMs);
    },
    [snapshotActiveTabIntoList, persistSessionNow]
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

  const showToast = useCallback((msg: string, durationMs = 2600) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(msg);
    toastTimerRef.current = setTimeout(() => {
      toastTimerRef.current = null;
      setToast((prev) => (prev === msg ? null : prev));
    }, durationMs);
  }, []);

  const markDirty = useCallback(() => {
    dirtyVersionRef.current += 1;
    isDirtyRef.current = true;
    setDirtyVersion(dirtyVersionRef.current);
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

  // Persist resetStatusOnInsert toggle
  useEffect(() => {
    localStorage.setItem(
      TEMPLATE_RESET_STATUS_KEY,
      resetStatusOnInsert ? "true" : "false"
    );
  }, [resetStatusOnInsert]);

  // Load persisted common node templates on startup (prefer Rust node_templates.json)
  useEffect(() => {
    const loadTemplates = async () => {
      let raw: string | null = null;
      try {
        raw = await invoke<string | null>("load_node_templates");
      } catch {
        // Fallback to localStorage outside Tauri
      }
      if (!raw) {
        try {
          raw = localStorage.getItem(NODE_TEMPLATES_STORAGE_KEY);
        } catch {
          raw = null;
        }
      }
      if (!raw) return;
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setNodeTemplates(parsed as NodeTemplateItem[]);
        }
      } catch {
        // Ignore corrupted JSON
      }
    };
    void loadTemplates();
  }, []);

  const persistNodeTemplates = useCallback(async (next: NodeTemplateItem[]) => {
    setNodeTemplates(next);
    const json = JSON.stringify(next, null, 2);
    try {
      localStorage.setItem(NODE_TEMPLATES_STORAGE_KEY, json);
    } catch {
      // Ignore quota errors
    }
    try {
      await invoke("save_node_templates", { content: json });
    } catch (err) {
      console.warn("save_node_templates error:", err);
    }
  }, []);

  const getViewportCenterFlowPos = useCallback(() => {
    let centerPos = { x: 380, y: 260 };
    const rect = canvasWrapperRef.current?.getBoundingClientRect();
    if (rect && rect.width > 0 && rect.height > 0) {
      const inspectorReserve = selectedNodeIdRef.current ? 356 : 0;
      const usableWidth = Math.max(320, rect.width - inspectorReserve);
      const centerScreen = {
        x: rect.left + usableWidth / 2,
        y: rect.top + rect.height / 2,
      };
      centerPos = screenToFlowPosition(centerScreen);
    }
    return centerPos;
  }, [screenToFlowPosition]);

  const handleCopyNodes = useCallback(
    async (explicitNodes?: ModuleFlowNode[]) => {
      const currentNodes = nodesRef.current;
      let targetNodes = explicitNodes;
      if (!targetNodes || targetNodes.length === 0) {
        const selected = currentNodes.filter(
          (n) => n.selected && (showArchivedRef.current || !n.data.archived)
        );
        if (selected.length > 0) {
          targetNodes = selected;
        } else if (selectedNodeIdRef.current) {
          const single = currentNodes.find(
            (n) => n.id === selectedNodeIdRef.current
          );
          if (single) targetNodes = [single];
        }
      }
      if (!targetNodes || targetNodes.length === 0) {
        showToast("请先选中要复制的节点");
        return;
      }

      const payload = buildClipboardPayload(
        targetNodes,
        edgesRef.current,
        projectNameRef.current
      );
      setClipboardPayload(payload);
      saveStoredClipboard(payload);

      try {
        await navigator.clipboard.writeText(JSON.stringify(payload));
      } catch {
        // Fallback already stored in localStorage
      }

      showToast(
        `已复制 ${targetNodes.length} 个节点（可切换到其他项目按 Ctrl+V 粘贴）`
      );
    },
    [showToast]
  );

  const handleCopyNodeById = useCallback(
    (id: string) => {
      const target = nodesRef.current.find((n) => n.id === id);
      if (target) {
        void handleCopyNodes([target]);
      }
    },
    [handleCopyNodes]
  );

  const handlePasteNodes = useCallback(
    (externalText?: string) => {
      let payload = parseClipboardPayload(externalText);
      if (!payload) {
        const stored = loadStoredClipboard();
        const inMem = clipboardPayloadRef.current;
        if (stored && inMem) {
          payload = stored.copiedAt >= inMem.copiedAt ? stored : inMem;
        } else {
          payload = stored ?? inMem;
        }
      }
      if (!payload || payload.nodes.length === 0) {
        showToast("剪贴板中暂无可粘贴的 DevMap 节点");
        return;
      }

      setClipboardPayload(payload);
      pushHistory();
      const pasted = instantiateCopiedNodes(
        payload,
        nodesRef.current,
        getViewportCenterFlowPos(),
        { resetStatus: false, clearLinkedFiles: false }
      );
      if (pasted.nodes.length === 0) return;

      const nextNodes = [
        ...nodesRef.current.map((n) => (n.selected ? { ...n, selected: false } : n)),
        ...pasted.nodes,
      ];
      const nextEdges = [...edgesRef.current, ...pasted.edges];
      nodesRef.current = nextNodes;
      edgesRef.current = nextEdges;
      setNodes(nextNodes);
      setEdges(nextEdges);
      setSelectedNodeId(pasted.nodes.length === 1 ? pasted.nodes[0].id : null);
      markDirty();
      showToast(`已粘贴 ${pasted.nodes.length} 个节点（支持 Ctrl+Z 撤销）`);
    },
    [
      pushHistory,
      getViewportCenterFlowPos,
      setNodes,
      setEdges,
      markDirty,
      showToast,
    ]
  );

  const handleSaveNodesToTemplates = useCallback(
    (explicitNodes?: ModuleFlowNode[]) => {
      const currentNodes = nodesRef.current;
      let targetNodes = explicitNodes;
      if (!targetNodes || targetNodes.length === 0) {
        const selected = currentNodes.filter(
          (n) => n.selected && (showArchivedRef.current || !n.data.archived)
        );
        if (selected.length > 0) {
          targetNodes = selected;
        } else if (selectedNodeIdRef.current) {
          const single = currentNodes.find(
            (n) => n.id === selectedNodeIdRef.current
          );
          if (single) targetNodes = [single];
        }
      }
      if (!targetNodes || targetNodes.length === 0) {
        showToast("请先选中要收藏的节点");
        return;
      }

      const tpl = createTemplateFromSelection(
        targetNodes,
        edgesRef.current,
        projectNameRef.current
      );
      void persistNodeTemplates([tpl, ...nodeTemplates]);
      showToast(`已收藏「${tpl.name}」到常用节点库`);
    },
    [nodeTemplates, persistNodeTemplates, showToast]
  );

  const handleInsertTemplate = useCallback(
    (tpl: NodeTemplateItem) => {
      pushHistory();
      const inserted = instantiateCopiedNodes(
        { nodes: tpl.nodes, edges: tpl.edges },
        nodesRef.current,
        getViewportCenterFlowPos(),
        { resetStatus: resetStatusOnInsert, clearLinkedFiles: true }
      );
      if (inserted.nodes.length === 0) return;

      const nextNodes = [
        ...nodesRef.current.map((n) => (n.selected ? { ...n, selected: false } : n)),
        ...inserted.nodes,
      ];
      const nextEdges = [...edgesRef.current, ...inserted.edges];
      nodesRef.current = nextNodes;
      edgesRef.current = nextEdges;
      setNodes(nextNodes);
      setEdges(nextEdges);
      setSelectedNodeId(
        inserted.nodes.length === 1 ? inserted.nodes[0].id : null
      );
      markDirty();
      setTemplatesMenuOpen(false);
      showToast(`已从常用库插入「${tpl.name}」`);
    },
    [
      pushHistory,
      getViewportCenterFlowPos,
      resetStatusOnInsert,
      setNodes,
      setEdges,
      markDirty,
      showToast,
    ]
  );

  const handleDeleteTemplate = useCallback(
    (id: string) => {
      const target = nodeTemplates.find((t) => t.id === id);
      const next = nodeTemplates.filter((t) => t.id !== id);
      void persistNodeTemplates(next);
      if (target) {
        showToast(`已从常用库移除「${target.name}」`);
      }
    },
    [nodeTemplates, persistNodeTemplates, showToast]
  );

  const recordRecentProject = useCallback((name: string, path: string) => {
    setRecentProjects((prev) => {
      const filtered = prev.filter((p) => !sameFilePath(p.path, path));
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
      const next = prev.filter((p) => !sameFilePath(p.path, path));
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

  const captureActiveTabSnapshot = useCallback(
    (overrideFilePath?: string): TabSaveSnapshot | null => {
      const filePath = overrideFilePath ?? currentFilePathRef.current;
      if (!filePath) return null;
      const rootGraph = rebuildRootGraph(
        scopeStackRef.current,
        nodesRef.current,
        edgesRef.current
      );
      return {
        tabId: activeTabIdRef.current,
        filePath,
        projectName: projectNameRef.current,
        projectSummary: projectSummaryRef.current,
        projectAiConfig: projectAiConfigRef.current,
        nodes: rootGraph.nodes,
        edges: rootGraph.edges,
        dirtyVersion: dirtyVersionRef.current,
      };
    },
    []
  );

  const writeTabSnapshot = useCallback(
    async (snapshot: TabSaveSnapshot, silent = false) => {
      const payload = serializeDevMap(
        snapshot.projectName,
        snapshot.projectSummary,
        snapshot.nodes,
        snapshot.edges,
        snapshot.projectAiConfig
      );
      const content = JSON.stringify(payload, null, 2);
      await invoke("write_map_file", { path: snapshot.filePath, content });
      recordRecentProject(snapshot.projectName, snapshot.filePath);

      const isCurrentActive = activeTabIdRef.current === snapshot.tabId;
      const noNewEditsWhileSaving =
        !isCurrentActive ||
        snapshot.dirtyVersion === undefined ||
        dirtyVersionRef.current === snapshot.dirtyVersion;

      if (isCurrentActive && noNewEditsWhileSaving) {
        isDirtyRef.current = false;
        setIsDirty(false);
      }

      const baseList = isCurrentActive
        ? snapshotActiveTabIntoList(tabsRef.current)
        : tabsRef.current;
      const updatedTabs = baseList.map((t) =>
        t.id === snapshot.tabId
          ? {
              ...t,
              filePath: snapshot.filePath,
              projectName: snapshot.projectName,
              projectSummary: snapshot.projectSummary,
              projectAiConfig: snapshot.projectAiConfig,
              isDirty: noNewEditsWhileSaving ? false : t.isDirty,
              isStarter: false,
            }
          : t
      );
      tabsRef.current = updatedTabs;
      setTabs(updatedTabs);
      persistOpenTabs(updatedTabs, activeTabIdRef.current);

      if (!silent) {
        showToast(`已保存到：${getFileName(snapshot.filePath)}`);
      }
    },
    [recordRecentProject, snapshotActiveTabIntoList, persistOpenTabs, showToast]
  );

  const flushActiveTabIfDirty = useCallback(async () => {
    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    if (
      !currentFilePathRef.current ||
      !isDirtyRef.current ||
      skipAutoSaveRef.current
    ) {
      return;
    }
    const snap = captureActiveTabSnapshot();
    if (!snap) return;
    try {
      await writeTabSnapshot(snap, true);
    } catch (err) {
      showToast(`自动保存失败：${String(err)}`);
    }
  }, [captureActiveTabSnapshot, writeTabSnapshot, showToast]);

  const activateTab = useCallback(
    async (
      tab: BlueprintTab,
      nextTabsList: BlueprintTab[],
      options?: { silentPersist?: boolean }
    ) => {
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
      if (persistTimerRef.current) {
        clearTimeout(persistTimerRef.current);
        persistTimerRef.current = null;
      }
      if (activateTimerRef.current) {
        clearTimeout(activateTimerRef.current);
        activateTimerRef.current = null;
      }

      skipAutoSaveRef.current = true;
      setHoveredNodeId(null);
      const resolved = resolveScopeFromPath(
        tab.nodes,
        tab.edges,
        tab.scopePath
      );

      // Synchronously update all refs before any await to prevent cross-tab save races
      tabsRef.current = nextTabsList;
      activeTabIdRef.current = tab.id;
      currentFilePathRef.current = tab.filePath;
      projectNameRef.current = tab.projectName;
      projectSummaryRef.current = tab.projectSummary;
      projectAiConfigRef.current = tab.projectAiConfig;
      scopeStackRef.current = resolved.stack;
      nodesRef.current = resolved.nodes;
      edgesRef.current = resolved.edges;
      showArchivedRef.current = Boolean(tab.showArchived);
      isDirtyRef.current = tab.isDirty;
      selectedNodeIdRef.current = null;

      setTabs(nextTabsList);
      setActiveTabId(tab.id);
      setCurrentFilePath(tab.filePath);
      setProjectName(tab.projectName);
      setProjectSummary(tab.projectSummary);
      setProjectAiConfig(tab.projectAiConfig);
      setScopeStack(resolved.stack);
      setNodes(resolved.nodes);
      setEdges(resolved.edges);
      setShowArchived(Boolean(tab.showArchived));
      setIsDirty(tab.isDirty);
      setSelectedNodeId(null);
      clearHistory();

      if (!options?.silentPersist) {
        persistOpenTabs(nextTabsList, tab.id);
      }

      if (tab.filePath) {
        await startWatching(tab.filePath);
      } else {
        await stopWatching();
      }

      const savedViewport = tab.viewport;
      activateTimerRef.current = setTimeout(() => {
        activateTimerRef.current = null;
        skipAutoSaveRef.current = false;
        if (isValidViewport(savedViewport)) {
          setViewport(savedViewport, { duration: 0 });
        } else {
          fitView({ padding: 0.25, duration: 240 });
        }
      }, 60);
    },
    [
      setNodes,
      setEdges,
      clearHistory,
      persistOpenTabs,
      startWatching,
      stopWatching,
      setViewport,
      fitView,
    ]
  );

  const handleSelectTab = useCallback(
    async (tabId: string) => {
      if (tabId === activeTabIdRef.current) return;
      await flushActiveTabIfDirty();
      const savedList = snapshotActiveTabIntoList(tabsRef.current);
      const target = savedList.find((t) => t.id === tabId);
      if (!target) return;
      await activateTab(target, savedList);
    },
    [flushActiveTabIfDirty, snapshotActiveTabIntoList, activateTab]
  );

  const handleNewTab = useCallback(async () => {
    await flushActiveTabIfDirty();
    const savedList = snapshotActiveTabIntoList(tabsRef.current);
    const blank = makeBlankTab();
    const nextList = [...savedList, blank];
    setSidebarOpen(false);
    await activateTab(blank, nextList);
    showToast("已新建项目标签页");
  }, [flushActiveTabIfDirty, snapshotActiveTabIntoList, activateTab, showToast]);

  const handleCloseTab = useCallback(
    async (tabId: string) => {
      if (tabId === activeTabIdRef.current) {
        await flushActiveTabIfDirty();
      }
      const savedList = snapshotActiveTabIntoList(tabsRef.current);
      const idx = savedList.findIndex((t) => t.id === tabId);
      if (idx === -1) return;

      const closingTab = savedList[idx];
      if (
        tabId !== activeTabIdRef.current &&
        closingTab.filePath &&
        closingTab.isDirty
      ) {
        try {
          await writeTabSnapshot(
            {
              tabId: closingTab.id,
              filePath: closingTab.filePath,
              projectName: closingTab.projectName,
              projectSummary: closingTab.projectSummary,
              projectAiConfig: closingTab.projectAiConfig,
              nodes: closingTab.nodes,
              edges: closingTab.edges,
            },
            true
          );
        } catch (err) {
          showToast(`关闭前保存失败：${String(err)}`);
        }
      }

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
        tabsRef.current = remaining;
        setTabs(remaining);
        persistOpenTabs(remaining, activeTabIdRef.current);
      }
    },
    [
      flushActiveTabIfDirty,
      snapshotActiveTabIntoList,
      writeTabSnapshot,
      activateTab,
      persistOpenTabs,
      showToast,
    ]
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
      setHoveredNodeId((curr) => (curr === id ? null : curr));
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
        noteImages: NodeNoteImage[];
        isExperiment: boolean;
        archived: boolean;
      }>
    ) => {
      if (
        patch.status !== undefined ||
        patch.checklist !== undefined ||
        patch.linkedFiles !== undefined ||
        patch.noteImages !== undefined ||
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
      setHoveredNodeId(null);
      clearHistory();

      setTimeout(() => {
        fitView({ padding: 0.28, duration: 240 });
        schedulePersistSession(320);
      }, 40);
    },
    [setNodes, setEdges, clearHistory, fitView, schedulePersistSession]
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
      setHoveredNodeId(null);
      clearHistory();

      setTimeout(() => {
        fitView({ padding: 0.25, duration: 240 });
        schedulePersistSession(320);
      }, 40);
    },
    [setNodes, setEdges, clearHistory, fitView, schedulePersistSession]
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
          onCopyNode: handleCopyNodeById,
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
    handleCopyNodeById,
    handleBranchExperiment,
    handleCycleStatus,
    handleEnterSubsystem,
    handleUngroupSubsystem,
  ]);

  const visibleNodeIdSet = useMemo(
    () => new Set(visibleNodes.map((n) => n.id)),
    [visibleNodes]
  );

  const handleDeleteEdge = useCallback(
    (edgeId: string) => {
      if (!edgesRef.current.some((e) => e.id === edgeId)) return;
      pushHistory();
      setEdges((eds) => eds.filter((e) => e.id !== edgeId));
      markDirty();
      showToast("已断开连线（支持 Ctrl+Z 撤销）");
    },
    [pushHistory, setEdges, markDirty, showToast]
  );

  const visibleEdges = useMemo(
    () =>
      edges
        .filter(
          (e) => visibleNodeIdSet.has(e.source) && visibleNodeIdSet.has(e.target)
        )
        .map((e) => ({
          ...e,
          type: "flow",
          markerEnd: undefined,
          data: {
            ...(e.data ?? {}),
            onDeleteEdge: handleDeleteEdge,
          },
        })),
    [edges, visibleNodeIdSet, handleDeleteEdge]
  );

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) ?? null,
    [nodes, selectedNodeId]
  );

  const selectedNodes = useMemo(
    () => nodes.filter((n) => n.selected && (showArchived || !n.data.archived)),
    [nodes, showArchived]
  );

  const highlightedFocusIds = useMemo(() => {
    const ids = new Set<string>(selectedNodes.map((n) => n.id));
    if (selectedNodeId) ids.add(selectedNodeId);
    return Array.from(ids);
  }, [selectedNodes, selectedNodeId]);

  const handleToggleMinimap = useCallback(() => {
    setMinimapOpen((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(MINIMAP_OPEN_STORAGE_KEY, String(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const handleClearSelection = useCallback(() => {
    setNodes((nds) => nds.map((n) => (n.selected ? { ...n, selected: false } : n)));
    setEdges((eds) => eds.map((e) => (e.selected ? { ...e, selected: false } : e)));
    setSelectedNodeId(null);
  }, [setNodes, setEdges]);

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
      if (e.button !== 0 || effectivePanMode) return;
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
          setTemplatesMenuOpen(false);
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
    [effectivePanMode, screenToFlowPosition, getNodes, setNodes]
  );

  const nodeTypes = useMemo(() => ({ module: ModuleNode }), []);
  const edgeTypes = useMemo(() => ({ flow: FlowEdge }), []);

  const isValidConnection = useCallback(
    (connection: Edge | Connection) =>
      Boolean(
        connection.source &&
          connection.target &&
          connection.source !== connection.target
      ),
    []
  );

  const onConnect = useCallback(
    (connection: Connection) => {
      if (
        !connection.source ||
        !connection.target ||
        connection.source === connection.target
      ) {
        return;
      }
      if (
        edgesRef.current.some(
          (e) =>
            e.source === connection.source && e.target === connection.target
        )
      ) {
        return;
      }
      pushHistory();
      const targetNode = nodesRef.current.find(
        (n) => n.id === connection.target
      );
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
    [pushHistory, setEdges, markDirty]
  );

  const handleConnectStart = useCallback(() => {
    isConnectingRef.current = true;
  }, []);

  const handleConnectEnd = useCallback(() => {
    isConnectingRef.current = false;
  }, []);

  const handleReconnectStart = useCallback(() => {
    edgeReconnectSuccessfulRef.current = false;
    reconnectCancelledRef.current = false;
    isReconnectingEdgeRef.current = true;
    setIsReconnectingEdge(true);
  }, []);

  const handleReconnect = useCallback(
    (oldEdge: Edge, newConnection: Connection) => {
      edgeReconnectSuccessfulRef.current = true;
      if (
        !newConnection.source ||
        !newConnection.target ||
        newConnection.source === newConnection.target
      ) {
        return;
      }
      if (
        newConnection.source === oldEdge.source &&
        newConnection.target === oldEdge.target
      ) {
        return;
      }

      const duplicateExists = edgesRef.current.some(
        (e) =>
          e.id !== oldEdge.id &&
          e.source === newConnection.source &&
          e.target === newConnection.target
      );
      if (duplicateExists) {
        pushHistory();
        setEdges((eds) => eds.filter((e) => e.id !== oldEdge.id));
        markDirty();
        showToast("目标连线已存在，已自动合并去重（支持 Ctrl+Z 撤销）");
        return;
      }

      pushHistory();
      const targetNode = nodesRef.current.find(
        (n) => n.id === newConnection.target
      );
      const isExp = Boolean(targetNode?.data.isExperiment);
      setEdges((eds) => {
        const storedOld = eds.find((e) => e.id === oldEdge.id) ?? oldEdge;
        const reconnected = reconnectEdge(storedOld, newConnection, eds);
        return reconnected.map((e) =>
          e.source === newConnection.source && e.target === newConnection.target
            ? { ...e, ...makeEdgeStyle(isExp) }
            : e
        );
      });
      markDirty();
      showToast("已重新连接节点（支持 Ctrl+Z 撤销）");
    },
    [pushHistory, setEdges, markDirty, showToast]
  );

  const handleReconnectEnd = useCallback(
    (_event: MouseEvent | TouchEvent, edge: Edge) => {
      isReconnectingEdgeRef.current = false;
      setIsReconnectingEdge(false);

      if (reconnectCancelledRef.current) {
        reconnectCancelledRef.current = false;
        edgeReconnectSuccessfulRef.current = true;
        showToast("已取消拖拽，保留原连线");
        return;
      }

      if (!edgeReconnectSuccessfulRef.current) {
        if (edgesRef.current.some((e) => e.id === edge.id)) {
          pushHistory();
          setEdges((eds) => eds.filter((e) => e.id !== edge.id));
          markDirty();
          showToast("已断开连线（支持 Ctrl+Z 撤销）");
        }
      }
      edgeReconnectSuccessfulRef.current = true;
    },
    [pushHistory, setEdges, markDirty, showToast]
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
        await flushActiveTabIfDirty();
        // If already open in a tab, switch directly to it
        const savedList = snapshotActiveTabIntoList(tabsRef.current);
        const existing = savedList.find((t) => sameFilePath(t.filePath, filePath));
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
          projectAiConfig: loaded.projectAiConfig,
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
    [
      flushActiveTabIfDirty,
      snapshotActiveTabIntoList,
      activateTab,
      recordRecentProject,
      showToast,
    ]
  );

  const handleSave = useCallback(
    async (forceSaveAs = false) => {
      try {
        const savingTabId = activeTabIdRef.current;
        const activeFilePath = currentFilePathRef.current;
        let targetPath = forceSaveAs ? null : activeFilePath;
        let isPickingNewPath = false;

        if (!targetPath) {
          isPickingNewPath = true;
          const otherPaths = [
            ...tabsRef.current
              .filter((t) => t.id !== savingTabId && Boolean(t.filePath))
              .map((t) => t.filePath as string),
            ...recentProjects
              .filter((p) => !sameFilePath(p.path, activeFilePath))
              .map((p) => p.path),
          ];

          const defaultPath = buildDefaultSavePath({
            projectName: projectNameRef.current,
            currentFilePath: activeFilePath,
            otherFilePaths: otherPaths,
            isSaveAs: forceSaveAs,
          });

          const picked = await save({
            title: forceSaveAs
              ? "另存为独立 DevMap 项目蓝图"
              : "保存 DevMap 项目蓝图",
            defaultPath,
            filters: [{ name: "DevMap JSON", extensions: ["json"] }],
          });
          if (!picked) return;

          if (activeTabIdRef.current !== savingTabId) {
            showToast("当前标签页已切换，已取消本次保存以避免写错项目", 3600);
            return;
          }

          const conflictTab = tabsRef.current.find(
            (t) => t.id !== savingTabId && sameFilePath(t.filePath, picked)
          );
          if (conflictTab) {
            showToast(
              `保存已阻止：该文件已在标签页「${conflictTab.projectName}」中打开，请为当前项目另选文件夹或文件名。`,
              4500
            );
            return;
          }

          targetPath = picked;
        }

        const snapshot = captureActiveTabSnapshot(targetPath);
        if (!snapshot) return;

        if (isPickingNewPath) {
          currentFilePathRef.current = targetPath;
          setCurrentFilePath(targetPath);
        }

        await writeTabSnapshot(snapshot, false);

        if (isPickingNewPath) {
          await startWatching(targetPath);
        }
      } catch (err) {
        showToast(`保存失败：${String(err)}`);
      }
    },
    [
      recentProjects,
      captureActiveTabSnapshot,
      writeTabSnapshot,
      startWatching,
      showToast,
    ]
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
        backgroundColor: isDark ? "#0B0D12" : "#F8FAFC",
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

  // Auto-restore full previous session (tabs, active tab, drafts, subsystem scope, viewport) on startup
  const didAutoRestoreRef = useRef(false);
  useEffect(() => {
    if (didAutoRestoreRef.current) return;
    didAutoRestoreRef.current = true;

    const parseV2Session = (raw: string | null): PersistedSession | null => {
      if (!raw) return null;
      try {
        const parsed = JSON.parse(raw) as Partial<PersistedSession>;
        if (parsed && parsed.version === 2 && Array.isArray(parsed.tabs)) {
          return {
            version: 2,
            activeTabIndex:
              typeof parsed.activeTabIndex === "number"
                ? parsed.activeTabIndex
                : 0,
            tabs: parsed.tabs,
            updatedAt: parsed.updatedAt ?? "",
          };
        }
      } catch {
        // ignore invalid JSON
      }
      return null;
    };

    const restore = async () => {
      try {
        // 1. Prefer Rust-persisted session.json in app_data_dir, fallback to localStorage v2
        let session: PersistedSession | null = null;
        try {
          const rustRaw = await invoke<string | null>("load_session_state");
          session = parseV2Session(rustRaw);
        } catch {
          // ignore if running outside Tauri or file missing
        }
        if (!session) {
          session = parseV2Session(localStorage.getItem(SESSION_STORAGE_KEY));
        }

        if (session && session.tabs.length > 0) {
          const loadedTabs: BlueprintTab[] = [];
          let resolvedActiveIndex = -1;

          for (let i = 0; i < session.tabs.length; i++) {
            const pt = session.tabs[i];
            if (pt.filePath) {
              try {
                const raw = await invoke<string>("read_map_file", {
                  path: pt.filePath,
                });
                const loaded = deserializeDevMap(raw);
                if (i === session.activeTabIndex) {
                  resolvedActiveIndex = loadedTabs.length;
                }
                loadedTabs.push({
                  id:
                    pt.id ||
                    `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
                  filePath: pt.filePath,
                  projectName: loaded.projectName,
                  projectSummary: loaded.projectSummary,
                  projectAiConfig: loaded.projectAiConfig,
                  nodes: loaded.nodes,
                  edges: loaded.edges,
                  isDirty: false,
                  isStarter: false,
                  scopePath: Array.isArray(pt.scopePath) ? pt.scopePath : [],
                  viewport: isValidViewport(pt.viewport)
                    ? pt.viewport
                    : undefined,
                  showArchived: Boolean(pt.showArchived),
                });
              } catch {
                // Skip deleted/moved files silently
              }
            } else if (pt.draft && Array.isArray(pt.draft.nodes)) {
              try {
                const draftPayload = JSON.stringify({
                  version: "1.0",
                  project: {
                    name: pt.projectName || "未命名新项目",
                    summary: pt.projectSummary || "",
                    ...(pt.projectAiConfig ? { aiConfig: pt.projectAiConfig } : {}),
                  },
                  nodes: pt.draft.nodes,
                  edges: pt.draft.edges ?? [],
                });
                const loaded = deserializeDevMap(draftPayload);
                if (i === session.activeTabIndex) {
                  resolvedActiveIndex = loadedTabs.length;
                }
                loadedTabs.push({
                  id:
                    pt.id ||
                    `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
                  filePath: null,
                  projectName: loaded.projectName,
                  projectSummary: loaded.projectSummary,
                  projectAiConfig: loaded.projectAiConfig,
                  nodes: loaded.nodes,
                  edges: loaded.edges,
                  isDirty: true,
                  isStarter: false,
                  scopePath: Array.isArray(pt.scopePath) ? pt.scopePath : [],
                  viewport: isValidViewport(pt.viewport)
                    ? pt.viewport
                    : undefined,
                  showArchived: Boolean(pt.showArchived),
                });
              } catch {
                // Skip corrupted draft
              }
            } else if (pt.isStarter) {
              const starter = makeStarterTab();
              if (i === session.activeTabIndex) {
                resolvedActiveIndex = loadedTabs.length;
              }
              loadedTabs.push({
                ...starter,
                scopePath: Array.isArray(pt.scopePath) ? pt.scopePath : [],
                viewport: isValidViewport(pt.viewport)
                  ? pt.viewport
                  : undefined,
                showArchived: Boolean(pt.showArchived),
              });
            }
          }

          if (loadedTabs.length > 0) {
            const safeIdx =
              resolvedActiveIndex >= 0 &&
              resolvedActiveIndex < loadedTabs.length
                ? resolvedActiveIndex
                : Math.min(
                    Math.max(0, session.activeTabIndex),
                    loadedTabs.length - 1
                  );
            hasRestoredRef.current = true;
            await activateTab(loadedTabs[safeIdx], loadedTabs, {
              silentPersist: true,
            });
            return;
          }
        }

        // 2. Fallback: migrate legacy v1 open tabs / last single file from localStorage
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
                  projectAiConfig: loaded.projectAiConfig,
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
              hasRestoredRef.current = true;
              await activateTab(target, loadedTabs);
              return;
            }
          }
        }
      } catch {
        // fallback to last single file
      }

      hasRestoredRef.current = true;
      const lastPath = localStorage.getItem(LAST_FILE_STORAGE_KEY);
      if (lastPath) {
        await loadFromPath(lastPath, true);
        return;
      }

      setTimeout(() => {
        fitView({ padding: 0.28, duration: 200 });
      }, 60);
    };

    restore();
  }, [activateTab, loadFromPath, fitView]);

  // Persist session changes (unsaved drafts, showArchived, etc.)
  useEffect(() => {
    if (!hasRestoredRef.current || skipAutoSaveRef.current) return;
    schedulePersistSession(400);
  }, [showArchived, isDirty, projectName, schedulePersistSession]);

  const snapshotActiveTabRef = useRef(snapshotActiveTabIntoList);
  snapshotActiveTabRef.current = snapshotActiveTabIntoList;
  const buildPersistedSessionRef = useRef(buildPersistedSession);
  buildPersistedSessionRef.current = buildPersistedSession;

  // Flush pending auto-save and exact page/viewport state when Rust requests shutdown
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let disposed = false;
    let isFlushing = false;

    const flushSyncFallback = () => {
      if (!hasRestoredRef.current) return;
      const latestList = snapshotActiveTabRef.current(tabsRef.current);
      const session = buildPersistedSessionRef.current(
        latestList,
        activeTabIdRef.current
      );
      try {
        localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
      } catch {
        // ignore
      }
    };

    window.addEventListener("beforeunload", flushSyncFallback);

    listen("devmap-flush-before-close", () => {
      if (isFlushing) return;
      isFlushing = true;

      if (persistTimerRef.current) {
        clearTimeout(persistTimerRef.current);
        persistTimerRef.current = null;
      }
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }

      let dirtyMaps: { path: string; content: string }[] = [];
      let sessionContent: string | null = null;

      try {
        const latestList = snapshotActiveTabRef.current(tabsRef.current);
        const flushedTabIds = new Set<string>();

        if (!skipAutoSaveRef.current) {
          const dirtyBoundTabs = latestList.filter(
            (t): t is BlueprintTab & { filePath: string } =>
              Boolean(t.filePath && t.isDirty)
          );
          dirtyMaps = dirtyBoundTabs.map((t) => {
            flushedTabIds.add(t.id);
            const payload = serializeDevMap(
              t.projectName,
              t.projectSummary,
              t.nodes,
              t.edges,
              t.projectAiConfig
            );
            return {
              path: t.filePath,
              content: JSON.stringify(payload, null, 2),
            };
          });
        }

        if (hasRestoredRef.current) {
          const finalTabs =
            flushedTabIds.size > 0
              ? latestList.map((t) =>
                  flushedTabIds.has(t.id) ? { ...t, isDirty: false } : t
                )
              : latestList;
          const session = buildPersistedSessionRef.current(
            finalTabs,
            activeTabIdRef.current
          );
          sessionContent = JSON.stringify(session);
          try {
            localStorage.setItem(SESSION_STORAGE_KEY, sessionContent);
          } catch {
            // ignore
          }
        }
      } catch (err) {
        console.error("关闭前生成持久化快照失败:", err);
      }

      void invoke("flush_and_exit", { dirtyMaps, sessionContent }).catch(
        () => {
          // Rust watchdog will exit automatically if IPC fails
        }
      );
    })
      .then((fn) => {
        if (disposed) {
          fn();
        } else {
          unlisten = fn;
        }
      })
      .catch(() => {
        // Ignore when not running inside Tauri window
      });

    return () => {
      disposed = true;
      window.removeEventListener("beforeunload", flushSyncFallback);
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    const unlistenPromise = listen<{ path: string; content: string }>(
      "devmap-file-changed",
      (event) => {
        if (!sameFilePath(event.payload.path, currentFilePathRef.current)) return;
        try {
          const loaded = deserializeDevMap(event.payload.content);
          skipAutoSaveRef.current = true;
          const currentScopePath = scopeStackRef.current.map(
            (f) => f.subsystemNodeId
          );
          const resolved = resolveScopeFromPath(
            loaded.nodes,
            loaded.edges,
            currentScopePath
          );
          setProjectName(loaded.projectName);
          setProjectSummary(loaded.projectSummary);
          projectAiConfigRef.current = loaded.projectAiConfig;
          setProjectAiConfig(loaded.projectAiConfig);
          scopeStackRef.current = resolved.stack;
          setScopeStack(resolved.stack);
          setNodes(resolved.nodes);
          setEdges(resolved.edges);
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
    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    if (!currentFilePath || !isDirty || skipAutoSaveRef.current) return;

    const scheduledTabId = activeTabIdRef.current;
    const scheduledPath = currentFilePath;
    autoSaveTimerRef.current = setTimeout(() => {
      autoSaveTimerRef.current = null;
      if (
        skipAutoSaveRef.current ||
        activeTabIdRef.current !== scheduledTabId ||
        !sameFilePath(currentFilePathRef.current, scheduledPath)
      ) {
        return;
      }
      const snap = captureActiveTabSnapshot(scheduledPath);
      if (!snap) return;
      writeTabSnapshot(snap, true).catch((err) =>
        console.error("自动保存失败:", err)
      );
    }, 650);

    return () => {
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
    };
  }, [
    currentFilePath,
    isDirty,
    dirtyVersion,
    captureActiveTabSnapshot,
    writeTabSnapshot,
  ]);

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
        handleSave(e.shiftKey);
        return;
      }

      if (isEditingText) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "c") {
        const hasTextSelection = Boolean(window.getSelection()?.toString());
        const hasSelectedNode =
          nodesRef.current.some((n) => n.selected) ||
          Boolean(selectedNodeIdRef.current);
        if (!hasTextSelection && hasSelectedNode) {
          e.preventDefault();
          void handleCopyNodes();
          return;
        }
      }

      if (e.code === "Space" && !e.repeat) {
        e.preventDefault();
        setSpacePressed(true);
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        const lowerKey = e.key.toLowerCase();
        if (lowerKey === "v") {
          setToolMode("select");
          return;
        }
        if (lowerKey === "h") {
          setToolMode("pan");
          return;
        }
      }

      if (e.key === "Escape") {
        if (isReconnectingEdgeRef.current) {
          e.preventDefault();
          reconnectCancelledRef.current = true;
          document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
          return;
        }
        if (isConnectingRef.current) {
          e.preventDefault();
          document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
          return;
        }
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

    const onPaste = (e: ClipboardEvent) => {
      if (e.defaultPrevented) return;
      const target = e.target as HTMLElement | null;
      const isEditingText =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);
      if (isEditingText || target?.closest?.("[data-note-image-paste-zone]")) {
        return;
      }
      const text = e.clipboardData?.getData("text/plain") ?? "";
      const hasClipboardImage = Array.from(e.clipboardData?.items ?? []).some(
        (item) => item.kind === "file" && item.type.startsWith("image/")
      );
      if (hasClipboardImage && !parseClipboardPayload(text)) {
        return;
      }
      e.preventDefault();
      handlePasteNodes(text);
    };

    const onStorage = (e: StorageEvent) => {
      if (e.key === NODE_CLIPBOARD_STORAGE_KEY) {
        setClipboardPayload(loadStoredClipboard());
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onWindowBlur);
    window.addEventListener("paste", onPaste);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onWindowBlur);
      window.removeEventListener("paste", onPaste);
      window.removeEventListener("storage", onStorage);
    };
  }, [
    handleSave,
    handleUndo,
    handleRedo,
    handleClearSelection,
    handleGroupSelected,
    handleCopyNodes,
    handlePasteNodes,
  ]);

  const handleUpdateProjectAiConfig = useCallback(
    (patch: Partial<ProjectAiConfig>) => {
      const next: ProjectAiConfig = {
        ...(projectAiConfigRef.current ?? {}),
        ...patch,
      };
      projectAiConfigRef.current = next;
      setProjectAiConfig(next);
      markDirty();
    },
    [markDirty]
  );

  const handleOpenPluginMenu = useCallback(() => {
    setExportMenuOpen(false);
    setTemplatesMenuOpen(false);
  }, []);

  const ensureSavedForAi = useCallback(async () => {
    if (!currentFilePathRef.current) {
      showToast("先点击「保存」生成本地 devmap.json，AI 就能直接读取啦！");
      await handleSave(false);
      return Boolean(currentFilePathRef.current);
    }
    return true;
  }, [handleSave, showToast]);

  const scopeLabels = useMemo(
    () => scopeStack.map((frame) => frame.subsystemLabel),
    [scopeStack]
  );

  const scopePathIds = useMemo(
    () => scopeStack.map((frame) => frame.subsystemNodeId),
    [scopeStack]
  );

  const selectNodeById = useCallback(
    (nodeId: string) => {
      const exists = nodesRef.current.some((n) => n.id === nodeId);
      if (!exists) return;
      setSelectedNodeId(nodeId);
      fitView({ nodes: [{ id: nodeId }], duration: 250, padding: 0.45 });
    },
    [fitView]
  );

  const flushSaveForAi = useCallback(async (): Promise<string | null> => {
    if (!currentFilePathRef.current || isDirty) {
      await handleSave(false);
    }
    return currentFilePathRef.current;
  }, [handleSave, isDirty]);

  const pluginHost = useMemo<DevMapPluginHost>(
    () => ({
      filePath: currentFilePath,
      projectName,
      projectSummary,
      projectAiConfig,
      updateProjectAiConfig: handleUpdateProjectAiConfig,
      nodes,
      edges,
      selectedNodes,
      nextStepIds,
      scopeLabels,
      scopePathIds,
      selectNodeById,
      updateNode: handleUpdateNode,
      flushSaveForAi,
      showToast,
      ensureSavedForAi,
      menuCloseTick,
      onOpenPluginMenu: handleOpenPluginMenu,
    }),
    [
      currentFilePath,
      projectName,
      projectSummary,
      projectAiConfig,
      handleUpdateProjectAiConfig,
      nodes,
      edges,
      selectedNodes,
      nextStepIds,
      scopeLabels,
      scopePathIds,
      selectNodeById,
      handleUpdateNode,
      flushSaveForAi,
      showToast,
      ensureSavedForAi,
      menuCloseTick,
      handleOpenPluginMenu,
    ]
  );

  const firstInspectorPlugin = useMemo(
    () => DEV_MAP_PLUGINS.find((p) => Boolean(p.renderInspectorSlot)),
    []
  );
  const firstInspectorFooterPlugin = useMemo(
    () => DEV_MAP_PLUGINS.find((p) => Boolean(p.renderInspectorFooterSlot)),
    []
  );
  const firstInspectorNotesPlugin = useMemo(
    () => DEV_MAP_PLUGINS.find((p) => Boolean(p.renderInspectorNotesSlot)),
    []
  );

  const mainNodes = nodes.filter((n) => !n.data.archived && !n.data.isExperiment);
  const doneMainCount = mainNodes.filter((n) => n.data.status === "done").length;

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#F8FAFC] dark:bg-[#0B0D12]">
      {/* Browser-style Multi-Blueprint Tab Bar */}
      <TabBar
        tabs={tabs}
        activeTabId={activeTabId}
        onSelectTab={handleSelectTab}
        onCloseTab={handleCloseTab}
        onNewTab={handleNewTab}
        buildInfo={buildInfo}
        onRevealExe={() => {
          if (!buildInfo?.exePath) return;
          invoke("reveal_in_explorer", { path: buildInfo.exePath }).catch(
            (err) => showToast(`定位程序失败：${String(err)}`)
          );
        }}
      />

      {/* Canvas Workspace */}
      <div
        ref={canvasWrapperRef}
        onPointerDown={handleCanvasPointerDown}
        className={`relative flex-1 overflow-hidden ${
          effectivePanMode ? "cad-pan-mode" : ""
        }`}
      >
        <SpatialCanvasProvider
          edges={visibleEdges}
          selectedNodeIds={highlightedFocusIds}
          hoveredNodeId={hoveredNodeId}
          onHoveredNodeIdChange={setHoveredNodeId}
          toolMode={toolMode}
          onToolModeChange={setToolMode}
          minimapOpen={minimapOpen}
          onMinimapOpenChange={setMinimapOpen}
        >
          {/* Floating Top Islands (Left: Identity + Breadcrumbs, Right: File / AI / Theme) */}
          <FloatingTopIslands
            sidebarOpen={sidebarOpen}
            onToggleSidebar={() => setSidebarOpen((v) => !v)}
            projectName={projectName}
            editingProjectName={editingProjectName}
            onStartEditProjectName={() => setEditingProjectName(true)}
            onChangeProjectName={(name) => {
              setProjectName(name);
              markDirty();
            }}
            onFinishEditProjectName={() => setEditingProjectName(false)}
            doneMainCount={doneMainCount}
            totalMainCount={mainNodes.length}
            currentFilePath={currentFilePath}
            onRevealCurrentFile={() => {
              if (!currentFilePath) return;
              invoke("reveal_in_explorer", {
                path: currentFilePath,
              }).catch((err) => showToast(`定位文件失败：${String(err)}`));
            }}
            scopeCrumbs={scopeStack.map((frame) => ({
              id: frame.subsystemNodeId,
              label: frame.subsystemLabel,
            }))}
            onNavigateScope={handleNavigateScope}
            isDirty={isDirty}
            onOpenFile={handleOpenFile}
            onSave={(forceSaveAs) => void handleSave(Boolean(forceSaveAs))}
            exportMenuOpen={exportMenuOpen}
            onToggleExportMenu={() => {
              setExportMenuOpen((v) => !v);
              setTemplatesMenuOpen(false);
              setMenuCloseTick((t) => t + 1);
            }}
            onCloseExportMenu={() => setExportMenuOpen(false)}
            onExportPng={handleExportPng}
            onExportMarkdown={handleExportMarkdown}
            pluginToolbarSlot={DEV_MAP_PLUGINS.map((plugin) =>
              plugin.renderToolbarSlot ? (
                <Fragment key={plugin.id}>
                  {plugin.renderToolbarSlot(pluginHost)}
                </Fragment>
              ) : null
            )}
            archivedCount={archivedCount}
            showArchived={showArchived}
            onToggleShowArchived={() => setShowArchived((v) => !v)}
            isDark={isDark}
            onToggleTheme={() => setIsDark((d) => !d)}
          />

          {/* Toast Notification */}
          {toast && (
            <div className="pointer-events-none absolute top-[68px] left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-full border border-indigo-500/30 bg-white/95 px-4 py-1.5 text-xs font-medium text-indigo-700 shadow-lg backdrop-blur-xl dark:border-indigo-500/40 dark:bg-[#151B2B]/95 dark:text-indigo-100">
              <Sparkles className="h-3.5 w-3.5 text-indigo-500 dark:text-indigo-400" />
              {toast}
            </div>
          )}

          {/* Multi-selection Floating Action Bar (stacked above bottom dock) */}
          {selectedNodes.length > 1 && (
            <div className="pointer-events-auto absolute bottom-[72px] left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-2xl border border-indigo-500/30 bg-white/95 px-3.5 py-2 text-xs shadow-2xl backdrop-blur-xl dark:border-indigo-400/35 dark:bg-[#141A29]/95">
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
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-500 px-2.5 py-1 text-[11px] font-semibold text-white shadow-sm transition hover:bg-indigo-400"
              >
                <Layers className="h-3 w-3" />
                合并为模块组 (Ctrl+G)
              </button>

              <button
                type="button"
                title="复制所选节点（可跨项目按 Ctrl+V 粘贴）"
                onClick={() => void handleCopyNodes()}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-500/12 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 transition hover:bg-indigo-500/20 dark:bg-indigo-500/20 dark:text-indigo-200 dark:hover:bg-indigo-500/30"
              >
                <Copy className="h-3 w-3" />
                复制 (Ctrl+C)
              </button>

              <button
                type="button"
                title="将所选节点收藏到常用节点库"
                onClick={() => handleSaveNodesToTemplates()}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:bg-slate-200 dark:bg-white/10 dark:text-slate-200 dark:hover:bg-white/15"
              >
                <Bookmark className="h-3 w-3" />
                存为常用
              </button>

              {DEV_MAP_PLUGINS.map((plugin) =>
                plugin.renderMultiSelectSlot ? (
                  <Fragment key={plugin.id}>
                    {plugin.renderMultiSelectSlot(pluginHost)}
                  </Fragment>
                ) : null
              )}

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

          {/* Contextual reconnect-edge hint (only shown while dragging an edge endpoint) */}
          {isReconnectingEdge && (
            <div className="pointer-events-none absolute bottom-[72px] left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-full border border-rose-400/70 bg-rose-50/95 px-4 py-1.5 text-[11px] font-medium text-rose-700 shadow-lg backdrop-blur-xl dark:border-rose-500/60 dark:bg-rose-950/90 dark:text-rose-200">
              松开空白处即可直接拽掉断开连线 · 拖到其他节点端口可改连 · Esc 取消
            </div>
          )}

          {/* Main Infinite Canvas */}
          <ReconnectingEdgeContext.Provider value={isReconnectingEdge}>
            <ReactFlow
              nodes={visibleNodes}
              edges={visibleEdges}
              nodeTypes={nodeTypes}
              edgeTypes={edgeTypes}
              minZoom={0.2}
              maxZoom={2.2}
              edgesReconnectable
              reconnectRadius={11}
              connectionDragThreshold={5}
              isValidConnection={isValidConnection}
              connectionLineComponent={FlowConnectionLine}
              onConnectStart={handleConnectStart}
              onConnectEnd={handleConnectEnd}
              onReconnectStart={handleReconnectStart}
              onReconnect={handleReconnect}
              onReconnectEnd={handleReconnectEnd}
              panOnDrag={effectivePanMode ? [0, 1, 2] : [1, 2]}
              selectionOnDrag={false}
              multiSelectionKeyCode={["Shift", "Control", "Meta"]}
              onNodeDragStart={() => pushHistory()}
              onSelectionDragStart={() => pushHistory()}
              onPaneContextMenu={(e) => e.preventDefault()}
              onNodeMouseEnter={(_e, node) => setHoveredNodeId(node.id)}
              onNodeMouseLeave={() => setHoveredNodeId(null)}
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
                  setHoveredNodeId((curr) =>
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
                setTemplatesMenuOpen(false);
                setMenuCloseTick((t) => t + 1);
                if (!(_e.shiftKey || _e.ctrlKey || _e.metaKey)) {
                  setSelectedNodeId(node.id);
                }
              }}
              onPaneClick={() => {
                if (justBoxSelectedRef.current) return;
                setSelectedNodeId(null);
                setHoveredNodeId(null);
                setExportMenuOpen(false);
                setTemplatesMenuOpen(false);
                setMenuCloseTick((t) => t + 1);
              }}
              onMoveEnd={() => {
                schedulePersistSession(260);
              }}
              fitViewOptions={{ padding: 0.28 }}
              deleteKeyCode={["Backspace", "Delete"]}
              proOptions={{ hideAttribution: true }}
            >
              <Background
                variant={BackgroundVariant.Dots}
                gap={24}
                size={1.15}
                color={isDark ? "#1E2536" : "#CBD5E1"}
              />
              {minimapOpen && (
                <MiniMap
                  position="bottom-left"
                  nodeColor={(n) => {
                    const data = n.data as {
                      isExperiment?: boolean;
                      status?: string;
                    };
                    if (data?.status === "done") return "#10B981";
                    if (data?.status === "in_progress") return "#38BDF8";
                    if (data?.status === "blocked") return "#F43F5E";
                    if (data?.isExperiment) return "#F59E0B";
                    return isDark ? "#475569" : "#94A3B8";
                  }}
                  maskColor={
                    isDark
                      ? "rgba(11, 13, 18, 0.72)"
                      : "rgba(241, 245, 249, 0.72)"
                  }
                  pannable
                  zoomable
                />
              )}
            </ReactFlow>
          </ReconnectingEdgeContext.Provider>

          {/* Bottom-Center Floating Action Dock */}
          <FloatingBottomDock
            toolMode={toolMode}
            spacePressed={spacePressed}
            onChangeToolMode={setToolMode}
            onAddNode={handleAddNode}
            templatesMenuOpen={templatesMenuOpen}
            templatesCount={nodeTemplates.length}
            onToggleTemplatesMenu={() => {
              setTemplatesMenuOpen((v) => !v);
              setExportMenuOpen(false);
              setMenuCloseTick((t) => t + 1);
            }}
            templatesPopover={
              <NodeTemplatesPopover
                placement="top"
                templates={nodeTemplates}
                clipboardPayload={clipboardPayload}
                resetStatusOnInsert={resetStatusOnInsert}
                onToggleResetStatus={setResetStatusOnInsert}
                onInsertTemplate={handleInsertTemplate}
                onDeleteTemplate={handleDeleteTemplate}
                onPasteClipboard={() => handlePasteNodes()}
                onClose={() => setTemplatesMenuOpen(false)}
              />
            }
            onAutoLayout={handleAutoLayout}
            canUndo={past.length > 0}
            canRedo={future.length > 0}
            onUndo={handleUndo}
            onRedo={handleRedo}
          />

          {/* Bottom-Left Floating Zoom & MiniMap Island */}
          <FloatingZoomMinimapIsland
            minimapOpen={minimapOpen}
            onToggleMinimap={handleToggleMinimap}
          />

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
          {selectedNode &&
            (firstInspectorPlugin?.renderInspectorSlot ? (
              firstInspectorPlugin.renderInspectorSlot(
                pluginHost,
                selectedNode,
                {
                  onClose: () => setSelectedNodeId(null),
                  onUpdateNode: handleUpdateNode,
                  onBranchExperiment: handleBranchExperiment,
                  onPromoteExperiment: handlePromoteExperiment,
                  onEnterSubsystem: handleEnterSubsystem,
                  onUngroupSubsystem: handleUngroupSubsystem,
                  onCopyNodeToClipboard: (n) => void handleCopyNodes([n]),
                  onSaveNodeAsTemplate: (n) => handleSaveNodesToTemplates([n]),
                  renderNotesSlot:
                    firstInspectorNotesPlugin?.renderInspectorNotesSlot
                      ? () =>
                          firstInspectorNotesPlugin.renderInspectorNotesSlot!(
                            pluginHost,
                            selectedNode
                          )
                      : undefined,
                  renderFooterSlot:
                    firstInspectorFooterPlugin?.renderInspectorFooterSlot
                      ? (trailingAction) =>
                          firstInspectorFooterPlugin.renderInspectorFooterSlot!(
                            pluginHost,
                            selectedNode,
                            trailingAction
                          )
                      : undefined,
                  onDeleteNode: handleDelete,
                }
              )
            ) : (
              <NodeInspector
                node={selectedNode}
                onClose={() => setSelectedNodeId(null)}
                onUpdateNode={handleUpdateNode}
                onBranchExperiment={handleBranchExperiment}
                onPromoteExperiment={handlePromoteExperiment}
                onEnterSubsystem={handleEnterSubsystem}
                onUngroupSubsystem={handleUngroupSubsystem}
                onCopyNodeToClipboard={(n) => void handleCopyNodes([n])}
                onSaveNodeAsTemplate={(n) => handleSaveNodesToTemplates([n])}
                renderNotesSlot={
                  firstInspectorNotesPlugin?.renderInspectorNotesSlot
                    ? () =>
                        firstInspectorNotesPlugin.renderInspectorNotesSlot!(
                          pluginHost,
                          selectedNode
                        )
                    : undefined
                }
                renderFooterSlot={
                  firstInspectorFooterPlugin?.renderInspectorFooterSlot
                    ? (trailingAction) =>
                        firstInspectorFooterPlugin.renderInspectorFooterSlot!(
                          pluginHost,
                          selectedNode,
                          trailingAction
                        )
                    : undefined
                }
                onDeleteNode={handleDelete}
              />
            ))}

          {DEV_MAP_PLUGINS.map((plugin) =>
            plugin.renderCanvasOverlaySlot ? (
              <Fragment key={`${plugin.id}-overlay`}>
                {plugin.renderCanvasOverlaySlot(pluginHost)}
              </Fragment>
            ) : null
          )}
        </SpatialCanvasProvider>
      </div>
    </div>
  );
}
