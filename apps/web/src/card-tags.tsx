import { useState } from 'react';
import { api, ApiError, type CardTag, type CharacterSummary } from './api';
import { getPref, setPref } from './consent';
import { useI18n } from './i18n';
import { Hint } from './ui';

/** The filters of *My sheets*: kept as a preference (`getPref`), so they are remembered only when the person allowed that. */
export interface CardFilters {
  /** A catalog system id, '' for every system. */
  system: string;
  /** A campaign id, '' for every campaign, NO_CAMPAIGN for the sheets put into none. */
  campaign: string;
  /** Tag ids; a sheet must carry every one of them. */
  tags: string[];
  /** Only the sheets with no tag at all (never together with `tags`). */
  untagged: boolean;
}

export const NO_CAMPAIGN = '-';
const PREF = 'erpegownik.cardFilters';
export const EMPTY_FILTERS: CardFilters = { system: '', campaign: '', tags: [], untagged: false };

export function loadFilters(): CardFilters {
  try {
    const raw = JSON.parse(getPref(PREF) ?? 'null') as Partial<CardFilters> | null;
    if (!raw || typeof raw !== 'object') return EMPTY_FILTERS;
    return {
      system: typeof raw.system === 'string' ? raw.system : '',
      campaign: typeof raw.campaign === 'string' ? raw.campaign : '',
      tags: Array.isArray(raw.tags) ? raw.tags.filter((x): x is string => typeof x === 'string') : [],
      untagged: raw.untagged === true,
    };
  } catch {
    return EMPTY_FILTERS;
  }
}

export function saveFilters(f: CardFilters): void {
  const empty = !f.system && !f.campaign && f.tags.length === 0 && !f.untagged;
  setPref(PREF, empty ? null : JSON.stringify(f));
}

export const filtersActive = (f: CardFilters): boolean => !!f.system || !!f.campaign || f.tags.length > 0 || f.untagged;

/** Does `c` pass the filters (and the typed search, which is not remembered)? `systemOf` maps a template id to its catalog system. */
export function matches(c: CharacterSummary, f: CardFilters, search: string, systemOf: (templateId: string) => string): boolean {
  if (f.system && systemOf(c.templateId) !== f.system) return false;
  const camps = c.campaigns ?? [];
  if (f.campaign === NO_CAMPAIGN ? camps.length > 0 : f.campaign && !camps.some((x) => x.id === f.campaign)) return false;
  const tags = c.tags ?? [];
  if (f.untagged && tags.length > 0) return false;
  if (!f.tags.every((id) => tags.includes(id))) return false;
  const q = search.trim().toLocaleLowerCase();
  return !q || c.name.toLocaleLowerCase().includes(q);
}

const codeOf = (e: unknown) => (e instanceof ApiError ? e.code : 'default');

/**
 * The tags of one sheet, under its row on *My sheets*: every tag of the person as a chip to tap (on or off, saved at once) and a
 * field for a new one. Big targets on purpose: this is how tags are given on a phone.
 */
