import { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  BookmarkPlus,
  Check,
  Copy,
  FolderOpen,
  Palette,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import type { DevMapPluginHost } from "../types";
import {
  buildAiUiDecisionPrompt,
  parseAiUiDecisionJson,
} from "./aiDecideProtocol";
import {
  createDefaultUiMotionSpec,
  OFFLINE_SMART_PRESETS,
  SEED_COLOR_PRESETS,
  UI_KIT_LIST,
  UI_KITS,
  UI_SLOTS,
} from "./kits";
import { MiniSlotPreview } from "./MiniSlotPreview";
import {
  buildCompactUiPromptBlock,
  buildDesignTokensCss,
  buildMotionTokensJson,
  buildUiSpecMarkdown,
  exportUiSpecBundleToDisk,
} from "./specExporter";
import {
  closeUiMotionDrawer,
  deleteUiMotionTemplate,
  saveUiMotionTemplate,
  setReduceMotionPreview,
  setUiFocusNodeId,
  setUiMotionTab,
  useUiMotionDrawerState,
  useUiMotionTemplates,
} from "./store";
import type {
  ProjectUiMotionSpec,
  UiGlassTier,
  UiKitId,
  UiSlotId,
  UiThemeMode,
} from "./types";

const GLASS_OPTIONS: { id: UiGlassTier; label: string }[] = [
  { id: "regular", label: "常规玻璃" },
  { id: "clear", label: "高透折射" },
  { id: "frosted", label: "毛玻璃" },
  { id: "none", label: "纯色实底" },
];

const THEME_OPTIONS: { id: UiThemeMode; label: string }[] = [
  { id: "auto", label: "跟随系统" },
  { id: "light", label: "浅色" },
  { id: "dark", label: "深色" },
  { id: "pure_black", label: "纯黑" },
];

export function UiMotionDrawer({ host }: { host: DevMapPluginHost }) {
  const drawer = useUiMotionDrawerState();
  const templates = useUiMotionTemplates();

  const spec: ProjectUiMotionSpec = useMemo(
    () => host.projectAiConfig?.uiMotionSpec ?? createDefaultUiMotionSpec("mochi"),
    [host.projectAiConfig?.uiMotionSpec]
  );

  const [tplName, setTplName] = useState("");
  const [platformHint, setPlatformHint] = useState("Windows 桌面端 (Tauri + React)");
  const [toneHint, setToneHint] = useState("清晰克制、跟手不花哨");
  const [aiJsonInput, setAiJsonInput] = useState("");
  const [parseFeedback, setParseFeedback] = useState<{
    kind: "ok" | "error";
    text: string;
  } | null>(null);
  const [showPromptPreview, setShowPromptPreview] = useState(false);
  const [exportTab, setExportTab] = useState<"md" | "css" | "json">("md");
  const [lastExportDir, setLastExportDir] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeUiMotionDrawer();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const commitSpec = (next: ProjectUiMotionSpec) => {
    host.updateProjectAiConfig({
      uiMotionSpec: {
        ...next,
        updatedAt: new Date().toISOString(),
      },
    });
  };

  const applyKit = (kitId: UiKitId) => {
    const kit = UI_KITS[kitId];
    commitSpec({
      ...spec,
      kitId,
      seedHex: kit.defaultSeedHex,
      themeMode: kit.defaultThemeMode,
      glassTier: kit.defaultGlassTier,
      cornerStyle: kit.defaultCornerStyle,
      decisionSource: "manual",
      slots: Object.fromEntries(
        UI_SLOTS.map((s) => [s.id, { optionId: kit.defaultSlots[s.id] }])
      ) as ProjectUiMotionSpec["slots"],
    });
    host.showToast(`已切换风格模组：${kit.name}`);
  };

  const activeNode = useMemo(() => {
    if (!drawer.focusNodeId) return null;
    return host.nodes.find((n) => n.id === drawer.focusNodeId) ?? null;
  }, [drawer.focusNodeId, host.nodes]);

  const setSlotOption = (slotId: UiSlotId, optionId: string) => {
    if (activeNode) {
      const prevMap = spec.nodeOverrides ?? {};
      const prevNode = prevMap[activeNode.id] ?? {};
      commitSpec({
        ...spec,
        nodeOverrides: {
          ...prevMap,
          [activeNode.id]: {
            ...prevNode,
            [slotId]: { optionId },
          },
        },
      });
      return;
    }
    commitSpec({
      ...spec,
      decisionSource: spec.decisionSource === "ai" ? "hybrid" : spec.decisionSource,
      slots: {
        ...spec.slots,
        [slotId]: { optionId },
      },
    });
  };

  const clearNodeOverride = (slotId: UiSlotId) => {
    if (!activeNode || !spec.nodeOverrides?.[activeNode.id]) return;
    const prevMap = { ...spec.nodeOverrides };
    const nodeMap = { ...prevMap[activeNode.id] };
    delete nodeMap[slotId];
    if (Object.keys(nodeMap).length === 0) delete prevMap[activeNode.id];
    else prevMap[activeNode.id] = nodeMap;
    commitSpec({
      ...spec,
      nodeOverrides: Object.keys(prevMap).length > 0 ? prevMap : undefined,
    });
  };

  const aiDecisionPrompt = useMemo(
    () =>
      buildAiUiDecisionPrompt({
        projectName: host.projectName,
        projectSummary: host.projectSummary,
        nodes: host.nodes,
        currentSpec: spec,
        platformHint,
        toneHint,
      }),
    [host.projectName, host.projectSummary, host.nodes, spec, platformHint, toneHint]
  );

  const copyText = async (key: string, text: string, label: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    host.showToast(`已复制：${label}`);
    setTimeout(() => setCopiedKey((k) => (k === key ? null : k)), 1800);
  };

  const exportContent = useMemo(() => {
    if (exportTab === "css") return buildDesignTokensCss(spec);
    if (exportTab === "json") return buildMotionTokensJson(spec);
    return buildUiSpecMarkdown(spec, host.projectName);
  }, [exportTab, spec, host.projectName]);

  const handleExportDisk = async () => {
    const saved = await host.ensureSavedForAi();
    if (!saved || !host.filePath) return;
    try {
      const res = await exportUiSpecBundleToDisk(
        host.filePath,
        spec,
        host.projectName
      );
      setLastExportDir(res.dirPath);
      host.showToast("已导出 UI_SPEC.md / design-tokens.css / motion-tokens.json");
    } catch (err) {
      host.showToast(
        `导出失败：${err instanceof Error ? err.message : String(err)}`
      );
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="absolute inset-0 bg-slate-950/35 backdrop-blur-[2px]"
        onClick={closeUiMotionDrawer}
      />

      <aside className="relative z-10 flex h-full w-full max-w-[540px] flex-col border-l border-slate-200/80 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#0F131F]">
        <style>{`@keyframes mochiMiniPop{from{opacity:.2;filter:blur(4px);transform:translateY(5px)}to{opacity:1;filter:blur(0);transform:translateY(0)}}`}</style>

        {/* Header */}
        <header className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-fuchsia-500/15 text-fuchsia-600 dark:text-fuchsia-300">
              <Palette className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                  UI 风格与动效模组库
                </h2>
                <span className="rounded-full bg-fuchsia-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-fuchsia-700 dark:text-fuchsia-300">
                  实验
                </span>
              </div>
              <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {UI_KITS[spec.kitId].name} · {spec.decisionSource === "ai" ? "AI 自主决策" : spec.decisionSource === "hybrid" ? "预设 + 微调" : "手动选配"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                commitSpec({ ...spec, enabled: !spec.enabled });
                host.showToast(
                  !spec.enabled
                    ? "已开启：发给 AI 开发时自动注入 UI 与动效规范"
                    : "已关闭 UI 规范自动注入"
                );
              }}
              className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                spec.enabled
                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                  : "bg-slate-200/80 text-slate-600 dark:bg-slate-800 dark:text-slate-400"
              }`}
              title="开启后，ai-prompt 发给 AI 开发时会自动附带已锁定的 UI/动效规范"
            >
              {spec.enabled ? "已注入 AI ✓" : "未注入 AI"}
            </button>
            <button
              type="button"
              onClick={closeUiMotionDrawer}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Tabs */}
        <div className="flex gap-1 border-b border-slate-200 px-4 py-2 dark:border-slate-800">
          {(
            [
              ["picker", "槽位选配"],
              ["ai", "AI 自主决策"],
              ["export", "导出与联动"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setUiMotionTab(id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                drawer.activeTab === id
                  ? "bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300"
                  : "text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4">
          {drawer.activeTab === "picker" && (
            <div className="space-y-4">
              {spec.aiSummary && (
                <div className="rounded-xl border border-indigo-500/25 bg-indigo-50/70 p-2.5 text-xs text-indigo-800 dark:bg-indigo-500/10 dark:text-indigo-200">
                  <strong className="mr-1">当前方案说明：</strong>
                  {spec.aiSummary}
                </div>
              )}

              {/* Scope selector */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2 dark:border-slate-800 dark:bg-slate-900/60">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">
                    配置范围：
                  </span>
                  <select
                    value={drawer.focusNodeId ?? ""}
                    onChange={(e) =>
                      setUiFocusNodeId(e.target.value ? e.target.value : null)
                    }
                    className="max-w-[220px] rounded-md border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="">项目全局默认</option>
                    {host.nodes
                      .filter((n) => !n.data.archived)
                      .map((n) => (
                        <option key={n.id} value={n.id}>
                          单节点：{n.data.label}
                        </option>
                      ))}
                  </select>
                </div>
                <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400">
                  <input
                    type="checkbox"
                    checked={drawer.reduceMotionPreview}
                    onChange={(e) => setReduceMotionPreview(e.target.checked)}
                    className="accent-fuchsia-500"
                  />
                  减弱动画预览
                </label>
              </div>

              {/* Kit Presets */}
              <div>
                <div className="mb-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  风格模组包（Kit）
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {UI_KIT_LIST.map((kit) => {
                    const selected = spec.kitId === kit.id;
                    return (
                      <button
                        key={kit.id}
                        type="button"
                        onClick={() => applyKit(kit.id)}
                        className={`rounded-xl border p-2.5 text-left transition ${
                          selected
                            ? "border-fuchsia-500 bg-fuchsia-500/10 ring-1 ring-fuchsia-500/30"
                            : "border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate text-xs font-bold text-slate-900 dark:text-slate-100">
                            {kit.name}
                          </span>
                        </div>
                        <p className="mt-1 line-clamp-2 text-[10.5px] leading-snug text-slate-500 dark:text-slate-400">
                          {kit.subtitle}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Global Appearance Tokens */}
              <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-900/50">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    种子色
                  </span>
                  <div className="flex items-center gap-1.5">
                    {SEED_COLOR_PRESETS.map((p) => (
                      <button
                        key={p.hex}
                        type="button"
                        title={p.name}
                        onClick={() => commitSpec({ ...spec, seedHex: p.hex })}
                        className={`h-5 w-5 rounded-full border-2 transition ${
                          spec.seedHex.toUpperCase() === p.hex.toUpperCase()
                            ? "scale-110 border-slate-900 dark:border-white"
                            : "border-transparent"
                        }`}
                        style={{ backgroundColor: p.hex }}
                      />
                    ))}
                    <input
                      type="color"
                      value={spec.seedHex}
                      onChange={(e) =>
                        commitSpec({ ...spec, seedHex: e.target.value.toUpperCase() })
                      }
                      className="h-6 w-6 cursor-pointer rounded border-0 bg-transparent p-0"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    材质分级
                  </span>
                  <div className="flex flex-wrap gap-1">
                    {GLASS_OPTIONS.map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => commitSpec({ ...spec, glassTier: g.id })}
                        className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                          spec.glassTier === g.id
                            ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                            : "bg-white text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                        }`}
                      >
                        {g.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    主题模式
                  </span>
                  <div className="flex flex-wrap gap-1">
                    {THEME_OPTIONS.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => commitSpec({ ...spec, themeMode: t.id })}
                        className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                          spec.themeMode === t.id
                            ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                            : "bg-white text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* 7 Interactive Slots */}
              <div className="space-y-3">
                {UI_SLOTS.map((slot) => {
                  const nodeOv = activeNode
                    ? spec.nodeOverrides?.[activeNode.id]?.[slot.id]
                    : undefined;
                  const currentDec = nodeOv ?? spec.slots[slot.id];
                  const selectedOpt =
                    slot.options.find((o) => o.id === currentDec.optionId) ??
                    slot.options[0];
                  return (
                    <div
                      key={slot.id}
                      className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900/70"
                    >
                      <div className="mb-2 flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                              {slot.label}
                            </span>
                            {nodeOv && (
                              <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                                节点覆盖
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {slot.subtitle}
                          </p>
                        </div>
                        {nodeOv && (
                          <button
                            type="button"
                            onClick={() => clearNodeOverride(slot.id)}
                            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <RotateCcw className="h-3 w-3" />
                            恢复全局
                          </button>
                        )}
                      </div>

                      <div className="mb-2 flex flex-wrap gap-1.5">
                        {slot.options.map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setSlotOption(slot.id, opt.id)}
                            className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                              currentDec.optionId === opt.id
                                ? "border-fuchsia-500 bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-200"
                                : "border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>

                      <MiniSlotPreview
                        slotId={slot.id}
                        optionId={selectedOpt.id}
                        glassTier={spec.glassTier}
                        seedHex={spec.seedHex}
                        reduceMotion={drawer.reduceMotionPreview}
                      />

                      <div className="mt-2 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                        <span>{selectedOpt.summary}</span>
                        {currentDec.rationale && (
                          <span className="ml-1.5 rounded bg-indigo-500/10 px-1.5 py-0.5 text-indigo-700 dark:text-indigo-300">
                            理由：{currentDec.rationale}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Save / Reuse Cross-Project Templates */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/60">
                <div className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  跨项目 UI 模板收藏
                </div>
                <div className="flex gap-2">
                  <input
                    value={tplName}
                    onChange={(e) => setTplName(e.target.value)}
                    placeholder="模板名称，如：桌面工具清爽版"
                    className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const saved = saveUiMotionTemplate(tplName, spec);
                      setTplName("");
                      host.showToast(`已收藏模板：${saved.name}`);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white dark:bg-slate-100 dark:text-slate-900"
                  >
                    <BookmarkPlus className="h-3.5 w-3.5" />
                    收藏
                  </button>
                </div>
                {templates.length > 0 && (
                  <div className="mt-2.5 space-y-1.5">
                    {templates.map((tpl) => (
                      <div
                        key={tpl.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            commitSpec({ ...tpl.spec, enabled: spec.enabled });
                            host.showToast(`已应用模板：${tpl.name}`);
                          }}
                          className="truncate text-left font-medium text-slate-800 hover:text-fuchsia-600 dark:text-slate-200"
                        >
                          {tpl.name} ·{" "}
                          <span className="text-[10.5px] text-slate-500">
                            {UI_KITS[tpl.spec.kitId].name}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteUiMotionTemplate(tpl.id)}
                          className="text-slate-400 hover:text-rose-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {drawer.activeTab === "ai" && (
            <div className="space-y-4">
              {/* Offline smart presets */}
              <div>
                <div className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  一键规则推荐（免调用 AI）
                </div>
                <div className="space-y-2">
                  {OFFLINE_SMART_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        commitSpec({ ...preset.apply(spec), enabled: true });
                        host.showToast(`已应用「${preset.label}」`);
                        setUiMotionTab("picker");
                      }}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 text-left transition hover:border-fuchsia-400 hover:bg-fuchsia-500/5 dark:border-slate-800 dark:bg-slate-900/60"
                    >
                      <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                        {preset.label}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {preset.summary}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* AI Auto-Decide Prompt Generator */}
              <div className="space-y-2.5 rounded-xl border border-indigo-500/30 bg-indigo-50/40 p-3 dark:bg-indigo-500/10">
                <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-800 dark:text-indigo-200">
                  <Sparkles className="h-3.5 w-3.5" />
                  交给 AI 自主决策整套 UI 与动效
                </div>
                <div className="grid grid-cols-1 gap-2">
                  <input
                    value={platformHint}
                    onChange={(e) => setPlatformHint(e.target.value)}
                    placeholder="目标平台，如：Windows 桌面端 / Android / Web"
                    className="rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-xs dark:border-indigo-500/30 dark:bg-slate-900"
                  />
                  <input
                    value={toneHint}
                    onChange={(e) => setToneHint(e.target.value)}
                    placeholder="风格偏好，如：克制专业 / 活泼软弹 / 高级暗色"
                    className="rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-xs dark:border-indigo-500/30 dark:bg-slate-900"
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void copyText("ai-prompt", aiDecisionPrompt, "AI 自主决策提示词")
                    }
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
                  >
                    {copiedKey === "ai-prompt" ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    复制 AI 决策提示词
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowPromptPreview((v) => !v)}
                    className="rounded-lg border border-indigo-300 px-3 py-2 text-xs font-medium text-indigo-700 dark:border-indigo-500/40 dark:text-indigo-200"
                  >
                    {showPromptPreview ? "收起" : "预览"}
                  </button>
                </div>
                {showPromptPreview && (
                  <pre className="max-h-52 overflow-auto rounded-lg border border-indigo-200/80 bg-white p-2.5 text-[10.5px] leading-relaxed text-slate-700 dark:border-indigo-500/30 dark:bg-slate-950 dark:text-slate-300">
                    {aiDecisionPrompt}
                  </pre>
                )}
              </div>

              {/* Paste AI JSON back */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  导入 AI 返回的决策 JSON（自动回填选配台）
                </div>
                <textarea
                  value={aiJsonInput}
                  onChange={(e) => setAiJsonInput(e.target.value)}
                  rows={7}
                  placeholder="粘贴 AI 输出的 ```json ... ``` 代码块或纯 JSON 对象…"
                  className="w-full rounded-xl border border-slate-300 bg-white p-2.5 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-900"
                />
                <button
                  type="button"
                  onClick={() => {
                    const res = parseAiUiDecisionJson(aiJsonInput, spec);
                    if (!res.ok) {
                      setParseFeedback({ kind: "error", text: res.error });
                      return;
                    }
                    commitSpec(res.spec);
                    const warnText =
                      res.warnings.length > 0
                        ? `（提示：${res.warnings.join("；")}）`
                        : "";
                    setParseFeedback({
                      kind: "ok",
                      text: `已成功回填 ${res.appliedSlots.length} 个槽位并启用 AI 注入${warnText}`,
                    });
                    host.showToast(`已导入 AI 决策（${res.appliedSlots.length} 个槽位）`);
                  }}
                  className="w-full rounded-xl bg-fuchsia-600 px-3 py-2 text-xs font-semibold text-white hover:bg-fuchsia-500"
                >
                  解析并回填到槽位选配台
                </button>
                {parseFeedback && (
                  <div
                    className={`rounded-lg px-3 py-2 text-[11px] ${
                      parseFeedback.kind === "ok"
                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                        : "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                    }`}
                  >
                    {parseFeedback.text}
                  </div>
                )}
              </div>
            </div>
          )}

          {drawer.activeTab === "export" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleExportDisk()}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white dark:bg-slate-100 dark:text-slate-900"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  导出 3 个规范文件到 ui-spec/
                </button>
                {lastExportDir && (
                  <button
                    type="button"
                    onClick={() =>
                      void invoke("reveal_in_explorer", { path: lastExportDir })
                    }
                    className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-medium dark:border-slate-700"
                  >
                    定位目录
                  </button>
                )}
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="flex gap-1">
                  {(
                    [
                      ["md", "UI_SPEC.md"],
                      ["css", "design-tokens.css"],
                      ["json", "motion-tokens.json"],
                    ] as const
                  ).map(([k, label]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setExportTab(k)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                        exportTab === k
                          ? "bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300"
                          : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void copyText("export-code", exportContent, exportTab.toUpperCase())
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-[11px] font-medium dark:border-slate-700"
                >
                  <Copy className="h-3 w-3" />
                  复制
                </button>
              </div>

              <pre className="max-h-72 overflow-auto rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-[10.5px] leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
                {exportContent}
              </pre>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/60">
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    ai-prompt / auto-flow 自动注入摘要预览
                  </span>
                  <span className="text-[10.5px] text-slate-500">
                    {spec.enabled ? "当前已生效" : "右上角开启后生效"}
                  </span>
                </div>
                <pre className="overflow-auto whitespace-pre-wrap text-[10.5px] leading-relaxed text-slate-600 dark:text-slate-400">
                  {buildCompactUiPromptBlock(spec)}
                </pre>
              </div>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
