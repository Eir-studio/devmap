import type { DevMapPlugin } from "../types";
import { InspectorLite } from "./InspectorLite";

/**
 * 隔离开关：设为 false 即可一键回退至旧版 NodeInspector。
 */
export const INSPECTOR_LITE_ENABLED = true;

export const inspectorLitePlugin: DevMapPlugin = {
  id: "inspector-lite",
  name: "精简直观模块详情面板",
  description:
    "将右侧模块详情重构为低认知负担的渐进披露面板：首屏聚焦标题/状态/说明/待办/一键发 AI，低频与删除操作收敛至顶部菜单。",
  version: "1.0.0",
  renderInspectorSlot: (host, node, actions) => (
    <InspectorLite host={host} node={node} actions={actions} />
  ),
};
