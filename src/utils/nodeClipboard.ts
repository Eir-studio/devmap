import { type Edge } from "@xyflow/react";
import {
  deserializeEdges,
  deserializeNodes,
  serializeEdges,
  serializeNodes,
  type ModuleFlowNode,
  type PersistedEdge,
  type PersistedNode,
} from "../types/devmap";

export const DEVMAP_CLIPBOARD_MAGIC = "devmap-nodes-v1" as const;
export const NODE_CLIPBOARD_STORAGE_KEY = "devmap_node_clipboard_v1";
export const NODE_TEMPLATES_STORAGE_KEY = "devmap_node_templates_v1";
export const TEMPLATE_RESET_STATUS_KEY = "devmap_template_reset_status_v1";

export type DevMapClipboardPayload = {
  type: typeof DEVMAP_CLIPBOARD_MAGIC;
  sourceProjectName?: string;
  copiedAt: string;
  nodes: PersistedNode[];
  edges: PersistedEdge[];
};

export type NodeTemplateItem = {
  id: string;
  name: string;
  sourceProjectName?: string;
  createdAt: string;
  nodeCount: number;
  isGroup: boolean;
  isExperiment: boolean;
  nodes: PersistedNode[];
  edges: PersistedEdge[];
};

function sanitizeTemplateNodes(nodes: PersistedNode[]): PersistedNode[] {
  return nodes.map((n) => {
    const embeddedImages = (n.noteImages ?? []).filter((img) =>
      Boolean(img.dataUrl)
    );
    const { noteImages: _ignored, ...rest } = n;
    return {
      ...rest,
      linkedFiles: [],
      ...(embeddedImages.length > 0 ? { noteImages: embeddedImages } : {}),
      ...(n.subGraph
        ? {
            subGraph: {
              nodes: sanitizeTemplateNodes(n.subGraph.nodes),
              edges: n.subGraph.edges,
              boundaryLinks: [],
            },
          }
        : {}),
    };
  });
}

export function buildClipboardPayload(
  selectedNodes: ModuleFlowNode[],
  allEdges: Edge[],
  sourceProjectName: string
): DevMapClipboardPayload {
  const selectedIds = new Set(selectedNodes.map((n) => n.id));
  const internalEdges = allEdges.filter(
    (e) => selectedIds.has(e.source) && selectedIds.has(e.target)
  );
  return {
    type: DEVMAP_CLIPBOARD_MAGIC,
    sourceProjectName: sourceProjectName || undefined,
    copiedAt: new Date().toISOString(),
    nodes: serializeNodes(selectedNodes),
    edges: serializeEdges(internalEdges),
  };
}

export function parseClipboardPayload(
  raw: string | null | undefined
): DevMapClipboardPayload | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("{")) return null;
  try {
    const parsed = JSON.parse(trimmed) as Partial<DevMapClipboardPayload>;
    if (
      parsed &&
      parsed.type === DEVMAP_CLIPBOARD_MAGIC &&
      Array.isArray(parsed.nodes) &&
      parsed.nodes.length > 0
    ) {
      return {
        type: DEVMAP_CLIPBOARD_MAGIC,
        sourceProjectName:
          typeof parsed.sourceProjectName === "string"
            ? parsed.sourceProjectName
            : undefined,
        copiedAt:
          typeof parsed.copiedAt === "string"
            ? parsed.copiedAt
            : new Date().toISOString(),
        nodes: parsed.nodes,
        edges: Array.isArray(parsed.edges) ? parsed.edges : [],
      };
    }
  } catch {
    return null;
  }
  return null;
}

