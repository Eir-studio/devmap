import type { DevMapPlugin } from "../types";

export const SPATIAL_UI_ENABLED = true;

export const spatialUiPlugin: DevMapPlugin = {
  id: "spatial-ui",
  name: "空间画布悬浮岛与语义缩放 UI",
  description:
    "提供 Modern DevTools 风格的悬浮岛外壳、三档语义缩放（鸟瞰/标准/细节）、上下游依赖路径点亮与低干扰克制卡片规范。",
  version: "1.0.0",
};

export * from "./types";
export * from "./semanticZoom";
export * from "./pathHighlight";
export * from "./SpatialContext";
export * from "./FloatingTopIslands";
export * from "./FloatingBottomDock";
export * from "./FloatingZoomMinimapIsland";
