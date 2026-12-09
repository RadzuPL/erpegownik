import type { Fn } from '../expr';
import { coc7Functions } from './coc7';
import { dgFunctions } from './dg';

const registry: Record<string, Record<string, Fn>> = {
  coc7: coc7Functions,
  dg: dgFunctions,
};

export function getRuleFunctions(name: string | undefined): Record<string, Fn> {
  if (!name) return {};
  const fns = registry[name];
  if (!fns) throw new Error(`Unknown rules module "${name}"`);
  return fns;
}

export function hasRules(name: string): boolean {
  return name in registry;
}
