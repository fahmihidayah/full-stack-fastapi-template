import { afterEach, describe, expect, it } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { normalizeRepoUrl } from "../cloner.js";
import { findTemplate, loadRegistry } from "../registry.js";
import { runScaffold } from "../scaffold.js";

const tempDirs: string[] = [];

async function makeTempDir(prefix = "quickapp-test-"): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await rm(dir, { recursive: true, force: true });
  }
});

describe("registry", () => {
  it("loads the default built-in registry", async () => {
    const registry = await loadRegistry();
    expect(registry.backend.length).toBeGreaterThan(0);
    expect(registry.frontend.length).toBeGreaterThan(0);
    expect(registry.fullstack.length).toBeGreaterThan(0);

    const fastapi = findTemplate(registry, "backend", "fastapi");
    expect(fastapi.subpath).toBe("apps/backend-fastapi");
  });

  it("throws a helpful error for unknown template IDs", async () => {
    const registry = await loadRegistry();
    expect(() => findTemplate(registry, "backend", "nonexistent")).toThrow(
      /Unknown backend template "nonexistent"/,
    );
  });
});

describe("normalizeRepoUrl", () => {
  it("expands GitHub owner/repo shorthand", () => {
    expect(normalizeRepoUrl("fahmihidayah/full-stack-fastapi-template")).toBe(
      "https://github.com/fahmihidayah/full-stack-fastapi-template.git",
    );
  });

  it("preserves full HTTPS and SSH git URLs", () => {
    expect(normalizeRepoUrl("https://gitlab.com/org/repo.git")).toBe(
      "https://gitlab.com/org/repo.git",
    );
    expect(normalizeRepoUrl("git@github.com:org/repo.git")).toBe(
      "git@github.com:org/repo.git",
    );
  });
});

describe("runScaffold (local mode)", () => {
  it("scaffolds a separated backend + frontend project and updates metadata", async () => {
    const fakeMonorepo = await makeTempDir("quickapp-mono-");
    const outputRoot = await makeTempDir("quickapp-out-");
    const targetDir = join(outputRoot, "demo-app");

    // Create fake backend and frontend template folders
    const backendSrc = join(fakeMonorepo, "apps", "backend-fastapi");
    const frontendSrc = join(fakeMonorepo, "apps", "frontend-tanstack");
    await mkdir(join(backendSrc, "node_modules"), { recursive: true });
    await mkdir(frontendSrc, { recursive: true });

    await writeFile(
      join(backendSrc, "pyproject.toml"),
      '[project]\nname = "template-backend"\nversion = "0.1.0"\n',
    );
    await writeFile(join(backendSrc, ".env.example"), "PORT=8000\n");
    await writeFile(join(backendSrc, "node_modules", "ignored.txt"), "skip");
    await writeFile(
      join(frontendSrc, "package.json"),
      JSON.stringify({ name: "template-frontend", version: "0.0.1" }),
    );

    const registry = await loadRegistry();
    const result = await runScaffold({
      projectName: "demo-app",
      targetDir,
      mode: "separated",
      backend: findTemplate(registry, "backend", "fastapi"),
      frontend: findTemplate(registry, "frontend", "tanstack"),
      initGit: false,
      fromLocal: fakeMonorepo,
      force: false,
    });

    expect(result.envFilesCreated).toEqual(["backend/.env"]);

    const pyproject = await readFile(
      join(targetDir, "backend", "pyproject.toml"),
      "utf8",
    );
    expect(pyproject).toContain('name = "demo-app-backend"');

    const pkg = JSON.parse(
      await readFile(join(targetDir, "frontend", "package.json"), "utf8"),
    );
    expect(pkg.name).toBe("demo-app-frontend");

    const readme = await readFile(join(targetDir, "README.md"), "utf8");
    expect(readme).toContain("# demo-app");
    expect(readme).toContain("backend/");
    expect(readme).toContain("frontend/");

    // Excluded directories should not be copied
    let ignoredExists = true;
    try {
      await stat(join(targetDir, "backend", "node_modules"));
    } catch {
      ignoredExists = false;
    }
    expect(ignoredExists).toBe(false);
  });

  it("refuses to overwrite a non-empty directory unless --force is set", async () => {
    const fakeMonorepo = await makeTempDir("quickapp-mono-");
    const targetDir = await makeTempDir("quickapp-existing-");
    await mkdir(join(fakeMonorepo, "apps", "fullstack-tanstack"), {
      recursive: true,
    });
    await writeFile(join(targetDir, "existing.txt"), "keep me");

    const registry = await loadRegistry();
    await expect(
      runScaffold({
        projectName: "existing",
        targetDir,
        mode: "fullstack",
        fullstack: findTemplate(registry, "fullstack", "tanstack"),
        initGit: false,
        fromLocal: fakeMonorepo,
        force: false,
      }),
    ).rejects.toThrow(/already exists and is not empty/);
  });
});
