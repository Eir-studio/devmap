import type {
  ProjectUiMotionSpec,
  UiCornerStyle,
  UiDecisionSource,
  UiGlassTier,
  UiKitDefinition,
  UiKitId,
  UiSlotDecision,
  UiSlotDefinition,
  UiSlotId,
  UiSpringSpec,
  UiSpringTokenName,
  UiThemeMode,
} from "./types";

export const MOCHI_SPRING_TOKENS: Record<UiSpringTokenName, UiSpringSpec> = {
  Page: {
    response: 0.42,
    damping: 1.0,
    label: "Page 页面转场",
    usage: "整页移动、不宜露底的容器",
  },
  Present: {
    response: 0.42,
    damping: 0.86,
    label: "Present 面板展开",
    usage: "底部面板、大抽屉弹出",
  },
  Pop: {
    response: 0.36,
    damping: 0.78,
    label: "Pop 气泡浮层",
    usage: "下拉菜单、上下文菜单与轻量气泡",
  },
  Control: {
    response: 0.34,
    damping: 0.86,
    label: "Control 控件换档",
    usage: "开关、分段指示块、滑块吸附",
  },
  Settle: {
    response: 0.28,
    damping: 1.0,
    label: "Settle 精确落位",
    usage: "收起、布局高度与精确对齐",
  },
  QuickSettle: {
    response: 0.16,
    damping: 1.0,
    label: "QuickSettle 快速收束",
    usage: "短距离退场、菜单内容收束",
  },
  Bounce: {
    response: 0.34,
    damping: 0.55,
    label: "Bounce 弹性分离",
    usage: "选中反馈、脉冲提醒、轻盈弹跳",
  },
  PressDown: {
    response: 0.22,
    damping: 0.62,
    label: "PressDown 按下",
    usage: "指尖按下缩放与柔光启动",
  },
  PressRelease: {
    response: 0.38,
    damping: 0.62,
    label: "PressRelease 松开",
    usage: "松手回弹与按压高光收束",
  },
};

export const SEED_COLOR_PRESETS: { name: string; hex: string }[] = [
  { name: "麻薯青", hex: "#3B82F6" },
  { name: "森林绿", hex: "#2F855A" },
  { name: "樱花粉", hex: "#E11D48" },
  { name: "琥珀橙", hex: "#D97706" },
  { name: "鸢尾紫", hex: "#7C3AED" },
  { name: "极客红", hex: "#D71921" },
];

export const UI_SLOT_IDS: UiSlotId[] = [
  "pageTransition",
  "sheetDialog",
  "menuPopover",
  "controls",
  "buttonPress",
  "scrollOverscroll",
  "contentTransition",
];

