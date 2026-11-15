import { createServer, type Server } from 'node:http';
import type { Config } from './config';
import type { App } from './context';
import type { DB } from './db';
import type { DiscordApi } from './discord';
import type { GoogleApi } from './google';
import { OAuthStates } from './oauth-state';
import { checkOrigin, Ctx, HttpError, readJsonBody, Router, securityHeaders, serveStatic } from './http';
import type { Mailer } from './mailer';
import { registerAdminRoutes } from './routes/admin';
import { registerAuthRoutes } from './routes/auth';
import { registerCalendarRoutes } from './routes/calendar';
import { registerDiaryRoutes } from './routes/diary';
import { registerDiscordRoutes } from './routes/discord';
import { registerExportRoutes } from './routes/export';
import { registerGoogleRoutes } from './routes/google';
import { registerGroupRoutes } from './routes/groups';
import { registerMetaRoutes } from './routes/meta';
import { registerFriendRoutes } from './routes/friends';
import { registerInvitationRoutes } from './routes/invitations';
import { registerNotificationRoutes } from './routes/notifications';
import { registerPollRoutes } from './routes/polls';
import { registerSignupRoutes } from './routes/signups';
import { registerStatsRoutes } from './routes/stats';
import { RateLimiter } from './security';

export interface AppDeps {
  config: Config;
  db: DB;
  mailer: Mailer;
  limiter?: RateLimiter;
  google?: GoogleApi | null;
  discord?: DiscordApi | null;
}

export interface RunningApp {
  app: App;
  server: Server;
  close(): Promise<void>;
}

export function createApp(deps: AppDeps): RunningApp {
  const app: App = {
    config: deps.config,
    db: deps.db,
    mailer: deps.mailer,
    limiter: deps.limiter ?? new RateLimiter(),
    google: deps.google ?? null,
    discord: deps.discord ?? null,
    oauth: new OAuthStates(),
  };

  const router = new Router();
  registerMetaRoutes(router, app);
  registerAuthRoutes(router, app);
  registerGoogleRoutes(router, app);
  registerDiscordRoutes(router, app);
  registerDiaryRoutes(router, app);
  registerGroupRoutes(router, app);
  registerPollRoutes(router, app);
  registerSignupRoutes(router, app);
  registerExportRoutes(router, app);
  registerNotificationRoutes(router, app);
  registerFriendRoutes(router, app);
  registerInvitationRoutes(router, app);
  registerCalendarRoutes(router, app);
  registerStatsRoutes(router, app);
  registerAdminRoutes(router, app);

  const server = createServer((req, res) => {
    void handle(req, res);
  });

  async function handle(req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) {
    const ctx = new Ctx(req, res, app.config.trustProxy);
    try {
      securityHeaders(res, app.config.secureCookies);
      const { pathname } = ctx.url;

      if (!pathname.startsWith('/api/')) {
        serveStatic(app.config.webDir, ctx);
        return;
      }

      res.setHeader('Cache-Control', 'no-store');
      const method = req.method ?? 'GET';
      const match = router.match(method, pathname);
      if (match === null) throw new HttpError(404, 'not_found');
      if (match === 'method') throw new HttpError(405, 'method_not_allowed');

      ctx.params = match.params;
      if (method !== 'GET' && method !== 'HEAD') {
        checkOrigin(req, app.config.baseUrl, app.config.trustProxy);
        if (method !== 'DELETE') ctx.body = await readJsonBody(req);
      }
      await match.handler(ctx);
      if (!res.writableEnded) ctx.empty();
    } catch (e) {
      if (e instanceof HttpError) {
        ctx.json(e.status, { error: e.code, ...e.extra });
      } else {
        console.error('[error]', req.method, req.url, e);
        ctx.json(500, { error: 'internal' });
      }
    }
  }

  return {
    app,
    server,
    close: () =>
      new Promise<void>((resolve) => {
        app.limiter.close();
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}
