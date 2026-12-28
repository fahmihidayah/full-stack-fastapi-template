import { mkdir, readdir, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { cloneTemplate } from "./cloner.js";
import {
  copyEnvExample,
  createWorkspaceReadme,
  initGitRepo,
  updateProjectMetadata,
} from "./postprocess.js";
import type { ScaffoldPlan } from "./types.js";

export interface ScaffoldCallbacks {
  onStepStart?: (label: string) => void;
  onStepDone?: (label: string) => void;
}

export interface ScaffoldResult {
  targetDir: string;
  gitInitialized: boolean;
  envFilesCreated: string[];
}

async function ensureTargetDir(targetDir: string, force: boolean): Promise<void> {
  try {
    const info = await stat(targetDir);
    if (!info.isDirectory()) {
      throw new Error(`Target path "${targetDir}" exists and is not a directory.`);
    }
    const entries = await readdir(targetDir);
    if (entries.length > 0) {
      if (!force) {
        throw new Error(
          `Directory "${targetDir}" already exists and is not empty. Use --force to overwrite.`,
        );
      }
      await rm(targetDir, { recursive: true, force: true });
      await mkdir(targetDir, { recursive: true });
    }
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      await mkdir(targetDir, { recursive: true });
      return;
    }
    throw err;
  }
}

export async function runScaffold(
  plan: ScaffoldPlan,
  callbacks: ScaffoldCallbacks = {},
): Promise<ScaffoldResult> {
  const { projectName, targetDir, mode, fromLocal, force } = plan;
  const envFilesCreated: string[] = [];

  await ensureTargetDir(targetDir, force);

  if (mode === "separated") {
    if (!plan.backend || !plan.frontend) {
      throw new Error("Separated mode requires both a backend and a frontend template.");
    }

    const backendDir = join(targetDir, "backend");
    const frontendDir = join(targetDir, "frontend");

    callbacks.onStepStart?.(`Cloning backend (${plan.backend.name})...`);
    await cloneTemplate(plan.backend, backendDir, { fromLocal });
    await updateProjectMetadata(backendDir, `${projectName}-backend`);
    if (await copyEnvExample(backendDir)) {
      envFilesCreated.push("backend/.env");
    }
    callbacks.onStepDone?.(`Cloned backend → backend/`);

    callbacks.onStepStart?.(`Cloning frontend (${plan.frontend.name})...`);
    await cloneTemplate(plan.frontend, frontendDir, { fromLocal });
    await updateProjectMetadata(frontendDir, `${projectName}-frontend`);
    if (await copyEnvExample(frontendDir)) {
      envFilesCreated.push("frontend/.env");
    }
    callbacks.onStepDone?.(`Cloned frontend → frontend/`);

    await createWorkspaceReadme(targetDir, projectName, plan.backend, plan.frontend);
  } else {
    const template =
      mode === "fullstack"
        ? plan.fullstack
        : mode === "backend-only"
          ? plan.backend
          : plan.frontend;

    if (!template) {
      throw new Error(`No template selected for mode "${mode}".`);
    }

    callbacks.onStepStart?.(`Cloning ${template.name}...`);
    await cloneTemplate(template, targetDir, { fromLocal });
    await updateProjectMetadata(targetDir, projectName);
    if (await copyEnvExample(targetDir)) {
      envFilesCreated.push(".env");
    }
    callbacks.onStepDone?.(`Cloned ${template.name}`);
  }

  let gitInitialized = false;
  if (plan.initGit) {
    callbacks.onStepStart?.("Initializing git repository...");
    gitInitialized = await initGitRepo(targetDir);
    callbacks.onStepDone?.(
      gitInitialized ? "Initialized git repository" : "Skipped git init (git unavailable)",
    );
  }

  return {
    targetDir,
    gitInitialized,
    envFilesCreated,
  };
}
