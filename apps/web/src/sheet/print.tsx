import { Fragment, useEffect, useMemo, useState } from 'react';
import {
  CardEvaluator,
  fifthOf,
  formatValue,
  halfOf,
  HEALTH_MARKS,
  healthBoxes,
  nameKey,
  usedKey,
  type DotsField,
  type Field,
  type Labels,
  type Locale,
  type LevelsField,
  type Section,
  type SkillField,
  type TableField,
  type TugField,
  type Val,
  type Values,
} from '@chronomancer/engine';
import { api, ApiError, type LoadedTemplate } from '../api';
import { useI18n, type TKey } from '../i18n';
import { Link } from '../router';
import { nameOf } from './tips';

/**
 * The print version of a sheet (`/c/:id/print`): every section of every tab, one after the other, with nothing but the
 * words and the numbers: no colours, no background, no buttons. It is laid out in columns, a section is not torn apart
 * between two columns or two pages, and the whole thing is made to take as few sheets of paper as it can. The browser's
 * own print dialog does the rest ("Save as PDF" is one of its printers), so the PDF has the same layout as the paper.
 */

type Row = Record<string, unknown>;
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

interface PrintCtx {
  ev: CardEvaluator;
  values: Values;
  labels: Labels;
  lang: Locale;
  t: (key: TKey, vars?: Record<string, string | number>) => string;
  /** What a "Player" field shows until something is typed in it. */
  ownerName: string;
}

interface PrintNote {
  id: string;
  title: string;
  body: string;
}

const L = (c: PrintCtx, key: string): string => c.labels[key] ?? key;
/** A value as it is written on paper: nothing at all (a blank to write in) when there is none. */
const shown = (c: PrintCtx, v: Val, format?: 'number' | 'dice' | 'name'): string => (v === null ? '' : formatValue(v, c.lang, format));

/** Consecutive fields that share a `group` are one block. */
function groupFields(fields: Field[]): Array<{ group?: string; fields: Field[] }> {
  const out: Array<{ group?: string; fields: Field[] }> = [];
  for (const f of fields) {
    const last = out[out.length - 1];
    if (f.group && last && last.group === f.group) last.fields.push(f);
    else out.push({ group: f.group, fields: [f] });
  }
  return out;
}

function Thresholds({ v, c }: { v: Val; c: PrintCtx }) {
  return (
    <span className="p-thr">
      <span title={c.t('sheet.half')}>
        ½<b>{halfOf(v) ?? ''}</b>
      </span>
      <span title={c.t('sheet.fifth')}>
        ⅕<b>{fifthOf(v) ?? ''}</b>
      </span>
    </span>
  );
}

function PSkill({ f, c }: { f: SkillField & { type: 'skill' }; c: PrintCtx }) {
  const v = c.ev.value(f.id);
  const spec = f.named ? str(c.values[nameKey(f.id)]).trim() : '';
  return (
    <div className="p-skill">
      <span className="p-tick">{f.mark ? (c.values[usedKey(f.id)] === true ? '☑' : '☐') : ''}</span>
      <span className="p-sname">
        {L(c, f.id)}
        {f.named && <span className="p-spec">{spec}</span>}
      </span>
      <span className="p-sbase">{f.base !== undefined ? `${String(f.base).padStart(2, '0')}%` : ''}</span>
      <span className="p-box">{shown(c, v)}</span>
      <span className="p-box">{halfOf(v) ?? ''}</span>
      <span className="p-box">{fifthOf(v) ?? ''}</span>
    </div>
  );
}

