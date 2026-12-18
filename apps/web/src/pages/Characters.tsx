import { useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError, type CardTag, type CharacterSummary } from '../api';
import { useAuth } from '../auth';
import { EMPTY_FILTERS, filtersActive, loadFilters, matches, NO_CAMPAIGN, saveFilters, TagEditor, TagManager, type CardFilters } from '../card-tags';
import { useI18n } from '../i18n';
import { Link } from '../router';
import { SharePanel } from '../sheet/share';
import { Hint } from '../ui';

export function Characters() {
  const { t, err, lang, date } = useI18n();
  const { catalog: systems } = useAuth();
  const [list, setList] = useState<CharacterSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [exporting, setExporting] = useState<string | null>(null);
  const [sharing, setSharing] = useState<string | null>(null);
  const [tagging, setTagging] = useState<string | null>(null);
  const [managing, setManaging] = useState(false);
  const [tags, setTags] = useState<CardTag[]>([]);
  const [filters, setFiltersState] = useState<CardFilters>(loadFilters);
  const [search, setSearch] = useState('');
  const [withNotes, setWithNotes] = useState(false);
  const [imported, setImported] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  /** Reads a file made by "Export" and sends it to the server, which makes a new card of it. */
  async function importFile(file: File) {
    setError(null);
    setImported(null);
    if (file.size > 16_000_000) {
      setError(err('too_large'));
      return;
    }
    let data: unknown;
    try {
      data = JSON.parse(await file.text());
    } catch {
      setError(err('invalid_import'));
      return;
    }
    try {
      const r = await api<{ character: CharacterSummary; notes: number }>('POST', '/api/characters/import', data);
      setList((l) => [r.character, ...(l ?? [])]);
      const name = r.character.name || t('cards.unnamed');
      setImported(r.notes > 0 ? t('cards.importedNotes', { name, n: String(r.notes) }) : t('cards.imported', { name }));
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    }
  }

  useEffect(() => {
    api<{ characters: CharacterSummary[]; tags?: CardTag[] }>('GET', '/api/characters').then(
      (r) => {
        setList(r.characters);
        setTags(r.tags ?? []);
      },
      (e) => setError(err(e instanceof ApiError ? e.code : 'default')),
    );
  }, []);

  const setFilters = (f: CardFilters) => {
    setFiltersState(f);
    saveFilters(f);
  };

  // A remembered tag or campaign that is gone (deleted, or the sheet left the campaign) is dropped, so it cannot hide every sheet.
  useEffect(() => {
    if (list === null) return;
    const tagIds = new Set(tags.map((x) => x.id));
    const campIds = new Set(list.flatMap((c) => (c.campaigns ?? []).map((x) => x.id)));
    const next = {
      ...filters,
      tags: filters.tags.filter((id) => tagIds.has(id)),
      campaign: filters.campaign && filters.campaign !== NO_CAMPAIGN && !campIds.has(filters.campaign) ? '' : filters.campaign,
    };
    if (next.tags.length !== filters.tags.length || next.campaign !== filters.campaign) setFilters(next);
  }, [list, tags]);

  const systemOf = (templateId: string): string => systems.find((s) => s.variants.some((v) => v.templateId === templateId))?.id ?? templateId;

  // What the selects offer: only the systems and campaigns that one's own sheets have.
  const systemOptions = useMemo(() => {
    const ids = [...new Set((list ?? []).map((c) => systemOf(c.templateId)))];
    return ids.map((id) => ({ id, name: systems.find((s) => s.id === id)?.name[lang] ?? id })).sort((a, b) => a.name.localeCompare(b.name, lang));
  }, [list, systems, lang]);
  const campaignOptions = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of list ?? []) for (const x of c.campaigns ?? []) m.set(x.id, x.name);
    return [...m].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, lang));
  }, [list, lang]);
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of list ?? []) for (const id of c.tags ?? []) m.set(id, (m.get(id) ?? 0) + 1);
    return m;
  }, [list]);
  const tagName = useMemo(() => new Map(tags.map((x) => [x.id, x.name])), [tags]);
  // The sheet whose tags are open stays in view even when a change takes it out of the filters.
  const shown = (list ?? []).filter((c) => c.id === tagging || matches(c, filters, search, systemOf));
  const narrowed = filtersActive(filters) || search.trim() !== '';

  const toggleTag = (id: string) =>
    setFilters({ ...filters, untagged: false, tags: filters.tags.includes(id) ? filters.tags.filter((x) => x !== id) : [...filters.tags, id] });

  const systemLabel = (templateId: string): string => {
    for (const s of systems) {
      const v = s.variants.find((x) => x.templateId === templateId);
      if (v) return `${s.name[lang] ?? s.id} · ${v.name[lang] ?? v.id}`;
    }
    return templateId;
  };

  async function remove(id: string) {
    try {
      await api('DELETE', `/api/characters/${id}`);
      setList((l) => (l ? l.filter((c) => c.id !== id) : l));
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    } finally {
      setConfirming(null);
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <h1>{t('cards.title')}</h1>
        <div className="btn-row">
          <input
            ref={fileInput}
            type="file"
            name="import-file"
            accept=".json,application/json"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void importFile(file);
            }}
          />
          <button type="button" className="btn" onClick={() => fileInput.current?.click()}>
            {t('cards.import')}
          </button>
          <Link to="/cards/new" className="btn primary">
            + {t('cards.new')}
          </Link>
        </div>
      </div>
      {error && <p className="msg error" role="alert">{error}</p>}
      {imported && <p className="msg ok" role="status">{imported}</p>}
      {list === null && !error && <p className="muted">{t('common.loading')}</p>}
      {list && list.length === 0 && <p className="empty">{t('cards.empty')}</p>}
      {list && list.length > 0 && (
        <div className="card-filter-box">
          <div className="filters card-filters">
            <label className="form-field">
              <span>{t('cards.filter.search')}</span>
              <input type="search" name="card-search" maxLength={60} value={search} onChange={(e) => setSearch(e.target.value)} />
            </label>
            {systemOptions.length > 1 && (
              <label className="form-field">
                <span>{t('cards.filter.system')}</span>
                <select name="card-system" value={filters.system} onChange={(e) => setFilters({ ...filters, system: e.target.value })}>
                  <option value="">{t('cards.filter.allSystems')}</option>
                  {systemOptions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {campaignOptions.length > 0 && (
              <label className="form-field">
                <span>{t('cards.filter.campaign')}</span>
                <select name="card-campaign" value={filters.campaign} onChange={(e) => setFilters({ ...filters, campaign: e.target.value })}>
                  <option value="">{t('cards.filter.allCampaigns')}</option>
                  <option value={NO_CAMPAIGN}>{t('cards.filter.noCampaign')}</option>
                  {campaignOptions.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <div className="tag-bar" role="group" aria-label={t('cards.filter.tags')}>
            <div className="tag-chips">
              {tags.map((tag) => (
                <button
                  key={tag.id}
                  type="button"
                  className={`tag-chip${filters.tags.includes(tag.id) ? ' on' : ''}`}
                  aria-pressed={filters.tags.includes(tag.id)}
                  data-filter-tag={tag.name}
                  onClick={() => toggleTag(tag.id)}
                >
                  {tag.name} <span className="tag-n">{counts.get(tag.id) ?? 0}</span>
                </button>
              ))}
              {tags.length > 0 && (
                <button
                  type="button"
                  className={`tag-chip dashed${filters.untagged ? ' on' : ''}`}
                  aria-pressed={filters.untagged}
                  data-filter-tag=""
                  onClick={() => setFilters({ ...filters, tags: [], untagged: !filters.untagged })}
                >
                  {t('cards.filter.untagged')}
                </button>
              )}
              <Hint text={t('cards.filter.hint')} />
            </div>
            <div className="tag-bar-end">
              {narrowed && (
                <>
                  <span className="muted small" role="status">
                    {t('cards.filter.shown', { n: String(shown.length), total: String(list.length) })}
                  </span>
                  <button
                    type="button"
                    className="btn sm ghost"
                    data-action="clear-filters"
                    onClick={() => {
                      setFilters(EMPTY_FILTERS);
                      setSearch('');
                    }}
                  >
                    {t('cards.filter.clear')}
                  </button>
                </>
              )}
              <button type="button" className={`btn sm${managing ? ' on' : ''}`} aria-expanded={managing} data-action="manage-tags" onClick={() => setManaging(!managing)}>
                {t('cards.tags.manage')}
              </button>
            </div>
          </div>
          {managing && <TagManager tags={tags} counts={counts} onChange={(next) => {
            const ids = new Set(next.map((x) => x.id));
            setTags(next);
            setList((l) => l && l.map((c) => ({ ...c, tags: (c.tags ?? []).filter((id) => ids.has(id)) })));
          }} />}
        </div>
      )}
      {list && list.length > 0 && shown.length === 0 && <p className="empty">{t('cards.filter.nothing')}</p>}
      <ul className="cards">
        {shown.map((c) => (
          <li key={c.id} className="card-item">
            <Link to={`/c/${c.id}`} className={`card-main${c.avatarVersion ? ' has-avatar' : ''}`}>
              {c.avatarVersion && <img className="card-avatar" src={`/api/characters/${encodeURIComponent(c.id)}/avatar?v=${encodeURIComponent(c.avatarVersion)}`} alt="" />}
              <strong>{c.name || t('cards.unnamed')}</strong>
              <span className="muted">{systemLabel(c.templateId)}</span>
              <span className="muted small">
                {t('cards.updated')}: {date(c.updatedAt)}
                {c.receivedFrom && ` · ${t('cards.receivedFrom', { who: c.receivedFrom })}`}
              </span>
              {(c.tags ?? []).length > 0 && (
                <span className="card-tags">
                  {(c.tags ?? []).map((id) => (
                    <span key={id} className="tag-label">
                      {tagName.get(id)}
                    </span>
                  ))}
                </span>
              )}
            </Link>
            <div className="card-actions">
              {confirming === c.id ? (
                <>
                  <button type="button" className="btn danger" onClick={() => void remove(c.id)}>
                    {t('common.confirm')}
                  </button>
                  <button type="button" className="btn ghost" onClick={() => setConfirming(null)}>
                    {t('common.cancel')}
                  </button>
                </>
              ) : (
                <>
                  <button type="button" className={`btn${tagging === c.id ? ' on' : ''}`} data-action="tags" aria-expanded={tagging === c.id} onClick={() => { setTagging(tagging === c.id ? null : c.id); setExporting(null); setSharing(null); setError(null); }}>
                    {t('cards.tags.button')}
                  </button>
                  <button type="button" className="btn" onClick={() => { setExporting(exporting === c.id ? null : c.id); setSharing(null); setTagging(null); setError(null); }}>
                    {t('cards.export')}
                  </button>
                  <button type="button" className="btn" onClick={() => { setSharing(sharing === c.id ? null : c.id); setExporting(null); setTagging(null); setError(null); }}>
                    {t('share.button')}
                  </button>
                  <button type="button" className="btn" onClick={() => setConfirming(c.id)}>
                    {t('common.delete')}
                  </button>
                </>
              )}
            </div>
            {exporting === c.id && (
              <div className="send-copy">
                <strong>{t('cards.exportTitle', { name: c.name || t('cards.unnamed') })}</strong>
                <a className="btn primary sm" download href={`/api/characters/${encodeURIComponent(c.id)}/export${withNotes ? '?notes=1' : ''}`}>
                  {t('cards.exportGo')}
                </a>
                <a className="btn sm" target="_blank" rel="noopener" href={`/c/${encodeURIComponent(c.id)}/print?auto=1${withNotes ? '&notes=1' : ''}`}>
                  {t('cards.exportPdf')}
                </a>
                <label className="check-inline">
                  <input type="checkbox" name="export-notes" checked={withNotes} onChange={(e) => setWithNotes(e.target.checked)} />
                  {t('cards.exportNotes')}
                </label>
                <span className="muted small block">{t('cards.exportHint')}</span>
              </div>
            )}
            {sharing === c.id && <SharePanel cardId={c.id} name={c.name} />}
            {tagging === c.id && (
              <TagEditor
                card={c}
                tags={tags}
                onSaved={(next, cardTags) => {
                  setTags(next);
                  setList((l) => l && l.map((x) => (x.id === c.id ? { ...x, tags: cardTags } : x)));
                }}
              />
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
