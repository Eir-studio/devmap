import { useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Copy,
  Eye,
  Info,
  Sparkles,
  X,
} from "lucide-react";
import type { DevMapPluginHost } from "../types";
import { AiModeActiveHint, AiModeComparisonList } from "./AiModeGuidePanel";
import { buildProjectPrompt } from "./promptBuilder";
import {
  AI_PROMPT_MODES,
  useAiPromptPrefs,
  type AiPromptMode,
} from "./store";

type AiPromptConfigPopoverProps = {
  host: DevMapPluginHost;
  onCopyProjectPrompt: () => void;
  onClose: () => void;
};

export function AiPromptConfigPopover({
  host,
  onCopyProjectPrompt,
  onClose,
}: AiPromptConfigPopoverProps) {
  const [prefs, updatePrefs] = useAiPromptPrefs();
  const [previewOpen, setPreviewOpen] = useState(false);
  const [inspectedMode, setInspectedMode] = useState<AiPromptMode | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);

  const previewText = useMemo(() => {
    if (!previewOpen) return "";
    return buildProjectPrompt({
      filePath: host.filePath,
      projectName: host.projectName,
      projectSummary: host.projectSummary,
      projectAiConfig: host.projectAiConfig,
      nodes: host.nodes,
      nextStepIds: host.nextStepIds,
      scopeLabels: host.scopeLabels,
      prefs,
    });
  }, [previewOpen, host, prefs]);

  return (
    <div className="absolute right-0 mt-2 z-30 w-[380px] overflow-hidden rounded-2xl border border-slate-200 bg-white/98 shadow-2xl backdrop-blur-xl dark:border-[#23293B] dark:bg-[#141926]/98">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-200 px-3.5 py-2.5 dark:border-[#23293B]">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-indigo-500 dark:text-indigo-400" />
          <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
            AI 提速提示词配置
          </span>
          <span className="rounded-full bg-indigo-500/10 px-1.5 py-0.5 text-[10px] font-medium text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300">
            插件
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="max-h-[460px] space-y-3.5 overflow-y-auto px-3.5 py-3">
        {/* Mode selector 2x2 grid */}
        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              默认开发提速模式
            </span>
            <button
              type="button"
              onClick={() => setGuideOpen((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium transition ${
                guideOpen
                  ? "bg-indigo-500/15 text-indigo-600 dark:bg-indigo-500/25 dark:text-indigo-200"
                  : "text-slate-500 hover:bg-slate-100 hover:text-indigo-600 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-indigo-300"
              }`}
            >
              <Info className="h-3 w-3" />
              {guideOpen ? "收起对比" : "怎么选？"}
            </button>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {AI_PROMPT_MODES.map((m) => {
              const active = prefs.mode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => updatePrefs({ mode: m.id })}
                  onMouseEnter={() => setInspectedMode(m.id)}
                  onMouseLeave={() => setInspectedMode(null)}
                  onFocus={() => setInspectedMode(m.id)}
                  onBlur={() => setInspectedMode(null)}
                  className={`rounded-xl border px-2.5 py-2 text-left transition ${
                    active
                      ? "border-indigo-500 bg-indigo-50 dark:border-indigo-400 dark:bg-indigo-500/15"
                      : "border-slate-200 bg-slate-50/80 hover:border-slate-300 dark:border-[#23293B] dark:bg-[#0D1018] dark:hover:border-[#36415E]"
                  }`}
                >
                  <div
                    className={`text-xs font-semibold ${
                      active
                        ? "text-indigo-700 dark:text-indigo-200"
                        : "text-slate-700 dark:text-slate-200"
                    }`}
                  >
                    {m.label}
                  </div>
                  <div className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-slate-500 dark:text-slate-400">
                    {m.suitableFor}
                  </div>
                </button>
              );
            })}
          </div>
          {guideOpen ? (
            <AiModeComparisonList
              activeMode={prefs.mode}
              onSelectMode={(mode) => updatePrefs({ mode })}
            />
          ) : (
            <AiModeActiveHint
              mode={inspectedMode ?? prefs.mode}
              isPreview={Boolean(inspectedMode && inspectedMode !== prefs.mode)}
            />
          )}
        </div>

        {/* Context switches */}
        <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 dark:border-[#202638] dark:bg-[#0D1018]">
          <label className="flex cursor-pointer items-center gap-2 text-[11px] text-slate-700 dark:text-slate-200">
            <input
              type="checkbox"
              checked={prefs.autoExperimentMode}
              onChange={(e) =>
                updatePrefs({ autoExperimentMode: e.target.checked })
              }
              className="h-3.5 w-3.5 cursor-pointer accent-indigo-500"
            />
            <span>实验分支自动切换为「实验沙盘」模式</span>
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-[11px] text-slate-700 dark:text-slate-200">
            <input
              type="checkbox"
              checked={prefs.includePredecessorContext}
              onChange={(e) =>
                updatePrefs({ includePredecessorContext: e.target.checked })
              }
              className="h-3.5 w-3.5 cursor-pointer accent-indigo-500"
            />
            <span>自动附带前置依赖的关联文件（加速定位）</span>
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-[11px] text-slate-700 dark:text-slate-200">
            <input
              type="checkbox"
              checked={prefs.includeFastProtocol}
              onChange={(e) =>
                updatePrefs({ includeFastProtocol: e.target.checked })
              }
              className="h-3.5 w-3.5 cursor-pointer accent-indigo-500"
            />
            <span>附带提速聚焦与回写 linkedFiles 规范</span>
          </label>
        </div>

        {/* Project-level conventions stored in devmap.json */}
        <div className="space-y-2">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            本项目插件化约定（随 devmap.json 保存）
          </div>

          <div>
            <label className="mb-1 block text-[10px] text-slate-400 dark:text-slate-500">
              插件化 / 模块落点约定
            </label>
            <textarea
              rows={2}
              value={host.projectAiConfig?.pluginArchitecture ?? ""}
              onChange={(e) =>
                host.updateProjectAiConfig({
                  pluginArchitecture: e.target.value,
                })
              }
              placeholder="例如：新功能优先放到 src/plugins/<名>/ 下独立封装，并在 registry.ts 注册..."
              className="w-full resize-none rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] leading-relaxed text-slate-800 placeholder-slate-400 outline-none focus:border-indigo-500 dark:border-[#2A3248] dark:bg-[#0B0D12] dark:text-slate-200 dark:placeholder-slate-500"
            />
          </div>

          <div className="grid grid-cols-1 gap-2">
            <div>
              <label className="mb-1 block text-[10px] text-slate-400 dark:text-slate-500">
                快捷验证命令
              </label>
              <input
                value={host.projectAiConfig?.verifyCommand ?? ""}
                onChange={(e) =>
                  host.updateProjectAiConfig({ verifyCommand: e.target.value })
                }
                placeholder="例如：npm run build"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] text-slate-800 placeholder-slate-400 outline-none focus:border-indigo-500 dark:border-[#2A3248] dark:bg-[#0B0D12] dark:text-slate-200 dark:placeholder-slate-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-[10px] text-slate-400 dark:text-slate-500">
                全局补充口令（仅本机生效）
              </label>
              <input
                value={prefs.customSuffix}
                onChange={(e) => updatePrefs({ customSuffix: e.target.value })}
                placeholder="例如：直接动手修改，无需过多寒暄"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-800 placeholder-slate-400 outline-none focus:border-indigo-500 dark:border-[#2A3248] dark:bg-[#0B0D12] dark:text-slate-200 dark:placeholder-slate-500"
              />
            </div>
          </div>
        </div>

        {/* Collapsible preview */}
        <div>
          <button
            type="button"
            onClick={() => setPreviewOpen((v) => !v)}
            className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-600 transition hover:border-indigo-400/50 hover:text-indigo-600 dark:border-[#23293B] dark:bg-[#0D1018] dark:text-slate-300 dark:hover:text-indigo-300"
          >
            <span className="inline-flex items-center gap-1.5">
              <Eye className="h-3.5 w-3.5" />
              预览当前项目提示词
            </span>
            {previewOpen ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )}
          </button>

          {previewOpen && (
            <div className="mt-1.5 rounded-xl border border-slate-200 bg-slate-900/95 p-2.5 dark:border-[#2A3248] dark:bg-[#090B10]">
              <div className="mb-1 flex items-center justify-between text-[10px] text-slate-400">
                <span>实际复制内容</span>
                <span>{previewText.length} 字</span>
              </div>
              <pre className="max-h-44 overflow-y-auto whitespace-pre-wrap break-words font-mono text-[10px] leading-relaxed text-slate-200">
                {previewText}
              </pre>
            </div>
          )}
        </div>
      </div>

      {/* Footer action */}
      <div className="border-t border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-[#23293B] dark:bg-[#0F131D]">
        <button
          type="button"
          onClick={() => {
            onCopyProjectPrompt();
            onClose();
          }}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-500 px-3 py-2 text-xs font-medium text-white transition hover:bg-indigo-400"
        >
          <Copy className="h-3.5 w-3.5" />
          一键复制项目提示词给 AI
        </button>
      </div>
    </div>
  );
}
