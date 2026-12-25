import { Palette } from "lucide-react";
import type { DevMapPlugin, DevMapPluginHost } from "../types";
import { openUiMotionDrawer, toggleUiMotionDrawer, useUiMotionDrawerState } from "./store";
import { UiMotionDrawer } from "./UiMotionDrawer";

/**
 * 实验隔离开关：设为 false 即可一键下线本实验插件，不影响主线功能。
 */
export const UI_MOTION_KIT_ENABLED = true;

function UiMotionToolbarButton({ host }: { host: DevMapPluginHost }) {
  const { drawerOpen } = useUiMotionDrawerState();
  const enabled = Boolean(host.projectAiConfig?.uiMotionSpec?.enabled);

  return (
    <button
      type="button"
      title="实验功能：UI 风格与动效模组库（Mochi 模板化选配、AI 自主决策与规范导出）"
      onClick={() => {
        host.onOpenPluginMenu();
        toggleUiMotionDrawer();
      }}
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
        drawerOpen
          ? "border-fuchsia-500 bg-fuchsia-500/20 text-fuchsia-800 dark:border-fuchsia-400 dark:bg-fuchsia-500/25 dark:text-fuchsia-200"
          : enabled
            ? "border-fuchsia-500/40 bg-fuchsia-50 text-fuchsia-700 hover:bg-fuchsia-100 dark:border-fuchsia-400/40 dark:bg-fuchsia-500/15 dark:text-fuchsia-200"
            : "border-fuchsia-500/30 bg-fuchsia-50/70 text-fuchsia-700 hover:bg-fuchsia-100 dark:border-fuchsia-500/30 dark:bg-fuchsia-500/10 dark:text-fuchsia-300 dark:hover:bg-fuchsia-500/20"
      }`}
    >
      <Palette className="h-3.5 w-3.5" />
      <span>UI 动效</span>
      {enabled && <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />}
    </button>
  );
}

function UiMotionMultiSelectButton({ host }: { host: DevMapPluginHost }) {
  const firstNode = host.selectedNodes[0];
  return (
    <button
      type="button"
      title="为所选节点配置局部 UI 动效覆盖"
      onClick={() => openUiMotionDrawer("picker", firstNode?.id ?? null)}
      className="inline-flex items-center gap-1 rounded-lg bg-fuchsia-500/15 px-2.5 py-1 text-[11px] font-semibold text-fuchsia-700 transition hover:bg-fuchsia-500/25 dark:bg-fuchsia-500/20 dark:text-fuchsia-300 dark:hover:bg-fuchsia-500/30"
    >
      <Palette className="h-3 w-3" />
      UI 槽位
    </button>
  );
}

function UiMotionOverlay({ host }: { host: DevMapPluginHost }) {
  const { drawerOpen } = useUiMotionDrawerState();
  if (!drawerOpen) return null;
  return <UiMotionDrawer host={host} />;
}

export const uiMotionKitPlugin: DevMapPlugin = {
  id: "ui-motion-kit-exp",
  name: "UI 风格与动效模组库（实验）",
  description:
    "将 Mochi Compose 设计逻辑模板化为 7 类交互槽位选配台、AI 自主决策协议与多格式规范导出器，并联动 ai-prompt 与 auto-flow。",
  version: "0.1.0-exp",
  renderToolbarSlot: (host) => <UiMotionToolbarButton host={host} />,
  renderMultiSelectSlot: (host) => <UiMotionMultiSelectButton host={host} />,
  renderCanvasOverlaySlot: (host) => <UiMotionOverlay host={host} />,
};
