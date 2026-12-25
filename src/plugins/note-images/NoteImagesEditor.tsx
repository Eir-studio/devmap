import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ClipboardEvent as ReactClipboardEvent,
  type DragEvent as ReactDragEvent,
} from "react";
import {
  ClipboardPaste,
  ImagePlus,
  ImageOff,
  Loader2,
  Maximize2,
  Trash2,
} from "lucide-react";
import type { ModuleFlowNode } from "../../types/devmap";
import type { DevMapPluginHost } from "../types";
import { DEVMAP_CLIPBOARD_MAGIC } from "../../utils/nodeClipboard";
import {
  extractImageFilesFromClipboard,
  readImagesFromSystemClipboard,
  saveNoteImage,
  useResolvedNoteImageSrc,
} from "./imageStorage";
import { NoteImageLightbox } from "./NoteImageLightbox";
import type { NodeNoteImage } from "./types";

const handledPasteEvents = new WeakSet<Event>();

type ThumbnailCardProps = {
  image: NodeNoteImage;
  filePath: string | null;
  single: boolean;
  onOpen: () => void;
  onDelete: () => void;
};

function NoteImageThumbCard({
  image,
  filePath,
  single,
  onOpen,
  onDelete,
}: ThumbnailCardProps) {
  const { src, loading, error } = useResolvedNoteImageSrc(image, filePath);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen();
        }
      }}
      className={`group relative overflow-hidden rounded-lg border border-slate-200 bg-slate-100 transition hover:border-indigo-400 dark:border-[#252D42] dark:bg-[#0D1018] dark:hover:border-indigo-400 ${
        single ? "h-32 w-full" : "h-24 w-full"
      }`}
    >
      {loading ? (
        <div className="flex h-full w-full items-center justify-center text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin" />
        </div>
      ) : error || !src ? (
        <div className="flex h-full w-full flex-col items-center justify-center gap-1 px-2 text-center text-[10px] text-slate-400">
          <ImageOff className="h-4 w-4 text-rose-400" />
          <span className="truncate max-w-full">图片缺失</span>
        </div>
      ) : (
        <img
          src={src}
          alt={image.caption || "备注图片"}
          className="h-full w-full object-cover transition duration-200 group-hover:scale-[1.03]"
        />
      )}

      {/* Hover Overlay Actions */}
      <div className="pointer-events-none absolute inset-0 bg-slate-950/0 transition group-hover:bg-slate-950/25" />
      <div className="absolute top-1.5 right-1.5 flex items-center gap-1 opacity-0 transition group-hover:opacity-100">
        <span
          title="点击放大预览"
          className="rounded-md bg-slate-950/65 p-1 text-white backdrop-blur-sm"
        >
          <Maximize2 className="h-3 w-3" />
        </span>
        <button
          type="button"
          title="移除图片"
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          className="rounded-md bg-slate-950/65 p-1 text-rose-300 backdrop-blur-sm transition hover:bg-rose-600 hover:text-white"
        >
          <Trash2 className="h-3 w-3" />
        </button>
      </div>

      {image.caption && (
        <div className="absolute inset-x-0 bottom-0 truncate bg-slate-950/65 px-2 py-0.5 text-[10px] text-slate-100 backdrop-blur-sm">
          {image.caption}
        </div>
      )}
    </div>
  );
}

type NoteImagesEditorProps = {
  host: DevMapPluginHost;
  node: ModuleFlowNode;
};