export const UI_KITS: Record<UiKitId, UiKitDefinition> = {
  mochi: {
    id: "mochi",
    name: "Mochi Monet",
    subtitle: "壁纸动态色板 + G2 连续圆角 + 软弹物理弹簧",
    badge: "默认推荐",
    defaultSeedHex: "#3B82F6",
    defaultThemeMode: "auto",
    defaultGlassTier: "regular",
    defaultCornerStyle: "g2_continuous",
    geometry: {
      sectionRadiusDp: 26,
      cardRadiusDp: 28,
      heroRadiusDp: 32,
      rowMinHeightDp: 52,
      rowPadYDp: 15,
      rowPadXDp: 16,
      concentricRule: "inner = max(outer - padding, 4)",
    },
    fontNote: "系统无衬线字体，按 MD3 Expressive 字阶与行高自然换行",
    defaultSlots: {
      pageTransition: "source_morph",
      sheetDialog: "sheet_shrink",
      menuPopover: "pop_from_trigger",
      controls: "control_spring",
      buttonPress: "press_scale_glow",
      scrollOverscroll: "cresto_rubber",
      contentTransition: "blur_counter",
    },
  },
  ios26: {
    id: "ios26",
    name: "iOS 26 液态玻璃",
    subtitle: "UIKit 语义色 + 纯黑深色画布 + 折射玻璃浮层",
    badge: "通透质感",
    defaultSeedHex: "#007AFF",
    defaultThemeMode: "pure_black",
    defaultGlassTier: "clear",
    defaultCornerStyle: "g2_continuous",
    geometry: {
      sectionRadiusDp: 26,
      cardRadiusDp: 28,
      heroRadiusDp: 32,
      rowMinHeightDp: 52,
      rowPadYDp: 15,
      rowPadXDp: 16,
      concentricRule: "inner = max(outer - padding, 4)",
    },
    fontNote: "SF Pro / 系统无衬线字体，纯黑深色画布配合分层浮起灰阶",
    defaultSlots: {
      pageTransition: "source_morph",
      sheetDialog: "sheet_shrink",
      menuPopover: "pop_from_trigger",
      controls: "control_spring",
      buttonPress: "press_scale_glow",
      scrollOverscroll: "cresto_rubber",
      contentTransition: "blur_counter",
    },
  },
  nothing: {
    id: "nothing",
    name: "Nothing OS 4.1",
    subtitle: "中性黑白灰 + 标志红强调色 + 克制实色分层",
    badge: "极客克制",
    defaultSeedHex: "#D71921",
    defaultThemeMode: "dark",
    defaultGlassTier: "none",
    defaultCornerStyle: "g2_continuous",
    geometry: {
      sectionRadiusDp: 24,
      cardRadiusDp: 26,
      heroRadiusDp: 28,
      rowMinHeightDp: 52,
      rowPadYDp: 15,
      rowPadXDp: 16,
      concentricRule: "inner = max(outer - padding, 4)",
    },
    fontNote: "中文标题采用衬线或清晰无衬线，正文保持高对比几何无衬线",
    defaultSlots: {
      pageTransition: "slide_spring",
      sheetDialog: "modal_spring",
      menuPopover: "pop_from_trigger",
      controls: "settle_crisp",
      buttonPress: "press_subtle",
      scrollOverscroll: "hard_clamp",
      contentTransition: "fade_swap",
    },
  },
};

export const UI_KIT_LIST: UiKitDefinition[] = [
  UI_KITS.mochi,
  UI_KITS.ios26,
  UI_KITS.nothing,
];

