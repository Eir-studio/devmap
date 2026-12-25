import type { Edge } from "@xyflow/react";
import type { PathHighlightState } from "./types";

export const EMPTY_PATH_HIGHLIGHT: PathHighlightState = {
  isDimmingActive: false,
  focusNodeIds: new Set(),
  highlightedNodeIds: new Set(),
  highlightedEdgeIds: new Set(),
  upstreamNodeIds: new Set(),
  downstreamNodeIds: new Set(),
};

/**
 * Computes all upstream and downstream nodes & edges connected to `focusIds`
 * using cycle-safe BFS traversal over adjacency lists.
 */
export function computePathHighlight(
  focusIds: string[],
  edges: Edge[]
): PathHighlightState {
  if (focusIds.length === 0) return EMPTY_PATH_HIGHLIGHT;

  const incomingByTarget = new Map<string, Edge[]>();
  const outgoingBySource = new Map<string, Edge[]>();

  for (const edge of edges) {
    let incoming = incomingByTarget.get(edge.target);
    if (!incoming) {
      incoming = [];
      incomingByTarget.set(edge.target, incoming);
    }
    incoming.push(edge);

    let outgoing = outgoingBySource.get(edge.source);
    if (!outgoing) {
      outgoing = [];
      outgoingBySource.set(edge.source, outgoing);
    }
    outgoing.push(edge);
  }

  const focusNodeIds = new Set(focusIds);
  const upstreamNodeIds = new Set<string>();
  const downstreamNodeIds = new Set<string>();
  const highlightedEdgeIds = new Set<string>();

  // Upstream BFS (follow incoming edges toward sources)
  const upQueue = [...focusIds];
  const upVisited = new Set(focusIds);
  while (upQueue.length > 0) {
    const curr = upQueue.shift()!;
    const incoming = incomingByTarget.get(curr);
    if (!incoming) continue;
    for (const edge of incoming) {
      highlightedEdgeIds.add(edge.id);
      if (!upVisited.has(edge.source)) {
        upVisited.add(edge.source);
        if (!focusNodeIds.has(edge.source)) {
          upstreamNodeIds.add(edge.source);
        }
        upQueue.push(edge.source);
      }
    }
  }

  // Downstream BFS (follow outgoing edges toward targets)
  const downQueue = [...focusIds];
  const downVisited = new Set(focusIds);
  while (downQueue.length > 0) {
    const curr = downQueue.shift()!;
    const outgoing = outgoingBySource.get(curr);
    if (!outgoing) continue;
    for (const edge of outgoing) {
      highlightedEdgeIds.add(edge.id);
      if (!downVisited.has(edge.target)) {
        downVisited.add(edge.target);
        if (!focusNodeIds.has(edge.target)) {
          downstreamNodeIds.add(edge.target);
        }
        downQueue.push(edge.target);
      }
    }
  }

  const highlightedNodeIds = new Set<string>([
    ...focusNodeIds,
    ...upstreamNodeIds,
    ...downstreamNodeIds,
  ]);

  return {
    isDimmingActive: true,
    focusNodeIds,
    highlightedNodeIds,
    highlightedEdgeIds,
    upstreamNodeIds,
    downstreamNodeIds,
  };
}
