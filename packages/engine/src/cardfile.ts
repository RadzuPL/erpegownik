import { z } from 'zod';
import { rulesSchema, type RulesSettings } from './settings';

/**
 * The file a card is exported to and imported from (`*.erpegownik.json`). It holds what belongs to the card itself: the
 * typed values, the optional rules of the card, the picture and, when asked for, the session notes. It never holds where
 * the rolls of the card go (that is a Discord server and channel of the server it was made on), who the owner is, or ids
 * of the database. An import always makes a NEW card, whatever the file says.
 */

export const CARD_FILE_FORMAT = 'erpegownik-card';
/** Files written before the app was renamed (Charmancer) are still read; nothing writes them any more. */
export const CARD_FILE_LEGACY_FORMATS = ['charmancer-card'] as const;
/** Raise it when the layout of the file changes in a way that an older reader would misread. */
export const CARD_FILE_VERSION = 1;

export const CARD_FILE_NOTE_TITLE = 100;
export const CARD_FILE_NOTE_BODY = 50_000;
export const CARD_FILE_MAX_NOTES = 300;

const fileNote = z.object({
  title: z.string().max(CARD_FILE_NOTE_TITLE),
  body: z.string().max(CARD_FILE_NOTE_BODY),
  createdAt: z.string().max(40).optional(),
  updatedAt: z.string().max(40).optional(),
});

export const cardFileSchema = z.object({
  format: z.enum([CARD_FILE_FORMAT, ...CARD_FILE_LEGACY_FORMATS]),
  formatVersion: z.number().int().min(1),
  exportedAt: z.string().max(40).optional(),
  /** Version of the app that wrote the file; for people only. */
  app: z.string().max(40).optional(),
  template: z.object({ id: z.string().min(1).max(100), version: z.number().int().min(0) }),
  /** For people only: the name that the card has is worked out from the values. */
  name: z.string().max(200).optional(),
  values: z.record(z.string(), z.unknown()),
  rules: rulesSchema.optional(),
  picture: z.object({ mime: z.string().max(40), data: z.string() }).optional(),
  /** Present only when the notes were exported; newest first, as in the app. */
  notes: z.array(fileNote).max(CARD_FILE_MAX_NOTES).optional(),
});

export type CardFile = z.output<typeof cardFileSchema>;

export interface CardFileParts {
  appVersion: string;
  template: { id: string; version: number };
  name: string;
  values: Record<string, unknown>;
  rules: RulesSettings;
  picture?: { mime: string; data: string } | undefined;
  /** Leave out to export without notes. */
  notes?: { title: string; body: string; createdAt: string; updatedAt: string }[] | undefined;
  now?: Date;
}

export function makeCardFile(p: CardFileParts): CardFile {
  return {
    format: CARD_FILE_FORMAT,
    formatVersion: CARD_FILE_VERSION,
    exportedAt: (p.now ?? new Date()).toISOString(),
    app: p.appVersion,
    template: p.template,
    name: p.name,
    values: p.values,
    rules: p.rules,
    ...(p.picture ? { picture: p.picture } : {}),
    ...(p.notes ? { notes: p.notes } : {}),
  };
}

export type CardFileError = 'invalid_import' | 'unsupported_format' | 'invalid_note';

/**
 * Reads what came in. The answer is a code the API passes on: a file that is not a card of this app at all, one written by
 * a newer layout of the file than this app knows, or one whose notes are too long or too many.
 */
export function parseCardFile(raw: unknown): { ok: true; file: CardFile } | { ok: false; error: CardFileError } {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { ok: false, error: 'invalid_import' };
  const o = raw as Record<string, unknown>;
  if (o['format'] !== CARD_FILE_FORMAT && !(CARD_FILE_LEGACY_FORMATS as readonly unknown[]).includes(o['format'])) return { ok: false, error: 'invalid_import' };
  if (typeof o['formatVersion'] === 'number' && o['formatVersion'] > CARD_FILE_VERSION) return { ok: false, error: 'unsupported_format' };
  const r = cardFileSchema.safeParse(raw);
  if (r.success) return { ok: true, file: r.data };
  return { ok: false, error: r.error.issues.some((i) => i.path[0] === 'notes') ? 'invalid_note' : 'invalid_import' };
}
