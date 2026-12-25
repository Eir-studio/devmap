import {
  AI_PROMPT_MODES,
  getAiPromptModeMeta,
  type AiPromptMode,
} from "./store";

type AiModeActiveHintProps = {
  mode: AiPromptMode;
  isPreview?: boolean;
};

export function AiModeActiveHint({
  mode,
  isPreview = false,
}: AiModeActiveHintProps) {
  const meta = getAiPromptModeMeta(mode);

  return (
    <div className="mt-2 rounded-xl border border-indigo-500/25 bg-indigo-50/60 px-2.5 py-2 dark:border-indigo-400/20 dark:bg-[#0D1018]">
      <div className="flex items-center gap-1.5">
        <span className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-200">
          {meta.label}
        </span>
        <span
          className={`rounded-full px-1.5 py-0.5 text-[9px] font-medium ${
            isPreview
              ? "bg-amber-500/15 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300"
              : "bg-indigo-500/15 text-indigo-600 dark:bg-indigo-500/25 dark:text-indigo-300"
          }`}
        >
          {isPreview ? "悬停预览" : "当前模式"}
        </span>
      </div>
      <div className="mt-1 text-[10px] leading-snug text-slate-700 dark:text-slate-200">
        <span className="font-medium text-slate-500 dark:text-slate-400">
          适用：
        </span>
        {meta.suitableFor}
      </div>
      <div className="mt-1 flex flex-wrap gap-1">
        {meta.examples.map((ex) => (
          <span
            key={ex}
            className="rounded-md bg-white/80 px-1.5 py-0.5 text-[9px] text-slate-600 ring-1 ring-slate-200/80 dark:bg-white/5 dark:text-slate-300 dark:ring-white/10"
          >
            {ex}
          </span>
        ))}
      </div>
      <div className="mt-1.5 text-[10px] leading-snug text-slate-600 dark:text-slate-400">
        <span className="font-medium text-slate-500 dark:text-slate-400">
          策略：
        </span>
        {meta.promptBehavior}
      </div>
    </div>
  );
}

type AiModeComparisonListProps = {
  activeMode: AiPromptMode;
  onSelectMode?: (mode: AiPromptMode) => void;
  compact?: boolean;
};

export function AiModeComparisonList({
  activeMode,
  onSelectMode,
  compact = false,
}: AiModeComparisonListProps) {
  return (
    <div className={compact ? "space-y-1" : "mt-2 space-y-1.5"}>
      {AI_PROMPT_MODES.map((m) => {
        const active = activeMode === m.id;
        const className = `w-full rounded-xl border text-left transition ${
          compact ? "px-2 py-1.5" : "px-2.5 py-2"
        } ${
          active
            ? "border-indigo-500/60 bg-indigo-50/80 dark:border-indigo-400/50 dark:bg-indigo-500/15"
            : "border-slate-200 bg-slate-50/80 hover:border-indigo-300/80 dark:border-[#23293B] dark:bg-[#0D1018] dark:hover:border-[#36415E]"
        } ${onSelectMode ? "cursor-pointer" : "cursor-default"}`;

        const content = (
          <>
            <div className="flex items-center justify-between gap-1.5">
              <span
                className={`font-semibold ${
                  compact ? "text-[10px]" : "text-[11px]"
                } ${
                  active
                    ? "text-indigo-700 dark:text-indigo-200"
                    : "text-slate-700 dark:text-slate-200"
                }`}
              >
                {m.label}
              </span>
              {active && (
                <span className="rounded-full bg-indigo-500/15 px-1.5 py-0.5 text-[9px] font-medium text-indigo-600 dark:bg-indigo-500/25 dark:text-indigo-300">
                  已选
                </span>
              )}
            </div>
            <div
              className={`mt-0.5 leading-snug text-slate-600 dark:text-slate-300 ${
                compact ? "text-[9px]" : "text-[10px]"
              }`}
            >
              {m.suitableFor}
            </div>
            <div
              className={`mt-0.5 leading-snug text-slate-500 dark:text-slate-400 ${
                compact ? "text-[9px]" : "text-[9px]"
              }`}
            >
              常见：{m.examples.join(" / ")}
            </div>
            {!compact && (
              <div className="mt-1 text-[9px] leading-snug text-slate-500 dark:text-slate-400">
                策略：{m.promptBehavior}
              </div>
            )}
          </>
        );

        if (onSelectMode) {
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => onSelectMode(m.id)}
              className={className}
            >
              {content}
            </button>
          );
        }

        return (
          <div key={m.id} className={className}>
            {content}
          </div>
        );
      })}
    </div>
  );
}
