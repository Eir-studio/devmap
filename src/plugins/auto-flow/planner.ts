import type { Edge } from "@xyflow/react";
import type { ModuleFlowNode, ProjectAiConfig } from "../../types/devmap";
import {
  buildNodePrompt,
  getProjectDirFromFilePath,
} from "../ai-prompt/promptBuilder";
import type { AiPromptPreferences } from "../ai-prompt/store";
import type {
  AutoFlowOptions,
  AutoFlowPlanResult,
  AutoFlowStepRecord,
} from "./types";

function makeStepKey(scopePathIds: string[], nodeId: string): string {
  return [...scopePathIds, nodeId].join("/");
}

function uniqueStrings(list: string[]): string[] {
  return Array.from(new Set(list));
}

function compareByCanvasOrder(a: ModuleFlowNode, b: ModuleFlowNode): number {
  const dx = (a.position?.x ?? 0) - (b.position?.x ?? 0);
  if (Math.abs(dx) > 4) return dx;
  return (a.position?.y ?? 0) - (b.position?.y ?? 0);
}

function collectDownstreamIds(
  startIds: Set<string>,
  edges: Edge[],
  allowedIds: Set<string>
): Set<string> {
  const visited = new Set<string>();
  const queue: string[] = [];
  for (const id of startIds) {
    if (allowedIds.has(id) && !visited.has(id)) {
      visited.add(id);
      queue.push(id);
    }
  }
  while (queue.length > 0) {
    const curr = queue.shift()!;
    for (const e of edges) {
      if (e.source === curr && allowedIds.has(e.target) && !visited.has(e.target)) {
        visited.add(e.target);
        queue.push(e.target);
      }
    }
  }
  return visited;
}

function buildAutonomousStepFooter(params: {
  filePath: string | null;
  projectAiConfig?: ProjectAiConfig;
  node: ModuleFlowNode;
  scopeLabels: string[];
  options: AutoFlowOptions;
}): string {
  const { filePath, projectAiConfig, node, scopeLabels, options } = params;
  const verifyCmd = projectAiConfig?.verifyCommand?.trim();
  const projectDir = getProjectDirFromFilePath(filePath);
  const resultFile = projectDir
    ? `${projectDir}\\.devmap-results\\${node.id}.json`
    : `.devmap-results/${node.id}.json`;
  const isNested = scopeLabels.length > 0;
  const lines: string[] = [
    "## 全自动流程单节点执行协议",
    "- 本对话由 **DevMap 全自动流程化开发** 自动新建，仅负责当前节点闭环落地，无需等待多余寒暄或确认（遇到真正的阻塞/高风险决策除外）。",
    "- **按需局部读取**：若上文已提供「需求章节精准切片」或「已落地代码契约」，**严禁全文通读长篇 `.md` 设计文档与整份 `devmap.json`**。",
    "- 请直接阅读前置契约与本节点关联文件，按最小高质量改动完成开发。",
  ];

  if (options.autoVerifyEachStep && verifyCmd) {
    lines.push(
      `- **必做验证**：完成后执行 \`${verifyCmd}\`，确认通过后才可上报 \`done\`。`
    );
  }

  if (filePath) {
    lines.push(
      `- **极简结果上报（无需读/改 \`devmap.json\`）**：请直接写入 \`${resultFile}\`（UTF-8 JSON），总控会在你完成后自动合并至 \`devmap.json\`${isNested ? "（并自动汇总父级模块组状态）" : ""}后清理该文件：`,
      "  ```json",
      `  {"nodeId":"${node.id}","status":"done","description":"精炼中文总结（含实现要点与验证结果）","allChecklistDone":true,"linkedFiles":["新增或修改的文件路径"]}`,
      "  ```"
    );
  }

  lines.push(
    `- **卡住上报**：若遇到无法自行解决的阻塞或验证连续失败，请写入 \`${resultFile}\` 设 \`"status": "blocked"\` 并附 \`"error": "具体阻塞原因"\`，方便总控自动暂停等待人工介入。`
  );

  return lines.join("\n");
}

