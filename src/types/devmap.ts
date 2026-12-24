import { MarkerType, type Edge, type Node } from "@xyflow/react";

export type NodeStatus = "todo" | "in_progress" | "done" | "blocked";

export type ChecklistItem = {
  id: string;
  text: string;
  done: boolean;
};

export type ModuleNodeData = {
  label: string;
  description: string;
  status: NodeStatus;
  checklist: ChecklistItem[];
  isExperiment?: boolean;
  archived?: boolean;
  // Runtime-only UI helpers (not persisted)
  isNextStep?: boolean;
  onRename?: (id: string, newLabel: string) => void;
  onDelete?: (id: string) => void;
  onBranchExperiment?: (sourceId: string) => void;
  onCycleStatus?: (id: string) => void;
};

export type ModuleFlowNode = Node<ModuleNodeData, "module">;

export type PersistedNode = {
  id: string;
  position: { x: number; y: number };
  label: string;
  description: string;
  status: NodeStatus;
  checklist: ChecklistItem[];
  isExperiment?: boolean;
  archived?: boolean;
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
  if (isExperiment) {
    return {
      animated: true,
      style: {
        stroke: "#F59E0B",
        strokeWidth: 2,
        strokeDasharray: "6 4",
      },
      markerEnd: { type: MarkerType.ArrowClosed, color: "#F59E0B" },
      data: { isExperiment: true },
    };
  }
  return {
    animated: false,
    style: { stroke: "#6366F1", strokeWidth: 2 },
    markerEnd: { type: MarkerType.ArrowClosed, color: "#6366F1" },
    data: { isExperiment: false },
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
    nodes: nodes.map((n) => ({
      id: n.id,
      position: {
        x: Math.round(n.position.x),
        y: Math.round(n.position.y),
      },
      label: n.data.label,
      description: n.data.description ?? "",
      status: n.data.status ?? "todo",
      checklist: n.data.checklist ?? [],
      isExperiment: Boolean(n.data.isExperiment),
      archived: Boolean(n.data.archived),
    })),
    edges: edges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      isExperiment: Boolean(
        (e.data as { isExperiment?: boolean } | undefined)?.isExperiment
      ),
    })),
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

  const nodes: ModuleFlowNode[] = (parsed.nodes ?? []).map((n, index) => ({
    id: n.id || `node-${index + 1}`,
    type: "module",
    position: n.position ?? { x: 160 + index * 260, y: 200 },
    data: {
      label: n.label || `模块 ${index + 1}`,
      description: n.description ?? "",
      status: STATUS_ORDER.includes(n.status) ? n.status : "todo",
      checklist: Array.isArray(n.checklist) ? n.checklist : [],
      isExperiment: Boolean(n.isExperiment),
      archived: Boolean(n.archived),
    },
  }));

  const edges: Edge[] = (parsed.edges ?? []).map((e, index) => ({
    id: e.id || `edge-${e.source}-${e.target}-${index}`,
    source: e.source,
    target: e.target,
    ...makeEdgeStyle(Boolean(e.isExperiment)),
  }));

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

  return [
    `请帮我开发项目「${projectName}」中的${node.data.isExperiment ? "【实验分支】" : "【主线模块】"}：${node.data.label}`,
    filePath ? `蓝图文件路径：${filePath}` : "",
    `当前状态：${STATUS_META[node.data.status].label}`,
    node.data.description ? `模块说明：${node.data.description}` : "",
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
