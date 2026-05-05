import fs from "node:fs/promises";
import path from "node:path";

const PROJECT_ROOT = path.resolve(process.cwd());
const SAFE_TOOL_NAMES = [
  "createFolder",
  "writeFile",
  "readFile",
  "listFiles",
  "printOpenCommand"
];

function ensureObject(value, name) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${name} must be a JSON object.`);
  }
}

function ensureNonEmptyString(value, name) {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`${name} must be a non-empty string.`);
  }

  return value.trim();
}

function resolveWithinProject(targetPath) {
  const resolvedPath = path.resolve(PROJECT_ROOT, targetPath);
  const normalizedRoot = path.normalize(PROJECT_ROOT);
  const normalizedTarget = path.normalize(resolvedPath);

  if (
    normalizedTarget !== normalizedRoot &&
    !normalizedTarget.startsWith(`${normalizedRoot}${path.sep}`)
  ) {
    throw new Error("Path escapes the project workspace.");
  }

  return resolvedPath;
}

function buildOpenCommand(absoluteFilePath) {
  if (process.platform === "win32") {
    return `start "" "${absoluteFilePath}"`;
  }

  if (process.platform === "darwin") {
    return `open "${absoluteFilePath}"`;
  }

  return `xdg-open "${absoluteFilePath}"`;
}

export function getProjectRoot() {
  return PROJECT_ROOT;
}

export function getSafeToolNames() {
  return [...SAFE_TOOL_NAMES];
}

export function getToolGuide() {
  return [
    '1. createFolder with {"folderName":"relative/folder"} creates a folder if missing.',
    '2. writeFile with {"filePath":"relative/file.ext","content":"..."} writes real file contents.',
    '3. readFile with {"filePath":"relative/file.ext"} reads a file for verification or editing.',
    '4. listFiles with {"dirPath":"relative/folder"} lists current files in a folder.',
    '5. printOpenCommand with {"filePath":"relative/file.html"} returns the OS command the user can run to open the file in a browser.',
    "Never invent tools outside this list."
  ].join("\n");
}

export async function executeCommand(action, args = {}) {
  ensureNonEmptyString(action, "action");
  ensureObject(args, "args");

  switch (action) {
    case "createFolder": {
      const folderName = ensureNonEmptyString(args.folderName, "folderName");
      const folderPath = resolveWithinProject(folderName);
      await fs.mkdir(folderPath, { recursive: true });

      return {
        message: "Folder is ready.",
        folderPath
      };
    }

    case "writeFile": {
      const filePath = ensureNonEmptyString(args.filePath, "filePath");
      const content = typeof args.content === "string" ? args.content : null;

      if (content === null) {
        throw new Error("content must be a string.");
      }

      const absoluteFilePath = resolveWithinProject(filePath);
      await fs.mkdir(path.dirname(absoluteFilePath), { recursive: true });
      await fs.writeFile(absoluteFilePath, content, "utf8");

      return {
        message: "File written successfully.",
        filePath: absoluteFilePath,
        bytes: Buffer.byteLength(content, "utf8")
      };
    }

    case "readFile": {
      const filePath = ensureNonEmptyString(args.filePath, "filePath");
      const absoluteFilePath = resolveWithinProject(filePath);
      const content = await fs.readFile(absoluteFilePath, "utf8");

      return {
        message: "File read successfully.",
        filePath: absoluteFilePath,
        content
      };
    }

    case "listFiles": {
      const dirPath = ensureNonEmptyString(args.dirPath, "dirPath");
      const absoluteDirPath = resolveWithinProject(dirPath);
      const entries = await fs.readdir(absoluteDirPath, { withFileTypes: true });
      const files = entries
        .map((entry) => (entry.isDirectory() ? `${entry.name}/` : entry.name))
        .sort((a, b) => a.localeCompare(b));

      return {
        message: "Directory listed successfully.",
        dirPath: absoluteDirPath,
        files
      };
    }

    case "printOpenCommand": {
      const filePath = ensureNonEmptyString(args.filePath, "filePath");
      const absoluteFilePath = resolveWithinProject(filePath);

      return {
        message: "Use this command to open the file in the browser.",
        filePath: absoluteFilePath,
        command: buildOpenCommand(absoluteFilePath)
      };
    }

    default:
      throw new Error(
        `Unsupported action "${action}". Allowed actions: ${SAFE_TOOL_NAMES.join(", ")}`
      );
  }
}

export async function runTool(toolName, toolArgs = {}) {
  try {
    if (!SAFE_TOOL_NAMES.includes(toolName)) {
      throw new Error(
        `Unknown tool "${toolName}". Allowed tools: ${SAFE_TOOL_NAMES.join(", ")}`
      );
    }

    const result = await executeCommand(toolName, toolArgs);

    return {
      ok: true,
      tool_name: toolName,
      tool_args: toolArgs,
      result
    };
  } catch (error) {
    return {
      ok: false,
      tool_name: toolName,
      tool_args: toolArgs,
      error: error instanceof Error ? error.message : String(error)
    };
  }
}
