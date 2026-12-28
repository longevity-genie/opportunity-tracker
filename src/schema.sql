-- Schema 1. Adapted from the merged v2 design for embedded Turso.
-- The core is the only writer. A database holds one team and its rubrics.
-- Date-only deadlines never acquire an invented closing time. The coordinator
-- refreshes the audience clock for the calendar-day views on every tick.
-- ── catalog ────────────────────────────────────────────────────────────────────────────────────────────────────
CREATE TABLE audience (            -- "for whom": an organisation, a person, a lab
  id        TEXT PRIMARY KEY,
  title     TEXT NOT NULL,
  timezone TEXT NOT NULL DEFAULT 'UTC',
  today TEXT, now_utc TEXT
);
CREATE TABLE rubric (
  id        TEXT PRIMARY KEY,
  title     TEXT NOT NULL,
  ord       TEXT NOT NULL,         -- display order: '1', '3a', '3b'
  criteria  TEXT NOT NULL
);
CREATE TABLE audience_rubric (
  audience_id TEXT NOT NULL REFERENCES audience(id),
  rubric_id   TEXT NOT NULL REFERENCES rubric(id),
  PRIMARY KEY (audience_id, rubric_id)
);
CREATE TABLE source (
  id        TEXT PRIMARY KEY,
  url       TEXT NOT NULL UNIQUE,  -- or a stable connector target for kind 'connector'
  title     TEXT,
  kind      TEXT NOT NULL CHECK (kind IN ('public', 'discovery', 'connector', 'login')),
  connector TEXT,                  -- for kind 'connector': telegram, whatsapp, mail, sheet
  cadence   TEXT NOT NULL CHECK (cadence IN ('every-run', 'daily', 'weekly', 'monthly', 'quarterly', 'seasonal', 'event-driven')),
  enabled INTEGER NOT NULL DEFAULT 1,
  fallback TEXT,
  read_by   TEXT NOT NULL DEFAULT 'server',   -- [v2] 'server', or the client id whose machine reads it
  account   TEXT,                  -- [v2] the account a login or personal connector needs: 'linkedin:personal'
  may_leave TEXT NOT NULL DEFAULT 'facts'     -- [v2] what may leave the reading machine: 'facts', 'facts+excerpt', 'full'
            CHECK (may_leave IN ('facts', 'facts+excerpt', 'full'))
);
CREATE TABLE source_rubric (
  source_id TEXT NOT NULL REFERENCES source(id),
  rubric_id TEXT NOT NULL REFERENCES rubric(id),
  PRIMARY KEY (source_id, rubric_id)
);
CREATE TABLE profile (             -- [v2] optional: people, organisations, projects, from profile.yaml
  id        TEXT PRIMARY KEY,
  audience_id TEXT NOT NULL REFERENCES audience(id),
  kind      TEXT NOT NULL CHECK (kind IN ('person', 'organisation', 'project')),
  title     TEXT NOT NULL,
  facts     TEXT NOT NULL          -- JSON: country, legal form, career stage, years since PhD, topics
);

-- ── runs and provenance ────────────────────────────────────────────────────────────────────────────────────────
CREATE TABLE run (
  id        INTEGER PRIMARY KEY,
  actor     TEXT NOT NULL,         -- 'server' or a client id
  started   TEXT NOT NULL,
  finished  TEXT
);
CREATE TABLE evidence (            -- what was actually read; the blob lives on disk, addressed by its hash
  id        INTEGER PRIMARY KEY,
  sha256    TEXT NOT NULL,
  url       TEXT NOT NULL,
  method    TEXT NOT NULL CHECK (method IN ('http', 'headless', 'connector', 'browser')),
  fetched   TEXT NOT NULL,
  mime      TEXT
);
CREATE TABLE observation (         -- [v2] every attempt, logged when it happens, failed ones too
  id        INTEGER PRIMARY KEY,
  run_id    INTEGER NOT NULL REFERENCES run(id),
  source_id TEXT REFERENCES source(id),
  url       TEXT NOT NULL,
  method    TEXT NOT NULL CHECK (method IN ('http', 'headless', 'connector', 'browser')),
  job_id INTEGER REFERENCES job(id),
  actor     TEXT NOT NULL,         -- which machine and account context made the attempt
  outcome   TEXT NOT NULL CHECK (outcome IN
              ('ok', 'partial', 'shell_only', 'blocked', 'login_wall', 'session_expired', 'error', 'timeout')),
            -- 'ok' means the content was validated, not that a page loaded
  detail    TEXT,                  -- HTTP status, captcha, error text
  cursor_before TEXT,              -- watermark before: message id, date, page
  cursor_after  TEXT,              -- and after; the stored watermark moves only on 'ok'
  items     INTEGER,               -- how many things were extracted: "235 texts"
  evidence_id INTEGER REFERENCES evidence(id),
  at        TEXT NOT NULL
);
CREATE INDEX observation_source ON observation (source_id, method, at);

