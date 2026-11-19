import { useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError } from '../api';
import { useI18n } from '../i18n';
import { CopyField } from '../social';
import { DangerButton, Hint } from '../ui';

interface Person {
  id: string;
  name: string;
}

interface Links {
  snapshot: { token: string; takenAt: string; outdated: boolean } | null;
  live: { token: string } | null;
}

type Option = { key: string; group: 'friends' | 'campaigns' | 'found' | 'email'; label: string; person?: Person; email?: string };

/**
 * Everything a sheet's owner can do to show it to somebody, in one panel on *My sheets*: send a copy (one field for a friend, a person
 * who can be found, or an e-mail address) and the two read-only links (always current, and a snapshot). The links are what a GM sees
 * of the sheet; the notes, the roll settings and the name of the account are never in them.
 */
export function SharePanel({ cardId, name }: { cardId: string; name: string }) {
  const { t } = useI18n();
  return (
    <div className="share-panel">
      <strong className="share-title">{t('share.title', { name: name || t('cards.unnamed') })}</strong>
      <SendCopy cardId={cardId} />
      <LinkRows cardId={cardId} />
    </div>
  );
}

/** One field: friends and people of the campaigns are offered as it is focused, a name searches the people who can be found, an address is sent to. */
function SendCopy({ cardId }: { cardId: string }) {
  const { t, err } = useI18n();
  const [people, setPeople] = useState<{ friends: Person[]; campaigns: Person[] } | null>(null);
  const [text, setText] = useState('');
  const [pick, setPick] = useState<Person | null>(null);
  const [found, setFound] = useState<Person[] | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [sentOk, setSentOk] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    api<{ friends: Person[]; campaigns: Person[] }>('GET', '/api/characters/recipients').then(
      (r) => alive && setPeople(r),
      (e) => alive && setError(err(e instanceof ApiError ? e.code : 'default')),
    );
    return () => {
      alive = false;
    };
  }, []);

  // somebody who agreed to be found, by a part of the name (three letters at least)
  const q = text.trim();
  useEffect(() => {
    if (pick || q.length < 3 || q.includes('@')) {
      setFound(null);
      return;
    }
    let live = true;
    const timer = setTimeout(() => {
      api<{ people: Person[] }>('GET', `/api/friends/search?q=${encodeURIComponent(q)}`).then(
        (r) => live && setFound(r.people),
        () => live && setFound([]),
      );
    }, 300);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [q, pick]);

  const options: Option[] = useMemo(() => {
    const low = q.toLowerCase();
    const has = (p: Person) => low === '' || p.name.toLowerCase().includes(low);
    const out: Option[] = [];
    const seen = new Set<string>();
    const add = (list: Person[], group: Option['group']) => {
      for (const p of list) {
        if (seen.has(p.id) || (group !== 'found' && !has(p))) continue;
        seen.add(p.id);
        out.push({ key: `${group}:${p.id}`, group, label: p.name, person: p });
      }
    };
    add(people?.friends ?? [], 'friends');
    add(people?.campaigns ?? [], 'campaigns');
    add(found ?? [], 'found');
    if (q.includes('@')) out.push({ key: 'email', group: 'email', label: t('share.sendEmailOption', { email: q }), email: q });
    return out;
  }, [people, found, q, t]);

  const groupLabel: Record<Option['group'], string> = { friends: t('cards.sendFriends'), campaigns: t('cards.sendCampaigns'), found: t('cards.sendFound'), email: '' };

  function choose(o: Option) {
    setSentOk(null);
    setError(null);
    setActive(0);
    if (o.person) {
      setPick(o.person);
      setText(o.person.name);
    }
    setOpen(false);
  }

  const canSend = pick !== null || q.includes('@');

  async function send() {
    if (!canSend || busy) return;
    setBusy(true);
    setError(null);
    setSentOk(null);
    try {
      const r = await api<{ name: string }>('POST', `/api/characters/${encodeURIComponent(cardId)}/send`, pick ? { userId: pick.id } : { email: q });
      setSentOk(r.name || pick?.name || q);
      setText('');
      setPick(null);
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    } finally {
      setBusy(false);
    }
  }

  const shown = open && !pick;
  let lastGroup: Option['group'] | null = null;
  return (
    <section className="share-sec">
      <h3>
        {t('share.sendHeading')} <Hint text={t('share.sendHint')} />
      </h3>
      <form
        className="combo-form"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <div
          className="combo"
          ref={box}
          onBlur={(e) => {
            if (!box.current?.contains(e.relatedTarget as Node | null)) setOpen(false);
          }}
        >
          <input
            type="text"
            name="send-to"
            role="combobox"
            aria-expanded={shown && options.length > 0}
            aria-controls={`combo-${cardId}`}
            aria-autocomplete="list"
            autoComplete="off"
            value={text}
            placeholder={t('share.sendPlaceholder')}
            aria-label={t('share.sendPlaceholder')}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              setText(e.target.value);
              setPick(null);
              setSentOk(null);
              setActive(0);
              setOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                setOpen(true);
                setActive((a) => (options.length === 0 ? 0 : (a + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length));
              } else if (e.key === 'Enter' && shown && options[active]?.person) {
                // Enter on a highlighted person picks them; the next Enter sends
                e.preventDefault();
                choose(options[active]!);
              } else if (e.key === 'Escape') setOpen(false);
            }}
          />
          {shown && (
            <ul className="combo-list" id={`combo-${cardId}`} role="listbox">
              {options.map((o, i) => {
                const head = o.group !== lastGroup && groupLabel[o.group] !== '' ? <li key={`h-${o.group}`} role="presentation" className="combo-head">{groupLabel[o.group]}</li> : null;
                lastGroup = o.group;
                return (
                  <li key={o.key} role="presentation">
                    {head}
                    <button
                      type="button"
                      role="option"
                      aria-selected={i === active}
                      className={`combo-opt${i === active ? ' active' : ''}`}
                      data-person={o.person?.id}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => (o.person ? choose(o) : (setOpen(false), void send()))}
                    >
                      {o.label}
                    </button>
                  </li>
                );
              })}
              {options.length === 0 && (
                <li role="presentation" className="combo-empty muted small">
                  {q.length >= 3 && found && found.length === 0 ? t('cards.sendNobody') : people && people.friends.length === 0 && people.campaigns.length === 0 && q === '' ? t('cards.sendNoPeople') : t('share.sendTypeMore')}
                </li>
              )}
            </ul>
          )}
        </div>
        <button type="submit" className="btn primary sm" disabled={!canSend || busy}>
          {pick ? t('cards.sendTo', { name: pick.name }) : t('cards.sendGo')}
        </button>
      </form>
      {error && <p className="msg error" role="alert">{error}</p>}
      {sentOk && <span className="ok" role="status">{t('cards.sentTo', { name: sentOk })}</span>}
    </section>
  );
}

