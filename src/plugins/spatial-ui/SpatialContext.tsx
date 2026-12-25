import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { Edge } from "@xyflow/react";
import { computePathHighlight, EMPTY_PATH_HIGHLIGHT } from "./pathHighlight";
import type { CanvasToolMode, SpatialCanvasContextValue } from "./types";

export const MINIMAP_OPEN_STORAGE_KEY = "devmap_minimap_open_v1";

const noop = () => {};

const DEFAULT_CONTEXT: SpatialCanvasContextValue = {
  pathHighlight: EMPTY_PATH_HIGHLIGHT,
  hoveredNodeId: null,
  setHoveredNodeId: noop,
  toolMode: "select",
  setToolMode: noop,
  minimapOpen: true,
  setMinimapOpen: noop,
};

const SpatialCanvasContext =
  createContext<SpatialCanvasContextValue>(DEFAULT_CONTEXT);

export type SpatialCanvasProviderProps = {
  edges: Edge[];
  selectedNodeIds: string[];
  hoveredNodeId?: string | null;
  onHoveredNodeIdChange?: (id: string | null) => void;
  toolMode?: CanvasToolMode;
  onToolModeChange?: (mode: CanvasToolMode) => void;
  minimapOpen?: boolean;
  onMinimapOpenChange?: (open: boolean | ((prev: boolean) => boolean)) => void;
  children: ReactNode;
};

export function SpatialCanvasProvider({
  edges,
  selectedNodeIds,
  hoveredNodeId: controlledHoveredNodeId,
  onHoveredNodeIdChange,
  toolMode: controlledToolMode,
  onToolModeChange,
  minimapOpen: controlledMinimapOpen,
  onMinimapOpenChange,
  children,
}: SpatialCanvasProviderProps) {
  const [internalHoveredId, setInternalHoveredId] = useState<string | null>(
    null
  );
  const [internalToolMode, setInternalToolMode] =
    useState<CanvasToolMode>("select");
  const [internalMinimapOpen, setInternalMinimapOpen] = useState<boolean>(
    () => {
      try {
        const saved = localStorage.getItem(MINIMAP_OPEN_STORAGE_KEY);
        return saved === null ? true : saved === "true";
      } catch {
        return true;
      }
    }
  );

  const hoveredNodeId =
    controlledHoveredNodeId !== undefined
      ? controlledHoveredNodeId
      : internalHoveredId;
  const setHoveredNodeId = onHoveredNodeIdChange ?? setInternalHoveredId;

  const toolMode =
    controlledToolMode !== undefined ? controlledToolMode : internalToolMode;
  const setToolMode = onToolModeChange ?? setInternalToolMode;

  const minimapOpen =
    controlledMinimapOpen !== undefined
      ? controlledMinimapOpen
      : internalMinimapOpen;

  const handleSetMinimapOpen = useCallback(
    (open: boolean | ((prev: boolean) => boolean)) => {
      if (onMinimapOpenChange) {
        onMinimapOpenChange(open);
        return;
      }
      setInternalMinimapOpen((prev) => {
        const next = typeof open === "function" ? open(prev) : open;
        try {
          localStorage.setItem(MINIMAP_OPEN_STORAGE_KEY, String(next));
        } catch {
          // ignore
        }
        return next;
      });
    },
    [onMinimapOpenChange]
  );

  const effectiveFocusIds = useMemo(() => {
    if (hoveredNodeId) return [hoveredNodeId];
    return selectedNodeIds;
  }, [hoveredNodeId, selectedNodeIds]);

  const pathHighlight = useMemo(
    () => computePathHighlight(effectiveFocusIds, edges),
    [effectiveFocusIds, edges]
  );

  const value = useMemo<SpatialCanvasContextValue>(
    () => ({
      pathHighlight,
      hoveredNodeId,
      setHoveredNodeId,
      toolMode,
      setToolMode,
      minimapOpen,
      setMinimapOpen: handleSetMinimapOpen,
    }),
    [
      pathHighlight,
      hoveredNodeId,
      setHoveredNodeId,
      toolMode,
      setToolMode,
      minimapOpen,
      handleSetMinimapOpen,
    ]
  );

  return (
    <SpatialCanvasContext.Provider value={value}>
      {children}
    </SpatialCanvasContext.Provider>
  );
}

export function useSpatialCanvas(): SpatialCanvasContextValue {
  return useContext(SpatialCanvasContext);
}