function PDots({ f, c }: { f: DotsField; c: PrintCtx }) {
  const cap = f.maxFrom ? c.ev.value(f.maxFrom) : null;
  const max = typeof cap === 'number' && cap >= 1 ? Math.min(f.max ?? 5, Math.round(cap)) : (f.max ?? 5);
  const raw = c.ev.value(f.id);
  const value = typeof raw === 'number' ? raw : 0;
  const temp = c.ev.tempDots(f.id);
  const [on, off] = f.shape === 'box' ? ['■', '□'] : ['●', '○'];
  return (
    <div className="p-dots">
      <span className="p-dots-label">{L(c, f.id)}</span>
      <span className="p-dots-row" aria-label={`${value}/${max}`}>
        {on.repeat(Math.min(value, max))}
        {off.repeat(Math.max(0, max - value))}
        {temp > 0 && <span className="p-temp"> +{temp}</span>}
      </span>
    </div>
  );
}

/** Two values on one line: the first from the left (full squares), the second from the right (crossed ones). */
function PTug({ f, c }: { f: TugField; c: PrintCtx }) {
  const whole = (id: string): number => {
    const v = c.ev.value(id);
    return typeof v === 'number' ? Math.max(0, Math.min(f.max, Math.round(v))) : 0;
  };
  const a = whole(f.id);
  const b = whole(f.other);
  return (
    <div className="p-tug">
      <span className="p-tug-head">
        <span>
          {L(c, f.id)} <b>{a}</b>
        </span>
        <span>
          <b>{b}</b> {L(c, f.other)}
        </span>
      </span>
      <span className="p-tug-line" aria-label={`${a} / ${b}`}>
        {'■'.repeat(a)}
        {'□'.repeat(Math.max(0, f.max - a - b))}
        {'✕'.repeat(b)}
      </span>
    </div>
  );
}

/** The cell of a row that was typed in, as it is read: the label of a picked option, the name of a picked extra skill. */
function cellText(f: TableField & { type: 'table' }, col: TableField['columns'][number], row: Row, cells: Record<string, Val>, c: PrintCtx): string {
  if (col.type === 'computed') return shown(c, cells[col.id] ?? null);
  if (col.type === 'choice') return row[col.id] ? L(c, `${f.id}.${col.id}.${str(row[col.id])}`) : '';
  if (col.type === 'select') {
    const picked = str(row[col.id]);
    if (!picked) return '';
    if (col.options.includes(picked)) return L(c, picked);
    // "table:rowid": an extra skill of the player, called by its kind and its name
    if (col.plus) {
      const table = c.ev.field(col.plus);
      const x = c.ev.extraSkills(col.plus).find((e) => e.ref === picked);
      if (x && table && table.type === 'table' && table.skills) {
        const kind = x.prefix ? L(c, `${col.plus}.${table.skills.prefix}.${x.prefix}`) : '';
        return kind && x.name ? `${kind} (${x.name})` : kind || x.name || c.t('sheet.skillUnnamed');
      }
    }
    return '';
  }
  if (col.type === 'text' || col.type === 'textarea') return str(row[col.id]);
  if (col.type === 'checkbox') return row[col.id] === 1 ? '☑' : '☐';
  if (col.type === 'supply') {
    // the boxes of a supply: the ones used are filled
    const total = typeof row[col.id] === 'number' ? Math.min(col.max ?? 12, row[col.id] as number) : 0;
    const used = typeof row[`${col.id}_used`] === 'number' ? Math.min(total, row[`${col.id}_used`] as number) : 0;
    return total > 0 ? '■'.repeat(used) + '□'.repeat(total - used) : '';
  }
  if (col.type === 'dots') {
    const max = col.max ?? 5;
    const v = typeof row[col.id] === 'number' ? Math.min(max, row[col.id] as number) : 0;
    return '●'.repeat(v) + '○'.repeat(max - v);
  }
  return typeof row[col.id] === 'number' ? String(row[col.id]) : shown(c, cells[col.id] ?? null);
}

