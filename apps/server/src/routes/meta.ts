import type { App } from '../context';
import { HttpError, type Router } from '../http';
import { requireUser } from '../session';

export function registerMetaRoutes(r: Router, app: App) {
  r.add('GET', '/api/health', (ctx) => {
    ctx.json(200, { ok: true, version: app.config.version });
  });

  r.add('GET', '/api/config', (ctx) => {
    ctx.json(200, {
      version: app.config.version,
      registrationEnabled: app.config.registrationEnabled,
      mailEnabled: app.mailer.enabled,
      googleEnabled: app.google !== null,
      /** Sign in with Discord is offered. */
      discordEnabled: app.discord !== null,
      /** The dice bot can post the rolls of a card to a channel. */
      diceBotEnabled: app.dicebot !== null,
      /** Who is responsible for this instance, for the privacy policy and the terms; empty strings when not set. */
      operator: app.config.operator,
    });
  });

  // The sheet templates, by game system. (`/api/systems` is the list of systems a user keeps for the diary: another thing.)
  r.add('GET', '/api/catalog/systems', (ctx) => {
    requireUser(app, ctx);
    ctx.json(200, { systems: app.catalog.systems });
  });

  r.add('GET', '/api/templates/:id', (ctx) => {
    requireUser(app, ctx);
    const t = app.catalog.templates.get(ctx.params['id'] ?? '');
    if (!t) throw new HttpError(404, 'not_found');
    ctx.json(200, { template: t.template, labels: t.labels });
  });
}
