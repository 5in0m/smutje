// Starts Smutje from a configuration: data, guarded routes (health, auth, recipes, foods, pantry, products with Open Food Facts, plan, shopping list, AI, import, API keys, OAuth for MCP, accounts and people, household settings, export, evaluation), calendar, Google and CalDAV jobs on a one-minute tick (T5, T6, T7), daily backup and pruning of the change log and old plan proposals, running marker, setup code in the log (ARCHITECTURE.md §10, ADR-003, ADR-004, ADR-012, ADR-013, ADR-019, ADR-022, ADR-027, ADR-029, ADR-031, ADR-032, ADR-033, ADR-040, ADR-041, ADR-052).
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import type { Server } from 'node:http';
import path from 'node:path';
import { resolveApiKey } from '../app/api-keys.ts';
import { pruneOAuth, type OAuthDeps } from '../app/oauth.ts';
import { resolveAccessToken } from '../app/oauth-token.ts';
import { createSetupCode } from '../app/auth.ts';
import { dropHouseholdFromRecipes } from '../app/food-household.ts';
import { seedFoods, updateDefaultFoods } from '../app/foods.ts';
import { migrateStaples } from '../app/keep-migrate.ts';
import { restateCountedStock } from '../app/pantry-fill-migrate.ts';
import type {
  AiClient,
  CaldavApi,
  CalendarFetcher,
  GoogleApi,
  PageFetcher,
} from '../domain/ports.ts';
import { createAiClient } from '../importers/ai/openai-client.ts';
import { createCalendarFetcher } from '../importers/fetch/calendar.ts';
import { createPageFetcher } from '../importers/fetch/page.ts';
import { safeFetch } from '../importers/fetch/safe-fetch.ts';
import { lookupFacts, type FactsResult } from '../importers/off/lookup.ts';
import { backupDatabase } from '../storage/sqlite/backup.ts';
import { CHANGES_KEEP_DAYS, pruneChanges } from '../storage/sqlite/prune-changes.ts';
import { createAppServer } from './app.ts';
import { pruneProposals } from './prune-proposals.ts';
import { guardRoutes } from './auth/guard.ts';
import type { ServerConfig } from './config.ts';
import { backupDir, openAppData, today, type AppData } from './data.ts';
import type { Route } from './http/router.ts';
import { accountRoutes } from './routes/accounts.ts';
import { aiRoutes } from './routes/ai.ts';
import { authRoutes } from './routes/auth.ts';
import { cookNoteRoutes } from './routes/cook-notes.ts';
import { exportRoutes } from './routes/export.ts';
import { foodRoutes } from './routes/foods.ts';
import { healthRoutes } from './routes/health.ts';
import { importRoutes } from './routes/import.ts';
import { keyRoutes } from './routes/keys.ts';
import { pantryRoutes } from './routes/pantry.ts';
import { planRoutes } from './routes/plan.ts';
import { assistantChatRoutes } from './routes/assistant-chat.ts';
import { planAskRoutes } from './routes/plan-ask.ts';
import { proposalRoutes } from './routes/proposals.ts';
import { photoRoutes } from './routes/photos.ts';
import { productLookupRoutes } from './routes/product-lookup.ts';
import { productRoutes } from './routes/products.ts';
import { ratingRoutes } from './routes/ratings.ts';
import { storeRoutes } from './routes/stores.ts';
import { tripRoutes } from './routes/trips.ts';
import { occasionRoutes } from './routes/occasions.ts';
import { calendarRoutes } from './routes/calendar.ts';
import { connectionRoutes, FEED_JOB } from './routes/connections.ts';
import { feedJob } from './feed-job.ts';
import { caldavJob } from './caldav-job.ts';
import { googleJob } from './google-job.ts';
import { googleTasksJob } from './google-tasks-job.ts';
import { createGoogleStateStore } from './google-state.ts';
import { calendarChangeRoutes } from './routes/calendar-changes.ts';
import { CALDAV_JOB, caldavRoutes } from './routes/caldav.ts';
import { GOOGLE_JOB, GOOGLE_TASKS_JOB, googleRoutes } from './routes/google.ts';
import { createCaldavApi } from '../importers/caldav/client.ts';
import { createGoogleApi } from '../importers/google/client.ts';
import { createScheduler } from './scheduler.ts';
import { recipeRoutes } from './routes/recipes.ts';
import { settingsRoutes } from './routes/settings.ts';
import { mcpRoutes } from './routes/mcp.ts';
import { issuerOf, oauthRoutes } from './routes/oauth.ts';
import { createCodeStore } from './oauth/codes.ts';
import { remindersRoutes } from './routes/reminders.ts';
import { shortcutRoutes } from './routes/shortcut.ts';
import { shoppingRoutes } from './routes/shopping.ts';
import { stockInRoutes } from './routes/stock-in.ts';
import { statsRoutes } from './routes/stats.ts';
import { syncRoutes } from './routes/sync.ts';
import { startRunningMarker } from './running.ts';
import { APP_VERSION } from './version.ts';