-- ── scraped facts (insert only) ────────────────────────────────────────────────────────────────────────────────
CREATE TABLE programme (           -- [v2] the recurring programme; its call rounds are opportunities
  id        TEXT PRIMARY KEY,      -- organiser + programme
  title     TEXT NOT NULL,
  organiser TEXT,
  link      TEXT
);
CREATE TABLE opportunity (         -- one call round, its identity only
  id        TEXT PRIMARY KEY,      -- organiser + programme + edition
  programme_id TEXT REFERENCES programme(id),
  title     TEXT NOT NULL,
  link      TEXT,
  state     TEXT NOT NULL DEFAULT 'lead'      -- [v2] a title from a discovery surface starts as a lead
            CHECK (state IN ('lead', 'confirmed', 'excluded', 'duplicate')),
  duplicate_of TEXT REFERENCES opportunity(id),
  found_via TEXT REFERENCES source(id),
  state_reason TEXT
);
CREATE TABLE opportunity_version ( -- the facts as one read saw them; the newest row is current
  id        INTEGER PRIMARY KEY,
  opportunity_id TEXT NOT NULL REFERENCES opportunity(id),
  run_id    INTEGER NOT NULL REFERENCES run(id),
  evidence_id INTEGER NOT NULL REFERENCES evidence(id),
  fields_read TEXT,                -- [v2] which fields this read actually saw; the write tool carries the rest
                                   --      forward from the previous version, so a partial read never blanks a row
  deadline_date TEXT,              -- audience day for a timestamp or the published date alone
  deadline_utc TEXT,               -- 'YYYY-MM-DD HH:MM:SS' in UTC; NULL when unpublished
  deadline_local TEXT,             -- as the organiser wrote it, with its zone
  deadline_note TEXT,
  decision_from TEXT,              -- [v2] expected decision window, as dates
  decision_to   TEXT,
  decision_precision TEXT CHECK (decision_precision IN ('exact', 'window', 'month', 'unpublished')),
  decision_basis TEXT CHECK (decision_basis IN ('organiser', 'internal')),
            -- 'internal' is our own follow-up date, never shown as an organiser's promise
  mechanism TEXT, scope TEXT, benefit TEXT, eligibility TEXT, location TEXT, focus TEXT
);
CREATE INDEX version_opportunity ON opportunity_version (opportunity_id, id);
CREATE TABLE opportunity_rubric (
  opportunity_id TEXT NOT NULL REFERENCES opportunity(id),
  rubric_id TEXT NOT NULL REFERENCES rubric(id),
  reason    TEXT,
  PRIMARY KEY (opportunity_id, rubric_id)
);
CREATE TABLE fit (                 -- [v2] the agent's eligibility and fit call for one audience; newest row is current
  id        INTEGER PRIMARY KEY,
  audience_id TEXT NOT NULL REFERENCES audience(id),
  opportunity_id TEXT NOT NULL REFERENCES opportunity(id),
  run_id    INTEGER NOT NULL REFERENCES run(id),
  eligibility TEXT NOT NULL CHECK (eligibility IN ('eligible', 'not_eligible', 'unknown')),
            -- missing profile data gives 'unknown', never 'not_eligible'
  score     INTEGER,               -- 0 to 100
  reason    TEXT NOT NULL,
  project_id TEXT REFERENCES profile(id),     -- the current project this call could suit
  missing   TEXT                   -- what would settle an 'unknown'
);
CREATE TABLE outcome_seen (        -- [v2] a result an agent saw, with its evidence; the person's own record is submission
  id        INTEGER PRIMARY KEY,
  opportunity_id TEXT NOT NULL REFERENCES opportunity(id),
  audience_id TEXT REFERENCES audience(id),
  run_id    INTEGER NOT NULL REFERENCES run(id),
  evidence_id INTEGER NOT NULL REFERENCES evidence(id),
  kind      TEXT NOT NULL CHECK (kind IN ('accepted', 'rejected', 'waitlisted', 'results_published', 'date_moved')),
  note      TEXT,
  seen      TEXT NOT NULL
);

