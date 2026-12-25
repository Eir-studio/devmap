import type { Edge } from "@xyflow/react";
import {
  STATUS_META,
  type ModuleFlowNode,
  type ProjectAiConfig,
} from "../../types/devmap";
import {
  getAiPromptModeMeta,
  type AiPromptMode,
  type AiPromptPreferences,
} from "./store";
import { buildCompactUiPromptBlock } from "../ui-motion-kit/specExporter";
import { resolveNoteImageAbsPath } from "../note-images/imageStorage";

export function getProjectDirFromFilePath(
  filePath: string | null
): string | null {
  if (!filePath) return null;
  const trimmed = filePath.trim();
  const lastSep = Math.max(trimmed.lastIndexOf("\\"), trimmed.lastIndexOf("/"));
  if (lastSep <= 0) return null;
  return trimmed.slice(0, lastSep);
}

export function resolveEffectiveMode(
  prefs: AiPromptPreferences,
  node?: ModuleFlowNode,
  overrideMode?: AiPromptMode
): AiPromptMode {
  if (overrideMode) return overrideMode;
  if (prefs.autoExperimentMode && node?.data.isExperiment) {
    return "experiment";
  }
  return prefs.mode;
}

function buildModeGuidelines(
  mode: AiPromptMode,
  includeFastProtocol: boolean
): string[] {
  const lines: string[] = [];
  if (mode === "plugin") {
    lines.push(
      "- **单点聚焦**：仅解决当前目标，禁止顺手重构无关模块或扫描无关目录。",
      "- **插件化封装**：将新增/核心逻辑封装在独立模块或插件文件中（职责单一、接口清晰），对宿主入口仅做最小注册挂载，方便后续单独迭代或移除。"
    );
  } else if (mode === "fast") {
    lines.push(
      "- **极速直达**：直奔目标文件与根因，做最小外科手术式改动，跳过冗长铺垫与无关重构。"
    );
  } else if (mode === "experiment") {
    lines.push(
      "- **实验隔离**：本节点属于实验分支，请将实现尽量隔离在独立实验模块或可关闭开关中，避免污染主线稳定逻辑，便于后续一键转正或无痛回滚。"
    );
  } else if (mode === "architect") {
    lines.push(
      "- **先定契约再推进**：先理清模块输入/输出边界与依赖接口，先补全/拆细该节点的 `checklist`（或必要子模块），再按清单逐步落地。"
    );
  }

  if (includeFastProtocol) {
    lines.push(
      "- **提速读取**：优先直接阅读下文列出的关联文件，仅在必要时按需局部检索，避免全仓通读。"
    );
  }
  return lines;
}

function truncateText(text: string, maxLen: number): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLen) return normalized;
  return `${normalized.slice(0, maxLen)}…`;
}

function buildProjectConventionsLines(
  projectAiConfig: ProjectAiConfig | undefined,
  prefs: AiPromptPreferences,
  targetNode?: ModuleFlowNode
): string[] {
  const lines: string[] = [];
  if (prefs.includeProjectConventions && projectAiConfig) {
    if (projectAiConfig.pluginArchitecture?.trim()) {
      lines.push(
        `- **本项目插件/架构约定**：${projectAiConfig.pluginArchitecture.trim()}`
      );
    }
    if (projectAiConfig.verifyCommand?.trim()) {
      lines.push(
        `- **快捷验证命令**：完成后请执行 \`${projectAiConfig.verifyCommand.trim()}\``
      );
    }
    if (projectAiConfig.extraRules?.trim()) {
      lines.push(`- **项目额外约束**：${projectAiConfig.extraRules.trim()}`);
    }
    if (projectAiConfig.uiMotionSpec?.enabled) {
      lines.push(buildCompactUiPromptBlock(projectAiConfig.uiMotionSpec, targetNode));
    }
  }
  if (prefs.customSuffix.trim()) {
    lines.push(`- **附加要求**：${prefs.customSuffix.trim()}`);
  }
  return lines;
}

export type BuildNodePromptParams = {
  filePath: string | null;
  projectName: string;
  projectAiConfig?: ProjectAiConfig;
  node: ModuleFlowNode;
  nodes: ModuleFlowNode[];
  edges: Edge[];
  scopeLabels: string[];
  prefs: AiPromptPreferences;
  overrideMode?: AiPromptMode;
  omitBlueprintWritebackRule?: boolean;
};

