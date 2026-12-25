import { invoke } from "@tauri-apps/api/core";
import type { AutoFlowStepRecord } from "./types";

const MAX_INLINE_LINES = 140;
const MAX_INLINE_CHARS = 5500;
const MAX_INDEX_ITEMS = 25;
const MAX_CONTRACTS = 6;

const CONTRACT_EXT_RE = /\.(ts|tsx|rs|py|go|vue|css)$/i;
const CONTRACT_FILE_RE = /(?:^|[\\/])(Cargo\.toml|package\.json)$/i;
const PRIORITY_CONTRACT_RE =
  /(schema|types?|ir|registry|core|ipc|interface|protocol|contract)/i;

type MarkdownSection = {
  level: number;
  title: string;
  startLine: number; // 0-indexed
  endLine: number; // 0-indexed inclusive
  number: string | null;
  text: string;
};

/**
 * Parse section references like:
 * - §3.2
 * - §3.3~§3.6 / §3.3-3.6 / §3.3～3.6
 * - §5.1、§5.2
 * - §10
 * - 第 4.1 节
 */
export function parseSectionRefs(text: string): string[] {
  const refs = new Set<string>();
  const rangeRe = /§\s*(\d+)\.(\d+)\s*[~～\-—–]\s*§?\s*(\d+)\.(\d+)/g;
  let match: RegExpExecArray | null;
  while ((match = rangeRe.exec(text)) !== null) {
    if (match[1] === match[3]) {
      const start = Number(match[2]);
      const end = Number(match[4]);
      if (start <= end && end - start <= 12) {
        for (let i = start; i <= end; i++) {
          refs.add(`${match[1]}.${i}`);
        }
      }
    }
  }

  const singleRe = /§\s*(\d+(?:\.\d+)*)/g;
  while ((match = singleRe.exec(text)) !== null) {
    refs.add(match[1]);
  }

  const cnSectionRe = /第\s*(\d+(?:\.\d+)*)\s*节/g;
  while ((match = cnSectionRe.exec(text)) !== null) {
    refs.add(match[1]);
  }

  return Array.from(refs);
}