-- ── coordinator: jobs, memory, calendar, alerts ────────────────────────────────────────────────────────────────
CREATE TABLE job (                 -- [v2] replaces todo: all work, for server and client agents
  id        INTEGER PRIMARY KEY,
  kind      TEXT NOT NULL CHECK (kind IN ('read_source', 'backfill', 'check_outcome', 'calendar_write', 'deliver')),
  capability TEXT NOT NULL CHECK (capability IN ('public', 'browser_session', 'personal_connector', 'calendar')),
  owner     TEXT,                  -- client id when only one machine can do it
  source_id TEXT REFERENCES source(id),
  opportunity_id TEXT REFERENCES opportunity(id),
  url       TEXT,
  want      TEXT,                  -- what is missing: "deadline hour", "eligibility", "whole page"
  available TEXT,
  payload   TEXT,                  -- JSON
  status    TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'leased', 'done', 'gave_up')),
  leased_by TEXT,
  lease_expires TEXT,
  generation INTEGER NOT NULL DEFAULT 0,      -- bumped on every lease; a completion with an old value is refused
  attempts  INTEGER NOT NULL DEFAULT 0,
  gave_up_reason TEXT,             -- retained for source health and diagnostics
  created   TEXT NOT NULL
);
CREATE INDEX job_open ON job (status, capability, owner);
CREATE TABLE source_memory (       -- [v2] derived from observation by fixed rules; agents cannot write it
  source_id TEXT NOT NULL REFERENCES source(id),
  method    TEXT NOT NULL CHECK (method IN ('http', 'headless', 'connector', 'browser')),
  actor     TEXT NOT NULL,         -- per machine and account context
  last_attempt TEXT,
  last_success TEXT,
  last_complete TEXT,              -- last scan that paged through to the previous watermark
  watermark TEXT,
  recent_ok INTEGER NOT NULL DEFAULT 0,       -- over the last 30 attempts
  recent_failed INTEGER NOT NULL DEFAULT 0,
  preferred INTEGER NOT NULL DEFAULT 0,       -- 1 after two validated successes; cleared on repeated failure
  next_probe TEXT,                 -- when to retry a cheaper method
  PRIMARY KEY (source_id, method, actor)
);
CREATE TABLE nav_hint (            -- [v2] "open the Calls subpage, then the PDF"; at most five active per source
  id        INTEGER PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES source(id),
  method    TEXT,
  instruction TEXT NOT NULL,
  observation_id INTEGER REFERENCES observation(id),   -- the attempt that supports it
  status    TEXT NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed', 'active', 'expired')),
  last_validated TEXT,
  expires   TEXT NOT NULL
);
CREATE TABLE calendar_event (      -- [v2] one row per event we keep in a person's calendar
  operation_id TEXT PRIMARY KEY,   -- stable: audience + opportunity + kind; a retry moves the event, never doubles it
  audience_id TEXT NOT NULL REFERENCES audience(id),
  opportunity_id TEXT NOT NULL REFERENCES opportunity(id),
  kind      TEXT NOT NULL CHECK (kind IN ('deadline', 'decision', 'follow_up')),
  starts    TEXT NOT NULL,
  provider_event_id TEXT,          -- returned by the calendar; kept to reconcile
  state     TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'written', 'stale', 'removed'))
);
CREATE TABLE alert (               -- [v2] fired once each; again only on a change, a result, or a missed window
  id        INTEGER PRIMARY KEY,
  audience_id TEXT NOT NULL REFERENCES audience(id),
  opportunity_id TEXT NOT NULL REFERENCES opportunity(id),
  kind      TEXT NOT NULL CHECK (kind IN ('deadline_soon', 'decision_soon', 'decision_overdue', 'result')),
  basis     TEXT NOT NULL,         -- the date or version the alert was computed from
  fired     TEXT NOT NULL,
  UNIQUE (audience_id, opportunity_id, kind, basis)
);

