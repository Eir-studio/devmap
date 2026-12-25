import type { AutoFlowStateFile } from "./types";

function buildNodeWatcherReferenceSnippet(stateFilePath: string): string {
  const escapedState = stateFilePath.replace(/\\/g, "\\\\");
  return [
    "```text",
    "推荐在 <Artifact Directory Path>/scratch/ 创建 2 个 Node.js 脚本（切勿污染业务仓库目录）：",
    "1. conductor-tick.mjs：单步幂等状态机（读写 UTF-8 无 BOM JSON）",
    `   - 状态文件：${stateFilePath}`,
    "   - 接口修复：CreateConversation 取 ID 用 created?.conversation?.id ?? created?.id；",
    "     GetConversation 直接返回顶层对象，取 runState 用 (info.conversation ?? info)?.state?.runState。",
    "   - 消费 .devmap-results/<nodeId>.json：子对话变为 RUN_STATE_IDLE 时，优先检查",
    "     <projectDir>/.devmap-results/<nodeId>.json，原子合并至 devmap.json（含父级 subGraph done 汇总）",
    "     并删除临时结果文件；同时向后兼容子对话直接更新 devmap.json。",
    "   - 瞬态防误判：若 runState===RUN_STATE_IDLE 且尚未 done，等待 2.5s 复核一次再判 blocked。",
    "   - 每次派发新节点前重读磁盘 control（skipStepKeys / retryStepKeys / pause / stop），",
    "     严禁覆盖用户在 DevMap 界面写入的控制信号。",
    "2. conductor-wait.mjs：后台事件监听器（零大模型定时轮询）",
    `   - 本地 Node 循环读取 ${escapedState}，每 pollIntervalSec 秒（默认 3s）轻量查询`,
    "     activeStepKeys 中任意活跃对话的 runState 与 control 信号；",
    "   - 一旦任意子对话变为 RUN_STATE_IDLE 或收到控制信号，立即调用 conductor-tick.mjs",
    "     完成状态回收与下一节点补位派发，写出 last-tick.json 后退出进程。",
    "   - 主窗口以 run_command 异步后台任务运行 conductor-wait.mjs（IsDaemon: false,",
    "     WaitMsBeforeAsync: 2000, NotificationTimeoutSeconds: 1800），",
    "     利用系统 Reactive Wakeup 仅在节点完成/暂停/停止时唤醒主窗口 1 次（0 刷屏、0 空轮询 Token）。",
    "```",
  ].join("\n");
}

function buildStepsPreview(state: AutoFlowStateFile): string {
  const pending = state.steps.filter((s) => s.status === "pending");
  if (pending.length === 0) {
    return "- （当前无待运行节点）";
  }
  const lines = pending.slice(0, 12).map((s) => {
    const scope =
      s.scopeLabels.length > 0 ? `[${s.scopeLabels.join(" > ")}] ` : "";
    const deps =
      s.dependsOn.length > 0 ? `（依赖 ${s.dependsOn.length} 项）` : "（起始节点）";
    return `- W${s.wave + 1} · ${scope}**${s.label}** (\`${s.nodeId}\`) ${deps}`;
  });
  if (pending.length > 12) {
    lines.push(`- …… 另有 ${pending.length - 12} 个待运行节点（以状态文件为准）`);
  }
  return lines.join("\n");
}

