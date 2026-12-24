import type { Edge } from "@xyflow/react";
import type { ModuleFlowNode } from "../types/devmap";

const MAIN_X_GAP = 350;
const MAIN_Y_GAP = 220;
const EXP_Y_OFFSET = 230;
const EXP_X_STEP = 310;

/**
 * Clean, zero-dependency layered topological layout:
 * - Mainline nodes are arranged left-to-right by dependency depth (longest path from roots).
 * - Experiment branches are neatly placed below their parent mainline node without overlapping.
 */
export function autoLayoutNodes(
  nodes: ModuleFlowNode[],
  edges: Edge[]
): ModuleFlowNode[] {
  const mainNodes = nodes.filter((n) => !n.data.isExperiment && !n.data.archived);
  const expNodes = nodes.filter((n) => n.data.isExperiment && !n.data.archived);
  const mainIds = new Set(mainNodes.map((n) => n.id));

  // Build adjacency & in-degree among mainline nodes
  const outgoing = new Map<string, string[]>();
  const inDegree = new Map<string, number>();
  for (const n of mainNodes) {
    outgoing.set(n.id, []);
    inDegree.set(n.id, 0);
  }

  for (const e of edges) {
    if (mainIds.has(e.source) && mainIds.has(e.target) && e.source !== e.target) {
      outgoing.get(e.source)!.push(e.target);
      inDegree.set(e.target, (inDegree.get(e.target) ?? 0) + 1);
    }
  }

  // Kahn's topological sort + longest-path layering
  const layer = new Map<string, number>();
  const queue: string[] = [];
  for (const n of mainNodes) {
    if ((inDegree.get(n.id) ?? 0) === 0) {
      layer.set(n.id, 0);
      queue.push(n.id);
    }
  }

  const visited = new Set<string>();
  while (queue.length > 0) {
    const curr = queue.shift()!;
    visited.add(curr);
    const currLayer = layer.get(curr) ?? 0;

    for (const next of outgoing.get(curr) ?? []) {
      layer.set(next, Math.max(layer.get(next) ?? 0, currLayer + 1));
      const rem = (inDegree.get(next) ?? 1) - 1;
      inDegree.set(next, rem);
      if (rem === 0) {
        queue.push(next);
      }
    }
  }

  // Handle any cycles or disconnected nodes gracefully
  for (const n of mainNodes) {
    if (!visited.has(n.id)) {
      layer.set(n.id, layer.get(n.id) ?? 0);
    }
  }

  // Group mainline nodes by layer, preserving relative vertical order
  const columns = new Map<number, ModuleFlowNode[]>();
  for (const n of mainNodes) {
    const col = layer.get(n.id) ?? 0;
    if (!columns.has(col)) columns.set(col, []);
    columns.get(col)!.push(n);
  }

  const positionMap = new Map<string, { x: number; y: number }>();
  let maxMainBottomY = 0;

  for (const [col, colNodes] of columns.entries()) {
    colNodes.sort((a, b) => a.position.y - b.position.y);
    const totalHeight = (colNodes.length - 1) * MAIN_Y_GAP;
    const startY = -totalHeight / 2;

    colNodes.forEach((node, idx) => {
      const x = col * MAIN_X_GAP;
      const y = Math.round(startY + idx * MAIN_Y_GAP);
      positionMap.set(node.id, { x, y });
      if (y > maxMainBottomY) maxMainBottomY = y;
    });
  }

  // Place experiment branches neatly underneath their parent node
  const expCountByParent = new Map<string, number>();
  let unattachedExpIdx = 0;

  for (const exp of expNodes) {
    const incomingEdge = edges.find((e) => e.target === exp.id);
    const parentPos = incomingEdge ? positionMap.get(incomingEdge.source) : undefined;

    if (incomingEdge && parentPos) {
      const siblingIdx = expCountByParent.get(incomingEdge.source) ?? 0;
      expCountByParent.set(incomingEdge.source, siblingIdx + 1);
      positionMap.set(exp.id, {
        x: Math.round(parentPos.x + siblingIdx * EXP_X_STEP),
        y: Math.round(maxMainBottomY + EXP_Y_OFFSET),
      });
    } else {
      positionMap.set(exp.id, {
        x: unattachedExpIdx * EXP_X_STEP,
        y: Math.round(maxMainBottomY + EXP_Y_OFFSET * 2),
      });
      unattachedExpIdx++;
    }
  }

  return nodes.map((n) => {
    const nextPos = positionMap.get(n.id);
    return nextPos ? { ...n, position: nextPos } : n;
  });
}