const DAY_MS = 24 * 60 * 60 * 1000;

/** OAuth for MCP needs the public address as issuer; without it OAuth is off (ADR-052). */
function oauthDeps(data: AppData, publicUrl: string | undefined): OAuthDeps | undefined {
  if (publicUrl === undefined) return undefined;
  return {
    oauth: data.oauth,
    accounts: data.accounts,
    codes: createCodeStore(),
    issuer: issuerOf(publicUrl),
    now: () => data.apiKeys.now(),
    newId: () => data.apiKeys.newId(),
    newToken: () => data.apiKeys.newToken(),
    hashToken: (token) => data.apiKeys.hashToken(token),
    sha256Base64Url: (text) => createHash('sha256').update(text).digest('base64url'),
  };
}

export interface StartedServer {
  server: Server;
  data: AppData;
  close(): Promise<void>;
}

/** All API routes behind the guard; tests hand in an invented AI client, page fetcher, Open Food Facts and clock. */
export function createRoutes(
  data: AppData,
  options: {
    setupCode: string;
    publicUrl: string | undefined;
    aiClient?: AiClient;
    pages?: PageFetcher;
    offLookup?: (code: string, take: () => boolean) => Promise<FactsResult>;
    offContact?: string;
    clock?: () => number;
    /** The day as `JJJJ-MM-TT`; tests hand in a fixed one (season, plan), else the real day. */
    today?: () => string;
    log?: (line: string) => void;
    /** Subscribed calendars (T5); tests hand in an invented one. */
    calendars?: CalendarFetcher;
    /** Runs the calendar job now; `startServer` hands in its scheduler, else a scheduler of its own that never ticks. */
    runFeedNow?: () => Promise<'ok' | 'busy' | 'too-soon'>;
    /** Google Calendar (T6); tests hand in an invented one. */
    google?: GoogleApi;
    /** Runs the Google job now; as `runFeedNow`. */
    runGoogleNow?: () => Promise<'ok' | 'busy' | 'too-soon'>;
    /** Runs the Google Tasks job now (T9); as `runFeedNow`. */
    runTasksNow?: () => Promise<'ok' | 'busy' | 'too-soon'>;
    /** CalDAV (T7); tests hand in an invented one. */
    caldav?: CaldavApi;
    /** Runs the CalDAV job now; as `runFeedNow`. */
    runCaldavNow?: () => Promise<'ok' | 'busy' | 'too-soon'>;
  },
): Route[] {
  const {
    aiClient = createAiClient({ fetch: safeFetch }),
    pages = createPageFetcher(),
    offLookup,
    offContact,
    clock,
    today: day = today,
    log,
    calendars = createCalendarFetcher(),
    runFeedNow,
    google = createGoogleApi(),
    runGoogleNow,
    runTasksNow,
    caldav = createCaldavApi(),
    runCaldavNow,
    ...authOptions
  } = options;
  const lookup =
    offLookup ??
    ((code: string, take: () => boolean) =>
      lookupFacts(code, {
        take,
        fetch: safeFetch,
        version: APP_VERSION,
        ...(offContact === undefined ? {} : { contact: offContact }),
      }));
  const oauth = oauthDeps(data, options.publicUrl);
  const runFeed = runFeedNow ?? ownFeedRunner(data, calendars, clock, options.today);
  const runGoogle = runGoogleNow ?? ownGoogleRunner(data, google, clock, options.today);
  const runTasks = runTasksNow ?? ownTasksRunner(data, google, clock, options.today);
  const runCaldav = runCaldavNow ?? ownCaldavRunner(data, caldav, clock, options.today);
  const nowIso = () => new Date(clock?.() ?? Date.now()).toISOString();
  return guardRoutes(
    [
      ...healthRoutes,
      ...authRoutes({ auth: data.auth, ...authOptions }),
      ...recipeRoutes({ documents: data.documents }),
      ...cookNoteRoutes({ documents: data.documents, aiUsage: data.aiUsage, aiClient, today: day }),
      ...foodRoutes({ documents: data.documents, aiUsage: data.aiUsage, aiClient }),
      ...pantryRoutes({
        documents: data.documents,
        aiUsage: data.aiUsage,
        aiClient,
        ...(log === undefined ? {} : { log }),
      }),
      ...photoRoutes({ documents: data.documents, aiUsage: data.aiUsage, aiClient }),
      ...productRoutes({ documents: data.documents }),
      ...productLookupRoutes({
        documents: data.documents,
        lookup,
        ...(clock === undefined ? {} : { clock }),
      }),
      ...stockInRoutes({ documents: data.documents }),
      ...storeRoutes({ documents: data.documents }),
      ...tripRoutes({ documents: data.documents }),
      ...occasionRoutes({ documents: data.documents }),
      ...connectionRoutes({
        documents: data.documents,
        runFeedNow: runFeed,
        now: () => new Date(clock?.() ?? Date.now()).toISOString(),
        newId: randomUUID,
      }),
      ...googleRoutes({
        documents: data.documents,
        google,
        states: createGoogleStateStore(clock === undefined ? {} : { nowMs: clock }),
        publicUrl: options.publicUrl,
        runGoogleNow: runGoogle,
        runTasksNow: runTasks,
        now: nowIso,
        newId: randomUUID,
        ...(log === undefined ? {} : { log }),
      }),
      ...caldavRoutes({
        documents: data.documents,
        caldav,
        runCaldavNow: runCaldav,
        now: nowIso,
        newId: randomUUID,
        ...(log === undefined ? {} : { log }),
      }),
      ...calendarChangeRoutes({ documents: data.documents, now: nowIso, newId: randomUUID }),
      ...calendarRoutes({
        documents: data.documents,
        ...(options.today === undefined ? {} : { today: options.today }),
      }),
      ...ratingRoutes({ documents: data.documents }),
      ...proposalRoutes({ documents: data.documents, today: day }),
      ...assistantChatRoutes({ documents: data.documents, today: day }),
      ...planAskRoutes({ documents: data.documents, aiUsage: data.aiUsage, aiClient, today: day }),
      ...planRoutes({ documents: data.documents, today: day }),
      ...syncRoutes({ documents: data.documents, accounts: data.accounts, today: day }),
      ...shoppingRoutes({
        documents: data.documents,
        // A new or renewed list goes to Google Tasks at once, if the household switched it on (T9).
        afterListChange: () => void runTasks().catch(() => undefined),
      }),
      ...remindersRoutes({ documents: data.documents }),
      ...statsRoutes({ documents: data.documents }),
      ...aiRoutes({ documents: data.documents, aiUsage: data.aiUsage, aiClient }),
      ...importRoutes({ documents: data.documents, aiUsage: data.aiUsage, aiClient, pages }),
      ...shortcutRoutes({ documents: data.documents, aiUsage: data.aiUsage, aiClient, pages }),
      ...mcpRoutes({
        documents: data.documents,
        today: day,
        version: APP_VERSION,
        ...(clock === undefined ? {} : { clock }),
        ...(log === undefined ? {} : { log }),
      }),
      ...oauthRoutes({
        deps: oauth,
        ...(clock === undefined ? {} : { clock }),
        ...(log === undefined ? {} : { log }),
      }),
      ...keyRoutes({ apiKeys: data.apiKeys }),
      ...accountRoutes({
        accounts: data.accountsAdmin,
        hashToken: (token) => data.apiKeys.hashToken(token),
        publicUrl: options.publicUrl,
      }),
      ...settingsRoutes({ documents: data.documents }),
      ...exportRoutes({ documents: data.documents, today: day }),
    ],
    {
      auth: data.auth,
      publicUrl: options.publicUrl,
      resolveKey: (token) => resolveApiKey(data.apiKeys, token, new Date().toISOString()),
      ...(oauth === undefined
        ? {}
        : {
            resolveAccessToken: (token: string) =>
              resolveAccessToken(oauth, token, new Date().toISOString()),
          }),
    },
  );
}

