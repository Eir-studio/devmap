import type { Edge } from "@xyflow/react";
import { STATUS_META, type ModuleFlowNode } from "../types/devmap";

const STATUS_ICON: Record<string, string> = {
  done: "✅",
  in_progress: "🔵",
  blocked: "🔴",
  todo: "⚪",
};

export function exportProjectToMarkdown(
  projectName: string,
  projectSummary: string,
  nodes: ModuleFlowNode[],
  edges: Edge[]
): string {
  const mainNodes = nodes.filter((n) => !n.data.isExperiment && !n.data.archived);
  const expNodes = nodes.filter((n) => n.data.isExperiment && !n.data.archived);
  const doneCount = mainNodes.filter((n) => n.data.status === "done").length;

  const nodeLabelById = new Map(nodes.map((n) => [n.id, n.data.label]));

  const formatNodeBlock = (n: ModuleFlowNode) => {
    const icon = STATUS_ICON[n.data.status] ?? "⚪";
    const statusLabel = STATUS_META[n.data.status]?.label ?? n.data.status;
    const deps = edges
      .filter((e) => e.target === n.id)
      .map((e) => nodeLabelById.get(e.source))
      .filter((x): x is string => Boolean(x));

    const lines: string[] = [
      `### ${icon} ${n.data.label}（${statusLabel}）`,
    ];
    if (n.data.description) {
      lines.push("", n.data.description);
    }
    if (deps.length > 0) {
      lines.push("", `- **前置依赖**：${deps.join("、")}`);
    }
    if (n.data.checklist.length > 0) {
      lines.push("", "**待办清单：**");
      for (const item of n.data.checklist) {
        lines.push(`- [${item.done ? "x" : " "}] ${item.text}`);
      }
    }
    return lines.join("\n");
  };

  const sections: string[] = [
    `# ${projectName}`,
    projectSummary ? `> ${projectSummary}` : "",
    `- **主线进度**：已完成 ${doneCount} / ${mainNodes.length} 个模块`,
    `- **导出时间**：${new Date().toLocaleString("zh-CN")}`,
    "",
    "---",
    "",
    "## 主线模块路线图",
    "",
    ...mainNodes.map(formatNodeBlock).flatMap((b) => [b, ""]),
  ];

  if (expNodes.length > 0) {
    sections.push(
      "---",
      "",
      "## 实验分支（灵感试错沙盘）",
      "",
      ...expNodes.map(formatNodeBlock).flatMap((b) => [b, ""])
    );
  }

  return sections.filter((s) => s !== undefined).join("\n");
}
