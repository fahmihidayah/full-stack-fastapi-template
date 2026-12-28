import { basename, resolve } from "node:path";
import * as p from "@clack/prompts";
import { Command } from "commander";
import pc from "picocolors";
import pkg from "../package.json";
import { findTemplate, loadRegistry } from "./registry.js";
import { runScaffold } from "./scaffold.js";
import type {
  ScaffoldMode,
  ScaffoldPlan,
  TemplateEntry,
  TemplateRegistry,
} from "./types.js";

interface CreateCliOptions {
  backend?: string;
  frontend?: string;
  fullstack?: string;
  registry?: string;
  fromLocal?: string;
  git: boolean;
  force?: boolean;
}

function handleCancel<T>(value: T): Exclude<T, symbol> {
  if (p.isCancel(value)) {
    p.cancel("Operation cancelled.");
    process.exit(0);
  }
  return value as Exclude<T, symbol>;
}

function validateProjectName(value: string | undefined): string | undefined {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) return "Project name is required.";
  if (!/^[a-zA-Z0-9._/-]+$/.test(trimmed)) {
    return "Use only letters, numbers, dots, dashes, or underscores.";
  }
  return undefined;
}

function printTemplates(registry: TemplateRegistry): void {
  const sections: Array<[string, TemplateEntry[]]> = [
    ["Backend", registry.backend],
    ["Frontend", registry.frontend],
    ["Fullstack", registry.fullstack],
  ];

  console.log();
  for (const [title, list] of sections) {
    console.log(pc.bold(pc.cyan(title)));
    if (list.length === 0) {
      console.log(pc.dim("  (none)"));
    } else {
      for (const t of list) {
        const source = t.subpath ? `${t.repo}/${t.subpath}` : t.repo;
        console.log(
          `  ${pc.green(t.id.padEnd(16))} ${t.name} ${pc.dim(`— ${t.description}`)}`,
        );
        console.log(`  ${" ".repeat(16)} ${pc.dim(source)}`);
      }
    }
    console.log();
  }
}

function formatNextSteps(plan: ScaffoldPlan): string {
  const lines: string[] = [];
  const dirLabel = plan.projectName;

  if (plan.mode === "separated" && plan.backend && plan.frontend) {
    lines.push(pc.bold("Backend:"));
    lines.push(`  cd ${dirLabel}/backend`);
    for (const cmd of plan.backend.nextSteps ?? []) {
      lines.push(`  ${cmd}`);
    }
    lines.push("");
    lines.push(pc.bold("Frontend:"));
    lines.push(`  cd ${dirLabel}/frontend`);
    for (const cmd of plan.frontend.nextSteps ?? []) {
      lines.push(`  ${cmd}`);
    }
  } else {
    const selected = plan.fullstack ?? plan.backend ?? plan.frontend;
    lines.push(`cd ${dirLabel}`);
    for (const cmd of selected?.nextSteps ?? []) {
      lines.push(cmd);
    }
  }

  return lines.join("\n");
}