function parseMarkdownSections(markdown: string): {
  lines: string[];
  sections: MarkdownSection[];
} {
  const lines = markdown.split(/\r?\n/);
  const rawHeadings: { level: number; title: string; startLine: number }[] = [];

  for (let i = 0; i < lines.length; i++) {
    const m = /^(#{1,4})\s+(.*)$/.exec(lines[i]);
    if (m) {
      rawHeadings.push({
        level: m[1].length,
        title: m[2].trim(),
        startLine: i,
      });
    }
  }

  const sections: MarkdownSection[] = rawHeadings.map((h, idx) => {
    let endLine = lines.length - 1;
    for (let j = idx + 1; j < rawHeadings.length; j++) {
      if (rawHeadings[j].level <= h.level) {
        endLine = rawHeadings[j].startLine - 1;
        break;
      }
    }
    const numMatch = /^(\d+(?:\.\d+)*)/.exec(h.title);
    return {
      level: h.level,
      title: h.title,
      startLine: h.startLine,
      endLine,
      number: numMatch ? numMatch[1] : null,
      text: lines.slice(h.startLine, endLine + 1).join("\n").trim(),
    };
  });

  return { lines, sections };
}

function getFileBaseName(filePath: string): string {
  const idx = Math.max(filePath.lastIndexOf("\\"), filePath.lastIndexOf("/"));
  return idx >= 0 ? filePath.slice(idx + 1) : filePath;
}

export function sliceMarkdownByRefs(
  filePath: string,
  markdown: string,
  refs: string[]
): { inlineBlocks: string[]; indexLines: string[] } {
  const { lines, sections } = parseMarkdownSections(markdown);
  const baseName = getFileBaseName(filePath);
  const inlineBlocks: string[] = [];
  const indexLines: string[] = [];

  let totalLines = 0;
  let totalChars = 0;

  for (const ref of refs) {
    const sec = sections.find((s) => s.number === ref);
    if (!sec) continue;
    const secLineCount = sec.endLine - sec.startLine + 1;
    const snippet = `### [${baseName} L${sec.startLine + 1}-L${sec.endLine + 1}] ${sec.title}\n${sec.text}`;
    if (
      inlineBlocks.length > 0 &&
      (totalLines + secLineCount > MAX_INLINE_LINES ||
        totalChars + snippet.length > MAX_INLINE_CHARS)
    ) {
      break;
    }
    inlineBlocks.push(snippet);
    totalLines += secLineCount;
    totalChars += snippet.length;
  }

  if (inlineBlocks.length === 0 && lines.length > 120 && sections.length > 0) {
    const topSections = sections.filter((s) => s.level >= 2 && s.level <= 3);
    const chosen = (topSections.length > 0 ? topSections : sections).slice(
      0,
      MAX_INDEX_ITEMS
    );
    for (const s of chosen) {
      indexLines.push(
        `- \`${baseName}\` L${s.startLine + 1}-L${s.endLine + 1}: ${s.title}`
      );
    }
  }

  return { inlineBlocks, indexLines };
}

function extractBacktickFilePaths(prompt: string): string[] {
  const found = new Set<string>();
  const re = /`([^`\r\n]+)`/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(prompt)) !== null) {
    const raw = match[1].trim();
    if (/[\\/]/.test(raw) && !raw.includes("devmap.json") && !raw.includes(".devmap-")) {
      found.add(raw);
    }
  }
  return Array.from(found);
}

function isCodeContractPath(filePath: string): boolean {
  return CONTRACT_EXT_RE.test(filePath) || CONTRACT_FILE_RE.test(filePath);
}

export function collectUpstreamCodeContracts(
  steps: AutoFlowStepRecord[],
  targetStep: AutoFlowStepRecord
): string[] {
  if (targetStep.wave < 1) return [];
  const stepMap = new Map(steps.map((s) => [s.stepKey, s]));
  const candidates = new Set<string>();

  for (const depKey of targetStep.dependsOn) {
    const dep = stepMap.get(depKey);
    if (!dep) continue;
    for (const p of extractBacktickFilePaths(dep.prompt)) {
      if (isCodeContractPath(p)) candidates.add(p);
    }
  }

  // Also inspect earlier-wave completed steps for shared core contracts
  for (const s of steps) {
    if (s.wave >= targetStep.wave) continue;
    if (s.status !== "done" && !targetStep.dependsOn.includes(s.stepKey)) {
      continue;
    }
    for (const p of extractBacktickFilePaths(s.prompt)) {
      if (isCodeContractPath(p) && PRIORITY_CONTRACT_RE.test(p)) {
        candidates.add(p);
      }
    }
  }

  const ordered = Array.from(candidates).sort((a, b) => {
    const pa = PRIORITY_CONTRACT_RE.test(a) ? 0 : 1;
    const pb = PRIORITY_CONTRACT_RE.test(b) ? 0 : 1;
    if (pa !== pb) return pa - pb;
    return a.localeCompare(b);
  });

  return ordered.slice(0, MAX_CONTRACTS);
}

function injectBeforeFooter(prompt: string, block: string): string {
  const marker = "## 全自动流程单节点执行协议";
  const idx = prompt.indexOf(marker);
  if (idx >= 0) {
    const before = prompt.slice(0, idx).trimEnd();
    const after = prompt.slice(idx);
    return `${before}\n\n${block}\n\n${after}`;
  }
  return `${prompt.trimEnd()}\n\n${block}`;
}

export async function enrichAutoFlowStepsWithSlices(
  steps: AutoFlowStepRecord[],
  mapFilePath: string | null
): Promise<AutoFlowStepRecord[]> {
  const mdCache = new Map<string, string | null>();
  const UI_STEP_RE = /UI|界面|样式|动效|前端|交互|组件|弹窗|抽屉|画布|css|tsx/i;

  let uiSpecHintBlock: string | null = null;
  if (mapFilePath) {
    const lastSep = Math.max(
      mapFilePath.lastIndexOf("\\"),
      mapFilePath.lastIndexOf("/")
    );
    if (lastSep > 0) {
      const projectDir = mapFilePath.slice(0, lastSep);
      const specPath = `${projectDir}\\ui-spec\\UI_SPEC.md`;
      const tokensPath = `${projectDir}\\ui-spec\\motion-tokens.json`;
      try {
        const specContent = await invoke<string>("read_map_file", {
          path: specPath,
        });
        if (specContent && specContent.trim()) {
          const summaryLines = specContent
            .split(/\r?\n/)
            .slice(0, 8)
            .filter((l) => l.trim().length > 0)
            .join("\n");
          uiSpecHintBlock = [
            "## 已导出 UI 与动效规范包（ui-spec）",
            `- 规范文档：\`${specPath}\``,
            `- 动效令牌：\`${tokensPath}\``,
            summaryLines,
          ].join("\n");
        }
      } catch {
        // No exported ui-spec directory present; skip silently.
      }
    }
  }

  async function readMarkdownCached(filePath: string): Promise<string | null> {
    if (mdCache.has(filePath)) return mdCache.get(filePath)!;
    try {
      const content = await invoke<string>("read_map_file", { path: filePath });
      const normalized = content && content.trim() ? content : null;
      mdCache.set(filePath, normalized);
      return normalized;
    } catch {
      mdCache.set(filePath, null);
      return null;
    }
  }

  const result: AutoFlowStepRecord[] = [];
  for (const step of steps) {
    if (
      step.status !== "pending" ||
      step.prompt.includes("## 需求章节精准切片（已自动摘录")
    ) {
      result.push(step);
      continue;
    }

    const refs = parseSectionRefs(step.prompt);
    const mdPaths = extractBacktickFilePaths(step.prompt).filter((p) =>
      /\.md$/i.test(p)
    );

    const inlineBlocks: string[] = [];
    const indexLines: string[] = [];
    let totalInlineChars = 0;

    for (const mdPath of mdPaths) {
      const markdown = await readMarkdownCached(mdPath);
      if (!markdown) continue;
      const sliced = sliceMarkdownByRefs(mdPath, markdown, refs);
      for (const blk of sliced.inlineBlocks) {
        if (
          inlineBlocks.length > 0 &&
          totalInlineChars + blk.length > MAX_INLINE_CHARS
        ) {
          break;
        }
        inlineBlocks.push(blk);
        totalInlineChars += blk.length;
      }
      if (indexLines.length < MAX_INDEX_ITEMS) {
        indexLines.push(
          ...sliced.indexLines.slice(0, MAX_INDEX_ITEMS - indexLines.length)
        );
      }
    }

    const contracts = collectUpstreamCodeContracts(steps, step);
    const injectedParts: string[] = [];

    if (
      uiSpecHintBlock &&
      UI_STEP_RE.test(step.prompt) &&
      !step.prompt.includes("已锁定 UI 与动效规范")
    ) {
      injectedParts.push(uiSpecHintBlock);
    }

    if (contracts.length > 0) {
      injectedParts.push(
        [
          "## 已落地代码契约（优先按需读真实接口，免重复通读架构草稿）",
          ...contracts.map((p) => `- \`${p}\``),
        ].join("\n")
      );
    }

    if (inlineBlocks.length > 0) {
      injectedParts.push(
        [
          "## 需求章节精准切片（已自动摘录，免读原文档全文）",
          inlineBlocks.join("\n\n"),
        ].join("\n")
      );
    } else if (indexLines.length > 0) {
      injectedParts.push(
        [
          "## 关联长文档章节行号索引（按需局部读取，免通读全文）",
          ...indexLines,
        ].join("\n")
      );
    }

    if (injectedParts.length === 0) {
      result.push(step);
      continue;
    }

    result.push({
      ...step,
      prompt: injectBeforeFooter(step.prompt, injectedParts.join("\n\n")),
    });
  }

  return result;
}