function topoSortLevel(
  nodes: ModuleFlowNode[],
  edges: Edge[]
): { ordered: ModuleFlowNode[]; cycleLabels: string[] } {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const inDegree = new Map<string, number>();
  const adjacency = new Map<string, string[]>();

  for (const n of nodes) {
    inDegree.set(n.id, 0);
    adjacency.set(n.id, []);
  }

  for (const e of edges) {
    if (!nodeMap.has(e.source) || !nodeMap.has(e.target)) continue;
    if (e.source === e.target) continue;
    const targets = adjacency.get(e.source)!;
    if (!targets.includes(e.target)) {
      targets.push(e.target);
      inDegree.set(e.target, (inDegree.get(e.target) ?? 0) + 1);
    }
  }

  const ready: ModuleFlowNode[] = nodes
    .filter((n) => (inDegree.get(n.id) ?? 0) === 0)
    .sort(compareByCanvasOrder);

  const ordered: ModuleFlowNode[] = [];
  while (ready.length > 0) {
    const current = ready.shift()!;
    ordered.push(current);
    const neighbors = adjacency.get(current.id) ?? [];
    for (const nextId of neighbors) {
      const nextDeg = (inDegree.get(nextId) ?? 1) - 1;
      inDegree.set(nextId, nextDeg);
      if (nextDeg === 0) {
        ready.push(nodeMap.get(nextId)!);
        ready.sort(compareByCanvasOrder);
      }
    }
  }

  if (ordered.length < nodes.length) {
    const orderedIds = new Set(ordered.map((n) => n.id));
    const remaining = nodes.filter((n) => !orderedIds.has(n.id));
    return {
      ordered,
      cycleLabels: remaining.map((n) => `${n.data.label} (${n.id})`),
    };
  }

  return { ordered, cycleLabels: [] };
}

export type BuildAutoFlowPlanParams = {
  filePath: string | null;
  projectName: string;
  projectAiConfig?: ProjectAiConfig;
  nodes: ModuleFlowNode[];
  edges: Edge[];
  selectedNodes: ModuleFlowNode[];
  baseScopePathIds: string[];
  baseScopeLabels: string[];
  options: AutoFlowOptions;
  aiPromptPrefs: AiPromptPreferences;
};

