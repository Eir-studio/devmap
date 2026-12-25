import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Check, ChevronUp, Copy, Eye, Info, X } from "lucide-react";
import type { ModuleFlowNode } from "../../types/devmap";
import type { DevMapPluginHost } from "../types";
import { AiModeComparisonList } from "./AiModeGuidePanel";
import { buildNodePrompt, resolveEffectiveMode } from "./promptBuilder";
import {
  AI_PROMPT_MODES,
  getAiPromptModeMeta,
  useAiPromptPrefs,
  type AiPromptMode,
} from "./store";

type AiNodeCopyFooterProps = {
  host: DevMapPluginHost;
  node: ModuleFlowNode;
  trailingAction?: ReactNode;
};

export function AiNodeCopyFooter({
  host,
  node,
  trailingAction,
}: AiNodeCopyFooterProps) {
  const [prefs] = useAiPromptPrefs();
  const [overrideMode, setOverrideMode] = useState<AiPromptMode | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [panelTab, setPanelTab] = useState<"mode" | "preview">("mode");
  const [detailGuideOpen, setDetailGuideOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setOverrideMode(null);
    setPanelOpen(false);
    setPanelTab("mode");
    setDetailGuideOpen(false);
    setCopied(false);
  }, [node.id]);

  useEffect(() => {
    if (!panelOpen) return;

    const onMouseDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setPanelOpen(false);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setPanelOpen(false);
      }
    };

    window.addEventListener("mousedown", onMouseDown);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [panelOpen]);

  const effectiveMode = resolveEffectiveMode(
    prefs,
    node,
    overrideMode ?? undefined
  );
  const modeMeta = getAiPromptModeMeta(effectiveMode);

  const promptText = useMemo(
    () =>
      buildNodePrompt({
        filePath: host.filePath,
        projectName: host.projectName,
        projectAiConfig: host.projectAiConfig,
        node,
        nodes: host.nodes,
        edges: host.edges,
        scopeLabels: host.scopeLabels,
        prefs,
        overrideMode: overrideMode ?? undefined,
      }),
    [
      host.filePath,
      host.projectName,
      host.projectAiConfig,
      node,
      host.nodes,
      host.edges,
      host.scopeLabels,
      prefs,
      overrideMode,
    ]
  );

  const handleCopy = async () => {
    await navigator.clipboard.writeText(promptText);
    setCopied(true);
    host.showToast(
      `已按「${modeMeta.label}」模式复制模块「${node.data.label}」给 AI`
    );
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div
      ref={rootRef}
      className="relative border-t border-slate-100 bg-slate-50/80 px-4 py-2.5 dark:border-[#1E2436] dark:bg-[#0F131D]/85"
    >
      {/* On-demand upward popover for AI mode selection & prompt preview */}
      {panelOpen && (
        <div className="absolute right-4 bottom-[calc(100%+8px)] left-4 z-30 overflow-hidden rounded-2xl border border-slate-200/90 bg-white/98 p-3 shadow-[0_12px_36px_rgba(15,23,42,0.16)] backdrop-blur-xl dark:border-[#262E44] dark:bg-[#141926]/98 dark:shadow-[0_18px_42px_rgba(0,0,0,0.6)]">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
              {panelTab === "mode" ? "AI 协作模式" : "提示词预览"}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  setPanelTab((t) => (t === "mode" ? "preview" : "mode"))
                }
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10px] font-medium transition ${
                  panelTab === "preview"
                    ? "bg-indigo-500/15 text-indigo-600 dark:bg-indigo-500/25 dark:text-indigo-200"
                    : "text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-slate-200"
                }`}
              >
                <Eye className="h-3 w-3" />
                {panelTab === "preview" ? "返回模式" : "预览提示词"}
              </button>
              <button
                type="button"
                title="收起"
                onClick={() => setPanelOpen(false)}
                className="rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {panelTab === "mode" ? (
            <div>
              {detailGuideOpen ? (
                <div className="max-h-56 overflow-y-auto pr-0.5">
                  <AiModeComparisonList
                    compact
                    activeMode={effectiveMode}
                    onSelectMode={(m) => {
                      setOverrideMode(m);
                      setDetailGuideOpen(false);
                    }}
                  />
                </div>
              ) : (
                <div className="space-y-1">
                  {AI_PROMPT_MODES.map((m) => {
                    const active = effectiveMode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setOverrideMode(m.id)}
                        className={`flex w-full items-start justify-between gap-2 rounded-xl border px-2.5 py-2 text-left transition ${
                          active
                            ? "border-indigo-500/50 bg-indigo-50/80 dark:border-indigo-400/45 dark:bg-indigo-500/15"
                            : "border-transparent bg-slate-50/80 hover:border-slate-200 hover:bg-slate-100/80 dark:bg-white/[0.03] dark:hover:border-[#2C354D] dark:hover:bg-white/[0.06]"
                        }`}
                      >
                        <div className="min-w-0">
                          <div
                            className={`text-xs font-semibold ${
                              active
                                ? "text-indigo-700 dark:text-indigo-200"
                                : "text-slate-700 dark:text-slate-200"
                            }`}
                          >
                            {m.label}
                          </div>
                          <div className="mt-0.5 truncate text-[10px] text-slate-500 dark:text-slate-400">
                            {m.suitableFor}
                          </div>
                        </div>
                        {active && (
                          <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-indigo-500 text-white">
                            <Check className="h-2.5 w-2.5" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-2 dark:border-[#202638]">
                <button
                  type="button"
                  onClick={() => setDetailGuideOpen((v) => !v)}
                  className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-500 transition hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-300"
                >
                  <Info className="h-3 w-3" />
                  {detailGuideOpen ? "返回简洁列表" : "查看详细策略对比"}
                </button>
                <span className="text-[10px] text-slate-400 dark:text-slate-500">
                  {promptText.length} 字
                </span>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-slate-950 p-2.5 dark:border-[#2A3248] dark:bg-[#090B10]">
              <div className="mb-1 flex items-center justify-between text-[10px] text-slate-400">
                <span>{modeMeta.label}模式提示词</span>
                <span>{promptText.length} 字</span>
              </div>
              <pre className="max-h-56 overflow-y-auto whitespace-pre-wrap break-words font-mono text-[10px] leading-relaxed text-slate-200">
                {promptText}
              </pre>
            </div>
          )}
        </div>
      )}

      {/* Compact single-row split action bar */}
      <div className="flex items-center gap-2">
        <div className="flex flex-1 items-stretch overflow-hidden rounded-xl bg-indigo-500 text-white shadow-sm transition hover:bg-indigo-400">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex flex-1 items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium transition hover:bg-white/10"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 shrink-0" />
                <span>已复制，去粘贴给 AI</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 shrink-0" />
                <span>复制给 AI 开发</span>
                <span className="rounded bg-white/20 px-1.5 py-0.5 text-[10px] font-medium leading-none">
                  {modeMeta.shortLabel}
                </span>
              </>
            )}
          </button>

          <button
            type="button"
            title="切换 AI 模式或预览提示词"
            aria-expanded={panelOpen}
            onClick={() => setPanelOpen((v) => !v)}
            className={`inline-flex items-center justify-center border-l border-white/20 px-2.5 transition hover:bg-white/15 ${
              panelOpen ? "bg-white/15" : ""
            }`}
          >
            <ChevronUp
              className={`h-3.5 w-3.5 transition-transform duration-150 ${
                panelOpen ? "rotate-180" : ""
              }`}
            />
          </button>
        </div>

        {trailingAction}
      </div>
    </div>
  );
}
