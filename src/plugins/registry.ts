import { aiPromptPlugin } from "./ai-prompt";
import { AUTO_FLOW_EXPERIMENT_ENABLED, autoFlowPlugin } from "./auto-flow";
import { INSPECTOR_LITE_ENABLED, inspectorLitePlugin } from "./inspector-lite";
import { NOTE_IMAGES_ENABLED, noteImagesPlugin } from "./note-images";
import { SPATIAL_UI_ENABLED, spatialUiPlugin } from "./spatial-ui";
import { UI_MOTION_KIT_ENABLED, uiMotionKitPlugin } from "./ui-motion-kit";
import type { DevMapPlugin } from "./types";

/**
 * DevMap 插件集中注册表。
 * 后续新增独立功能模块时，只需在此追加一行注册即可挂载到宿主插槽。
 */
export const DEV_MAP_PLUGINS: DevMapPlugin[] = [
  ...(SPATIAL_UI_ENABLED ? [spatialUiPlugin] : []),
  ...(INSPECTOR_LITE_ENABLED ? [inspectorLitePlugin] : []),
  aiPromptPlugin,
  ...(NOTE_IMAGES_ENABLED ? [noteImagesPlugin] : []),
  ...(UI_MOTION_KIT_ENABLED ? [uiMotionKitPlugin] : []),
  ...(AUTO_FLOW_EXPERIMENT_ENABLED ? [autoFlowPlugin] : []),
];
