import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getDirName, joinWinPath } from "../../utils/pathUtils";
import type { NodeNoteImage } from "./types";

export const NOTE_ASSETS_DIR = ".devmap-assets";

const objectUrlCache = new Map<string, string>();
const inFlightLoads = new Map<string, Promise<string>>();

export function resolveNoteImageAbsPath(
  devmapFilePath: string | null,
  relativePath?: string
): string | null {
  if (!devmapFilePath || !relativePath) return null;
  const dir = getDirName(devmapFilePath);
  if (!dir) return null;
  return joinWinPath(dir, relativePath);
}

export function extractImageFilesFromClipboard(
  clipboardData: DataTransfer | null
): File[] {
  if (!clipboardData) return [];
  const files: File[] = [];

  if (clipboardData.items && clipboardData.items.length > 0) {
    for (let i = 0; i < clipboardData.items.length; i++) {
      const item = clipboardData.items[i];
      if (item.kind === "file" && item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) files.push(file);
      }
    }
  }

  if (files.length === 0 && clipboardData.files && clipboardData.files.length > 0) {
    for (let i = 0; i < clipboardData.files.length; i++) {
      const file = clipboardData.files[i];
      if (file.type.startsWith("image/")) {
        files.push(file);
      }
    }
  }

  return files;
}

export async function readImagesFromSystemClipboard(): Promise<File[]> {
  if (!navigator.clipboard || typeof navigator.clipboard.read !== "function") {
    throw new Error("当前环境不支持读取剪贴板图片");
  }
  const items = await navigator.clipboard.read();
  const files: File[] = [];
  for (const item of items) {
    const imgType = item.types.find((t) => t.startsWith("image/"));
    if (!imgType) continue;
    const blob = await item.getType(imgType);
    const ext = mimeTypeToExt(imgType);
    files.push(
      new File([blob], `clipboard-${Date.now()}.${ext}`, { type: imgType })
    );
  }
  return files;
}

export function mimeTypeToExt(mimeType: string): string {
  const lower = mimeType.toLowerCase();
  if (lower.includes("jpeg") || lower.includes("jpg")) return "jpg";
  if (lower.includes("webp")) return "webp";
  if (lower.includes("gif")) return "gif";
  if (lower.includes("bmp")) return "bmp";
  if (lower.includes("svg")) return "svg";
  return "png";
}

export function formatByteSize(bytes?: number): string {
  if (bytes === undefined || !Number.isFinite(bytes) || bytes < 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function loadImageDimensions(
  blob: Blob
): Promise<{ width: number; height: number; img: HTMLImageElement }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        img,
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("无法解码图片"));
    };
    img.src = url;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((b) => resolve(b), mimeType, quality);
  });
}

async function compressImageBlob(
  blob: Blob,
  maxSide: number,
  quality: number
): Promise<{ blob: Blob; mimeType: string; width: number; height: number }> {
  const { width: origW, height: origH, img } = await loadImageDimensions(blob);
  const longest = Math.max(origW, origH);
  const scale = longest > maxSide ? maxSide / longest : 1;
  const targetW = Math.max(1, Math.round(origW * scale));
  const targetH = Math.max(1, Math.round(origH * scale));

  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return {
      blob,
      mimeType: blob.type || "image/png",
      width: origW,
      height: origH,
    };
  }
  ctx.drawImage(img, 0, 0, targetW, targetH);

  const webp = await canvasToBlob(canvas, "image/webp", quality);
  if (webp && webp.type === "image/webp") {
    return {
      blob: webp,
      mimeType: "image/webp",
      width: targetW,
      height: targetH,
    };
  }

  const jpeg = await canvasToBlob(canvas, "image/jpeg", quality);
  if (jpeg) {
    return {
      blob: jpeg,
      mimeType: "image/jpeg",
      width: targetW,
      height: targetH,
    };
  }

  return {
    blob,
    mimeType: blob.type || "image/png",
    width: origW,
    height: origH,
  };
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("读取图片 DataURL 失败"));
      }
    };
    reader.onerror = () => reject(new Error("读取图片 DataURL 失败"));
    reader.readAsDataURL(blob);
  });
}

function generateImageId(): string {
  const rand = Math.random().toString(36).slice(2, 6);
  return `img-${Date.now().toString(36)}-${rand}`;
}

