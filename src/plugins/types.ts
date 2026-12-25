import type { ReactNode } from "react";
import type { Edge } from "@xyflow/react";
import type {
  ChecklistItem,
  ModuleFlowNode,
  NodeStatus,
  ProjectAiConfig,
} from "../types/devmap";
import type { NodeNoteImage } from "./note-images/types";

/**
 * DevMap 轻量级前端插件扩展契约。
 *
 * 新增独立功能时，只需：
 * 1. 在 `src/plugins/<plugin-name>/` 目录内实现独立模块并导出 `DevMapPlugin`；
 * 2. 在 `src/plugins/registry.ts` 中注册该插件；
 * 无需继续膨胀 `App.tsx` 的核心画布逻辑。
 */
export type DevMapPluginHost = {
  filePath: string | null;
  projectName: string;
  projectSummary: string;
  projectAiConfig?: ProjectAiConfig;
  updateProjectAiConfig: (patch: Partial<ProjectAiConfig>) => void;
  nodes: ModuleFlowNode[];
  edges: Edge[];
  selectedNodes: ModuleFlowNode[];
  nextStepIds: Set<string>;
  scopeLabels: string[];
  scopePathIds?: string[];
  selectNodeById?: (nodeId: string) => void;
  updateNode?: (
    id: string,
    patch: Partial<{
      label: string;
      description: string;
      status: NodeStatus;
      checklist: ChecklistItem[];
      linkedFiles: string[];
      noteImages: NodeNoteImage[];
      isExperiment: boolean;
      archived: boolean;
    }>
  ) => void;
  flushSaveForAi?: () => Promise<string | null>;
  showToast: (message: string) => void;
  ensureSavedForAi: () => Promise<boolean>;
  menuCloseTick: number;
  onOpenPluginMenu: () => void;
};

export type InspectorNodePatch = Partial<{
  label: string;
  description: string;
  status: NodeStatus;
  checklist: ChecklistItem[];
  linkedFiles: string[];
  noteImages: NodeNoteImage[];
  isExperiment: boolean;
  archived: boolean;
}>;

export type InspectorPluginActions = {
  onClose: () => void;
  onUpdateNode: (id: string, patch: InspectorNodePatch) => void;
  onBranchExperiment: (sourceId: string) => void;
  onPromoteExperiment: (id: string) => void;
  onEnterSubsystem?: (id: string) => void;
  onUngroupSubsystem?: (id: string) => void;
  onCopyNodeToClipboard?: (node: ModuleFlowNode) => void;
  onSaveNodeAsTemplate?: (node: ModuleFlowNode) => void;
  onCopyNodeForAi?: (node: ModuleFlowNode) => void;
  renderNotesSlot?: () => ReactNode;
  renderFooterSlot?: (trailingAction?: ReactNode) => ReactNode;
  onDeleteNode: (id: string) => void;
};

export type DevMapPlugin = {
  id: string;
  name: string;
  description: string;
  version: string;
  renderToolbarSlot?: (host: DevMapPluginHost) => ReactNode;
  renderInspectorSlot?: (
    host: DevMapPluginHost,
    node: ModuleFlowNode,
    actions: InspectorPluginActions
  ) => ReactNode;
  renderInspectorNotesSlot?: (
    host: DevMapPluginHost,
    node: ModuleFlowNode
  ) => ReactNode;
  renderInspectorFooterSlot?: (
    host: DevMapPluginHost,
    node: ModuleFlowNode,
    trailingAction?: ReactNode
  ) => ReactNode;
  renderMultiSelectSlot?: (host: DevMapPluginHost) => ReactNode;
  renderCanvasOverlaySlot?: (host: DevMapPluginHost) => ReactNode;
};
