import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { invoke } from "@tauri-apps/api/core";
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Check,
  ExternalLink,
  FolderSearch,
  ImageOff,
  Loader2,
  Trash2,
  X,
} from "lucide-react";
import type { NodeNoteImage } from "./types";
import {
  copyImageUrlToClipboard,
  formatByteSize,
  resolveNoteImageAbsPath,
  useResolvedNoteImageSrc,
} from "./imageStorage";

type NoteImageLightboxProps = {
  images: NodeNoteImage[];
  activeIndex: number;
  filePath: string | null;
  onChangeIndex: (index: number) => void;
  onUpdateCaption: (imageId: string, caption: string) => void;
  onDeleteImage: (imageId: string) => void;
  onClose: () => void;
  showToast: (message: string) => void;
};

export function NoteImageLightbox({
  images,
  activeIndex,
  filePath,
  onChangeIndex,
  onUpdateCaption,
  onDeleteImage,
  onClose,
  showToast,
}: NoteImageLightboxProps) {
  const image = images[activeIndex];
  const [captionDraft, setCaptionDraft] = useState(image?.caption ?? "");
  const [copied, setCopied] = useState(false);

  const { src, loading, error } = useResolvedNoteImageSrc(image, filePath);
  const absPath = resolveNoteImageAbsPath(filePath, image?.relativePath);

  useEffect(() => {
    setCaptionDraft(image?.caption ?? "");
    setCopied(false);
  }, [image?.id, image?.caption]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);

      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (inInput || images.length <= 1) return;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        onChangeIndex((activeIndex - 1 + images.length) % images.length);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        onChangeIndex((activeIndex + 1) % images.length);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeIndex, images.length, onChangeIndex, onClose]);

  if (!image) return null;

  const commitCaption = () => {
    const trimmed = captionDraft.trim();
    if (trimmed !== (image.caption ?? "")) {
      onUpdateCaption(image.id, trimmed);
    }
  };

  const handleCopy = async () => {
    if (!src) return;
    try {
      await copyImageUrlToClipboard(src);
      setCopied(true);
      showToast("已复制图片到剪贴板");
      setTimeout(() => setCopied(false), 1800);
    } catch (err) {
      showToast(`复制图片失败：${String(err)}`);
    }
  };

  const handleOpenLocal = async () => {
    if (!absPath) return;
    try {
      await invoke("open_local_path", { path: absPath });
    } catch (err) {
      showToast(`打开本地图片失败：${String(err)}`);
    }
  };

  const handleRevealLocal = async () => {
    if (!absPath) return;
    try {
      await invoke("reveal_in_explorer", { path: absPath });
    } catch (err) {
      showToast(`定位图片失败：${String(err)}`);
    }
  };

  const isLocalAsset = Boolean(image.relativePath);
  const sizeLabel = formatByteSize(image.sizeBytes);
  const dimLabel =
    image.width && image.height ? `${image.width} × ${image.height}` : "";

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex flex-col bg-slate-950/88 backdrop-blur-md"
      onClick={onClose}
    >
      {/* Top Toolbar */}
      <div
        className="flex items-center justify-between gap-3 border-b border-white/10 bg-slate-950/60 px-5 py-3 text-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-md bg-white/10 px-2 py-0.5 font-mono font-semibold text-white">
            {activeIndex + 1} / {images.length}
          </span>
          {dimLabel && <span className="text-slate-300">{dimLabel}</span>}
          {sizeLabel && <span className="text-slate-400">{sizeLabel}</span>}
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
              isLocalAsset
                ? "bg-emerald-500/20 text-emerald-300"
                : "bg-amber-500/20 text-amber-300"
            }`}
          >
            {isLocalAsset ? "本地 .devmap-assets" : "内嵌草图"}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={!src}
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-medium text-white transition hover:bg-white/20 disabled:opacity-40"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" />
                已复制
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                复制图片
              </>
            )}
          </button>

          {absPath && (
            <>
              <button
                type="button"
                title="使用系统查看器打开"
                onClick={() => void handleOpenLocal()}
                className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-white/20"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                本地查看
              </button>
              <button
                type="button"
                title="在文件夹中定位"
                onClick={() => void handleRevealLocal()}
                className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-white/20"
              >
                <FolderSearch className="h-3.5 w-3.5" />
                定位
              </button>
            </>
          )}

          <button
            type="button"
            title="从节点备注中移除此图片（支持 Ctrl+Z 撤销）"
            onClick={() => onDeleteImage(image.id)}
            className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/15 px-2.5 py-1.5 text-xs font-medium text-rose-300 transition hover:bg-rose-500/30"
          >
            <Trash2 className="h-3.5 w-3.5" />
            移除
          </button>

          <button
            type="button"
            title="关闭预览 (Esc)"
            onClick={onClose}
            className="ml-1 rounded-lg p-1.5 text-slate-300 transition hover:bg-white/15 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Main Image Viewport */}
      <div className="relative flex min-h-0 flex-1 items-center justify-center p-6">
        {images.length > 1 && (
          <button
            type="button"
            title="上一张 (←)"
            onClick={(e) => {
              e.stopPropagation();
              onChangeIndex((activeIndex - 1 + images.length) % images.length);
            }}
            className="absolute left-5 z-10 rounded-full bg-black/50 p-2.5 text-white transition hover:bg-black/80"
          >
            <ChevronLeft className="h-6 w-6" />
          </button>
        )}

        <div
          className="flex max-h-full max-w-full items-center justify-center"
          onClick={(e) => e.stopPropagation()}
        >
          {loading ? (
            <div className="flex flex-col items-center gap-2 text-slate-300">
              <Loader2 className="h-7 w-7 animate-spin text-indigo-400" />
              <span className="text-xs">正在加载图片...</span>
            </div>
          ) : error || !src ? (
            <div className="flex flex-col items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-6 py-8 text-slate-300">
              <ImageOff className="h-8 w-8 text-rose-400" />
              <span className="text-sm font-medium">无法加载图片文件</span>
              {image.relativePath && (
                <span className="font-mono text-[11px] text-slate-400">
                  {image.relativePath}
                </span>
              )}
            </div>
          ) : (
            <img
              src={src}
              alt={image.caption || "节点备注图片"}
              className="max-h-[calc(100vh-170px)] max-w-[calc(100vw-120px)] rounded-xl object-contain shadow-2xl"
            />
          )}
        </div>

        {images.length > 1 && (
          <button
            type="button"
            title="下一张 (→)"
            onClick={(e) => {
              e.stopPropagation();
              onChangeIndex((activeIndex + 1) % images.length);
            }}
            className="absolute right-5 z-10 rounded-full bg-black/50 p-2.5 text-white transition hover:bg-black/80"
          >
            <ChevronRight className="h-6 w-6" />
          </button>
        )}
      </div>

      {/* Bottom Caption Editor */}
      <div
        className="flex justify-center border-t border-white/10 bg-slate-950/60 px-5 py-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex w-full max-w-xl items-center gap-2">
          <span className="shrink-0 text-xs text-slate-400">图片说明：</span>
          <input
            value={captionDraft}
            placeholder="可选：为这张截图补充说明，回车或失焦保存..."
            onChange={(e) => setCaptionDraft(e.target.value)}
            onBlur={commitCaption}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                commitCaption();
                (e.target as HTMLInputElement).blur();
              }
            }}
            className="flex-1 rounded-lg border border-white/15 bg-white/10 px-3 py-1.5 text-xs text-white placeholder-slate-400 outline-none focus:border-indigo-400"
          />
        </div>
      </div>
    </div>,
    document.body
  );
}
