import { createContext, useContext } from "react";
import {
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  type ConnectionLineComponentProps,
  type EdgeProps,
} from "@xyflow/react";
import { X } from "lucide-react";
import { type ModuleFlowNode } from "../types/devmap";
import { useSpatialCanvas } from "../plugins/spatial-ui";

export const ReconnectingEdgeContext = createContext(false);

type FlowEdgeData = {
  isExperiment?: boolean;
  onDeleteEdge?: (id: string) => void;
};

export function FlowEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  selected,
  data,
}: EdgeProps) {
  const edgeData = data as FlowEdgeData | undefined;
  const isExperiment = Boolean(edgeData?.isExperiment);
  const onDeleteEdge = edgeData?.onDeleteEdge;

  const { pathHighlight } = useSpatialCanvas();

  const [edgePath, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
  });

  const isPathActive =
    Boolean(selected) ||
    (pathHighlight.isDimmingActive && pathHighlight.highlightedEdgeIds.has(id));
  const isDimmed = pathHighlight.isDimmingActive && !isPathActive;

  const strokeColor = isPathActive
    ? isExperiment
      ? "var(--devmap-edge-exp-active)"
      : "var(--devmap-edge-active)"
    : isExperiment
      ? "var(--devmap-edge-exp-idle)"
      : "var(--devmap-edge-idle)";

  const glowColor = isExperiment ? "#FBBF24" : "#818CF8";

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        interactionWidth={20}
        style={{
          stroke: strokeColor,
          strokeWidth: selected ? 2.6 : isPathActive ? 2.3 : isDimmed ? 1.25 : 1.5,
          strokeDasharray: isExperiment ? "5 4" : undefined,
          opacity: isPathActive ? 1 : isDimmed ? 0.2 : 0.85,
          transition: "stroke 0.16s ease, stroke-width 0.16s ease, opacity 0.16s ease",
        }}
      />

      {/* Direction pulse only when path is highlighted or selected */}
      {isPathActive && (
        <circle r={selected ? 3.8 : 3.2} fill={glowColor} opacity={0.95}>
          <animateMotion
            dur={isExperiment ? "2.4s" : "2s"}
            repeatCount="indefinite"
            path={edgePath}
          />
        </circle>
      )}

      {/* Midpoint quick-disconnect button when selected */}
      {selected && onDeleteEdge && (
        <EdgeLabelRenderer>
          <div
            className="nodrag nopan pointer-events-auto absolute"
            style={{
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
            }}
          >
            <button
              type="button"
              title="断开此连线 (Delete)"
              aria-label="断开此连线"
              onClick={(e) => {
                e.stopPropagation();
                onDeleteEdge(id);
              }}
              className="flex h-5 w-5 items-center justify-center rounded-full border border-slate-300 bg-white text-slate-500 shadow-md transition hover:border-rose-500 hover:bg-rose-500 hover:text-white dark:border-slate-600 dark:bg-[#151B2B] dark:text-slate-300 dark:hover:border-rose-500 dark:hover:bg-rose-500 dark:hover:text-white"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

export function FlowConnectionLine({
  fromX,
  fromY,
  fromPosition,
  toX,
  toY,
  toPosition,
  connectionStatus,
}: ConnectionLineComponentProps<ModuleFlowNode>) {
  const isReconnecting = useContext(ReconnectingEdgeContext);

  const [path] = getBezierPath({
    sourceX: fromX,
    sourceY: fromY,
    sourcePosition: fromPosition,
    targetX: toX,
    targetY: toY,
    targetPosition: toPosition,
  });

  const isValidSnap = connectionStatus === "valid";
  const isDetaching = isReconnecting && !isValidSnap;

  const strokeColor = isDetaching
    ? "#F43F5E"
    : isValidSnap
      ? "#10B981"
      : "#6366F1";

  return (
    <g>
      <path
        d={path}
        fill="none"
        stroke={strokeColor}
        strokeWidth={isValidSnap ? 2.6 : 2.3}
        strokeDasharray={isValidSnap ? undefined : "6 5"}
        strokeLinecap="round"
      />

      {isDetaching ? (
        <g>
          <circle
            cx={toX}
            cy={toY}
            r={9}
            fill="#F43F5E"
            stroke="#FFFFFF"
            strokeWidth={1.6}
          />
          <line
            x1={toX - 3.2}
            y1={toY - 3.2}
            x2={toX + 3.2}
            y2={toY + 3.2}
            stroke="#FFFFFF"
            strokeWidth={1.6}
            strokeLinecap="round"
          />
          <line
            x1={toX + 3.2}
            y1={toY - 3.2}
            x2={toX - 3.2}
            y2={toY + 3.2}
            stroke="#FFFFFF"
            strokeWidth={1.6}
            strokeLinecap="round"
          />
        </g>
      ) : isValidSnap ? (
        <circle
          cx={toX}
          cy={toY}
          r={5.5}
          fill="#10B981"
          stroke="#FFFFFF"
          strokeWidth={1.6}
        />
      ) : (
        <circle
          cx={toX}
          cy={toY}
          r={4}
          fill="#6366F1"
          stroke="#FFFFFF"
          strokeWidth={1.5}
        />
      )}
    </g>
  );
}