export const UI_SLOTS: UiSlotDefinition[] = [
  {
    id: "pageTransition",
    label: "页面转场",
    subtitle: "卡片进入详情页、标签页切换与返回手势",
    options: [
      {
        id: "source_morph",
        label: "源卡片展开",
        summary: "从点击卡片的实际矩形连续展开，返回缩回原位",
        springToken: "Page",
        implementationHint: "记录触发卡片 DOMRect 执行 FLIP 弹簧插值（response=0.42, damping=1.00）",
        previewVariant: "morph",
      },
      {
        id: "slide_spring",
        label: "侧推弹簧",
        summary: "经典水平推入/退出，临界阻尼无晃动",
        springToken: "Page",
        implementationHint: "translateX + opacity，支持中途打断与速度继承",
        previewVariant: "slide",
      },
      {
        id: "fade_fast",
        label: "轻快淡入",
        summary: "短距上浮 + 透明度切换，低视觉干扰",
        springToken: "QuickSettle",
        implementationHint: "160ms–200ms 轻量化切换，适合高密度工具页",
        previewVariant: "fade",
      },
      {
        id: "instant",
        label: "直切无动画",
        summary: "零延迟切换，适合键盘流与高频报表工具",
        implementationHint: "直接切换 DOM/视图，不叠加额外过渡",
        previewVariant: "instant",
      },
    ],
  },
  {
    id: "sheetDialog",
    label: "浮层面板与对话框",
    subtitle: "底部半屏面板、确认弹窗与操作抽屉",
    options: [
      {
        id: "sheet_shrink",
        label: "面板 + 背景收缩",
        summary: "底部面板弹起时，后方画布同步缩小并圆角化",
        springToken: "Present",
        implementationHint: "Portal 置于根层，背景层 scale(0.945) + radius 同步过渡",
        previewVariant: "morph",
      },
      {
        id: "modal_spring",
        label: "居中弹簧弹窗",
        summary: "从 0.88 缩放轻盈弹至 1.0，叠加柔和遮罩",
        springToken: "Pop",
        implementationHint: "scale(0.88→1) + backdrop blur，支持 Esc 关闭",
        previewVariant: "slide",
      },
      {
        id: "fade_dialog",
        label: "简洁淡入弹窗",
        summary: "稳定不抢戏，适合桌面端高频确认",
        springToken: "QuickSettle",
        implementationHint: "短时长 opacity 淡入淡出，保持焦点稳定",
        previewVariant: "fade",
      },
    ],
  },
  {
    id: "menuPopover",
    label: "菜单与气泡",
    subtitle: "下拉菜单、长按上下文菜单与快捷操作",
    options: [
      {
        id: "pop_from_trigger",
        label: "从按钮长出",
        summary: "锚定触发按钮原点展开，关闭沿原路径缩回",
        springToken: "Pop",
        implementationHint: "transform-origin 对齐触发按钮，Pop 弹簧驱动 scale/radius",
        previewVariant: "morph",
      },
      {
        id: "radial_fan",
        label: "轮盘扇形展开",
        summary: "围绕主按钮按圆弧错峰弹出快捷操作",
        springToken: "Bounce",
        implementationHint: "极坐标位移 + 20ms 错峰延迟，适合画布工具",
        previewVariant: "radial",
      },
      {
        id: "simple_fade",
        label: "常规淡入",
        summary: "小幅下移 + 淡入，零过冲",
        springToken: "QuickSettle",
        implementationHint: "translateY(-4px→0) + opacity",
        previewVariant: "fade",
      },
    ],
  },
  {
    id: "controls",
    label: "开关、滑块与 Tab",
    subtitle: "分段指示器、切换开关与刻度拖拽控件",
    options: [
      {
        id: "control_spring",
        label: "跟手微弹",
        summary: "拖动 1:1 零滞后，松手继承速度平滑落位",
        springToken: "Control",
        implementationHint: "pointerdown 1:1 跟踪，松手走 Control(0.34, 0.86)",
        previewVariant: "slide",
      },
      {
        id: "bouncy_pill",
        label: "Q 弹过冲",
        summary: "切换时轻微越过目标再回稳，趣味感更强",
        springToken: "Bounce",
        implementationHint: "Bounce(0.34, 0.55) 驱动指示块与圆钮",
        previewVariant: "morph",
      },
      {
        id: "settle_crisp",
        label: "干脆精确",
        summary: "临界阻尼快速落位，完全不回弹",
        springToken: "Settle",
        implementationHint: "Settle(0.28, 1.00)，适合专业桌面工具",
        previewVariant: "fade",
      },
    ],
  },
  {
    id: "buttonPress",
    label: "按钮按压反馈",
    subtitle: "主按钮、图标按钮与可点击卡片触碰响应",
    options: [
      {
        id: "press_scale_glow",
        label: "缩放 + 指尖高光",
        summary: "按下轻微内缩并浮现柔光，松手带弹性恢复",
        springToken: "PressDown",
        implementationHint: "PressDown(0.22, 0.62) 缩至 0.94 + 高光层",
        previewVariant: "morph",
      },
      {
        id: "press_subtle",
        label: "克制微缩",
        summary: "仅轻微缩放 0.97 与底色加深，不叠加光晕",
        springToken: "QuickSettle",
        implementationHint: "scale(0.97) + 背景透明度微变",
        previewVariant: "slide",
      },
      {
        id: "press_color_only",
        label: "仅变色无缩放",
        summary: "桌面端经典稳重反馈，文字像素不抖动",
        implementationHint: "hover/active 仅调整背景明暗与边框对比",
        previewVariant: "fade",
      },
    ],
  },
  {
    id: "scrollOverscroll",
    label: "列表越界与滚动",
    subtitle: "滚动到顶/底部边界及下拉刷新手感",
    options: [
      {
        id: "cresto_rubber",
        label: "橡皮筋阻尼",
        summary: "指数阻力柔和拉伸，松手按速度弹性回位",
        springToken: "Bounce",
        implementationHint: "maxStretch * (1 - exp(-abs * 0.62 / maxStretch))",
        previewVariant: "morph",
      },
      {
        id: "soft_bounce",
        label: "轻微回弹",
        summary: "较短拉伸行程，避免大幅位移感",
        springToken: "Settle",
        implementationHint: "限制最大越界 20px，临界阻尼迅速归零",
        previewVariant: "slide",
      },
      {
        id: "hard_clamp",
        label: "原生边界截停",
        summary: "桌面滚动条标准行为，不产生越界弹性",
        implementationHint: "原生 overflow 滚动，保持滚轮精确",
        previewVariant: "instant",
      },
    ],
  },
  {
    id: "contentTransition",
    label: "文字与数字变换",
    subtitle: "状态切换文案、计数器与标签增删",
    options: [
      {
        id: "blur_counter",
        label: "模糊渐变 + 滚动数字",
        summary: "文案原位微模糊交叉替换，数字滚动切换",
        springToken: "QuickSettle",
        implementationHint: "BlurText(blur 6px→0) + CounterText 逐位过渡",
        previewVariant: "morph",
      },
      {
        id: "fade_swap",
        label: "轻量淡入淡出",
        summary: "仅透明度柔和切换，无模糊开销",
        springToken: "QuickSettle",
        implementationHint: "opacity + 轻微 translateY(4px→0)",
        previewVariant: "fade",
      },
      {
        id: "instant_text",
        label: "直接替换",
        summary: "高频刷新仪表盘/拖动读数首选，零拖尾",
        implementationHint: "拖动期间强制直切（跟手第一 > 内容不瞬切）",
        previewVariant: "instant",
      },
    ],
  },
];

