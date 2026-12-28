import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import defaultTemplates from "../templates.json";
import type {
  TemplateCategory,
  TemplateEntry,
  TemplateRegistry,
} from "./types.js";

function isTemplateArray(value: unknown): value is TemplateEntry[] {
  return (
    Array.isArray(value) &&
    value.every(
      (item) =>
        typeof item === "object" &&
        item !== null &&
        typeof (item as TemplateEntry).id === "string" &&
        typeof (item as TemplateEntry).name === "string" &&
        typeof (item as TemplateEntry).repo === "string",
    )
  );
}

export function validateRegistry(data: unknown): TemplateRegistry {
  if (typeof data !== "object" || data === null) {
    throw new Error("Invalid template registry: expected a JSON object.");
  }

  const obj = data as Record<string, unknown>;
  const backend = obj.backend ?? [];
  const frontend = obj.frontend ?? [];
  const fullstack = obj.fullstack ?? [];

  if (
    !isTemplateArray(backend) ||
    !isTemplateArray(frontend) ||
    !isTemplateArray(fullstack)
  ) {
    throw new Error(
      "Invalid template registry: 'backend', 'frontend', and 'fullstack' must be arrays of templates with id, name, and repo.",
    );
  }

  return {
    defaultRepo:
      typeof obj.defaultRepo === "string" ? obj.defaultRepo : undefined,
    defaultRef:
      typeof obj.defaultRef === "string" ? obj.defaultRef : undefined,
    backend,
    frontend,
    fullstack,
  };
}

export async function loadRegistry(
  registrySource?: string,
): Promise<TemplateRegistry> {
  if (!registrySource) {
    return validateRegistry(defaultTemplates);
  }

  if (/^https?:\/\//i.test(registrySource)) {
    const res = await fetch(registrySource);
    if (!res.ok) {
      throw new Error(
        `Failed to fetch registry from ${registrySource} (HTTP ${res.status}).`,
      );
    }
    const json = await res.json();
    return validateRegistry(json);
  }

  const filePath = resolve(registrySource);
  const raw = await readFile(filePath, "utf8");
  return validateRegistry(JSON.parse(raw));
}

export function findTemplate(
  registry: TemplateRegistry,
  category: TemplateCategory,
  id: string,
): TemplateEntry {
  const list = registry[category];
  const match = list.find((t) => t.id === id);
  if (!match) {
    const available = list.map((t) => t.id).join(", ") || "(none)";
    throw new Error(
      `Unknown ${category} template "${id}". Available ${category} templates: ${available}`,
    );
  }
  return match;
}
