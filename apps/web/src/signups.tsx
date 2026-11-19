import { useState } from 'react';
import { api, ApiError, type SignupInfo } from './api';
import { useI18n } from './i18n';
import { accountAvatarUrl, PersonRow } from './people';
import { CopyField } from './social';
import { DangerButton, Hint, sessionName } from './ui';

const compact = (date: string): string => date.replace(/-/g, '');

/** The calendar day after `date` (YYYY-MM-DD), by plain arithmetic on the date, no time zone involved. */
function nextDay(date: string): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, d + 1));
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`;
}

/** Start plus minutes as a local date-time `YYYYMMDDTHHMMSS`, the way the user typed it (no zone). */
function localStamp(date: string, time: string, plusMin: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const [hh, mm] = time.split(':').map(Number) as [number, number];
  const t = new Date(Date.UTC(y, m - 1, d, hh, mm + plusMin));
  const p = (n: number) => String(n).padStart(2, '0');
  return `${t.getUTCFullYear()}${p(t.getUTCMonth() + 1)}${p(t.getUTCDate())}T${p(t.getUTCHours())}${p(t.getUTCMinutes())}00`;
}

/**
 * A link that opens Google Calendar with the event filled in (no sign-in with Google, no OAuth: the browser does the rest).
 * Google wants an end: with no duration typed, one hour is proposed there; the .ics file has no end in that case.
 */
export function googleCalendarUrl(s: { date: string; time: string | null; durationMin: number | null; description: string; systemName: string | null }, summary: string): string {
  const dates = s.time ? `${localStamp(s.date, s.time, 0)}/${localStamp(s.date, s.time, s.durationMin && s.durationMin > 0 ? s.durationMin : 60)}` : `${compact(s.date)}/${compact(nextDay(s.date))}`;
  const params = new URLSearchParams({ action: 'TEMPLATE', text: summary, dates });
  const details = [s.description, s.systemName ?? ''].filter(Boolean).join('\n');
  if (details) params.set('details', details);
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/** "Add to calendar": the .ics file (any calendar app) and the link that opens Google Calendar. */
type Plain = { id?: string; title: string; campaignName: string | null; date: string; time: string | null; durationMin: number | null; description: string; systemName: string | null };

export function AddToCalendar(props: { s: Plain; icsPath?: string }) {
  const { t } = useI18n();
  const s = props.s;
  return (
    <section className="panel-box" aria-labelledby="h-cal">
      <h2 id="h-cal">
        {t('cal.title')}
        <Hint text={t('cal.hint')} />
      </h2>
      <div className="btn-row inline">
        <a className="btn sm" href={props.icsPath ?? `/api/sessions/${s.id}/ics`} download>
          {t('cal.ics')}
        </a>
        <a className="btn sm" href={googleCalendarUrl(s, sessionName(s, t('sessions.oneShot')))} target="_blank" rel="noopener noreferrer">
          {t('cal.google')}
        </a>
      </div>
    </section>
  );
}

/** The organiser's panel: the link, the seats, who signed up (in order) and a button to remove somebody. */
export function SignupPanel(props: { sessionId: string; planned: boolean; info: SignupInfo; onChange(info: SignupInfo): void }) {
  const { t, err, date } = useI18n();
  const [error, setError] = useState<string | null>(null);
  // before the link exists the choice is only remembered here and sent along when sign-ups are opened
  const [wantPublic, setWantPublic] = useState(props.info.public);
  const info = props.info;

  /** True when the server accepted it. */
  async function call(method: 'POST' | 'DELETE', path: string, body?: unknown): Promise<boolean> {
    setError(null);
    try {
      const r = await api<{ signup: SignupInfo }>(method, path, body);
      props.onChange(r.signup);
      return true;
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
      return false;
    }
  }
  const base = `/api/sessions/${props.sessionId}`;

  return (
    <section className="panel-box stack" aria-labelledby="h-signup">
      <h2 id="h-signup">
        {t('signup.title')}
        <Hint text={[t('signup.hint'), t('signup.limitHint')]} />
      </h2>
      <label className="choice-row">
        <input
          type="checkbox"
          name="public"
          checked={wantPublic}
          onChange={(e) => {
            setWantPublic(e.target.checked);
            if (info.token) void call('POST', `${base}/signup-link`, { public: e.target.checked }).then((ok) => (ok ? undefined : setWantPublic(info.public)));
          }}
        />
        <span>
          {t('signup.public')}
          <Hint text={t('signup.publicHint')} />
        </span>
      </label>
      {info.token ? (
        <div className="link-block">
          <CopyField label={t('signup.link')} value={`${window.location.origin}/s/${info.token}`} />
          <div className="btn-row inline">
            <button type="button" className="btn sm" onClick={() => void call('POST', `${base}/signup-link`, { renew: true })}>
              {t('signup.renew')}
            </button>
            <button type="button" className="btn sm" onClick={() => void call('DELETE', `${base}/signup-link`)}>
              {t('signup.close')}
            </button>
          </div>
        </div>
      ) : (
        <div className="btn-row inline">
          <button type="button" className="btn primary sm" disabled={!props.planned} onClick={() => void call('POST', `${base}/signup-link`, { public: wantPublic })}>
            {t('signup.open')}
          </button>
        </div>
      )}
      {!props.planned && !info.token && <p className="muted small">{t('signup.onlyPlanned')}</p>}
      <div className="limit-counters" aria-live="polite">
        <div className="signup-count">
          <span className="muted small">{t('signup.seatsTitle')}</span>
          <strong>{info.seats === null ? t('signup.countFree', { n: info.confirmed }) : t('signup.count', { n: info.confirmed, max: info.seats })}</strong>
          {info.waiting > 0 && <span className="muted small">{t('signup.waiting', { n: info.waiting })}</span>}
        </div>
        <div className="session-count">
          <span className="muted small">{t('signup.sessionTitle')}</span>
          <strong>{info.capacity === null ? t('signup.sessionCountFree', { n: info.players }) : t('signup.sessionCount', { n: info.players, max: info.capacity })}</strong>
          {info.capacity !== null && info.players >= info.capacity && <span className="muted small">{t('signup.sessionFull')}</span>}
        </div>
      </div>
      {info.signupCapacity !== null && info.seats !== null && info.seats < info.signupCapacity && (
        <p className="msg warn small">{t('signup.seatsCut', { seats: info.seats, limit: info.signupCapacity })}</p>
      )}
      {info.entries.length > 0 && (
        <ol className="people-list signup-list">
          {info.entries.map((e, i) => (
            <PersonRow
              key={e.id}
              name={e.name}
              accountSrc={accountAvatarUrl(e.userId, e.avatarVersion)}
              badges={<span className={`badge ${e.status === 'confirmed' ? 'active' : 'pending'}`}>{t(e.status === 'confirmed' ? 'signup.confirmed' : 'signup.onWaitlist')}</span>}
              sub={<span>{`${i + 1}. ${date(e.createdAt)}`}</span>}
              actions={[{ id: 'remove', label: t('signup.remove'), confirm: t('common.confirm'), danger: true, onSelect: () => void call('DELETE', `${base}/signups/${e.id}`) }]}
            />
          ))}
        </ol>
      )}
      {error && <p className="msg error" role="alert">{error}</p>}
    </section>
  );
}

/** Somebody who signed up sees where they stand and can give the place up. */
export function MySignup(props: { sessionId: string; status: 'confirmed' | 'waiting'; onGone(): void }) {
  const { t, err } = useI18n();
  const [error, setError] = useState<string | null>(null);
  async function cancel() {
    setError(null);
    try {
      await api('DELETE', `/api/sessions/${props.sessionId}/my-signup`);
      props.onGone();
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    }
  }
  return (
    <section className="panel-box" aria-labelledby="h-mysignup">
      <h2 id="h-mysignup">{t('signup.mine')}</h2>
      <p className={props.status === 'confirmed' ? 'msg ok' : 'msg warn'}>{t(props.status === 'confirmed' ? 'signup.mineConfirmed' : 'signup.mineWaiting')}</p>
      <div className="btn-row inline">
        <DangerButton label={t('signup.cancel')} onConfirm={cancel} />
      </div>
      {error && <p className="msg error" role="alert">{error}</p>}
    </section>
  );
}