export function buildNodePrompt({
  filePath,
  projectName,
  projectAiConfig,
  node,
  nodes,
  edges,
  scopeLabels,
  prefs,
  overrideMode,
  omitBlueprintWritebackRule = false,
}: BuildNodePromptParams): string {
  const effectiveMode = resolveEffectiveMode(prefs, node, overrideMode);
  const modeMeta = getAiPromptModeMeta(effectiveMode);
  const projectDir = getProjectDirFromFilePath(filePath);
  const nodeKind = node.data.subGraph
    ? "模块组/子系统"
    : node.data.isExperiment
      ? "实验分支"
      : "主线模块";

  const metaLines = [
    `- 项目：${projectName}${projectDir ? `（根目录：\`${projectDir}\`）` : ""}`,
    `- 模式：${modeMeta.label}（${modeMeta.summary}）`,
    `- 类型与状态：${nodeKind} · ${STATUS_META[node.data.status].label} · 节点 ID：\`${node.id}\``,
  ];
  if (scopeLabels.length > 0) {
    metaLines.push(`- 所在子系统路径：${scopeLabels.join(" > ")}`);
  }
  if (filePath) {
    metaLines.push(`- 蓝图文件：\`${filePath}\``);
  }

  const sections: string[] = [
    `# 开发任务：${node.data.label}\n${metaLines.join("\n")}`,
  ];

  const desc = node.data.description?.trim();
  if (desc) {
    sections.push(`## 目标与说明\n${desc}`);
  }

  if (node.data.subGraph && node.data.subGraph.nodes.length > 0) {
    const subLines = node.data.subGraph.nodes.map(
      (sub) =>
        `- [${STATUS_META[sub.data.status].label}] ${sub.data.label}（\`${sub.id}\`）`
    );
    sections.push(
      `## 子模块概览（${node.data.subGraph.nodes.length} 个）\n${subLines.join("\n")}`
    );
  }

  const checklist = node.data.checklist ?? [];
  if (checklist.length > 0) {
    const todoItems = checklist.filter((c) => !c.done);
    const doneItems = checklist.filter((c) => c.done);
    const ordered = [...todoItems, ...doneItems];
    sections.push(
      `## 待办清单（${doneItems.length}/${checklist.length}）\n${ordered
        .map((c) => `- [${c.done ? "x" : " "}] ${c.text}`)
        .join("\n")}`
    );
  }

  const linkedFiles = node.data.linkedFiles ?? [];
  if (linkedFiles.length > 0) {
    sections.push(
      `## 优先直达文件（免全仓扫描）\n${linkedFiles
        .map((f) => `- \`${f}\``)
        .join("\n")}`
    );
  }

  const noteImages = node.data.noteImages ?? [];
  if (noteImages.length > 0) {
    const imgLines = noteImages.map((img, idx) => {
      const absPath = resolveNoteImageAbsPath(filePath, img.relativePath);
      const label = img.caption?.trim() || `备注截图 ${idx + 1}`;
      if (absPath) {
        return `- ${label}：\`${absPath}\``;
      }
      if (img.relativePath) {
        return `- ${label}：\`${img.relativePath}\``;
      }
      return `- ${label}（内嵌草图）`;
    });
    sections.push(`## 备注附带图片（${noteImages.length} 张）\n${imgLines.join("\n")}`);
  }

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const predecessors = edges
    .filter((e) => e.target === node.id)
    .map((e) => nodeMap.get(e.source))
    .filter((n): n is ModuleFlowNode => Boolean(n));
  const successors = edges
    .filter((e) => e.source === node.id)
    .map((e) => nodeMap.get(e.target))
    .filter((n): n is ModuleFlowNode => Boolean(n));

  const boundaryLines: string[] = [];
  if (predecessors.length > 0) {
    if (prefs.includePredecessorContext) {
      boundaryLines.push("- **前置依赖**：");
      for (const pred of predecessors) {
        const predStatus = STATUS_META[pred.data.status].label;
        const predFiles = (pred.data.linkedFiles ?? []).slice(0, 4);
        if (predFiles.length > 0) {
          boundaryLines.push(
            `  - 「${pred.data.label}」（${predStatus}）→ 入口：${predFiles
              .map((f) => `\`${f}\``)
              .join("、")}`
          );
        } else if (pred.data.description?.trim()) {
          boundaryLines.push(
            `  - 「${pred.data.label}」（${predStatus}）→ ${truncateText(pred.data.description, 70)}`
          );
        } else {
          boundaryLines.push(`  - 「${pred.data.label}」（${predStatus}）`);
        }
      }
    } else {
      boundaryLines.push(
        `- **前置依赖**：${predecessors.map((p) => p.data.label).join("、")}`
      );
    }
  }
  if (successors.length > 0) {
    boundaryLines.push(
      `- **后续衔接（注意保持接口兼容）**：${successors
        .map((s) => s.data.label)
        .join("、")}`
    );
  }
  if (boundaryLines.length > 0) {
    sections.push(`## 上下游边界\n${boundaryLines.join("\n")}`);
  }

  const ruleLines = [
    ...buildModeGuidelines(effectiveMode, prefs.includeFastProtocol),
    ...buildProjectConventionsLines(projectAiConfig, prefs, node),
  ];
  if (filePath && !omitBlueprintWritebackRule) {
    const scopeHint =
      scopeLabels.length > 0
        ? `（位于子系统路径「${scopeLabels.join(" > ")}」的 \`subGraph\` 内）`
        : "";
    ruleLines.push(
      `- **蓝图回写**：完成后请直接更新 \`${filePath}\` 中节点 \`"${node.id}"\`${scopeHint} 的 \`status\`、\`checklist\`、\`description\`，并将新增/修改的关键文件路径写入 \`linkedFiles\`（保存后桌面端会自动实时刷新）。`
    );
  }
  if (ruleLines.length > 0) {
    sections.push(`## 执行与插件化要求\n${ruleLines.join("\n")}`);
  }

  return sections.join("\n\n");
}

export type BuildProjectPromptParams = {
  filePath: string | null;
  projectName: string;
  projectSummary: string;
  projectAiConfig?: ProjectAiConfig;
  nodes: ModuleFlowNode[];
  nextStepIds: Set<string>;
  scopeLabels: string[];
  prefs: AiPromptPreferences;
};

export function buildProjectPrompt({
  filePath,
  projectName,
  projectSummary,
  projectAiConfig,
  nodes,
  nextStepIds,
  scopeLabels,
  prefs,
}: BuildProjectPromptParams): string {
  const modeMeta = getAiPromptModeMeta(prefs.mode);
  const projectDir = getProjectDirFromFilePath(filePath);
  const activeNodes = nodes.filter((n) => !n.data.archived);
  const doneCount = activeNodes.filter((n) => n.data.status === "done").length;

  const metaLines = [
    `- 项目：${projectName}${projectDir ? `（根目录：\`${projectDir}\`）` : ""}`,
    `- 模式：${modeMeta.label}（${modeMeta.summary}）`,
    `- 进度：已完成 ${doneCount}/${activeNodes.length} 个当前视图模块`,
  ];
  if (scopeLabels.length > 0) {
    metaLines.push(`- 当前子系统路径：${scopeLabels.join(" > ")}`);
  }
  if (filePath) {
    metaLines.push(`- 蓝图文件：\`${filePath}\``);
  } else {
    metaLines.push(
      `- 提示：尚未保存到本地文件，建议先点击「保存」生成 \`devmap.json\``
    );
  }

  const sections: string[] = [
    `# 项目推进：${projectName}\n${metaLines.join("\n")}`,
  ];

  if (projectSummary.trim()) {
    sections.push(`## 项目简介\n${projectSummary.trim()}`);
  }

  const formatNodeBrief = (n: ModuleFlowNode, withDesc: boolean) => {
    const files = (n.data.linkedFiles ?? []).slice(0, 3);
    const parts = [`- **${n.data.label}**（\`${n.id}\`）`];
    if (withDesc && n.data.description?.trim()) {
      parts.push(`：${truncateText(n.data.description, 70)}`);
    }
    if (files.length > 0) {
      parts.push(`\n  - 直达文件：${files.map((f) => `\`${f}\``).join("、")}`);
    }
    return parts.join("");
  };

  const inProgress = activeNodes.filter((n) => n.data.status === "in_progress");
  if (inProgress.length > 0) {
    sections.push(
      `## 正在进行\n${inProgress.map((n) => formatNodeBrief(n, false)).join("\n")}`
    );
  }

  const nextSteps = activeNodes.filter((n) => nextStepIds.has(n.id));
  if (nextSteps.length > 0) {
    sections.push(
      `## 推荐下一步\n${nextSteps.map((n) => formatNodeBrief(n, true)).join("\n")}`
    );
  }

  const ruleLines = [
    ...buildModeGuidelines(prefs.mode, prefs.includeFastProtocol),
    ...buildProjectConventionsLines(projectAiConfig, prefs),
    filePath
      ? `- **蓝图回写**：请先读取 \`${filePath}\` 了解全貌；每完成一个模块或子任务，请同步更新对应节点的 \`status\`、\`checklist\`、\`description\`，并将关键改动路径补入 \`linkedFiles\`，我的 DevMap 画布会自动实时刷新。`
      : `- **蓝图回写**：先完成当前目标，并在保存 \`devmap.json\` 后同步维护节点状态与 \`linkedFiles\`。`,
  ];
  sections.push(`## 执行与插件化要求\n${ruleLines.join("\n")}`);

  return sections.join("\n\n");
}

