export type UiKitId = "mochi" | "ios26" | "nothing";

export type UiThemeMode = "auto" | "light" | "dark" | "pure_black";

export type UiGlassTier = "regular" | "clear" | "frosted" | "none";

export type UiCornerStyle = "g2_continuous" | "standard";

export type UiSlotId =
  | "pageTransition"
  | "sheetDialog"
  | "menuPopover"
  | "controls"
  | "buttonPress"
  | "scrollOverscroll"
  | "contentTransition";

export type UiDecisionSource = "manual" | "ai" | "hybrid";

export type UiSpringTokenName =
  | "Page"
  | "Present"
  | "Pop"
  | "Control"
  | "Settle"
  | "QuickSettle"
  | "Bounce"
  | "PressDown"
  | "PressRelease";

export type UiSpringSpec = {
  response: number;
  damping: number;
  label: string;
  usage: string;
};

export type UiSlotDecision = {
  optionId: string;
  rationale?: string;
};

export type ProjectUiMotionSpec = {
  schemaVersion: "1.0";
  enabled: boolean;
  kitId: UiKitId;
  themeMode: UiThemeMode;
  seedHex: string;
  glassTier: UiGlassTier;
  cornerStyle: UiCornerStyle;
  reduceMotionAware: boolean;
  decisionSource: UiDecisionSource;
  aiSummary?: string;
  updatedAt: string;
  slots: Record<UiSlotId, UiSlotDecision>;
  nodeOverrides?: Record<string, Partial<Record<UiSlotId, UiSlotDecision>>>;
};

export type UiMotionTemplateRecord = {
  id: string;
  name: string;
  createdAt: string;
  spec: ProjectUiMotionSpec;
};

export type UiSlotOption = {
  id: string;
  label: string;
  summary: string;
  springToken?: UiSpringTokenName;
  implementationHint: string;
  previewVariant: "morph" | "slide" | "fade" | "instant" | "radial";
};

export type UiSlotDefinition = {
  id: UiSlotId;
  label: string;
  subtitle: string;
  options: UiSlotOption[];
};

export type UiKitDefinition = {
  id: UiKitId;
  name: string;
  subtitle: string;
  badge: string;
  defaultSeedHex: string;
  defaultThemeMode: UiThemeMode;
  defaultGlassTier: UiGlassTier;
  defaultCornerStyle: UiCornerStyle;
  geometry: {
    sectionRadiusDp: number;
    cardRadiusDp: number;
    heroRadiusDp: number;
    rowMinHeightDp: number;
    rowPadYDp: number;
    rowPadXDp: number;
    concentricRule: string;
  };
  fontNote: string;
  defaultSlots: Record<UiSlotId, string>;
};
