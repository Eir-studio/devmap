import { useSyncExternalStore } from "react";
import { normalizeUiMotionSpec } from "./kits";
import type { ProjectUiMotionSpec, UiMotionTemplateRecord } from "./types";

export type UiMotionDrawerTab = "picker" | "ai" | "export";

type UiMotionDrawerState = {
  drawerOpen: boolean;
  activeTab: UiMotionDrawerTab;
  focusNodeId: string | null;
  reduceMotionPreview: boolean;
};

let uiState: UiMotionDrawerState = {
  drawerOpen: false,
  activeTab: "picker",
  focusNodeId: null,
  reduceMotionPreview: false,
};

const uiListeners = new Set<() => void>();
function emitUi() {
  for (const l of uiListeners) l();
}

export function useUiMotionDrawerState(): UiMotionDrawerState {
  return useSyncExternalStore(
    (cb) => {
      uiListeners.add(cb);
      return () => uiListeners.delete(cb);
    },
    () => uiState,
    () => uiState
  );
}

export function toggleUiMotionDrawer() {
  uiState = { ...uiState, drawerOpen: !uiState.drawerOpen };
  emitUi();
}

export function openUiMotionDrawer(
  tab: UiMotionDrawerTab = "picker",
  focusNodeId: string | null = null
) {
  uiState = {
    ...uiState,
    drawerOpen: true,
    activeTab: tab,
    focusNodeId,
  };
  emitUi();
}

export function closeUiMotionDrawer() {
  if (!uiState.drawerOpen) return;
  uiState = { ...uiState, drawerOpen: false };
  emitUi();
}

export function setUiMotionTab(activeTab: UiMotionDrawerTab) {
  uiState = { ...uiState, activeTab };
  emitUi();
}

export function setUiFocusNodeId(focusNodeId: string | null) {
  uiState = { ...uiState, focusNodeId };
  emitUi();
}

export function setReduceMotionPreview(reduceMotionPreview: boolean) {
  uiState = { ...uiState, reduceMotionPreview };
  emitUi();
}

// Cross-project reusable UI Motion templates persisted in localStorage
const TEMPLATES_KEY = "devmap_ui_motion_templates_v1";

function loadTemplates(): UiMotionTemplateRecord[] {
  try {
    const raw = localStorage.getItem(TEMPLATES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: UiMotionTemplateRecord[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const rec = item as Record<string, unknown>;
      const spec = normalizeUiMotionSpec(rec.spec);
      if (!spec || typeof rec.name !== "string" || !rec.name.trim()) continue;
      out.push({
        id:
          typeof rec.id === "string" && rec.id.trim()
            ? rec.id
            : `tpl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: rec.name.trim(),
        createdAt:
          typeof rec.createdAt === "string"
            ? rec.createdAt
            : new Date().toISOString(),
        spec,
      });
    }
    return out;
  } catch {
    return [];
  }
}

let templatesSnapshot: UiMotionTemplateRecord[] = loadTemplates();
const tplListeners = new Set<() => void>();

function emitTemplates() {
  try {
    localStorage.setItem(TEMPLATES_KEY, JSON.stringify(templatesSnapshot));
  } catch {
    // Ignore storage quota issues
  }
  for (const l of tplListeners) l();
}

export function useUiMotionTemplates(): UiMotionTemplateRecord[] {
  return useSyncExternalStore(
    (cb) => {
      tplListeners.add(cb);
      return () => tplListeners.delete(cb);
    },
    () => templatesSnapshot,
    () => templatesSnapshot
  );
}

export function saveUiMotionTemplate(name: string, spec: ProjectUiMotionSpec): UiMotionTemplateRecord {
  const cleanName = name.trim() || "未命名 UI 模板";
  const record: UiMotionTemplateRecord = {
    id: `uitpl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    createdAt: new Date().toISOString(),
    spec: { ...spec, updatedAt: new Date().toISOString() },
  };
  templatesSnapshot = [record, ...templatesSnapshot].slice(0, 30);
  emitTemplates();
  return record;
}

export function deleteUiMotionTemplate(id: string) {
  templatesSnapshot = templatesSnapshot.filter((t) => t.id !== id);
  emitTemplates();
}
