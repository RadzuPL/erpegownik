import { useEffect, useRef } from 'react';
import { acceptPreferences, closeConsent, declinePreferences, useConsent } from './consent';
import { useI18n } from './i18n';
import { Link } from './router';

/**
 * The question about what the browser may keep. It is shown until the person answers (and again after a year, or when they
 * open it from the footer). Both answers are the same kind of button, side by side, so that neither is pushed. The page behind it
 * stays usable: nothing here is a wall.
 */
export function CookieBanner() {
  const { t } = useI18n();
  const { level, reopened } = useConsent();
  const visible = level === null || reopened;
  const first = useRef<HTMLButtonElement>(null);

  // opened by the person from the footer: put the keyboard on it; the first time, do not take the focus away from the page
  useEffect(() => {
    if (reopened) first.current?.focus();
  }, [reopened]);

  useEffect(() => {
    if (!visible || level === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeConsent();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visible, level]);

  if (!visible) return null;
  return (
    <section className="cookie" role="dialog" aria-modal="false" aria-labelledby="cookie-title" aria-describedby="cookie-text">
      <div className="cookie-body">
        <h2 id="cookie-title">{t('cookie.title')}</h2>
        <p id="cookie-text">{t('cookie.text')}</p>
        <p className="cookie-more">
          <Link to="/privacy">{t('cookie.more')}</Link>
          {level !== null && <span className="muted"> · {t(level === 'all' ? 'cookie.now.all' : 'cookie.now.necessary')}</span>}
        </p>
      </div>
      <div className="cookie-actions">
        <button ref={first} type="button" className="btn" data-consent="necessary" onClick={declinePreferences}>
          {t('cookie.necessary')}
        </button>
        <button type="button" className="btn" data-consent="all" onClick={acceptPreferences}>
          {t('cookie.accept')}
        </button>
        {level !== null && (
          <button type="button" className="btn ghost" data-consent="close" onClick={closeConsent}>
            {t('cookie.cancel')}
          </button>
        )}
      </div>
    </section>
  );
}