export const MOCHI_CONFLICT_RULES: string[] = [
  "1. 跟手与可用性第一：拖动期间逐帧 1:1 跟随，系统开启减弱动画时停用弹性效果。",
  "2. 零裁切与零过曝：内容不得被裁断或发白过曝，宁可收敛柔光也要保证文字对比度。",
  "3. 几何关系优先：使用 G2 连续曲率圆角与同心内缩公式 inner = max(outer - padding, 4)。",
  "4. 光学平衡约束在几何框架内：图标按实际墨迹居中，不靠硬编码 offset 凑视觉。",
  "5. 内容不瞬切（服从第 1 条）：状态切换平滑过渡，但拖动中逐帧变化的读数直接显示。",
  "6. 兼容分级降级：玻璃与模糊按平台能力自动降级（AGSL → 系统模糊 → 实色表面），业务功能不降级。",
  "7. 一处实现处处复用：单一属性只由一套动画驱动，避免内外容器双重平滑抖动。",
];

export const MOCHI_ANTI_PATTERNS: string[] = [
  "禁止硬编码普通 RoundedCornerShape 混搭 G2 圆角容器。",
  "禁止在手指拖动期间仍叠加过渡动画或滞后平滑。",
  "禁止用 `if (loading) Spinner() else Content()` 做生硬瞬切且无过渡。",
  "禁止把 fixed 弹窗/菜单放进带 transform: scale(...) 的缩小容器内。",
  "禁止在纯文字高频刷新仪表盘上盲目堆叠大模糊与过冲弹跳。",
];

export type OfflineSmartPreset = {
  id: string;
  label: string;
  summary: string;
  apply: (base: ProjectUiMotionSpec) => ProjectUiMotionSpec;
};

