import { useEffect, useState } from 'react';
import { api, type NewsItem } from './api';
import { useI18n, type Locale } from './i18n';
import { Link } from './router';
import { Band } from './ui';

/**
 * The latest news in the language of the page: null while it loads, an empty list when there is none. A failing request also gives an
 * empty list: the news are a nicety on the start page and must never turn it into an error screen.
 */
export function useNews(limit: number): NewsItem[] | null {
  const { lang } = useI18n();
  const [items, setItems] = useState<NewsItem[] | null>(null);
  useEffect(() => {
    let live = true;
    api<{ news: NewsItem[] }>('GET', `/api/news?lang=${lang}&limit=${limit}`).then(
      (r) => {
        if (live) setItems(r.news);
      },
      () => {
        if (live) setItems([]);
      },
    );
    return () => {
      live = false;
    };
  }, [lang, limit]);
  return items;
}

export const newsDate = (iso: string, lang: Locale): string =>
  new Date(iso).toLocaleDateString(lang === 'pl' ? 'pl-PL' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

/** One item. The text is shown as text (line breaks kept), never as HTML. */
export function NewsEntry({ item, clamp = false }: { item: NewsItem; clamp?: boolean }) {
  const { lang } = useI18n();
  return (
    <article className="news-item">
      <time className="news-date" dateTime={item.publishedAt}>
        {newsDate(item.publishedAt, lang)}
      </time>
      <h3>{item.title}</h3>
      {item.body !== '' && <p className={clamp ? 'news-body clamp' : 'news-body'}>{item.body}</p>}
    </article>
  );
}

/** The latest few items in a panel with a band; the link to the whole list sits in the band. Draws nothing while there are none. */
export function NewsBox({ limit = 3 }: { limit?: number }) {
  const { t } = useI18n();
  const items = useNews(limit);
  if (!items || items.length === 0) return null;
  return (
    <section className="bpanel news-box" aria-labelledby="h-news">
      <Band id="h-news" title={t('news.title')} right={<Link to="/news">{t('home.all')}</Link>} />
      <div className="bpanel-body">
        {items.map((item) => (
          <NewsEntry key={item.id} item={item} clamp />
        ))}
      </div>
    </section>
  );
}