export type BuildMultiNodesPromptParams = {
  filePath: string | null;
  projectName: string;
  projectAiConfig?: ProjectAiConfig;
  selectedNodes: ModuleFlowNode[];
  nodes: ModuleFlowNode[];
  edges: Edge[];
  scopeLabels: string[];
  prefs: AiPromptPreferences;
};

export function buildMultiNodesPrompt({
  filePath,
  projectName,
  projectAiConfig,
  selectedNodes,
  nodes,
  edges,
  scopeLabels,
  prefs,
}: BuildMultiNodesPromptParams): string {
  const modeMeta = getAiPromptModeMeta(prefs.mode);
  const projectDir = getProjectDirFromFilePath(filePath);
  const selectedIds = new Set(selectedNodes.map((n) => n.id));
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));

  const metaLines = [
    `- 项目：${projectName}${projectDir ? `（根目录：\`${projectDir}\`）` : ""}`,
    `- 模式：${modeMeta.label}（${modeMeta.summary}）`,
    `- 选中模块数：${selectedNodes.length}`,
  ];
  if (scopeLabels.length > 0) {
    metaLines.push(`- 所在子系统路径：${scopeLabels.join(" > ")}`);
  }
  if (filePath) {
    metaLines.push(`- 蓝图文件：\`${filePath}\``);
  }

  const sections: string[] = [
    `# 批量开发任务（${selectedNodes.length} 个模块）\n${metaLines.join("\n")}`,
  ];

  const moduleBlocks = selectedNodes.map((n, idx) => {
    const kind = n.data.subGraph
      ? "模块组"
      : n.data.isExperiment
        ? "实验分支"
        : "主线模块";
    const lines = [
      `### ${idx + 1}. ${n.data.label}（\`${n.id}\` · ${kind} · ${STATUS_META[n.data.status].label}）`,
    ];
    if (n.data.description?.trim()) {
      lines.push(n.data.description.trim());
    }
    const openTodos = (n.data.checklist ?? []).filter((c) => !c.done);
    if (openTodos.length > 0) {
      lines.push(openTodos.map((c) => `- [ ] ${c.text}`).join("\n"));
    }
    const files = n.data.linkedFiles ?? [];
    if (files.length > 0) {
      lines.push(`- 关联文件：${files.map((f) => `\`${f}\``).join("、")}`);
    }
    return lines.join("\n");
  });
  sections.push(`## 目标模块\n${moduleBlocks.join("\n\n")}`);

  if (prefs.includePredecessorContext) {
    const extPredIds = new Set<string>();
    for (const e of edges) {
      if (selectedIds.has(e.target) && !selectedIds.has(e.source)) {
        extPredIds.add(e.source);
      }
    }
    const extPreds = Array.from(extPredIds)
      .map((id) => nodeMap.get(id))
      .filter((n): n is ModuleFlowNode => Boolean(n));
    if (extPreds.length > 0) {
      const predLines = extPreds.map((pred) => {
        const files = (pred.data.linkedFiles ?? []).slice(0, 3);
        const suffix =
          files.length > 0
            ? ` → 入口：${files.map((f) => `\`${f}\``).join("、")}`
            : "";
        return `- 「${pred.data.label}」（${STATUS_META[pred.data.status].label}）${suffix}`;
      });
      sections.push(`## 外部前置依赖\n${predLines.join("\n")}`);
    }
  }

  const ruleLines = [
    ...buildModeGuidelines(prefs.mode, prefs.includeFastProtocol),
    ...buildProjectConventionsLines(projectAiConfig, prefs),
  ];
  if (filePath) {
    const idsText = selectedNodes.map((n) => `\`"${n.id}"\``).join("、");
    ruleLines.push(
      `- **蓝图回写**：完成后请一次性更新 \`${filePath}\` 中节点 ${idsText} 的 \`status\`、\`checklist\`、\`description\`，并将新增/修改的关键文件路径写入各自的 \`linkedFiles\`。`
    );
  }
  sections.push(`## 执行与插件化要求\n${ruleLines.join("\n")}`);

  return sections.join("\n\n");
}
