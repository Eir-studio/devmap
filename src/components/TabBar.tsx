import { Compass, Plus, X, FileJson } from "lucide-react";

export type TabSummary = {
  id: string;
  projectName: string;
  filePath: string | null;
  isDirty: boolean;
};

type TabBarProps = {
  tabs: TabSummary[];
  activeTabId: string;
  onSelectTab: (tabId: string) => void;
  onCloseTab: (tabId: string) => void;
  onNewTab: () => void;
};

export function TabBar({
  tabs,
  activeTabId,
  onSelectTab,
  onCloseTab,
  onNewTab,
}: TabBarProps) {
  return (
    <div className="flex h-10 shrink-0 items-end gap-1 overflow-x-auto border-b border-slate-200 bg-slate-100/90 px-2 pt-1.5 select-none dark:border-[#1E2436] dark:bg-[#080A0F]">
      {tabs.map((tab) => {
        const isActive = tab.id === activeTabId;
        return (
          <div
            key={tab.id}
            onClick={() => onSelectTab(tab.id)}
            title={tab.filePath || tab.projectName}
            className={`group relative flex h-8 max-w-[210px] min-w-[120px] cursor-pointer items-center gap-2 rounded-t-lg border-x border-t px-3 text-xs transition ${
              isActive
                ? "border-slate-200 bg-[#F6F8FC] font-semibold text-slate-800 shadow-[0_-1px_6px_rgba(15,23,42,0.04)] dark:border-[#23293B] dark:bg-[#0B0D12] dark:text-slate-100"
                : "border-transparent bg-transparent font-medium text-slate-500 hover:bg-slate-200/70 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-slate-200"
            }`}
          >
            {/* Active top accent line */}
            {isActive && (
              <span className="pointer-events-none absolute top-0 right-2 left-2 h-[2px] rounded-full bg-indigo-500 dark:bg-indigo-400" />
            )}

            {tab.filePath ? (
              <FileJson
                className={`h-3.5 w-3.5 shrink-0 ${
                  isActive
                    ? "text-indigo-500 dark:text-indigo-400"
                    : "text-slate-400 dark:text-slate-500"
                }`}
              />
            ) : (
              <Compass
                className={`h-3.5 w-3.5 shrink-0 ${
                  isActive
                    ? "text-indigo-500 dark:text-indigo-400"
                    : "text-slate-400 dark:text-slate-500"
                }`}
              />
            )}

            <span className="flex-1 truncate">{tab.projectName}</span>

            {tab.isDirty && (
              <span
                title="有未保存的更改"
                className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500"
              />
            )}

            <button
              type="button"
              title="关闭标签页"
              onClick={(e) => {
                e.stopPropagation();
                onCloseTab(tab.id);
              }}
              className={`rounded p-0.5 text-slate-400 transition hover:bg-slate-300/60 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white ${
                isActive ? "opacity-80 hover:opacity-100" : "opacity-0 group-hover:opacity-100"
              }`}
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        );
      })}

      <button
        type="button"
        title="新建项目标签页"
        onClick={onNewTab}
        className="mb-1 ml-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-200/80 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white"
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