function PTable({ f, c, showLabel }: { f: TableField & { type: 'table' }; c: PrintCtx; showLabel: boolean }) {
  const stored = c.values[f.id];
  const rows: Row[] = Array.isArray(stored) ? (stored as Row[]) : [];
  // two empty rows to write in by hand
  const blanks = 2;
  // a longer text of a row goes on a line of its own under the row
  const cols = f.columns.filter((col) => col.type !== 'textarea' || col.inline);
  const longCols = f.columns.filter((col) => col.type === 'textarea' && !col.inline);
  const widths = cols.some((col) => col.width !== undefined);
  return (
    <div className="p-tbl">
      {showLabel && <h3>{L(c, f.id)}</h3>}
      <table className={`p-table t-${f.id}${widths ? ' sized' : ''}`}>
        <thead>
          <tr>
            {cols.map((col) => (
              <th key={col.id} className={col.type === 'text' || col.type === 'textarea' || col.type === 'select' || col.type === 'choice' ? '' : 'num'} style={col.width !== undefined ? { width: `${col.width}%` } : undefined}>
                {L(c, `${f.id}.${col.id}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {(f.fixedRows ?? []).map((fr) => {
            const cells = c.ev.row(f.id, { fixedId: fr.id });
            return (
              <tr key={fr.id}>
                {cols.map((col) => {
                  const spec = fr.cells[col.id];
                  const v = cells[col.id] ?? null;
                  return (
                    <td key={col.id} className={col.type === 'text' || col.type === 'textarea' || col.type === 'select' || col.type === 'choice' ? '' : 'num'}>
                      {spec?.textKey ? L(c, spec.textKey) : shown(c, v)}
                    </td>
                  );
                })}
              </tr>
            );
          })}
          {rows.map((row, i) => {
            const cells = c.ev.row(f.id, { values: row });
            return (
              <Fragment key={`r${i}`}>
                <tr>
                  {cols.map((col) => (
                    <td key={col.id} className={col.type === 'text' || col.type === 'textarea' || col.type === 'select' || col.type === 'choice' ? '' : 'num'}>
                      {cellText(f, col, row, cells, c)}
                    </td>
                  ))}
                </tr>
                {longCols.map((col) =>
                  str(row[col.id]) ? (
                    <tr key={col.id} className="p-rowtext">
                      <td colSpan={cols.length}>{str(row[col.id])}</td>
                    </tr>
                  ) : null,
                )}
              </Fragment>
            );
          })}
          {Array.from({ length: blanks }, (_, i) => (
            <tr key={`b${i}`} className="blank">
              {cols.map((col) => (
                <td key={col.id} />
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PField({ f, c, sectionSize }: { f: Field; c: PrintCtx; sectionSize: number }) {
  switch (f.type) {
    case 'text': {
      // a mirror is the same value printed a second time: the print has it once, where the field itself is
      if (f.mirror) return null;
      const typed = f.options && str(c.values[f.id]) ? L(c, `${f.id}.${str(c.values[f.id])}`) : str(c.values[f.id]);
      return (
        <div className="p-fld p-text">
          <span className="p-lab">
            {L(c, f.id)}
            {f.mark && <span className="p-mark"> {c.values[`${f.id}_used`] === true ? '☑' : '☐'} {L(c, `${f.id}.mark`)}</span>}
          </span>
          <span className="p-val">{typed || (f.defaultFrom === 'account_name' ? c.ownerName : '')}</span>
        </div>
      );
    }
    case 'textarea':
      return (
        <div className="p-fld p-area">
          <span className="p-lab">
            {L(c, f.id)}
            {f.mark && <span className="p-mark"> {c.values[`${f.id}_used`] === true ? '☑' : '☐'} {L(c, `${f.id}.mark`)}</span>}
          </span>
          <span className="p-val p-long">{str(c.values[f.id])}</span>
        </div>
      );
    case 'checkbox':
      return (
        <div className="p-chk">
          <span>{c.values[f.id] === true ? '☑' : '☐'}</span> {L(c, f.id)}
        </div>
      );
    case 'number': {
      const v = c.ev.value(f.id);
      return (
        <div className="p-fld p-num">
          <span className="p-lab">{nameOf(c.labels, f.id)}</span>
          <span className="p-line">
            <span className="p-box">{shown(c, v)}</span>
            {f.thresholds && <Thresholds v={v} c={c} />}
          </span>
        </div>
      );
    }
    case 'skill':
      return <PSkill f={f} c={c} />;
    case 'dots':
      return <PDots f={f} c={c} />;
    case 'afterlife': {
      // OBSCURE: a dead character's back of the card, as text (the kind of ghost and the actions used); the switch itself says only that the character is dead
      if (f.part === 'switch') return c.values[f.id] === true ? <div className="p-chk"><span>☑</span> {L(c, f.id)}</div> : <></>;
      const kind = c.values[f.id];
      return (
        <div className="p-fld p-area">
          <span className="p-lab">{L(c, f.id)}{typeof kind === 'string' ? `: ${L(c, `${f.id}.${kind}`)}` : ''}</span>
          {typeof kind === 'string' && (
            <span className="p-val p-long">
              {[1, 2, 3].map((n) => `${c.values[`${f.id}_${kind}_${n}`] === true ? '☑' : '☐'} ${L(c, `${f.id}.${kind}.${n}`)}`).join('\n')}
            </span>
          )}
        </div>
      );
    }
    case 'tug':
      return <PTug f={f} c={c} />;
    case 'health': {
      // a box for every level with the mark of the damage in it (/, X, *), as on paper
      const boxes = healthBoxes(c.values[f.id], f.levels);
      return (
        <div className="p-fld p-health">
          <span className="p-lab">{L(c, f.id)}</span>
          <span className="p-val p-long">
            {boxes.map((b, i) => `[${HEALTH_MARKS[b] || ' '}] ${L(c, `${f.id}.level.${i + 1}`)}`).join('\n')}
          </span>
        </div>
      );
    }
    case 'levels': {
      const { rating, texts } = levelsOf(f, c);
      return (
        <div className="p-levels">
          {Array.from({ length: rating }, (_, i) => i + 1).map((n) => (
            <div key={n} className="p-fld p-area">
              <span className="p-lab">
                {(c.labels[`${f.id}.level`] ?? c.t('sheet.levelN', { n: '{n}' })).replace('{n}', String(n))} {'●'.repeat(n)}
              </span>
              <span className="p-val p-long">{texts[n - 1] ?? ''}</span>
            </div>
          ))}
        </div>
      );
    }
    case 'computed': {
      const v = c.ev.value(f.id);
      return (
        <div className="p-fld p-num">
          <span className="p-lab">{L(c, f.id)}</span>
          <span className="p-line">
            <span className="p-box p-calc">{f.format === 'name' && typeof v === 'number' ? L(c, `${f.id}.${v}`) : shown(c, v, f.format)}</span>
            {f.thresholds && <Thresholds v={v} c={c} />}
          </span>
        </div>
      );
    }
    case 'table':
      return <PTable f={f} c={c} showLabel={sectionSize > 1} />;
  }
}

/** The rating that a `levels` field follows, and the texts written for its dots (only those within the rating are printed). */
function levelsOf(f: LevelsField, c: PrintCtx): { rating: number; texts: string[] } {
  const v = c.ev.value(f.of);
  const rating = Math.max(0, Math.min(f.max, typeof v === 'number' ? Math.round(v) : 0));
  const raw = c.values[f.id];
  return { rating, texts: Array.isArray(raw) ? raw.map((x) => (typeof x === 'string' ? x : '')) : [] };
}

/**
 * A table with many columns, a long list of skills or a long list of traits in dots (which then run in columns of their own)
 * need the width of the page, not of one column.
 */
const isWide = (sec: Section): boolean =>
  sec.layout === 'skills' || sec.fields.filter((f) => f.type === 'dots').length > 12 || sec.fields.some((f) => f.type === 'table' && f.columns.length > 6);

function PSection({ sec, c }: { sec: Section; c: PrintCtx }) {
  const title = L(c, `section.${sec.id}`);
  let body;
  if (sec.layout === 'skills') {
    const skills = sec.fields.filter((f): f is SkillField & { type: 'skill' } => f.type === 'skill').sort((a, b) => L(c, a.id).localeCompare(L(c, b.id), c.lang));
    const rest = sec.fields.filter((f) => f.type !== 'skill');
    body = (
      <>
        <div className="p-skills">
          {skills.map((f) => (
            <PSkill key={f.id} f={f} c={c} />
          ))}
        </div>
        {rest.map((f) => (
          <PField key={f.id} f={f} c={c} sectionSize={sec.fields.length} />
        ))}
      </>
    );
  } else if (sec.layout === 'ratings') {
    // like a list of skills: the tick, the name, the level and what it works out to
    const rows = groupFields(sec.fields)
      .flatMap((g) => {
        const level = g.fields.find((f) => f.type === 'number');
        return level ? [{ level, tick: g.fields.find((f) => f.type === 'checkbox'), target: g.fields.find((f) => f.type === 'computed') }] : [];
      })
      .sort((a, b) => L(c, a.level.id).localeCompare(L(c, b.level.id), c.lang));
    body = (
      <div className="p-skills">
        {rows.map(({ level, tick, target }) => (
          <div key={level.id} className="p-skill p-rating">
            <span>{tick ? (c.values[tick.id] === true ? '☑' : '☐') : ''}</span>
            <span className="p-sname">{L(c, level.id)}</span>
            <span className="p-box">{formatValue(c.ev.value(level.id), c.lang)}</span>
            <span className="p-box">{target ? formatValue(c.ev.value(target.id), c.lang) : ''}</span>
          </div>
        ))}
      </div>
    );
  } else if (sec.layout === 'tabs') {
    // every group is a block of its own; one that has no dot and no text is left out of the paper
    body = (
      <div className="p-grid p-layout-tabs">
        {groupFields(sec.fields)
          .filter((g) => g.group)
          .map((g) => {
            const lv = g.fields.find((f): f is LevelsField & { type: 'levels' } => f.type === 'levels');
            const rating = lv ? levelsOf(lv, c).rating : 0;
            const text = g.fields.some((f) => f.type === 'textarea' && str(c.values[f.id]).trim() !== '');
            const written = lv ? levelsOf(lv, c).texts.slice(0, rating).some((t) => t.trim() !== '') : false;
            if (rating === 0 && !text && !written) return null;
            return (
              <div key={g.fields[0]!.id} className="p-group p-sphere">
                <h4>
                  {c.labels[`group.${g.group}`] ?? g.group} {rating > 0 ? '●'.repeat(rating) : ''}
                </h4>
                {g.fields
                  .filter((f) => f.type !== 'textarea' || str(c.values[f.id]).trim() !== '')
                  .map((f) => (
                    <PField key={f.id} f={f} c={c} sectionSize={sec.fields.length} />
                  ))}
              </div>
            );
          })}
      </div>
    );
  } else {
    body = (
      <div className={`p-grid p-layout-${sec.layout}`}>
        {groupFields(sec.fields).map((g) =>
          g.group ? (
            <div key={g.fields[0]!.id} className={`p-group${g.fields.every((f) => f.type === 'dots') ? ' dots-group' : ''}`}>
              {c.labels[`group.${g.group}`] && <h4>{c.labels[`group.${g.group}`]}</h4>}
              {g.fields.map((f) => (
                <PField key={f.id} f={f} c={c} sectionSize={sec.fields.length} />
              ))}
            </div>
          ) : (
            <PField key={g.fields[0]!.id} f={g.fields[0]!} c={c} sectionSize={sec.fields.length} />
          ),
        )}
      </div>
    );
  }
  return (
    <section className={`p-sec p-sec-${sec.id}${isWide(sec) ? ' p-wide' : ''}`}>
      <h2>{title}</h2>
      {body}
    </section>
  );
}

export function PrintCard({ id }: { id: string }) {
  const { t, err, lang, date } = useI18n();
  const params = new URLSearchParams(window.location.search);
  const wantNotes = params.get('notes') === '1';
  const auto = params.get('auto') === '1';
  const [card, setCard] = useState<{ name: string; templateId: string; values: Values; access: string; ownerName: string } | null>(null);
  const [loaded, setLoaded] = useState<LoadedTemplate | null>(null);
  const [notes, setNotes] = useState<PrintNote[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const r = await api<{ character: { name: string; templateId: string; values: Values; access?: string; owner?: { displayName?: string } } }>('GET', `/api/characters/${id}`);
        const tpl = await api<LoadedTemplate>('GET', `/api/templates/${r.character.templateId}`);
        let list: PrintNote[] = [];
        // the notes are the owner's alone: for anybody else the server says "not found", and the print has none
        if (wantNotes && (r.character.access ?? 'owner') === 'owner') {
          list = (await api<{ notes: PrintNote[] }>('GET', `/api/characters/${id}/notes`).catch(() => ({ notes: [] as PrintNote[] }))).notes;
        }
        if (!alive) return;
        setCard({ name: r.character.name, templateId: r.character.templateId, values: r.character.values ?? {}, access: r.character.access ?? 'owner', ownerName: r.character.owner?.displayName ?? '' });
        setLoaded(tpl);
        setNotes(list);
      } catch (e) {
        if (alive) setError(err(e instanceof ApiError ? (e.status === 404 ? 'not_found' : e.code) : 'default'));
      }
    })();
    return () => {
      alive = false;
    };
  }, [id, wantNotes]);

  // The page is white and plain on the screen too, so that what is seen is what will be on the paper.
  useEffect(() => {
    document.documentElement.classList.add('print-page');
    return () => document.documentElement.classList.remove('print-page');
  }, []);

  const c: PrintCtx | null = useMemo(
    () => (card && loaded ? { ev: new CardEvaluator(loaded.template, card.values), values: card.values, labels: loaded.labels[lang] ?? {}, lang, t, ownerName: card.ownerName } : null),
    [card, loaded, lang, t],
  );

  const name = card ? str(card.values['name']).trim() : '';
  useEffect(() => {
    if (!c) return;
    const old = document.title;
    document.title = name || t('sheet.untitled');
    // the title is the suggested name of a PDF file
    setReady(true);
    return () => {
      document.title = old;
    };
  }, [c, name, t]);

  // Opened from "Export": the print dialog opens by itself once the page is drawn (and fonts are in).
  useEffect(() => {
    if (!ready || !auto) return;
    let cancelled = false;
    void (document.fonts?.ready ?? Promise.resolve()).then(() => {
      if (!cancelled) window.setTimeout(() => window.print(), 300);
    });
    return () => {
      cancelled = true;
    };
  }, [ready, auto]);

  if (error) return <p className="msg error p-error">{error}</p>;
  if (!c || !loaded || !card) return <div className="center muted">{t('common.loading')}</div>;

  const variant = loaded.template.id;
  return (
    <div className="print-root">
      <div className="p-toolbar">
        <Link to={`/c/${encodeURIComponent(id)}`} className="btn ghost sm">
          ← {t('common.back')}
        </Link>
        <button type="button" className="btn primary sm" onClick={() => window.print()}>
          {t('print.print')}
        </button>
        <span className="muted small">{t('print.hint')}</span>
      </div>
      <article className="p-page" data-template={variant}>
        <header className="p-head">
          <h1>{name || t('sheet.untitled')}</h1>
          <span className="p-meta">{t('print.printed', { date: date(new Date().toISOString()) })}</span>
        </header>
        <div className="p-cols">
          {loaded.template.sections
            .filter((sec) => !sec.when || c.values[sec.when] === true)
            .map((sec) => (
              <PSection key={sec.id} sec={sec} c={c} />
            ))}
          {notes.length > 0 && (
            <section className="p-sec p-notes">
              <h2>{t('sheet.notes')}</h2>
              {notes.map((n) => (
                <div key={n.id} className="p-note">
                  <h4>{n.title || '—'}</h4>
                  <div className="p-long">{n.body}</div>
                </div>
              ))}
            </section>
          )}
        </div>
      </article>
    </div>
  );
}
