import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';
import { isValidTimeZone } from './time';
import { timezoneFromPhone } from './phoneTimezone';
import { encryptField, encryptNullable, decryptField, decryptNullable, safeDecryptField, safeDecryptNullable, encryptBytes, decryptBytes } from './crypto';

// On Railway, use the mounted volume at /data. Locally, use ./data
export const DB_PATH = process.env.DB_PATH || path.join(process.cwd(), 'data', 'edg3.db');

// Ensure data directory exists
const dataDir = path.dirname(DB_PATH);
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

let db: Database.Database;

export function getDb(): Database.Database {
  if (!db) {
    db = new Database(DB_PATH);
    db.pragma('journal_mode = WAL');
    db.pragma('busy_timeout = 5000'); // wait up to 5s on write contention before throwing
    db.pragma('foreign_keys = ON');
    initSchema(db);
  }
  return db;
}

// Exported for regression testing: the FULL schema init (CREATE TABLE/INDEX block →
// applyMigrations → deferred indexes). Must succeed against an existing DB that predates
// any migration-added column — see lib/db-migrations.test.ts (prod incident 2026-06-18).
export function initSchema(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      profile_summary TEXT,
      call_time TEXT DEFAULT '07:00',
      timezone TEXT DEFAULT 'America/New_York',
      onboarding_complete INTEGER DEFAULT 0,
      trade_alerts_enabled INTEGER NOT NULL DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS priorities (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id),
      text TEXT NOT NULL,
      week_of TEXT NOT NULL,
      rank INTEGER NOT NULL,
      energy_cost TEXT CHECK(energy_cost IN ('high', 'medium', 'low')),
      created_at TEXT DEFAULT (datetime('now'))
    );

    -- Daily energy signal: one row per user per day; source determines confidence.
    -- 'override' wins over 'whoop' (subjective felt-energy beats recovery score).
    CREATE TABLE IF NOT EXISTS energy_log (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id    INTEGER NOT NULL REFERENCES users(id),
      date       TEXT NOT NULL,
      level      TEXT NOT NULL CHECK(level IN ('red', 'yellow', 'green')),
      source     TEXT NOT NULL CHECK(source IN ('whoop', 'manual', 'override')),
      created_at TEXT DEFAULT (datetime('now')),
      UNIQUE(user_id, date)
    );

    CREATE TABLE IF NOT EXISTS memories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id),
      type TEXT NOT NULL CHECK(type IN ('profile','transcript','recommendation','insight','calendar_note')),
      content TEXT NOT NULL,
      metadata TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS briefings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id),
      content TEXT NOT NULL,
      vapi_call_id TEXT,
      status TEXT DEFAULT 'pending' CHECK(status IN ('pending','calling','completed','failed','missed')),
      scheduled_for TEXT NOT NULL,
      transcript TEXT,
      user_response TEXT,
      retry_attempted INTEGER DEFAULT 0,
      calendar_actions TEXT,
      edge_promises TEXT,
      tool_actions TEXT,
      error_code TEXT,
      is_open_call INTEGER DEFAULT 0,
      is_journal INTEGER NOT NULL DEFAULT 0,
      audio_url TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS calendar_tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER UNIQUE NOT NULL REFERENCES users(id),
      access_token TEXT NOT NULL,
      refresh_token TEXT,
      expiry TEXT,
      scope TEXT,
      updated_at TEXT DEFAULT (datetime('now'))
    );

    -- Multi-account Google linking: a SECOND, optional Google account dedicated to Gmail
    -- (e.g. work calendar + personal Gmail). Kept as a separate table (mirroring whoop_tokens)
    -- rather than adding account_type to calendar_tokens — that table's user_id is UNIQUE, so
    -- supporting two accounts there would require rebuilding the encrypted-token table. A new
    -- additive table is zero-migration-risk and yields the same outcome. access/refresh tokens
    -- encrypted at rest; email stored plaintext (display field, same tier as users.email).
    CREATE TABLE IF NOT EXISTS gmail_tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER UNIQUE NOT NULL REFERENCES users(id),
      access_token TEXT NOT NULL,
      refresh_token TEXT,
      expiry TEXT,
      scope TEXT,
      email TEXT,
      updated_at TEXT DEFAULT (datetime('now'))
    );

    -- Append-only audit of Gmail drafts created on a user's behalf (draft-only;
    -- we never send). Recipient + subject are encrypted at rest (PII). Doubles as
    -- the source for the per-user anti-spam rate limit (count rows in a window).
    CREATE TABLE IF NOT EXISTS gmail_drafts_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id),
      recipient TEXT,
      subject TEXT,
      draft_id TEXT,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id),
      text TEXT NOT NULL,
      completed INTEGER DEFAULT 0,
      completed_at TEXT,
      source TEXT DEFAULT 'manual' CHECK(source IN ('manual', 'edg3')),
      date TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now'))
    );

    -- R17 T2 (Core, additive): one-tap post-call quality signal (1–5 stars).
    CREATE TABLE IF NOT EXISTS call_feedback (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      briefing_id TEXT,
      rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
      note TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS undo_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id),
      label TEXT NOT NULL,
      payload TEXT NOT NULL,
      undone INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now'))
    );

    -- Outreach threads Edge drafted, watched for replies (email-reply tracking).
    -- Only threads Edge itself started are ever recorded here; recipient/context are PII
    -- (encrypted at rest, same field cipher as tokens/transcripts/#4).
    CREATE TABLE IF NOT EXISTS watched_threads (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id),
      thread_id TEXT NOT NULL,
      recipient TEXT,
      context TEXT,
      event_title TEXT,
      event_date TEXT,
      last_seen_message_id TEXT,
      status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','handled','dismissed')),
      created_at INTEGER NOT NULL
    );

    -- In-app notification center. title/body can contain reply content → PII (encrypted at rest).
    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id),
      type TEXT NOT NULL DEFAULT 'reply',
      title TEXT,
      body TEXT,
      read INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );

    -- IP-based rate limiting (#8). Fixed-window counters keyed by "{type}:{identifier}".
    -- Rows are self-expiring (expires_at checked on each access) and pruned opportunistically.
    CREATE TABLE IF NOT EXISTS rate_limits (
      key TEXT PRIMARY KEY,
      count INTEGER NOT NULL DEFAULT 1,
      window_start INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    );

    -- Short-TTL dedupe keys for event-creation idempotency (#3). Rows expire after 5 min.
    -- The composite PRIMARY KEY enables an atomic INSERT OR IGNORE + changes-check pattern
    -- (no separate SELECT → no TOCTOU race even under concurrent calls).
    CREATE TABLE IF NOT EXISTS event_dedupe_keys (
      user_id INTEGER NOT NULL,
      dedupe_key TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, dedupe_key)
    );

    -- Vapi webhook/tool-call auth events (#2 telemetry). Only mismatches are recorded —
    -- accepted calls are not logged (high-volume). Used to verify Vapi sends the right
    -- secret during the 24h fail-open window before VAPI_SECRET_ENFORCE is flipped on.
    -- Capped at 1000 rows; pruned on each insert to stay lean.
    CREATE TABLE IF NOT EXISTS vapi_auth_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      endpoint TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    -- One-time server-issued tokens for hard delete-confirmation (#9). The model must
    -- present a token it received from the server — it cannot mint one itself — closing
    -- the self-confirmation hole. Rows are purged opportunistically on each issue() call.
    CREATE TABLE IF NOT EXISTS delete_confirm_tokens (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      used INTEGER NOT NULL DEFAULT 0
    );

    -- T4-4 — Webhook-level idempotency gate. Prevents double-processing when Vapi retries
    -- the same end-of-call-report. event_key = "<callId>:<type>". INSERT OR IGNORE is atomic
    -- in SQLite — eliminates the TOCTOU race in the status-flag check. Pruned at 24h via 3am cron.
    CREATE TABLE IF NOT EXISTS webhook_dedup_keys (
      event_key    TEXT PRIMARY KEY,
      processed_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- T4-4 — Tool-call idempotency gate. Prevents double-execution of mutations when Vapi
    -- retries a tool call after a transient timeout. toolcall_id comes from Vapi's toolCallList[i].id.
    -- result is stored so concurrent retries can return the same response. Pruned at 10min via 3am cron.
    CREATE TABLE IF NOT EXISTS tool_call_dedup_keys (
      toolcall_id  TEXT PRIMARY KEY,
      result       TEXT NOT NULL DEFAULT '',
      processed_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- T0-4 — Single-instance scheduler lock. Guards the per-minute call-dispatch tick so a
    -- second Railway replica (or an overlapping slow tick) can't double-dial the 7am call.
    -- An instance claims the lock atomically before dispatching and releases it after; a lock
    -- with a past expires_at is auto-reclaimable (covers a crashed holder). lock_name is the
    -- resource ('dispatch'); holder is a per-process id; TTL < tick interval so it self-heals.
    CREATE TABLE IF NOT EXISTS scheduler_lock (
      lock_name   TEXT PRIMARY KEY,
      holder      TEXT NOT NULL,
      acquired_at TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at  TEXT NOT NULL
    );

    -- Day-1 preview briefing — generated once on first dashboard load after onboarding.
    -- UNIQUE on user_id ensures a single preview per user; INSERT OR IGNORE handles races.
    CREATE TABLE IF NOT EXISTS preview_briefings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER UNIQUE NOT NULL REFERENCES users(id),
      content TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now'))
    );

    -- Append-only action audit log (#7). Records every calendar mutation (both
    -- voice and web paths). No row-cap — unlike briefings.tool_actions (50-row
    -- mutable JSON blob). snapshot_before/after hold JSON calendar state; populated
    -- where available, null otherwise (future: handlers capture pre/post state).
    -- This table is the data source for Core's "Recent Activity" dashboard feed.
    CREATE TABLE IF NOT EXISTS audit_log (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id         INTEGER NOT NULL,
      briefing_id     INTEGER,           -- null = web-initiated action
      action          TEXT    NOT NULL,  -- fn name: createEvent, moveEvent, deleteEvent…
      args_json       TEXT    NOT NULL,  -- JSON args passed to the tool/route
      result_text     TEXT,              -- human-readable outcome returned to caller
      ok              INTEGER NOT NULL DEFAULT 1, -- 1=success, 0=failure/rejection
      snapshot_before TEXT,              -- JSON calendar state before change (nullable)
      snapshot_after  TEXT,              -- JSON calendar state after change (nullable)
      created_at      TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    -- Structured, durable facts extracted from call transcripts (compounding memory).
    -- Deduplicated by (category, entity) so facts evolve instead of accumulating noise.
    -- Bi-temporal: valid_from/valid_until enable conflict retirement without hard-delete.
    -- Retired facts (valid_until IS NOT NULL) are historical record; active = valid_until IS NULL.
    CREATE TABLE IF NOT EXISTS facts (
      id                 INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id            INTEGER NOT NULL REFERENCES users(id),
      -- T3-1-A: 'pattern' added so factPatterns land in the Patterns tab. R34: 'commitment'
      -- (accountability). M4-5: 'weekly_summary' + 'lifetime_profile' (hierarchical synthesis).
      -- NOTE: SQLite can't ALTER a CHECK — a long-lived DB created before a category was added keeps
      -- the old CHECK and would reject the new category's INSERTs until a table rebuild. Prod uses an
      -- ephemeral volume and initializes fresh with THIS CHECK, so new categories work in prod; a
      -- deliberate facts rebuild for any persistent dev DB is deferred/flagged (not done unprompted on
      -- the core memory table). Fact inserts are best-effort (try/catch), so no crash either way.
      category           TEXT NOT NULL CHECK(category IN ('person','project','goal','preference','fact','pattern','commitment','weekly_summary','lifetime_profile','user_note')),
      statement          TEXT NOT NULL,
      entity             TEXT,
      learned_at         TEXT NOT NULL DEFAULT (datetime('now')),
      confidence         TEXT NOT NULL DEFAULT 'high' CHECK(confidence IN ('high','low')),
      source_briefing_id INTEGER REFERENCES briefings(id),
      valid_from         TEXT NOT NULL DEFAULT (datetime('now')),
      valid_until        TEXT,
      confidence_score   REAL NOT NULL DEFAULT 1.0,
      last_confirmed_at  TEXT DEFAULT (datetime('now')),
      -- M4-6 — times this fact has been surfaced into a call/briefing context (ranking signal).
      reference_count    INTEGER NOT NULL DEFAULT 0
    );

    -- Immutable audit trail: snapshot of a fact's value before it was retired or updated.
    -- Written before every retire/update — never modified after insert.
    CREATE TABLE IF NOT EXISTS fact_history (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      fact_id     INTEGER NOT NULL,
      user_id     INTEGER NOT NULL REFERENCES users(id),
      statement   TEXT NOT NULL,
      entity      TEXT,
      category    TEXT NOT NULL,
      retired_at  TEXT NOT NULL DEFAULT (datetime('now')),
      reason      TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_fact_history_fact ON fact_history(fact_id);
    CREATE INDEX IF NOT EXISTS idx_fact_history_user ON fact_history(user_id, retired_at DESC);

    -- Whoop OAuth tokens (health data PII — encrypted at rest).
    -- expires_at is epoch ms for easy Date.now() comparison.
    CREATE TABLE IF NOT EXISTS whoop_tokens (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id      INTEGER UNIQUE NOT NULL REFERENCES users(id),
      access_token  TEXT NOT NULL,
      refresh_token TEXT NOT NULL,
      expires_at    INTEGER NOT NULL,
      scope         TEXT,
      updated_at    TEXT DEFAULT (datetime('now'))
    );

    -- Daily energy state for a user — one row per user per day (UNIQUE enforces the
    -- upsert contract). Source tracks whether the level was auto-derived from Whoop,
    -- manually entered, or overridden by the user (override wins over whoop).
    CREATE TABLE IF NOT EXISTS energy_log (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id    INTEGER NOT NULL REFERENCES users(id),
      date       TEXT NOT NULL,
      level      TEXT NOT NULL CHECK(level IN ('red', 'yellow', 'green')),
      source     TEXT NOT NULL DEFAULT 'manual' CHECK(source IN ('whoop', 'manual', 'override')),
      created_at TEXT DEFAULT (datetime('now')),
      UNIQUE(user_id, date)
    );

    -- Sub-goals that hang off a focus area (priorities row). Powers the Focus Scoreboard:
    -- Core reads these for progress display; user checks them off as they complete work.
    -- completed_at captures when done so briefings can celebrate recent wins.
    CREATE TABLE IF NOT EXISTS focus_milestones (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id      INTEGER NOT NULL REFERENCES users(id),
      priority_id  INTEGER NOT NULL REFERENCES priorities(id),
      title        TEXT NOT NULL,
      done         INTEGER NOT NULL DEFAULT 0,
      sort_order   INTEGER NOT NULL DEFAULT 0,
      created_at   TEXT NOT NULL DEFAULT (datetime('now')),
      completed_at TEXT
    );

    -- Daily Focus + Energy scores. One row per user per day (UNIQUE enforces upsert).
    -- Recomputed before every morning call; drivers stored as JSON arrays so Core and
    -- Design can render explanations without re-running the scoring logic.
    CREATE TABLE IF NOT EXISTS calendar_scores (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id         INTEGER NOT NULL REFERENCES users(id),
      date            TEXT NOT NULL,
      focus_score     INTEGER NOT NULL,
      energy_score    INTEGER NOT NULL,
      focus_drivers   TEXT,
      energy_drivers  TEXT,
      created_at      TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, date)
    );

    -- Structured energy profile: the user's stated peak/trough windows (hour 0–23).
    -- One row per user (upserted). Peak = high-energy window; trough = low-energy dip.
    -- Core derives this from free-text preference facts as v1 and swaps to this once live.
    CREATE TABLE IF NOT EXISTS energy_profile (
      user_id     INTEGER PRIMARY KEY REFERENCES users(id),
      peak_start  INTEGER NOT NULL,
      peak_end    INTEGER NOT NULL,
      trough_start INTEGER NOT NULL,
      trough_end  INTEGER NOT NULL,
      updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- LLM-derived energy classification cache for Google Calendar events.
    -- Keyed by (user_id, google_event_id). title_hash detects title changes so
    -- a renamed event is re-tagged automatically on next score computation.
    -- demand: high | med | low. type: free-text category (e.g. 'deep-work', 'admin').
    CREATE TABLE IF NOT EXISTS event_energy_tags (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id         INTEGER NOT NULL REFERENCES users(id),
      google_event_id TEXT NOT NULL,
      type            TEXT NOT NULL,
      demand          TEXT NOT NULL CHECK(demand IN ('high', 'med', 'low')),
      title_hash      TEXT NOT NULL,
      tagged_at       TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, google_event_id)
    );

    -- Daily focus areas recommended by Edge each morning.
    -- Day-scoped: recomputed fresh each morning, anchored to stable overarching priorities.
    -- focus_areas: JSON array of {title, rationale, confidence, anchor?}.
    CREATE TABLE IF NOT EXISTS daily_focus (
      id                INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id           INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      date              TEXT NOT NULL,
      focus_areas       TEXT NOT NULL DEFAULT '[]',
      generated_at      TEXT NOT NULL DEFAULT (datetime('now')),
      confirmed         INTEGER NOT NULL DEFAULT 0,
      dismissed_titles  TEXT NOT NULL DEFAULT '[]',
      UNIQUE(user_id, date)
    );

    -- C14 — voice-set custom trade alerts. Derrick SPEAKS these to Edge ("call me if SOXX breaks
    -- 501.30"); the trade-monitor service polls the active definitions and fires an outbound call
    -- when a condition triggers. Constant DEFAULTs only (S9 lesson: SQLite can't ALTER-add a
    -- non-constant default), so this ships as a fresh CREATE, never an ALTER.
    CREATE TABLE IF NOT EXISTS trade_alerts (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      symbol      TEXT NOT NULL,
      direction   TEXT NOT NULL CHECK(direction IN ('above','below')),
      level       REAL NOT NULL,
      note        TEXT,
      status      TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','fired','cancelled')),
      created_at  TEXT NOT NULL DEFAULT (datetime('now')),
      fired_at    TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_trade_alerts_active ON trade_alerts(status, user_id);

    -- Idempotency registry for calendar plan executions (hero loop).
    -- One row per (user, plan) — INSERT OR IGNORE makes apply idempotent.
    -- plan_id is a UUID generated by Core before the apply call; Core checks
    -- this table first to guard against double-submit on retry/re-render.
    CREATE TABLE IF NOT EXISTS calendar_plan_executions (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id        INTEGER NOT NULL REFERENCES users(id),
      plan_id        TEXT NOT NULL,
      status         TEXT NOT NULL DEFAULT 'applied' CHECK(status IN ('applied', 'reverted')),
      mutation_count INTEGER NOT NULL DEFAULT 0,
      applied_at     TEXT NOT NULL DEFAULT (datetime('now')),
      reverted_at    TEXT,
      UNIQUE(user_id, plan_id)
    );

    -- Open loops / commitment tracking. description is email-derived PII → encrypted at rest.
    -- Retention: resolved/dismissed rows pruned after 30 days via openLoopQueries.prune().
    CREATE TABLE IF NOT EXISTS open_loops (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id     INTEGER NOT NULL REFERENCES users(id),
      description TEXT NOT NULL,
      type        TEXT NOT NULL CHECK(type IN ('commitment_made','awaiting_you','deadline')),
      source      TEXT NOT NULL CHECK(source IN ('email','call','calendar')),
      due_date    TEXT,
      status      TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','done','dismissed')),
      created_at  TEXT DEFAULT (datetime('now')),
      resolved_at TEXT
    );

    CREATE TABLE IF NOT EXISTS support_messages (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id    INTEGER NOT NULL REFERENCES users(id),
      type       TEXT NOT NULL CHECK(type IN ('feedback','question','issue')),
      message    TEXT NOT NULL,
      status     TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','seen','resolved')),
      created_at TEXT DEFAULT (datetime('now'))
    );

    -- Public landing-page waitlist signups (no auth — pre-account).
    CREATE TABLE IF NOT EXISTS waitlist (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      email      TEXT NOT NULL UNIQUE,
      source     TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );

    -- Relationship Memory (M2) — per-person interaction index.
    -- Built from calendar attendees; tracks how often + when each person interacts.
    -- updated_at set on every sync so staleness can be detected.
    CREATE TABLE IF NOT EXISTS people_profiles (
      id                   INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id              INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      canonical_name       TEXT NOT NULL,
      email                TEXT,
      interaction_count    INTEGER NOT NULL DEFAULT 0,
      last_interaction     TEXT,      -- ISO date of most recent past event with this person
      upcoming_interaction TEXT,      -- ISO date of next future event (if any)
      updated_at           TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_people_profiles_unique
      ON people_profiles(user_id, canonical_name);

    -- Round 8 (M4-4): social mental models — what Edge knows about the people in the
    -- user's life (Core writes via Darren's social-model pipeline). goals/communication_style/
    -- relationship_state/last_interaction are encrypted at rest (PII about third parties);
    -- person_name stays plaintext as the UNIQUE lookup key (same tier as people_profiles.canonical_name).
    CREATE TABLE IF NOT EXISTS people_models (
      id                  INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id             INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      person_name         TEXT NOT NULL,
      goals               TEXT,
      communication_style TEXT,
      relationship_state  TEXT,
      last_interaction    TEXT,
      health_score        REAL NOT NULL DEFAULT 1.0,
      updated_at          TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, person_name)
    );

    -- Pattern cache: computed behavioral patterns from calendar + Whoop history.
    -- One row per user, refreshed on each briefing call (fire-and-forget).
    -- Stores a JSON array of PatternInsight objects; computed_at for freshness.
    CREATE TABLE IF NOT EXISTS pattern_cache (
      user_id     INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      patterns    TEXT NOT NULL DEFAULT '[]',
      computed_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Episode store (episodic memory tier).
    -- content_raw is the preserved call transcript (or lightly-processed record for email/calendar).
    -- Encrypted at rest — this is the rawest PII we hold; never leaks cross-user.
    -- topics + commitments are JSON string[] — tagged at write time; used for briefing recall.
    -- Retention: rows older than 18 months may be pruned; episodeQueries.prune() handles it.
    CREATE TABLE IF NOT EXISTS episodes (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      source       TEXT NOT NULL CHECK(source IN ('call', 'calendar', 'email')),
      occurred_at  TEXT NOT NULL,
      content_raw  TEXT NOT NULL,
      topics       TEXT NOT NULL DEFAULT '[]',
      commitments  TEXT NOT NULL DEFAULT '[]',
      created_at   TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- OAuth CSRF state tokens — one-time-use, short-lived (10 min).
    -- Generated in /api/[calendar|whoop]/connect; consumed (verified + deleted) in /api/[...]/callback.
    CREATE TABLE IF NOT EXISTS oauth_state (
      state      TEXT PRIMARY KEY,
      user_id    INTEGER NOT NULL REFERENCES users(id),
      flow       TEXT NOT NULL CHECK(flow IN ('calendar','whoop','gmail')),
      expires_at TEXT NOT NULL
    );

    -- Pre-warmed briefing context generated nightly before the user's morning call.
    -- Reduces cold-start latency. One row per user per day; upsert on regeneration.
    -- context_pack encrypted at rest (contains memory content).
    CREATE TABLE IF NOT EXISTS briefing_context_packs (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id      INTEGER NOT NULL REFERENCES users(id),
      pack_date    TEXT NOT NULL,
      context_pack TEXT NOT NULL,
      generated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, pack_date)
    );

    -- Dead-letter queue for webhook calls that failed even after retry.
    -- Populated by lib/scheduler.ts when the DB-flagged retry also fails.
    -- Daily check logs a warning to Railway if any rows exist in the last 24h.
    CREATE TABLE IF NOT EXISTS failed_webhooks (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id     INTEGER REFERENCES users(id) ON DELETE CASCADE,
      vapi_call_id TEXT,
      briefing_id INTEGER REFERENCES briefings(id) ON DELETE SET NULL,
      failed_at   TEXT NOT NULL DEFAULT (datetime('now')),
      error       TEXT NOT NULL
    );

    -- Structured failure log for background cron jobs (sleep-time consolidation,
    -- pattern detection, predictive context loading, etc.). Populated by the cron
    -- runners in lib/scheduler.ts. Retained for 30 days; pruned on each daily run.
    CREATE TABLE IF NOT EXISTS background_job_failures (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      job         TEXT NOT NULL,
      user_id     INTEGER REFERENCES users(id) ON DELETE CASCADE,
      failed_at   TEXT NOT NULL DEFAULT (datetime('now')),
      error       TEXT NOT NULL,
      consecutive INTEGER NOT NULL DEFAULT 1
    );

    -- System-level health log written by the 6am health digest cron (runs before the
    -- 7am call). One row per check; no user_id — this is infrastructure-level state.
    -- Status 'ok' = all systems nominal; 'degraded' = at least one failure category.
    -- Core / Design can surface this in an admin panel. Retained for 30 days.
    CREATE TABLE IF NOT EXISTS health_log (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      status     TEXT NOT NULL CHECK(status IN ('ok', 'degraded')),
      summary    TEXT NOT NULL,
      checked_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- S5 — performance benchmarks. One row per timed job run (briefing gen, memory retrieval,
    -- fact extraction). System-wide observability (no PII, no user scoping) — fed into the 6am
    -- health digest: any job exceeding its target in the last 24h flips the digest to DEGRADED.
    CREATE TABLE IF NOT EXISTS performance_log (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      job         TEXT NOT NULL,
      duration_ms INTEGER NOT NULL,
      recorded_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_performance_log_job ON performance_log(job, recorded_at);

    -- Per-attempt log for every scheduled morning call (DC1-1). Written before Vapi
    -- is contacted so even early failures are captured. status = connected on success,
    -- failed on all-retries-exhausted, retrying on the first failure (retry pending).
    CREATE TABLE IF NOT EXISTS call_attempts (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      scheduled_for TEXT NOT NULL,
      status        TEXT NOT NULL CHECK(status IN ('connected', 'failed', 'retrying')),
      fail_reason   TEXT,
      attempted_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- R14 — Web Push (VAPID) subscriptions. One row per browser/device endpoint per user.
    -- endpoint/p256dh/auth are the W3C PushSubscription fields (per-device push credentials,
    -- not user PII) — stored plaintext, same tier as a device token.
    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      endpoint   TEXT NOT NULL,
      p256dh     TEXT NOT NULL,
      auth       TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, endpoint)
    );

    -- R14 — Notification send log. Gates repeat proactive notifications (low-recovery,
    -- priority-gap) so we don't re-notify the same thing within a window.
    CREATE TABLE IF NOT EXISTS notification_log (
      id      INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type    TEXT NOT NULL,
      payload TEXT,
      sent_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- R18 — inbound-call rate-limit ledger. One row per ALLOWED inbound attempt; used to cap
    -- inbound calls per phone number (5 / rolling 24h). user_id is NULLABLE — an inbound call
    -- can come from an unknown number with no matching account. attempted_at is unix ms.
    CREATE TABLE IF NOT EXISTS inbound_call_attempts (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      phone_number TEXT NOT NULL,
      user_id      INTEGER,
      attempted_at INTEGER NOT NULL
    );

    -- R20 — gratitude mode: one row per user per day, three free-text gratitude items.
    CREATE TABLE IF NOT EXISTS gratitude_entries (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      entry_date TEXT NOT NULL,
      item_1     TEXT,
      item_2     TEXT,
      item_3     TEXT,
      created_at INTEGER NOT NULL DEFAULT (unixepoch())
    );

    -- Edg3 Game (2026-12) — a browser town that changes after a daily one-question call.
    -- game_players: opt-in + avatar + call time. game_calls: one row per game call (briefing_id
    -- UNIQUE = the idempotency anchor so a retried webhook applies a call's changes once).
    -- game_world_items: what has been added to the avatar/town/ambient (UNIQUE per user+kind+item
    -- so an item is never applied twice). game_events: pilot analytics — NEVER call content.
    CREATE TABLE IF NOT EXISTS game_players (
      user_id      INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      avatar_id    TEXT NOT NULL,
      call_time    TEXT NOT NULL,
      active       INTEGER NOT NULL DEFAULT 1,
      last_seen_at TEXT,
      created_at   TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS game_calls (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id       INTEGER NOT NULL REFERENCES users(id),
      briefing_id   INTEGER UNIQUE REFERENCES briefings(id),
      call_date     TEXT NOT NULL,
      question_id   TEXT NOT NULL,
      question_text TEXT NOT NULL,
      trigger       TEXT NOT NULL DEFAULT 'scheduled',
      status        TEXT NOT NULL DEFAULT 'calling' CHECK(status IN ('calling','answered','missed','failed')),
      theme_id      TEXT,
      next_question TEXT,
      processed_at  TEXT,
      created_at    TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS game_world_items (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id       INTEGER NOT NULL REFERENCES users(id),
      game_call_id  INTEGER REFERENCES game_calls(id),
      kind          TEXT NOT NULL CHECK(kind IN ('avatar','town','ambient')),
      item_id       TEXT NOT NULL,
      theme_id      TEXT NOT NULL,
      note          TEXT,
      applied_at    TEXT NOT NULL DEFAULT (datetime('now')),
      discovered_at TEXT,
      UNIQUE(user_id, kind, item_id)
    );
    CREATE TABLE IF NOT EXISTS game_events (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id    INTEGER NOT NULL REFERENCES users(id),
      event      TEXT NOT NULL,
      meta       TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    -- Edg3 Game chat (REMOVED 2026-12-03, Derrick: voice only). The table stays for the rows players already have
    -- and for account deletion; nothing writes or reads it any more. text is encrypted at rest (player words).
    CREATE TABLE IF NOT EXISTS game_messages (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id      INTEGER NOT NULL REFERENCES users(id),
      role         TEXT NOT NULL CHECK(role IN ('player','avatar','system')),
      kind         TEXT NOT NULL DEFAULT 'chat' CHECK(kind IN ('chat','call_summary','call_event')),
      text         TEXT NOT NULL,
      game_call_id INTEGER REFERENCES game_calls(id),
      created_at   TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_game_messages_user ON game_messages(user_id, id);
    -- Edg3 Game captures: photos / short videos a player takes for quests. bytes + note are encrypted
    -- at rest (a player's own camera is sensitive personal data). status: saved → reviewed → completed.
    CREATE TABLE IF NOT EXISTS game_captures (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id     INTEGER NOT NULL REFERENCES users(id),
      kind        TEXT NOT NULL CHECK(kind IN ('photo','video')),
      mime        TEXT NOT NULL,
      bytes       BLOB NOT NULL,
      size        INTEGER NOT NULL,
      duration_ms INTEGER,
      note        TEXT,
      quest       TEXT,
      status      TEXT NOT NULL DEFAULT 'saved' CHECK(status IN ('saved','reviewed','completed')),
      created_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_game_captures_user ON game_captures(user_id, id);
    -- Zone3 Home: one row per goal completed per day (idempotent; energy is awarded on insert)
    -- Zone3 Home → Milestones: which steps of the first-month path the player has opened (free by day, early for energy)
    CREATE TABLE IF NOT EXISTS game_milestones (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id      INTEGER NOT NULL REFERENCES users(id),
      milestone_id TEXT NOT NULL,
      via          TEXT NOT NULL CHECK(via IN ('days','energy','call')),
      unlocked_at  TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, milestone_id)
    );
    CREATE TABLE IF NOT EXISTS game_goal_log (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id    INTEGER NOT NULL REFERENCES users(id),
      date       TEXT NOT NULL,
      goal_id    TEXT NOT NULL,
      source     TEXT NOT NULL CHECK(source IN ('call','photo','check')),
      ref_id     INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, date, goal_id)
    );
    -- Zone3 (2026-12-03): a player's own goals ("Add your own goal"). The goal id is custom:<id>; the text is their own
    -- words (encrypted); icon is a key from the silver-and-copper set (lib/game/customGoalIcons.ts). Soft-deleted so
    -- old goal-log rows and the energy breakdown keep their label.
    CREATE TABLE IF NOT EXISTS game_custom_goals (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id    INTEGER NOT NULL REFERENCES users(id),
      text       TEXT NOT NULL,
      icon       TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      deleted_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_game_custom_goals_user ON game_custom_goals(user_id);
    -- Zone3 alien pets (2026-12-03): one pet per player, hatched once the pet milestone is ready (day 5 or 20 energy).
    -- species is an id from lib/game/pets.ts; name is the player's own word (encrypted). Meals spend energy: each one
    -- is a row in game_pet_meals so the energy breakdown can show it.
    CREATE TABLE IF NOT EXISTS game_pets (
      user_id     INTEGER PRIMARY KEY REFERENCES users(id),
      species     TEXT NOT NULL,
      name        TEXT NOT NULL,
      hatched_at  TEXT NOT NULL DEFAULT (datetime('now')),
      last_fed_at TEXT
    );
    CREATE TABLE IF NOT EXISTS game_pet_meals (
      id      INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id),
      energy  INTEGER NOT NULL,
      fed_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_game_pet_meals_user ON game_pet_meals(user_id);
    -- Zone3 Insights (2026-12-03): what one answered call says about the player's mood, energy, worries, wins and what
    -- lifted or drained them, plus a few voice signals (pace, pauses, how much they talked). One row per call; the
    -- reading is JSON, encrypted (it is about how someone feels).
    CREATE TABLE IF NOT EXISTS game_call_insights (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id      INTEGER NOT NULL REFERENCES users(id),
      game_call_id INTEGER NOT NULL UNIQUE REFERENCES game_calls(id),
      data         TEXT NOT NULL,
      created_at   TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_game_call_insights_user ON game_call_insights(user_id);
    -- Zone3 game at /play (2026-12-11): swipe-to-match, chat, expeditions, gifts, trust. Separate from the Orbit room.
    -- Text the player or a character writes is encrypted; catalog characters live in code (lib/play/catalog.ts).
    CREATE TABLE IF NOT EXISTS z3_players (
      user_id    INTEGER PRIMARY KEY REFERENCES users(id),
      show_me    TEXT NOT NULL DEFAULT 'everyone',
      mature     INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS z3_custom_characters (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id     INTEGER NOT NULL REFERENCES users(id),
      name        TEXT NOT NULL,
      age         INTEGER NOT NULL CHECK(age >= 18),
      gender      TEXT NOT NULL,
      looks       TEXT NOT NULL,
      personality TEXT NOT NULL,
      prefs       TEXT NOT NULL,
      portrait    BLOB,
      created_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_z3_custom_user ON z3_custom_characters(user_id);
    CREATE TABLE IF NOT EXISTS z3_swipes (
      user_id      INTEGER NOT NULL REFERENCES users(id),
      character_id TEXT NOT NULL,
      dir          TEXT NOT NULL CHECK(dir IN ('left','right')),
      matched      INTEGER NOT NULL DEFAULT 0,
      created_at   TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, character_id)
    );
    CREATE TABLE IF NOT EXISTS z3_relationships (
      user_id        INTEGER NOT NULL REFERENCES users(id),
      character_id   TEXT NOT NULL,
      trust          INTEGER NOT NULL DEFAULT 0,
      discovered     TEXT NOT NULL DEFAULT '[]',
      memory         TEXT,
      chat_day       TEXT,
      chat_trust     INTEGER NOT NULL DEFAULT 0,
      gift_day       TEXT,
      gifts_today    INTEGER NOT NULL DEFAULT 0,
      matched_at     TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, character_id)
    );
    CREATE TABLE IF NOT EXISTS z3_messages (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id      INTEGER NOT NULL REFERENCES users(id),
      character_id TEXT NOT NULL,
      sender       TEXT NOT NULL CHECK(sender IN ('me','them')),
      body         TEXT NOT NULL,
      photo_prompt TEXT,
      photo_status TEXT CHECK(photo_status IN ('pending','ready','failed')),
      photo        BLOB,
      created_at   TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_z3_messages_thread ON z3_messages(user_id, character_id, id);
    CREATE TABLE IF NOT EXISTS z3_inventory (
      user_id INTEGER NOT NULL REFERENCES users(id),
      item_id TEXT NOT NULL,
      qty     INTEGER NOT NULL DEFAULT 0 CHECK(qty >= 0),
      PRIMARY KEY (user_id, item_id)
    );
    CREATE TABLE IF NOT EXISTS z3_expeditions (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id    INTEGER NOT NULL REFERENCES users(id),
      focus      TEXT NOT NULL,
      companions TEXT NOT NULL DEFAULT '[]',
      started_at TEXT NOT NULL,
      ends_at    TEXT NOT NULL,
      loot       TEXT,
      claimed_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_z3_expeditions_user ON z3_expeditions(user_id, id);
    -- Catalog portraits are shared by every player (no user_id): one generated picture per catalog character.
    CREATE TABLE IF NOT EXISTS z3_portraits (
      character_id TEXT PRIMARY KEY,
      bytes        BLOB NOT NULL,
      mime         TEXT NOT NULL,
      created_at   TEXT NOT NULL DEFAULT (datetime('now'))
    );
    -- Zone3 Adventures (2026-12-03): the guide goes out for hours and comes back with a story. One row per adventure;
    -- story is encrypted JSON { full, short, insight } written once she is back and the player opens it; the two voice
    -- clips are cached per length. opened_at = the player has heard it (energy awarded once, via game_goal_log).
    CREATE TABLE IF NOT EXISTS game_adventures (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id     INTEGER NOT NULL REFERENCES users(id),
      type_id     TEXT NOT NULL,
      started_at  TEXT NOT NULL,
      ends_at     TEXT NOT NULL,
      story       TEXT,
      opened_at   TEXT,
      voice_short BLOB,
      voice_full  BLOB,
      created_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_game_adventures_user ON game_adventures(user_id);
    -- Edg3 Game photo → town item: one row per (player, capture); the generated cutout lives here
    -- encrypted; tile_x/tile_y is where the quest's stand shows it. status: pending → ready | failed.
    CREATE TABLE IF NOT EXISTS game_photo_items (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id     INTEGER NOT NULL REFERENCES users(id),
      quest_id    TEXT NOT NULL,
      capture_id  INTEGER NOT NULL REFERENCES game_captures(id),
      status      TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','ready','failed')),
      error       TEXT,
      asset       BLOB,
      asset_mime  TEXT,
      width       INTEGER,
      height      INTEGER,
      tile_x      INTEGER NOT NULL,
      tile_y      INTEGER NOT NULL,
      created_at  TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at  TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, capture_id)
    );
    CREATE INDEX IF NOT EXISTS idx_game_photo_items_user ON game_photo_items(user_id, id);
    -- Edg3 Game generated art: one sprite per CATALOG object (not per player, no personal data),
    -- produced once by the images API and shared by everyone. See lib/game/itemArt.ts.
    CREATE TABLE IF NOT EXISTS game_item_art (
      item_id    TEXT PRIMARY KEY,
      mime       TEXT NOT NULL,
      bytes      BLOB NOT NULL,
      prompt     TEXT NOT NULL,
      model      TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    -- Zone3 → Milestones → "A friend leaves something at your door" (lib/game/door.ts).
    -- game_door_invites: one share link per friend. The link carries a random token; only its
    -- sha256 is indexed (token_hash) and the token itself is kept encrypted so the player can copy
    -- the link again. friend_name is encrypted (someone else's name). The friend's phone number is
    -- NEVER stored: it goes straight to the one outbound call. game_letters: what the friend said,
    -- written as a letter (encrypted), plus the companion's spoken intro and its cached voice clip.
    CREATE TABLE IF NOT EXISTS game_door_invites (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id        INTEGER NOT NULL REFERENCES users(id),
      token_hash     TEXT NOT NULL UNIQUE,
      token          TEXT NOT NULL,
      friend_name    TEXT NOT NULL,
      video_url      TEXT,
      status         TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','calling','done','revoked')),
      attempts       INTEGER NOT NULL DEFAULT 0,
      game_call_id   INTEGER REFERENCES game_calls(id),
      greeting_voice BLOB,
      expires_at     TEXT NOT NULL,
      used_at        TEXT,
      created_at     TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_game_door_invites_user ON game_door_invites(user_id, id);
    CREATE TABLE IF NOT EXISTS game_letters (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id      INTEGER NOT NULL REFERENCES users(id),
      invite_id    INTEGER NOT NULL REFERENCES game_door_invites(id),
      game_call_id INTEGER UNIQUE REFERENCES game_calls(id),
      friend_name  TEXT NOT NULL,
      intro        TEXT NOT NULL,
      body         TEXT NOT NULL,
      voice        BLOB,
      opened_at    TEXT,
      created_at   TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_game_letters_user ON game_letters(user_id, id);
  `);

  // Indexes for performance
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_priorities_user_id ON priorities(user_id);
    CREATE INDEX IF NOT EXISTS idx_memories_user_id ON memories(user_id);
    CREATE INDEX IF NOT EXISTS idx_briefings_user_id ON briefings(user_id);
    CREATE INDEX IF NOT EXISTS idx_briefings_vapi_call_id ON briefings(vapi_call_id);
    CREATE INDEX IF NOT EXISTS idx_tasks_user_id ON tasks(user_id);
    CREATE INDEX IF NOT EXISTS idx_gmail_drafts_user ON gmail_drafts_log(user_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_watched_threads_user ON watched_threads(user_id, status);
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, read, created_at);
    CREATE INDEX IF NOT EXISTS idx_audit_log_user ON audit_log(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_facts_user ON facts(user_id, category);
    -- NOTE: idx_facts_active references facts.valid_until, a MIGRATION-added column. It must
    -- NOT live in this pre-migration block — on an existing DB whose facts table predates
    -- valid_until, creating it here throws "no such column" and aborts the whole schema exec
    -- BEFORE migrations run (leaving valid_until/retry_after/etc. unapplied). It's created in
    -- applyMigrations() AFTER the column is added (see DEFERRED_INDEXES). Prod incident 2026-06-18.
    CREATE INDEX IF NOT EXISTS idx_whoop_tokens_user ON whoop_tokens(user_id);
    CREATE INDEX IF NOT EXISTS idx_energy_log_user_date ON energy_log(user_id, date);
    CREATE INDEX IF NOT EXISTS idx_focus_milestones_user ON focus_milestones(user_id, priority_id);
    CREATE INDEX IF NOT EXISTS idx_calendar_scores_user_date ON calendar_scores(user_id, date);
    CREATE INDEX IF NOT EXISTS idx_event_energy_tags_user ON event_energy_tags(user_id, google_event_id);
    CREATE INDEX IF NOT EXISTS idx_daily_focus_user_date ON daily_focus(user_id, date);
    CREATE INDEX IF NOT EXISTS idx_calendar_plan_executions_user ON calendar_plan_executions(user_id, plan_id);
    CREATE INDEX IF NOT EXISTS idx_open_loops_user ON open_loops(user_id, status, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_people_profiles_user ON people_profiles(user_id, interaction_count DESC);
    CREATE INDEX IF NOT EXISTS idx_episodes_user_occurred ON episodes(user_id, occurred_at DESC);
    CREATE INDEX IF NOT EXISTS idx_context_packs_user_date ON briefing_context_packs(user_id, pack_date);
    CREATE INDEX IF NOT EXISTS idx_failed_webhooks_failed_at ON failed_webhooks(failed_at DESC);
    CREATE INDEX IF NOT EXISTS idx_bg_job_failures_job_user ON background_job_failures(job, user_id, failed_at DESC);
    CREATE INDEX IF NOT EXISTS idx_health_log_checked_at ON health_log(checked_at DESC);
    CREATE INDEX IF NOT EXISTS idx_call_attempts_user ON call_attempts(user_id, attempted_at DESC);
    CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user ON push_subscriptions(user_id);
    CREATE INDEX IF NOT EXISTS idx_notification_log_user_type ON notification_log(user_id, type, sent_at DESC);
    CREATE INDEX IF NOT EXISTS idx_inbound_call_attempts_phone ON inbound_call_attempts(phone_number, attempted_at DESC);
    CREATE INDEX IF NOT EXISTS idx_game_calls_user_date ON game_calls(user_id, call_date);
    CREATE INDEX IF NOT EXISTS idx_game_world_items_user ON game_world_items(user_id, applied_at);
    CREATE INDEX IF NOT EXISTS idx_game_events_event ON game_events(event, created_at DESC);
  `);

  applyMigrations(db);
}

// Additive ALTER-TABLE migrations for databases that predate a column. Each is wrapped in
// try/catch so an "already exists" (or non-constant-default) error on one NEVER aborts the
// rest — that independence is the whole point. Exported for regression testing.
//
// ORDERING RULE (prod incident 2026-06-18): any index that references a migration-added
// column MUST be created AFTER this loop (see DEFERRED_INDEXES below), never in the
// pre-migration CREATE block — otherwise it throws on existing DBs and blocks all migrations.
export const SCHEMA_MIGRATIONS: readonly string[] = [
  "ALTER TABLE briefings ADD COLUMN retry_attempted INTEGER DEFAULT 0",
  "ALTER TABLE briefings ADD COLUMN calendar_actions TEXT",
  "ALTER TABLE briefings ADD COLUMN edge_promises TEXT",
  "ALTER TABLE briefings ADD COLUMN tool_actions TEXT",
  "ALTER TABLE briefings ADD COLUMN error_code TEXT",
  "ALTER TABLE users ADD COLUMN phone_number TEXT",
  "ALTER TABLE users ADD COLUMN current_timezone TEXT",
  "ALTER TABLE calendar_tokens ADD COLUMN scope TEXT",
  "ALTER TABLE facts ADD COLUMN confidence TEXT NOT NULL DEFAULT 'high'",
  "ALTER TABLE facts ADD COLUMN source_briefing_id INTEGER REFERENCES briefings(id)",
  "ALTER TABLE priorities ADD COLUMN energy_cost TEXT CHECK(energy_cost IN ('high', 'medium', 'low'))",
  "ALTER TABLE calendar_scores ADD COLUMN edge_score INTEGER",
  "ALTER TABLE undo_log ADD COLUMN plan_id TEXT",
  "ALTER TABLE facts ADD COLUMN source TEXT",
  // Round 5 — bi-temporal facts (Graphiti model). valid_from is added nullable here; a fresh
  // DB gets it NOT NULL DEFAULT via CREATE TABLE. (SQLite can't ALTER-ADD a NOT NULL column
  // with a non-constant default like datetime('now'), so the migrated form stays nullable —
  // harmless: read paths treat valid_until IS NULL as "active" and don't require valid_from.)
  "ALTER TABLE facts ADD COLUMN valid_from TEXT",
  "ALTER TABLE facts ADD COLUMN valid_until TEXT",
  "ALTER TABLE open_loops ADD COLUMN snooze_until TEXT",
  "ALTER TABLE daily_focus ADD COLUMN dismissed_titles TEXT NOT NULL DEFAULT '[]'",
  "ALTER TABLE users ADD COLUMN session_version INTEGER NOT NULL DEFAULT 1",
  "ALTER TABLE users ADD COLUMN data_consent TEXT CHECK(data_consent IN ('improve', 'privacy'))",
  "ALTER TABLE users ADD COLUMN voice_preference TEXT NOT NULL DEFAULT 'daniel'",
  // R12 T6 — per-user speaking-speed preset (slow/default/fast) applied on every call.
  "ALTER TABLE users ADD COLUMN voice_speed TEXT NOT NULL DEFAULT 'default'",
  "ALTER TABLE people_profiles ADD COLUMN email TEXT",
  // Round 6 T2 — confidence decay (0.0–1.0; decays weekly; below 0.3 = unverified)
  "ALTER TABLE facts ADD COLUMN confidence_score REAL NOT NULL DEFAULT 1.0",
  // S9a — last_confirmed_at is NOT added here. `ADD COLUMN … DEFAULT (datetime('now'))` is a
  // non-constant default: some SQLite builds (older than prod's) reject it, so on prod this ALTER
  // failed silently on every boot and left the column missing (memory-freshness upserts threw
  // "no such column: last_confirmed_at"). The column is instead guaranteed by rebuildFactsIfStale()
  // below, which recreates the table with the full current schema — column + DEFAULT — so an
  // existing prod row and a fresh CREATE converge to identical schema. See applyMigrations().
  // Retry durability: DB-flagged retry time survives server restarts (replaces in-memory setTimeout)
  "ALTER TABLE briefings ADD COLUMN retry_after TEXT",
  // Zone3 onboarding: the questionnaire answers + starter plan (encrypted JSON) and when it was completed
  "ALTER TABLE game_players ADD COLUMN onboarding TEXT",
  "ALTER TABLE game_players ADD COLUMN onboarded_at TEXT",
  // Zone3 Home: energy earned from daily goals; a call can be placed for one specific goal
  "ALTER TABLE game_players ADD COLUMN energy INTEGER NOT NULL DEFAULT 0",
  "ALTER TABLE game_players ADD COLUMN garden_planted_at TEXT",   // Zone3 garden: the one planting timestamp (growth is computed from it)
  "ALTER TABLE game_players ADD COLUMN garden_note TEXT",         // encrypted: the companion's note on what the garden stands for
  "ALTER TABLE game_players ADD COLUMN garden_voice BLOB",        // cached ElevenLabs audio of that note
  "ALTER TABLE game_players ADD COLUMN seen_call_id INTEGER",     // Zone3: newest answered call whose after-call card the player has seen (any device)
  "ALTER TABLE game_players ADD COLUMN seen_energy INTEGER",      // energy shown on that card (the next card counts up from here)
  "ALTER TABLE game_players ADD COLUMN window_lines TEXT",       // Zone3 Home: encrypted JSON { lines, angles } of the last lines said at the window (never repeat)
  "ALTER TABLE game_players ADD COLUMN window_voice BLOB",       // the newest window line's mp3 (overwritten each press; served once by /api/game/window-line/voice)
  "ALTER TABLE game_adventures ADD COLUMN archived_at TEXT",     // Zone3 Adventures: the player put the story away (it moves to the guide's Adventures list)
  "ALTER TABLE game_calls ADD COLUMN goal_id TEXT",
  "ALTER TABLE game_calls ADD COLUMN reflection_id TEXT",   // Home → Reflections: the guided reflection this call was placed for
  // the avatar's spoken reflection on an item (encrypted text) and its cached mp3
  "ALTER TABLE game_world_items ADD COLUMN reflection TEXT",
  "ALTER TABLE game_world_items ADD COLUMN voice BLOB",
  // Learning pipeline reliability: per-call extraction status (success/partial/failed)
  "ALTER TABLE briefings ADD COLUMN learning_status TEXT",
  // T4-1 — track consecutive Google auth failures; flag when refresh fails 3+ times
  "ALTER TABLE calendar_tokens ADD COLUMN calendar_auth_failures INTEGER NOT NULL DEFAULT 0",
  "ALTER TABLE calendar_tokens ADD COLUMN calendar_reconnect_required INTEGER NOT NULL DEFAULT 0",
  // R18 T3 — store the connected Google account email so the dashboard can show which account is linked.
  "ALTER TABLE calendar_tokens ADD COLUMN email TEXT",
  // R20 — gratitude mode: when on, the open call becomes a warm 3-min gratitude check-in.
  "ALTER TABLE users ADD COLUMN gratitude_mode INTEGER NOT NULL DEFAULT 0",
  // R22 — call language: 'en' (default) or 'yue' (Cantonese). Drives STT/TTS/prompt selection.
  "ALTER TABLE users ADD COLUMN language TEXT NOT NULL DEFAULT 'en'",
  // R21 — optional daily quote at the top of the gratitude call, themed to what the user's going through.
  "ALTER TABLE users ADD COLUMN gratitude_quote_enabled INTEGER NOT NULL DEFAULT 0",
  "ALTER TABLE users ADD COLUMN gratitude_quote_theme TEXT NOT NULL DEFAULT 'resilience'",
  // R23 T2 — inbound calls: flag briefings created by an inbound (caller-initiated) Vapi call.
  "ALTER TABLE briefings ADD COLUMN is_inbound INTEGER NOT NULL DEFAULT 0",
  // Multi-account: oauth_state.flow CHECK was ('calendar','whoop') — recreate to allow 'gmail'.
  // Rows are ephemeral CSRF tokens (minutes TTL), so dropping non-matching rows on rebuild is fine.
  "ALTER TABLE oauth_state RENAME TO oauth_state_old; CREATE TABLE oauth_state (state TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), flow TEXT NOT NULL CHECK(flow IN ('calendar','whoop','gmail')), expires_at TEXT NOT NULL); INSERT OR IGNORE INTO oauth_state SELECT state, user_id, flow, expires_at FROM oauth_state_old WHERE flow IN ('calendar','whoop'); DROP TABLE oauth_state_old",
  // R12 T4 — distinguish ad-hoc open calls from scheduled morning briefings for Momentum scoring.
  "ALTER TABLE briefings ADD COLUMN is_open_call INTEGER DEFAULT 0",
  // Backfill historical open calls (scheduleOpenCall prefixes their content with '[Open call]').
  "UPDATE briefings SET is_open_call = 1 WHERE is_open_call = 0 AND content LIKE '[Open call]%'",
  // R33 — per-user working hours (Security added the column; Core built the settings API/UI + prompt
  // gating). JSON: {start,end,days[]}. ISO weekday 1=Mon…7=Sun. Default = 9am–6pm Mon–Fri.
  `ALTER TABLE users ADD COLUMN work_schedule TEXT DEFAULT '{"start":9,"end":18,"days":[1,2,3,4,5]}'`,
  // M4-6 — Memory Ranking Engine: per-fact reference count (incremented when surfaced into context).
  "ALTER TABLE facts ADD COLUMN reference_count INTEGER NOT NULL DEFAULT 0",
  // Journaling mode — a call whose purpose is verbal journaling (think out loud). is_journal flags
  // the briefing row; audio_url stores the call recording URL (from Vapi's artifact) for playback.
  "ALTER TABLE briefings ADD COLUMN is_journal INTEGER NOT NULL DEFAULT 0",
  "ALTER TABLE briefings ADD COLUMN audio_url TEXT",
  // Edg3 Game — flags a briefing row as a game call (one question, ≤3 min). The webhook routes
  // these rows to the game engine instead of the briefing memory pipeline.
  "ALTER TABLE briefings ADD COLUMN is_game INTEGER NOT NULL DEFAULT 0",
  // S10 — per-user kill switch for trade-alert outbound calls. Default ON (Derrick's own feature);
  // the dashboard toggle is Core's. Constant default → safe additive ALTER on legacy DBs.
  "ALTER TABLE users ADD COLUMN trade_alerts_enabled INTEGER NOT NULL DEFAULT 1",
];

// Indexes that reference migration-added columns. Created AFTER SCHEMA_MIGRATIONS so the
// column is guaranteed to exist. Each is try/caught for the same independence guarantee.
export const DEFERRED_INDEXES: readonly string[] = [
  "CREATE INDEX IF NOT EXISTS idx_facts_active ON facts(user_id, category, valid_until)",
];

// The stored CREATE SQL for a table (from sqlite_master), or undefined if the table is absent.
function tableCreateSql(db: Database.Database, table: string): string | undefined {
  const row = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name=?").get(table) as { sql: string } | undefined;
  return row?.sql;
}

// The live column names of a table.
function tableColumnSet(db: Database.Database, table: string): Set<string> {
  return new Set((db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>).map(c => c.name));
}

// SQLite can ALTER-add a column but can NEVER alter a CHECK constraint or a column's DEFAULT.
// A long-lived prod DB whose table predates a CHECK/DEFAULT change therefore drifts from the
// fresh CREATE schema and rejects inserts the current code assumes are legal. The only fix is a
// table rebuild: create a new table with the desired schema, copy rows, swap. This helper does
// that safely under foreign_keys=ON — the pragma must be toggled OUTSIDE the transaction (a no-op
// inside one), and we create-new/drop-old/rename-new (not rename-old) so no child table's FK gets
// silently rewritten to the temp name. Callers guard on "is the drift actually present?" so a
// fresh or already-converged DB never rebuilds (zero data churn on the common path).
function rebuildTable(
  db: Database.Database,
  table: string,
  createNewSql: string, // CREATE TABLE __new_<table> (...)
  insertCols: string[], // target columns to populate
  selectExprs: string[], // matching expressions read from the old table
  indexes: string[], // indexes to recreate (dropped with the old table)
): void {
  const tmp = `__new_${table}`;
  db.pragma('foreign_keys = OFF');
  try {
    db.transaction(() => {
      db.exec(createNewSql);
      db.exec(`INSERT INTO ${tmp} (${insertCols.join(', ')}) SELECT ${selectExprs.join(', ')} FROM ${table}`);
      db.exec(`DROP TABLE ${table}`);
      db.exec(`ALTER TABLE ${tmp} RENAME TO ${table}`);
      for (const idx of indexes) db.exec(idx);
    })();
    const violations = db.pragma('foreign_key_check') as unknown[];
    if (violations.length) console.error(`[db] ${table} rebuild left ${violations.length} FK violation(s)`);
  } finally {
    db.pragma('foreign_keys = ON');
  }
}

// S9b — prod's briefings.status CHECK predates 'missed' (declined/short-call streak gate inserts it
// and threw "CHECK constraint failed"). SQLite can't alter a CHECK, so rebuild once. Idempotent:
// a table whose CHECK already lists 'missed' (fresh CREATE, or an already-rebuilt DB) is skipped.
function rebuildBriefingsIfStale(db: Database.Database): void {
  const sql = tableCreateSql(db, 'briefings');
  if (!sql || sql.includes("'missed'")) return;
  const NEW_BRIEFINGS = `CREATE TABLE __new_briefings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id),
      content TEXT NOT NULL,
      vapi_call_id TEXT,
      status TEXT DEFAULT 'pending' CHECK(status IN ('pending','calling','completed','failed','missed')),
      scheduled_for TEXT NOT NULL,
      transcript TEXT,
      user_response TEXT,
      retry_attempted INTEGER DEFAULT 0,
      calendar_actions TEXT,
      edge_promises TEXT,
      tool_actions TEXT,
      error_code TEXT,
      is_open_call INTEGER DEFAULT 0,
      is_journal INTEGER NOT NULL DEFAULT 0,
      audio_url TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      retry_after TEXT,
      learning_status TEXT,
      is_inbound INTEGER NOT NULL DEFAULT 0,
      is_game INTEGER NOT NULL DEFAULT 0
    )`;
  // Copy every target column that the legacy table actually has (all simple columns — no
  // nullable→NOT NULL conversions on briefings, so a straight copy is safe). This list MUST stay
  // in sync with the briefings CREATE TABLE + its ADD COLUMN migrations — a column omitted here is
  // silently dropped from a rebuilt legacy table (that's why is_journal/audio_url are included).
  const target = ['id', 'user_id', 'content', 'vapi_call_id', 'status', 'scheduled_for', 'transcript',
    'user_response', 'retry_attempted', 'calendar_actions', 'edge_promises', 'tool_actions',
    'error_code', 'is_open_call', 'is_journal', 'audio_url', 'created_at', 'retry_after',
    'learning_status', 'is_inbound', 'is_game'];
  const have = tableColumnSet(db, 'briefings');
  const cols = target.filter(c => have.has(c));
  rebuildTable(db, 'briefings', NEW_BRIEFINGS, cols, cols, [
    'CREATE INDEX IF NOT EXISTS idx_briefings_user_id ON briefings(user_id)',
    'CREATE INDEX IF NOT EXISTS idx_briefings_vapi_call_id ON briefings(vapi_call_id)',
  ]);
  console.warn('[db] briefings rebuilt: status CHECK now includes \'missed\' (legacy schema drift S9b)');
}

// S9a + S9c — prod's facts table predates both the expanded category CHECK ('pattern','commitment',
// 'weekly_summary','lifetime_profile','user_note') and the last_confirmed_at column. Rebuild once to
// converge. Guard triggers on EITHER drift; a fresh/converged DB (has 'user_note' AND the column) is
// skipped. Backfills are built only from columns the legacy table actually has, so this is safe even
// against a very old minimal facts table (no learned_at) — a fresh column just takes its DEFAULT.
function rebuildFactsIfStale(db: Database.Database): void {
  const sql = tableCreateSql(db, 'facts');
  if (!sql) return;
  const have = tableColumnSet(db, 'facts');
  if (sql.includes("'user_note'") && have.has('last_confirmed_at')) return;
  const NEW_FACTS = `CREATE TABLE __new_facts (
      id                 INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id            INTEGER NOT NULL REFERENCES users(id),
      category           TEXT NOT NULL CHECK(category IN ('person','project','goal','preference','fact','pattern','commitment','weekly_summary','lifetime_profile','user_note')),
      statement          TEXT NOT NULL,
      entity             TEXT,
      learned_at         TEXT NOT NULL DEFAULT (datetime('now')),
      confidence         TEXT NOT NULL DEFAULT 'high' CHECK(confidence IN ('high','low')),
      source_briefing_id INTEGER REFERENCES briefings(id),
      valid_from         TEXT NOT NULL DEFAULT (datetime('now')),
      valid_until        TEXT,
      confidence_score   REAL NOT NULL DEFAULT 1.0,
      last_confirmed_at  TEXT DEFAULT (datetime('now')),
      reference_count    INTEGER NOT NULL DEFAULT 0,
      source             TEXT
    )`;
  // Straight 1:1 columns copied only if present on the legacy table.
  const plain = ['id', 'user_id', 'category', 'statement', 'entity', 'learned_at', 'confidence',
    'source_briefing_id', 'valid_until', 'confidence_score', 'reference_count', 'source'].filter(c => have.has(c));
  const insertCols = [...plain];
  const selectExprs = [...plain];
  // valid_from is NOT NULL in the new schema but was added nullable on legacy DBs — coalesce so a
  // NULL legacy value can't violate the constraint. Fall back through learned_at to now().
  const vfSources = ['valid_from', 'learned_at'].filter(c => have.has(c));
  insertCols.push('valid_from');
  selectExprs.push(vfSources.length ? `COALESCE(${vfSources.join(', ')}, datetime('now'))` : "datetime('now')");
  // last_confirmed_at (the S9a column): if the legacy table has it, keep it; otherwise synthesize from
  // learned_at (memory-freshness semantics) rather than inventing "now" for old rows.
  const lcSources = ['last_confirmed_at', 'learned_at'].filter(c => have.has(c));
  insertCols.push('last_confirmed_at');
  selectExprs.push(lcSources.length ? `COALESCE(${lcSources.join(', ')}, datetime('now'))` : "datetime('now')");
  rebuildTable(db, 'facts', NEW_FACTS, insertCols, selectExprs, [
    'CREATE INDEX IF NOT EXISTS idx_facts_user ON facts(user_id, category)',
  ]);
  console.warn('[db] facts rebuilt: full category CHECK + last_confirmed_at (legacy schema drift S9a/S9c)');
}

export function applyMigrations(db: Database.Database): void {
  for (const migration of SCHEMA_MIGRATIONS) {
    try {
      db.exec(migration);
    } catch (e) {
      // S9d — additive ALTERs are expected to no-op on an up-to-date DB ("duplicate column name"
      // / "already exists"). ANY other failure is a real schema problem that was silently swallowed
      // before (prod incident: three write paths broken, invisible). Log it, but never abort boot —
      // one bad migration must not block the rest (that independence is the whole point).
      const msg = e instanceof Error ? e.message : String(e);
      if (!/duplicate column name|already exists/i.test(msg)) {
        console.error('[db] MIGRATION FAILED:', migration.slice(0, 80), '->', msg);
      }
    }
  }
  // CHECK/DEFAULT drift can't be fixed by ALTER — rebuild the affected tables (idempotent, guarded).
  // Runs AFTER the ALTER loop (so all columns exist to copy) and BEFORE DEFERRED_INDEXES (so an index
  // on a rebuilt table is recreated on the new table).
  rebuildBriefingsIfStale(db);
  rebuildFactsIfStale(db);
  // Column-dependent indexes run only after the columns above are guaranteed present.
  for (const idx of DEFERRED_INDEXES) {
    try { db.exec(idx); } catch (e) { console.error('[db] deferred index failed:', idx, e); }
  }
}

// User queries
export const userQueries = {
  create: (email: string, name: string, passwordHash: string) => {
    return getDb().prepare(
      'INSERT INTO users (email, name, password_hash) VALUES (?, ?, ?)'
    ).run(email, name, passwordHash);
  },
  findByEmail: (email: string) => {
    return getDb().prepare('SELECT * FROM users WHERE email = ?').get(email) as User | undefined;
  },
  findById: (id: number) => {
    return getDb().prepare('SELECT * FROM users WHERE id = ?').get(id) as User | undefined;
  },
  // R23 T2 — resolve an inbound caller's number to a registered user (exact match).
  findByPhoneNumber: (phone: string): User | undefined => {
    return getDb().prepare('SELECT * FROM users WHERE phone_number = ?').get(phone) as User | undefined;
  },
  updateProfile: (id: number, profileSummary: string) => {
    return getDb().prepare('UPDATE users SET profile_summary = ? WHERE id = ?').run(profileSummary, id);
  },
  updateCallTime: (id: number, callTime: string, timezone: string) => {
    return getDb().prepare('UPDATE users SET call_time = ?, timezone = ? WHERE id = ?').run(callTime, timezone, id);
  },
  setCurrentTimezone: (id: number, currentTimezone: string | null) => {
    return getDb().prepare('UPDATE users SET current_timezone = ? WHERE id = ?').run(currentTimezone, id);
  },
  completeOnboarding: (id: number) => {
    return getDb().prepare('UPDATE users SET onboarding_complete = 1 WHERE id = ?').run(id);
  },
  incrementSessionVersion: (id: number) => {
    return getDb().prepare('UPDATE users SET session_version = session_version + 1 WHERE id = ?').run(id);
  },
  setDataConsent: (id: number, consent: 'improve' | 'privacy') => {
    return getDb().prepare('UPDATE users SET data_consent = ? WHERE id = ?').run(consent, id);
  },
  setVoicePreference: (id: number, pref: 'daniel' | 'aria') => {
    return getDb().prepare("UPDATE users SET voice_preference = ? WHERE id = ?").run(pref, id);
  },
  // R12 T6 — set the user's speaking-speed preset.
  setVoiceSpeed: (id: number, speed: 'slow' | 'default' | 'fast') => {
    return getDb().prepare("UPDATE users SET voice_speed = ? WHERE id = ?").run(speed, id);
  },
  // R20 — toggle gratitude mode on/off (the open call becomes a gratitude check-in when on).
  setGratitudeMode: (id: number, enabled: boolean) => {
    return getDb().prepare("UPDATE users SET gratitude_mode = ? WHERE id = ?").run(enabled ? 1 : 0, id);
  },
  // S10 — trade-alert kill switch. Reads default to ON (true) when the column/row is absent, so an
  // upgraded-but-not-yet-toggled account still receives alerts (feature is opt-out, not opt-in).
  getTradeAlertsEnabled: (id: number): boolean => {
    const row = getDb().prepare("SELECT trade_alerts_enabled FROM users WHERE id = ?").get(id) as { trade_alerts_enabled?: number } | undefined;
    return row?.trade_alerts_enabled !== 0;
  },
  setTradeAlertsEnabled: (id: number, enabled: boolean) => {
    return getDb().prepare("UPDATE users SET trade_alerts_enabled = ? WHERE id = ?").run(enabled ? 1 : 0, id);
  },
  // S10 — resolve the user a trade alert should call. The trade-monitor POST carries no user field
  // (single-owner service), so target the account explicitly named by TRADE_ALERT_USER_ID, else the
  // earliest-registered user (single-user reality today). Returns undefined if there are no users.
  getTradeAlertTarget: (): User | undefined => {
    const envId = process.env.TRADE_ALERT_USER_ID;
    if (envId && /^\d+$/.test(envId)) {
      return getDb().prepare("SELECT * FROM users WHERE id = ?").get(Number(envId)) as User | undefined;
    }
    return getDb().prepare("SELECT * FROM users ORDER BY id ASC LIMIT 1").get() as User | undefined;
  },
  // R22 — set the user's call language ('en' | 'yue').
  setLanguage: (id: number, language: string) => {
    return getDb().prepare("UPDATE users SET language = ? WHERE id = ?").run(language, id);
  },
  // R22 — read the user's call language; defaults to 'en' when absent.
  getLanguage: (id: number): string => {
    const row = getDb().prepare("SELECT language FROM users WHERE id = ?").get(id) as { language?: string } | undefined;
    return row?.language || 'en';
  },
  // R33 — read the user's work schedule JSON (raw string; parse with parseWorkSchedule from lib/workHours).
  getWorkSchedule: (id: number): string | null => {
    const row = getDb().prepare("SELECT work_schedule FROM users WHERE id = ?").get(id) as { work_schedule?: string | null } | undefined;
    return row?.work_schedule ?? null;
  },
  // R33 — persist a validated work schedule (caller validates with validateWorkSchedule first).
  setWorkSchedule: (id: number, scheduleJson: string) => {
    return getDb().prepare("UPDATE users SET work_schedule = ? WHERE id = ?").run(scheduleJson, id);
  },
  // R21 — set the gratitude-call daily-quote toggle + theme in one statement.
  setGratitudeQuote: (id: number, enabled: boolean, theme: string) => {
    return getDb().prepare("UPDATE users SET gratitude_quote_enabled = ?, gratitude_quote_theme = ? WHERE id = ?")
      .run(enabled ? 1 : 0, theme, id);
  },
  // R21 — read the gratitude-call quote settings; defaults when the row/columns are absent.
  getGratitudeQuote: (id: number): { quoteEnabled: boolean; quoteTheme: string } => {
    const row = getDb().prepare("SELECT gratitude_quote_enabled, gratitude_quote_theme FROM users WHERE id = ?")
      .get(id) as { gratitude_quote_enabled?: number; gratitude_quote_theme?: string } | undefined;
    return {
      quoteEnabled: !!row?.gratitude_quote_enabled,
      quoteTheme: row?.gratitude_quote_theme || 'resilience',
    };
  },
};

// OAuth CSRF state — one-time-use tokens that bind a flow to a userId.
export const oauthStateQueries = {
  create: (state: string, userId: number, flow: 'calendar' | 'whoop' | 'gmail'): void => {
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString(); // 10-minute TTL
    getDb().prepare(
      'INSERT OR REPLACE INTO oauth_state (state, user_id, flow, expires_at) VALUES (?, ?, ?, ?)'
    ).run(state, userId, flow, expiresAt);
  },
  // Atomically verify + delete a state token. Returns {userId, flow} on success; null if missing/expired.
  consume: (state: string): { userId: number; flow: string } | null => {
    const db = getDb();
    const row = db.prepare(
      "SELECT user_id, flow FROM oauth_state WHERE state = ? AND expires_at > datetime('now')"
    ).get(state) as { user_id: number; flow: string } | undefined;
    if (!row) return null;
    db.prepare('DELETE FROM oauth_state WHERE state = ?').run(state);
    return { userId: row.user_id, flow: row.flow };
  },
  // Prune expired tokens (called from cron — defensive cleanup).
  prune: (): void => {
    getDb().prepare("DELETE FROM oauth_state WHERE expires_at <= datetime('now')").run();
  },
};

// Priority queries
export const priorityQueries = {
  create: (userId: number, text: string, weekOf: string, rank: number) => {
    return getDb().prepare(
      'INSERT INTO priorities (user_id, text, week_of, rank) VALUES (?, ?, ?, ?)'
    ).run(userId, text, weekOf, rank);
  },
  getThisWeek: (userId: number, weekOf: string) => {
    return getDb().prepare(
      'SELECT * FROM priorities WHERE user_id = ? AND week_of = ? ORDER BY rank'
    ).all(userId, weekOf) as Priority[];
  },
  // The user's most recently set priorities (any week) — used as a carry-over fallback
  // when a target week has none, so "same as my current priorities" works.
  getMostRecent: (userId: number) => {
    return getDb().prepare(
      'SELECT * FROM priorities WHERE user_id = ? AND week_of = (SELECT MAX(week_of) FROM priorities WHERE user_id = ?) ORDER BY rank'
    ).all(userId, userId) as Priority[];
  },
  deleteThisWeek: (userId: number, weekOf: string) => {
    return getDb().prepare('DELETE FROM priorities WHERE user_id = ? AND week_of = ?').run(userId, weekOf);
  },
  // Read-only history: priorities across the most recent N distinct weeks (newest first),
  // for priority-drift pattern detection (M2-3). text is plaintext (not encrypted at rest).
  getRecentWeeks: (userId: number, weeks = 8): Priority[] => {
    return getDb().prepare(
      `SELECT * FROM priorities WHERE user_id = ? AND week_of IN (
         SELECT DISTINCT week_of FROM priorities WHERE user_id = ? ORDER BY week_of DESC LIMIT ?
       ) ORDER BY week_of DESC, rank`
    ).all(userId, userId, weeks) as Priority[];
  },
  setEnergyCost: (userId: number, id: number, energyCost: 'high' | 'medium' | 'low' | null) => {
    return getDb().prepare('UPDATE priorities SET energy_cost = ? WHERE id = ? AND user_id = ?').run(energyCost, id, userId);
  },
};

// Energy log queries — one row per user per day (UNIQUE constraint); source 'override' wins over 'whoop'.
export const energyLogQueries = {
  upsert: (userId: number, date: string, level: 'red' | 'yellow' | 'green', source: 'whoop' | 'manual' | 'override'): void => {
    getDb().prepare(`
      INSERT INTO energy_log (user_id, date, level, source)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(user_id, date) DO UPDATE SET
        level = excluded.level,
        source = excluded.source,
        created_at = datetime('now')
    `).run(userId, date, level, source);
  },
  getToday: (userId: number, date: string): EnergyLog | undefined => {
    return getDb().prepare('SELECT * FROM energy_log WHERE user_id = ? AND date = ?').get(userId, date) as EnergyLog | undefined;
  },
};

// C14 — voice-set trade alerts. No PII beyond a ticker/level, so no encryption needed.
export interface TradeAlert {
  id: number;
  user_id: number;
  symbol: string;
  direction: 'above' | 'below';
  level: number;
  note: string | null;
  status: 'active' | 'fired' | 'cancelled';
  created_at: string;
  fired_at: string | null;
}

export const tradeAlertQueries = {
  create: (userId: number, symbol: string, direction: 'above' | 'below', level: number, note?: string | null): number => {
    const info = getDb().prepare(
      'INSERT INTO trade_alerts (user_id, symbol, direction, level, note) VALUES (?, ?, ?, ?, ?)'
    ).run(userId, symbol, direction, level, note ?? null);
    return Number(info.lastInsertRowid);
  },
  listActive: (userId: number): TradeAlert[] => {
    return getDb().prepare(
      "SELECT * FROM trade_alerts WHERE user_id = ? AND status = 'active' ORDER BY created_at DESC"
    ).all(userId) as TradeAlert[];
  },
  // All active alerts across users — the definitions feed the trade-monitor watcher polls.
  listAllActive: (): TradeAlert[] => {
    return getDb().prepare("SELECT * FROM trade_alerts WHERE status = 'active' ORDER BY id").all() as TradeAlert[];
  },
  cancel: (userId: number, id: number): void => {
    getDb().prepare("UPDATE trade_alerts SET status = 'cancelled' WHERE id = ? AND user_id = ? AND status = 'active'").run(id, userId);
  },
  // Fire path (Security-gated): mark an alert fired when the watcher triggers it. Scoped by user
  // where known; the fire endpoint validates ownership before calling this.
  markFired: (id: number): void => {
    getDb().prepare("UPDATE trade_alerts SET status = 'fired', fired_at = datetime('now') WHERE id = ? AND status = 'active'").run(id);
  },
};

// Memory queries
// Memory content is PII (transcripts, insights, personal context) — encrypted at rest.
// Legacy plaintext rows transparently pass through decryptField (see lib/crypto.ts design).
function decryptMemoryRow(r: Memory): Memory {
  return { ...r, content: safeDecryptField(r.content, 'memory.content') };
}

// Special content tags that determine priority in getWeighted().
// These are stored inside the (encrypted) content; getWeighted() fetches a
// generous window and filters after decryption so LIKE can't be used.
const HIGH_PRIORITY_TAGS = ['[USER NOTE]', '[PRIORITY CHANGE]', '[TRAVEL TIMEZONE]'];

export const memoryQueries = {
  create: (userId: number, type: string, content: string, metadata?: string) => {
    return getDb().prepare(
      'INSERT INTO memories (user_id, type, content, metadata) VALUES (?, ?, ?, ?)'
    ).run(userId, type, encryptField(content), metadata || null);
  },
  getRecent: (userId: number, limit = 20) => {
    return (getDb().prepare(
      'SELECT * FROM memories WHERE user_id = ? ORDER BY created_at DESC LIMIT ?'
    ).all(userId, limit) as Memory[]).map(decryptMemoryRow);
  },
  getWeighted: (userId: number, limit = 20) => {
    // Content is encrypted — LIKE queries can't search it. Fetch a generous window
    // (200 most recent rows) and apply priority filtering in JS after decryption.
    const all = (getDb().prepare(
      'SELECT * FROM memories WHERE user_id = ? ORDER BY created_at DESC LIMIT 200'
    ).all(userId) as Memory[]).map(decryptMemoryRow);

    // Priority: explicit user notes and priority changes always first,
    // then recent insights, then transcripts (deduped to avoid noise).
    const high = all
      .filter(m => HIGH_PRIORITY_TAGS.some(t => m.content.includes(t)))
      .slice(0, 10);
    const insights = all
      .filter(m => m.type === 'insight')
      .slice(0, 8);
    const recent = all
      .filter(m =>
        !['profile', 'transcript'].includes(m.type) &&
        !HIGH_PRIORITY_TAGS.some(t => m.content.includes(t))
      )
      .slice(0, 5);

    // Deduplicate by id and return up to limit
    const seen = new Set<number>();
    const result: Memory[] = [];
    for (const m of [...high, ...insights, ...recent]) {
      if (!seen.has(m.id) && result.length < limit) {
        seen.add(m.id);
        result.push(m);
      }
    }
    return result;
  },
  getByType: (userId: number, type: string, limit = 10) => {
    return (getDb().prepare(
      'SELECT * FROM memories WHERE user_id = ? AND type = ? ORDER BY created_at DESC LIMIT ?'
    ).all(userId, type, limit) as Memory[]).map(decryptMemoryRow);
  },
  // NOTE: searchContent and countTopicMentions use LIKE on content — they are
  // unused (no callers) and would not function on encrypted content. Left defined
  // in case a caller is added; a future caller must switch to in-JS filtering.
  searchContent: (userId: number, keyword: string) => {
    return (getDb().prepare(
      "SELECT * FROM memories WHERE user_id = ? AND content LIKE ? ORDER BY created_at DESC LIMIT 10"
    ).all(userId, `%${keyword}%`) as Memory[]).map(decryptMemoryRow);
  },
  countTopicMentions: (userId: number, keyword: string, days = 30) => {
    const result = getDb().prepare(
      "SELECT COUNT(*) as count FROM memories WHERE user_id = ? AND content LIKE ? AND created_at >= datetime('now', ?)"
    ).get(userId, `%${keyword}%`, `-${days} days`) as { count: number };
    return result.count;
  },
};

// Briefing queries
export const briefingQueries = {
  create: (userId: number, content: string, scheduledFor: string) => {
    return getDb().prepare(
      'INSERT INTO briefings (user_id, content, scheduled_for) VALUES (?, ?, ?)'
    ).run(userId, content, scheduledFor);
  },
  // Claim the call slot BEFORE generating the briefing so a second cron tick (60s later)
  // sees the row and bails instead of generating a second call. Content is filled in by
  // updateContent() after generation succeeds; on failure the row is marked 'failed'.
  createPending: (userId: number, scheduledFor: string) => {
    return getDb().prepare(
      "INSERT INTO briefings (user_id, content, scheduled_for, status) VALUES (?, '[generating]', ?, 'pending')"
    ).run(userId, scheduledFor);
  },
  updateContent: (id: number, content: string) => {
    getDb().prepare('UPDATE briefings SET content = ? WHERE id = ?').run(content, id);
  },
  update: (id: number, data: Partial<Briefing>) => {
    const ALLOWED_FIELDS = new Set(['status', 'transcript', 'user_response', 'vapi_call_id', 'retry_attempted', 'error_code', 'audio_url']);
    const entries = Object.entries(data).filter(([k]) => ALLOWED_FIELDS.has(k));
    if (!entries.length) return;
    const fields = entries.map(([k]) => `${k} = ?`).join(', ');
    // Encrypt PII columns (call transcript + the captured user response) at rest.
    const values = entries.map(([k, v]) => (ENCRYPTED_BRIEFING_FIELDS.has(k) && typeof v === 'string') ? encryptField(v) : v);
    return getDb().prepare(`UPDATE briefings SET ${fields} WHERE id = ?`).run(...values, id);
  },
  updateLearningStatus: (briefingId: number, update: Record<string, unknown>): void => {
    try {
      const row = getDb().prepare('SELECT learning_status FROM briefings WHERE id = ?').get(briefingId) as { learning_status: string | null } | undefined;
      let current: Record<string, unknown> = {};
      try { if (row?.learning_status) current = JSON.parse(row.learning_status); } catch { /* ok */ }
      getDb().prepare('UPDATE briefings SET learning_status = ? WHERE id = ?')
        .run(JSON.stringify({ ...current, ...update }), briefingId);
    } catch { /* non-fatal — learning status is observability only */ }
  },

  getRecent: (userId: number, limit = 10) => {
    return (getDb().prepare(
      'SELECT * FROM briefings WHERE user_id = ? ORDER BY scheduled_for DESC LIMIT ?'
    ).all(userId, limit) as Briefing[]).map(decryptBriefingRow);
  },
  getLatest: (userId: number) => {
    const row = getDb().prepare(
      'SELECT * FROM briefings WHERE user_id = ? ORDER BY scheduled_for DESC LIMIT 1'
    ).get(userId) as Briefing | undefined;
    return row ? decryptBriefingRow(row) : undefined;
  },
  // R12 T4 — count completed ad-hoc open calls in the last N days (not day-bucketed) for Momentum.
  getOpenCallCount: (userId: number, days: number): number => {
    const row = getDb().prepare(
      `SELECT COUNT(*) as n FROM briefings WHERE user_id = ? AND is_open_call = 1 AND status = 'completed' AND scheduled_for >= datetime('now', ?)`
    ).get(userId, `-${days} days`) as { n: number };
    return row?.n ?? 0;
  },
  // R19 T1 — total completed calls for a user; 0 means this is their very first call
  // (drives Edge's one-time self-introduction).
  countCompleted: (userId: number): number => {
    const row = getDb().prepare(
      `SELECT COUNT(*) as n FROM briefings WHERE user_id = ? AND status = 'completed'`
    ).get(userId) as { n: number };
    return row?.n ?? 0;
  },
  // R12 T4 — set the open-call flag (called by scheduleOpenCall right after insert).
  markOpenCall: (id: number): void => {
    getDb().prepare('UPDATE briefings SET is_open_call = 1 WHERE id = ?').run(id);
  },
  // R23 T2 — flag a briefing row as created by an inbound (caller-initiated) call.
  markInbound: (id: number): void => {
    getDb().prepare('UPDATE briefings SET is_inbound = 1 WHERE id = ?').run(id);
  },
  // Journaling mode — flag a briefing row as a verbal-journaling call (set right after insert).
  markJournal: (id: number): void => {
    getDb().prepare('UPDATE briefings SET is_journal = 1 WHERE id = ?').run(id);
  },
  // Edg3 Game — flag a briefing row as a game call so the webhook routes it to the game engine.
  // is_open_call = 1 as well so findTodaysBlockingBriefing never mistakes a game call for the
  // morning briefing (same treatment as open/gratitude/journal calls).
  markGame: (id: number): void => {
    getDb().prepare('UPDATE briefings SET is_game = 1, is_open_call = 1 WHERE id = ?').run(id);
  },
  // Journal history for the dashboard Journal tab. Owner-scoped; decrypts transcript per row.
  getJournals: (userId: number, limit = 30): Briefing[] => {
    const rows = getDb().prepare(
      `SELECT * FROM briefings WHERE user_id = ? AND is_journal = 1 AND status = 'completed'
       ORDER BY scheduled_for DESC LIMIT ?`
    ).all(userId, limit) as Briefing[];
    return rows.map(decryptBriefingRow);
  },
  // Strictly owner-gated: the AND user_id = ? ensures a user can never read another's transcript.
  getByIdForUser: (id: number, userId: number) => {
    const row = getDb().prepare(
      'SELECT * FROM briefings WHERE id = ? AND user_id = ?'
    ).get(id, userId) as Briefing | undefined;
    return row ? decryptBriefingRow(row) : undefined;
  },
  // Most recent briefing for a given UTC-date prefix (YYYY-MM-DD). Used by the
  // call-status endpoint and the idempotency guard to check today's call state.
  getTodayForUser: (userId: number, datePrefix: string) => {
    return getDb().prepare(
      `SELECT id, status, error_code, scheduled_for FROM briefings WHERE user_id = ? AND scheduled_for LIKE ? ORDER BY scheduled_for DESC LIMIT 1`
    ).get(userId, `${datePrefix}%`) as Pick<Briefing, 'id' | 'status' | 'scheduled_for'> & { error_code: string | null } | undefined;
  },
};

// PII columns on `briefings` that are encrypted at rest.
const ENCRYPTED_BRIEFING_FIELDS = new Set(['transcript', 'user_response']);

// Decrypt the encrypted columns of a briefing row in place (legacy plaintext passes through).
export function decryptBriefingRow<T extends { transcript?: string | null; user_response?: string | null }>(row: T): T {
  if (row.transcript != null) row.transcript = decryptField(row.transcript);
  if (row.user_response != null) row.user_response = decryptField(row.user_response);
  return row;
}

// Calendar token queries
export const calendarQueries = {
  // `scope` is the space-delimited set of scopes Google reported as granted. It is
  // optional so token-*refresh* callers (which don't change the grant) can omit it —
  // COALESCE then preserves the previously stored scope rather than nulling it.
  // `email` (R18 T3 — the connected Google account's address) is optional so token-refresh
  // callers that don't re-fetch userinfo can omit it; COALESCE preserves the stored value.
  upsert: (userId: number, accessToken: string, refreshToken: string, expiry: string, scope?: string | null, email?: string | null) => {
    return getDb().prepare(`
      INSERT INTO calendar_tokens (user_id, access_token, refresh_token, expiry, scope, email, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
      ON CONFLICT(user_id) DO UPDATE SET
        access_token = excluded.access_token,
        refresh_token = excluded.refresh_token,
        expiry = excluded.expiry,
        scope = COALESCE(excluded.scope, calendar_tokens.scope),
        email = COALESCE(excluded.email, calendar_tokens.email),
        updated_at = excluded.updated_at
    `).run(userId, encryptField(accessToken), encryptNullable(refreshToken) ?? '', expiry, scope ?? null, email ?? null);
  },
  get: (userId: number) => {
    const row = getDb().prepare('SELECT * FROM calendar_tokens WHERE user_id = ?').get(userId) as CalendarToken | undefined;
    if (!row) return undefined;
    // Decrypt transparently — legacy plaintext rows pass through unchanged.
    row.access_token = decryptField(row.access_token);
    row.refresh_token = decryptNullable(row.refresh_token);
    return row;
  },
  delete: (userId: number) => {
    return getDb().prepare('DELETE FROM calendar_tokens WHERE user_id = ?').run(userId);
  },
  // T4-1 — auth failure tracking. Increments failure counter; sets reconnect_required after 3+ failures.
  recordAuthFailure: (userId: number): void => {
    try {
      const db = getDb();
      const failures = db.prepare(
        'UPDATE calendar_tokens SET calendar_auth_failures = calendar_auth_failures + 1 WHERE user_id = ?'
      ).run(userId);
      if (failures.changes === 0) return;
      const row = db.prepare('SELECT calendar_auth_failures FROM calendar_tokens WHERE user_id = ?').get(userId) as { calendar_auth_failures: number } | undefined;
      if (row && row.calendar_auth_failures >= 3) {
        db.prepare('UPDATE calendar_tokens SET calendar_reconnect_required = 1 WHERE user_id = ?').run(userId);
        console.error(`[calendar-auth] ALERT: userId=${userId} has had ${row.calendar_auth_failures} consecutive auth failures — flagged for reconnect`);
      }
    } catch { /* best effort */ }
  },
  clearAuthFailures: (userId: number): void => {
    try {
      getDb().prepare(
        'UPDATE calendar_tokens SET calendar_auth_failures = 0, calendar_reconnect_required = 0 WHERE user_id = ?'
      ).run(userId);
    } catch { /* best effort */ }
  },
  needsReconnect: (userId: number): boolean => {
    const row = getDb().prepare('SELECT calendar_reconnect_required FROM calendar_tokens WHERE user_id = ?').get(userId) as { calendar_reconnect_required: number } | undefined;
    return (row?.calendar_reconnect_required ?? 0) === 1;
  },
};

export interface GmailToken {
  id: number;
  user_id: number;
  access_token: string;
  refresh_token: string | null;
  expiry: string | null;
  scope: string | null;
  email: string | null;
  updated_at: string;
}

// Multi-account: tokens for an optional SECOND Google account dedicated to Gmail.
// Mirrors calendarQueries' encryption (access/refresh encrypted; email plaintext display
// field). One row per user (user_id UNIQUE) — upsert replaces.
export const gmailTokenQueries = {
  upsert: (userId: number, accessToken: string, refreshToken: string | null, expiry: string | null, scope?: string | null, email?: string | null) => {
    return getDb().prepare(`
      INSERT INTO gmail_tokens (user_id, access_token, refresh_token, expiry, scope, email, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
      ON CONFLICT(user_id) DO UPDATE SET
        access_token = excluded.access_token,
        refresh_token = excluded.refresh_token,
        expiry = excluded.expiry,
        scope = COALESCE(excluded.scope, gmail_tokens.scope),
        email = COALESCE(excluded.email, gmail_tokens.email),
        updated_at = excluded.updated_at
    `).run(userId, encryptField(accessToken), encryptNullable(refreshToken), expiry ?? null, scope ?? null, email ?? null);
  },
  get: (userId: number): GmailToken | undefined => {
    const row = getDb().prepare('SELECT * FROM gmail_tokens WHERE user_id = ?').get(userId) as GmailToken | undefined;
    if (!row) return undefined;
    // Decrypt transparently — legacy plaintext rows pass through unchanged.
    row.access_token = decryptField(row.access_token);
    row.refresh_token = decryptNullable(row.refresh_token);
    return row;
  },
  delete: (userId: number) => {
    return getDb().prepare('DELETE FROM gmail_tokens WHERE user_id = ?').run(userId);
  },
};

// Gmail draft audit + rate-limit queries. recipient/subject are PII → encrypted at
// rest with the same field cipher as tokens/transcripts (#4).
export const gmailQueries = {
  logDraft: (userId: number, recipient: string, subject: string, draftId: string) => {
    return getDb().prepare(
      'INSERT INTO gmail_drafts_log (user_id, recipient, subject, draft_id, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(userId, encryptNullable(recipient), encryptNullable(subject), draftId, Date.now());
  },
  // How many drafts this user created since `sinceMs` (epoch ms) — drives the rate limit.
  countSince: (userId: number, sinceMs: number): number => {
    const row = getDb().prepare(
      'SELECT COUNT(*) AS n FROM gmail_drafts_log WHERE user_id = ? AND created_at >= ?'
    ).get(userId, sinceMs) as { n: number };
    return row.n;
  },
  // Recent drafts for admin/audit display (recipient/subject decrypted).
  recent: (userId: number, limit = 50) => {
    const rows = getDb().prepare(
      'SELECT id, user_id, recipient, subject, draft_id, created_at FROM gmail_drafts_log WHERE user_id = ? ORDER BY id DESC LIMIT ?'
    ).all(userId, limit) as GmailDraftLog[];
    return rows.map((r) => ({ ...r, recipient: decryptNullable(r.recipient), subject: decryptNullable(r.subject) }));
  },
};

// Email-reply tracking: outreach threads Edge drafted, watched for replies.
// recipient/context are PII → encrypted at rest (same field cipher as drafts/tokens).
export interface WatchedThread {
  id: number;
  user_id: number;
  thread_id: string;
  recipient: string | null;
  context: string | null;
  event_title: string | null;
  event_date: string | null;
  last_seen_message_id: string | null;
  status: 'open' | 'handled' | 'dismissed';
  created_at: number;
}
export const watchedThreadQueries = {
  // Start watching a thread Edge drafted. No-op if this user already watches the thread.
  register: (userId: number, threadId: string, recipient: string, context: string, eventTitle?: string, eventDate?: string) => {
    const exists = getDb().prepare('SELECT id FROM watched_threads WHERE user_id = ? AND thread_id = ?').get(userId, threadId);
    if (exists) return;
    getDb().prepare(
      'INSERT INTO watched_threads (user_id, thread_id, recipient, context, event_title, event_date, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(userId, threadId, encryptNullable(recipient), encryptNullable(context), eventTitle ?? null, eventDate ?? null, 'open', Date.now());
  },
  // Open threads to poll for replies (recipient/context decrypted for use).
  listOpen: (userId: number): WatchedThread[] => {
    const rows = getDb().prepare(
      "SELECT * FROM watched_threads WHERE user_id = ? AND status = 'open' ORDER BY created_at DESC"
    ).all(userId) as WatchedThread[];
    return rows.map((r) => ({ ...r, recipient: decryptNullable(r.recipient), context: decryptNullable(r.context) }));
  },
  // Record the newest message id we've already processed for a thread.
  markSeen: (id: number, messageId: string) => {
    getDb().prepare('UPDATE watched_threads SET last_seen_message_id = ? WHERE id = ?').run(messageId, id);
  },
  setStatus: (id: number, status: 'open' | 'handled' | 'dismissed') => {
    getDb().prepare('UPDATE watched_threads SET status = ? WHERE id = ?').run(status, id);
  },
  // Retention minimization: remove non-open threads older than 30 days (email PII).
  prune: (): void => {
    const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
    getDb().prepare("DELETE FROM watched_threads WHERE status != 'open' AND created_at < ?").run(cutoff);
  },
};

// In-app notification center. title/body are PII (reply content) → encrypted at rest.
export interface Notification {
  id: number;
  user_id: number;
  type: string;
  title: string | null;
  body: string | null;
  read: number;
  created_at: number;
}
export const notificationQueries = {
  create: (userId: number, type: string, title: string, body: string) => {
    getDb().prepare(
      'INSERT INTO notifications (user_id, type, title, body, read, created_at) VALUES (?, ?, ?, ?, 0, ?)'
    ).run(userId, type, encryptNullable(title), encryptNullable(body), Date.now());
  },
  listRecent: (userId: number, limit = 30): Notification[] => {
    const rows = getDb().prepare(
      'SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT ?'
    ).all(userId, limit) as Notification[];
    return rows.map((r) => ({ ...r, title: decryptNullable(r.title), body: decryptNullable(r.body) }));
  },
  unreadCount: (userId: number): number => {
    const row = getDb().prepare('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read = 0').get(userId) as { n: number };
    return row.n;
  },
  markRead: (id: number, userId: number) => {
    getDb().prepare('UPDATE notifications SET read = 1 WHERE id = ? AND user_id = ?').run(id, userId);
  },
  markAllRead: (userId: number) => {
    getDb().prepare('UPDATE notifications SET read = 1 WHERE user_id = ?').run(userId);
  },
  existsToday: (userId: number, type: string): boolean => {
    const now = Date.now();
    const todayStart = now - (now % 86400000); // UTC midnight today in ms
    const row = getDb().prepare(
      'SELECT 1 FROM notifications WHERE user_id = ? AND type = ? AND created_at >= ? LIMIT 1'
    ).get(userId, type, todayStart) as { 1: number } | undefined;
    return !!row;
  },
};

// Event-creation idempotency dedupe (#3). Keyed by (user_id, normalized-title+start-minute).
// claim() is called once per creation attempt; returns true on first call (proceed), false
// on a duplicate within the TTL window (skip the insert — the event was already created).
export const eventDedupeQueries = {
  claim: (userId: number, key: string, nowMs: number, ttlMs: number): boolean => {
    const db = getDb();
    return db.transaction(() => {
      // Remove any expired entry so a legitimately repeated request after the TTL can proceed.
      db.prepare(
        'DELETE FROM event_dedupe_keys WHERE user_id = ? AND dedupe_key = ? AND expires_at <= ?'
      ).run(userId, key, nowMs);
      const result = db.prepare(
        'INSERT OR IGNORE INTO event_dedupe_keys (user_id, dedupe_key, expires_at) VALUES (?, ?, ?)'
      ).run(userId, key, nowMs + ttlMs);
      return result.changes === 1; // 1 = new key (proceed), 0 = duplicate (skip)
    })();
  },
};

// IP-based rate limiting queries (#8). Atomic fixed-window counter via a transaction.
export const rateLimitQueries = {
  /**
   * Increment the counter for `key` within a fixed window. Returns:
   *   { allowed: true, count, remaining, resetAt }  — under the limit
   *   { allowed: false, count, remaining: 0, resetAt } — over the limit (do NOT increment further)
   */
  check: (key: string, limit: number, windowMs: number, nowMs: number): { allowed: boolean; count: number; remaining: number; resetAt: number } => {
    const db = getDb();
    return db.transaction(() => {
      const existing = db.prepare(
        'SELECT count, window_start, expires_at FROM rate_limits WHERE key = ?'
      ).get(key) as { count: number; window_start: number; expires_at: number } | undefined;

      // Fresh window (no row, or previous window expired).
      if (!existing || existing.expires_at <= nowMs) {
        const resetAt = nowMs + windowMs;
        db.prepare('INSERT OR REPLACE INTO rate_limits (key, count, window_start, expires_at) VALUES (?, 1, ?, ?)').run(key, nowMs, resetAt);
        // Prune expired rows once per insert to keep the table lean (best-effort).
        db.prepare('DELETE FROM rate_limits WHERE expires_at <= ? AND key != ?').run(nowMs, key);
        return { allowed: true, count: 1, remaining: limit - 1, resetAt };
      }

      // Existing active window — check before incrementing.
      if (existing.count >= limit) {
        return { allowed: false, count: existing.count, remaining: 0, resetAt: existing.expires_at };
      }
      const newCount = existing.count + 1;
      db.prepare('UPDATE rate_limits SET count = ? WHERE key = ?').run(newCount, key);
      return { allowed: true, count: newCount, remaining: limit - newCount, resetAt: existing.expires_at };
    })();
  },
};

// Vapi auth event log (#2 telemetry). Only logs mismatches — not every accepted call.
// record() is fire-and-forget; never throw so it never disrupts the auth path.
export const vapiAuthLogQueries = {
  record: (endpoint: string, status: string): void => {
    try {
      const db = getDb();
      db.prepare('INSERT INTO vapi_auth_log (endpoint, status, created_at) VALUES (?, ?, ?)').run(endpoint, status, Date.now());
      // Keep the table lean — prune oldest rows beyond 1000.
      db.prepare('DELETE FROM vapi_auth_log WHERE id NOT IN (SELECT id FROM vapi_auth_log ORDER BY id DESC LIMIT 1000)').run();
    } catch { /* never let telemetry fault disrupt the auth path */ }
  },
  // Recent events for the admin monitoring endpoint.
  recent: (limit = 50): { id: number; endpoint: string; status: string; created_at: number }[] => {
    return getDb().prepare(
      'SELECT id, endpoint, status, created_at FROM vapi_auth_log ORDER BY id DESC LIMIT ?'
    ).all(limit) as { id: number; endpoint: string; status: string; created_at: number }[];
  },
  // Count of mismatch-allowed events since sinceMs — drives the admin dashboard summary.
  mismatchCount: (sinceMs: number): number => {
    const row = getDb().prepare(
      "SELECT COUNT(*) AS n FROM vapi_auth_log WHERE status = 'mismatch-allowed' AND created_at >= ?"
    ).get(sinceMs) as { n: number };
    return row.n;
  },
};

// Hard delete-confirmation tokens (#9). Single-use, short TTL.
// issue(): generate a fresh random token, purge old ones for this user, persist.
// consume(): validate + mark used in one synchronous transaction (no TOCTOU).
export const deleteConfirmQueries = {
  issue: (userId: number, nowMs: number, ttlMs: number): string => {
    // 4 random bytes → 8 uppercase hex chars (e.g. "AB12CD34"). Opaque and log-friendly.
    const { randomBytes } = require('crypto') as typeof import('crypto');
    const token = randomBytes(4).toString('hex').toUpperCase();
    const db = getDb();
    // Purge expired/used tokens for this user to keep the table lean.
    db.prepare('DELETE FROM delete_confirm_tokens WHERE user_id = ? AND (used = 1 OR expires_at <= ?)').run(userId, nowMs);
    db.prepare('INSERT INTO delete_confirm_tokens (token, user_id, expires_at, used) VALUES (?, ?, ?, 0)').run(token, userId, nowMs + ttlMs);
    return token;
  },
  consume: (token: string, userId: number, nowMs: number): boolean => {
    const db = getDb();
    return db.transaction(() => {
      const row = db.prepare(
        'SELECT user_id, expires_at, used FROM delete_confirm_tokens WHERE token = ?'
      ).get(token) as { user_id: number; expires_at: number; used: number } | undefined;
      if (!row || row.user_id !== userId || row.expires_at <= nowMs || row.used) return false;
      db.prepare('UPDATE delete_confirm_tokens SET used = 1 WHERE token = ?').run(token);
      return true;
    })();
  },
};

// T4-4 — Webhook-level idempotency (prevents double-processing on Vapi webhook retries).
export const webhookDedupeQueries = {
  claim: (eventKey: string): boolean => {
    try {
      const r = getDb().prepare('INSERT OR IGNORE INTO webhook_dedup_keys (event_key) VALUES (?)').run(eventKey);
      return r.changes === 1; // true = first occurrence, false = duplicate
    } catch { return true; } // fail open — never block webhook processing on a DB fault
  },
  prune: (): void => {
    getDb().prepare("DELETE FROM webhook_dedup_keys WHERE processed_at < datetime('now', '-24 hours')").run();
  },
};

// T4-4 — Tool-call idempotency (prevents double-execution on Vapi retry storms).
export const toolCallDedupeQueries = {
  claim: (toolCallId: string): boolean => {
    try {
      const r = getDb().prepare('INSERT OR IGNORE INTO tool_call_dedup_keys (toolcall_id) VALUES (?)').run(toolCallId);
      return r.changes === 1; // true = new, false = duplicate
    } catch { return true; } // fail open
  },
  recordResult: (toolCallId: string, result: string): void => {
    try {
      getDb().prepare('UPDATE tool_call_dedup_keys SET result = ? WHERE toolcall_id = ?').run(result.slice(0, 2000), toolCallId);
    } catch { /* non-critical */ }
  },
  getCached: (toolCallId: string): string | null => {
    try {
      const row = getDb().prepare('SELECT result FROM tool_call_dedup_keys WHERE toolcall_id = ?').get(toolCallId) as { result: string } | undefined;
      return row && row.result ? row.result : null;
    } catch { return null; }
  },
  prune: (): void => {
    getDb().prepare("DELETE FROM tool_call_dedup_keys WHERE processed_at < datetime('now', '-10 minutes')").run();
  },
};

// T0-4 — Single-instance scheduler lock. Atomic claim via SQLite upsert so only one
// instance dispatches the per-minute call tick (defends against multi-replica double-dial
// and overlapping slow ticks). A held lock blocks others until expires_at; an expired lock
// is reclaimable; an instance can always refresh its own lock.
export const schedulerLockQueries = {
  // Returns true if this holder now owns the lock. ttlSeconds should be < the tick interval
  // so a crashed holder's lock self-expires before the next tick (no permanent deadlock).
  acquire: (lockName: string, holder: string, ttlSeconds: number): boolean => {
    try {
      const r = getDb().prepare(
        `INSERT INTO scheduler_lock (lock_name, holder, acquired_at, expires_at)
         VALUES (?, ?, datetime('now'), datetime('now', ?))
         ON CONFLICT(lock_name) DO UPDATE SET
           holder = excluded.holder,
           acquired_at = excluded.acquired_at,
           expires_at = excluded.expires_at
         WHERE scheduler_lock.expires_at < datetime('now')
            OR scheduler_lock.holder = excluded.holder`,
      ).run(lockName, holder, `+${Math.max(1, Math.floor(ttlSeconds))} seconds`);
      return r.changes === 1;
    } catch {
      // Fail OPEN: a DB fault must not stop the morning call from ever firing. Within a
      // single instance the existing alreadyCalled guard still prevents duplicates.
      return true;
    }
  },
  // Release only if we still hold it (don't stomp a lock another instance reclaimed after expiry).
  release: (lockName: string, holder: string): void => {
    try {
      getDb().prepare('DELETE FROM scheduler_lock WHERE lock_name = ? AND holder = ?').run(lockName, holder);
    } catch { /* non-critical — lock self-expires via TTL */ }
  },
  // Current holder + expiry, for diagnostics when an acquire is refused. Null if free/unknown.
  currentHolder: (lockName: string): { holder: string; expires_at: string } | null => {
    try {
      const row = getDb().prepare('SELECT holder, expires_at FROM scheduler_lock WHERE lock_name = ?').get(lockName) as { holder: string; expires_at: string } | undefined;
      return row ?? null;
    } catch { return null; }
  },
};

// T3-4 — Ordered list of every user-scoped table, deleted leaf-first so foreign keys
// (incl. inter-child FKs like facts.source_briefing_id → briefings) are satisfied with
// foreign_keys = ON. Single source of truth: the deletion route AND the drift-guard test
// both read this, so adding a user-scoped table without adding it here fails the test.
// `users` is intentionally absent — it is deleted last, after all children.
export const USER_SCOPED_DELETE_ORDER: readonly string[] = [
  'z3_messages',
  'z3_relationships',
  'z3_swipes',
  'z3_inventory',
  'z3_expeditions',
  'z3_custom_characters',
  'z3_players',
  'game_letters',       // FK invite_id → game_door_invites, game_call_id → game_calls; delete first
  'game_door_invites',  // FK game_call_id → game_calls; delete before game_calls
  'game_call_insights', // FK game_call_id → game_calls; delete before game_calls
  'game_milestones',
  'game_goal_log',
  'game_custom_goals',
  'game_pet_meals',
  'game_pets',
  'game_adventures',
  'game_photo_items',  // FK capture_id → game_captures; delete first
  'game_captures',
  'game_events',
  'game_messages',     // FK game_call_id → game_calls; delete first
  'game_world_items',  // FK game_call_id → game_calls; delete first
  'game_calls',        // FK briefing_id → briefings; delete before briefings
  'game_players',
  'open_loops',
  'calendar_plan_executions',
  'daily_focus',
  'trade_alerts',
  'event_energy_tags',
  'calendar_scores',
  'energy_profile',
  'focus_milestones',
  'energy_log',
  'whoop_tokens',
  'calendar_tokens',
  'gmail_tokens',
  'gmail_drafts_log',
  'watched_threads',
  'notifications',
  'audit_log',
  'support_messages',
  'fact_history',     // user_id → users; no FK to facts (fact_id is a plain int)
  'facts',            // has FK source_briefing_id → briefings; delete before briefings
  'briefings',
  'preview_briefings',
  'memories',
  'priorities',
  'tasks',
  'call_feedback',
  'undo_log',
  'event_dedupe_keys',
  'delete_confirm_tokens',
  'oauth_state',
  'briefing_context_packs',
  'episodes',
  'people_profiles',
  'people_models',
  'pattern_cache',
  'failed_webhooks',
  'background_job_failures',
  'call_attempts',
  'push_subscriptions',
  'notification_log',
  'gratitude_entries',
  'inbound_call_attempts',
];

// ── Encrypted-column inventory (R11 T3 — key rotation authority) ─────────────────
// Every column that stores `enc:`-prefixed ciphertext at rest, with its primary-key
// column. `reEncryptAllUserData` (lib/crypto.ts) iterates this to re-key all data when
// DATA_ENCRYPTION_KEY rotates. ⚠️ MUST stay in sync with the schema: if you add an
// `encryptField`/`encryptNullable` write to a NEW column, ADD IT HERE — a missed column
// becomes permanently unreadable after a key swap. `idColumn` is the row PK used for the
// UPDATE … WHERE. Guarded by a cross-reference test in lib/key-rotation.test.ts.
export interface EncryptedColumnSpec { table: string; idColumn: string; columns: readonly string[]; }
export const ENCRYPTED_COLUMNS: readonly EncryptedColumnSpec[] = [
  { table: 'memories',               idColumn: 'id', columns: ['content'] },
  { table: 'briefings',              idColumn: 'id', columns: ['transcript', 'user_response'] },
  { table: 'calendar_tokens',        idColumn: 'user_id', columns: ['access_token', 'refresh_token'] },
  { table: 'gmail_tokens',           idColumn: 'user_id', columns: ['access_token', 'refresh_token'] },
  { table: 'whoop_tokens',           idColumn: 'user_id', columns: ['access_token', 'refresh_token'] },
  { table: 'gmail_drafts_log',       idColumn: 'id', columns: ['recipient', 'subject'] },
  { table: 'watched_threads',        idColumn: 'id', columns: ['recipient', 'context'] },
  { table: 'notifications',          idColumn: 'id', columns: ['title', 'body'] },
  { table: 'facts',                  idColumn: 'id', columns: ['statement'] },
  { table: 'fact_history',           idColumn: 'id', columns: ['statement'] },
  { table: 'focus_milestones',       idColumn: 'id', columns: ['title'] },
  { table: 'briefing_context_packs', idColumn: 'id', columns: ['context_pack'] },
  { table: 'people_models',          idColumn: 'id', columns: ['goals', 'communication_style', 'relationship_state', 'last_interaction'] },
  { table: 'pattern_cache',          idColumn: 'user_id', columns: ['patterns'] }, // PK is user_id (no id col)
  { table: 'daily_focus',            idColumn: 'id', columns: ['focus_areas'] },
  { table: 'open_loops',             idColumn: 'id', columns: ['description'] },
  { table: 'support_messages',       idColumn: 'id', columns: ['message'] },
  { table: 'episodes',               idColumn: 'id', columns: ['content_raw'] },
  { table: 'audit_log',              idColumn: 'id', columns: ['snapshot_after'] },
];

// T3-4 — Permanently delete all of a user's data, then the user row. Wrapped in a
// transaction so a missing-table FK error rolls the whole thing back (no half-deleted
// account) instead of leaving orphaned rows. Throws on failure — caller returns 500.
export function deleteUserData(userId: number): void {
  const db = getDb();
  const tx = db.transaction((uid: number) => {
    for (const table of USER_SCOPED_DELETE_ORDER) {
      db.prepare(`DELETE FROM ${table} WHERE user_id = ?`).run(uid);
    }
    db.prepare('DELETE FROM users WHERE id = ?').run(uid);
  });
  tx(userId);
}

// Append-only action audit log (#7).
// record() is fire-and-forget — never throws so a DB fault never disrupts a tool call.
// recent() is for Core's "Recent Activity" dashboard; recentAll() is for the admin panel.
// RETENTION: rows older than AUDIT_RETENTION_DAYS are pruned on each record() call
// (best-effort, ~1% chance per insert to avoid per-call overhead).
const AUDIT_RETENTION_DAYS = 90;

export interface AuditEntry {
  userId: number;
  briefingId?: number | null;
  action: string;
  argsJson: string;           // JSON string of the tool args
  resultText?: string | null;
  ok: boolean;
  snapshotBefore?: string | null;  // JSON calendar state before mutation (optional)
  snapshotAfter?: string | null;   // JSON calendar state after mutation (optional)
}

export interface AuditRow {
  id: number;
  user_id: number;
  briefing_id: number | null;
  action: string;
  args_json: string;
  result_text: string | null;
  ok: number;           // 0 or 1 (SQLite stores booleans as integers)
  snapshot_before: string | null;
  snapshot_after: string | null;
  created_at: string;
}

export const auditLogQueries = {
  /** Append a new entry. Never throws — non-critical path. */
  record: (entry: AuditEntry): void => {
    try {
      const db = getDb();
      db.prepare(`
        INSERT INTO audit_log
          (user_id, briefing_id, action, args_json, result_text, ok, snapshot_before, snapshot_after)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        entry.userId,
        entry.briefingId ?? null,
        entry.action,
        entry.argsJson,
        entry.resultText ?? null,
        entry.ok ? 1 : 0,
        entry.snapshotBefore ?? null,
        entry.snapshotAfter ?? null,
      );
      // Prune old rows ~1% of the time to avoid per-call overhead.
      if (Math.random() < 0.01) {
        db.prepare(
          `DELETE FROM audit_log WHERE created_at < datetime('now', '-${AUDIT_RETENTION_DAYS} days')`
        ).run();
      }
    } catch { /* never let audit faults disrupt tool calls */ }
  },

  /**
   * R18 — audit an inbound call attempt (fires on every `assistant-request` webhook hit).
   * action = 'inbound_call_attempt'; args_json carries phone/outcome/vapiCallId.
   * NOTE: audit_log.user_id is NOT NULL, so an UNKNOWN caller (no matching account) is logged
   * with the sentinel user_id 0 — it never surfaces in any real user's Activity tab (those query
   * by their own id) but is queryable for security review (`action='inbound_call_attempt'`).
   */
  logInboundCallAttempt: (opts: {
    phoneNumber: string;
    userId: number | null;
    outcome: 'allowed' | 'rate_limited' | 'unknown_caller';
    vapiCallId?: string;
  }): void => {
    try {
      getDb().prepare(`
        INSERT INTO audit_log (user_id, action, args_json, result_text, ok)
        VALUES (?, 'inbound_call_attempt', ?, ?, ?)
      `).run(
        opts.userId ?? 0,
        JSON.stringify({ phoneNumber: opts.phoneNumber, outcome: opts.outcome, vapiCallId: opts.vapiCallId ?? null }),
        `inbound call ${opts.outcome}`,
        opts.outcome === 'allowed' ? 1 : 0,
      );
    } catch { /* best effort — never disrupt the call path */ }
  },

  /**
   * S10 — audit a trade-alert POST decision (accept or reject + why). action = 'trade_alert';
   * args_json carries outcome/reason/idempotencyKey. An UNAUTHENTICATED reject (bad key, before a
   * user is resolved) is logged with sentinel user_id 0, mirroring inbound_call_attempt. The alert
   * key itself is NEVER passed here — only the decision. ok=1 for accepted, 0 for rejected.
   */
  logTradeAlert: (opts: {
    userId: number;
    outcome: 'accepted' | 'rejected';
    reason: string;
    idempotencyKey?: string;
  }): void => {
    try {
      getDb().prepare(`
        INSERT INTO audit_log (user_id, action, args_json, result_text, ok)
        VALUES (?, 'trade_alert', ?, ?, ?)
      `).run(
        opts.userId,
        JSON.stringify({ outcome: opts.outcome, reason: opts.reason, idempotencyKey: opts.idempotencyKey ?? null }),
        `trade alert ${opts.outcome}: ${opts.reason}`,
        opts.outcome === 'accepted' ? 1 : 0,
      );
    } catch { /* best effort — never let audit faults break the endpoint */ }
  },

  /** Recent actions for a specific user (Core's "Recent Activity" feed). */
  recent: (userId: number, limit = 20): AuditRow[] => {
    return getDb().prepare(
      'SELECT * FROM audit_log WHERE user_id = ? ORDER BY id DESC LIMIT ?'
    ).all(userId, limit) as AuditRow[];
  },

  /** All recent actions across all users — admin panel view. */
  recentAll: (limit = 100): AuditRow[] => {
    return getDb().prepare(
      'SELECT * FROM audit_log ORDER BY id DESC LIMIT ?'
    ).all(limit) as AuditRow[];
  },

  /** Count of successful actions for a user in the last N days — for user stats. */
  successCount: (userId: number, days = 30): number => {
    const row = getDb().prepare(
      `SELECT COUNT(*) AS n FROM audit_log WHERE user_id = ? AND ok = 1 AND created_at >= datetime('now', ?)`
    ).get(userId, `-${days} days`) as { n: number };
    return row.n;
  },

  /**
   * Clear encrypted email subjects from audit entries older than `days` days.
   * Nulls snapshot_after on email_signal_fetch rows — the "N threads reviewed"
   * record survives, but the subject content is purged on schedule.
   * Runs nightly from the scheduler; also triggers the standard 1%-chance full prune.
   */
  pruneEmailSubjects: (days = 90): void => {
    getDb().prepare(
      `UPDATE audit_log
         SET snapshot_after = NULL
       WHERE action = 'email_signal_fetch'
         AND snapshot_after IS NOT NULL
         AND created_at < datetime('now', ?)`
    ).run(`-${days} days`);
  },
};

// Failed webhook dead-letter queue
export const failedWebhookQueries = {
  record: (userId: number | null, vapiCallId: string | null, briefingId: number | null, error: string): void => {
    try {
      getDb().prepare(
        'INSERT INTO failed_webhooks (user_id, vapi_call_id, briefing_id, error) VALUES (?, ?, ?, ?)'
      ).run(userId, vapiCallId, briefingId, error.slice(0, 2000));
    } catch { /* best effort — never block the caller */ }
  },

  recentCount: (sinceHours = 24): number => {
    const row = getDb().prepare(
      `SELECT COUNT(*) AS n FROM failed_webhooks WHERE failed_at >= datetime('now', ?)`
    ).get(`-${sinceHours} hours`) as { n: number };
    return row.n;
  },

  prune: (keepDays = 30): void => {
    try {
      getDb().prepare(
        `DELETE FROM failed_webhooks WHERE failed_at < datetime('now', ?)`
      ).run(`-${keepDays} days`);
    } catch { /* best effort */ }
  },
};

// Background job failure log — structured error records for cron jobs
export const backgroundJobFailureQueries = {
  record: (job: string, userId: number | null, error: string): void => {
    try {
      // Count consecutive failures for this job+user pair to surface persistent problems.
      const prev = getDb().prepare(
        `SELECT consecutive FROM background_job_failures WHERE job = ? AND (user_id = ? OR (user_id IS NULL AND ? IS NULL)) ORDER BY failed_at DESC LIMIT 1`
      ).get(job, userId, userId) as { consecutive: number } | undefined;
      const consecutive = (prev?.consecutive ?? 0) + 1;
      getDb().prepare(
        'INSERT INTO background_job_failures (job, user_id, error, consecutive) VALUES (?, ?, ?, ?)'
      ).run(job, userId, error.slice(0, 2000), consecutive);
      if (consecutive >= 3) {
        console.error(`[job-failures] ALERT: job="${job}" userId=${userId} has failed ${consecutive} consecutive times`);
      }
    } catch { /* best effort */ }
  },

  recentCount: (sinceHours = 24): number => {
    const row = getDb().prepare(
      `SELECT COUNT(*) AS n FROM background_job_failures WHERE failed_at >= datetime('now', ?)`
    ).get(`-${sinceHours} hours`) as { n: number };
    return row.n;
  },

  maxConsecutive: (job: string, sinceHours = 168): number => {
    const row = getDb().prepare(
      `SELECT MAX(consecutive) AS m FROM background_job_failures WHERE job = ? AND failed_at >= datetime('now', ?)`
    ).get(job, `-${sinceHours} hours`) as { m: number | null };
    return row.m ?? 0;
  },

  prune: (keepDays = 30): void => {
    try {
      getDb().prepare(
        `DELETE FROM background_job_failures WHERE failed_at < datetime('now', ?)`
      ).run(`-${keepDays} days`);
    } catch { /* best effort */ }
  },
};

// System health log — written by the 6am health digest cron (T1-3)
export const healthLogQueries = {
  write: (status: 'ok' | 'degraded', summary: string): void => {
    try {
      getDb().prepare(
        'INSERT INTO health_log (status, summary) VALUES (?, ?)'
      ).run(status, summary.slice(0, 2000));
    } catch { /* best effort */ }
  },
  getLatest: (): { status: string; summary: string; checked_at: string } | undefined => {
    return getDb().prepare(
      'SELECT status, summary, checked_at FROM health_log ORDER BY checked_at DESC LIMIT 1'
    ).get() as { status: string; summary: string; checked_at: string } | undefined;
  },
  prune: (keepDays = 30): void => {
    try {
      getDb().prepare(
        `DELETE FROM health_log WHERE checked_at < datetime('now', ?)`
      ).run(`-${keepDays} days`);
    } catch { /* best effort */ }
  },
};

// S5 — performance benchmark log. Best-effort throughout (observability must never break a request).
export const performanceLogQueries = {
  record: (job: string, durationMs: number, atMs: number): void => {
    try {
      getDb().prepare('INSERT INTO performance_log (job, duration_ms, recorded_at) VALUES (?, ?, ?)')
        .run(job, Math.round(durationMs), atMs);
    } catch { /* best effort — never block the timed job */ }
  },
  // Max duration per job since `sinceMs` — fed into the health digest's target check.
  recentMaxByJob: (sinceMs: number): Array<{ job: string; max_ms: number }> => {
    try {
      return getDb().prepare(
        'SELECT job, MAX(duration_ms) AS max_ms FROM performance_log WHERE recorded_at >= ? GROUP BY job'
      ).all(sinceMs) as Array<{ job: string; max_ms: number }>;
    } catch { return []; }
  },
  prune: (keepDays = 14, nowMs = Date.now()): void => {
    try {
      // recorded_at is unix ms — compute the cutoff in JS (no sqlite datetime juggling).
      getDb().prepare('DELETE FROM performance_log WHERE recorded_at < ?').run(nowMs - keepDays * 86400_000);
    } catch { /* best effort */ }
  },
};

// Call attempt log — one row per scheduled call attempt (DC1-1)
export const callAttemptQueries = {
  record: (userId: number, scheduledFor: string, status: 'connected' | 'failed' | 'retrying', failReason?: string): void => {
    try {
      getDb().prepare(
        'INSERT INTO call_attempts (user_id, scheduled_for, status, fail_reason) VALUES (?, ?, ?, ?)'
      ).run(userId, scheduledFor, status, failReason ?? null);
    } catch { /* best effort */ }
  },
  getRecent: (userId: number, sinceHours = 24): Array<{ status: string; fail_reason: string | null; attempted_at: string }> => {
    return getDb().prepare(
      `SELECT status, fail_reason, attempted_at FROM call_attempts WHERE user_id = ? AND attempted_at >= datetime('now', ?) ORDER BY attempted_at DESC`
    ).all(userId, `-${sinceHours} hours`) as Array<{ status: string; fail_reason: string | null; attempted_at: string }>;
  },
  failedCount: (sinceHours = 24): number => {
    const row = getDb().prepare(
      `SELECT COUNT(*) AS n FROM call_attempts WHERE status = 'failed' AND attempted_at >= datetime('now', ?)`
    ).get(`-${sinceHours} hours`) as { n: number };
    return row.n;
  },
  prune: (keepDays = 30): void => {
    try {
      getDb().prepare(
        `DELETE FROM call_attempts WHERE attempted_at < datetime('now', ?)`
      ).run(`-${keepDays} days`);
    } catch { /* best effort */ }
  },
};

// R14 — Web Push subscriptions (one row per device endpoint per user).
export interface PushSubscriptionRow { id: number; user_id: number; endpoint: string; p256dh: string; auth: string; created_at: string; }
export const pushSubscriptionQueries = {
  upsert: (userId: number, endpoint: string, p256dh: string, auth: string): void => {
    getDb().prepare(
      `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id, endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth`
    ).run(userId, endpoint, p256dh, auth);
  },
  getAll: (userId: number): PushSubscriptionRow[] => {
    return getDb().prepare('SELECT * FROM push_subscriptions WHERE user_id = ?').all(userId) as PushSubscriptionRow[];
  },
  delete: (userId: number, endpoint: string): void => {
    getDb().prepare('DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?').run(userId, endpoint);
  },
  // S2 — distinct users with at least one push subscription (for system/health broadcasts).
  allUserIds: (): number[] => {
    return (getDb().prepare('SELECT DISTINCT user_id FROM push_subscriptions').all() as Array<{ user_id: number }>).map(r => r.user_id);
  },
};

// R14 — Notification send log. Gates repeat proactive notifications within a window.
export const notificationLogQueries = {
  record: (userId: number, type: string, payload?: string | null): void => {
    try {
      getDb().prepare('INSERT INTO notification_log (user_id, type, payload) VALUES (?, ?, ?)').run(userId, type, payload ?? null);
    } catch { /* best effort */ }
  },
  /** True if a notification of `type` was sent to the user within the last `withinHours`. */
  hasRecentEntry: (userId: number, type: string, withinHours: number): boolean => {
    const row = getDb().prepare(
      `SELECT 1 FROM notification_log WHERE user_id = ? AND type = ? AND sent_at >= datetime('now', ?) LIMIT 1`
    ).get(userId, type, `-${withinHours} hours`) as { 1: number } | undefined;
    return !!row;
  },
  /** Most-recent N proactive notifications for a user, newest first (for the history panel). */
  listForUser: (userId: number, limit = 10): Array<{ type: string; payload: string | null; sent_at: string }> => {
    return getDb().prepare(
      'SELECT type, payload, sent_at FROM notification_log WHERE user_id = ? ORDER BY sent_at DESC, id DESC LIMIT ?'
    ).all(userId, limit) as Array<{ type: string; payload: string | null; sent_at: string }>;
  },
};

// R18 — inbound-call rate-limit ledger (phone-keyed; user_id nullable for unknown callers).
export const inboundCallQueries = {
  /** Count ALLOWED inbound attempts from this phone since `sinceMs` (unix ms). */
  countSince: (phoneNumber: string, sinceMs: number): number => {
    const row = getDb().prepare(
      'SELECT COUNT(*) AS n FROM inbound_call_attempts WHERE phone_number = ? AND attempted_at > ?'
    ).get(phoneNumber, sinceMs) as { n: number };
    return row.n;
  },
  /** Record an allowed inbound attempt (counts toward the per-phone 24h cap). */
  record: (phoneNumber: string, userId: number | null, atMs: number): void => {
    try {
      getDb().prepare(
        'INSERT INTO inbound_call_attempts (phone_number, user_id, attempted_at) VALUES (?, ?, ?)'
      ).run(phoneNumber, userId, atMs);
    } catch { /* best effort */ }
  },
};

// Task queries
export const taskQueries = {
  create: (userId: number, text: string, date: string, source: 'manual' | 'edg3' = 'manual') => {
    const existing = getDb().prepare(
      'SELECT id FROM tasks WHERE user_id = ? AND text = ? AND date = ?'
    ).get(userId, text, date);
    if (existing) return existing;
    return getDb().prepare(
      'INSERT INTO tasks (user_id, text, date, source) VALUES (?, ?, ?, ?)'
    ).run(userId, text, date, source);
  },
  getForDate: (userId: number, date: string) => {
    return getDb().prepare(
      'SELECT * FROM tasks WHERE user_id = ? AND date = ? ORDER BY source DESC, created_at ASC'
    ).all(userId, date) as Task[];
  },
  getRecent: (userId: number, days = 7) => {
    return getDb().prepare(
      "SELECT * FROM tasks WHERE user_id = ? AND date >= date('now', ?) ORDER BY date DESC, created_at ASC"
    ).all(userId, `-${days} days`) as Task[];
  },
  complete: (id: number, userId: number) => {
    return getDb().prepare(
      "UPDATE tasks SET completed = 1, completed_at = datetime('now') WHERE id = ? AND user_id = ?"
    ).run(id, userId);
  },
  completeMany: (ids: number[], userId: number) => {
    if (!ids.length) return 0;
    const db = getDb();
    const stmt = db.prepare(
      "UPDATE tasks SET completed = 1, completed_at = datetime('now') WHERE id = ? AND user_id = ? AND completed = 0"
    );
    const tx = db.transaction((taskIds: number[]) => {
      let changes = 0;
      for (const id of taskIds) changes += stmt.run(id, userId).changes;
      return changes;
    });
    return tx(ids) as number;
  },
  uncomplete: (id: number, userId: number) => {
    return getDb().prepare(
      'UPDATE tasks SET completed = 0, completed_at = NULL WHERE id = ? AND user_id = ?'
    ).run(id, userId);
  },
  delete: (id: number, userId: number) => {
    return getDb().prepare('DELETE FROM tasks WHERE id = ? AND user_id = ?').run(id, userId);
  },
  getIncomplete: (userId: number) => {
    return getDb().prepare(
      "SELECT * FROM tasks WHERE user_id = ? AND completed = 0 AND date >= date('now', '-7 days') ORDER BY date ASC"
    ).all(userId) as Task[];
  },
};

// R17 T2 — one-tap post-call quality feedback (1–5 stars).
export interface CallFeedback {
  id: number;
  user_id: number;
  briefing_id: string | null;
  rating: number;
  note: string | null;
  created_at: string;
}
export const callFeedbackQueries = {
  create: (userId: number, briefingId: string | null, rating: number, note?: string | null) => {
    return getDb().prepare(
      'INSERT INTO call_feedback (user_id, briefing_id, rating, note) VALUES (?, ?, ?, ?)'
    ).run(userId, briefingId ?? null, rating, note ?? null);
  },
  recent: (userId: number, limit = 30): CallFeedback[] => {
    return getDb().prepare(
      'SELECT * FROM call_feedback WHERE user_id = ? ORDER BY created_at DESC LIMIT ?'
    ).all(userId, limit) as CallFeedback[];
  },
  // True if this user already rated this briefing (one feedback per call).
  existsForBriefing: (userId: number, briefingId: string): boolean => {
    const row = getDb().prepare(
      'SELECT 1 FROM call_feedback WHERE user_id = ? AND briefing_id = ? LIMIT 1'
    ).get(userId, briefingId);
    return !!row;
  },
};

export interface GratitudeEntry {
  id: number;
  user_id: number;
  entry_date: string;
  item_1: string | null;
  item_2: string | null;
  item_3: string | null;
  created_at: number;
}

// R20 — gratitude entries captured on the morning gratitude check-in call.
export const gratitudeQueries = {
  create: (userId: number, date: string, item1: string | null, item2: string | null, item3: string | null) => {
    return getDb().prepare(
      'INSERT INTO gratitude_entries (user_id, entry_date, item_1, item_2, item_3) VALUES (?, ?, ?, ?, ?)'
    ).run(userId, date, item1 ?? null, item2 ?? null, item3 ?? null);
  },
  getByDate: (userId: number, date: string): GratitudeEntry | undefined => {
    return getDb().prepare(
      // id DESC tiebreaks within the same created_at second so the latest-inserted row
      // always wins (real recordGratitude items over the reserved null-item row).
      'SELECT * FROM gratitude_entries WHERE user_id = ? AND entry_date = ? ORDER BY created_at DESC, id DESC LIMIT 1'
    ).get(userId, date) as GratitudeEntry | undefined;
  },
  getRecent: (userId: number, limit = 30): GratitudeEntry[] => {
    return getDb().prepare(
      'SELECT * FROM gratitude_entries WHERE user_id = ? ORDER BY entry_date DESC, created_at DESC LIMIT ?'
    ).all(userId, limit) as GratitudeEntry[];
  },
};

// Day-1 preview briefing — one record per user, generated once.
export const previewBriefingQueries = {
  get: (userId: number): { id: number; content: string; created_at: string } | undefined => {
    return getDb().prepare('SELECT * FROM preview_briefings WHERE user_id = ?').get(userId) as any;
  },
  create: (userId: number, content: string): void => {
    getDb().prepare(
      'INSERT OR IGNORE INTO preview_briefings (user_id, content) VALUES (?, ?)'
    ).run(userId, content);
  },
};

// Undo log — records the inverse of each calendar action so it can be reversed.
export const undoQueries = {
  record: (userId: number, label: string, payload: unknown) => {
    return getDb().prepare('INSERT INTO undo_log (user_id, label, payload) VALUES (?, ?, ?)').run(userId, label, JSON.stringify(payload));
  },
  getLatest: (userId: number) => {
    return getDb().prepare('SELECT * FROM undo_log WHERE user_id = ? AND undone = 0 ORDER BY id DESC LIMIT 1').get(userId) as { id: number; label: string; payload: string } | undefined;
  },
  markUndone: (id: number) => {
    return getDb().prepare('UPDATE undo_log SET undone = 1 WHERE id = ?').run(id);
  },
  // Fetch a specific log entry (owned by userId — guards against cross-user undo).
  getById: (userId: number, id: number) => {
    return getDb().prepare('SELECT * FROM undo_log WHERE id = ? AND user_id = ? AND undone = 0').get(id, userId) as { id: number; label: string; payload: string; undone: number; created_at: string } | undefined;
  },
  // Last N actions for the Activity feed (includes already-undone so users see the full trail).
  listRecent: (userId: number, limit = 20) => {
    return getDb().prepare('SELECT id, label, undone, created_at FROM undo_log WHERE user_id = ? ORDER BY id DESC LIMIT ?').all(userId, limit) as { id: number; label: string; undone: number; created_at: string }[];
  },

  // Plan-level undo support — groups mutations under a planId so they can be
  // reverted together. Core passes planId from applyCalendarPlan to recordUndo.
  recordForPlan: (userId: number, label: string, payload: unknown, planId: string) => {
    return getDb().prepare(
      'INSERT INTO undo_log (user_id, label, payload, plan_id) VALUES (?, ?, ?, ?)'
    ).run(userId, label, JSON.stringify(payload), planId);
  },
  getByPlanId: (userId: number, planId: string): { id: number; label: string; payload: string }[] => {
    return getDb().prepare(
      'SELECT id, label, payload FROM undo_log WHERE user_id = ? AND plan_id = ? AND undone = 0 ORDER BY id DESC'
    ).all(userId, planId) as { id: number; label: string; payload: string }[];
  },
  markPlanUndone: (userId: number, planId: string): void => {
    getDb().prepare(
      'UPDATE undo_log SET undone = 1 WHERE user_id = ? AND plan_id = ? AND undone = 0'
    ).run(userId, planId);
  },
};

// Types
export interface User {
  id: number;
  email: string;
  name: string;
  password_hash: string;
  profile_summary: string | null;
  call_time: string;
  timezone: string;
  onboarding_complete: number;
  phone_number: string | null;
  current_timezone: string | null;
  session_version: number;
  created_at: string;
  // Added by Core when the data-consent onboarding step ships.
  // 'improve' = user opts in to product improvement use; 'privacy' = inference-only.
  // Optional here so reads are safe before the column exists in the DB.
  data_consent?: 'improve' | 'privacy' | null;
  voice_preference?: 'daniel' | 'aria' | null;
  voice_speed?: 'slow' | 'default' | 'fast' | null;
  // R20 — when 1, the open call becomes a warm gratitude check-in instead of a briefing.
  gratitude_mode?: number;
  // S10 — per-user kill switch for trade-alert outbound calls (1 = on, default). Optional so reads
  // are safe before the column exists in an older DB.
  trade_alerts_enabled?: number;
  // R22 — call language: 'en' (default) or 'yue' (Cantonese).
  language?: string;
  // R21 — optional themed daily quote at the top of the gratitude call.
  gratitude_quote_enabled?: number;
  gratitude_quote_theme?: string;
  // R33 — per-user working hours as JSON {start,end,days[]} (see getWorkSchedule).
  work_schedule?: string | null;
}

// The timezone EDG3 should treat the user as currently in: a travel override if set,
// otherwise their home timezone. Use this anywhere a call/briefing needs "the user's timezone".
export function effectiveTimezone(user: { current_timezone?: string | null; timezone?: string | null; phone_number?: string | null }): string {
  // Validate each candidate — a stale/garbage current_timezone must never crash a call.
  if (isValidTimeZone(user.current_timezone)) return user.current_timezone!;
  if (isValidTimeZone(user.timezone)) return user.timezone!;
  // No stored timezone — infer from the phone number's NANP area code rather than silently
  // defaulting to Pacific. A user who connects via a Vapi call before ever opening the dashboard
  // would otherwise be greeted/scheduled in the wrong zone (an Eastern 7:37 PM read as LA 4:37 PM
  // → "Good afternoon" at night). Browser auto-detect (Core) is the precise fix; this is the net.
  const fromPhone = timezoneFromPhone(user.phone_number);
  if (fromPhone) return fromPhone;
  return 'America/Los_Angeles';
}

// R33 — per-user working hours, stored as JSON in users.work_schedule. Returns the parsed
// schedule, falling back to the 9am–6pm Mon–Fri default on missing/corrupt JSON (never throws).
export function getWorkSchedule(user: { work_schedule?: string | null }): { start: number; end: number; days: number[] } {
  try {
    return user.work_schedule ? JSON.parse(user.work_schedule) : { start: 9, end: 18, days: [1, 2, 3, 4, 5] };
  } catch {
    return { start: 9, end: 18, days: [1, 2, 3, 4, 5] };
  }
}

export interface Priority {
  id: number;
  user_id: number;
  text: string;
  week_of: string;
  rank: number;
  energy_cost?: 'high' | 'medium' | 'low' | null;
  created_at: string;
}

export interface EnergyLog {
  id: number;
  user_id: number;
  date: string;
  level: 'red' | 'yellow' | 'green';
  source: 'whoop' | 'manual' | 'override';
  created_at: string;
}

export interface Memory {
  id: number;
  user_id: number;
  type: string;
  content: string;
  metadata: string | null;
  created_at: string;
}

export interface Briefing {
  id: number;
  user_id: number;
  content: string;
  vapi_call_id: string | null;
  status: string;
  scheduled_for: string;
  transcript: string | null;
  user_response: string | null;
  retry_attempted: number;
  calendar_actions: string | null;
  edge_promises: string | null;
  tool_actions: string | null;
  error_code: string | null;
  is_open_call?: number;
  is_inbound?: number;
  is_journal?: number;
  audio_url?: string | null;
  // Edg3 Game — 1 when this row is a game call (routed to lib/game, not the memory pipeline).
  is_game?: number;
  created_at: string;
}

export interface Task {
  id: number;
  user_id: number;
  text: string;
  completed: number;
  completed_at: string | null;
  source: string;
  date: string;
  created_at: string;
}

export interface CalendarToken {
  id: number;
  user_id: number;
  access_token: string;
  refresh_token: string | null;
  expiry: string | null;
  scope: string | null;
  email: string | null;
  updated_at: string;
}

export interface GmailDraftLog {
  id: number;
  user_id: number;
  recipient: string | null;
  subject: string | null;
  draft_id: string;
  created_at: number;
}

export interface Fact {
  id: number;
  user_id: number;
  category: 'person' | 'project' | 'goal' | 'preference' | 'fact' | 'pattern' | 'commitment' | 'weekly_summary' | 'lifetime_profile' | 'user_note';
  statement: string;
  entity: string | null;
  learned_at: string;
  confidence: 'high' | 'low';
  source_briefing_id: number | null;
  source?: string | null;
  // Bi-temporal columns (Graphiti model): valid_from = when fact became true; valid_until = when retired (null = current).
  // Retired facts are never hard-deleted — they feed pattern detection and historical queries.
  // Optional in the TS type because existing test fixtures predate the columns; DB always populates both.
  valid_from?: string | null;
  valid_until?: string | null;
  // Confidence decay (Round 6 T2): starts at 1.0, decays weekly by category tier.
  // Below 0.3 = unverified, surfaced for reconfirmation. Optional: DB always populates; tests predate columns.
  confidence_score?: number;
  last_confirmed_at?: string | null;
  // M4-6 — Memory Ranking Engine: how many times this fact has been injected into a call/briefing
  // context. Frequently-surfaced facts rank higher over time. Optional: tests predate the column.
  reference_count?: number;
}

// Whoop OAuth tokens. access_token + refresh_token are health-data PII → encrypted.
export interface WhoopToken {
  id: number;
  user_id: number;
  access_token: string;
  refresh_token: string;
  expires_at: number;
  scope: string | null;
  updated_at: string;
}

export interface EnergyLog {
  id: number;
  user_id: number;
  date: string;
  level: 'red' | 'yellow' | 'green';
  source: 'whoop' | 'manual' | 'override';
  created_at: string;
}

export const whoopQueries = {
  upsert: (userId: number, accessToken: string, refreshToken: string, expiresAt: number, scope?: string | null) => {
    return getDb().prepare(`
      INSERT INTO whoop_tokens (user_id, access_token, refresh_token, expires_at, scope, updated_at)
      VALUES (?, ?, ?, ?, ?, datetime('now'))
      ON CONFLICT(user_id) DO UPDATE SET
        access_token  = excluded.access_token,
        refresh_token = excluded.refresh_token,
        expires_at    = excluded.expires_at,
        scope         = COALESCE(excluded.scope, whoop_tokens.scope),
        updated_at    = excluded.updated_at
    `).run(userId, encryptField(accessToken), encryptField(refreshToken), expiresAt, scope ?? null);
  },
  get: (userId: number): WhoopToken | undefined => {
    const row = getDb().prepare('SELECT * FROM whoop_tokens WHERE user_id = ?').get(userId) as WhoopToken | undefined;
    if (!row) return undefined;
    row.access_token  = decryptField(row.access_token);
    row.refresh_token = decryptField(row.refresh_token);
    return row;
  },
  delete: (userId: number) => {
    return getDb().prepare('DELETE FROM whoop_tokens WHERE user_id = ?').run(userId);
  },
};

// Decrypt a raw DB row so statement is plaintext. Non-encrypted (legacy) values pass through.
function decryptFactRow(r: Fact): Fact {
  return { ...r, statement: safeDecryptField(r.statement, 'fact.statement') };
}

// Snapshot a fact's current value to fact_history before retirement or user edit.
// Copies the raw (encrypted) statement byte-for-byte — no re-encryption.
function snapshotFactToHistory(factId: number, userId: number, reason: string): void {
  try {
    const db = getDb();
    const row = db.prepare(
      'SELECT statement, entity, category FROM facts WHERE id=? AND user_id=?'
    ).get(factId, userId) as { statement: string; entity: string | null; category: string } | undefined;
    if (!row) return;
    db.prepare(
      'INSERT INTO fact_history (fact_id, user_id, statement, entity, category, reason) VALUES (?,?,?,?,?,?)'
    ).run(factId, userId, row.statement, row.entity ?? null, row.category, reason);
  } catch { /* non-fatal — fact_history is audit-only */ }
}

export const factQueries = {
  // Active facts only by default. Pass includeRetired:true to include history (e.g. pattern detection).
  getAll: (userId: number, opts?: { includeRetired?: boolean }): Fact[] => {
    const sql = opts?.includeRetired
      ? 'SELECT * FROM facts WHERE user_id = ? ORDER BY category, learned_at DESC'
      : 'SELECT * FROM facts WHERE user_id = ? AND valid_until IS NULL ORDER BY category, learned_at DESC';
    return (getDb().prepare(sql).all(userId) as Fact[]).map(decryptFactRow);
  },

  // Returns ALL facts including retired ones — for historical pattern analysis (T4).
  getAllIncludingRetired: (userId: number): Fact[] => {
    return (getDb().prepare(
      'SELECT * FROM facts WHERE user_id = ? ORDER BY category, learned_at ASC'
    ).all(userId) as Fact[]).map(decryptFactRow);
  },

  // Retire a fact bi-temporally (sets valid_until = now). Preserves history — never hard-deletes.
  // Guarded with `AND valid_until IS NULL` so a second call never overwrites the original retire timestamp.
  retire: (userId: number, id: number): void => {
    snapshotFactToHistory(id, userId, 'retired');
    getDb().prepare(
      "UPDATE facts SET valid_until=datetime('now') WHERE id=? AND user_id=? AND valid_until IS NULL"
    ).run(id, userId);
  },

  // Upsert: dedupe by (category, entity) when entity present; by (category, first-80-chars-statement) otherwise.
  // Conflict detection only considers ACTIVE facts (valid_until IS NULL) — retired history is ignored.
  // statement is encrypted at rest; no-entity dedup compares decrypted values in app (SQL SUBSTR
  // cannot match ciphertext).
  // Bi-temporal: on conflict with a low-confidence existing fact, RETIRE old + INSERT new.
  // High-confidence facts (user-corrected) are never overwritten by extraction.
  upsertFact: (
    userId: number,
    category: string,
    statement: string,
    entity?: string | null,
    confidence: 'high' | 'low' = 'high',
    sourceBriefingId?: number | null,
  ): void => {
    const db = getDb();
    let existingId: number | undefined;
    let existingStatement: string | undefined;

    let existingConfidence: 'high' | 'low' | undefined;
    if (entity) {
      const row = db.prepare(
        'SELECT id, statement, confidence FROM facts WHERE user_id=? AND category=? AND LOWER(entity)=LOWER(?) AND valid_until IS NULL'
      ).get(userId, category, entity) as { id: number; statement: string; confidence: 'high' | 'low' } | undefined;
      if (row) { existingId = row.id; existingStatement = safeDecryptField(row.statement, 'fact.statement'); existingConfidence = row.confidence; }
    } else {
      const cands = db.prepare(
        'SELECT id, statement, confidence FROM facts WHERE user_id=? AND category=? AND entity IS NULL AND valid_until IS NULL'
      ).all(userId, category) as Array<{ id: number; statement: string; confidence: 'high' | 'low' }>;
      const match = cands.find(
        r => safeDecryptField(r.statement, 'fact.statement').toLowerCase().slice(0, 80) === statement.toLowerCase().slice(0, 80)
      );
      if (match) { existingId = match.id; existingStatement = safeDecryptField(match.statement, 'fact.statement'); existingConfidence = match.confidence; }
    }

    if (existingId !== undefined) {
      const sameStatement = existingStatement!.toLowerCase() === statement.toLowerCase();
      if (existingConfidence === 'high') {
        // R29 — universally cumulative memory. A DIFFERING new HIGH-confidence assertion genuinely
        // adds information, so it must ENRICH the fact, never be discarded. db.ts is synchronous (no
        // Haiku here), so merge by smart concatenation; the async callers (rememberPreference,
        // post-call extraction) already do the Haiku-quality merge before they reach this path.
        const newContained = existingStatement!.toLowerCase().includes(statement.toLowerCase());
        if (confidence === 'high' && !sameStatement && !newContained) {
          const merged = `${existingStatement} ${statement}`.trim().slice(0, 500);
          snapshotFactToHistory(existingId, userId, 'enrich-merge');
          // Bump last_confirmed_at (freshness), NOT learned_at: learned_at is the "when Edge first
          // learned this" date shown to the user, so enriching a known fact mid-call must not make it
          // resurface as "learned today". (edge-call-feedback: re-mentioned memories looked brand-new.)
          db.prepare("UPDATE facts SET statement=?, last_confirmed_at=datetime('now') WHERE id=? AND user_id=?")
            .run(encryptField(merged), existingId, userId);
          return;
        }
        // Otherwise — same statement, already-contained, or a LOW-confidence re-extraction (which has
        // nothing authoritative to add) — keep the user-corrected fact intact and just refresh
        // freshness (last_confirmed_at) so it doesn't drift toward "stale". learned_at is preserved.
        if (sameStatement) db.prepare("UPDATE facts SET last_confirmed_at=datetime('now') WHERE id=? AND user_id=?").run(existingId, userId);
        return;
      }
      if (!sameStatement) {
        // Bi-temporal: snapshot then retire the old fact and insert the updated one.
        snapshotFactToHistory(existingId, userId, 'extraction-update');
        db.prepare("UPDATE facts SET valid_until=datetime('now') WHERE id=? AND user_id=?")
          .run(existingId, userId);
        const info = db.prepare(
          "INSERT INTO facts (user_id, category, statement, entity, confidence, source_briefing_id, valid_from) VALUES (?,?,?,?,?,?,datetime('now'))"
        ).run(userId, category, encryptField(statement), entity ?? null, confidence, sourceBriefingId ?? null);
        // M4-3b: log the new fact creation to fact_history.
        snapshotFactToHistory(Number((info as { lastInsertRowid: number | bigint }).lastInsertRowid), userId, 'created');
      } else {
        // Same statement, low confidence: just refresh freshness (last_confirmed_at, not learned_at).
        db.prepare("UPDATE facts SET last_confirmed_at=datetime('now') WHERE id=? AND user_id=?").run(existingId, userId);
      }
    } else {
      const info = db.prepare(
        "INSERT INTO facts (user_id, category, statement, entity, confidence, source_briefing_id, valid_from) VALUES (?,?,?,?,?,?,datetime('now'))"
      ).run(userId, category, encryptField(statement), entity ?? null, confidence, sourceBriefingId ?? null);
      // M4-3b: log the new fact creation to fact_history.
      snapshotFactToHistory(Number((info as { lastInsertRowid: number | bigint }).lastInsertRowid), userId, 'created');
    }
  },

  // Active facts only by default. Pass includeRetired:true to include history (e.g. pattern detection).
  getByCategory: (userId: number, category: string, opts?: { includeRetired?: boolean }): Fact[] => {
    const sql = opts?.includeRetired
      ? 'SELECT * FROM facts WHERE user_id=? AND category=? ORDER BY learned_at DESC'
      : 'SELECT * FROM facts WHERE user_id=? AND category=? AND valid_until IS NULL ORDER BY learned_at DESC';
    return (getDb().prepare(sql).all(userId, category) as Fact[]).map(decryptFactRow);
  },

  updateFact: (userId: number, id: number, statement: string, entity: string | null): void => {
    snapshotFactToHistory(id, userId, 'user-edit');
    // User-initiated edits always clear the ⚠ verify flag (confidence → 'high').
    getDb().prepare(
      "UPDATE facts SET statement=?, entity=?, confidence='high', learned_at=datetime('now') WHERE id=? AND user_id=?"
    ).run(encryptField(statement), entity, id, userId);
  },

  // C10 — flag an address fact whose geocode lookup failed. System action (not a user edit):
  // rewrites the statement (caller appends " [address unverified]") and downgrades confidence to
  // 'low' so the dashboard surfaces a ⚠ "please verify" badge. Never auto-corrects the address.
  flagAddressUnverified: (userId: number, id: number, statement: string): void => {
    getDb().prepare(
      "UPDATE facts SET statement=?, confidence='low' WHERE id=? AND user_id=?"
    ).run(encryptField(statement), id, userId);
  },

  // R25 T6 — re-anchor a fact's learn date to the original (oldest) when a re-stated goal merges
  // into it, so the "learned MMM d" provenance stamp doesn't jump forward to today.
  updateLearnedAt: (userId: number, id: number, learnedAt: string): void => {
    getDb().prepare(
      'UPDATE facts SET learned_at = ? WHERE id = ? AND user_id = ?'
    ).run(learnedAt, id, userId);
  },

  // M4-6 — Memory Ranking Engine: bump a fact's reference count when it's surfaced into a context
  // pack / call memory block. Fire-and-forget; frequently-surfaced facts rank higher over time.
  incrementReferenceCount: (userId: number, id: number): void => {
    try {
      getDb().prepare('UPDATE facts SET reference_count = reference_count + 1 WHERE id = ? AND user_id = ?').run(id, userId);
    } catch { /* non-fatal — ranking signal only */ }
  },

  getById: (userId: number, id: number): Fact | undefined => {
    const row = getDb().prepare(
      'SELECT * FROM facts WHERE id = ? AND user_id = ?'
    ).get(id, userId) as Fact | undefined;
    return row ? decryptFactRow(row) : undefined;
  },

  deleteFact: (userId: number, id: number): void => {
    getDb().prepare('DELETE FROM facts WHERE id=? AND user_id=?').run(id, userId);
  },

  // Replace all source='priority-sync' facts for a user with the current priority texts.
  syncPriorityFacts: (userId: number, priorityTexts: string[]): void => {
    const db = getDb();
    db.prepare("DELETE FROM facts WHERE user_id=? AND source='priority-sync'").run(userId);
    for (const text of priorityTexts) {
      db.prepare(
        "INSERT INTO facts (user_id, category, statement, entity, confidence, source) VALUES (?,?,?,?,?,?)"
      ).run(userId, 'goal', encryptField(text), null, 'high', 'priority-sync');
    }
  },

  // Reset confidence_score to 1.0 when a fact is reconfirmed (mentioned again or user doesn't correct it).
  // Also upgrades the categorical confidence to 'high' so a once-garbled ('low') fact the user has
  // now verified stops re-triggering reconfirmation every call (Core M4-1). User-scoped; active only.
  confirmFact: (userId: number, factId: number): void => {
    getDb().prepare(
      "UPDATE facts SET confidence_score = 1.0, confidence = 'high', last_confirmed_at = datetime('now') WHERE id = ? AND user_id = ? AND valid_until IS NULL"
    ).run(factId, userId);
  },

  // Decay confidence_score for active facts in the given categories by `amount` (floored at 0.0).
  // Called weekly by the scheduler: volatile categories decay 0.1/week, stable decay 0.02/week.
  decayByCategories: (categories: string[], amount: number): void => {
    if (!categories.length) return;
    const placeholders = categories.map(() => '?').join(', ');
    getDb().prepare(
      `UPDATE facts SET confidence_score = MAX(0.0, confidence_score - ?) WHERE valid_until IS NULL AND category IN (${placeholders})`
    ).run(amount, ...categories);
  },
};

export interface FactHistory {
  id: number;
  fact_id: number;
  user_id: number;
  statement: string;
  entity: string | null;
  category: string;
  retired_at: string;
  reason: string | null;
}

export const factHistoryQueries = {
  getForFact: (factId: number, userId: number): FactHistory[] => {
    return (getDb().prepare(
      'SELECT * FROM fact_history WHERE fact_id=? AND user_id=? ORDER BY retired_at DESC'
    ).all(factId, userId) as FactHistory[]).map(r => ({ ...r, statement: decryptField(r.statement) }));
  },

  getRecentForUser: (userId: number, limit = 20): FactHistory[] => {
    return (getDb().prepare(
      'SELECT * FROM fact_history WHERE user_id=? ORDER BY retired_at DESC LIMIT ?'
    ).all(userId, limit) as FactHistory[]).map(r => ({ ...r, statement: decryptField(r.statement) }));
  },

  // M4-3b: Restore a historical fact version. Retires the currently active fact with the same
  // fact_id and re-inserts the historical statement as a new active fact (confidence='high').
  rollbackFact: (userId: number, historyId: number): void => {
    const db = getDb();
    // Raw query — statement is still encrypted at rest (same format as facts.statement).
    const hist = db.prepare(
      'SELECT * FROM fact_history WHERE id=? AND user_id=?'
    ).get(historyId, userId) as FactHistory | undefined;
    if (!hist) return;

    // Retire the currently active fact that shares this fact_id, if any.
    const active = db.prepare(
      'SELECT id FROM facts WHERE id=? AND user_id=? AND valid_until IS NULL'
    ).get(hist.fact_id, userId) as { id: number } | undefined;
    if (active) {
      snapshotFactToHistory(active.id, userId, 'retired');
      db.prepare("UPDATE facts SET valid_until=datetime('now') WHERE id=? AND user_id=?").run(active.id, userId);
    }

    // Re-insert historical version (statement already encrypted — no re-encryption needed).
    const info = db.prepare(
      "INSERT INTO facts (user_id, category, statement, entity, confidence, valid_from) VALUES (?,?,?,?,?,datetime('now'))"
    ).run(userId, hist.category, hist.statement, hist.entity ?? null, 'high');
    snapshotFactToHistory(Number((info as { lastInsertRowid: number | bigint }).lastInsertRowid), userId, 'created');
  },

  // M4-3b UI: bulk fetch most-recent activity timestamp per fact_id for a user.
  // Returns a map of fact_id → latest retired_at string. Single query.
  getLatestTimestamps: (userId: number): Record<number, string> => {
    const rows = getDb().prepare(
      'SELECT fact_id, MAX(retired_at) as latest FROM fact_history WHERE user_id=? GROUP BY fact_id'
    ).all(userId) as { fact_id: number; latest: string }[];
    return Object.fromEntries(rows.map(r => [r.fact_id, r.latest]));
  },
};

export interface FocusMilestone {
  id: number;
  user_id: number;
  priority_id: number;
  title: string;
  done: number;
  sort_order: number;
  created_at: string;
  completed_at: string | null;
}

function decryptFocusMilestoneRow(r: FocusMilestone): FocusMilestone {
  return { ...r, title: decryptField(r.title) };
}

export const focusMilestoneQueries = {
  // All milestones for a user, grouped by focus area then sort order.
  listForUser: (userId: number): FocusMilestone[] => {
    return (getDb().prepare(
      'SELECT * FROM focus_milestones WHERE user_id = ? ORDER BY priority_id, sort_order, id'
    ).all(userId) as FocusMilestone[]).map(decryptFocusMilestoneRow);
  },
  // Milestones for a single focus area, ordered for display.
  listForPriority: (userId: number, priorityId: number): FocusMilestone[] => {
    return (getDb().prepare(
      'SELECT * FROM focus_milestones WHERE user_id = ? AND priority_id = ? ORDER BY sort_order, id'
    ).all(userId, priorityId) as FocusMilestone[]).map(decryptFocusMilestoneRow);
  },
  create: (userId: number, priorityId: number, title: string) => {
    return getDb().prepare(
      'INSERT INTO focus_milestones (user_id, priority_id, title) VALUES (?, ?, ?)'
    ).run(userId, priorityId, encryptField(title));
  },
  markDone: (id: number, userId: number) => {
    return getDb().prepare(
      "UPDATE focus_milestones SET done = 1, completed_at = datetime('now') WHERE id = ? AND user_id = ?"
    ).run(id, userId);
  },
  markUndone: (id: number, userId: number) => {
    return getDb().prepare(
      'UPDATE focus_milestones SET done = 0, completed_at = NULL WHERE id = ? AND user_id = ?'
    ).run(id, userId);
  },
  remove: (id: number, userId: number) => {
    return getDb().prepare(
      'DELETE FROM focus_milestones WHERE id = ? AND user_id = ?'
    ).run(id, userId);
  },

  updateTitle: (id: number, userId: number, title: string) => {
    return getDb().prepare(
      'UPDATE focus_milestones SET title = ? WHERE id = ? AND user_id = ?'
    ).run(title, id, userId);
  },
};

// Nightly pre-warmed briefing context. One row per user per day; upserted on regeneration.
// context_pack is AES-256-GCM encrypted (contains memory content). Pruned after 7 days.
export const briefingContextPackQueries = {
  upsert: (userId: number, packDate: string, contextPack: string): void => {
    getDb().prepare(
      `INSERT INTO briefing_context_packs (user_id, pack_date, context_pack)
       VALUES (?, ?, ?)
       ON CONFLICT(user_id, pack_date) DO UPDATE SET
         context_pack = excluded.context_pack,
         generated_at = datetime('now')`
    ).run(userId, packDate, encryptField(contextPack));
  },

  get: (userId: number, packDate: string): string | null => {
    const row = getDb().prepare(
      'SELECT context_pack FROM briefing_context_packs WHERE user_id = ? AND pack_date = ?'
    ).get(userId, packDate) as { context_pack: string } | undefined;
    if (!row) return null;
    return safeDecryptField(row.context_pack, 'briefing_context_packs.context_pack');
  },

  prune: (): void => {
    getDb().prepare(
      "DELETE FROM briefing_context_packs WHERE generated_at < datetime('now', '-7 days')"
    ).run();
  },
};

export interface PeopleProfile {
  id: number;
  user_id: number;
  canonical_name: string;
  email: string | null;
  interaction_count: number;
  last_interaction: string | null;    // ISO date
  upcoming_interaction: string | null; // ISO date
  updated_at: string;
}

export const peopleProfileQueries = {
  listForUser: (userId: number): PeopleProfile[] => {
    return getDb().prepare(
      'SELECT * FROM people_profiles WHERE user_id = ? ORDER BY interaction_count DESC, last_interaction DESC'
    ).all(userId) as PeopleProfile[];
  },
  getByName: (userId: number, canonicalName: string): PeopleProfile | undefined => {
    return getDb().prepare(
      'SELECT * FROM people_profiles WHERE user_id = ? AND LOWER(canonical_name) = LOWER(?)'
    ).get(userId, canonicalName) as PeopleProfile | undefined;
  },
  upsert: (
    userId: number,
    canonicalName: string,
    email: string | null,
    interactionCount: number,
    lastInteraction: string | null,
    upcomingInteraction: string | null,
  ) => {
    return getDb().prepare(`
      INSERT INTO people_profiles (user_id, canonical_name, email, interaction_count, last_interaction, upcoming_interaction, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
      ON CONFLICT(user_id, canonical_name) DO UPDATE SET
        email = excluded.email,
        interaction_count = excluded.interaction_count,
        last_interaction = excluded.last_interaction,
        upcoming_interaction = excluded.upcoming_interaction,
        updated_at = datetime('now')
    `).run(userId, canonicalName, email, interactionCount, lastInteraction, upcomingInteraction);
  },
};

// Social mental models (M4-4) — a structured per-person model, distinct from raw person facts.
// PII fields encrypted at rest. Kept in sync by sleep-time consolidation; read by the briefing
// builder when a person appears on the calendar.
export interface PeopleModel {
  id: number;
  user_id: number;
  person_name: string;
  goals: string | null;
  communication_style: string | null;
  relationship_state: string | null;
  last_interaction: string | null;
  health_score: number;
  updated_at: string;
}

export interface PeopleModelFields {
  goals?: string | null;
  communicationStyle?: string | null;
  relationshipState?: string | null;
  lastInteraction?: string | null;
  healthScore?: number;
}

// Round 8 (M4-4) — social mental models. goals/communication_style/relationship_state/
// last_interaction encrypted at rest (PII about third parties); person_name is the plaintext
// UNIQUE key. Core (Darren) writes via the social-model pipeline; Edge reads on calls.
function decryptPeopleModelRow(row: PeopleModel): PeopleModel {
  row.goals = safeDecryptNullable(row.goals, 'people_models.goals');
  row.communication_style = safeDecryptNullable(row.communication_style, 'people_models.communication_style');
  row.relationship_state = safeDecryptNullable(row.relationship_state, 'people_models.relationship_state');
  row.last_interaction = safeDecryptNullable(row.last_interaction, 'people_models.last_interaction');
  return row;
}

export const peopleModelQueries = {
  // UPDATE-or-INSERT by (user_id, person_name). Only the provided fields are written; omitted
  // fields are preserved (COALESCE) so partial updates don't clobber prior knowledge.
  upsert: (userId: number, personName: string, fields: PeopleModelFields = {}): void => {
    const healthScore = fields.healthScore ?? null;
    getDb().prepare(`
      INSERT INTO people_models (user_id, person_name, goals, communication_style, relationship_state, last_interaction, health_score, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, COALESCE(?, 1.0), datetime('now'))
      ON CONFLICT(user_id, person_name) DO UPDATE SET
        goals               = COALESCE(excluded.goals, people_models.goals),
        communication_style = COALESCE(excluded.communication_style, people_models.communication_style),
        relationship_state  = COALESCE(excluded.relationship_state, people_models.relationship_state),
        last_interaction    = COALESCE(excluded.last_interaction, people_models.last_interaction),
        -- reference the raw bind param (NOT excluded, which carries the VALUES default 1.0),
        -- so an omitted health_score preserves the prior value on update.
        health_score        = COALESCE(?, people_models.health_score),
        updated_at          = datetime('now')
    `).run(
      userId,
      personName,
      encryptNullable(fields.goals ?? null),
      encryptNullable(fields.communicationStyle ?? null),
      encryptNullable(fields.relationshipState ?? null),
      encryptNullable(fields.lastInteraction ?? null),
      healthScore,
      healthScore,
    );
  },
  getForUser: (userId: number, personName: string): PeopleModel | undefined => {
    const row = getDb().prepare(
      'SELECT * FROM people_models WHERE user_id = ? AND person_name = ?'
    ).get(userId, personName) as PeopleModel | undefined;
    return row ? decryptPeopleModelRow(row) : undefined;
  },
  listForUser: (userId: number): PeopleModel[] => {
    const rows = getDb().prepare(
      'SELECT * FROM people_models WHERE user_id = ? ORDER BY updated_at DESC'
    ).all(userId) as PeopleModel[];
    return rows.map(decryptPeopleModelRow);
  },
  deleteForUser: (userId: number, personName: string): void => {
    getDb().prepare('DELETE FROM people_models WHERE user_id = ? AND person_name = ?').run(userId, personName);
  },
};

// Pattern cache queries — one row per user, refreshed on each briefing.
// patterns column is encrypted at rest (behavioral PII — peak/trough patterns, calendar habits).
export const patternCacheQueries = {
  get: (userId: number): string | null => {
    const row = getDb().prepare('SELECT patterns FROM pattern_cache WHERE user_id = ?').get(userId) as { patterns: string } | undefined;
    return row ? safeDecryptField(row.patterns, 'pattern_cache.patterns') : null;
  },
  upsert: (userId: number, patternsJson: string) => {
    getDb().prepare(`
      INSERT INTO pattern_cache (user_id, patterns, computed_at)
      VALUES (?, ?, datetime('now'))
      ON CONFLICT(user_id) DO UPDATE SET patterns = excluded.patterns, computed_at = datetime('now')
    `).run(userId, encryptField(patternsJson));
  },
};

export interface CalendarScore {
  id: number;
  user_id: number;
  date: string;
  focus_score: number;
  energy_score: number;
  edge_score: number | null;
  focus_drivers: string | null;
  energy_drivers: string | null;
  created_at: string;
}

export const calendarScoreQueries = {
  upsert: (
    userId: number,
    date: string,
    scores: { edgeScore: number; focusScore: number; energyScore: number; focusDrivers: string[]; energyDrivers: string[] }
  ): void => {
    getDb().prepare(`
      INSERT INTO calendar_scores (user_id, date, edge_score, focus_score, energy_score, focus_drivers, energy_drivers)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id, date) DO UPDATE SET
        edge_score     = excluded.edge_score,
        focus_score    = excluded.focus_score,
        energy_score   = excluded.energy_score,
        focus_drivers  = excluded.focus_drivers,
        energy_drivers = excluded.energy_drivers,
        created_at     = datetime('now')
    `).run(
      userId, date,
      scores.edgeScore, scores.focusScore, scores.energyScore,
      JSON.stringify(scores.focusDrivers),
      JSON.stringify(scores.energyDrivers),
    );
  },

  getRange: (userId: number, fromDate: string, toDate: string): CalendarScore[] => {
    return getDb().prepare(
      'SELECT * FROM calendar_scores WHERE user_id = ? AND date >= ? AND date <= ? ORDER BY date ASC'
    ).all(userId, fromDate, toDate) as CalendarScore[];
  },

  getLatest: (userId: number): CalendarScore | undefined => {
    return getDb().prepare(
      'SELECT * FROM calendar_scores WHERE user_id = ? ORDER BY date DESC LIMIT 1'
    ).get(userId) as CalendarScore | undefined;
  },

  getPrior: (userId: number, beforeDate: string): CalendarScore | undefined => {
    return getDb().prepare(
      'SELECT * FROM calendar_scores WHERE user_id = ? AND date < ? ORDER BY date DESC LIMIT 1'
    ).get(userId, beforeDate) as CalendarScore | undefined;
  },
};

export interface EnergyProfile {
  user_id: number;
  peak_start: number;
  peak_end: number;
  trough_start: number;
  trough_end: number;
  updated_at: string;
}

export const energyProfileQueries = {
  get: (userId: number): EnergyProfile | undefined => {
    return getDb().prepare(
      'SELECT * FROM energy_profile WHERE user_id = ?'
    ).get(userId) as EnergyProfile | undefined;
  },

  upsert: (userId: number, profile: { peakStart: number; peakEnd: number; troughStart: number; troughEnd: number }): void => {
    getDb().prepare(`
      INSERT INTO energy_profile (user_id, peak_start, peak_end, trough_start, trough_end)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET
        peak_start   = excluded.peak_start,
        peak_end     = excluded.peak_end,
        trough_start = excluded.trough_start,
        trough_end   = excluded.trough_end,
        updated_at   = datetime('now')
    `).run(userId, profile.peakStart, profile.peakEnd, profile.troughStart, profile.troughEnd);
  },
};

export interface EventEnergyTag {
  id: number;
  user_id: number;
  google_event_id: string;
  type: string;
  demand: 'high' | 'med' | 'low';
  title_hash: string;
  tagged_at: string;
}

export const eventEnergyTagQueries = {
  get: (userId: number, eventId: string): EventEnergyTag | undefined => {
    return getDb().prepare(
      'SELECT * FROM event_energy_tags WHERE user_id = ? AND google_event_id = ?'
    ).get(userId, eventId) as EventEnergyTag | undefined;
  },

  upsert: (
    userId: number,
    eventId: string,
    tag: { type: string; demand: 'high' | 'med' | 'low'; titleHash: string }
  ): void => {
    getDb().prepare(`
      INSERT INTO event_energy_tags (user_id, google_event_id, type, demand, title_hash)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(user_id, google_event_id) DO UPDATE SET
        type       = excluded.type,
        demand     = excluded.demand,
        title_hash = excluded.title_hash,
        tagged_at  = datetime('now')
    `).run(userId, eventId, tag.type, tag.demand, tag.titleHash);
  },

  getMany: (userId: number, eventIds: string[]): EventEnergyTag[] => {
    if (eventIds.length === 0) return [];
    const placeholders = eventIds.map(() => '?').join(', ');
    return getDb().prepare(
      `SELECT * FROM event_energy_tags WHERE user_id = ? AND google_event_id IN (${placeholders})`
    ).all(userId, ...eventIds) as EventEnergyTag[];
  },
};

// ── Daily focus ───────────────────────────────────────────────────────────────
export interface DailyFocusRecord {
  id: number;
  user_id: number;
  date: string;              // YYYY-MM-DD in user's local timezone
  focus_areas: string;       // JSON: FocusArea[]
  generated_at: string;
  confirmed: number;         // 0 | 1
  dismissed_titles: string;  // JSON: string[]
}

export const dailyFocusQueries = {
  upsert: (userId: number, date: string, areasJson: string, generatedAt: string): void => {
    getDb().prepare(`
      INSERT INTO daily_focus (user_id, date, focus_areas, generated_at, confirmed)
      VALUES (?, ?, ?, ?, 0)
      ON CONFLICT(user_id, date) DO UPDATE SET
        focus_areas  = excluded.focus_areas,
        generated_at = excluded.generated_at,
        confirmed    = 0
    `).run(userId, date, encryptField(areasJson), generatedAt);
  },

  getToday: (userId: number, date: string): DailyFocusRecord | null => {
    const row = (getDb().prepare(
      `SELECT * FROM daily_focus WHERE user_id = ? AND date = ?`
    ).get(userId, date) ?? null) as DailyFocusRecord | null;
    if (!row) return null;
    return { ...row, focus_areas: decryptField(row.focus_areas) };
  },

  confirm: (userId: number, date: string): void => {
    getDb().prepare(
      `UPDATE daily_focus SET confirmed = 1 WHERE user_id = ? AND date = ?`
    ).run(userId, date);
  },

  // Overwrite focus_areas for a day WITHOUT touching `confirmed` (unlike upsert, which resets it).
  // Used by the complete/dismiss routes to piggyback per-item state (completed) + replacements into
  // the existing JSON. Structural param type avoids a circular import of FocusArea from lib/.
  updateAreas: (userId: number, date: string, areas: Array<{ title: string; rationale: string; confidence: string; anchor?: string; completed?: boolean }>): void => {
    getDb().prepare(
      `UPDATE daily_focus SET focus_areas = ? WHERE user_id = ? AND date = ?`
    ).run(encryptField(JSON.stringify(areas)), userId, date);
  },

  addDismissed: (userId: number, date: string, title: string): void => {
    const db = getDb();
    const row = db.prepare(
      `SELECT dismissed_titles FROM daily_focus WHERE user_id = ? AND date = ?`
    ).get(userId, date) as { dismissed_titles: string } | undefined;
    const current: string[] = row ? (() => { try { return JSON.parse(row.dismissed_titles); } catch { return []; } })() : [];
    if (!current.includes(title)) current.push(title);
    db.prepare(
      `UPDATE daily_focus SET dismissed_titles = ? WHERE user_id = ? AND date = ?`
    ).run(JSON.stringify(current), userId, date);
  },

  getRecentDismissed: (userId: number, daysBack = 7): string[] => {
    const cutoff = new Date(Date.now() - daysBack * 86_400_000).toISOString().slice(0, 10);
    const rows = getDb().prepare(
      `SELECT dismissed_titles FROM daily_focus WHERE user_id = ? AND date >= ?`
    ).all(userId, cutoff) as Array<{ dismissed_titles: string }>;
    const all: string[] = [];
    for (const r of rows) {
      try { all.push(...JSON.parse(r.dismissed_titles)); } catch { /* skip */ }
    }
    return [...new Set(all)];
  },
};

export interface CalendarPlanExecution {
  id: number;
  user_id: number;
  plan_id: string;
  status: 'applied' | 'reverted';
  mutation_count: number;
  applied_at: string;
  reverted_at: string | null;
}

// Idempotency + lifecycle tracking for applyCalendarPlan (hero loop).
// Core generates a UUID plan_id before the apply call, checks get() first,
// then calls markApplied() after all mutations succeed. On undo, undoPlan()
// in lib/undo.ts calls markReverted() here.
// ── Open loops / commitment tracking ──────────────────────────────────────────
// description is encrypted at rest (email-derived PII). Retention: resolved/dismissed
// rows auto-pruned after 30 days via prune() (called by the extraction job).

export type OpenLoopType   = 'commitment_made' | 'awaiting_you' | 'deadline';
export type OpenLoopSource = 'email' | 'call' | 'calendar';
export type OpenLoopStatus = 'open' | 'done' | 'dismissed';

export interface OpenLoop {
  id:           number;
  userId:       number;
  description:  string;       // decrypted
  type:         OpenLoopType;
  source:       OpenLoopSource;
  dueDate:      string | null;
  status:       OpenLoopStatus;
  createdAt:    string;
  resolvedAt:   string | null;
  snoozedUntil: string | null; // YYYY-MM-DD: loop hidden from surfaces until this date
}

interface OpenLoopRow {
  id: number; user_id: number; description: string; type: string; source: string;
  due_date: string | null; status: string; created_at: string; resolved_at: string | null;
  snooze_until: string | null;
}

function decryptOpenLoopRow(r: OpenLoopRow): OpenLoop {
  return {
    id:           r.id,
    userId:       r.user_id,
    description:  decryptField(r.description),
    type:         r.type as OpenLoopType,
    source:       r.source as OpenLoopSource,
    dueDate:      r.due_date,
    status:       r.status as OpenLoopStatus,
    createdAt:    r.created_at,
    resolvedAt:   r.resolved_at,
    snoozedUntil: r.snooze_until,
  };
}

export const openLoopQueries = {
  /** List open loops for a user, optionally filtered by status.
   *  Snoozed loops (snooze_until > today) are excluded unless includeSnoozed is true.
   *  Open loops are ordered by due_date (soonest first, nulls last) then created_at. */
  list: (userId: number, status?: OpenLoopStatus, opts: { includeSnoozed?: boolean } = {}): OpenLoop[] => {
    const today = new Date().toISOString().slice(0, 10);
    const snoozeClause = opts.includeSnoozed
      ? ''
      : `AND (snooze_until IS NULL OR snooze_until <= '${today}')`;
    const sql = status
      ? `SELECT * FROM open_loops WHERE user_id = ? AND status = ? ${snoozeClause} ORDER BY due_date ASC NULLS LAST, created_at ASC`
      : `SELECT * FROM open_loops WHERE user_id = ? ${snoozeClause} ORDER BY status ASC, due_date ASC NULLS LAST, created_at ASC`;
    const rows = (status
      ? getDb().prepare(sql).all(userId, status)
      : getDb().prepare(sql).all(userId)) as OpenLoopRow[];
    return rows.map(decryptOpenLoopRow);
  },

  /** Insert a new open loop. description is encrypted at rest. */
  insert: (
    userId: number,
    data: { description: string; type: OpenLoopType; source: OpenLoopSource; due_date?: string | null },
  ): { lastInsertRowid: number } => {
    return getDb().prepare(
      `INSERT INTO open_loops (user_id, description, type, source, due_date) VALUES (?, ?, ?, ?, ?)`
    ).run(userId, encryptField(data.description), data.type, data.source, data.due_date ?? null) as { lastInsertRowid: number };
  },

  /** Mark a loop as resolved (done). Returns true if a row was updated. */
  resolve: (userId: number, id: number): boolean => {
    const res = getDb().prepare(
      `UPDATE open_loops SET status = 'done', resolved_at = datetime('now') WHERE id = ? AND user_id = ? AND status = 'open'`
    ).run(id, userId) as { changes: number };
    return res.changes > 0;
  },

  /** Mark a loop as dismissed. Returns true if a row was updated. */
  dismiss: (userId: number, id: number): boolean => {
    const res = getDb().prepare(
      `UPDATE open_loops SET status = 'dismissed', resolved_at = datetime('now') WHERE id = ? AND user_id = ? AND status = 'open'`
    ).run(id, userId) as { changes: number };
    return res.changes > 0;
  },

  /** Dedup check: true if a similar (first-80-char prefix match) open loop exists. In-memory
   *  comparison so encrypted descriptions are decrypted before comparing. */
  existsSimilar: (userId: number, description: string): boolean => {
    const open = openLoopQueries.list(userId, 'open');
    const prefix = description.trim().toLowerCase().slice(0, 80);
    return open.some(l => l.description.trim().toLowerCase().slice(0, 80) === prefix);
  },

  /** Snooze a loop until a given YYYY-MM-DD date. Loop remains open but is hidden from
   *  briefings and call surfaces until the snooze date passes. User-scoped. */
  snooze: (userId: number, id: number, until: string): void => {
    getDb().prepare(
      `UPDATE open_loops SET snooze_until = ? WHERE id = ? AND user_id = ? AND status = 'open'`
    ).run(until, id, userId);
  },

  /** Clear any active snooze on a loop, making it visible again immediately. */
  unsnooze: (userId: number, id: number): void => {
    getDb().prepare(
      `UPDATE open_loops SET snooze_until = NULL WHERE id = ? AND user_id = ?`
    ).run(id, userId);
  },

  /** Prune done/dismissed loops older than 30 days (retention minimization). Call infrequently. */
  prune: (): void => {
    getDb().prepare(
      `DELETE FROM open_loops WHERE status != 'open' AND resolved_at < datetime('now', '-30 days')`
    ).run();
  },
};

export const supportMessageQueries = {
  insert: (userId: number, type: 'feedback' | 'question' | 'issue', message: string): void => {
    getDb().prepare(
      'INSERT INTO support_messages (user_id, type, message) VALUES (?, ?, ?)'
    ).run(userId, type, encryptField(message));
  },

  /** Admin-only — returns all users' messages. NEVER call from user-facing routes.
   *  Messages are decrypted inline; the DB stores them encrypted at rest. */
  list: (opts: { limit?: number } = {}): Array<{ id: number; userId: number; type: string; message: string; status: string; createdAt: string }> => {
    const limit = opts.limit ?? 100;
    const rows = getDb().prepare(
      'SELECT id, user_id, type, message, status, created_at FROM support_messages ORDER BY created_at DESC LIMIT ?'
    ).all(limit) as Array<{ id: number; user_id: number; type: string; message: string; status: string; created_at: string }>;
    return rows.map(r => ({ id: r.id, userId: r.user_id, type: r.type, message: decryptField(r.message), status: r.status, createdAt: r.created_at }));
  },
};

export const waitlistQueries = {
  // Insert a signup; idempotent on email (duplicate signups are silently ignored).
  // Returns true if a NEW row was created, false if the email already existed.
  add: (email: string, source?: string): boolean => {
    const info = getDb().prepare(
      'INSERT INTO waitlist (email, source) VALUES (?, ?) ON CONFLICT(email) DO NOTHING'
    ).run(email.trim().toLowerCase(), source ?? null);
    return info.changes > 0;
  },

  count: (): number => {
    const row = getDb().prepare('SELECT COUNT(*) AS n FROM waitlist').get() as { n: number };
    return row.n;
  },
};

export const calendarPlanQueries = {
  // Returns the execution record if this plan was already applied (idempotency check).
  get: (userId: number, planId: string): CalendarPlanExecution | undefined => {
    return getDb().prepare(
      'SELECT * FROM calendar_plan_executions WHERE user_id = ? AND plan_id = ?'
    ).get(userId, planId) as CalendarPlanExecution | undefined;
  },

  // Record that a plan was applied. INSERT OR IGNORE: idempotent on double-submit.
  markApplied: (userId: number, planId: string, mutationCount: number): void => {
    getDb().prepare(
      'INSERT OR IGNORE INTO calendar_plan_executions (user_id, plan_id, mutation_count) VALUES (?, ?, ?)'
    ).run(userId, planId, mutationCount);
  },

  // Record that a plan was reverted (called by undoPlan in lib/undo.ts).
  markReverted: (userId: number, planId: string): void => {
    getDb().prepare(
      "UPDATE calendar_plan_executions SET status = 'reverted', reverted_at = datetime('now') WHERE user_id = ? AND plan_id = ?"
    ).run(userId, planId);
  },
};

// ── Episode store (episodic memory tier) ─────────────────────────────────────
// Ground-truth episode records: preserved call/calendar/email events, encrypted
// at rest, user-scoped, consent-gated, retention-bounded.
// topics + commitments are JSON string[] for quick briefing-time recall.
// See specs/episode-store.md for the research rationale and build plan.

export type EpisodeSource = 'call' | 'calendar' | 'email';

export interface Episode {
  id:           number;
  userId:       number;
  source:       EpisodeSource;
  occurredAt:   string;        // ISO datetime
  contentRaw:   string;        // decrypted
  topics:       string[];      // parsed from JSON
  commitments:  string[];      // parsed from JSON
  createdAt:    string;
}

interface EpisodeRow {
  id:          number;
  user_id:     number;
  source:      string;
  occurred_at: string;
  content_raw: string;         // encrypted
  topics:      string | null;
  commitments: string | null;
  created_at:  string;
}

function safeJsonArray(v: string | null): string[] {
  if (!v) return [];
  try { const a = JSON.parse(v); return Array.isArray(a) ? a : []; }
  catch { return []; }
}

function decryptEpisodeRow(r: EpisodeRow): Episode {
  return {
    id:          r.id,
    userId:      r.user_id,
    source:      r.source as EpisodeSource,
    occurredAt:  r.occurred_at,
    contentRaw:  safeDecryptField(r.content_raw, 'episode.content_raw'),
    topics:      safeJsonArray(r.topics),
    commitments: safeJsonArray(r.commitments),
    createdAt:   r.created_at,
  };
}

export const episodeQueries = {
  /** Insert a new episode. Episodes serve the user's OWN experience (recall, pattern detection)
   *  and are stored regardless of data_consent setting. Do NOT gate insertion on isImproveConsented.
   *  Any future improvement/training pipeline that reads episodes MUST check isImproveConsented
   *  at the consumption side. Returns the new episode's row id. */
  insert: (
    userId: number,
    source: EpisodeSource,
    occurredAt: string,
    contentRaw: string,
    topics: string[] = [],
    commitments: string[] = [],
  ): number => {
    const info = getDb().prepare(
      'INSERT INTO episodes (user_id, source, occurred_at, content_raw, topics, commitments) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(userId, source, occurredAt, encryptField(contentRaw), JSON.stringify(topics), JSON.stringify(commitments));
    return Number((info as { lastInsertRowid: number | bigint }).lastInsertRowid);
  },

  /** Most-recent N episodes for a user, newest first.
   *  User-scoped: WHERE user_id = ? enforced at the SQL level. */
  recent: (userId: number, limit = 20): Episode[] => {
    return (getDb().prepare(
      'SELECT * FROM episodes WHERE user_id = ? ORDER BY occurred_at DESC LIMIT ?'
    ).all(userId, limit) as EpisodeRow[]).map(decryptEpisodeRow);
  },

  /** Filtered episode search for a user. All filters are AND-combined; all optional.
   *  Accepts both `topic` (single string) and `topics` (string[]) — topic filtering is
   *  post-SQL (JSON array search); since/unresolvedCommitments filter in SQL. */
  search: (
    userId: number,
    opts: {
      topic?: string;
      topics?: string[];
      since?: string;
      unresolvedCommitments?: boolean;
      limit?: number;
    } = {},
  ): Episode[] => {
    const clauses: string[] = ['user_id = ?'];
    const params: unknown[] = [userId];
    if (opts.since) {
      clauses.push('occurred_at >= ?');
      params.push(opts.since);
    }
    if (opts.unresolvedCommitments) {
      clauses.push("commitments IS NOT NULL AND commitments != '[]'");
    }
    params.push(opts.limit ?? 50);
    const rows = (getDb().prepare(
      `SELECT * FROM episodes WHERE ${clauses.join(' AND ')} ORDER BY occurred_at DESC LIMIT ?`
    ).all(...params) as EpisodeRow[]).map(decryptEpisodeRow);
    const needles: string[] = [];
    if (opts.topic) needles.push(opts.topic.toLowerCase());
    if (opts.topics?.length) needles.push(...opts.topics.map(t => t.toLowerCase()));
    if (needles.length) {
      return rows.filter(e =>
        e.topics.some(t => needles.some(n => t.toLowerCase().includes(n) || n.includes(t.toLowerCase())))
      );
    }
    return rows;
  },

  /** Prune episodes whose occurred_at is older than retentionDays (all users).
   *  Default 365 days — run periodically to bound storage while preserving the year of
   *  history that constitutes the switching-cost moat. */
  prune: (retentionDays = 365): void => {
    getDb().prepare(
      "DELETE FROM episodes WHERE occurred_at < datetime('now', ? || ' days')"
    ).run(`-${retentionDays}`);
  },

  /** Prune episodes older than keepDays across all users (scheduler entry point). */
  pruneAll: (keepDays = 548): void => {
    const cutoff = new Date(Date.now() - keepDays * 86_400_000).toISOString().slice(0, 10);
    getDb().prepare("DELETE FROM episodes WHERE occurred_at < ?").run(cutoff);
  },
};

// ── Edg3 Game ────────────────────────────────────────────────────────────────────────────────
// A browser town that changes after a daily one-question phone call. See specs/edg3-game.md.

/** A player's own goal (Zone3). `text` is decrypted on read. */
export interface GameCustomGoal { id: number; user_id: number; text: string; icon: string; created_at: string; deleted_at: string | null }
/** One of the guide's adventures (Zone3). The story and the voice clips are read by their own queries. */
export interface GamePet { user_id: number; species: string; name: string; hatched_at: string; last_fed_at: string | null }

export interface GameAdventure { id: number; user_id: number; type_id: string; started_at: string; ends_at: string; has_story: 0 | 1; opened_at: string | null; archived_at: string | null; created_at: string }
const ADVENTURE_COLS = 'id, user_id, type_id, started_at, ends_at, (story IS NOT NULL) AS has_story, opened_at, archived_at, created_at';
/** A heard adventure story, for the guide's Adventures list (story = decrypted JSON text). */
export interface GameAdventureStoryRow { id: number; type_id: string; started_at: string; opened_at: string; archived_at: string | null; story: string | null; has_voice_short: 0 | 1; has_voice_full: 0 | 1 }

export interface GamePlayer {
  user_id: number;
  avatar_id: string;
  call_time: string;      // HH:MM in the user's effective timezone
  active: number;
  last_seen_at: string | null;
  created_at: string;
  onboarding: string | null;    // encrypted JSON { answers, plan } (see lib/game/onboarding.ts)
  onboarded_at: string | null;
  energy: number;               // ⚡ earned from daily goals (Zone3 Home)
  seen_call_id: number | null;  // after-call card already shown for this call (on any device)
  seen_energy: number | null;
  window_lines: string | null;  // encrypted JSON (lib/game/windowLine.ts)
  window_voice: Buffer | null;
}

export interface GameCall {
  id: number;
  user_id: number;
  briefing_id: number | null;
  call_date: string;      // YYYY-MM-DD local
  question_id: string;
  question_text: string;
  trigger: string;        // 'scheduled' | 'manual' | 'door' (a call to a friend, lib/game/door.ts; never shown as the player's own call)
  status: 'calling' | 'answered' | 'missed' | 'failed';
  theme_id: string | null;
  next_question: string | null;   // decrypted on read — tomorrow's question, built from this answer
  processed_at: string | null;
  created_at: string;
  goal_id: string | null;         // set when the call was placed for one Home goal
  reflection_id: string | null;   // set when the call was placed for a Home reflection
}

export interface GameWorldItem {
  id: number;
  user_id: number;
  game_call_id: number | null;
  kind: 'avatar' | 'town' | 'ambient';
  item_id: string;
  theme_id: string;
  note: string | null;    // decrypted on read — the player-facing "because you said…" caption
  applied_at: string;
  discovered_at: string | null;
  reflection: string | null;   // decrypted on read — what the avatar says about it (lib/game/reflection.ts)
}

function decryptGameCall(row: GameCall): GameCall {
  return { ...row, next_question: safeDecryptNullable(row.next_question, 'game_calls.next_question') };
}

export const gameQueries = {
  // ── players ──
  getPlayer: (userId: number): GamePlayer | undefined =>
    getDb().prepare('SELECT * FROM game_players WHERE user_id = ?').get(userId) as GamePlayer | undefined,
  upsertPlayer: (userId: number, avatarId: string, callTime: string): void => {
    getDb().prepare(
      `INSERT INTO game_players (user_id, avatar_id, call_time, active) VALUES (?, ?, ?, 1)
       ON CONFLICT(user_id) DO UPDATE SET avatar_id = excluded.avatar_id, call_time = excluded.call_time, active = 1`,
    ).run(userId, avatarId, callTime);
  },
  /** Zone3 onboarding answers + starter plan, encrypted (the challenges answer is health data). */
  setOnboarding: (userId: number, answers: Record<string, string | string[]>, plan: Array<{ id: string; emoji: string; text: string }>): void => {
    getDb().prepare("UPDATE game_players SET onboarding = ?, onboarded_at = datetime('now') WHERE user_id = ?").run(encryptField(JSON.stringify({ answers, plan })), userId);
  },
  getOnboarding: (userId: number): { answers: Record<string, string | string[]>; plan: Array<{ id: string; emoji: string; text: string }>; onboardedAt: string } | undefined => {
    const row = getDb().prepare('SELECT onboarding, onboarded_at FROM game_players WHERE user_id = ?').get(userId) as { onboarding: string | null; onboarded_at: string | null } | undefined;
    if (!row?.onboarding || !row.onboarded_at) return undefined;
    try { const j = JSON.parse(safeDecryptField(row.onboarding, 'game_players.onboarding')) as { answers: Record<string, string | string[]>; plan: Array<{ id: string; emoji: string; text: string }> }; return { ...j, onboardedAt: row.onboarded_at }; } catch { return undefined; }
  },
  setPlayerActive: (userId: number, active: boolean): void => {
    getDb().prepare('UPDATE game_players SET active = ? WHERE user_id = ?').run(active ? 1 : 0, userId);
  },
  touchPlayer: (userId: number): void => {
    getDb().prepare("UPDATE game_players SET last_seen_at = datetime('now') WHERE user_id = ?").run(userId);
  },
  /** Active players joined with the user fields the scheduler needs (phone + timezone). */
  activePlayersWithUsers: (): Array<GamePlayer & { user: User }> => {
    const rows = getDb().prepare(
      `SELECT p.*, u.id AS u_id FROM game_players p JOIN users u ON u.id = p.user_id
       WHERE p.active = 1 AND u.phone_number IS NOT NULL`,
    ).all() as Array<GamePlayer & { u_id: number }>;
    return rows.flatMap(r => {
      const user = userQueries.findById(r.u_id) as User | undefined;
      return user ? [{ ...r, user }] : [];
    });
  },

  // ── calls ──
  createCall: (userId: number, callDate: string, questionId: string, questionText: string, trigger: 'scheduled' | 'manual' | 'door', goalId: string | null = null, reflectionId: string | null = null): number => {
    const r = getDb().prepare(
      'INSERT INTO game_calls (user_id, call_date, question_id, question_text, trigger, goal_id, reflection_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
    ).run(userId, callDate, questionId, questionText, trigger, goalId, reflectionId);
    return Number(r.lastInsertRowid);
  },
  // ── Home goals + energy ──
  goalLogFor: (userId: number, date: string): Array<{ goal_id: string; source: string; ref_id: number | null; created_at: string }> =>
    getDb().prepare('SELECT goal_id, source, ref_id, created_at FROM game_goal_log WHERE user_id = ? AND date = ?').all(userId, date) as Array<{ goal_id: string; source: string; ref_id: number | null; created_at: string }>,
  /** True when this is the first completion of the goal today. */
  logGoal: (userId: number, date: string, goalId: string, source: string, refId: number | null): boolean =>
    getDb().prepare('INSERT OR IGNORE INTO game_goal_log (user_id, date, goal_id, source, ref_id) VALUES (?, ?, ?, ?, ?)').run(userId, date, goalId, source, refId).changes > 0,
  // ── alien pets (Zone3, 2026-12-03): one per player; the name is encrypted; a meal spends energy, never below zero ──
  getPet: (userId: number): GamePet | undefined => {
    const r = getDb().prepare('SELECT user_id, species, name, hatched_at, last_fed_at FROM game_pets WHERE user_id = ?').get(userId) as GamePet | undefined;
    return r ? { ...r, name: safeDecryptField(r.name, 'game_pets.name') } : undefined;
  },
  /** false when the player already has a pet */
  hatchPet: (userId: number, species: string, name: string): boolean =>
    getDb().prepare("INSERT OR IGNORE INTO game_pets (user_id, species, name, last_fed_at) VALUES (?, ?, ?, datetime('now'))").run(userId, species, encryptField(name)).changes > 0,
  renamePet: (userId: number, name: string): boolean =>
    getDb().prepare('UPDATE game_pets SET name = ? WHERE user_id = ?').run(encryptField(name), userId).changes > 0,
  /** Spend `cost` energy on a meal; false (and nothing spent) when the player has less than that. */
  feedPet: (userId: number, cost: number): boolean => getDb().transaction(() => {
    if (getDb().prepare('UPDATE game_players SET energy = energy - ? WHERE user_id = ? AND energy >= ?').run(cost, userId, cost).changes === 0) return false;
    getDb().prepare("UPDATE game_pets SET last_fed_at = datetime('now') WHERE user_id = ?").run(userId);
    getDb().prepare('INSERT INTO game_pet_meals (user_id, energy) VALUES (?, ?)').run(userId, cost);
    return true;
  })(),
  petMeals: (userId: number): Array<{ energy: number; fed_at: string }> =>
    getDb().prepare('SELECT energy, fed_at FROM game_pet_meals WHERE user_id = ? ORDER BY id DESC').all(userId) as Array<{ energy: number; fed_at: string }>,
  // ── Zone3 Insights (2026-12-03): one reading per answered call, JSON, encrypted ──
  callInsights: (userId: number): Array<{ game_call_id: number; data: string }> =>
    (getDb().prepare('SELECT game_call_id, data FROM game_call_insights WHERE user_id = ?').all(userId) as Array<{ game_call_id: number; data: string }>)
      .map(r => ({ ...r, data: safeDecryptField(r.data, 'game_call_insights.data') })),
  saveCallInsight: (userId: number, gameCallId: number, data: string): void => {
    // replaces a reading made under older rules (lib/game/insights.ts READING_VERSION)
    getDb().prepare("INSERT INTO game_call_insights (user_id, game_call_id, data) VALUES (?, ?, ?) ON CONFLICT(game_call_id) DO UPDATE SET data = excluded.data, created_at = datetime('now')").run(userId, gameCallId, encryptField(data));
  },
  // ── a player's own goals (Zone3, 2026-12-03): text in their own words, encrypted; icon is a key from the set ──
  createCustomGoal: (userId: number, text: string, icon: string): number =>
    Number(getDb().prepare('INSERT INTO game_custom_goals (user_id, text, icon) VALUES (?, ?, ?)').run(userId, encryptField(text), icon).lastInsertRowid),
  /** Live goals (not deleted), oldest first; `includeDeleted` adds the deleted ones (for old log rows' labels). */
  listCustomGoals: (userId: number, includeDeleted = false): GameCustomGoal[] =>
    (getDb().prepare(`SELECT id, user_id, text, icon, created_at, deleted_at FROM game_custom_goals WHERE user_id = ?${includeDeleted ? '' : ' AND deleted_at IS NULL'} ORDER BY id ASC`).all(userId) as GameCustomGoal[])
      .map(r => ({ ...r, text: safeDecryptField(r.text, 'game_custom_goals.text') })),
  countCustomGoals: (userId: number): number =>
    (getDb().prepare('SELECT COUNT(*) n FROM game_custom_goals WHERE user_id = ? AND deleted_at IS NULL').get(userId) as { n: number }).n,
  /** Soft delete; true when a live goal of this player was deleted. */
  deleteCustomGoal: (userId: number, id: number): boolean =>
    getDb().prepare("UPDATE game_custom_goals SET deleted_at = datetime('now') WHERE id = ? AND user_id = ? AND deleted_at IS NULL").run(id, userId).changes > 0,
  // ── adventures (Zone3, 2026-12-03) ──
  createAdventure: (userId: number, typeId: string, startedAt: string, endsAt: string): number =>
    Number(getDb().prepare('INSERT INTO game_adventures (user_id, type_id, started_at, ends_at) VALUES (?, ?, ?, ?)').run(userId, typeId, startedAt, endsAt).lastInsertRowid),
  /** The newest adventure (any state). */
  latestAdventure: (userId: number): GameAdventure | undefined =>
    getDb().prepare(`SELECT ${ADVENTURE_COLS} FROM game_adventures WHERE user_id = ? ORDER BY id DESC LIMIT 1`).get(userId) as GameAdventure | undefined,
  getAdventure: (userId: number, id: number): GameAdventure | undefined =>
    getDb().prepare(`SELECT ${ADVENTURE_COLS} FROM game_adventures WHERE id = ? AND user_id = ?`).get(id, userId) as GameAdventure | undefined,
  /** Type ids of the last `n` adventures, newest first (so the next one is never the same as the last). */
  recentAdventureTypes: (userId: number, n = 1): string[] =>
    (getDb().prepare('SELECT type_id FROM game_adventures WHERE user_id = ? ORDER BY id DESC LIMIT ?').all(userId, n) as Array<{ type_id: string }>).map(r => r.type_id),
  /** The first adventure sent out and the first story heard (Milestones). */
  adventureFirsts: (userId: number): { firstStarted: string | null; firstOpened: string | null } =>
    getDb().prepare('SELECT MIN(started_at) AS firstStarted, MIN(opened_at) AS firstOpened FROM game_adventures WHERE user_id = ?').get(userId) as { firstStarted: string | null; firstOpened: string | null },
  countAdventures: (userId: number): number => (getDb().prepare('SELECT COUNT(*) n FROM game_adventures WHERE user_id = ?').get(userId) as { n: number }).n,
  /** When each adventure started, oldest first (the Ten adventures milestone). */
  adventureStarts: (userId: number): string[] =>
    (getDb().prepare('SELECT started_at FROM game_adventures WHERE user_id = ? ORDER BY id').all(userId) as Array<{ started_at: string }>).map(r => r.started_at),
  /** Every story the player has heard, newest first (the guide's Adventures list). */
  heardAdventureStories: (userId: number): GameAdventureStoryRow[] =>
    (getDb().prepare(`SELECT id, type_id, started_at, opened_at, archived_at, story, (voice_short IS NOT NULL) AS has_voice_short, (voice_full IS NOT NULL) AS has_voice_full
      FROM game_adventures WHERE user_id = ? AND opened_at IS NOT NULL AND story IS NOT NULL ORDER BY id DESC`).all(userId) as GameAdventureStoryRow[])
      .map(r => ({ ...r, story: r.story ? safeDecryptField(r.story, 'game_adventures.story') : null })),
  /** "Archive story": only a heard story, once. */
  archiveAdventure: (userId: number, id: number): boolean =>
    getDb().prepare("UPDATE game_adventures SET archived_at = datetime('now') WHERE id = ? AND user_id = ? AND opened_at IS NOT NULL AND archived_at IS NULL").run(id, userId).changes > 0,
  /** The story, decrypted JSON text, or null before it is written. */
  getAdventureStory: (userId: number, id: number): string | null => {
    const r = getDb().prepare('SELECT story FROM game_adventures WHERE id = ? AND user_id = ?').get(id, userId) as { story: string | null } | undefined;
    return r?.story ? safeDecryptField(r.story, 'game_adventures.story') : null;
  },
  setAdventureStory: (userId: number, id: number, json: string): void => { getDb().prepare('UPDATE game_adventures SET story = ? WHERE id = ? AND user_id = ?').run(encryptField(json), id, userId); },
  /** True the first time (the energy is awarded once on that). */
  markAdventureOpened: (userId: number, id: number): boolean =>
    getDb().prepare("UPDATE game_adventures SET opened_at = datetime('now') WHERE id = ? AND user_id = ? AND opened_at IS NULL").run(id, userId).changes > 0,
  getAdventureVoice: (userId: number, id: number, length: 'short' | 'full'): Buffer | null =>
    ((getDb().prepare(`SELECT voice_${length} v FROM game_adventures WHERE id = ? AND user_id = ?`).get(id, userId) as { v: Buffer | null } | undefined)?.v ?? null),
  setAdventureVoice: (userId: number, id: number, length: 'short' | 'full', bytes: Buffer): void => { getDb().prepare(`UPDATE game_adventures SET voice_${length} = ? WHERE id = ? AND user_id = ?`).run(bytes, id, userId); },
  /** For the companion card: calls answered, goals done, and when the companion was set up. */
  getGarden: (userId: number): { planted_at: string | null; note: string | null } | undefined => {
    const r = getDb().prepare('SELECT garden_planted_at, garden_note FROM game_players WHERE user_id = ?').get(userId) as { garden_planted_at: string | null; garden_note: string | null } | undefined;
    return r ? { planted_at: r.garden_planted_at, note: safeDecryptNullable(r.garden_note, 'game_players.garden_note') } : undefined;
  },
  /** Plant once: a second call keeps the original timestamp. */
  plantGarden: (userId: number): boolean => getDb().prepare("UPDATE game_players SET garden_planted_at = datetime('now') WHERE user_id = ? AND garden_planted_at IS NULL").run(userId).changes > 0,
  setGardenNote: (userId: number, note: string): void => { getDb().prepare('UPDATE game_players SET garden_note = ? WHERE user_id = ?').run(encryptField(note), userId); },
  getGardenVoice: (userId: number): Buffer | null => ((getDb().prepare('SELECT garden_voice FROM game_players WHERE user_id = ?').get(userId) as { garden_voice: Buffer | null } | undefined)?.garden_voice ?? null),
  setGardenVoice: (userId: number, bytes: Buffer): void => { getDb().prepare('UPDATE game_players SET garden_voice = ? WHERE user_id = ?').run(bytes, userId); },
  milestonesUnlocked: (userId: number): Array<{ milestone_id: string; via: string; unlocked_at: string }> =>
    getDb().prepare('SELECT milestone_id, via, unlocked_at FROM game_milestones WHERE user_id = ? ORDER BY id').all(userId) as Array<{ milestone_id: string; via: string; unlocked_at: string }>,
  unlockMilestone: (userId: number, milestoneId: string, via: 'days' | 'energy' | 'call'): boolean =>
    getDb().prepare('INSERT OR IGNORE INTO game_milestones (user_id, milestone_id, via) VALUES (?, ?, ?)').run(userId, milestoneId, via).changes > 0,
  companionStats: (userId: number): { answeredCalls: number; goalsDone: number; since: string | null } => {
    const db = getDb();
    const a = db.prepare("SELECT COUNT(*) n FROM game_calls WHERE user_id = ? AND status = 'answered' AND trigger != 'door'").get(userId) as { n: number };
    const g = db.prepare('SELECT COUNT(*) n FROM game_goal_log WHERE user_id = ?').get(userId) as { n: number };
    const p = db.prepare('SELECT created_at FROM game_players WHERE user_id = ?').get(userId) as { created_at: string } | undefined;
    return { answeredCalls: a.n, goalsDone: g.n, since: p?.created_at ?? null };
  },
  getEnergy: (userId: number): number => ((getDb().prepare('SELECT energy FROM game_players WHERE user_id = ?').get(userId) as { energy: number } | undefined)?.energy ?? 0),
  /** Zone3 energy breakdown: every goal / reflection the player has been credited for, newest first. */
  goalLogAll: (userId: number, limit = 300): Array<{ date: string; goal_id: string; source: string; ref_id: number | null; created_at: string }> =>
    getDb().prepare('SELECT date, goal_id, source, ref_id, created_at FROM game_goal_log WHERE user_id = ? ORDER BY id DESC LIMIT ?').all(userId, limit) as Array<{ date: string; goal_id: string; source: string; ref_id: number | null; created_at: string }>,
  /** The highest ref_id ever logged for a goal (the pond game keeps the level reached there). */
  goalBestRef: (userId: number, goalId: string): number =>
    ((getDb().prepare('SELECT MAX(ref_id) m FROM game_goal_log WHERE user_id = ? AND goal_id = ?').get(userId, goalId) as { m: number | null }).m ?? 0),
  callBelongsTo: (userId: number, callId: number): boolean => !!getDb().prepare('SELECT 1 FROM game_calls WHERE id = ? AND user_id = ?').get(callId, userId),
  /** The after-call card was shown for this call: remember it server-side so another device does not repeat it. Never moves backwards. */
  markCallSeen: (userId: number, callId: number, energy: number): void => { getDb().prepare('UPDATE game_players SET seen_call_id = MAX(COALESCE(seen_call_id, 0), ?), seen_energy = ? WHERE user_id = ?').run(callId, energy, userId); },
  // ── the window line (Zone3 Home → Look outside): last lines + angles, so the next one is different ──
  getWindowLines: (userId: number): { lines: string[]; angles: number[] } => {
    const r = getDb().prepare('SELECT window_lines FROM game_players WHERE user_id = ?').get(userId) as { window_lines: string | null } | undefined;
    if (!r?.window_lines) return { lines: [], angles: [] };
    try { const j = JSON.parse(safeDecryptField(r.window_lines, 'game_players.window_lines')) as { lines?: unknown; angles?: unknown }; return { lines: Array.isArray(j.lines) ? j.lines.filter((x): x is string => typeof x === 'string') : [], angles: Array.isArray(j.angles) ? j.angles.filter((x): x is number => typeof x === 'number') : [] }; } catch { return { lines: [], angles: [] }; }
  },
  setWindowLines: (userId: number, lines: string[], angles: number[]): void => { getDb().prepare('UPDATE game_players SET window_lines = ? WHERE user_id = ?').run(encryptField(JSON.stringify({ lines, angles })), userId); },
  getWindowVoice: (userId: number): Buffer | null => ((getDb().prepare('SELECT window_voice FROM game_players WHERE user_id = ?').get(userId) as { window_voice: Buffer | null } | undefined)?.window_voice ?? null),
  setWindowVoice: (userId: number, bytes: Buffer | null): void => { getDb().prepare('UPDATE game_players SET window_voice = ? WHERE user_id = ?').run(bytes, userId); },
  addEnergy: (userId: number, n: number): number => { getDb().prepare('UPDATE game_players SET energy = energy + ? WHERE user_id = ?').run(n, userId); return gameQueries.getEnergy(userId); },
  linkCallBriefing: (id: number, briefingId: number): void => {
    getDb().prepare('UPDATE game_calls SET briefing_id = ? WHERE id = ?').run(briefingId, id);
  },
  setCallStatus: (id: number, status: GameCall['status'], themeId: string | null = null, nextQuestion: string | null = null): void => {
    getDb().prepare(
      "UPDATE game_calls SET status = ?, theme_id = COALESCE(?, theme_id), next_question = COALESCE(?, next_question), processed_at = CASE WHEN ? IN ('answered','missed','failed') THEN datetime('now') ELSE processed_at END WHERE id = ?",
    ).run(status, themeId, encryptNullable(nextQuestion), status, id);
  },
  getCallByBriefing: (briefingId: number): GameCall | undefined => {
    const row = getDb().prepare('SELECT * FROM game_calls WHERE briefing_id = ?').get(briefingId) as GameCall | undefined;
    return row ? decryptGameCall(row) : undefined;
  },
  // Calls to a FRIEND (trigger 'door', lib/game/door.ts) are the player's rows for bookkeeping, but they are not the
  // player's own calls: they stay out of the call history, the question thread, the companion's stats and the
  // "calling you now" state. The letter is the only thing the player sees of them.
  getCallsForDate: (userId: number, callDate: string): GameCall[] =>
    (getDb().prepare("SELECT * FROM game_calls WHERE user_id = ? AND call_date = ? AND trigger != 'door' ORDER BY id DESC").all(userId, callDate) as GameCall[]).map(decryptGameCall),
  /** Most recent calls first (any status). */
  recentCalls: (userId: number, limit = 10): GameCall[] =>
    (getDb().prepare("SELECT * FROM game_calls WHERE user_id = ? AND trigger != 'door' ORDER BY id DESC LIMIT ?").all(userId, limit) as GameCall[]).map(decryptGameCall),
  /** The latest call that is still being placed/in progress, if any (for the "calling…" UI). */
  /** A game call is capped at 4 min (GAME_CALL_MAX_SECONDS); after 6 min an unfinished row is stale, not in flight. */
  inFlightCall: (userId: number, withinMinutes = 6): GameCall | undefined => {
    const row = getDb().prepare(
      `SELECT * FROM game_calls WHERE user_id = ? AND status = 'calling' AND trigger != 'door' AND created_at >= datetime('now', ? || ' minutes')
         AND NOT EXISTS (SELECT 1 FROM game_events e WHERE e.user_id = game_calls.user_id AND e.event = 'call_hung_up' AND json_extract(e.meta, '$.gameCallId') = game_calls.id)
       ORDER BY id DESC LIMIT 1`,
    ).get(userId, `-${withinMinutes}`) as GameCall | undefined;
    return row ? decryptGameCall(row) : undefined;
  },
  /** Zone3: a call that has hung up but whose result is still being worked out (the webhook's end-of-call report). */
  wrappingUpCall: (userId: number, withinMinutes = 20): boolean => !!getDb().prepare(
    `SELECT 1 FROM game_calls WHERE user_id = ? AND status = 'calling' AND trigger != 'door' AND created_at >= datetime('now', ? || ' minutes')
       AND EXISTS (SELECT 1 FROM game_events e WHERE e.user_id = game_calls.user_id AND e.event = 'call_hung_up' AND json_extract(e.meta, '$.gameCallId') = game_calls.id)
     LIMIT 1`,
  ).get(userId, `-${withinMinutes}`),

  // ── world items ──
  /** Insert an item once per (user, kind, item). Returns the row id, or null if it already existed. */
  addItem: (userId: number, gameCallId: number | null, kind: GameWorldItem['kind'], itemId: string, themeId: string, note: string | null): number | null => {
    const r = getDb().prepare(
      `INSERT OR IGNORE INTO game_world_items (user_id, game_call_id, kind, item_id, theme_id, note) VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(userId, gameCallId, kind, itemId, themeId, encryptNullable(note));
    return r.changes ? Number(r.lastInsertRowid) : null;
  },
  getItemRow: (userId: number, id: number): GameWorldItem | undefined => {
    const r = getDb().prepare('SELECT id, user_id, game_call_id, kind, item_id, theme_id, note, applied_at, discovered_at, reflection FROM game_world_items WHERE id = ? AND user_id = ?').get(id, userId) as GameWorldItem | undefined;
    return r ? { ...r, note: safeDecryptNullable(r.note, 'game_world_items.note'), reflection: safeDecryptNullable(r.reflection, 'game_world_items.reflection') } : undefined;
  },
  /** null clears it (the note is written again on the next open) */
  setItemReflection: (userId: number, id: number, text: string | null): void => {
    getDb().prepare('UPDATE game_world_items SET reflection = ? WHERE id = ? AND user_id = ?').run(text == null ? null : encryptField(text), id, userId);
  },
  getItemVoice: (userId: number, id: number): Buffer | undefined => {
    const r = getDb().prepare('SELECT voice FROM game_world_items WHERE id = ? AND user_id = ?').get(id, userId) as { voice: Buffer | null } | undefined;
    return r?.voice ? Buffer.from(r.voice) : undefined;
  },
  setItemVoice: (userId: number, id: number, bytes: Buffer | null): void => {
    getDb().prepare('UPDATE game_world_items SET voice = ? WHERE id = ? AND user_id = ?').run(bytes, id, userId);
  },
  listItems: (userId: number): GameWorldItem[] =>
    (getDb().prepare('SELECT * FROM game_world_items WHERE user_id = ? ORDER BY applied_at ASC, id ASC').all(userId) as GameWorldItem[])
      .map(r => ({ ...r, note: safeDecryptNullable(r.note, 'game_world_items.note') })),
  itemsForCall: (gameCallId: number): GameWorldItem[] =>
    getDb().prepare('SELECT * FROM game_world_items WHERE game_call_id = ?').all(gameCallId) as GameWorldItem[],
  markDiscovered: (userId: number, itemId: number): boolean => {
    const r = getDb().prepare(
      "UPDATE game_world_items SET discovered_at = datetime('now') WHERE id = ? AND user_id = ? AND discovered_at IS NULL",
    ).run(itemId, userId);
    return r.changes > 0;
  },

  // ── analytics (never call content) ──
  recordEvent: (userId: number, event: string, meta: Record<string, string | number | boolean> | null = null): void => {
    try {
      getDb().prepare('INSERT INTO game_events (user_id, event, meta) VALUES (?, ?, ?)').run(userId, event, meta ? JSON.stringify(meta) : null);
    } catch { /* analytics are best-effort */ }
  },
  /** Zone3: the newest event of one type for a player, with its meta parsed (e.g. today's sky after a call). */
  lastEventOfType: (userId: number, event: string): { meta: Record<string, string | number | boolean> | null; created_at: string } | undefined => {
    const r = getDb().prepare('SELECT meta, created_at FROM game_events WHERE user_id = ? AND event = ? ORDER BY id DESC LIMIT 1').get(userId, event) as { meta: string | null; created_at: string } | undefined;
    if (!r) return undefined;
    try { return { meta: r.meta ? JSON.parse(r.meta) : null, created_at: r.created_at }; } catch { return { meta: null, created_at: r.created_at }; }
  },
  eventCounts: (sinceDays = 30): Array<{ event: string; n: number; players: number }> =>
    getDb().prepare(
      `SELECT event, COUNT(*) AS n, COUNT(DISTINCT user_id) AS players FROM game_events
       WHERE created_at >= datetime('now', ? || ' days') GROUP BY event ORDER BY event`,
    ).all(`-${sinceDays}`) as Array<{ event: string; n: number; players: number }>,

  // ── chat ──
  addMessage: (userId: number, role: GameMessage['role'], kind: GameMessage['kind'], text: string, gameCallId: number | null = null): number => {
    const r = getDb().prepare(
      'INSERT INTO game_messages (user_id, role, kind, text, game_call_id) VALUES (?, ?, ?, ?, ?)',
    ).run(userId, role, kind, encryptField(text), gameCallId);
    return Number(r.lastInsertRowid);
  },
  /** Newest `limit` messages, returned oldest → newest, decrypted. Owner-scoped. */
  listMessages: (userId: number, limit = 80): GameMessage[] => {
    const rows = getDb().prepare(
      'SELECT * FROM game_messages WHERE user_id = ? ORDER BY id DESC LIMIT ?',
    ).all(userId, limit) as GameMessage[];
    return rows.reverse().map(m => ({ ...m, text: safeDecryptField(m.text, 'game_messages.text') }));
  },

  // ── captures (photos / videos; owner-scoped; bytes encrypted at rest) ──
  addCapture: (userId: number, kind: GameCapture['kind'], mime: string, bytes: Buffer, durationMs: number | null, note: string | null): number => {
    const r = getDb().prepare(
      'INSERT INTO game_captures (user_id, kind, mime, bytes, size, duration_ms, note) VALUES (?, ?, ?, ?, ?, ?, ?)',
    ).run(userId, kind, mime, encryptBytes(bytes), bytes.length, durationMs, encryptNullable(note));
    return Number(r.lastInsertRowid);
  },
  /** Newest first, metadata only (no bytes). Owner-scoped. */
  listCaptures: (userId: number, limit = 60): GameCapture[] =>
    (getDb().prepare(
      'SELECT id, user_id, kind, mime, size, duration_ms, note, quest, status, created_at FROM game_captures WHERE user_id = ? ORDER BY id DESC LIMIT ?',
    ).all(userId, limit) as GameCapture[]).map(c => ({ ...c, note: safeDecryptNullable(c.note, 'game_captures.note') })),
  /** One capture with its decrypted bytes. Owner-scoped (undefined for anyone else). */
  getCapture: (userId: number, id: number): (GameCapture & { bytes: Buffer }) | undefined => {
    const row = getDb().prepare('SELECT * FROM game_captures WHERE id = ? AND user_id = ?').get(id, userId) as (GameCapture & { bytes: Buffer }) | undefined;
    return row ? { ...row, bytes: decryptBytes(Buffer.from(row.bytes)), note: safeDecryptNullable(row.note, 'game_captures.note') } : undefined;
  },
  deleteCapture: (userId: number, id: number): boolean =>
    getDb().prepare('DELETE FROM game_captures WHERE id = ? AND user_id = ?').run(id, userId).changes > 0,
  countCaptures: (userId: number): number =>
    (getDb().prepare('SELECT COUNT(*) AS n FROM game_captures WHERE user_id = ?').get(userId) as { n: number }).n,

  // ── photo → town items (owner-scoped; asset encrypted at rest) ──
  addPhotoItem: (userId: number, questId: string, captureId: number, tileX: number, tileY: number): number =>
    Number(getDb().prepare('INSERT INTO game_photo_items (user_id, quest_id, capture_id, tile_x, tile_y) VALUES (?, ?, ?, ?, ?)').run(userId, questId, captureId, tileX, tileY).lastInsertRowid),
  getPhotoItem: (userId: number, id: number): GamePhotoItem | undefined =>
    getDb().prepare('SELECT id, user_id, quest_id, capture_id, status, error, asset_mime, width, height, tile_x, tile_y, created_at, updated_at FROM game_photo_items WHERE id = ? AND user_id = ?').get(id, userId) as GamePhotoItem | undefined,
  /** Internal (background job): any owner. */
  getPhotoItemAny: (id: number): GamePhotoItem | undefined =>
    getDb().prepare('SELECT id, user_id, quest_id, capture_id, status, error, asset_mime, width, height, tile_x, tile_y, created_at, updated_at FROM game_photo_items WHERE id = ?').get(id) as GamePhotoItem | undefined,
  getPhotoItemByCapture: (userId: number, captureId: number): GamePhotoItem | undefined =>
    getDb().prepare('SELECT id, user_id, quest_id, capture_id, status, error, asset_mime, width, height, tile_x, tile_y, created_at, updated_at FROM game_photo_items WHERE user_id = ? AND capture_id = ?').get(userId, captureId) as GamePhotoItem | undefined,
  listPhotoItems: (userId: number, limit = 60): GamePhotoItem[] =>
    getDb().prepare('SELECT id, user_id, quest_id, capture_id, status, error, asset_mime, width, height, tile_x, tile_y, created_at, updated_at FROM game_photo_items WHERE user_id = ? ORDER BY id DESC LIMIT ?').all(userId, limit) as GamePhotoItem[],
  setPhotoItemStatus: (id: number, status: GamePhotoItem['status'], error: string | null): void => {
    getDb().prepare("UPDATE game_photo_items SET status = ?, error = ?, updated_at = datetime('now') WHERE id = ?").run(status, error, id);
  },
  setPhotoItemAsset: (id: number, asset: Buffer, mime: string, width: number, height: number): void => {
    getDb().prepare("UPDATE game_photo_items SET status = 'ready', error = NULL, asset = ?, asset_mime = ?, width = ?, height = ?, updated_at = datetime('now') WHERE id = ?").run(encryptBytes(asset), mime, width, height, id);
  },
  /** The decrypted cutout (owner-scoped; undefined unless ready). */
  getPhotoItemAsset: (userId: number, id: number): { bytes: Buffer; mime: string } | undefined => {
    const row = getDb().prepare("SELECT asset, asset_mime FROM game_photo_items WHERE id = ? AND user_id = ? AND status = 'ready'").get(id, userId) as { asset: Buffer | null; asset_mime: string | null } | undefined;
    return row?.asset ? { bytes: decryptBytes(Buffer.from(row.asset)), mime: row.asset_mime ?? 'image/png' } : undefined;
  },

  // ── generated item art (catalog-level cache, see lib/game/itemArt.ts) ──
  getItemArt: (itemId: string): { item_id: string; mime: string; bytes: Buffer; prompt: string; model: string; created_at: string } | undefined =>
    getDb().prepare('SELECT * FROM game_item_art WHERE item_id = ?').get(itemId) as { item_id: string; mime: string; bytes: Buffer; prompt: string; model: string; created_at: string } | undefined,
  putItemArt: (itemId: string, bytes: Buffer, mime: string, prompt: string, model: string): void => {
    getDb().prepare(
      `INSERT INTO game_item_art (item_id, bytes, mime, prompt, model) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(item_id) DO UPDATE SET mime = excluded.mime, bytes = excluded.bytes, prompt = excluded.prompt, model = excluded.model, created_at = datetime('now')`,
    ).run(itemId, bytes, mime, prompt, model);
  },
  deleteItemArt: (itemId: string): void => { getDb().prepare('DELETE FROM game_item_art WHERE item_id = ?').run(itemId); },
};

// ── Zone3: a friend at your door (invites + letters; lib/game/door.ts) ─────────────────────────
export interface GameDoorInvite {
  id: number;
  user_id: number;
  token_hash: string;
  token: string;          // decrypted on read: the share link's secret
  friend_name: string;    // decrypted on read
  video_url: string | null;
  status: 'open' | 'calling' | 'done' | 'revoked';
  attempts: number;
  game_call_id: number | null;
  expires_at: string;     // ISO
  used_at: string | null;
  created_at: string;
}
export interface GameLetter {
  id: number;
  user_id: number;
  invite_id: number;
  game_call_id: number | null;
  friend_name: string;    // decrypted on read
  intro: string;          // decrypted on read: the companion's one spoken line ("Gabby left something at your door.")
  body: string;           // decrypted on read: the letter, in the friend's own words
  opened_at: string | null;
  created_at: string;
}
const INVITE_COLS = 'id, user_id, token_hash, token, friend_name, video_url, status, attempts, game_call_id, expires_at, used_at, created_at';
const LETTER_COLS = 'id, user_id, invite_id, game_call_id, friend_name, intro, body, opened_at, created_at';
function decryptInvite(r: GameDoorInvite): GameDoorInvite { return { ...r, token: safeDecryptField(r.token, 'game_door_invites.token'), friend_name: safeDecryptField(r.friend_name, 'game_door_invites.friend_name') }; }
function decryptLetter(r: GameLetter): GameLetter { return { ...r, friend_name: safeDecryptField(r.friend_name, 'game_letters.friend_name'), intro: safeDecryptField(r.intro, 'game_letters.intro'), body: safeDecryptField(r.body, 'game_letters.body') }; }

export const doorQueries = {
  createInvite: (userId: number, tokenHash: string, token: string, friendName: string, expiresAt: string, videoUrl: string | null = null): number =>
    Number(getDb().prepare('INSERT INTO game_door_invites (user_id, token_hash, token, friend_name, video_url, expires_at) VALUES (?, ?, ?, ?, ?, ?)').run(userId, tokenHash, encryptField(token), encryptField(friendName), videoUrl, expiresAt).lastInsertRowid),
  getInviteByHash: (tokenHash: string): GameDoorInvite | undefined => {
    const r = getDb().prepare(`SELECT ${INVITE_COLS} FROM game_door_invites WHERE token_hash = ?`).get(tokenHash) as GameDoorInvite | undefined;
    return r ? decryptInvite(r) : undefined;
  },
  getInvite: (userId: number, id: number): GameDoorInvite | undefined => {
    const r = getDb().prepare(`SELECT ${INVITE_COLS} FROM game_door_invites WHERE id = ? AND user_id = ?`).get(id, userId) as GameDoorInvite | undefined;
    return r ? decryptInvite(r) : undefined;
  },
  getInviteByCall: (gameCallId: number): GameDoorInvite | undefined => {
    const r = getDb().prepare(`SELECT ${INVITE_COLS} FROM game_door_invites WHERE game_call_id = ?`).get(gameCallId) as GameDoorInvite | undefined;
    return r ? decryptInvite(r) : undefined;
  },
  listInvites: (userId: number, limit = 30): GameDoorInvite[] =>
    (getDb().prepare(`SELECT ${INVITE_COLS} FROM game_door_invites WHERE user_id = ? ORDER BY id DESC LIMIT ?`).all(userId, limit) as GameDoorInvite[]).map(decryptInvite),
  /** Mark an invite as calling and point it at the call row; counts the attempt. Only an 'open' invite can start a call (atomic). */
  beginInviteCall: (id: number, gameCallId: number): boolean =>
    getDb().prepare("UPDATE game_door_invites SET status = 'calling', game_call_id = ?, attempts = attempts + 1 WHERE id = ? AND status = 'open'").run(gameCallId, id).changes > 0,
  /** The call ended without a letter: the link works again (the friend or the player can try once more). */
  reopenInvite: (id: number): void => { getDb().prepare("UPDATE game_door_invites SET status = 'open' WHERE id = ? AND status = 'calling'").run(id); },
  finishInvite: (id: number): void => { getDb().prepare("UPDATE game_door_invites SET status = 'done', used_at = datetime('now') WHERE id = ?").run(id); },
  revokeInvite: (userId: number, id: number): boolean =>
    getDb().prepare("UPDATE game_door_invites SET status = 'revoked' WHERE id = ? AND user_id = ? AND status IN ('open','calling')").run(id, userId).changes > 0,
  setInviteVideo: (userId: number, id: number, url: string | null): void => { getDb().prepare('UPDATE game_door_invites SET video_url = ? WHERE id = ? AND user_id = ?').run(url, id, userId); },
  getGreetingVoice: (id: number): Buffer | null => ((getDb().prepare('SELECT greeting_voice FROM game_door_invites WHERE id = ?').get(id) as { greeting_voice: Buffer | null } | undefined)?.greeting_voice ?? null),
  setGreetingVoice: (id: number, bytes: Buffer): void => { getDb().prepare('UPDATE game_door_invites SET greeting_voice = ? WHERE id = ?').run(bytes, id); },

  /** One letter per call (UNIQUE game_call_id): a retried webhook writes it once. Returns the row id, or null if it existed. */
  addLetter: (userId: number, inviteId: number, gameCallId: number | null, friendName: string, intro: string, body: string): number | null => {
    const r = getDb().prepare('INSERT OR IGNORE INTO game_letters (user_id, invite_id, game_call_id, friend_name, intro, body) VALUES (?, ?, ?, ?, ?, ?)')
      .run(userId, inviteId, gameCallId, encryptField(friendName), encryptField(intro), encryptField(body));
    return r.changes > 0 ? Number(r.lastInsertRowid) : null;
  },
  getLetter: (userId: number, id: number): GameLetter | undefined => {
    const r = getDb().prepare(`SELECT ${LETTER_COLS} FROM game_letters WHERE id = ? AND user_id = ?`).get(id, userId) as GameLetter | undefined;
    return r ? decryptLetter(r) : undefined;
  },
  /** Newest first. */
  listLetters: (userId: number, limit = 50): GameLetter[] =>
    (getDb().prepare(`SELECT ${LETTER_COLS} FROM game_letters WHERE user_id = ? ORDER BY id DESC LIMIT ?`).all(userId, limit) as GameLetter[]).map(decryptLetter),
  unopenedLetters: (userId: number): number => (getDb().prepare('SELECT COUNT(*) n FROM game_letters WHERE user_id = ? AND opened_at IS NULL').get(userId) as { n: number }).n,
  /** First open only (returns false when it was already open). */
  openLetter: (userId: number, id: number): boolean =>
    getDb().prepare("UPDATE game_letters SET opened_at = datetime('now') WHERE id = ? AND user_id = ? AND opened_at IS NULL").run(id, userId).changes > 0,
  getLetterVoice: (userId: number, id: number): Buffer | null => ((getDb().prepare('SELECT voice FROM game_letters WHERE id = ? AND user_id = ?').get(id, userId) as { voice: Buffer | null } | undefined)?.voice ?? null),
  setLetterVoice: (userId: number, id: number, bytes: Buffer): void => { getDb().prepare('UPDATE game_letters SET voice = ? WHERE id = ? AND user_id = ?').run(bytes, id, userId); },
};

export interface GameCapture {
  id: number;
  user_id: number;
  kind: 'photo' | 'video';
  mime: string;
  size: number;
  duration_ms: number | null;
  note: string | null;   // decrypted on read
  quest: string | null;
  status: 'saved' | 'reviewed' | 'completed';
  created_at: string;
}

export interface GamePhotoItem {
  id: number;
  user_id: number;
  quest_id: string;
  capture_id: number;
  status: 'pending' | 'ready' | 'failed';
  error: string | null;
  asset_mime: string | null;
  width: number | null;
  height: number | null;
  tile_x: number;
  tile_y: number;
  created_at: string;
  updated_at: string;
}

export interface GameMessage {
  id: number;
  user_id: number;
  role: 'player' | 'avatar' | 'system';
  kind: 'chat' | 'call_summary' | 'call_event';
  text: string;          // decrypted on read
  game_call_id: number | null;
  created_at: string;
}
