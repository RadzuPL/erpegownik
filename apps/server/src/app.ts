import { createServer, type Server } from 'node:http';
import { createRng, type Rng } from '@chronomancer/engine';
import type { Catalog } from './catalog';
import type { Config } from './config';
import type { App } from './context';
import type { DB } from './db';
import type { DiceBotApi } from './dicebot';
import type { DiscordApi } from './discord';
import type { GoogleApi } from './google';
import { createPictureFetcher, type PictureFetcher } from './picture-import';
import { OAuthStates } from './oauth-state';
import { checkOrigin, Ctx, HttpError, readJsonBody, Router, securityHeaders, serveStatic } from './http';
import type { Mailer } from './mailer';
import { registerAdminRoutes } from './routes/admin';
import { registerAuthRoutes } from './routes/auth';
import { registerCalendarRoutes } from './routes/calendar';
import { registerDiaryRoutes } from './routes/diary';
import { registerCampaignCardRoutes } from './routes/campaign-cards';
import { registerSharedCardRoutes } from './routes/shared-cards';
import { registerSessionCardRoutes } from './routes/session-cards';
import { registerCharacterRoutes } from './routes/characters';
import { registerCharacterShareRoutes } from './routes/character-share';
import { registerCardTagRoutes } from './routes/card-tags';
import { registerRollLogRoutes } from './routes/roll-log';
import { registerDiceBotRoutes } from './routes/dicebot';
import { registerDiscordRoutes } from './routes/discord';
import { registerAccountAvatarRoutes } from './routes/account-avatar';
import { registerExportRoutes } from './routes/export';
import { registerGoogleRoutes } from './routes/google';
import { registerGroupRoutes } from './routes/groups';
import { registerTransferRoutes } from './routes/transfer';
import { registerMetaRoutes } from './routes/meta';
import { registerFriendRoutes } from './routes/friends';
import { registerInvitationRoutes } from './routes/invitations';
import { registerNewsRoutes } from './routes/news';
import { registerNotificationRoutes } from './routes/notifications';
import { registerPollRoutes } from './routes/polls';
import { registerAgentRoutes } from './routes/agents';
import { handleMcp } from './mcp';
import { registerSignupRoutes } from './routes/signups';
import { registerStatsRoutes } from './routes/stats';
import { registerTeamdiceRoutes } from './routes/teamdice';
import { RollBook } from './rollbook';
import { RateLimiter } from './security';
import { Rooms } from './teamdice';
import { UpdateChecker } from './updates';
import { LoadMonitor } from './sysload';

/** An exported card with all its notes and its picture can be bigger than the 1 MB that every other request may be. */
const IMPORT_BODY_LIMIT = 16_000_000;

export interface AppDeps {
  config: Config;
  db: DB;
  catalog: Catalog;
  mailer: Mailer;
  limiter?: RateLimiter;
  google?: GoogleApi | null;
  discord?: DiscordApi | null;
  dicebot?: DiceBotApi | null;
  /** Fetches the picture a provider names (tests pass a fake; nothing in the sandbox contacts Google or Discord). */
  fetchPicture?: PictureFetcher;
  load?: Pick<LoadMonitor, 'snapshot'>;
  updates?: Pick<UpdateChecker, 'status' | 'checkNow'>;
  rolls?: RollBook;
  rng?: Rng;
  deliveryWaitMs?: number;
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
    catalog: deps.catalog,
    mailer: deps.mailer,
    limiter: deps.limiter ?? new RateLimiter(),
    google: deps.google ?? null,
    discord: deps.discord ?? null,
    dicebot: deps.dicebot ?? null,
    fetchPicture: deps.fetchPicture ?? createPictureFetcher(),
    load: deps.load ?? new LoadMonitor(),
    updates: deps.updates ?? new UpdateChecker(deps.config.version, deps.config.updateCheck),
    rolls: deps.rolls ?? new RollBook(),
    rooms: new Rooms(),
    rng: deps.rng ?? createRng(),
    deliveryWaitMs: deps.deliveryWaitMs ?? 6000,
    oauth: new OAuthStates(),
  };

  const router = new Router();
  registerMetaRoutes(router, app);
  registerAuthRoutes(router, app);
  registerGoogleRoutes(router, app);
  registerDiscordRoutes(router, app);
  registerAccountAvatarRoutes(router, app);
  registerDiceBotRoutes(router, app);
  registerCharacterRoutes(router, app);
  registerCharacterShareRoutes(router, app);
  registerCardTagRoutes(router, app);
  registerRollLogRoutes(router, app);
  registerDiaryRoutes(router, app);
  registerGroupRoutes(router, app);
  registerTransferRoutes(router, app);
  registerCampaignCardRoutes(router, app);
  registerSharedCardRoutes(router, app);
  registerSessionCardRoutes(router, app);
  registerPollRoutes(router, app);
  registerSignupRoutes(router, app);
  registerExportRoutes(router, app);
  registerNotificationRoutes(router, app);
  registerNewsRoutes(router, app);
  registerFriendRoutes(router, app);
  registerInvitationRoutes(router, app);
  registerCalendarRoutes(router, app);
  registerStatsRoutes(router, app);
  registerTeamdiceRoutes(router, app);
  registerAgentRoutes(router, app);
  registerAdminRoutes(router, app);

  const server = createServer((req, res) => {
    void handle(req, res);
  });

  async function handle(req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) {
    const ctx = new Ctx(req, res, app.config.trustProxy);
    try {
      securityHeaders(res, app.config.secureCookies);
      const { pathname } = ctx.url;

      if (pathname === '/mcp') {
        await handleMcp(app, ctx);
        return;
      }

      if (!pathname.startsWith('/api/')) {
        // a view of a sheet (snapshot or live) is for whoever has the link, not for a search engine
        if (pathname.startsWith('/v/')) res.setHeader('X-Robots-Tag', 'noindex, nofollow');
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
        if (method !== 'DELETE') ctx.body = await readJsonBody(req, method === 'POST' && pathname === '/api/characters/import' ? IMPORT_BODY_LIMIT : undefined);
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
        app.rooms.close();
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}
