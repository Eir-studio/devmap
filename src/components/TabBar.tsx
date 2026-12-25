import { Compass, Plus, X, FileJson } from "lucide-react";

export type TabSummary = {
  id: string;
  projectName: string;
  filePath: string | null;
  isDirty: boolean;
};

export type BuildInfo = {
  version: string;
  buildTime: string;
  distHash: string;
  distEntry: string;
  exePath: string;
  profile: string;
};

type TabBarProps = {
  tabs: TabSummary[];
  activeTabId: string;
  onSelectTab: (tabId: string) => void;
  onCloseTab: (tabId: string) => void;
  onNewTab: () => void;
  buildInfo?: BuildInfo | null;
  onRevealExe?: () => void;
};

function formatCompactBuildTime(buildTime: string): string {
  const match = buildTime.match(/(\d{2}:\d{2})/);
  return match ? match[1] : "";
}

export function TabBar({
  tabs,
  activeTabId,
  onSelectTab,
  onCloseTab,
  onNewTab,
  buildInfo,
  onRevealExe,
}: TabBarProps) {
  const compactTime = buildInfo ? formatCompactBuildTime(buildInfo.buildTime) : "";
  const shortHash = buildInfo ? buildInfo.distHash.slice(0, 6) : "";
  const isRelease = buildInfo?.profile === "release";
  const buildTooltip = buildInfo
    ? [
        `DevMap v${buildInfo.version} (${buildInfo.profile})`,
        `构建时间：${buildInfo.buildTime}`,
        `前端入口：${buildInfo.distEntry}`,
        `资源指纹：${buildInfo.distHash}`,
        `程序路径：${buildInfo.exePath}`,
        "点击在资源管理器中定位当前运行程序",
      ].join("\n")
    : "";
  return (
    <div className="flex h-10 shrink-0 items-end gap-1 overflow-x-auto border-b border-slate-200 bg-slate-100/90 px-2 pt-1.5 select-none dark:border-[#1E2436] dark:bg-[#080A0F]">
      {tabs.map((tab) => {
        const isActive = tab.id === activeTabId;
        return (
          <div
            key={tab.id}
            onClick={() => onSelectTab(tab.id)}
            title={
              tab.filePath
                ? `${tab.projectName}\n${tab.filePath}`
                : `${tab.projectName}（未绑定本地文件 · 仅暂存于软件会话）`
            }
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

      {buildInfo && (
        <button
          type="button"
          title={buildTooltip}
          onClick={() => onRevealExe?.()}
          className="mr-1 mb-1 ml-auto inline-flex h-6 shrink-0 items-center gap-1.5 rounded-md border border-slate-200/80 bg-white/70 px-2 font-mono text-[10px] text-slate-500 transition hover:border-indigo-400/50 hover:text-slate-800 dark:border-[#23293B] dark:bg-[#0E121B]/80 dark:text-slate-400 dark:hover:border-indigo-500/40 dark:hover:text-slate-200"
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              isRelease
                ? "bg-emerald-500 dark:bg-emerald-400"
                : "bg-amber-500 dark:bg-amber-400"
            }`}
          />
          <span>v{buildInfo.version}</span>
          {shortHash && <span className="opacity-75">#{shortHash}</span>}
          {compactTime && <span className="opacity-65">{compactTime}</span>}
        </button>
      )}
    </div>
  );
}
