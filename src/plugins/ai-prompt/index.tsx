import { useCallback, useEffect, useState } from "react";
import { Check, ChevronDown, Copy, Sparkles } from "lucide-react";
import type { DevMapPlugin, DevMapPluginHost } from "../types";
import { AiNodeCopyFooter } from "./AiNodeCopyFooter";
import { AiPromptConfigPopover } from "./AiPromptConfigPopover";
import { buildMultiNodesPrompt, buildProjectPrompt } from "./promptBuilder";
import { getAiPromptModeMeta, useAiPromptPrefs } from "./store";

function AiPromptToolbarWidget({ host }: { host: DevMapPluginHost }) {
  const [prefs] = useAiPromptPrefs();
  const [copied, setCopied] = useState(false);
  const [configOpen, setConfigOpen] = useState(false);

  useEffect(() => {
    setConfigOpen(false);
  }, [host.menuCloseTick]);

  useEffect(() => {
    if (!configOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setConfigOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [configOpen]);

  const handleCopyProject = useCallback(async () => {
    if (!host.filePath) {
      await host.ensureSavedForAi();
      return;
    }
    const prompt = buildProjectPrompt({
      filePath: host.filePath,
      projectName: host.projectName,
      projectSummary: host.projectSummary,
      projectAiConfig: host.projectAiConfig,
      nodes: host.nodes,
      nextStepIds: host.nextStepIds,
      scopeLabels: host.scopeLabels,
      prefs,
    });
    await navigator.clipboard.writeText(prompt);
    setCopied(true);
    const meta = getAiPromptModeMeta(prefs.mode);
    host.showToast(`已按「${meta.label}」模式复制 AI 提速指令！`);
    setTimeout(() => setCopied(false), 2000);
  }, [host, prefs]);

  return (
    <div className="relative flex items-center">
      <div className="inline-flex items-stretch overflow-hidden rounded-lg border border-indigo-500/35 bg-indigo-50 dark:border-indigo-500/40 dark:bg-indigo-500/15">
        <button
          type="button"
          onClick={() => void handleCopyProject()}
          title={`当前模式：${getAiPromptModeMeta(prefs.mode).label} — 点击复制项目提速指令给 AI`}
          className="inline-flex min-w-[104px] items-center justify-center gap-1.5 whitespace-nowrap px-2.5 py-1.5 text-xs font-medium text-indigo-700 transition hover:bg-indigo-100 dark:text-indigo-200 dark:hover:bg-indigo-500/25"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-500 dark:text-emerald-400" />
              已复制给 AI
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              发给 AI 开发
            </>
          )}
        </button>

        <button
          type="button"
          title="切换 AI 提速模式、配置项目插件约定与预览提示词"
          onClick={() => {
            host.onOpenPluginMenu();
            setConfigOpen((v) => !v);
          }}
          className={`inline-flex items-center justify-center border-l border-indigo-500/25 px-1.5 text-indigo-600 transition hover:bg-indigo-100 dark:border-indigo-400/25 dark:text-indigo-300 dark:hover:bg-indigo-500/25 ${
            configOpen ? "bg-indigo-100 dark:bg-indigo-500/30" : ""
          }`}
        >
          <ChevronDown className="h-3.5 w-3.5" />
        </button>
      </div>

      {configOpen && (
        <AiPromptConfigPopover
          host={host}
          onCopyProjectPrompt={() => void handleCopyProject()}
          onClose={() => setConfigOpen(false)}
        />
      )}
    </div>
  );
}

function AiMultiSelectCopyButton({ host }: { host: DevMapPluginHost }) {
  const [prefs] = useAiPromptPrefs();
  const count = host.selectedNodes.length;

  const handleCopyMulti = useCallback(async () => {
    if (count === 0) return;
    const prompt = buildMultiNodesPrompt({
      filePath: host.filePath,
      projectName: host.projectName,
      projectAiConfig: host.projectAiConfig,
      selectedNodes: host.selectedNodes,
      nodes: host.nodes,
      edges: host.edges,
      scopeLabels: host.scopeLabels,
      prefs,
    });
    await navigator.clipboard.writeText(prompt);
    const meta = getAiPromptModeMeta(prefs.mode);
    host.showToast(
      `已按「${meta.label}」模式复制 ${count} 个模块给 AI`
    );
  }, [host, prefs, count]);

  return (
    <button
      type="button"
      title={`按「${getAiPromptModeMeta(prefs.mode).label}」模式将所选模块批量发给 AI`}
      onClick={() => void handleCopyMulti()}
      className="inline-flex items-center gap-1 rounded-lg bg-indigo-500/15 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 transition hover:bg-indigo-500/25 dark:bg-indigo-500/25 dark:text-indigo-200 dark:hover:bg-indigo-500/35"
    >
      <Sparkles className="h-3 w-3" />
      发给 AI ({count})
    </button>
  );
}

export const aiPromptPlugin: DevMapPlugin = {
  id: "ai-prompt",
  name: "AI 提速协作提示词引擎",
  description:
    "以插件化专注/极速/实验沙盘/拆解规划 4 种模式生成高信号开发提示词，自动注入前置依赖关联文件与项目插件约定。",
  version: "1.0.0",
  renderToolbarSlot: (host) => <AiPromptToolbarWidget host={host} />,
  renderInspectorFooterSlot: (host, node, trailingAction) => (
    <AiNodeCopyFooter host={host} node={node} trailingAction={trailingAction} />
  ),
  renderMultiSelectSlot: (host) => <AiMultiSelectCopyButton host={host} />,
};
