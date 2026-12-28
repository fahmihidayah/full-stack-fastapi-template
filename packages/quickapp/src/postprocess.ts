import { execFile } from "node:child_process";
import { copyFile, readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import type { TemplateEntry } from "./types.js";

const execFileAsync = promisify(execFile);

async function fileExists(p: string): Promise<boolean> {
  try {
    const s = await stat(p);
    return s.isFile();
  } catch {
    return false;
  }
}

export async function updateProjectMetadata(
  dir: string,
  appName: string,
): Promise<void> {
  // Update package.json name if present
  const pkgPath = join(dir, "package.json");
  if (await fileExists(pkgPath)) {
    try {
      const raw = await readFile(pkgPath, "utf8");
      const pkg = JSON.parse(raw) as Record<string, unknown>;
      pkg.name = appName;
      await writeFile(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, "utf8");
    } catch {
      // Leave malformed package.json untouched
    }
  }

  // Update pyproject.toml [project] name if present
  const pyprojectPath = join(dir, "pyproject.toml");
  if (await fileExists(pyprojectPath)) {
    const raw = await readFile(pyprojectPath, "utf8");
    const updated = raw.replace(
      /(\[project\][\s\S]*?^\s*name\s*=\s*")[^"]+(")/m,
      `$1${appName}$2`,
    );
    if (updated !== raw) {
      await writeFile(pyprojectPath, updated, "utf8");
    }
  }
}

export async function copyEnvExample(dir: string): Promise<boolean> {
  const examplePath = join(dir, ".env.example");
  const envPath = join(dir, ".env");

  if ((await fileExists(examplePath)) && !(await fileExists(envPath))) {
    await copyFile(examplePath, envPath);
    return true;
  }

  return false;
}

export async function createWorkspaceReadme(
  rootDir: string,
  projectName: string,
  backend: TemplateEntry,
  frontend: TemplateEntry,
): Promise<void> {
  const backendSteps = (backend.nextSteps ?? [])
    .map((cmd) => `  ${cmd}`)
    .join("\n");
  const frontendSteps = (frontend.nextSteps ?? [])
    .map((cmd) => `  ${cmd}`)
    .join("\n");

  const content = `# ${projectName}

Scaffolded with **quickapp**.

## Structure

- \`backend/\` — **${backend.name}** (${backend.description})
- \`frontend/\` — **${frontend.name}** (${frontend.description})

## Getting Started

### Backend
\`\`\`bash
cd backend
${backendSteps || "# see backend/README.md"}
\`\`\`

### Frontend
\`\`\`bash
cd frontend
${frontendSteps || "# see frontend/README.md"}
\`\`\`
`;

  await writeFile(join(rootDir, "README.md"), content, "utf8");
}

export async function initGitRepo(rootDir: string): Promise<boolean> {
  try {
    await execFileAsync("git", ["init"], { cwd: rootDir });
    return true;
  } catch {
    return false;
  }
}
