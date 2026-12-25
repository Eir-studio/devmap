import { useRef, useState } from "react";
import type { UiGlassTier, UiSlotId } from "./types";

type Props = {
  slotId: UiSlotId;
  optionId: string;
  glassTier: UiGlassTier;
  seedHex: string;
  reduceMotion: boolean;
};

function getGlassStyle(tier: UiGlassTier): React.CSSProperties {
  if (tier === "none") {
    return { backdropFilter: "none" };
  }
  if (tier === "clear") {
    return {
      backdropFilter: "blur(8px) saturate(1.8)",
      backgroundColor: "rgba(255,255,255,0.22)",
    };
  }
  if (tier === "frosted") {
    return {
      backdropFilter: "blur(14px) saturate(1.25)",
      backgroundColor: "rgba(255,255,255,0.16)",
    };
  }
  return {
    backdropFilter: "blur(18px) saturate(1.6)",
    backgroundColor: "rgba(255,255,255,0.20)",
  };
}

export function MiniSlotPreview({
  slotId,
  optionId,
  glassTier,
  seedHex,
  reduceMotion,
}: Props) {
  const [active, setActive] = useState(false);
  const [pressing, setPressing] = useState(false);
  const [count, setCount] = useState(12);
  const [dragY, setDragY] = useState(0);
  const dragStartRef = useRef<number | null>(null);

  const springBezier = reduceMotion
    ? "linear"
    : optionId.includes("bounce") || optionId.includes("radial") || optionId === "cresto_rubber"
      ? "cubic-bezier(0.34, 1.56, 0.64, 1)"
      : optionId.includes("instant")
        ? "linear"
        : "cubic-bezier(0.22, 1, 0.36, 1)";

  const dur = reduceMotion || optionId.includes("instant") ? "0ms" : "340ms";

  if (slotId === "pageTransition") {
    return (
      <button
        type="button"
        onClick={() => setActive((v) => !v)}
        className="relative h-14 w-full overflow-hidden rounded-xl border border-slate-200/80 bg-slate-100/80 text-left dark:border-slate-700/70 dark:bg-slate-900/70"
        title="点击预览转场"
      >
        <span className="absolute left-2.5 top-2 text-[10px] font-medium text-slate-500 dark:text-slate-400">
          点我预览
        </span>
        <div
          className="absolute flex items-center justify-center rounded-lg text-[11px] font-semibold text-white shadow-sm"
          style={{
            backgroundColor: seedHex,
            transition: `all ${dur} ${springBezier}`,
            ...(optionId === "source_morph"
              ? active
                ? { inset: "0px", borderRadius: "10px" }
                : { left: "58%", top: "14px", width: "36%", height: "28px" }
              : optionId === "slide_spring"
                ? {
                    inset: "0px",
                    transform: active ? "translateX(0%)" : "translateX(62%)",
                  }
                : optionId === "fade_fast"
                  ? {
                      inset: "0px",
                      opacity: active ? 1 : 0.25,
                      transform: active ? "translateY(0)" : "translateY(6px)",
                    }
                  : {
                      inset: "0px",
                      opacity: active ? 1 : 0.2,
                    }),
          }}
        >
          {active ? "详情页" : "卡片"}
        </div>
      </button>
    );
  }

  if (slotId === "sheetDialog") {
    return (
      <button
        type="button"
        onClick={() => setActive((v) => !v)}
        className="relative h-14 w-full overflow-hidden rounded-xl border border-slate-200/80 bg-slate-200/70 dark:border-slate-700/70 dark:bg-slate-950"
        title="点击预览面板"
      >
        <div
          className="absolute inset-1.5 flex items-center justify-center rounded-lg bg-white text-[10px] font-medium text-slate-600 shadow-sm dark:bg-slate-800 dark:text-slate-300"
          style={{
            transition: `transform ${dur} ${springBezier}, border-radius ${dur} ${springBezier}`,
            transform:
              active && optionId === "sheet_shrink" ? "scale(0.88) translateY(-2px)" : "scale(1)",
            borderRadius: active && optionId === "sheet_shrink" ? "10px" : "6px",
          }}
        >
          {active ? "背景已压暗" : "点我弹出"}
        </div>
        <div
          className="absolute flex items-center justify-center text-[10px] font-semibold text-white shadow-lg"
          style={{
            backgroundColor: seedHex,
            ...getGlassStyle(glassTier),
            transition: `all ${dur} ${springBezier}`,
            ...(optionId === "sheet_shrink"
              ? {
                  left: "6px",
                  right: "6px",
                  bottom: "0px",
                  height: "32px",
                  borderRadius: "10px 10px 0 0",
                  transform: active ? "translateY(0)" : "translateY(105%)",
                }
              : {
                  left: "22%",
                  right: "22%",
                  top: "12px",
                  bottom: "12px",
                  borderRadius: "10px",
                  opacity: active ? 1 : 0,
                  transform: active
                    ? "scale(1)"
                    : optionId === "modal_spring"
                      ? "scale(0.75)"
                      : "scale(1)",
                }),
          }}
        >
          {optionId === "sheet_shrink" ? "底部面板" : "弹窗"}
        </div>
      </button>
    );
  }

  if (slotId === "menuPopover") {
    return (
      <div className="relative flex h-14 w-full items-center justify-between overflow-hidden rounded-xl border border-slate-200/80 bg-slate-100/80 px-3 dark:border-slate-700/70 dark:bg-slate-900/70">
        <button
          type="button"
          onClick={() => setActive((v) => !v)}
          className="rounded-full px-2.5 py-1 text-[11px] font-semibold text-white shadow-sm"
          style={{ backgroundColor: seedHex }}
        >
          {active ? "收起 ▴" : "菜单 ▾"}
        </button>

        {optionId === "radial_fan" ? (
          <div className="relative h-10 w-24">
            {["✎", "★", "↗"].map((ic, idx) => (
              <span
                key={ic}
                className="absolute right-1 top-2 flex h-6 w-6 items-center justify-center rounded-full border border-slate-300 bg-white text-[11px] shadow-sm dark:border-slate-600 dark:bg-slate-800"
                style={{
                  transition: `all ${dur} ${springBezier}`,
                  transitionDelay: active ? `${idx * 25}ms` : "0ms",
                  opacity: active ? 1 : 0,
                  transform: active
                    ? `translate(${-idx * 26}px, ${idx === 1 ? -6 : 2}px) scale(1)`
                    : "translate(0, 0) scale(0.35)",
                }}
              >
                {ic}
              </span>
            ))}
          </div>
        ) : (
          <div
            className="flex origin-top-left items-center gap-1.5 rounded-lg border border-slate-300/80 bg-white/90 px-2.5 py-1 text-[10px] font-medium text-slate-700 shadow-sm dark:border-slate-600 dark:bg-slate-800/90 dark:text-slate-200"
            style={{
              transition: `all ${dur} ${springBezier}`,
              opacity: active ? 1 : 0,
              transform: active
                ? "scale(1) translateY(0)"
                : optionId === "pop_from_trigger"
                  ? "scale(0.45) translateX(-16px)"
                  : "scale(1) translateY(-4px)",
            }}
          >
            <span>重命名</span>
            <span className="opacity-35">|</span>
            <span>分享</span>
          </div>
        )}
      </div>
    );
  }

  if (slotId === "controls") {
    return (
      <div className="flex h-14 w-full items-center justify-between rounded-xl border border-slate-200/80 bg-slate-100/80 px-3 dark:border-slate-700/70 dark:bg-slate-900/70">
        <button
          type="button"
          onClick={() => setActive((v) => !v)}
          className="relative h-7 w-12 rounded-full p-0.5 transition-colors"
          style={{
            backgroundColor: active ? seedHex : "rgba(148,163,184,0.45)",
          }}
          title="点击切换开关"
        >
          <span
            className="block h-6 w-6 rounded-full bg-white shadow"
            style={{
              transition: `transform ${dur} ${springBezier}`,
              transform: active ? "translateX(20px)" : "translateX(0px)",
            }}
          />
        </button>
        <button
          type="button"
          onClick={() => setActive((v) => !v)}
          className="relative flex h-7 w-28 items-center rounded-full bg-slate-200/90 p-0.5 text-[10px] font-semibold dark:bg-slate-800"
        >
          <span
            className="absolute top-0.5 bottom-0.5 w-[52px] rounded-full bg-white shadow-sm dark:bg-slate-700"
            style={{
              transition: `transform ${dur} ${springBezier}`,
              transform: active ? "translateX(54px)" : "translateX(0px)",
            }}
          />
          <span className="relative z-10 flex-1 text-center text-slate-700 dark:text-slate-200">
            左
          </span>
          <span className="relative z-10 flex-1 text-center text-slate-700 dark:text-slate-200">
            右
          </span>
        </button>
      </div>
    );
  }

  if (slotId === "buttonPress") {
    const scaleVal =
      !pressing || optionId === "press_color_only"
        ? 1
        : optionId === "press_scale_glow"
          ? 0.91
          : 0.97;
    return (
      <div className="flex h-14 w-full items-center justify-center rounded-xl border border-slate-200/80 bg-slate-100/80 dark:border-slate-700/70 dark:bg-slate-900/70">
        <button
          type="button"
          onPointerDown={() => setPressing(true)}
          onPointerUp={() => setPressing(false)}
          onPointerLeave={() => setPressing(false)}
          className="rounded-full px-4 py-1.5 text-xs font-semibold text-white"
          style={{
            backgroundColor: seedHex,
            transition: `transform ${reduceMotion ? "0ms" : "220ms"} ${springBezier}, box-shadow 200ms ease, filter 160ms ease`,
            transform: `scale(${scaleVal})`,
            filter: pressing && optionId === "press_color_only" ? "brightness(0.88)" : "none",
            boxShadow:
              pressing && optionId === "press_scale_glow"
                ? `0 0 0 5px ${seedHex}33`
                : "0 2px 6px rgba(0,0,0,0.12)",
          }}
        >
          按住体验反馈
        </button>
      </div>
    );
  }

  if (slotId === "scrollOverscroll") {
    return (
      <div
        onPointerDown={(e) => {
          dragStartRef.current = e.clientY;
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (dragStartRef.current === null) return;
          const raw = e.clientY - dragStartRef.current;
          if (optionId === "hard_clamp") {
            setDragY(0);
            return;
          }
          const max = optionId === "cresto_rubber" ? 22 : 11;
          const sign = raw < 0 ? -1 : 1;
          setDragY(sign * max * (1 - Math.exp((-Math.abs(raw) * 0.55) / max)));
        }}
        onPointerUp={() => {
          dragStartRef.current = null;
          setDragY(0);
        }}
        onPointerCancel={() => {
          dragStartRef.current = null;
          setDragY(0);
        }}
        className="flex h-14 w-full cursor-ns-resize select-none items-center justify-center overflow-hidden rounded-xl border border-slate-200/80 bg-slate-100/80 dark:border-slate-700/70 dark:bg-slate-900/70"
        style={{ touchAction: "none" }}
      >
        <div
          className="rounded-lg border border-slate-300/80 bg-white px-3 py-1.5 text-[11px] font-medium text-slate-700 shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
          style={{
            transform: `translateY(${dragY.toFixed(1)}px)`,
            transition: dragStartRef.current === null ? `transform ${dur} ${springBezier}` : "none",
          }}
        >
          {optionId === "hard_clamp" ? "边界截停（无弹性）" : "上下拖动试试回弹"}
        </div>
      </div>
    );
  }

  // contentTransition
  return (
    <button
      type="button"
      onClick={() => setCount((c) => c + 1)}
      className="flex h-14 w-full items-center justify-between rounded-xl border border-slate-200/80 bg-slate-100/80 px-3.5 dark:border-slate-700/70 dark:bg-slate-900/70"
      title="点击递增数字"
    >
      <span
        key={count}
        className="text-base font-bold tabular-nums text-slate-800 dark:text-slate-100"
        style={{
          animation:
            reduceMotion || optionId === "instant_text"
              ? "none"
              : `mochiMiniPop ${dur} ${springBezier}`,
        }}
      >
        {count}
      </span>
      <span className="rounded-full bg-white px-2.5 py-1 text-[10px] font-medium text-slate-600 shadow-sm dark:bg-slate-800 dark:text-slate-300">
        点我 +1 切换
      </span>
    </button>
  );
}
