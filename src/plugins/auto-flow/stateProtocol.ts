import { invoke } from "@tauri-apps/api/core";
import { getDirName, getFileName, joinWinPath } from "../../utils/pathUtils";
import type {
  AutoFlowOptions,
  AutoFlowStateFile,
  AutoFlowStepRecord,
} from "./types";

export function getAutoFlowStatePath(mapFilePath: string): string {
  const dir = getDirName(mapFilePath);
  const fileName = getFileName(mapFilePath);
  const lower = fileName.toLowerCase();

  let stateFileName = ".devmap-autoflow.json";
  if (lower !== "devmap.json") {
    let stem = fileName;
    if (lower.endsWith(".devmap.json")) {
      stem = fileName.slice(0, -".devmap.json".length);
    } else if (lower.endsWith(".json")) {
      stem = fileName.slice(0, -".json".length);
    }
    stateFileName = `.${stem || "devmap"}.autoflow.json`;
  }

  return dir ? joinWinPath(dir, stateFileName) : stateFileName;
}

export function createInitialAutoFlowState(params: {
  mapFilePath: string;
  projectName: string;
  options: AutoFlowOptions;
  steps: AutoFlowStepRecord[];
}): AutoFlowStateFile {
  const now = new Date().toISOString();
  const runId = `af-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const pendingCount = params.steps.filter((s) => s.status === "pending").length;
  const doneCount = params.steps.filter((s) => s.status === "done").length;

  return {
    schemaVersion: "1.0",
    runId,
    createdAt: now,
    updatedAt: now,
    mapFilePath: params.mapFilePath,
    projectName: params.projectName,
    control: {
      signal: "run",
      updatedAt: now,
      skipStepKeys: [],
      retryStepKeys: [],
    },
    options: { ...params.options },
    status: "ready",
    activeStepKeys: [],
    steps: params.steps,
    logs: [
      {
        time: now,
        level: "info",
        message: `已生成执行队列：待运行 ${pendingCount} 个节点（跳过已完成 ${doneCount} 个），等待 Antigravity 总控启动。`,
      },
    ],
  };
}

export async function readAutoFlowStateFile(
  statePath: string
): Promise<AutoFlowStateFile | null> {
  try {
    const raw = await invoke<string>("read_map_file", { path: statePath });
    if (!raw || !raw.trim()) return null;
    const parsed = JSON.parse(raw) as Partial<AutoFlowStateFile>;
    if (
      parsed.schemaVersion !== "1.0" ||
      !Array.isArray(parsed.steps) ||
      !parsed.control
    ) {
      return null;
    }
    return parsed as AutoFlowStateFile;
  } catch {
    return null;
  }
}

export async function writeAutoFlowStateFile(
  statePath: string,
  state: AutoFlowStateFile
): Promise<boolean> {
  try {
    const content = JSON.stringify(state, null, 2);
    await invoke("write_text_file", { path: statePath, content });
    return true;
  } catch (err) {
    console.warn("writeAutoFlowStateFile failed:", err);
    return false;
  }
}

export async function patchAutoFlowControl(
  statePath: string,
  fallbackState: AutoFlowStateFile,
  mutator: (latest: AutoFlowStateFile) => AutoFlowStateFile
): Promise<AutoFlowStateFile> {
  const diskLatest = await readAutoFlowStateFile(statePath);
  const base =
    diskLatest && diskLatest.runId === fallbackState.runId
      ? diskLatest
      : fallbackState;
  const updated = mutator(base);
  const stamped: AutoFlowStateFile = {
    ...updated,
    updatedAt: new Date().toISOString(),
  };
  await writeAutoFlowStateFile(statePath, stamped);
  return stamped;
}
