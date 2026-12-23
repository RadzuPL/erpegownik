import { useAuth } from '../auth';
import { useI18n, type TKey } from '../i18n';
import { ART, type ArtId } from '../landing-art';
import { NewsBox } from '../news';
import { Link } from '../router';
import { LoginForm } from './auth';

/** What the start page says Erpegownik can do, in the order of a group's life: the date, the session, the stats, the dice, the sheet. */
const FEATURES: { id: ArtId; link?: { to: string; label: TKey } }[] = [
  { id: 'plan' },
  { id: 'diary' },
  { id: 'signups', link: { to: '/open', label: 'landing.f.signups.link' } },
  { id: 'stats' },
  { id: 'teamdice', link: { to: '/teamdice', label: 'landing.f.teamdice.link' } },
  { id: 'sheets' },
  { id: 'rolls' },
  { id: 'discord' },
  { id: 'campaigns' },
  { id: 'friends' },
];

/**
 * What a visitor sees first (and on /login): on the left what the app is and what it does, on the right the sign-in box with the
 * latest news under it. On a narrow screen the order is: the introduction, the sign-in box, the features, the news.
 */
export function Landing() {
  const { t } = useI18n();
  const { config } = useAuth();
  // the Discord tile is only true where the dice bot is connected
  const features = FEATURES.filter((f) => f.id !== 'discord' || config.diceBotEnabled);
  return (
    <div className="landing">
      <div className="landing-main">
        <header className="landing-intro">
          <img className="landing-mark" src="/logo-mark.webp" alt="" width="720" height="347" />
          <div>
            <h1>{t('landing.title')}</h1>
            <p className="landing-lead">{t('landing.lead')}</p>
            <p className="muted">{t('landing.noAccount')}</p>
          </div>
        </header>
        <section className="landing-features" aria-label={t('landing.featuresLabel')}>
          {features.map((f) => (
            <article key={f.id} className="feature">
              <div className="feature-art">
                <img src={ART[f.id]} alt="" width="1100" height="500" loading="lazy" />
              </div>
              <h3>{t(`landing.f.${f.id}.title` as TKey)}</h3>
              <p>{t(`landing.f.${f.id}.text` as TKey)}</p>
              {f.link && (
                <p className="feature-link">
                  <Link to={f.link.to}>{t(f.link.label)} →</Link>
                </p>
              )}
            </article>
          ))}
        </section>
      </div>
      <aside className="landing-side">
        <section className="panel landing-login" aria-labelledby="h-login">
          <h2 id="h-login">{t('auth.loginTitle')}</h2>
          <LoginForm />
        </section>
        <NewsBox limit={3} />
      </aside>
    </div>
  );
}
