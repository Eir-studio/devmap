export type NodeNoteImage = {
  id: string;
  caption?: string;
  mimeType: string;
  relativePath?: string;
  dataUrl?: string;
  width?: number;
  height?: number;
  sizeBytes?: number;
  createdAt: string;
};

export function normalizeNoteImages(raw: unknown): NodeNoteImage[] {
  if (!Array.isArray(raw)) return [];
  const result: NodeNoteImage[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Partial<NodeNoteImage>;
    const id = typeof obj.id === "string" ? obj.id.trim() : "";
    const relativePath =
      typeof obj.relativePath === "string" ? obj.relativePath.trim() : "";
    const dataUrl = typeof obj.dataUrl === "string" ? obj.dataUrl.trim() : "";

    if (!id || (!relativePath && !dataUrl)) continue;

    const mimeType =
      typeof obj.mimeType === "string" && obj.mimeType.trim()
        ? obj.mimeType.trim()
        : "image/png";

    const normalized: NodeNoteImage = {
      id,
      mimeType,
      createdAt:
        typeof obj.createdAt === "string" && obj.createdAt.trim()
          ? obj.createdAt.trim()
          : new Date().toISOString(),
    };

    if (relativePath) normalized.relativePath = relativePath;
    if (dataUrl) normalized.dataUrl = dataUrl;
    if (typeof obj.caption === "string" && obj.caption.trim()) {
      normalized.caption = obj.caption.trim();
    }
    if (typeof obj.width === "number" && Number.isFinite(obj.width) && obj.width > 0) {
      normalized.width = Math.round(obj.width);
    }
    if (typeof obj.height === "number" && Number.isFinite(obj.height) && obj.height > 0) {
      normalized.height = Math.round(obj.height);
    }
    if (
      typeof obj.sizeBytes === "number" &&
      Number.isFinite(obj.sizeBytes) &&
      obj.sizeBytes >= 0
    ) {
      normalized.sizeBytes = Math.round(obj.sizeBytes);
    }

    result.push(normalized);
  }
  return result;
}