export function loadStoredClipboard(): DevMapClipboardPayload | null {
  try {
    return parseClipboardPayload(localStorage.getItem(NODE_CLIPBOARD_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function saveStoredClipboard(payload: DevMapClipboardPayload): void {
  try {
    localStorage.setItem(NODE_CLIPBOARD_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

export function createTemplateFromSelection(
  selectedNodes: ModuleFlowNode[],
  allEdges: Edge[],
  sourceProjectName: string
): NodeTemplateItem {
  const payload = buildClipboardPayload(
    selectedNodes,
    allEdges,
    sourceProjectName
  );
  const firstNode = selectedNodes[0];
  const firstLabel = firstNode?.data.label?.trim() || "常用节点";
  const name =
    selectedNodes.length === 1
      ? firstLabel
      : `${firstLabel} 等 ${selectedNodes.length} 个节点`;

  const tplId = `tpl-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 6)}`;

  return {
    id: tplId,
    name,
    sourceProjectName: sourceProjectName || undefined,
    createdAt: new Date().toISOString(),
    nodeCount: selectedNodes.length,
    isGroup: selectedNodes.length === 1 && Boolean(firstNode?.data.subGraph),
    isExperiment: selectedNodes.every((n) => Boolean(n.data.isExperiment)),
    nodes: sanitizeTemplateNodes(payload.nodes),
    edges: payload.edges,
  };
}

function collectNodeIds(nodes: ModuleFlowNode[], into: Set<string>): void {
  for (const n of nodes) {
    into.add(n.id);
    if (n.data.subGraph) {
      collectNodeIds(n.data.subGraph.nodes, into);
    }
  }
}

function makeUniqueId(
  prefix: "node" | "exp" | "group" | "chk",
  usedIds: Set<string>
): string {
  let candidate = "";
  do {
    candidate = `${prefix}-${Date.now().toString(36).slice(-4)}${Math.random()
      .toString(36)
      .slice(2, 6)}`;
  } while (usedIds.has(candidate));
  usedIds.add(candidate);
  return candidate;
}

function cloneNodesRecursively(
  nodes: ModuleFlowNode[],
  usedIds: Set<string>,
  options: { resetStatus: boolean; clearLinkedFiles: boolean },
  idMap?: Map<string, string>
): ModuleFlowNode[] {
  return nodes.map((n) => {
    const prefix: "group" | "exp" | "node" = n.data.subGraph
      ? "group"
      : n.data.isExperiment
        ? "exp"
        : "node";
    const nextId = makeUniqueId(prefix, usedIds);
    idMap?.set(n.id, nextId);

    const nextChecklist = (n.data.checklist ?? []).map((item) => ({
      ...item,
      id: makeUniqueId("chk", usedIds),
      done: options.resetStatus ? false : Boolean(item.done),
    }));

    let nextSubGraph = n.data.subGraph;
    if (n.data.subGraph) {
      const subIdMap = new Map<string, string>();
      const clonedSubNodes = cloneNodesRecursively(
        n.data.subGraph.nodes,
        usedIds,
        options,
        subIdMap
      );
      const clonedSubEdges = remapEdges(n.data.subGraph.edges, subIdMap);
      nextSubGraph = {
        nodes: clonedSubNodes,
        edges: clonedSubEdges,
        boundaryLinks: [],
      };
    }

    return {
      ...n,
      id: nextId,
      position: { ...n.position },
      selected: false,
      data: {
        ...n.data,
        status: options.resetStatus ? "todo" : n.data.status,
        archived: options.resetStatus ? false : Boolean(n.data.archived),
        checklist: nextChecklist,
        linkedFiles: options.clearLinkedFiles
          ? []
          : [...(n.data.linkedFiles ?? [])],
        ...(n.data.noteImages && n.data.noteImages.length > 0
          ? { noteImages: n.data.noteImages.map((img) => ({ ...img })) }
          : {}),
        ...(nextSubGraph ? { subGraph: nextSubGraph } : {}),
      },
    };
  });
}

function remapEdges(edges: Edge[], idMap: Map<string, string>): Edge[] {
  const result: Edge[] = [];
  for (const e of edges) {
    const newSource = idMap.get(e.source);
    const newTarget = idMap.get(e.target);
    if (!newSource || !newTarget) continue;
    const suffix = Math.random().toString(36).slice(2, 6);
    result.push({
      ...e,
      id: `e-${newSource}-${newTarget}-${suffix}`,
      source: newSource,
      target: newTarget,
      data: e.data ? { ...e.data } : undefined,
    });
  }
  return result;
}

export function instantiateCopiedNodes(
  payload: { nodes: PersistedNode[]; edges: PersistedEdge[] },
  existingNodes: ModuleFlowNode[],
  anchorCenter: { x: number; y: number },
  options?: { resetStatus?: boolean; clearLinkedFiles?: boolean }
): { nodes: ModuleFlowNode[]; edges: Edge[] } {
  const opts = {
    resetStatus: Boolean(options?.resetStatus),
    clearLinkedFiles: Boolean(options?.clearLinkedFiles),
  };

  const usedIds = new Set<string>();
  collectNodeIds(existingNodes, usedIds);

  const rawNodes = deserializeNodes(payload.nodes);
  const rawEdges = deserializeEdges(payload.edges ?? []);

  const topIdMap = new Map<string, string>();
  const clonedNodes = cloneNodesRecursively(rawNodes, usedIds, opts, topIdMap);
  const clonedEdges = remapEdges(rawEdges, topIdMap);

  if (clonedNodes.length === 0) {
    return { nodes: [], edges: [] };
  }

  // Compute bounding box center of deserialized top-level nodes
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const n of clonedNodes) {
    minX = Math.min(minX, n.position.x);
    maxX = Math.max(maxX, n.position.x);
    minY = Math.min(minY, n.position.y);
    maxY = Math.max(maxY, n.position.y);
  }
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;

  let dx = Math.round(anchorCenter.x - centerX);
  let dy = Math.round(anchorCenter.y - centerY);

  // Anti-overlap nudge against existing active nodes
  const activeExisting = existingNodes.filter((n) => !n.data.archived);
  for (let attempt = 0; attempt < 16; attempt++) {
    const hasOverlap = clonedNodes.some((cn) => {
      const tx = cn.position.x + dx;
      const ty = cn.position.y + dy;
      return activeExisting.some(
        (en) => Math.abs(en.position.x - tx) < 40 && Math.abs(en.position.y - ty) < 40
      );
    });
    if (!hasOverlap) break;
    dx += 36;
    dy += 36;
  }

  const finalNodes = clonedNodes.map((n) => ({
    ...n,
    position: {
      x: Math.round(n.position.x + dx),
      y: Math.round(n.position.y + dy),
    },
    selected: true,
  }));

  return { nodes: finalNodes, edges: clonedEdges };
}
