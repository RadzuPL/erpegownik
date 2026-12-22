import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, ApiError, type PollAnswer, type PollDetail } from '../api';
import { useAuth } from '../auth';
import { getPref, setPref, useConsent } from '../consent';
import { fmtDate } from '../dates';
import { useI18n, type TKey } from '../i18n';
import { CopyField } from '../social';
import { Link, navigate, useQuery } from '../router';
import { DangerButton, Hint } from '../ui';

const SYMBOL: Record<PollAnswer, string> = { yes: '✓', maybe: '?', no: '✗' };
const ANSWERS: PollAnswer[] = ['yes', 'maybe', 'no'];

interface GuestKey {
  token: string;
  name: string;
}
const keyOf = (pollToken: string) => `erpegownik.guest.${pollToken}`;

function readGuest(pollToken: string, fromLink: string | null): GuestKey | null {
  try {
    const raw = getPref(keyOf(pollToken));
    const stored = raw ? (JSON.parse(raw) as GuestKey) : null;
    if (fromLink) return { token: fromLink, name: stored?.name ?? '' };
    return stored;
  } catch {
    return fromLink ? { token: fromLink, name: '' } : null;
  }
}
function writeGuest(pollToken: string, g: GuestKey | null) {
  // kept in the browser only when the person agreed to it; the personal link still works either way
  setPref(keyOf(pollToken), g ? JSON.stringify(g) : null);
}