export function buildAutoFlowPlan({
  filePath,
  projectName,
  projectAiConfig,
  nodes,
  edges,
  selectedNodes,
  baseScopePathIds,
  baseScopeLabels,
  options,
  aiPromptPrefs,
}: BuildAutoFlowPlanParams): AutoFlowPlanResult {
  const nonArchived = nodes.filter((n) => !n.data.archived);
  const selectedIds = new Set(
    selectedNodes.filter((n) => !n.data.archived).map((n) => n.id)
  );

  let rootCandidates: ModuleFlowNode[];
  if (options.scopeMode === "selected") {
    rootCandidates = nonArchived.filter((n) => selectedIds.has(n.id));
  } else if (options.scopeMode === "from_selected") {
    const allowedIds = new Set(
      nonArchived
        .filter(
          (n) =>
            options.includeExperiments ||
            !n.data.isExperiment ||
            selectedIds.has(n.id)
        )
        .map((n) => n.id)
    );
    const reachableIds = collectDownstreamIds(selectedIds, edges, allowedIds);
    rootCandidates = nonArchived.filter((n) => reachableIds.has(n.id));
  } else {
    rootCandidates = nonArchived.filter(
      (n) => options.includeExperiments || !n.data.isExperiment
    );
  }

  const allSteps: AutoFlowStepRecord[] = [];
  const cycles: string[][] = [];

  function expandLevel(
    levelCandidates: ModuleFlowNode[],
    allLevelNodes: ModuleFlowNode[],
    levelEdges: Edge[],
    scopePathIds: string[],
    scopeLabels: string[],
    externalUpstreamStepKeys: string[]
  ): { exitStepKeys: string[] } {
    if (levelCandidates.length === 0) {
      return { exitStepKeys: externalUpstreamStepKeys };
    }

    const candidateIdSet = new Set(levelCandidates.map((n) => n.id));
    const filteredEdges = levelEdges.filter(
      (e) => candidateIdSet.has(e.source) && candidateIdSet.has(e.target)
    );

    const { ordered, cycleLabels } = topoSortLevel(
      levelCandidates,
      filteredEdges
    );
    if (cycleLabels.length > 0) {
      cycles.push(cycleLabels);
      return { exitStepKeys: [] };
    }

    const exitMap = new Map<string, string[]>();
    const hasSuccessor = new Set<string>();
    for (const e of filteredEdges) {
      if (e.source !== e.target) {
        hasSuccessor.add(e.source);
      }
    }

    for (const node of ordered) {
      const predNodeIds = filteredEdges
        .filter((e) => e.target === node.id && e.source !== node.id)
        .map((e) => e.source);

      const upstreamStepKeys =
        predNodeIds.length > 0
          ? uniqueStrings(
              predNodeIds.flatMap((pid) => exitMap.get(pid) ?? [])
            )
          : uniqueStrings(externalUpstreamStepKeys);

      const subGraph = node.data.subGraph;
      const activeSubNodes =
        options.expandSubGraphs && subGraph
          ? subGraph.nodes.filter(
              (sub) =>
                !sub.data.archived &&
                (options.includeExperiments || !sub.data.isExperiment)
            )
          : [];

      if (activeSubNodes.length > 0 && subGraph) {
        const subResult = expandLevel(
          activeSubNodes,
          subGraph.nodes,
          subGraph.edges,
          [...scopePathIds, node.id],
          [...scopeLabels, node.data.label],
          upstreamStepKeys
        );
        exitMap.set(
          node.id,
          subResult.exitStepKeys.length > 0
            ? subResult.exitStepKeys
            : upstreamStepKeys
        );
        continue;
      }

      const overrideMode =
        options.promptMode === "inherit" ? undefined : options.promptMode;
      const basePrompt = buildNodePrompt({
        filePath,
        projectName,
        projectAiConfig,
        node,
        nodes: allLevelNodes,
        edges: levelEdges,
        scopeLabels,
        prefs: aiPromptPrefs,
        overrideMode,
        omitBlueprintWritebackRule: true,
      });

      const autoFooter = buildAutonomousStepFooter({
        filePath,
        projectAiConfig,
        node,
        scopeLabels,
        options,
      });

      const stepKey = makeStepKey(scopePathIds, node.id);
      const isAlreadyDone = options.skipDoneNodes && node.data.status === "done";

      allSteps.push({
        stepKey,
        nodeId: node.id,
        label: node.data.label,
        scopePathIds,
        scopeLabels,
        wave: 0,
        dependsOn: upstreamStepKeys,
        isExperiment: Boolean(node.data.isExperiment),
        status: isAlreadyDone ? "done" : "pending",
        prompt: `${basePrompt}\n\n${autoFooter}`,
      });

      exitMap.set(node.id, [stepKey]);
    }

    const levelExitKeys: string[] = [];
    for (const node of ordered) {
      if (!hasSuccessor.has(node.id)) {
        levelExitKeys.push(...(exitMap.get(node.id) ?? []));
      }
    }
    return { exitStepKeys: uniqueStrings(levelExitKeys) };
  }

  expandLevel(
    rootCandidates,
    nodes,
    edges,
    baseScopePathIds,
    baseScopeLabels,
    []
  );

  // Compute DAG wave indices for each step
  const stepMap = new Map(allSteps.map((s) => [s.stepKey, s]));
  const waveMemo = new Map<string, number>();

  function getWave(stepKey: string, visiting = new Set<string>()): number {
    if (waveMemo.has(stepKey)) return waveMemo.get(stepKey)!;
    if (visiting.has(stepKey)) return 0;
    visiting.add(stepKey);
    const step = stepMap.get(stepKey);
    if (!step || step.dependsOn.length === 0) {
      waveMemo.set(stepKey, 0);
      return 0;
    }
    let maxDepWave = -1;
    for (const depKey of step.dependsOn) {
      if (!stepMap.has(depKey)) continue;
      const w = getWave(depKey, visiting);
      if (w > maxDepWave) maxDepWave = w;
    }
    const wave = maxDepWave + 1;
    waveMemo.set(stepKey, wave);
    return wave;
  }

  for (const step of allSteps) {
    step.wave = getWave(step.stepKey);
  }

  const orderedIndex = new Map(allSteps.map((s, idx) => [s.stepKey, idx]));
  const sortedSteps = [...allSteps].sort((a, b) => {
    if (a.wave !== b.wave) return a.wave - b.wave;
    return (orderedIndex.get(a.stepKey) ?? 0) - (orderedIndex.get(b.stepKey) ?? 0);
  });

  const pendingCount = sortedSteps.filter((s) => s.status === "pending").length;
  const skippedDoneCount = sortedSteps.filter((s) => s.status === "done").length;
  const waveCount =
    sortedSteps.length === 0
      ? 0
      : Math.max(...sortedSteps.map((s) => s.wave)) + 1;

  return {
    steps: sortedSteps,
    pendingCount,
    skippedDoneCount,
    waveCount,
    cycles,
  };
}

export function findNodeByScopePath(
  currentNodes: ModuleFlowNode[],
  currentScopePathIds: string[],
  targetScopePathIds: string[],
  targetNodeId: string
): ModuleFlowNode | null {
  if (targetScopePathIds.length < currentScopePathIds.length) {
    return null;
  }
  for (let i = 0; i < currentScopePathIds.length; i++) {
    if (currentScopePathIds[i] !== targetScopePathIds[i]) {
      return null;
    }
  }

  const relativePath = targetScopePathIds.slice(currentScopePathIds.length);
  let levelNodes = currentNodes;
  for (const groupId of relativePath) {
    const groupNode = levelNodes.find((n) => n.id === groupId);
    if (!groupNode?.data.subGraph) return null;
    levelNodes = groupNode.data.subGraph.nodes;
  }
  return levelNodes.find((n) => n.id === targetNodeId) ?? null;
}
