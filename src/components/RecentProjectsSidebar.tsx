import { FileJson, FolderPlus, Trash2, X, Clock } from "lucide-react";
import { sameFilePath } from "../utils/pathUtils";

export type RecentProject = {
  name: string;
  path: string;
  lastOpenedAt: string;
};

type RecentProjectsSidebarProps = {
  recentProjects: RecentProject[];
  currentFilePath: string | null;
  onSelectProject: (path: string) => void;
  onRemoveProject: (path: string) => void;
  onNewProject: () => void;
  onClose: () => void;
};

export function RecentProjectsSidebar({
  recentProjects,
  currentFilePath,
  onSelectProject,
  onRemoveProject,
  onNewProject,
  onClose,
}: RecentProjectsSidebarProps) {
  return (
    <aside className="absolute top-[68px] left-4 bottom-[68px] z-20 flex w-[280px] flex-col overflow-hidden rounded-2xl border border-slate-200/85 bg-white/92 shadow-[0_12px_36px_rgba(15,23,42,0.1)] backdrop-blur-xl dark:border-[#23293B] dark:bg-[#121621]/92 dark:shadow-[0_16px_42px_rgba(0,0,0,0.5)]">
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-[#23293B]">
        <div className="flex items-center gap-2">
          <Clock className="h-3.5 w-3.5 text-indigo-500 dark:text-indigo-400" />
          <span className="text-xs font-semibold tracking-wide text-slate-800 dark:text-slate-200">
            最近打开的项目
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="p-3">
        <button
          type="button"
          onClick={onNewProject}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-indigo-400/60 bg-indigo-50 px-3 py-2 text-xs font-medium text-indigo-600 transition hover:bg-indigo-100 dark:border-indigo-500/40 dark:bg-indigo-500/10 dark:text-indigo-300 dark:hover:bg-indigo-500/20"
        >
          <FolderPlus className="h-3.5 w-3.5" />
          新建空白项目蓝图
        </button>
      </div>

      <div className="flex-1 space-y-1.5 overflow-y-auto px-3 pb-3">
        {recentProjects.length === 0 ? (
          <div className="rounded-xl border border-slate-200/80 bg-slate-50 p-4 text-center text-xs leading-relaxed text-slate-500 dark:border-[#202638] dark:bg-[#0D1018] dark:text-slate-400">
            还没有保存过项目。
            <br />
            点击右上角「保存」或「打开」后，项目会自动出现在这里。
          </div>
        ) : (
          recentProjects.map((proj) => {
            const active = sameFilePath(proj.path, currentFilePath);
            return (
              <div
                key={proj.path}
                onClick={() => onSelectProject(proj.path)}
                className={`group flex cursor-pointer items-start gap-2.5 rounded-xl border p-2.5 transition ${
                  active
                    ? "border-indigo-500 bg-indigo-50/80 dark:border-indigo-500/70 dark:bg-indigo-500/15"
                    : "border-transparent bg-slate-50/80 hover:border-slate-200 hover:bg-slate-100/80 dark:bg-[#0D1018]/80 dark:hover:border-[#2B344D] dark:hover:bg-[#151B2B]"
                }`}
              >
                <FileJson
                  className={`mt-0.5 h-4 w-4 shrink-0 ${
                    active
                      ? "text-indigo-500 dark:text-indigo-400"
                      : "text-slate-400 dark:text-slate-500"
                  }`}
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                    {proj.name}
                  </div>
                  <div
                    title={proj.path}
                    className="mt-0.5 truncate text-[10px] text-slate-500 dark:text-slate-400"
                  >
                    {proj.path}
                  </div>
                </div>
                <button
                  type="button"
                  title="从最近列表移除"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemoveProject(proj.path);
                  }}
                  className="rounded-md p-1 text-slate-400 opacity-0 transition hover:bg-rose-500/15 hover:text-rose-500 group-hover:opacity-100"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
