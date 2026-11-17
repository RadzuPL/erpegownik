import { useI18n } from '../i18n';
import { NewsEntry, useNews } from '../news';
import { Link } from '../router';

/** Every news item (the latest fifty), for visitors and for members alike. */
export function News() {
  const { t } = useI18n();
  const items = useNews(50);
  return (
    <div className="page narrow">
      <div className="page-head">
        <h1>{t('news.title')}</h1>
      </div>
      {items === null && <p className="muted">{t('common.loading')}</p>}
      {items !== null && items.length === 0 && <p className="muted">{t('news.empty')}</p>}
      <div className="news-list">
        {(items ?? []).map((item) => (
          <NewsEntry key={item.id} item={item} />
        ))}
      </div>
      <p className="links">
        <Link to="/">{t('common.back')}</Link>
      </p>
    </div>
  );
}