export const OFFLINE_SMART_PRESETS: OfflineSmartPreset[] = [
  {
    id: "mochi_full",
    label: "Mochi 满血液态玻璃",
    summary: "最接近 Mochi Compose 原版手感：G2 圆角 + 液态玻璃 + 完整弹簧与橡皮筋。",
    apply: (base) => ({
      ...base,
      kitId: "mochi",
      glassTier: "regular",
      cornerStyle: "g2_continuous",
      decisionSource: "hybrid",
      aiSummary: "已应用「Mochi 满血液态玻璃」规则方案：适合展示型、移动优先或注重手感的产品。",
      updatedAt: new Date().toISOString(),
      slots: {
        pageTransition: { optionId: "source_morph", rationale: "卡片到详情页保持空间连续性" },
        sheetDialog: { optionId: "sheet_shrink", rationale: "弹出面板时背景同步收缩增强景深" },
        menuPopover: { optionId: "pop_from_trigger", rationale: "菜单从按钮长出并原路收回" },
        controls: { optionId: "control_spring", rationale: "拖动 1:1 跟手、松手速度继承" },
        buttonPress: { optionId: "press_scale_glow", rationale: "按压反馈清晰跟手" },
        scrollOverscroll: { optionId: "cresto_rubber", rationale: "边界柔和橡皮筋回弹" },
        contentTransition: { optionId: "blur_counter", rationale: "状态与数字切换不瞬切" },
      },
    }),
  },
  {
    id: "desktop_efficiency",
    label: "极客效率（克制跟手）",
    summary: "适合桌面工具/后台/DevMap 类软件：临界阻尼不晃眼、高对比、低模糊开销。",
    apply: (base) => ({
      ...base,
      kitId: "nothing",
      glassTier: "frosted",
      cornerStyle: "g2_continuous",
      decisionSource: "hybrid",
      aiSummary: "已应用「极客效率」规则方案：桌面高频操作优先快速收敛与清晰对比，避免过度过冲。",
      updatedAt: new Date().toISOString(),
      slots: {
        pageTransition: { optionId: "fade_fast", rationale: "工具页高频切换不拖沓" },
        sheetDialog: { optionId: "modal_spring", rationale: "弹窗稳重清晰、不大幅移动画布" },
        menuPopover: { optionId: "pop_from_trigger", rationale: "保留按钮锚定方向感" },
        controls: { optionId: "settle_crisp", rationale: "临界阻尼精确落位" },
        buttonPress: { optionId: "press_subtle", rationale: "轻微按压反馈不干扰阅读" },
        scrollOverscroll: { optionId: "hard_clamp", rationale: "桌面鼠标滚轮保持原生精确" },
        contentTransition: { optionId: "fade_swap", rationale: "低开销柔和切换状态文案" },
      },
    }),
  },
  {
    id: "minimal_calm",
    label: "低干扰极简模式",
    summary: "极度克制：纯实色表面、最短过渡时长、尊重减弱动态效果。",
    apply: (base) => ({
      ...base,
      kitId: "ios26",
      glassTier: "none",
      cornerStyle: "g2_continuous",
      reduceMotionAware: true,
      decisionSource: "hybrid",
      aiSummary: "已应用「低干扰极简」规则方案：实色表面高可读、极简微动效，适合阅读与专业数据工具。",
      updatedAt: new Date().toISOString(),
      slots: {
        pageTransition: { optionId: "instant", rationale: "零等待视图切换" },
        sheetDialog: { optionId: "fade_dialog", rationale: "保持背景焦点稳定" },
        menuPopover: { optionId: "simple_fade", rationale: "克制轻巧淡入" },
        controls: { optionId: "settle_crisp", rationale: "干脆无多余回摆" },
        buttonPress: { optionId: "press_color_only", rationale: "桌面端文字像素零抖动" },
        scrollOverscroll: { optionId: "hard_clamp", rationale: "无多余越界弹性" },
        contentTransition: { optionId: "instant_text", rationale: "数据读数直切零拖尾" },
      },
    }),
  },
];

export function getSlotDefinition(slotId: UiSlotId): UiSlotDefinition {
  return UI_SLOTS.find((s) => s.id === slotId) ?? UI_SLOTS[0];
}

export function getSlotOption(slotId: UiSlotId, optionId: string) {
  const slot = getSlotDefinition(slotId);
  return slot.options.find((o) => o.id === optionId) ?? slot.options[0];
}

export function createDefaultUiMotionSpec(kitId: UiKitId = "mochi"): ProjectUiMotionSpec {
  const kit = UI_KITS[kitId] ?? UI_KITS.mochi;
  const slots = {} as Record<UiSlotId, UiSlotDecision>;
  for (const id of UI_SLOT_IDS) {
    slots[id] = { optionId: kit.defaultSlots[id] };
  }
  return {
    schemaVersion: "1.0",
    enabled: false,
    kitId: kit.id,
    themeMode: kit.defaultThemeMode,
    seedHex: kit.defaultSeedHex,
    glassTier: kit.defaultGlassTier,
    cornerStyle: kit.defaultCornerStyle,
    reduceMotionAware: true,
    decisionSource: "manual",
    updatedAt: new Date().toISOString(),
    slots,
  };
}

function isValidKitId(v: unknown): v is UiKitId {
  return v === "mochi" || v === "ios26" || v === "nothing";
}

function isValidThemeMode(v: unknown): v is UiThemeMode {
  return v === "auto" || v === "light" || v === "dark" || v === "pure_black";
}

function isValidGlassTier(v: unknown): v is UiGlassTier {
  return v === "regular" || v === "clear" || v === "frosted" || v === "none";
}

