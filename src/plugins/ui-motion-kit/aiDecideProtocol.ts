import type { ModuleFlowNode } from "../../types/devmap";
import {
  getSlotDefinition,
  MOCHI_ANTI_PATTERNS,
  MOCHI_CONFLICT_RULES,
  normalizeUiMotionSpec,
  UI_KIT_LIST,
  UI_SLOT_IDS,
  UI_SLOTS,
} from "./kits";
import type { ProjectUiMotionSpec, UiSlotId } from "./types";

export type BuildAiUiDecisionPromptParams = {
  projectName: string;
  projectSummary: string;
  nodes: ModuleFlowNode[];
  currentSpec: ProjectUiMotionSpec;
  platformHint: string;
  toneHint: string;
};

const UI_NODE_RE = /UI|界面|样式|动效|前端|交互|组件|弹窗|抽屉|画布|导航|页面|主题|css|tsx/i;

export function buildAiUiDecisionPrompt({
  projectName,
  projectSummary,
  nodes,
  currentSpec,
  platformHint,
  toneHint,
}: BuildAiUiDecisionPromptParams): string {
  const activeNodes = nodes.filter((n) => !n.data.archived);
  const uiNodes = activeNodes.filter(
    (n) => UI_NODE_RE.test(n.data.label) || UI_NODE_RE.test(n.data.description)
  );
  const nodeSummary = (uiNodes.length > 0 ? uiNodes : activeNodes)
    .slice(0, 14)
    .map((n) => `- \`${n.id}\`：${n.data.label}`)
    .join("\n");

  const kitLines = UI_KIT_LIST.map(
    (k) => `- \`${k.id}\`（${k.name}）：${k.subtitle}`
  ).join("\n");

  const slotEnumLines = UI_SLOTS.map((slot) => {
    const opts = slot.options
      .map((o) => `\`${o.id}\`(${o.label})`)
      .join(" / ");
    return `- \`${slot.id}\`（${slot.label}）：${opts}`;
  }).join("\n");

  return [
    `# UI 风格与动效自主决策任务：${projectName}`,
    `请根据以下项目背景，为我自主决策整套 UI 模组与交互动效方案（使用 Mochi Design Kit 标准 Schema），并严格输出一段可被 DevMap 一键导入解析的 JSON。`,
    "",
    "## 项目上下文",
    `- **项目名称**：${projectName}`,
    `- **项目简介**：${projectSummary || "（未填写）"}`,
    `- **目标平台**：${platformHint || "Windows 桌面端 / Web"}`,
    `- **风格偏好**：${toneHint || "清晰耐看、跟手不花哨"}`,
    `- **当前预设**：\`${currentSpec.kitId}\` · 材质 \`${currentSpec.glassTier}\` · 种子色 \`${currentSpec.seedHex}\``,
    nodeSummary ? `### 相关模块节点（可按需写 nodeOverrides 局部覆盖）\n${nodeSummary}` : "",
    "",
    "## 可选风格包（kitId）",
    kitLines,
    "- `themeMode`：`auto` | `light` | `dark` | `pure_black`",
    "- `glassTier`：`regular` | `clear` | `frosted` | `none`",
    "- `cornerStyle`：`g2_continuous` | `standard`",
    "",
    "## 交互槽位枚举（slots 必须逐项给出合法 optionId 与中文理由 rationale）",
    slotEnumLines,
    "",
    "## 冲突裁决优先级（必须遵守）",
    ...MOCHI_CONFLICT_RULES.map((r) => `- ${r}`),
    "",
    "## 禁止反例",
    ...MOCHI_ANTI_PATTERNS.map((r) => `- ${r}`),
    "",
    "## 输出格式要求（仅输出一段 JSON 代码块，外加简短总结）",
    "```json",
    JSON.stringify(
      {
        kitId: "mochi",
        themeMode: "dark",
        seedHex: "#3B82F6",
        glassTier: "frosted",
        cornerStyle: "g2_continuous",
        reduceMotionAware: true,
        aiSummary: "一句话概括本套视觉与动效方案的整体取舍",
        slots: Object.fromEntries(
          UI_SLOT_IDS.map((id) => [
            id,
            {
              optionId: UI_SLOTS.find((s) => s.id === id)!.options[0].id,
              rationale: "结合该项目场景说明为何选此档位",
            },
          ])
        ),
        nodeOverrides: {},
      },
      null,
      2
    ),
    "```",
  ]
    .filter((line) => line !== "")
    .join("\n");
}

export type ParseAiDecisionResult =
  | {
      ok: true;
      spec: ProjectUiMotionSpec;
      appliedSlots: UiSlotId[];
      warnings: string[];
    }
  | {
      ok: false;
      error: string;
    };

function extractJsonObject(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  if (fenced && fenced[1]) {
    return fenced[1].trim();
  }
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return null;
}

export function parseAiUiDecisionJson(
  rawInput: string,
  fallbackSpec: ProjectUiMotionSpec
): ParseAiDecisionResult {
  const jsonText = extractJsonObject(rawInput);
  if (!jsonText) {
    return {
      ok: false,
      error: "未检测到 JSON 对象，请粘贴 AI 返回的完整 JSON 代码块。",
    };
  }

  let parsed: Record<string, unknown>;
  try {
    const val = JSON.parse(jsonText);
    if (!val || typeof val !== "object" || Array.isArray(val)) {
      return { ok: false, error: "JSON 根节点必须是对象（{ ... }）。" };
    }
    parsed = val as Record<string, unknown>;
  } catch (err) {
    return {
      ok: false,
      error: `JSON 语法错误：${err instanceof Error ? err.message : String(err)}`,
    };
  }

  const warnings: string[] = [];
  const appliedSlots: UiSlotId[] = [];
  const rawSlots =
    parsed.slots && typeof parsed.slots === "object"
      ? (parsed.slots as Record<string, unknown>)
      : {};

  for (const slotId of UI_SLOT_IDS) {
    const def = getSlotDefinition(slotId);
    const entry = rawSlots[slotId];
    if (!entry || typeof entry !== "object") {
      warnings.push(`槽位「${def.label}」未提供，保留当前设置`);
      continue;
    }
    const optId = (entry as Record<string, unknown>).optionId;
    if (typeof optId === "string" && def.options.some((o) => o.id === optId)) {
      appliedSlots.push(slotId);
    } else {
      warnings.push(`槽位「${def.label}」选项「${String(optId)}」不在枚举内，已回退默认`);
    }
  }

  const mergedCandidate: Record<string, unknown> = {
    ...fallbackSpec,
    ...parsed,
    enabled: true,
    decisionSource: "ai",
    updatedAt: new Date().toISOString(),
    slots: {
      ...fallbackSpec.slots,
      ...rawSlots,
    },
  };

  const normalized = normalizeUiMotionSpec(mergedCandidate);
  if (!normalized) {
    return { ok: false, error: "规范化 UI 决策配置失败，请检查字段结构。" };
  }

  return {
    ok: true,
    spec: normalized,
    appliedSlots,
    warnings,
  };
}