/** A scheduler with only the calendar job, for `createRoutes` without `startServer`; it never ticks. */
function ownFeedRunner(
  data: AppData,
  calendars: CalendarFetcher,
  clock: (() => number) | undefined,
  today: (() => string) | undefined,
): () => Promise<'ok' | 'busy' | 'too-soon'> {
  const nowMs = clock ?? Date.now;
  const scheduler = createScheduler({ nowMs, log: () => undefined });
  scheduler.add(
    feedJob({
      documents: data.documents,
      calendars,
      now: () => new Date(nowMs()).toISOString(),
      ...(today === undefined ? {} : { today }),
    }),
  );
  return () => scheduler.runNow(FEED_JOB);
}

/** A scheduler with only the Google Tasks job, as `ownGoogleRunner` (T9). */
function ownTasksRunner(
  data: AppData,
  google: GoogleApi,
  clock: (() => number) | undefined,
  today: (() => string) | undefined,
): () => Promise<'ok' | 'busy' | 'too-soon'> {
  const nowMs = clock ?? Date.now;
  const scheduler = createScheduler({ nowMs, log: () => undefined });
  scheduler.add(
    googleTasksJob({
      documents: data.documents,
      google,
      now: () => new Date(nowMs()).toISOString(),
      ...(today === undefined ? {} : { today }),
    }),
  );
  return () => scheduler.runNow(GOOGLE_TASKS_JOB);
}

