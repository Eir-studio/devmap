import { useStore } from "@xyflow/react";
import type { SemanticZoomTier } from "./types";

export const SEMANTIC_ZOOM_OVERVIEW_MAX = 0.58;
export const SEMANTIC_ZOOM_STANDARD_MAX = 0.85;

export function getSemanticZoomTier(zoom: number): SemanticZoomTier {
  if (zoom < SEMANTIC_ZOOM_OVERVIEW_MAX) return "overview";
  if (zoom < SEMANTIC_ZOOM_STANDARD_MAX) return "standard";
  return "detail";
}

export const SEMANTIC_ZOOM_META: Record<
  SemanticZoomTier,
  { label: string; description: string }
> = {
  overview: {
    label: "鸟瞰",
    description: "仅展示大标题与状态色点，便于俯瞰全局架构",
  },
  standard: {
    label: "标准",
    description: "展示标题、状态与关键统计数字",
  },
  detail: {
    label: "细节",
    description: "展示完整描述、进度条与关联文件数",
  },
};

/**
 * Returns a discrete zoom tier string so React Flow only re-renders nodes
 * when crossing a semantic zoom threshold, keeping pan/zoom buttery smooth.
 */
export function useSemanticZoomTier(): SemanticZoomTier {
  return useStore((s) => getSemanticZoomTier(s.transform[2]));
}

export function useZoomPercent(): number {
  return useStore((s) => Math.round(s.transform[2] * 100));
}