export function NoteImagesEditor({ host, node }: NoteImagesEditorProps) {
  const images = node.data.noteImages ?? [];
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [savingCount, setSavingCount] = useState(0);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const latestNodeRef = useRef(node);
  latestNodeRef.current = node;

  const latestHostRef = useRef(host);
  latestHostRef.current = host;

  const queueRef = useRef<Promise<void>>(Promise.resolve());

  // Reset lightbox when switching to a different node
  useEffect(() => {
    setLightboxIndex(null);
  }, [node.id]);

  const enqueueIngestImages = useCallback((files: File[]) => {
    if (files.length === 0) return;
    const targetNodeId = latestNodeRef.current.id;
    setSavingCount((c) => c + files.length);

    queueRef.current = queueRef.current.then(async () => {
      const added: NodeNoteImage[] = [];
      let failed = 0;

      for (const file of files) {
        try {
          const item = await saveNoteImage(file, latestHostRef.current.filePath);
          added.push(item);
        } catch {
          failed += 1;
        } finally {
          setSavingCount((c) => Math.max(0, c - 1));
        }
      }

      if (added.length > 0 && latestHostRef.current.updateNode) {
        const currentNode =
          latestNodeRef.current.id === targetNodeId
            ? latestNodeRef.current
            : latestHostRef.current.nodes.find((n) => n.id === targetNodeId);
        const existing = currentNode?.data.noteImages ?? [];
        latestHostRef.current.updateNode(targetNodeId, {
          noteImages: [...existing, ...added],
        });
        latestHostRef.current.showToast(
          added.length === 1
            ? "已插入 1 张备注图片"
            : `已插入 ${added.length} 张备注图片`
        );
      }
      if (failed > 0) {
        latestHostRef.current.showToast(`有 ${failed} 张图片保存失败`);
      }
    });
  }, []);

  const handleTextareaPaste = (e: ReactClipboardEvent<HTMLTextAreaElement>) => {
    const imgFiles = extractImageFilesFromClipboard(e.clipboardData);
    if (imgFiles.length === 0) return;

    handledPasteEvents.add(e.nativeEvent);
    const text = e.clipboardData?.getData("text/plain") ?? "";
    if (!text.trim()) {
      e.preventDefault();
    }
    enqueueIngestImages(imgFiles);
  };

  // Allow pasting an image anywhere while the inspector is open (not focused on another input)
  useEffect(() => {
    const onWindowPaste = (e: ClipboardEvent) => {
      if (handledPasteEvents.has(e)) return;
      const target = e.target as HTMLElement | null;
      const isEditingText =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);
      if (isEditingText) return;

      const text = e.clipboardData?.getData("text/plain") ?? "";
      if (text.includes(`"type":"${DEVMAP_CLIPBOARD_MAGIC}"`) || text.includes(`"type": "${DEVMAP_CLIPBOARD_MAGIC}"`)) {
        return;
      }

      const imgFiles = extractImageFilesFromClipboard(e.clipboardData);
      if (imgFiles.length === 0) return;

      handledPasteEvents.add(e);
      e.preventDefault();
      enqueueIngestImages(imgFiles);
    };

    window.addEventListener("paste", onWindowPaste);
    return () => window.removeEventListener("paste", onWindowPaste);
  }, [enqueueIngestImages]);

  const handlePasteButton = async () => {
    try {
      const files = await readImagesFromSystemClipboard();
      if (files.length === 0) {
        host.showToast("剪贴板里没有检测到图片");
        return;
      }
      enqueueIngestImages(files);
    } catch (err) {
      host.showToast(`读取剪贴板失败：${String(err)}`);
    }
  };

  const handlePickFiles = () => {
    fileInputRef.current?.click();
  };

  const handleDragOver = (e: ReactDragEvent<HTMLDivElement>) => {
    if (e.dataTransfer?.types?.includes("Files")) {
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
      if (!dragging) setDragging(true);
    }
  };

  const handleDragLeave = (e: ReactDragEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setDragging(false);
    }
  };

  const handleDrop = (e: ReactDragEvent<HTMLDivElement>) => {
    setDragging(false);
    const dropped = Array.from(e.dataTransfer?.files ?? []).filter((f) =>
      f.type.startsWith("image/")
    );
    if (dropped.length === 0) return;
    e.preventDefault();
    e.stopPropagation();
    enqueueIngestImages(dropped);
  };

  const handleDeleteImage = (imageId: string) => {
    const next = images.filter((img) => img.id !== imageId);
    host.updateNode?.(node.id, { noteImages: next });
    if (lightboxIndex !== null) {
      if (next.length === 0) {
        setLightboxIndex(null);
      } else if (lightboxIndex >= next.length) {
        setLightboxIndex(next.length - 1);
      }
    }
    host.showToast("已移除图片（支持 Ctrl+Z 撤销）");
  };

  const handleUpdateCaption = (imageId: string, caption: string) => {
    const next = images.map((img) => {
      if (img.id !== imageId) return img;
      const updated: NodeNoteImage = { ...img };
      if (caption) {
        updated.caption = caption;
      } else {
        delete updated.caption;
      }
      return updated;
    });
    host.updateNode?.(node.id, { noteImages: next });
  };

  return (
    <div
      data-note-image-paste-zone="true"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="relative"
    >
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <label className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
          <span>说明</span>
          {images.length > 0 && (
            <span className="rounded-full bg-indigo-500/12 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300">
              {images.length} 图
            </span>
          )}
        </label>

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            title="从剪贴板粘贴图片"
            onClick={() => void handlePasteButton()}
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-slate-500 transition hover:bg-slate-100 hover:text-indigo-600 dark:text-slate-400 dark:hover:bg-white/8 dark:hover:text-indigo-300"
          >
            <ClipboardPaste className="h-3 w-3" />
            贴图
          </button>
          <button
            type="button"
            title="选择本地图片插入备注"
            onClick={handlePickFiles}
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-slate-500 transition hover:bg-slate-100 hover:text-indigo-600 dark:text-slate-400 dark:hover:bg-white/8 dark:hover:text-indigo-300"
          >
            <ImagePlus className="h-3 w-3" />
            选图
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = "";
              enqueueIngestImages(files);
            }}
          />
        </div>
      </div>

      <textarea
        rows={3}
        placeholder="写下目标、思路或验收标准（支持 Ctrl+V 贴图或拖入图片）..."
        value={node.data.description}
        onChange={(e) =>
          host.updateNode?.(node.id, { description: e.target.value })
        }
        onPaste={handleTextareaPaste}
        className="w-full resize-none rounded-lg border border-slate-200/80 bg-slate-50/60 px-3 py-2 text-xs leading-relaxed text-slate-800 placeholder-slate-400 outline-none transition focus:border-indigo-400 focus:bg-white dark:border-[#23293B] dark:bg-white/[0.03] dark:text-slate-200 dark:placeholder-slate-500 dark:focus:border-indigo-400/70"
      />

      {/* Image thumbnails */}
      {(images.length > 0 || savingCount > 0) && (
        <div
          className={`mt-2 grid gap-2 ${
            images.length === 1 && savingCount === 0
              ? "grid-cols-1"
              : "grid-cols-2"
          }`}
        >
          {images.map((img, idx) => (
            <NoteImageThumbCard
              key={img.id}
              image={img}
              filePath={host.filePath}
              single={images.length === 1 && savingCount === 0}
              onOpen={() => setLightboxIndex(idx)}
              onDelete={() => handleDeleteImage(img.id)}
            />
          ))}

          {savingCount > 0 && (
            <div
              className={`flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-indigo-400/50 bg-indigo-50/50 text-[11px] text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-300 ${
                images.length === 0 ? "col-span-2 h-16" : "h-24"
              }`}
            >
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              保存中 ({savingCount})...
            </div>
          )}
        </div>
      )}

      {/* Drag & drop overlay */}
      {dragging && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-xl border-2 border-dashed border-indigo-500 bg-indigo-500/12 backdrop-blur-[1px]">
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white shadow-lg">
            <ImagePlus className="h-3.5 w-3.5" />
            松开以插入图片到备注
          </span>
        </div>
      )}

      {lightboxIndex !== null && images[lightboxIndex] && (
        <NoteImageLightbox
          images={images}
          activeIndex={lightboxIndex}
          filePath={host.filePath}
          onChangeIndex={setLightboxIndex}
          onUpdateCaption={handleUpdateCaption}
          onDeleteImage={handleDeleteImage}
          onClose={() => setLightboxIndex(null)}
          showToast={host.showToast}
        />
      )}
    </div>
  );
}