/** A scheduler with only the Google job, for `createRoutes` without `startServer`; it never ticks. */
function ownGoogleRunner(
  data: AppData,
  google: GoogleApi,
  clock: (() => number) | undefined,
  today: (() => string) | undefined,
): () => Promise<'ok' | 'busy' | 'too-soon'> {
  const nowMs = clock ?? Date.now;
  const scheduler = createScheduler({ nowMs, log: () => undefined });
  scheduler.add(
    googleJob({
      documents: data.documents,
      google,
      now: () => new Date(nowMs()).toISOString(),
      ...(today === undefined ? {} : { today }),
    }),
  );
  return () => scheduler.runNow(GOOGLE_JOB);
}

/** A scheduler with only the CalDAV job, for `createRoutes` without `startServer`; it never ticks. */
function ownCaldavRunner(
  data: AppData,
  caldav: CaldavApi,
  clock: (() => number) | undefined,
  today: (() => string) | undefined,
): () => Promise<'ok' | 'busy' | 'too-soon'> {
  const nowMs = clock ?? Date.now;
  const scheduler = createScheduler({ nowMs, log: () => undefined });
  scheduler.add(
    caldavJob({
      documents: data.documents,
      caldav,
      now: () => new Date(nowMs()).toISOString(),
      ...(today === undefined ? {} : { today }),
    }),
  );
  return () => scheduler.runNow(CALDAV_JOB);
}

function backupIfMissing(data: AppData, dataDir: string): void {
  const dir = backupDir(dataDir);
  const day = today();
  if (!existsSync(path.join(dir, `smutje-${day}.db`))) backupDatabase(data.db, dir, day);
}

/** Deletes change entries older than CHANGES_KEEP_DAYS, old plan proposals and ended OAuth connections, and logs how many, if any. */
function pruneOldChanges(data: AppData, log: (line: string) => void): void {
  const before = new Date(Date.now() - CHANGES_KEEP_DAYS * DAY_MS).toISOString();
  const count = pruneChanges(data.db, before);
  if (count > 0) log(`Changes pruned: ${String(count)}`);
  // Plan proposals older than 14 days go the same way (ADR-019).
  const proposals = pruneProposals(data.db, Date.now());
  if (proposals > 0) log(`Proposals pruned: ${String(proposals)}`);
  // Connections with an ended refresh token and unused clients (ADR-052).
  const oauth = pruneOAuth(data, new Date().toISOString());
  if (oauth.grants + oauth.clients > 0) {
    log(`OAuth pruned: ${String(oauth.grants)} connections, ${String(oauth.clients)} clients`);
  }
}