async function resolvePlan(
  projectNameArg: string | undefined,
  options: CreateCliOptions,
  registry: TemplateRegistry,
): Promise<ScaffoldPlan> {
  const hasStackFlags = Boolean(
    options.backend || options.frontend || options.fullstack,
  );

  if (options.fullstack && (options.backend || options.frontend)) {
    throw new Error(
      "Cannot combine --fullstack with --backend or --frontend.",
    );
  }

  let projectName = projectNameArg?.trim();
  if (!projectName) {
    projectName = handleCancel(
      await p.text({
        message: "What is your project name?",
        placeholder: "my-app",
        validate: validateProjectName,
      }),
    ).trim();
  } else {
    const err = validateProjectName(projectName);
    if (err) throw new Error(err);
  }

  const targetDir = resolve(process.cwd(), projectName);
  const displayName = basename(targetDir);

  let mode: ScaffoldMode;
  let backend: TemplateEntry | undefined;
  let frontend: TemplateEntry | undefined;
  let fullstack: TemplateEntry | undefined;

  if (hasStackFlags) {
    if (options.fullstack) {
      mode = "fullstack";
      fullstack = findTemplate(registry, "fullstack", options.fullstack);
    } else if (options.backend && options.frontend) {
      mode = "separated";
      backend = findTemplate(registry, "backend", options.backend);
      frontend = findTemplate(registry, "frontend", options.frontend);
    } else if (options.backend) {
      mode = "backend-only";
      backend = findTemplate(registry, "backend", options.backend);
    } else {
      mode = "frontend-only";
      frontend = findTemplate(registry, "frontend", options.frontend!);
    }
  } else {
    mode = handleCancel(
      await p.select<ScaffoldMode>({
        message: "How do you want to structure your app?",
        options: [
          {
            value: "separated",
            label: "Separated (Backend + Frontend)",
            hint: "Clones into backend/ and frontend/",
          },
          {
            value: "fullstack",
            label: "Fullstack",
            hint: "Single fullstack application",
          },
          {
            value: "backend-only",
            label: "Backend only",
            hint: "API / server starter",
          },
          {
            value: "frontend-only",
            label: "Frontend only",
            hint: "Client / web app starter",
          },
        ],
      }),
    );

    if (mode === "separated" || mode === "backend-only") {
      const backendId = handleCancel(
        await p.select<string>({
          message: "Choose a backend stack:",
          options: registry.backend.map((t) => ({
            value: t.id,
            label: t.name,
            hint: t.description,
          })),
        }),
      );
      backend = findTemplate(registry, "backend", backendId);
    }

    if (mode === "separated" || mode === "frontend-only") {
      const frontendId = handleCancel(
        await p.select<string>({
          message: "Choose a frontend stack:",
          options: registry.frontend.map((t) => ({
            value: t.id,
            label: t.name,
            hint: t.description,
          })),
        }),
      );
      frontend = findTemplate(registry, "frontend", frontendId);
    }

    if (mode === "fullstack") {
      const fullstackId = handleCancel(
        await p.select<string>({
          message: "Choose a fullstack starter:",
          options: registry.fullstack.map((t) => ({
            value: t.id,
            label: t.name,
            hint: t.description,
          })),
        }),
      );
      fullstack = findTemplate(registry, "fullstack", fullstackId);
    }
  }

  return {
    projectName: displayName,
    targetDir,
    mode,
    backend,
    frontend,
    fullstack,
    initGit: options.git,
    fromLocal: options.fromLocal,
    force: Boolean(options.force),
  };
}

async function runCreate(
  projectNameArg: string | undefined,
  options: CreateCliOptions,
): Promise<void> {
  p.intro(pc.bgCyan(pc.black(" quickapp ")));

  try {
    const registry = await loadRegistry(options.registry);
    const plan = await resolvePlan(projectNameArg, options, registry);

    const spinner = p.spinner();
    let activeSpinner = false;

    const result = await runScaffold(plan, {
      onStepStart(label) {
        spinner.start(label);
        activeSpinner = true;
      },
      onStepDone(label) {
        if (activeSpinner) {
          spinner.stop(label);
          activeSpinner = false;
        }
      },
    });

    if (result.envFilesCreated.length > 0) {
      p.log.info(
        `Created ${result.envFilesCreated.join(", ")} from .env.example`,
      );
    }

    p.note(formatNextSteps(plan), "Next steps");
    p.outro(pc.green(`Done! Project created at ${result.targetDir}`));
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    p.log.error(message);
    process.exit(1);
  }
}

const program = new Command();

program
  .name("quickapp")
  .description(
    "Single-command CLI to clone backend, frontend, or fullstack starter apps",
  )
  .version(pkg.version);

program
  .argument("[project-name]", "Name or directory for the new project")
  .option("-b, --backend <id>", "Backend template id (e.g. fastapi, go)")
  .option(
    "-f, --frontend <id>",
    "Frontend template id (e.g. tanstack, react-router, sveltekit)",
  )
  .option(
    "-s, --fullstack <id>",
    "Fullstack template id (e.g. tanstack, sveltekit, react-router, django)",
  )
  .option(
    "-r, --registry <path-or-url>",
    "Path or URL to a custom templates.json registry",
  )
  .option(
    "--from-local <dir>",
    "Copy monorepo templates from a local directory instead of cloning over git",
  )
  .option("--no-git", "Skip initializing a new git repository")
  .option("--force", "Overwrite target directory if it already exists")
  .action(runCreate);

program
  .command("list")
  .description("List all available starter templates")
  .option(
    "-r, --registry <path-or-url>",
    "Path or URL to a custom templates.json registry",
  )
  .action(async (opts: { registry?: string }) => {
    try {
      const registry = await loadRegistry(opts.registry);
      printTemplates(registry);
    } catch (err) {
      console.error(pc.red(err instanceof Error ? err.message : String(err)));
      process.exit(1);
    }
  });

program.parse();
