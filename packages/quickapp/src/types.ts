export type TemplateCategory = "backend" | "frontend" | "fullstack";

export type ScaffoldMode =
  | "separated"
  | "fullstack"
  | "backend-only"
  | "frontend-only";

export interface TemplateEntry {
  id: string;
  name: string;
  description: string;
  /** GitHub "owner/repo" shorthand or full Git URL (HTTPS/SSH) */
  repo: string;
  /** Branch, tag, or commit ref (defaults to registry.defaultRef or "main") */
  ref?: string;
  /** Optional subdirectory inside a monorepo (e.g. "apps/backend-fastapi") */
  subpath?: string;
  /** Helpful commands printed after scaffolding */
  nextSteps?: string[];
}

export interface TemplateRegistry {
  defaultRepo?: string;
  defaultRef?: string;
  backend: TemplateEntry[];
  frontend: TemplateEntry[];
  fullstack: TemplateEntry[];
}

export interface CloneOptions {
  /** Copy monorepo templates from a local root directory instead of cloning over git */
  fromLocal?: string;
  /** Fallback git ref when a template does not specify one */
  defaultRef?: string;
}

export interface ScaffoldPlan {
  projectName: string;
  targetDir: string;
  mode: ScaffoldMode;
  backend?: TemplateEntry;
  frontend?: TemplateEntry;
  fullstack?: TemplateEntry;
  initGit: boolean;
  fromLocal?: string;
  force: boolean;
}
