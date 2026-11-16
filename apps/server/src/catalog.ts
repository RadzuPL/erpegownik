import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  LOCALES,
  systemSchema,
  templateSchema,
  validateTemplate,
  type Labels,
  type Locale,
  type Template,
} from '@chronomancer/engine';

export interface LoadedTemplate {
  template: Template;
  labels: Record<Locale, Labels>;
}

export interface SystemInfo {
  id: string;
  name: Record<string, string>;
  variants: Array<{ id: string; name: Record<string, string>; templateId: string; version: number }>;
}

export interface Catalog {
  systems: SystemInfo[];
  templates: Map<string, LoadedTemplate>;
}

const readJson = (file: string): unknown => JSON.parse(readFileSync(file, 'utf8'));

/** Loads every `templates/<system>/system.json` with its variants and PL/EN labels. Fails loudly on any mistake. */
export function loadCatalog(dir: string): Catalog {
  if (!existsSync(dir)) throw new Error(`Templates directory not found: ${dir}`);
  const systems: SystemInfo[] = [];
  const templates = new Map<string, LoadedTemplate>();

  for (const entry of readdirSync(dir).sort()) {
    const sysDir = join(dir, entry);
    if (!statSync(sysDir).isDirectory() || !existsSync(join(sysDir, 'system.json'))) continue;
    const system = systemSchema.parse(readJson(join(sysDir, 'system.json')));
    if (system.id !== entry) throw new Error(`Directory "${entry}" holds system "${system.id}"`);
    const info: SystemInfo = { id: system.id, name: system.name, variants: [] };

    for (const variant of system.variants) {
      const where = `${system.id}/${variant.file}`;
      const template = templateSchema.parse(readJson(join(sysDir, `${variant.file}.json`)));
      if (template.system !== system.id || template.variant !== variant.id) {
        throw new Error(`Template ${where} does not match its system entry`);
      }
      const problems = validateTemplate(template);
      if (problems.length) throw new Error(`Template ${where} is invalid:\n- ${problems.join('\n- ')}`);
      const labels = {} as Record<Locale, Labels>;
      for (const loc of LOCALES) labels[loc] = readJson(join(sysDir, `${variant.file}.${loc}.json`)) as Labels;
      if (templates.has(template.id)) throw new Error(`Duplicate template id ${template.id}`);
      templates.set(template.id, { template, labels });
      info.variants.push({ id: variant.id, name: variant.name, templateId: template.id, version: template.version });
    }
    systems.push(info);
  }
  if (systems.length === 0) throw new Error(`No systems found in ${dir}`);
  return { systems, templates };
}
