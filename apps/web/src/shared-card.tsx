import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from './api';
import { useI18n } from './i18n';
import { Link } from './router';
import { PersonRow } from './people';
import { avatarUrl } from './sheet/avatar';
import { fmtDate } from './dates';
import { Hint } from './ui';

interface KindName {
  pl: string;
  en: string;
}

interface Slot {
  kind: string;
  kindName: KindName;
  card: { id: string; name: string; templateId: string; avatarVersion: string | null; owner: string; mine: boolean; setAt: string };
}

interface Candidate {
  id: string;
  name: string;
  templateId: string;
  kind: string;
  kindName: KindName;
}

interface Creatable {
  templateId: string;
  kind: string;
  kindName: KindName;
}

interface SharedState {
  myRole: 'player' | 'gm';
  creatable: Creatable[];
  slots: Slot[];
  candidates: Candidate[];
  gms: Array<{ userId: string; name: string }>;
}

/**
 * The cards of a campaign that all its members edit (a headquarters, one day a ship). A game master puts one of their own cards in the place of
 * its kind (and takes it out); everybody in the campaign opens it and changes it. A player who made such a card sends a copy of it to a game
 * master, who puts that one in. The panel does not appear when the campaign has no such card and the person has none to offer, and for
 * anybody who is not a member (the server answers 404).
 */
export function SharedCardPanel(props: { campaignId: string }) {
  const { t, lang, err } = useI18n();
  const [state, setState] = useState<SharedState | null>(null);
  const [hidden, setHidden] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [pickId, setPickId] = useState('');
  const [gm, setGm] = useState('');
  const [newName, setNewName] = useState('');

  const load = useCallback(async () => {
    try {
      setState(await api<SharedState>('GET', `/api/campaigns/${props.campaignId}/shared`));
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setHidden(true);
      else setError(err(e instanceof ApiError ? e.code : 'default'));
    }
  }, [props.campaignId, err]);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(fn: () => Promise<unknown>, done?: string) {
    setError(null);
    setNote(null);
    try {
      await fn();
      if (done) setNote(done);
      await load();
    } catch (e) {
      setError(err(e instanceof ApiError ? e.code : 'default'));
    }
  }

  if (hidden || !state) return null;
  const name = (k: KindName) => (lang === 'pl' ? k.pl : k.en) || k.pl || k.en;
  const taken = new Set(state.slots.map((s) => s.kind));
  const isGm = state.myRole === 'gm';
  // a game master offers their own cards of a kind; a card that is already in is not offered again
  const offered = state.candidates.filter((c) => !state.slots.some((s) => s.card.id === c.id));
  if (state.slots.length === 0 && offered.length === 0 && state.creatable.length === 0) return null;
  const chosen = offered.find((c) => c.id === pickId) ?? offered[0];
  const chosenGm = state.gms.find((g) => g.userId === gm) ?? state.gms[0];

  return (
    <section className="panel-box stack" aria-labelledby="h-camp-shared" data-panel="shared-cards">
      <h2 id="h-camp-shared">
        {t('shared.title')}
        <Hint text={[t('shared.hint'), t(isGm ? 'shared.hintGm' : 'shared.hintPlayer')]} />
      </h2>
      {error && (
        <p className="msg error" role="alert">
          {error}
        </p>
      )}
      {note && (
        <p className="msg ok" role="status">
          {note}
        </p>
      )}
      {state.slots.length === 0 && <p className="muted">{t('shared.none')}</p>}
      {state.slots.length > 0 && (
        <ul className="people-list">
          {state.slots.map((s) => (
            <PersonRow
              key={s.kind}
              name={s.card.name || t('cards.unnamed')}
              avatarName={s.card.name}
              characterSrc={avatarUrl(s.card.id, s.card.avatarVersion)}
              sub={
                <span>
                  {name(s.kindName)} · {t('shared.setBy', { owner: s.card.owner || t('campaign.noName'), date: fmtDate(s.card.setAt.slice(0, 10), lang) })}
                </span>
              }
              aside={
                <span data-shared-open={s.kind}>
                  <Link className="btn sm primary" to={`/c/${s.card.id}`}>
                    {t('shared.open')}
                  </Link>
                </span>
              }
              attrs={{ 'data-shared-kind': s.kind }}
              actions={
                isGm
                  ? [{ id: 'unset', label: t('shared.unset'), confirm: t('shared.unsetConfirm'), danger: true, onSelect: () => run(() => api('DELETE', `/api/campaigns/${props.campaignId}/shared/${encodeURIComponent(s.kind)}`)) }]
                  : undefined
              }
              menuLabel={t('shared.menu')}
            />
          ))}
        </ul>
      )}
      {isGm &&
        state.creatable.map((c) => (
          <div className="shared-offer" key={c.kind} data-shared-create={c.kind}>
            <label>
              <span>{t('shared.createName', { kind: name(c.kindName) })}</span>
              <input name="shared-new-name" value={newName} maxLength={80} onChange={(e) => setNewName(e.target.value)} />
            </label>
            <button
              type="button"
              className="btn primary sm"
              name="shared-create"
              onClick={() => void run(() => api('POST', `/api/campaigns/${props.campaignId}/shared/${encodeURIComponent(c.kind)}/create`, { templateId: c.templateId, name: newName.trim() }).then(() => setNewName('')), t('shared.setDone'))}
            >
              {t('shared.create', { kind: name(c.kindName) })}
            </button>
          </div>
        ))}
      {offered.length > 0 && chosen && (
        <div className="shared-offer">
          <label>
            <span>{t(isGm ? 'shared.pickGm' : 'shared.pickPlayer')}</span>
            <select name="shared-card" value={chosen.id} onChange={(e) => setPickId(e.target.value)}>
              {offered.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name || t('cards.unnamed')} ({name(c.kindName)})
                </option>
              ))}
            </select>
          </label>
          {isGm ? (
            <button
              type="button"
              className="btn primary sm"
              name="shared-set"
              onClick={() => void run(() => api('PUT', `/api/campaigns/${props.campaignId}/shared/${encodeURIComponent(chosen.kind)}`, { characterId: chosen.id }), t('shared.setDone'))}
            >
              {taken.has(chosen.kind) ? t('shared.replace') : t('shared.set')}
            </button>
          ) : state.gms.length > 0 && chosenGm ? (
            <>
              <label>
                <span>{t('shared.toGm')}</span>
                <select name="shared-gm" value={chosenGm.userId} onChange={(e) => setGm(e.target.value)}>
                  {state.gms.map((g) => (
                    <option key={g.userId} value={g.userId}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="btn primary sm"
                name="shared-send"
                onClick={() => void run(() => api('POST', `/api/characters/${encodeURIComponent(chosen.id)}/send`, { userId: chosenGm.userId }), t('shared.sent', { name: chosenGm.name }))}
              >
                {t('shared.send')}
              </button>
            </>
          ) : (
            <p className="muted">{t('shared.noGm')}</p>
          )}
        </div>
      )}
    </section>
  );
}
