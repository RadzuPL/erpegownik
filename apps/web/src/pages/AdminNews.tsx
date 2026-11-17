import { useState } from 'react';
import { api, ApiError, type NewsItem } from '../api';
import { useI18n } from '../i18n';
import { newsDate } from '../news';
import { AdminTabs } from '../subnav';
import { DangerButton, useFetch } from '../ui';

type Draft = { title: string; body: string; lang: NewsItem['lang'] };
const EMPTY: Draft = { title: '', body: '', lang: 'all' };

/** One form for a new item and for changing one. */
function NewsForm(props: { draft: Draft; onChange(d: Draft): void; submitLabel: string; onSubmit(): void; onCancel?: () => void }) {
  const { t } = useI18n();
  const { draft, onChange } = props;
  return (
    <form
      className="form news-form"
      onSubmit={(e) => {
        e.preventDefault();
        props.onSubmit();
      }}
    >
      <label className="form-field">
        <span>{t('adminNews.fieldTitle')}</span>
        <input type="text" name="news-title" maxLength={120} required value={draft.title} onChange={(e) => onChange({ ...draft, title: e.target.value })} />
      </label>
      <label className="form-field">
        <span>{t('adminNews.fieldBody')}</span>
        <textarea name="news-body" rows={5} maxLength={4000} value={draft.body} onChange={(e) => onChange({ ...draft, body: e.target.value })} />
      </label>
      <label className="form-field">
        <span>{t('adminNews.fieldLang')}</span>
        <select name="news-lang" value={draft.lang} onChange={(e) => onChange({ ...draft, lang: e.target.value as Draft['lang'] })}>
          <option value="all">{t('adminNews.lang.all')}</option>
          <option value="pl">{t('adminNews.lang.pl')}</option>
          <option value="en">{t('adminNews.lang.en')}</option>
        </select>
      </label>
      <div className="btn-row inline">
        <button type="submit" className="btn primary" disabled={draft.title.trim() === ''}>
          {props.submitLabel}
        </button>
        {props.onCancel && (
          <button type="button" className="btn ghost" onClick={props.onCancel}>
            {t('common.cancel')}
          </button>
        )}
      </div>
    </form>
  );
}

/** The administrator writes the news of the start page here. */
export function AdminNews() {
  const { t, err, lang } = useI18n();
  const list = useFetch<{ news: NewsItem[] }>('/api/admin/news');
  const [fresh, setFresh] = useState<Draft>(EMPTY);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [error, setError] = useState<string | null>(null);

  const fail = (e: unknown) => setError(err(e instanceof ApiError ? e.code : 'default'));

  async function publish() {
    setError(null);
    try {
      await api('POST', '/api/admin/news', fresh);
      setFresh(EMPTY);
      list.reload();
    } catch (e) {
      fail(e);
    }
  }

  async function save(id: string) {
    setError(null);
    try {
      await api('PUT', `/api/admin/news/${id}`, draft);
      setEditing(null);
      list.reload();
    } catch (e) {
      fail(e);
    }
  }

  async function remove(id: string) {
    setError(null);
    try {
      await api('DELETE', `/api/admin/news/${id}`);
      list.reload();
    } catch (e) {
      fail(e);
    }
  }

  const items = list.data?.news ?? [];
  return (
    <div className="page narrow">
      <AdminTabs />
      <div className="page-head">
        <h1>{t('adminNews.title')}</h1>
      </div>
      <p className="muted">{t('adminNews.hint')}</p>
      {error && <p className="msg error" role="alert">{error}</p>}
      {list.error && <p className="msg error" role="alert">{list.error}</p>}

      <section className="panel-box" aria-labelledby="h-news-add">
        <h2 id="h-news-add">{t('adminNews.add')}</h2>
        <NewsForm draft={fresh} onChange={setFresh} submitLabel={t('adminNews.publish')} onSubmit={() => void publish()} />
      </section>

      {list.data && items.length === 0 && <p className="muted">{t('adminNews.empty')}</p>}
      <ul className="news-admin-list">
        {items.map((n) => (
          <li key={n.id} className="panel-box news-admin-item">
            {editing === n.id ? (
              <NewsForm draft={draft} onChange={setDraft} submitLabel={t('common.save')} onSubmit={() => void save(n.id)} onCancel={() => setEditing(null)} />
            ) : (
              <>
                <div className="news-admin-head">
                  <strong>{n.title}</strong>
                  <span className="badge">{n.lang === 'all' ? 'PL · EN' : n.lang.toUpperCase()}</span>
                </div>
                <p className="muted small">{t('adminNews.published', { date: newsDate(n.publishedAt, lang) })}</p>
                {n.body !== '' && <p className="news-body">{n.body}</p>}
                <div className="btn-row inline">
                  <button
                    type="button"
                    className="btn sm"
                    onClick={() => {
                      setEditing(n.id);
                      setDraft({ title: n.title, body: n.body, lang: n.lang });
                      setError(null);
                    }}
                  >
                    {t('common.edit')}
                  </button>
                  <DangerButton label={t('common.delete')} onConfirm={() => remove(n.id)} />
                </div>
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