/** A poll by its link: everybody's answers, your own vote, and for the organiser the choice of the date. Works without an account when guests are allowed. */
export function PollPage({ token }: { token: string }) {
  const { t, err, lang } = useI18n();
  const consent = useConsent();
  const { user } = useAuth();
  const q = useQuery();
  const [poll, setPoll] = useState<PollDetail | null>(null);
  const [needsLogin, setNeedsLogin] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [guest, setGuest] = useState<GuestKey | null>(() => readGuest(token, q.get('edit')));
  const [answers, setAnswers] = useState<Record<string, PollAnswer | ''>>({});
  const [name, setName] = useState(guest?.name ?? '');
  const [saved, setSaved] = useState(false);
  const [newGuestLink, setNewGuestLink] = useState<string | null>(null);

  const headers = useMemo(() => (guest ? { headers: { 'X-Guest-Token': guest.token } } : undefined), [guest]);
  const path = `/api/polls/link/${encodeURIComponent(token)}`;

  const load = useCallback(async () => {
    try {
      const r = await api<{ poll?: PollDetail; needsLogin?: boolean }>('GET', path, undefined, headers);
      if (r.needsLogin) setNeedsLogin(true);
      else if (r.poll) setPoll(r.poll);
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    }
    // `err` follows the language
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, headers]);

  useEffect(() => {
    void load();
  }, [load, user?.id]);

  // start the answers from the vote there already is; for a date that clashes with the calendar, from "No"
  const mineVote = poll?.votes.find((v) => v.mine);
  useEffect(() => {
    if (!poll) return;
    const next: Record<string, PollAnswer | ''> = {};
    for (const o of poll.options) next[o.id] = mineVote?.answers[o.id] ?? (!mineVote && poll.conflicts[o.id] ? 'no' : '');
    setAnswers(next);
    if (mineVote && mineVote.guest) setName(mineVote.name);
    // only when a different poll or vote arrives
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [poll?.id, mineVote?.id, poll?.votes.length]);

  const best = useMemo(() => {
    if (!poll || poll.votes.length === 0) return new Set<string>();
    const score = (id: string) => poll.votes.reduce((a, v) => a + (v.answers[id] === 'yes' ? 100 : v.answers[id] === 'maybe' ? 1 : 0), 0);
    const top = Math.max(...poll.options.map((o) => score(o.id)));
    return top === 0 ? new Set<string>() : new Set(poll.options.filter((o) => score(o.id) === top).map((o) => o.id));
  }, [poll]);

  if (needsLogin) {
    return (
      <div className="page narrow">
        <h1>{t('nav.polls')}</h1>
        <p className="msg warn">{t('poll.needsLogin')}</p>
        <Link to="/login" className="btn primary">
          {t('poll.login')}
        </Link>
      </div>
    );
  }
  if (!poll) return <div className="center muted">{error ?? t('common.loading')}</div>;

  const open = poll.status === 'open';
  const canVote = open && (user !== null || poll.allowGuests);
  const when = (o: { date: string; time: string | null }) => `${fmtDate(o.date, lang)}${o.time ? ` · ${o.time}` : ''}`;

  async function vote() {
    setError(null);
    setSaved(false);
    const body: Record<string, unknown> = { answers: Object.fromEntries(Object.entries(answers).filter(([, a]) => a !== '')) };
    if (!user) body['name'] = name;
    try {
      const r = await api<{ guestToken: string | null; poll: PollDetail }>('PUT', `${path}/vote`, body, headers);
      if (r.guestToken) {
        const g = { token: r.guestToken, name };
        writeGuest(token, g);
        setGuest(g);
        setNewGuestLink(`${window.location.origin}/p/${token}?edit=${r.guestToken}`);
      } else if (!user && guest) writeGuest(token, { ...guest, name });
      setPoll(r.poll);
      setSaved(true);
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    }
  }

  async function removeVote() {
    setError(null);
    try {
      await api('DELETE', `${path}/vote`, undefined, headers);
      if (!user) {
        writeGuest(token, null);
        setGuest(null);
      }
      setNewGuestLink(null);
      await load();
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <h1>{poll.title}</h1>
        <span className={`badge ps-${poll.status}`}>{t(open ? 'polls.open' : 'polls.closed')}</span>
      </div>
      <p className="muted">
        {[poll.ownerName ? t('poll.organiser', { name: poll.ownerName }) : null, poll.campaignName ? t('poll.campaign', { name: poll.campaignName }) : null].filter(Boolean).join(' · ')}
      </p>
      {poll.description && <p className="pre">{poll.description}</p>}
      {!poll.allowGuests && <p className="muted small">{t('poll.guestsOff')}</p>}
      {error && <p className="msg error" role="alert">{error}</p>}

      {!open && poll.chosenOptionId && (
        <p className="msg ok">
          {t('poll.chosen', { date: when(poll.options.find((o) => o.id === poll.chosenOptionId) ?? { date: '', time: null }) })}{' '}
          {poll.sessionId && <Link to={`/sessions/${poll.sessionId}`}>{t('poll.openSession')}</Link>}
        </p>
      )}

      <section className="panel-box" aria-labelledby="h-poll-results">
        <h2 id="h-poll-results">{t('poll.results')}</h2>
        {poll.votes.length === 0 && <p className="muted">{t('poll.noVotes')}</p>}
        <div className="poll-wrap">
          <table className="poll-table">
            <thead>
              <tr>
                <th scope="col" />
                {poll.options.map((o) => (
                  <th scope="col" key={o.id} className={[best.has(o.id) ? 'best' : '', o.id === poll.chosenOptionId ? 'chosen' : ''].join(' ')}>
                    {when(o)}
                    {best.has(o.id) && <span className="best-mark"> ★ {t('poll.best')}</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {poll.votes.map((v) => (
                <tr key={v.id} className={v.mine ? 'me' : ''}>
                  <th scope="row">
                    {v.name || t('people.unnamed')}
                    {v.guest && <span className="muted small"> ({t('people.guest')})</span>}
                  </th>
                  {poll.options.map((o) => {
                    const a = v.answers[o.id];
                    return (
                      <td key={o.id} className={a ? `ans-${a}` : 'ans-none'} aria-label={a ? t(`poll.answer.${a}` as TKey) : t('poll.answer.none')}>
                        <span aria-hidden="true">{a ? SYMBOL[a] : '–'}</span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
            {poll.votes.length > 0 && (
              <tfoot>
                <tr>
                  <th scope="row">{t('poll.total')}</th>
                  {poll.options.map((o) => {
                    const yes = poll.votes.filter((v) => v.answers[o.id] === 'yes').length;
                    const maybe = poll.votes.filter((v) => v.answers[o.id] === 'maybe').length;
                    return (
                      <td key={o.id}>
                        {yes}
                        {maybe > 0 ? ` (${maybe})` : ''}
                      </td>
                    );
                  })}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>

      {canVote && (
        <section className="panel-box" aria-labelledby="h-poll-vote">
          <h2 id="h-poll-vote">{t('poll.myVote')}</h2>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              void vote();
            }}
          >
            {!user && (
              <label className="form-field">
                <span>{t('poll.yourName')}</span>
                <input type="text" name="guest-name" required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
              </label>
            )}
            <ul className="vote-list">
              {poll.options.map((o) => (
                <li key={o.id}>
                  <span className="vote-when">
                    {when(o)}
                    {poll.conflicts[o.id] && <span className="muted small"> · {t(poll.conflicts[o.id] === 'busy' ? 'poll.conflictBusy' : 'poll.conflictSession')}</span>}
                  </span>
                  <span className="vote-buttons" role="group" aria-label={when(o)}>
                    {ANSWERS.map((a) => (
                      <button
                        key={a}
                        type="button"
                        className={`btn sm vote-${a}`}
                        aria-pressed={answers[o.id] === a}
                        onClick={() => {
                          setAnswers({ ...answers, [o.id]: answers[o.id] === a ? '' : a });
                          setSaved(false);
                        }}
                      >
                        <span aria-hidden="true">{SYMBOL[a]}</span> {t(`poll.answer.${a}` as TKey)}
                      </button>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
            {!user && <p className="muted small">{t(consent.level === 'all' ? 'poll.guestNote' : 'poll.guestNoteLink')}</p>}
            <div className="btn-row inline">
              <button type="submit" className="btn primary">
                {t('poll.save')}
              </button>
              {mineVote && (
                <button type="button" className="btn" onClick={() => void removeVote()}>
                  {t('poll.removeVote')}
                </button>
              )}
              {saved && <span className="muted" role="status">{t('common.saved')}</span>}
            </div>
            {newGuestLink && (
              <div className="form-field">
                <span>{t('poll.guestLink')}</span>
                <CopyField label={t('poll.guestLink')} value={newGuestLink} />
              </div>
            )}
          </form>
        </section>
      )}
      {!open && !poll.chosenOptionId && <p className="muted">{t('poll.closedNote')}</p>}

      {poll.token && (
        <section className="panel-box" aria-labelledby="h-poll-share">
          <h2 id="h-poll-share">{t('poll.share')}</h2>
          <CopyField label={t('poll.share')} value={`${window.location.origin}/p/${poll.token}`} />
        </section>
      )}

      {poll.owner && open && <ClosePanel poll={poll} best={best} when={when} onDone={() => void load()} onError={setError} />}

      {poll.owner && (
        <section className="panel-box danger-zone" aria-labelledby="h-poll-del">
          <h2 id="h-poll-del">{t('poll.delete')}</h2>
          <div className="btn-row">
            <DangerButton
              label={t('poll.delete')}
              onConfirm={async () => {
                try {
                  await api('DELETE', `/api/polls/${poll.id}`);
                  navigate('/polls');
                } catch (e) {
                  setError(err(e instanceof ApiError ? e.code : 'default'));
                }
              }}
            />
          </div>
        </section>
      )}
    </div>
  );
}

/** The organiser picks the date: the poll closes and, if asked, a planned session appears. */
function ClosePanel(props: { poll: PollDetail; best: Set<string>; when(o: { date: string; time: string | null }): string; onDone(): void; onError(e: string): void }) {
  const { t, err } = useI18n();
  const { poll } = props;
  const [option, setOption] = useState<string>(() => [...props.best][0] ?? poll.options[0]?.id ?? '');
  const [createSession, setCreateSession] = useState(true);
  const [busy, setBusy] = useState(false);

  async function close() {
    setBusy(true);
    try {
      await api('POST', `/api/polls/${poll.id}/close`, { optionId: option, createSession });
      props.onDone();
    } catch (e) {
      props.onError(err(e instanceof ApiError ? e.code : 'default'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel-box" aria-labelledby="h-poll-close">
      <h2 id="h-poll-close">{t('poll.closeTitle')}<Hint text={t(poll.campaignId ? 'poll.closeHintCampaign' : 'poll.closeHintAlone')} /></h2>
      <div className="stack">
        <label className="form-field">
          <span>{t('poll.pickOption')}</span>
          <select name="choose" value={option} onChange={(e) => setOption(e.target.value)}>
            {poll.options.map((o) => (
              <option key={o.id} value={o.id}>
                {props.when(o)}
                {props.best.has(o.id) ? ` ★ ${t('poll.best')}` : ''}
              </option>
            ))}
          </select>
        </label>
        <label className="choice-row">
          <input type="checkbox" name="createSession" checked={createSession} onChange={(e) => setCreateSession(e.target.checked)} />
          <span>{t('poll.createSession')}</span>
        </label>
        <div className="btn-row inline">
          <button type="button" className="btn primary" disabled={busy || option === ''} onClick={() => void close()}>
            {t('poll.close')}
          </button>
        </div>
      </div>
    </section>
  );
}
