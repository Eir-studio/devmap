export type SemanticZoomTier = "overview" | "standard" | "detail";

export type CanvasToolMode = "select" | "pan";

export type PathHighlightState = {
  isDimmingActive: boolean;
  focusNodeIds: Set<string>;
  highlightedNodeIds: Set<string>;
  highlightedEdgeIds: Set<string>;
  upstreamNodeIds: Set<string>;
  downstreamNodeIds: Set<string>;
};

export type SpatialCanvasContextValue = {
  pathHighlight: PathHighlightState;
  hoveredNodeId: string | null;
  setHoveredNodeId: (id: string | null) => void;
  toolMode: CanvasToolMode;
  setToolMode: (mode: CanvasToolMode) => void;
  minimapOpen: boolean;
  setMinimapOpen: (open: boolean | ((prev: boolean) => boolean)) => void;
};

export type ScopeCrumb = {
  id: string;
  label: string;
};