/** The two links, each with what it shows; a link that does not exist yet is made with one button. */
function LinkRows({ cardId }: { cardId: string }) {
  const { t, err, date } = useI18n();
  const [links, setLinks] = useState<Links | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const base = `/api/characters/${encodeURIComponent(cardId)}/links`;

  useEffect(() => {
    let alive = true;
    api<{ links: Links }>('GET', base)
      .then((r) => alive && setLinks(r.links))
      .catch((e) => alive && setError(err(e instanceof ApiError ? e.code : 'default')));
    return () => {
      alive = false;
    };
  }, [base]);

  async function call(method: 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown) {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ links: Links }>(method, path, body);
      setLinks(r.links);
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    } finally {
      setBusy(false);
    }
  }

  const url = (token: string) => `${window.location.origin}/v/${token}`;
  return (
    <section className="share-sec">
      <h3>
        {t('share.linksHeading')} <Hint text={[t('share.linksHint1'), t('share.linksHint2')]} />
      </h3>
      {error && <p className="msg error" role="alert">{error}</p>}
      {links === undefined && !error && <span className="muted small">{t('common.loading')}</span>}
      {links && (
        <>
          <div className="share-link" data-kind="live">
            <div className="share-link-head">
              <strong>{t('share.live')}</strong>
              <Hint text={t('share.liveHint')} />
              <span className="spacer" />
              {links.live ? (
                <DangerButton small label={t('share.off')} disabled={busy} onConfirm={() => call('DELETE', `${base}/live`)} />
              ) : (
                <button type="button" className="btn sm" disabled={busy} onClick={() => void call('POST', base, { kind: 'live' })}>
                  {t('share.create')}
                </button>
              )}
            </div>
            {links.live && <CopyField value={url(links.live.token)} label={t('share.live')} />}
          </div>
          <div className="share-link" data-kind="snapshot">
            <div className="share-link-head">
              <strong>{t('share.snapshot')}</strong>
              <Hint text={t('share.snapshotHint')} />
              <span className="spacer" />
              {links.snapshot ? (
                <>
                  <button type="button" className={`btn sm${links.snapshot.outdated ? ' primary' : ''}`} disabled={busy} onClick={() => void call('PUT', `${base}/snapshot`, {})}>
                    {t('share.refresh')}
                  </button>
                  <DangerButton small label={t('share.off')} disabled={busy} onConfirm={() => call('DELETE', `${base}/snapshot`)} />
                </>
              ) : (
                <button type="button" className="btn sm" disabled={busy} onClick={() => void call('POST', base, { kind: 'snapshot' })}>
                  {t('share.create')}
                </button>
              )}
            </div>
            {links.snapshot && (
              <>
                <CopyField value={url(links.snapshot.token)} label={t('share.snapshot')} />
                <span className={`small ${links.snapshot.outdated ? 'share-outdated' : 'muted'}`} role="status">
                  {links.snapshot.outdated ? t('share.outdated', { date: date(links.snapshot.takenAt) }) : t('share.taken', { date: date(links.snapshot.takenAt) })}
                </span>
              </>
            )}
          </div>
        </>
      )}
    </section>
  );
}