export function TagEditor({
  card,
  tags,
  onSaved,
}: {
  card: CharacterSummary;
  tags: CardTag[];
  onSaved: (tags: CardTag[], cardTags: string[]) => void;
}) {
  const { t, err } = useI18n();
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const on = new Set(card.tags ?? []);

  async function save(names: string[]): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ tags: CardTag[]; cardTags: string[] }>('PUT', `/api/characters/${encodeURIComponent(card.id)}/tags`, { tags: names });
      onSaved(r.tags, r.cardTags);
      return true;
    } catch (e) {
      setError(err(codeOf(e)));
      return false;
    } finally {
      setBusy(false);
    }
  }

  const namesOn = () => tags.filter((x) => on.has(x.id)).map((x) => x.name);

  return (
    <div className="tag-editor" data-tags-for={card.id}>
      <strong>
        {t('cards.tags.title', { name: card.name || t('cards.unnamed') })} <Hint text={t('cards.tags.hint')} />
      </strong>
      {tags.length > 0 && (
        <div className="tag-chips big">
          {tags.map((tag) => (
            <button
              key={tag.id}
              type="button"
              className={`tag-chip${on.has(tag.id) ? ' on' : ''}`}
              aria-pressed={on.has(tag.id)}
              data-tag={tag.name}
              disabled={busy}
              onClick={() => void save(on.has(tag.id) ? namesOn().filter((n) => n !== tag.name) : [...namesOn(), tag.name])}
            >
              {tag.name}
            </button>
          ))}
        </div>
      )}
      <form
        className="tag-new"
        onSubmit={(e) => {
          e.preventDefault();
          const n = name.trim();
          if (!n) return;
          void save([...namesOn(), n]).then((ok) => ok && setName(''));
        }}
      >
        <input
          type="text"
          name="new-tag"
          value={name}
          maxLength={30}
          placeholder={t('cards.tags.new')}
          aria-label={t('cards.tags.new')}
          autoComplete="off"
          enterKeyHint="done"
          onChange={(e) => setName(e.target.value)}
        />
        <button type="submit" className="btn sm" disabled={busy || !name.trim()}>
          {t('cards.tags.add')}
        </button>
      </form>
      {error && <p className="msg error" role="alert">{error}</p>}
    </div>
  );
}

/** Rename and delete the person's tags (a deleted tag goes off every sheet; the sheets stay). */
export function TagManager({ tags, counts, onChange }: { tags: CardTag[]; counts: Map<string, number>; onChange: (tags: CardTag[]) => void }) {
  const { t, err } = useI18n();
  const [asking, setAsking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function rename(tag: CardTag, name: string, input: HTMLInputElement) {
    const n = name.trim().replace(/\s+/g, ' ');
    if (n === tag.name) return;
    setError(null);
    try {
      const r = await api<{ tags: CardTag[] }>('PATCH', `/api/card-tags/${encodeURIComponent(tag.id)}`, { name: n });
      onChange(r.tags);
    } catch (e) {
      input.value = tag.name;
      setError(err(codeOf(e)));
    }
  }

  async function remove(tag: CardTag) {
    setError(null);
    try {
      const r = await api<{ tags: CardTag[] }>('DELETE', `/api/card-tags/${encodeURIComponent(tag.id)}`);
      onChange(r.tags);
    } catch (e) {
      setError(err(codeOf(e)));
    } finally {
      setAsking(null);
    }
  }

  return (
    <section className="tag-manager panel">
      <h2>{t('cards.tags.manageTitle')}</h2>
      {tags.length === 0 && <p className="muted">{t('cards.tags.empty')}</p>}
      <ul>
        {tags.map((tag) => (
          <li key={tag.id} data-tag-row={tag.name}>
            <input
              key={tag.name}
              type="text"
              name="tag-name"
              defaultValue={tag.name}
              maxLength={30}
              aria-label={t('cards.tags.rename')}
              onBlur={(e) => void rename(tag, e.target.value, e.target)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur();
                if (e.key === 'Escape') {
                  e.currentTarget.value = tag.name;
                  e.currentTarget.blur();
                }
              }}
            />
            <span className="muted small tag-count">{counts.get(tag.id) ?? 0}</span>
            <button
              type="button"
              className={`btn sm${asking === tag.id ? ' danger' : ''}`}
              data-action="delete-tag"
              onClick={() => (asking === tag.id ? void remove(tag) : setAsking(tag.id))}
              onBlur={() => setAsking((a) => (a === tag.id ? null : a))}
            >
              {asking === tag.id ? t('cards.tags.deleteConfirm') : t('cards.tags.delete')}
            </button>
          </li>
        ))}
      </ul>
      {error && <p className="msg error" role="alert">{error}</p>}
    </section>
  );
}