function isValidCornerStyle(v: unknown): v is UiCornerStyle {
  return v === "g2_continuous" || v === "standard";
}

function isValidDecisionSource(v: unknown): v is UiDecisionSource {
  return v === "manual" || v === "ai" || v === "hybrid";
}

function normalizeHex(v: unknown, fallback: string): string {
  if (typeof v !== "string") return fallback;
  const s = v.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(s)) return s.toUpperCase();
  if (/^#[0-9a-fA-F]{3}$/.test(s)) {
    return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`.toUpperCase();
  }
  return fallback;
}

export function normalizeUiMotionSpec(raw: unknown): ProjectUiMotionSpec | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const obj = raw as Record<string, unknown>;
  const kitId: UiKitId = isValidKitId(obj.kitId) ? obj.kitId : "mochi";
  const base = createDefaultUiMotionSpec(kitId);

  const rawSlots =
    obj.slots && typeof obj.slots === "object"
      ? (obj.slots as Record<string, unknown>)
      : {};
  const slots = { ...base.slots };
  for (const slotId of UI_SLOT_IDS) {
    const def = getSlotDefinition(slotId);
    const entry = rawSlots[slotId];
    if (entry && typeof entry === "object") {
      const rec = entry as Record<string, unknown>;
      const optId = typeof rec.optionId === "string" ? rec.optionId : "";
      if (def.options.some((o) => o.id === optId)) {
        slots[slotId] = {
          optionId: optId,
          ...(typeof rec.rationale === "string" && rec.rationale.trim()
            ? { rationale: rec.rationale.trim() }
            : {}),
        };
      }
    }
  }

  let nodeOverrides: ProjectUiMotionSpec["nodeOverrides"];
  if (obj.nodeOverrides && typeof obj.nodeOverrides === "object") {
    const rawOv = obj.nodeOverrides as Record<string, unknown>;
    const cleaned: NonNullable<ProjectUiMotionSpec["nodeOverrides"]> = {};
    for (const [nodeId, val] of Object.entries(rawOv)) {
      if (!val || typeof val !== "object") continue;
      const nodeMap: Partial<Record<UiSlotId, UiSlotDecision>> = {};
      for (const slotId of UI_SLOT_IDS) {
        const entry = (val as Record<string, unknown>)[slotId];
        if (!entry || typeof entry !== "object") continue;
        const rec = entry as Record<string, unknown>;
        const def = getSlotDefinition(slotId);
        const optId = typeof rec.optionId === "string" ? rec.optionId : "";
        if (def.options.some((o) => o.id === optId)) {
          nodeMap[slotId] = {
            optionId: optId,
            ...(typeof rec.rationale === "string" && rec.rationale.trim()
              ? { rationale: rec.rationale.trim() }
              : {}),
          };
        }
      }
      if (Object.keys(nodeMap).length > 0) {
        cleaned[nodeId] = nodeMap;
      }
    }
    if (Object.keys(cleaned).length > 0) {
      nodeOverrides = cleaned;
    }
  }

  return {
    schemaVersion: "1.0",
    enabled: typeof obj.enabled === "boolean" ? obj.enabled : false,
    kitId,
    themeMode: isValidThemeMode(obj.themeMode) ? obj.themeMode : base.themeMode,
    seedHex: normalizeHex(obj.seedHex, base.seedHex),
    glassTier: isValidGlassTier(obj.glassTier) ? obj.glassTier : base.glassTier,
    cornerStyle: isValidCornerStyle(obj.cornerStyle)
      ? obj.cornerStyle
      : base.cornerStyle,
    reduceMotionAware:
      typeof obj.reduceMotionAware === "boolean" ? obj.reduceMotionAware : true,
    decisionSource: isValidDecisionSource(obj.decisionSource)
      ? obj.decisionSource
      : "manual",
    ...(typeof obj.aiSummary === "string" && obj.aiSummary.trim()
      ? { aiSummary: obj.aiSummary.trim() }
      : {}),
    updatedAt:
      typeof obj.updatedAt === "string" && obj.updatedAt.trim()
        ? obj.updatedAt
        : new Date().toISOString(),
    slots,
    ...(nodeOverrides ? { nodeOverrides } : {}),
  };
}