-- ── questions for a person ─────────────────────────────────────────────────────────────────────────────────────
CREATE TABLE question (            -- [v2] raised by agents or the coordinator; answered only by people
  id        INTEGER PRIMARY KEY,
  audience_id TEXT NOT NULL REFERENCES audience(id),
  opportunity_id TEXT REFERENCES opportunity(id),
  kind      TEXT NOT NULL CHECK (kind IN ('result', 'sign_in', 'eligibility', 'rule_proposal', 'other')),
  body      TEXT NOT NULL,         -- "Did the funder reply? No connector reaches that portal."
  reason    TEXT,                  -- why no machine could answer
  owner     TEXT,                  -- who should answer
  due       TEXT,
  raised_by TEXT NOT NULL,
  created   TEXT NOT NULL
);

-- ── projections: the people's own state ────────────────────────────────────────────────────────────────────────
CREATE TABLE tracking (
  audience_id TEXT NOT NULL REFERENCES audience(id),
  opportunity_id TEXT NOT NULL REFERENCES opportunity(id),
  status    TEXT NOT NULL DEFAULT 'new' CHECK (status IN
              ('new', 'conditional', 'applying', 'submitted', 'accepted', 'rejected', 'withdrawn', 'passed', 'excluded')),
  priority  INTEGER,
  condition TEXT,
  next_action TEXT,
  next_check TEXT,
  revision INTEGER NOT NULL DEFAULT 1,
  updated_by TEXT NOT NULL,
  updated   TEXT NOT NULL,
  PRIMARY KEY (audience_id, opportunity_id)
);
CREATE TABLE note (                -- verbatim, append-only
  id        INTEGER PRIMARY KEY,
  audience_id TEXT NOT NULL REFERENCES audience(id),
  opportunity_id TEXT NOT NULL REFERENCES opportunity(id),
  author    TEXT NOT NULL,
  body      TEXT NOT NULL,
  created   TEXT NOT NULL
);
CREATE TABLE submission (
  id        INTEGER PRIMARY KEY,
  audience_id TEXT NOT NULL REFERENCES audience(id),
  opportunity_id TEXT NOT NULL REFERENCES opportunity(id),
  submitted TEXT NOT NULL,
  evidence  TEXT,                  -- "confirmation mail of 4 Nov"
  channel   TEXT,                  -- where the outcome will arrive
  outcome   TEXT CHECK (outcome IN ('accepted', 'rejected', 'waitlisted', 'withdrawn')),
  outcome_at TEXT,
  outcome_basis TEXT CHECK (outcome_basis IN ('user_confirmed', 'outcome_seen'))   -- [v2] silence is never an outcome
);
CREATE TABLE answer (              -- [v2]
  id        INTEGER PRIMARY KEY,
  question_id INTEGER NOT NULL REFERENCES question(id),
  author    TEXT NOT NULL,
  body      TEXT NOT NULL,
  verdict   TEXT CHECK (verdict IN ('answered', 'approved', 'declined', 'dismissed')),
  created   TEXT NOT NULL
);
CREATE TABLE label (               -- [v2] a person's correction of a ranking or rubric call; the only training signal
  id        INTEGER PRIMARY KEY,
  audience_id TEXT NOT NULL REFERENCES audience(id),
  opportunity_id TEXT NOT NULL REFERENCES opportunity(id),
  verdict   TEXT NOT NULL CHECK (verdict IN ('relevant', 'irrelevant', 'wrong_rubric', 'wrong_eligibility')),
  comment   TEXT,
  author    TEXT NOT NULL,
  created   TEXT NOT NULL
);

