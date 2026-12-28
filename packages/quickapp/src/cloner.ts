import { execFile } from "node:child_process";
import { cp, mkdir, mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { promisify } from "node:util";
import type { CloneOptions, TemplateEntry } from "./types.js";

const execFileAsync = promisify(execFile);

const EXCLUDED_ENTRIES = new Set([
  ".git",
  "node_modules",
  ".venv",
  "dist",
  "build",
  ".next",
  ".svelte-kit",
  ".turbo",
  "__pycache__",
  ".pytest_cache",
  ".DS_Store",
]);

export function normalizeRepoUrl(repo: string): string {
  const trimmed = repo.trim();
  if (
    trimmed.startsWith("https://") ||
    trimmed.startsWith("http://") ||
    trimmed.startsWith("ssh://") ||
    trimmed.startsWith("git@") ||
    trimmed.startsWith("file://")
  ) {
    return trimmed;
  }

  // GitHub shorthand: "owner/repo"
  if (/^[\w.-]+\/[\w.-]+$/.test(trimmed)) {
    return `https://github.com/${trimmed}.git`;
  }

  return trimmed;
}

export async function copyTemplateDir(
  sourceDir: string,
  destDir: string,
): Promise<void> {
  await mkdir(destDir, { recursive: true });
  await cp(sourceDir, destDir, {
    recursive: true,
    force: true,
    filter: (src) => !EXCLUDED_ENTRIES.has(basename(src)),
  });
}

async function pathExists(p: string): Promise<boolean> {
  try {
    await stat(p);
    return true;
  } catch {
    return false;
  }
}

async function runGit(args: string[], cwd?: string): Promise<void> {
  try {
    await execFileAsync("git", args, { cwd });
  } catch (err) {
    const message =
      err instanceof Error
        ? (err as { stderr?: string }).stderr?.trim() || err.message
        : String(err);
    throw new Error(`git ${args[0]} failed: ${message}`);
  }
}

export async function cloneTemplate(
  template: TemplateEntry,
  destDir: string,
  options: CloneOptions = {},
): Promise<void> {
  // Local mode: copy directly from a local folder (great for offline dev & testing)
  if (options.fromLocal) {
    const localRoot = resolve(options.fromLocal);
    const localSource = template.subpath
      ? join(localRoot, template.subpath)
      : localRoot;

    if (!(await pathExists(localSource))) {
      throw new Error(
        `Local template path not found: ${localSource}`,
      );
    }

    await copyTemplateDir(localSource, destDir);
    return;
  }

  const repoUrl = normalizeRepoUrl(template.repo);
  const ref = template.ref ?? options.defaultRef;
  const branchArgs = ref ? ["--branch", ref] : [];
  const tempRoot = await mkdtemp(join(tmpdir(), "quickapp-"));
  const cloneDir = join(tempRoot, "repo");

  try {
    if (template.subpath) {
      // Fast sparse checkout of only the requested subdirectory
      await runGit([
        "clone",
        "--depth",
        "1",
        "--filter=blob:none",
        "--sparse",
        ...branchArgs,
        repoUrl,
        cloneDir,
      ]);
      await runGit(
        ["sparse-checkout", "set", "--no-cone", template.subpath],
        cloneDir,
      );

      const sourceDir = join(cloneDir, template.subpath);
      if (!(await pathExists(sourceDir))) {
        throw new Error(
          `Subpath "${template.subpath}" not found in ${repoUrl}${ref ? ` (ref: ${ref})` : ""}.`,
        );
      }

      await copyTemplateDir(sourceDir, destDir);
    } else {
      // Standalone repository clone (history stripped)
      await runGit([
        "clone",
        "--depth",
        "1",
        ...branchArgs,
        repoUrl,
        cloneDir,
      ]);
      await copyTemplateDir(cloneDir, destDir);
    }
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }
}
