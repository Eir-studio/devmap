import { BaseEdge, getBezierPath, type EdgeProps } from "@xyflow/react";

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
  const isExperiment = Boolean(
    (data as { isExperiment?: boolean } | undefined)?.isExperiment
  );

  const [edgePath] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
  });

  const strokeColor = isExperiment
    ? selected
      ? "#D97706"
      : "#F59E0B"
    : selected
      ? "#4F46E5"
      : "#6366F1";

  const glowColor = isExperiment ? "#FBBF24" : "#818CF8";

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        style={{
          stroke: strokeColor,
          strokeWidth: selected ? 2.6 : 2,
          strokeDasharray: isExperiment ? "6 5" : undefined,
          opacity: selected ? 1 : 0.78,
          transition: "stroke-width 0.15s ease, opacity 0.15s ease",
        }}
      />

      {/* Subtle flowing direction pulse from source -> target */}
      <circle r={selected ? 4 : 3.2} fill={glowColor} opacity={0.95}>
        <animateMotion
          dur={isExperiment ? "2.6s" : "2.2s"}
          repeatCount="indefinite"
          path={edgePath}
        />
      </circle>
    </>
  );
}
