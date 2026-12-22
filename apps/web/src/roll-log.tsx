import { describeRoll, type FalloutDamageRollResult, type FalloutRollResult, type GraalRollResult, type IronAngelsRollResult, type KeplerRollResult, type ObscureRollResult, type RollResult, type YearZeroResult } from '@chronomancer/engine';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError } from './api';
import { fmtDate } from './dates';
import { useI18n } from './i18n';
import { GraalBody, KeplerBody, ObscureBody, YearZeroBody } from './sheet/rolls';
import { FalloutBody } from './sheet/fallout';
import { IronAngelsBody } from './sheet/ironangels';
import { Hint } from './ui';

/** One roll as the server keeps it (`shape()` in routes/roll-log.ts). */
interface LoggedRoll {
  id: number;
  at: string;
  player: string;
  character: string;
  you: boolean;
  result: RollResult;
}

interface Group {
  session: { id: string; date: string; time: string | null; title: string } | null;
  total: number;
  rolls: LoggedRoll[];
}

/** How often the open log asks again; it stops while the page is hidden. */
const POLL_MS = 15000;
/** How many sessions the campaign's log shows at first, and how many more each press of the button asks for. */
const FIRST_SESSIONS = 5;
const MORE_SESSIONS = 5;

/** A time of day from an ISO moment, the way the device shows it. */
const clock = (iso: string, lang: string): string => new Date(iso).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' });

function Roll({ r }: { r: LoggedRoll }) {
  const { t, lang } = useI18n();
  const text = describeRoll(r.result, lang);
  return (
    <li className={`roll tone-${text.tone}${r.you ? ' mine' : ''}`} data-roll-player={r.player}>
      <span className="roll-label">
        <b>{r.character || r.player || t('campaign.noName')}</b>
        {r.character && r.player && r.character !== r.player ? <span className="muted"> · {r.player}</span> : null}
        <span className="muted"> · {clock(r.at, lang)} · {r.result.label}</span>
      </span>
      {r.result.kind === 'graal' ? (
        <GraalBody r={r.result as GraalRollResult} />
      ) : r.result.kind === 'obscure' ? (
        <ObscureBody r={r.result as ObscureRollResult} />
      ) : r.result.kind === 'kepler' ? (
        <KeplerBody r={r.result as KeplerRollResult} />
      ) : r.result.kind === 'ironangels' ? (
        <IronAngelsBody r={r.result as IronAngelsRollResult} />
      ) : r.result.kind === 'fallout' || r.result.kind === 'falloutdamage' ? (
        <FalloutBody r={r.result as FalloutRollResult | FalloutDamageRollResult} />
      ) : r.result.kind === 'yearzero' ? (
        <YearZeroBody r={r.result as YearZeroResult} />
      ) : (
        <>
          <b className="roll-head">{text.headline}</b>
          {text.detail && <small className="roll-detail">{text.detail}</small>}
        </>
      )}
      {r.you && <span className="sr-only">{t('rolllog.yours')}</span>}
    </li>
  );
}

/**
 * The log of rolls of a session (`sessionId`) or of a campaign (`campaignId`: the latest sessions that have rolls, each with its own
 * rolls, and the rolls made outside a session last). The people of the campaign read it; it asks again every few seconds while open.
 */
export function RollLogPanel(props: { sessionId?: string; campaignId?: string }) {
  const { t, lang, err } = useI18n();
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [count, setCount] = useState(FIRST_SESSIONS);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);

  const url = props.sessionId ? `/api/sessions/${props.sessionId}/rolls` : `/api/campaigns/${props.campaignId}/rolls?sessions=${count}`;

  const load = useCallback(async () => {
    try {
      if (props.sessionId) {
        const r = await api<{ rolls: LoggedRoll[] }>('GET', url);
        if (alive.current) setGroups([{ session: null, total: r.rolls.length, rolls: r.rolls }]);
      } else {
        const r = await api<{ groups: Group[]; hasMore: boolean }>('GET', url);
        if (alive.current) {
          setGroups(r.groups);
          setHasMore(r.hasMore);
        }
      }
      if (alive.current) setError(null);
    } catch (e) {
      if (alive.current) setError(err(e instanceof ApiError ? e.code : 'default'));
    }
  }, [url, props.sessionId, err]);

  useEffect(() => {
    alive.current = true;
    void load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, POLL_MS);
    return () => {
      alive.current = false;
      window.clearInterval(timer);
    };
  }, [load]);

  const empty = groups !== null && groups.every((g) => g.rolls.length === 0);

  return (
    <section className="panel-box stack roll-log-panel" aria-labelledby="h-rolllog" data-panel="rolllog">
      <h2 id="h-rolllog">
        {t('rolllog.title')} <Hint text={[t(props.sessionId ? 'rolllog.hintSession' : 'rolllog.hintCampaign'), t('rolllog.hintKept')]} />
      </h2>
      {error && (
        <p className="msg error" role="alert">
          {error}
        </p>
      )}
      {groups === null && !error && <p className="muted">{t('common.loading')}</p>}
      {empty && <p className="muted">{t('rolllog.empty')}</p>}
      {groups?.map((g) =>
        g.rolls.length === 0 ? null : (
          <div key={g.session?.id ?? 'outside'} className="rolllog-group" data-group={g.session?.id ?? 'outside'}>
            {!props.sessionId && (
              <h3 className="rolllog-group-title">
                {g.session ? (
                  <>
                    {fmtDate(g.session.date, lang)}
                    {g.session.time ? ` · ${g.session.time}` : ''}
                    {g.session.title ? ` · ${g.session.title}` : ''}
                  </>
                ) : (
                  t('rolllog.outside')
                )}
                <span className="muted small"> · {t('rolllog.count', { n: g.total })}</span>
              </h3>
            )}
            <ol className="roll-log-list" aria-label={t('rolllog.title')}>
              {g.rolls.map((r) => (
                <Roll key={r.id} r={r} />
              ))}
            </ol>
            {g.total > g.rolls.length && <p className="muted small">{t('rolllog.shown', { n: g.rolls.length, total: g.total })}</p>}
          </div>
        ),
      )}
      {props.campaignId && hasMore && (
        <button type="button" className="btn sm" name="older-rolls" onClick={() => setCount((c) => c + MORE_SESSIONS)}>
          {t('rolllog.older')}
        </button>
      )}
    </section>
  );
}
