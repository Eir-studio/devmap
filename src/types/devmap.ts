import { type Edge, type Node } from "@xyflow/react";

export type NodeStatus = "todo" | "in_progress" | "done" | "blocked";

export type ChecklistItem = {
  id: string;
  text: string;
  done: boolean;
};

export type SubGraphBoundaryLink = {
  direction: "in" | "out";
  externalNodeId: string;
  internalNodeId: string;
  isExperiment?: boolean;
};

export type PersistedSubGraph = {
  nodes: PersistedNode[];
  edges: PersistedEdge[];
  boundaryLinks?: SubGraphBoundaryLink[];
};

export type RuntimeSubGraph = {
  nodes: ModuleFlowNode[];
  edges: Edge[];
  boundaryLinks?: SubGraphBoundaryLink[];
};

export type ModuleNodeData = {
  label: string;
  description: string;
  status: NodeStatus;
  checklist: ChecklistItem[];
  linkedFiles?: string[];
  isExperiment?: boolean;
  archived?: boolean;
  subGraph?: RuntimeSubGraph;
  // Runtime-only UI helpers (not persisted)
  isNextStep?: boolean;
  onRename?: (id: string, newLabel: string) => void;
  onDelete?: (id: string) => void;
  onBranchExperiment?: (sourceId: string) => void;
  onCycleStatus?: (id: string) => void;
  onEnterSubsystem?: (id: string) => void;
  onUngroupSubsystem?: (id: string) => void;
};

export type ModuleFlowNode = Node<ModuleNodeData, "module">;

export type PersistedNode = {
  id: string;
  position: { x: number; y: number };
  label: string;
  description: string;
  status: NodeStatus;
  checklist: ChecklistItem[];
  linkedFiles?: string[];
  isExperiment?: boolean;
  archived?: boolean;
  subGraph?: PersistedSubGraph;
};

export type PersistedEdge = {
  id: string;
  source: string;
  target: string;
  isExperiment?: boolean;
};

export type DevMapFile = {
  version: string;
  aiGuide: string;
  project: {
    name: string;
    summary: string;
    updatedAt: string;
  };
  nodes: PersistedNode[];
  edges: PersistedEdge[];
};

export const STATUS_META: Record<
  NodeStatus,
  {
    label: string;
    dotClass: string;
    badgeClass: string;
    borderClass: string;
  }
> = {
  todo: {
    label: "未开始",
    dotClass: "bg-slate-400",
    badgeClass: "bg-slate-500/15 text-slate-600 dark:text-slate-300",
    borderClass: "border-[#262E44]",
  },
  in_progress: {
    label: "进行中",
    dotClass: "bg-sky-500 dark:bg-sky-400",
    badgeClass: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
    borderClass: "border-sky-500/50",
  },
  done: {
    label: "已完成",
    dotClass: "bg-emerald-500 dark:bg-emerald-400",
    badgeClass: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
    borderClass: "border-emerald-500/45",
  },
  blocked: {
    label: "卡住了",
    dotClass: "bg-rose-500 dark:bg-rose-400",
    badgeClass: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
    borderClass: "border-rose-500/55",
  },
};

export const STATUS_ORDER: NodeStatus[] = [
  "todo",
  "in_progress",
  "done",
  "blocked",
];

export const AI_GUIDE_TEXT =
  "DevMap 项目蓝图文件。AI 可直接读取本文件了解模块依赖与当前进度，并在开发推进时更新节点的 status (todo | in_progress | done | blocked)、勾选 checklist、补充 description 或新增节点/连线。保存后 DevMap 桌面端会自动实时刷新画布。";

export function makeEdgeStyle(isExperiment?: boolean): Partial<Edge> {
  return {
    type: "flow",
    animated: false,
    data: { isExperiment: Boolean(isExperiment) },
  };
}

