import { Fragment, type ReactNode } from 'react';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';
import { legalDate, legalDoc, type Block, type LegalKind } from '../legal';
import { Link } from '../router';

/** Puts a link where the `{name}` marks of a translated sentence are. */
function withLinks(text: string, links: Record<string, ReactNode>): ReactNode[] {
  return text.split(/(\{[a-z]+\})/).map((part, i) => {
    const key = /^\{([a-z]+)\}$/.exec(part)?.[1];
    return <Fragment key={i}>{key !== undefined && key in links ? links[key] : part}</Fragment>;
  });
}

/** Addresses in the texts are shown as links. */
function linkify(text: string): ReactNode[] {
  return text.split(/(https:\/\/[^\s)]+[^\s).,;])/).map((part, i) =>
    /^https:\/\//.test(part) ? (
      <a key={i} href={part} target="_blank" rel="noopener noreferrer">
        {part}
      </a>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    ),
  );
}

function Item({ text }: { text: string }) {
  const at = text.indexOf(' — ');
  if (at < 0) return <li>{linkify(text)}</li>;
  return (
    <li>
      <strong>{text.slice(0, at)}</strong>
      {' — '}
      {linkify(text.slice(at + 3))}
    </li>
  );
}

function BlockView({ block }: { block: Block }) {
  if (typeof block === 'string') return <p>{linkify(block)}</p>;
  return (
    <ul>
      {block.map((item, i) => (
        <Item key={i} text={item} />
      ))}
    </ul>
  );
}

/** `/privacy` and `/terms`: public pages, the same for a visitor and a member. */
export function Legal({ doc }: { doc: LegalKind }) {
  const { t, lang } = useI18n();
  const { config } = useAuth();
  const op = config.operator;
  const text = legalDoc(doc, lang, op);
  const other: LegalKind = doc === 'privacy' ? 'terms' : 'privacy';
  return (
    <article className="legal">
      <h1>{text.title}</h1>
      <p className="muted">{t('legal.updated', { date: legalDate(lang) })}</p>
      <p>{text.intro}</p>
      {!op.name || !op.email ? <p className="msg warn">{t('legal.operatorMissing')}</p> : null}
      <nav className="legal-toc" aria-label={t('legal.toc')}>
        <strong>{t('legal.toc')}</strong>
        <ol>
          {text.sections.map((s) => (
            <li key={s.id}>
              <a href={`#${s.id}`}>{s.title.replace(/^\d+\.\s*/, '')}</a>
            </li>
          ))}
        </ol>
      </nav>
      {text.sections.map((s) => (
        <section key={s.id} id={s.id}>
          <h2>{s.title}</h2>
          {s.blocks.map((b, i) => (
            <BlockView key={i} block={b} />
          ))}
        </section>
      ))}
      <p className="muted">{withLinks(t('legal.otherDoc', { link: '{link}' }), { link: <Link to={`/${other}`}>{t(other === 'terms' ? 'foot.terms' : 'foot.privacy')}</Link> })}</p>
    </article>
  );
}

/** One sentence under the sign-in and the registration forms. */
export function LegalNote() {
  const { t } = useI18n();
  return (
    <p className="legal-note muted">
      {withLinks(t('legal.note'), {
        terms: <Link to="/terms">{t('foot.terms')}</Link>,
        privacy: <Link to="/privacy">{t('foot.privacy')}</Link>,
      })}
    </p>
  );
}