export async function saveNoteImage(
  file: Blob,
  devmapFilePath: string | null
): Promise<NodeNoteImage> {
  const rawMime = file.type && file.type.startsWith("image/") ? file.type : "image/png";
  const isGif = rawMime.toLowerCase() === "image/gif";

  let origW = 0;
  let origH = 0;
  try {
    const dims = await loadImageDimensions(file);
    origW = dims.width;
    origH = dims.height;
  } catch {
    // Allow storing even if browser cannot decode dimensions
  }

  const id = generateImageId();
  const createdAt = new Date().toISOString();

  // Mode 1: Saved project -> write to .devmap-assets/ via Tauri
  if (devmapFilePath) {
    const canKeepOriginal =
      (isGif && file.size <= 3 * 1024 * 1024) ||
      (["image/png", "image/jpeg", "image/webp"].includes(rawMime.toLowerCase()) &&
        file.size <= 1024 * 1024 &&
        Math.max(origW, origH) <= 1920);

    let finalBlob: Blob = file;
    let finalMime = rawMime;
    let finalW = origW;
    let finalH = origH;

    if (!canKeepOriginal && origW > 0 && origH > 0) {
      const compressed = await compressImageBlob(file, 1920, 0.86);
      finalBlob = compressed.blob;
      finalMime = compressed.mimeType;
      finalW = compressed.width;
      finalH = compressed.height;
    }

    const ext = mimeTypeToExt(finalMime);
    const relativePath = `${NOTE_ASSETS_DIR}/${id}.${ext}`;
    const absPath = resolveNoteImageAbsPath(devmapFilePath, relativePath);

    if (absPath) {
      try {
        const buffer = await finalBlob.arrayBuffer();
        const bytes = Array.from(new Uint8Array(buffer));
        await invoke("write_binary_file", { path: absPath, data: bytes });
        const objectUrl = URL.createObjectURL(finalBlob);
        objectUrlCache.set(absPath, objectUrl);

        return {
          id,
          mimeType: finalMime,
          relativePath,
          ...(finalW > 0 ? { width: finalW } : {}),
          ...(finalH > 0 ? { height: finalH } : {}),
          sizeBytes: finalBlob.size,
          createdAt,
        };
      } catch (err) {
        console.warn("write_binary_file 失败，降级为内嵌 DataURL:", err);
      }
    }
  }

  // Mode 2: Unsaved draft or browser preview fallback -> compact embedded dataUrl
  let embedBlob: Blob = file;
  let embedMime = rawMime;
  let embedW = origW;
  let embedH = origH;

  const shouldCompact =
    !(isGif && file.size <= 256 * 1024) &&
    (Math.max(origW, origH) > 1280 || file.size > 120 * 1024);

  if (shouldCompact && origW > 0 && origH > 0) {
    const compressed = await compressImageBlob(file, 1280, 0.78);
    embedBlob = compressed.blob;
    embedMime = compressed.mimeType;
    embedW = compressed.width;
    embedH = compressed.height;
  }

  const dataUrl = await blobToDataUrl(embedBlob);
  return {
    id,
    mimeType: embedMime,
    dataUrl,
    ...(embedW > 0 ? { width: embedW } : {}),
    ...(embedH > 0 ? { height: embedH } : {}),
    sizeBytes: embedBlob.size,
    createdAt,
  };
}

function toBlobBytes(raw: unknown): Uint8Array<ArrayBuffer> {
  if (raw instanceof ArrayBuffer) {
    return new Uint8Array(raw.slice(0));
  }
  if (raw instanceof Uint8Array) {
    const copy = new Uint8Array(raw.byteLength);
    copy.set(raw);
    return copy;
  }
  if (Array.isArray(raw)) {
    return new Uint8Array(raw);
  }
  throw new Error("不支持的二进制响应格式");
}

function loadAssetObjectUrl(absPath: string, mimeType: string): Promise<string> {
  const cached = objectUrlCache.get(absPath);
  if (cached) return Promise.resolve(cached);

  const pending = inFlightLoads.get(absPath);
  if (pending) return pending;

  const task = invoke<ArrayBuffer | Uint8Array | number[]>("read_binary_file", {
    path: absPath,
  })
    .then((raw) => {
      const bytes = toBlobBytes(raw);
      const blob = new Blob([bytes], { type: mimeType || "image/png" });
      const url = URL.createObjectURL(blob);
      objectUrlCache.set(absPath, url);
      return url;
    })
    .finally(() => {
      inFlightLoads.delete(absPath);
    });

  inFlightLoads.set(absPath, task);
  return task;
}

export function useResolvedNoteImageSrc(
  image: NodeNoteImage,
  devmapFilePath: string | null
): { src: string | null; loading: boolean; error: boolean } {
  const directSrc = image.dataUrl ?? null;
  const absPath = directSrc
    ? null
    : resolveNoteImageAbsPath(devmapFilePath, image.relativePath);
  const cachedSrc = absPath ? objectUrlCache.get(absPath) ?? null : null;

  const [state, setState] = useState<{
    src: string | null;
    loading: boolean;
    error: boolean;
  }>(() => {
    if (directSrc) return { src: directSrc, loading: false, error: false };
    if (cachedSrc) return { src: cachedSrc, loading: false, error: false };
    if (absPath) return { src: null, loading: true, error: false };
    return { src: null, loading: false, error: true };
  });

  useEffect(() => {
    if (directSrc) {
      setState({ src: directSrc, loading: false, error: false });
      return;
    }
    if (!absPath) {
      setState({ src: null, loading: false, error: true });
      return;
    }
    const hit = objectUrlCache.get(absPath);
    if (hit) {
      setState({ src: hit, loading: false, error: false });
      return;
    }

    let cancelled = false;
    setState({ src: null, loading: true, error: false });
    loadAssetObjectUrl(absPath, image.mimeType)
      .then((url) => {
        if (!cancelled) {
          setState({ src: url, loading: false, error: false });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setState({ src: null, loading: false, error: true });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [directSrc, absPath, image.mimeType]);

  return state;
}

export async function copyImageUrlToClipboard(src: string): Promise<void> {
  if (!navigator.clipboard || typeof ClipboardItem === "undefined") {
    throw new Error("当前环境不支持复制图片到剪贴板");
  }
  const res = await fetch(src);
  const blob = await res.blob();
  const { width, height, img } = await loadImageDimensions(blob);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, width);
  canvas.height = Math.max(1, height);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 初始化失败");
  ctx.drawImage(img, 0, 0);
  const pngBlob = await canvasToBlob(canvas, "image/png", 1);
  if (!pngBlob) throw new Error("图片转 PNG 失败");
  await navigator.clipboard.write([new ClipboardItem({ "image/png": pngBlob })]);
}