export function computeNextStepIds(
  nodes: ModuleFlowNode[],
  edges: Edge[]
): Set<string> {
  const activeMainNodes = nodes.filter(
    (n) => !n.data.archived && !n.data.isExperiment
  );
  const nodeMap = new Map(activeMainNodes.map((n) => [n.id, n]));
  const nextIds = new Set<string>();

  for (const node of activeMainNodes) {
    if (node.data.status !== "todo") continue;

    const incomingMainSources = edges
      .filter((e) => e.target === node.id && nodeMap.has(e.source))
      .map((e) => nodeMap.get(e.source)!);

    if (incomingMainSources.length === 0) {
      // Root todo node is always actionable as a next step
      nextIds.add(node.id);
    } else if (incomingMainSources.every((src) => src.data.status === "done")) {
      nextIds.add(node.id);
    }
  }

  return nextIds;
}

export function summarizeSubGraph(subGraph?: RuntimeSubGraph): {
  total: number;
  done: number;
  status: NodeStatus;
} {
  if (!subGraph) {
    return { total: 0, done: 0, status: "todo" };
  }
  const active = subGraph.nodes.filter((n) => !n.data.archived);
  const total = active.length;
  if (total === 0) {
    return { total: 0, done: 0, status: "todo" };
  }
  const done = active.filter((n) => n.data.status === "done").length;
  const hasBlocked = active.some((n) => n.data.status === "blocked");
  const hasInProgress = active.some((n) => n.data.status === "in_progress");

  let status: NodeStatus = "todo";
  if (done === total) {
    status = "done";
  } else if (hasBlocked) {
    status = "blocked";
  } else if (hasInProgress || done > 0) {
    status = "in_progress";
  }
  return { total, done, status };
}

function serializeNodes(nodes: ModuleFlowNode[]): PersistedNode[] {
  return nodes.map((n) => ({
    id: n.id,
    position: {
      x: Math.round(n.position.x),
      y: Math.round(n.position.y),
    },
    label: n.data.label,
    description: n.data.description ?? "",
    status: n.data.status ?? "todo",
    checklist: n.data.checklist ?? [],
    linkedFiles: n.data.linkedFiles ?? [],
    isExperiment: Boolean(n.data.isExperiment),
    archived: Boolean(n.data.archived),
    ...(n.data.subGraph
      ? {
          subGraph: {
            nodes: serializeNodes(n.data.subGraph.nodes),
            edges: serializeEdges(n.data.subGraph.edges),
            ...(n.data.subGraph.boundaryLinks?.length
              ? { boundaryLinks: n.data.subGraph.boundaryLinks }
              : {}),
          },
        }
      : {}),
  }));
}

function serializeEdges(edges: Edge[]): PersistedEdge[] {
  return edges.map((e) => ({
    id: e.id,
    source: e.source,
    target: e.target,
    isExperiment: Boolean(
      (e.data as { isExperiment?: boolean } | undefined)?.isExperiment
    ),
  }));
}

function deserializeNodes(persisted: PersistedNode[]): ModuleFlowNode[] {
  return persisted.map((n, index) => ({
    id: n.id || `node-${index + 1}`,
    type: "module",
    position: n.position ?? { x: 160 + index * 260, y: 200 },
    data: {
      label: n.label || `模块 ${index + 1}`,
      description: n.description ?? "",
      status: STATUS_ORDER.includes(n.status) ? n.status : "todo",
      checklist: Array.isArray(n.checklist) ? n.checklist : [],
      linkedFiles: Array.isArray(n.linkedFiles) ? n.linkedFiles : [],
      isExperiment: Boolean(n.isExperiment),
      archived: Boolean(n.archived),
      ...(n.subGraph && Array.isArray(n.subGraph.nodes)
        ? {
            subGraph: {
              nodes: deserializeNodes(n.subGraph.nodes),
              edges: deserializeEdges(n.subGraph.edges ?? []),
              boundaryLinks: Array.isArray(n.subGraph.boundaryLinks)
                ? n.subGraph.boundaryLinks
                : [],
            },
          }
        : {}),
    },
  }));
}

function deserializeEdges(persisted: PersistedEdge[]): Edge[] {
  return persisted.map((e, index) => ({
    id: e.id || `edge-${e.source}-${e.target}-${index}`,
    source: e.source,
    target: e.target,
    ...makeEdgeStyle(Boolean(e.isExperiment)),
  }));
}