export async function startServer(
  config: ServerConfig,
  options: { hasherCost?: number; log?: (line: string) => void } = {},
): Promise<StartedServer> {
  const log = options.log ?? console.log;
  const data = openAppData(config, options);
  backupIfMissing(data, config.dataDir);
  pruneOldChanges(data, log);
  // Changed defaults and new foods of a later version come in; what the household changed stays (ADR-022).
  const foodContext = { by: 'system', now: new Date().toISOString(), newId: randomUUID };
  const updated = updateDefaultFoods(data.documents, foodContext);
  if (updated.count > 0) log(`Foods updated: ${String(updated.count)}`);
  // „Immer da“ moves to the minimum stock at the food once (ADR-053); only counts go to the log.
  const staples = migrateStaples(data.documents, foodContext);
  if (staples.items > 0) {
    log(`Staples moved: ${String(staples.foods)} foods, ${String(staples.items)} items`);
  }
  // Pantry items counted in packs go into the fill of their product once (ADR-071); only the count goes to the log.
  const restated = restateCountedStock(data.documents, foodContext);
  if (restated.items > 0) log(`Pantry items restated in fill: ${String(restated.items)}`);
  const seeded = seedFoods(data.documents, foodContext);
  if (seeded.count > 0) log(`Foods added: ${String(seeded.count)}`);
  if (seeded.skipped.length > 0) log(`Foods skipped (name taken): ${seeded.skipped.join(', ')}`);
  // Household articles never stay in recipes (P29); only counts go to the log.
  const dropped = dropHouseholdFromRecipes(data.documents, foodContext);
  if (dropped.ingredients > 0)
    log(
      `Household articles dropped from recipes: ${String(dropped.ingredients)} in ${String(dropped.recipes)}`,
    );
  // Background jobs one after another on a one-minute tick (T5); the daily backup stays as it is.
  const scheduler = createScheduler({ nowMs: Date.now, log });
  scheduler.add(feedJob({ documents: data.documents, calendars: createCalendarFetcher() }));
  const google = createGoogleApi();
  scheduler.add(googleJob({ documents: data.documents, google }));
  scheduler.add(googleTasksJob({ documents: data.documents, google }));
  const caldav = createCaldavApi();
  scheduler.add(caldavJob({ documents: data.documents, caldav }));
  const ticker = setInterval(() => {
    void scheduler.tick();
  }, 60_000);
  ticker.unref();
  const timer = setInterval(() => {
    try {
      backupDatabase(data.db, backupDir(config.dataDir), today());
      pruneOldChanges(data, log);
    } catch (error) {
      console.error(error);
    }
  }, DAY_MS);
  timer.unref();

  // The code only lives in memory; it is useless once an account exists.
  const setupCode = config.setupCode ?? createSetupCode((n) => new Uint8Array(randomBytes(n)));
  if (data.auth.setupStatus().needed) log(`Setup code: ${setupCode}`);

  const server = createAppServer({
    routes: createRoutes(data, {
      setupCode,
      publicUrl: config.publicUrl,
      log,
      runFeedNow: () => scheduler.runNow(FEED_JOB),
      google,
      runGoogleNow: () => scheduler.runNow(GOOGLE_JOB),
      runTasksNow: () => scheduler.runNow(GOOGLE_TASKS_JOB),
      caldav,
      runCaldavNow: () => scheduler.runNow(CALDAV_JOB),
      ...(config.offContact === undefined ? {} : { offContact: config.offContact }),
    }),
    staticRoot: config.staticDir,
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(config.port, config.host, () => {
      server.off('error', reject);
      resolve();
    });
  });
  const running = startRunningMarker(config.dataDir);
  return {
    server,
    data,
    close: () =>
      new Promise((resolve) => {
        clearInterval(timer);
        clearInterval(ticker);
        running.stop();
        server.closeAllConnections();
        server.close(() => {
          data.db.close();
          resolve();
        });
      }),
  };
}
