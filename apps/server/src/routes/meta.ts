import type { App } from '../context';
import type { Router } from '../http';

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
      discordEnabled: app.discord !== null,
    });
  });
}