export function serializeDevMap(
  projectName: string,
  projectSummary: string,
  nodes: ModuleFlowNode[],
  edges: Edge[]
): DevMapFile {
  return {
    version: "1.0",
    aiGuide: AI_GUIDE_TEXT,
    project: {
      name: projectName,
      summary: projectSummary,
      updatedAt: new Date().toISOString(),
    },
    nodes: serializeNodes(nodes),
    edges: serializeEdges(edges),
  };
}

export function deserializeDevMap(raw: string): {
  projectName: string;
  projectSummary: string;
  nodes: ModuleFlowNode[];
  edges: Edge[];
} {
  const parsed = JSON.parse(raw) as Partial<DevMapFile>;
  const projectName = parsed.project?.name || "未命名项目";
  const projectSummary = parsed.project?.summary || "";

  const nodes = deserializeNodes(parsed.nodes ?? []);
  const edges = deserializeEdges(parsed.edges ?? []);

  return { projectName, projectSummary, nodes, edges };
}

export function buildAiPromptForProject(
  filePath: string | null,
  projectName: string,
  nodes: ModuleFlowNode[],
  nextStepIds: Set<string>
): string {
  const activeNodes = nodes.filter((n) => !n.data.archived);
  const doneCount = activeNodes.filter((n) => n.data.status === "done").length;
  const inProgress = activeNodes
    .filter((n) => n.data.status === "in_progress")
    .map((n) => `- ${n.data.label}`)
    .join("\n");
  const nextSteps = activeNodes
    .filter((n) => nextStepIds.has(n.id))
    .map((n) => `- ${n.data.label}`)
    .join("\n");

  const pathLine = filePath
    ? `项目蓝图文件路径：${filePath}`
    : `（尚未保存到本地文件，建议先点击「保存」生成 devmap.json）`;

  return [
    `请帮我继续推进项目「${projectName}」。`,
    pathLine,
    `当前进度：已完成 ${doneCount}/${activeNodes.length} 个模块。`,
    inProgress ? `正在进行：\n${inProgress}` : "",
    nextSteps ? `推荐下一步：\n${nextSteps}` : "",
    `请先读取上述 devmap.json 蓝图文件了解全貌；每完成一个模块或子任务，请直接更新该 JSON 文件里的对应状态，我的 DevMap 桌面画布会自动实时刷新。`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function buildAiPromptForNode(
  filePath: string | null,
  projectName: string,
  node: ModuleFlowNode,
  incomingLabels: string[],
  outgoingLabels: string[]
): string {
  const checklistText =
    node.data.checklist.length > 0
      ? node.data.checklist
          .map((c) => `- [${c.done ? "x" : " "}] ${c.text}`)
          .join("\n")
      : "（暂无子任务）";

  const linkedFiles = node.data.linkedFiles ?? [];
  const linkedFilesText =
    linkedFiles.length > 0
      ? `关联代码 / 文件路径：\n${linkedFiles.map((f) => `- ${f}`).join("\n")}`
      : "";

  const subGraphText =
    node.data.subGraph && node.data.subGraph.nodes.length > 0
      ? `包含子模块（${node.data.subGraph.nodes.length} 个）：\n${node.data.subGraph.nodes
          .map(
            (sub) =>
              `- [${STATUS_META[sub.data.status].label}] ${sub.data.label}`
          )
          .join("\n")}`
      : "";

  return [
    `请帮我开发项目「${projectName}」中的${node.data.subGraph ? "【模块组/子系统】" : node.data.isExperiment ? "【实验分支】" : "【主线模块】"}：${node.data.label}`,
    filePath ? `蓝图文件路径：${filePath}` : "",
    `当前状态：${STATUS_META[node.data.status].label}`,
    node.data.description ? `模块说明：${node.data.description}` : "",
    subGraphText,
    linkedFilesText,
    incomingLabels.length > 0 ? `前置依赖：${incomingLabels.join("、")}` : "",
    outgoingLabels.length > 0 ? `后续影响：${outgoingLabels.join("、")}` : "",
    `待办清单：\n${checklistText}`,
    filePath
      ? `完成后请顺手更新 ${filePath} 中节点 "${node.id}" 的 status 和 checklist。`
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}