export function buildConductorStartPrompt(
  stateFilePath: string,
  state: AutoFlowStateFile
): string {
  const modeText =
    state.options.executionMode === "serial"
      ? "串行执行（同一时间最多 1 个活跃节点对话）"
      : `按层并发（最多 ${state.options.maxConcurrency} 个活跃节点对话）`;
  const pendingCount = state.steps.filter((s) => s.status === "pending").length;
  const maxParallel =
    state.options.executionMode === "serial" ? 1 : state.options.maxConcurrency;
  const watchSec = state.options.pollIntervalSec;

  return [
    `# DevMap 全自动流程化开发 — Antigravity 总控任务`,
    `- 项目：**${state.projectName}**`,
    `- Run ID：\`${state.runId}\``,
    `- 状态/控制文件：\`${stateFilePath}\``,
    `- 蓝图文件：\`${state.mapFilePath}\``,
    `- 待执行节点：${pendingCount} 个 · 策略：${modeText}`,
    `- 新对话模型：\`${state.options.workerModel}\` · 后台完成监听间隔：${watchSec}s（零 Token 触发唤醒） · 卡住自动暂停：${state.options.pauseOnBlocked ? "开启" : "关闭"}`,
    "",
    "## 待执行队列预览",
    buildStepsPreview(state),
    "",
    "## 总控执行流程（零轮询事件驱动闭环）",
    "1. **初始化接管**：在 `<Artifact Directory Path>/scratch/` 下创建 `conductor-tick.mjs` 与 `conductor-wait.mjs`（参考下方架构；严禁污染业务仓库目录）。首次执行 `conductor-tick.mjs` 将状态文件 `status` 设为 `\"running\"`、`conductorConversationId` 设为 `$env:ANTIGRAVITY_CONVERSATION_ID`，并派发首批就绪节点。",
    "2. **每轮先检查控制信号**（每次派发与回收时都重新读取磁盘上的状态文件，切勿用旧内存覆盖用户的 `control`）：",
    "   - 若 `control.skipStepKeys` 非空：将对应 step 的 `status` 设为 `\"skipped\"`，记录日志并清空已消费的 key。",
    "   - 若 `control.retryStepKeys` 非空：将对应 step 重置为 `\"pending\"`，清除 `error`/`conversationId`，记录日志并清空已消费的 key。",
    "   - 若 `control.signal === \"stop\"`：将 `status` 设为 `\"stopped\"`、清空 `activeStepKeys`、写入日志后安全结束。",
    "   - 若 `control.signal === \"pause\"`：将 `status` 设为 `\"paused\"`、`pauseReason` 设为 `\"用户在 DevMap 中点击了暂停\"`、写入日志并停止派发，向我汇报当前进度。",
    `3. **派发就绪节点**：找出 \`status === "pending"\` 且所有 \`dependsOn\` 的状态均为 \`"done"\` 或 \`"skipped"\` 的节点；保持活跃对话数不超过 **${maxParallel}** 个。对每个派发节点：`,
    "   - 先把蓝图 `devmap.json` 中对应节点（若含 `scopePathIds` 则递归进入对应 `subGraph`）的 `status` 更新为 `\"in_progress\"`。",
    "   - 调用 `ConversationService/CreateConversation`，直接从状态文件读取 `step.prompt`（已自动内联需求章节切片与已落地代码契约）为该节点**新建独立对话**（严禁跳过或合并到当前总控对话里直接写代码）。",
    "   - 记录返回的 `created?.conversation?.id ?? created?.id` 到 `step.conversationId`，设 `step.status = \"running\"`、`startedAt`，加入 `activeStepKeys`，写入日志并保存状态文件。",
    `4. **后台事件监听等待（严禁使用 \`schedule\` 高频轮询刷屏）**：每次派发后，通过 \`run_command\` 以异步后台任务启动 \`conductor-wait.mjs\`（\`IsDaemon: false, WaitMsBeforeAsync: 2000, NotificationTimeoutSeconds: 1800\`），本地 Node 进程每 ${watchSec}s 轻量检测活跃对话与控制信号，**只在节点真正完成/阻塞或收到控制信号时退出并自动唤醒主窗口一次**。`,
    "5. **总控统一合并回写与容错**：当某个子对话变为 `RUN_STATE_IDLE` 时：",
    "   - 优先读取并消费 `<projectDir>/.devmap-results/<nodeId>.json`（子对话无需读/改庞大的 `devmap.json`），将 `status`、`description`、`checklist`、`linkedFiles` 原子合并写回 `devmap.json` 后清理临时结果文件；同时向后兼容子对话直接修改 `devmap.json`。",
    "   - 若为 `\"done\"`：标记 `step.status = \"done\"`、`finishedAt`，从 `activeStepKeys` 移除并写 `success` 日志；若位于 `subGraph` 内且同级未归档节点全部 `done`，同时把父级模块组 `status` 设为 `\"done\"`。",
    `   - 若为 \`"blocked"\` 或仍未 \`"done"\`：先等待 2.5s 二次复核防阶段切换瞬态；确认后标记 \`step.status = "blocked"\` 并记录原因到 \`error\`。${
      state.options.pauseOnBlocked
        ? "由于开启了卡住自动暂停，请立即将总控 `status` 设为 `\"paused\"`、写入 `pauseReason`，保存状态文件后停下并向我汇报。"
        : "记录 `warn` 日志并继续派发不依赖该节点的其他就绪节点。"
    }`,
    "6. **全部收尾**：当没有 `pending` 或 `running` 节点时，若全部成功/跳过则设 `status = \"completed\"`；清空 `activeStepKeys`，写入汇总日志并向我输出每个节点的最终状态与对应对话 ID。",
    "",
    "## 后台事件监听参考架构（Node.js 推荐，避开 PowerShell 编码与对象包装陷阱）",
    buildNodeWatcherReferenceSnippet(stateFilePath),
    "",
    "> 若终端沙盒拦截了对 `localhost:$ANTIGRAVITY_LS_ADDRESS` 的 HTTP 请求，仅对这一调用申请沙盒外执行即可。",
  ].join("\n");
}

export function buildConductorResumePrompt(
  stateFilePath: string,
  state: AutoFlowStateFile
): string {
  const doneCount = state.steps.filter((s) => s.status === "done").length;
  const blockedCount = state.steps.filter((s) => s.status === "blocked").length;
  const pendingCount = state.steps.filter((s) => s.status === "pending").length;
  const runningCount = state.steps.filter((s) => s.status === "running").length;

  return [
    `# 继续执行 DevMap 全自动流程（Run ID: \`${state.runId}\`）`,
    `- 项目：**${state.projectName}**`,
    `- 状态/控制文件：\`${stateFilePath}\``,
    `- 蓝图文件：\`${state.mapFilePath}\``,
    `- 当前进度：已完成 ${doneCount} · 运行中 ${runningCount} · 待执行 ${pendingCount} · 卡住 ${blockedCount}`,
    state.pauseReason ? `- 上次暂停原因：${state.pauseReason}` : "",
    "",
    "请先重新读取上述状态文件与 `devmap.json`：",
    "1. 先消费 `control.skipStepKeys` 与 `control.retryStepKeys`，并将 `control.signal` 视为 `\"run\"`（若仍为 `\"stop\"` 则立即汇报退出）。",
    "2. 将 `status` 更新为 `\"running\"`、清空 `pauseReason`，记录继续执行日志。",
    "3. 若仍有 `running` 节点对话，先通过 `ConversationService/GetConversation`（注意直接从顶层 `(info.conversation ?? info)?.state?.runState` 读取）确认最新状态，并优先消费 `.devmap-results/<nodeId>.json` 合并回写；再继续按原策略为就绪的 `pending` 节点新建独立对话。",
    `4. 继续使用后台 Node 事件监听器 \`conductor-wait.mjs\`（本地每 ${state.options.pollIntervalSec}s 检查，\`IsDaemon: false, NotificationTimeoutSeconds: 1800\`）等待完成唤醒，切勿用 \`schedule\` 高频轮询刷屏。`,
    "",
    buildNodeWatcherReferenceSnippet(stateFilePath),
  ]
    .filter((line) => line !== "")
    .join("\n");
}