CREATE TABLE bookmark (
  author TEXT NOT NULL,
  opportunity_id TEXT NOT NULL REFERENCES opportunity(id),
  created TEXT NOT NULL,
  PRIMARY KEY (author, opportunity_id)
);
CREATE TABLE receipt (
  operation_id TEXT PRIMARY KEY,
  provider_id TEXT NOT NULL,
  recorded TEXT NOT NULL
);
CREATE TABLE import_record (
  fingerprint TEXT PRIMARY KEY, imported TEXT NOT NULL
);
CREATE TABLE observation_month (
  source_id TEXT, method TEXT, actor TEXT, month TEXT, outcome TEXT, attempts INTEGER,
  PRIMARY KEY (source_id, method, actor, month, outcome)
);
-- Agent authentication comes from configuration. No plaintext secrets in the database.

-- ── views: what people and reports read ────────────────────────────────────────────────────────────────────────
CREATE VIEW current_version AS
  SELECT v.* FROM opportunity_version v
  WHERE v.id = (SELECT max(id) FROM opportunity_version WHERE opportunity_id = v.opportunity_id);

CREATE VIEW current_fit AS
  SELECT f.* FROM fit f
  WHERE f.id = (SELECT max(id) FROM fit WHERE audience_id = f.audience_id AND opportunity_id = f.opportunity_id);

CREATE VIEW audience_board AS      -- one row per audience, rubric and confirmed call round
  SELECT ar.audience_id, r.ord, r.title AS rubric, o.id AS opportunity_id, o.title, o.link,
         c.deadline_date, c.deadline_utc, c.deadline_local, c.deadline_note,
         c.decision_from, c.decision_to, c.decision_precision, c.decision_basis,
         c.mechanism, c.scope, c.benefit, c.eligibility, c.location, c.focus,
         coalesce(f.eligibility, 'unknown') AS fit_eligibility, f.score AS fit_score, f.reason AS fit_reason,
         coalesce(t.status, 'new') AS status, t.priority, t.condition, t.next_action, t.next_check
  FROM audience_rubric ar
  JOIN rubric r ON r.id = ar.rubric_id
  JOIN opportunity_rubric orb ON orb.rubric_id = ar.rubric_id
  JOIN opportunity o ON o.id = orb.opportunity_id AND o.state = 'confirmed'
  JOIN current_version c ON c.opportunity_id = o.id
  LEFT JOIN current_fit f ON f.audience_id = ar.audience_id AND f.opportunity_id = o.id
  LEFT JOIN tracking t ON t.audience_id = ar.audience_id AND t.opportunity_id = o.id;

CREATE VIEW urgent AS              -- due within 21 days and still actionable; sort by deadline_utc when reading
  SELECT b.* FROM audience_board b JOIN audience a ON a.id=b.audience_id
  WHERE b.deadline_date BETWEEN a.today AND date(a.today, '+20 days')
    AND (b.deadline_utc IS NULL OR b.deadline_utc >= a.now_utc)
    AND status NOT IN ('submitted', 'accepted', 'rejected', 'withdrawn', 'passed', 'excluded');

CREATE VIEW awaiting_decision AS   -- [v2] submitted, no outcome yet; kept after the application deadline passes
  SELECT s.audience_id, s.opportunity_id, o.title, s.submitted, s.evidence, s.channel,
         c.decision_from, c.decision_to, c.decision_precision, c.decision_basis,
         CASE WHEN c.decision_to IS NOT NULL AND c.decision_to < (SELECT today FROM audience WHERE id=s.audience_id) THEN 1 ELSE 0 END AS overdue
  FROM submission s
  JOIN opportunity o ON o.id = s.opportunity_id
  LEFT JOIN current_version c ON c.opportunity_id = s.opportunity_id
  WHERE s.outcome IS NULL;

CREATE VIEW open_question AS       -- [v2] the ask-me backlog
  SELECT q.* FROM question q
  WHERE NOT EXISTS (SELECT 1 FROM answer a WHERE a.question_id = q.id);

CREATE VIEW source_health AS       -- [v2] the coverage section: a source nobody could check is shown, never hidden
  SELECT s.id AS source_id, s.url, s.cadence, s.read_by,
         (SELECT max(at) FROM observation ob WHERE ob.source_id = s.id) AS last_attempt,
         (SELECT max(at) FROM observation ob WHERE ob.source_id = s.id AND ob.outcome = 'ok') AS last_ok,
         (SELECT ob.outcome FROM observation ob WHERE ob.source_id = s.id ORDER BY ob.id DESC LIMIT 1) AS last_outcome
  FROM source s WHERE s.enabled=1;
