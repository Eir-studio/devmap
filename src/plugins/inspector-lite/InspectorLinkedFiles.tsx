import { useEffect, useState } from "react";
import {
  ChevronRight,
  ExternalLink,
  FilePlus,
  FolderPlus,
  FolderSearch,
  Paperclip,
  X,
} from "lucide-react";
import { open } from "@tauri-apps/plugin-dialog";
import { invoke } from "@tauri-apps/api/core";

type InspectorLinkedFilesProps = {
  linkedFiles: string[];
  nodeId: string;
  onChangeFiles: (files: string[]) => void;
};

function getBaseName(fullPath: string): string {
  const parts = fullPath.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] || fullPath;
}

export function InspectorLinkedFiles({
  linkedFiles,
  nodeId,
  onChangeFiles,
}: InspectorLinkedFilesProps) {
  const [expanded, setExpanded] = useState(linkedFiles.length > 0);

  useEffect(() => {
    setExpanded(linkedFiles.length > 0);
    // Reset default expand state only when switching nodes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodeId]);

  const handleLinkFiles = async (directory: boolean) => {
    const picked = await open({
      title: directory ? "选择要关联的项目文件夹" : "选择要关联的代码或文档文件",
      directory,
      multiple: !directory,
    });
    if (!picked) return;
    const incoming = Array.isArray(picked) ? picked : [picked];
    const merged = Array.from(new Set([...linkedFiles, ...incoming]));
    onChangeFiles(merged);
    setExpanded(true);
  };

  const handleRemoveFile = (targetPath: string) => {
    onChangeFiles(linkedFiles.filter((p) => p !== targetPath));
  };

  const handleOpenPath = async (targetPath: string) => {
    try {
      await invoke("open_local_path", { path: targetPath });
    } catch (err) {
      console.error("打开文件失败:", err);
    }
  };

  const handleRevealPath = async (targetPath: string) => {
    try {
      await invoke("reveal_in_explorer", { path: targetPath });
    } catch (err) {
      console.error("定位文件失败:", err);
    }
  };

  return (
    <div className="border-t border-slate-100 pt-3 dark:border-[#1E2436]">
      <div className="flex h-8 items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex min-w-0 items-center gap-1.5 rounded-lg py-1 pr-1.5 text-left text-xs font-medium text-slate-600 transition hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
        >
          <ChevronRight
            className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-150 ${
              expanded ? "rotate-90" : ""
            }`}
          />
          <Paperclip className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          <span className="truncate">关联文件</span>
          {linkedFiles.length > 0 && (
            <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-slate-500 dark:bg-white/8 dark:text-slate-300">
              {linkedFiles.length}
            </span>
          )}
        </button>

        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            title="关联文件"
            onClick={() => void handleLinkFiles(false)}
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] text-slate-500 transition hover:bg-slate-100 hover:text-indigo-600 dark:text-slate-400 dark:hover:bg-white/8 dark:hover:text-indigo-300"
          >
            <FilePlus className="h-3 w-3" />
            <span>文件</span>
          </button>
          <button
            type="button"
            title="关联文件夹"
            onClick={() => void handleLinkFiles(true)}
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] text-slate-500 transition hover:bg-slate-100 hover:text-indigo-600 dark:text-slate-400 dark:hover:bg-white/8 dark:hover:text-indigo-300"
          >
            <FolderPlus className="h-3 w-3" />
            <span>文件夹</span>
          </button>
        </div>
      </div>

      {expanded && (
        <div className="mt-1.5">
          {linkedFiles.length === 0 ? (
            <p className="px-2 py-1 text-[11px] text-slate-400 dark:text-slate-500">
              暂未关联代码或文档，点击右上角添加
            </p>
          ) : (
            <div className="space-y-0.5">
              {linkedFiles.map((filePath) => (
                <div
                  key={filePath}
                  className="group flex h-8 items-center gap-1 rounded-lg px-2 transition hover:bg-slate-100/80 dark:hover:bg-white/[0.04]"
                >
                  <button
                    type="button"
                    title={filePath}
                    onClick={() => void handleOpenPath(filePath)}
                    className="min-w-0 flex-1 truncate text-left text-xs text-slate-700 transition hover:text-indigo-600 hover:underline dark:text-slate-200 dark:hover:text-indigo-300"
                  >
                    {getBaseName(filePath)}
                  </button>
                  <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
                    <button
                      type="button"
                      title="直接打开"
                      onClick={() => void handleOpenPath(filePath)}
                      className="rounded p-1 text-slate-400 transition hover:bg-slate-200/70 hover:text-indigo-600 dark:hover:bg-white/10 dark:hover:text-indigo-300"
                    >
                      <ExternalLink className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      title="在文件夹中定位"
                      onClick={() => void handleRevealPath(filePath)}
                      className="rounded p-1 text-slate-400 transition hover:bg-slate-200/70 hover:text-indigo-600 dark:hover:bg-white/10 dark:hover:text-indigo-300"
                    >
                      <FolderSearch className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      title="取消关联"
                      onClick={() => handleRemoveFile(filePath)}
                      className="rounded p-1 text-slate-400 transition hover:bg-rose-500/15 hover:text-rose-500 dark:hover:text-rose-400"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
