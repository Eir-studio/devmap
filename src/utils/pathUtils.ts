export function normalizePathForCompare(p: string): string {
  const trimmed = p.trim();
  if (!trimmed) return "";

  const isUnc = trimmed.startsWith("\\\\") || trimmed.startsWith("//");
  let normalized = trimmed.replace(/\//g, "\\");

  if (isUnc) {
    const rest = normalized.replace(/^\\+/, "").replace(/\\{2,}/g, "\\");
    normalized = `\\\\${rest}`;
  } else {
    normalized = normalized.replace(/\\{2,}/g, "\\");
  }

  // Strip trailing backslashes except for drive root (e.g. "C:\") or UNC root
  if (!/^[a-zA-Z]:\\$/.test(normalized) && normalized !== "\\") {
    normalized = normalized.replace(/\\+$/, "");
  }

  return normalized.toLowerCase();
}

export function sameFilePath(a?: string | null, b?: string | null): boolean {
  if (!a || !b) return false;
  const na = normalizePathForCompare(a);
  const nb = normalizePathForCompare(b);
  return Boolean(na) && na === nb;
}

export function getDirName(filePath: string): string {
  const normalized = filePath.trim().replace(/\//g, "\\");
  const idx = normalized.lastIndexOf("\\");
  if (idx < 0) return "";
  if (idx === 2 && /^[a-zA-Z]:\\/.test(normalized)) {
    return normalized.slice(0, 3);
  }
  return normalized.slice(0, idx);
}

export function getFileName(filePath: string): string {
  const normalized = filePath.trim().replace(/\//g, "\\");
  const idx = normalized.lastIndexOf("\\");
  return idx < 0 ? normalized : normalized.slice(idx + 1);
}

export function getParentDir(dirPath: string): string {
  const trimmed = dirPath.trim().replace(/\//g, "\\");
  if (!trimmed || /^[a-zA-Z]:\\?$/.test(trimmed)) return trimmed;
  const withoutTrailing = trimmed.replace(/\\+$/, "");
  const idx = withoutTrailing.lastIndexOf("\\");
  if (idx < 0) return "";
  if (idx === 2 && /^[a-zA-Z]:\\/.test(withoutTrailing)) {
    return withoutTrailing.slice(0, 3);
  }
  return withoutTrailing.slice(0, idx);
}

export function joinWinPath(dir: string, fileName: string): string {
  const cleanDir = dir.trim().replace(/\//g, "\\");
  const cleanName = fileName.trim().replace(/^[\\/]+/, "");
  if (!cleanDir) return cleanName;
  if (cleanDir.endsWith("\\")) return `${cleanDir}${cleanName}`;
  return `${cleanDir}\\${cleanName}`;
}

export function sanitizeProjectFileBase(projectName: string): string {
  const sanitized = projectName
    .replace(/[\\/:*?"<>|]/g, "_")
    .trim()
    .replace(/\.+$/, "")
    .trim();

  if (
    !sanitized ||
    sanitized === "未命名新项目" ||
    sanitized === "我的示例项目"
  ) {
    return "";
  }
  return sanitized;
}

function appendSuffixBeforeExt(fileName: string, suffix: string): string {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".devmap.json")) {
    return `${fileName.slice(0, -".devmap.json".length)}${suffix}.devmap.json`;
  }
  if (lower.endsWith(".json")) {
    return `${fileName.slice(0, -".json".length)}${suffix}.json`;
  }
  return `${fileName}${suffix}`;
}

function ensureUniquePath(
  candidate: string,
  otherFilePaths: string[]
): string {
  if (!otherFilePaths.some((p) => sameFilePath(p, candidate))) {
    return candidate;
  }

  const dir = getDirName(candidate);
  const fileName = getFileName(candidate);
  let counter = 2;
  while (counter < 1000) {
    const nextName = appendSuffixBeforeExt(fileName, `-${counter}`);
    const nextPath = dir ? joinWinPath(dir, nextName) : nextName;
    if (!otherFilePaths.some((p) => sameFilePath(p, nextPath))) {
      return nextPath;
    }
    counter += 1;
  }
  return candidate;
}

export function buildDefaultSavePath(options: {
  projectName: string;
  currentFilePath: string | null;
  otherFilePaths: string[];
  isSaveAs: boolean;
}): string {
  const { projectName, currentFilePath, otherFilePaths, isSaveAs } = options;
  const safeBase = sanitizeProjectFileBase(projectName);

  if (isSaveAs && currentFilePath) {
    const dir = getDirName(currentFilePath);
    const fileName = safeBase
      ? `${safeBase}-copy.devmap.json`
      : "devmap-copy.json";
    const candidate = dir ? joinWinPath(dir, fileName) : fileName;
    const avoidPaths = [currentFilePath, ...otherFilePaths];
    return ensureUniquePath(candidate, avoidPaths);
  }

  const validOthers = otherFilePaths.filter((p) => p && p.trim());
  const refPath = validOthers[0] ?? null;

  let baseFileName = safeBase ? `${safeBase}.devmap.json` : "devmap.json";
  let targetDir = "";

  if (refPath) {
    const refDir = getDirName(refPath);
    const refName = getFileName(refPath).toLowerCase();
    if (refName === "devmap.json") {
      // Avoid dropping a brand-new project into another project's dedicated folder
      targetDir = getParentDir(refDir) || refDir;
    } else {
      targetDir = refDir;
      if (!safeBase) {
        baseFileName = "new-project.devmap.json";
      }
    }
  }

  const candidate = targetDir
    ? joinWinPath(targetDir, baseFileName)
    : baseFileName;
  return ensureUniquePath(candidate, validOthers);
}
