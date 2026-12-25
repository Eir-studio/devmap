import { useEffect, useState } from "react";
import { useReactFlow } from "@xyflow/react";
import { HelpCircle, Map as MapIcon, Maximize2, Minus, Plus } from "lucide-react";
import {
  SEMANTIC_ZOOM_META,
  useSemanticZoomTier,
  useZoomPercent,
} from "./semanticZoom";

export type FloatingZoomMinimapIslandProps = {
  minimapOpen: boolean;
  onToggleMinimap: () => void;
};

const SHORTCUT_ITEMS: { key: string; desc: string }[] = [
  { key: "V / H", desc: "切换框选模式 / 抓手平移模式" },
  { key: "左键拖拽", desc: "左→右蓝框全包 · 右→左绿框交叉选" },
  { key: "中键 / 右键 / Space", desc: "任意时刻拖拽平移画布" },
  { key: "拖拽连线端点", desc: "拖到空白处断开 · 拖到其他端口改连" },
  { key: "Ctrl + G", desc: "合并选中节点为子系统模块组" },
  { key: "Ctrl + C / V", desc: "跨项目复制粘贴节点与子系统" },
  { key: "Ctrl + Z / Y", desc: "撤销 / 重做画布操作" },
];

export function FloatingZoomMinimapIsland({
  minimapOpen,
  onToggleMinimap,
}: FloatingZoomMinimapIslandProps) {
  const { zoomIn, zoomOut, zoomTo, fitView } = useReactFlow();
  const zoomPercent = useZoomPercent();
  const zoomTier = useSemanticZoomTier();
  const tierMeta = SEMANTIC_ZOOM_META[zoomTier];
  const [helpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    if (!helpOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setHelpOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [helpOpen]);

  return (
    <div className="pointer-events-auto absolute bottom-4 left-4 z-20 flex items-center gap-0.5 rounded-xl border border-slate-200/80 bg-white/90 px-1.5 py-1 shadow-[0_6px_22px_rgba(15,23,42,0.08)] backdrop-blur-xl dark:border-[#23293B]/90 dark:bg-[#121621]/90 dark:shadow-[0_10px_28px_rgba(0,0,0,0.45)]">
      <button
        type="button"
        title="缩小"
        onClick={() => void zoomOut({ duration: 160 })}
        className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-white"
      >
        <Minus className="h-3.5 w-3.5" />
      </button>

      <button
        type="button"
        onClick={() => void zoomTo(1, { duration: 180 })}
        title={`当前：${tierMeta.label}视图 — ${tierMeta.description}\n点击重置为 100%`}
        className="inline-flex min-w-[46px] items-center justify-center gap-1 rounded-lg px-1.5 py-1 font-mono text-[11px] font-medium text-slate-700 tabular-nums transition hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-white/5"
      >
        <span>{zoomPercent}%</span>
      </button>

      <button
        type="button"
        title="放大"
        onClick={() => void zoomIn({ duration: 160 })}
        className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-white"
      >
        <Plus className="h-3.5 w-3.5" />
      </button>

      {zoomTier !== "detail" && (
        <span
          title={tierMeta.description}
          className={`ml-0.5 rounded-md px-1.5 py-0.5 text-[10px] font-medium ${
            zoomTier === "overview"
              ? "bg-indigo-500/12 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300"
              : "bg-slate-100 text-slate-500 dark:bg-white/[0.06] dark:text-slate-400"
          }`}
        >
          {tierMeta.label}
        </span>
      )}

      <div className="mx-1 h-4 w-px bg-slate-200/90 dark:bg-[#23293B]" />

      <button
        type="button"
        title="适配全局画布"
        onClick={() => void fitView({ padding: 0.25, duration: 280 })}
        className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-white"
      >
        <Maximize2 className="h-3.5 w-3.5" />
      </button>

      <button
        type="button"
        title={minimapOpen ? "隐藏小地图" : "显示小地图"}
        aria-pressed={minimapOpen}
        onClick={onToggleMinimap}
        className={`rounded-lg p-1.5 transition ${
          minimapOpen
            ? "bg-indigo-500/12 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300"
            : "text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-white"
        }`}
      >
        <MapIcon className="h-3.5 w-3.5" />
      </button>

      <div className="relative">
        <button
          type="button"
          title="画布交互与快捷键说明"
          aria-pressed={helpOpen}
          onClick={() => setHelpOpen((v) => !v)}
          className={`rounded-lg p-1.5 transition ${
            helpOpen
              ? "bg-slate-100 text-slate-900 dark:bg-white/10 dark:text-white"
              : "text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-white"
          }`}
        >
          <HelpCircle className="h-3.5 w-3.5" />
        </button>

        {helpOpen && (
          <div className="absolute bottom-full left-0 mb-2.5 w-[280px] rounded-2xl border border-slate-200/90 bg-white/95 p-3 shadow-2xl backdrop-blur-xl dark:border-[#23293B] dark:bg-[#141926]/95">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                画布操作与快捷键
              </span>
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500 dark:bg-white/[0.06] dark:text-slate-400">
                语义缩放已开启
              </span>
            </div>
            <div className="space-y-1.5">
              {SHORTCUT_ITEMS.map((item) => (
                <div
                  key={item.key}
                  className="flex items-start justify-between gap-2 text-[11px]"
                >
                  <kbd className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-700 dark:bg-white/[0.08] dark:text-slate-200">
                    {item.key}
                  </kbd>
                  <span className="text-right text-slate-500 dark:text-slate-400">
                    {item.desc}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
