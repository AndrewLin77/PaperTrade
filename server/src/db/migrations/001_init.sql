-- PaperTrade schema (design doc §1 Data Diagram)
CREATE EXTENSION IF NOT EXISTS citext;

CREATE TYPE security_type AS ENUM ('stock', 'etf');
CREATE TYPE trade_side    AS ENUM ('buy', 'sell');

------------------------------------------------------------
-- Market data (written only by the import scripts)
------------------------------------------------------------
CREATE TABLE securities (
  id          SERIAL PRIMARY KEY,
  symbol      VARCHAR(12)   NOT NULL UNIQUE,
  name        TEXT          NOT NULL,
  exchange    VARCHAR(12)   NOT NULL,
  type        security_type NOT NULL,
  sector      TEXT,
  in_sp500    BOOLEAN       NOT NULL DEFAULT false,
  in_dow30    BOOLEAN       NOT NULL DEFAULT false,
  in_nasdaq   BOOLEAN       NOT NULL DEFAULT false,
  cik         INTEGER,
  updated_at  TIMESTAMPTZ   NOT NULL DEFAULT now()
);
CREATE INDEX securities_sector_idx ON securities (sector) WHERE sector IS NOT NULL;
CREATE INDEX securities_sp500_idx  ON securities (id) WHERE in_sp500;
CREATE INDEX securities_dow30_idx  ON securities (id) WHERE in_dow30;
CREATE INDEX securities_nasdaq_idx ON securities (id) WHERE in_nasdaq;
CREATE INDEX securities_cik_idx    ON securities (cik) WHERE cik IS NOT NULL;

-- ~1.26M rows/year. security_id first clusters one stock's history together.
CREATE TABLE daily_prices (
  security_id INTEGER       NOT NULL REFERENCES securities (id) ON DELETE CASCADE,
  trade_date  DATE          NOT NULL,
  open        NUMERIC(14,4) NOT NULL,
  high        NUMERIC(14,4) NOT NULL,
  low         NUMERIC(14,4) NOT NULL,
  close       NUMERIC(14,4) NOT NULL,
  volume      BIGINT        NOT NULL,
  PRIMARY KEY (security_id, trade_date)
);
CREATE INDEX daily_prices_date_idx ON daily_prices (trade_date);

-- One row per finished import date; holidays are recorded with row_count = 0.
CREATE TABLE import_dates (
  trade_date  DATE        PRIMARY KEY,
  row_count   INTEGER     NOT NULL,
  finished_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Summary per security, rebuilt after every price import. Returns/changes are fractions (0.0123 = 1.23%).
CREATE TABLE security_snapshots (
  security_id   INTEGER PRIMARY KEY REFERENCES securities (id) ON DELETE CASCADE,
  as_of         DATE          NOT NULL,
  close         NUMERIC(14,4) NOT NULL,
  prev_close    NUMERIC(14,4),
  change        NUMERIC(14,4),
  change_pct    NUMERIC(12,6),
  open          NUMERIC(14,4),
  high          NUMERIC(14,4),
  low           NUMERIC(14,4),
  volume        BIGINT,
  avg_volume_3m BIGINT,
  high_52w      NUMERIC(14,4),
  low_52w       NUMERIC(14,4),
  return_1w     NUMERIC(12,6),
  return_1m     NUMERIC(12,6),
  return_3m     NUMERIC(12,6),
  return_6m     NUMERIC(12,6),
  return_1y     NUMERIC(12,6)
);
CREATE INDEX snapshots_close_idx      ON security_snapshots (close);
CREATE INDEX snapshots_change_pct_idx ON security_snapshots (change_pct);
CREATE INDEX snapshots_volume_idx     ON security_snapshots (volume);

CREATE TABLE fundamentals (
  security_id         INTEGER PRIMARY KEY REFERENCES securities (id) ON DELETE CASCADE,
  fiscal_period_end   DATE NOT NULL,
  revenue             NUMERIC(20,2),
  net_income          NUMERIC(20,2),
  eps_diluted         NUMERIC(12,4),
  total_assets        NUMERIC(20,2),
  total_liabilities   NUMERIC(20,2),
  stockholders_equity NUMERIC(20,2),
  shares_outstanding  BIGINT
);

------------------------------------------------------------
-- Users, sessions, portfolios
------------------------------------------------------------
CREATE TABLE users (
  id              SERIAL PRIMARY KEY,
  email           CITEXT        NOT NULL UNIQUE,
  username        VARCHAR(40)   NOT NULL CHECK (btrim(username) <> ''),
  password_hash   TEXT          NOT NULL,
  share_portfolio BOOLEAN       NOT NULL DEFAULT true,
  cash            NUMERIC(14,2) NOT NULL DEFAULT 100000 CHECK (cash >= 0),
  avatar_version  INTEGER       NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ   NOT NULL DEFAULT now()
);
CREATE INDEX users_username_idx ON users (lower(username));

-- Kept apart from users so leaderboard/directory queries never read image pages.
CREATE TABLE user_avatars (
  user_id   INTEGER     PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  mime_type VARCHAR(20) NOT NULL,
  data      BYTEA       NOT NULL
);

-- connect-pg-simple's table
CREATE TABLE session (
  sid    VARCHAR      NOT NULL PRIMARY KEY,
  sess   JSON         NOT NULL,
  expire TIMESTAMP(6) NOT NULL
);
CREATE INDEX session_expire_idx ON session (expire);

CREATE TABLE positions (
  user_id     INTEGER       NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  security_id INTEGER       NOT NULL REFERENCES securities (id),
  shares      INTEGER       NOT NULL CHECK (shares > 0),
  avg_cost    NUMERIC(14,4) NOT NULL,
  PRIMARY KEY (user_id, security_id)
);

CREATE TABLE trades (
  id          BIGSERIAL PRIMARY KEY,
  user_id     INTEGER       NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  security_id INTEGER       NOT NULL REFERENCES securities (id),
  side        trade_side    NOT NULL,
  shares      INTEGER       NOT NULL CHECK (shares > 0),
  price       NUMERIC(14,4) NOT NULL,
  total       NUMERIC(16,2) NOT NULL,
  price_date  DATE          NOT NULL,
  executed_at TIMESTAMPTZ   NOT NULL DEFAULT now()
);
CREATE INDEX trades_user_time_idx ON trades (user_id, executed_at DESC);

------------------------------------------------------------
-- Recommendation lists
------------------------------------------------------------
CREATE TABLE lists (
  id             SERIAL PRIMARY KEY,
  owner_id       INTEGER       NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  description    VARCHAR(2000) NOT NULL DEFAULT '',
  published_at   TIMESTAMPTZ,                       -- NULL = draft
  copied_from_id INTEGER       REFERENCES lists (id) ON DELETE SET NULL,
  created_at     TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ   NOT NULL DEFAULT now(),
  item_count     INTEGER       NOT NULL DEFAULT 0,
  like_count     INTEGER       NOT NULL DEFAULT 0,
  comment_count  INTEGER       NOT NULL DEFAULT 0
);
CREATE INDEX lists_owner_published_idx ON lists (owner_id, published_at);
CREATE INDEX lists_published_likes_idx    ON lists (published_at, like_count)    WHERE published_at IS NOT NULL;
CREATE INDEX lists_published_comments_idx ON lists (published_at, comment_count) WHERE published_at IS NOT NULL;

-- rating: Strong Buy 2, Buy 1, Hold 0, Sell -1, Strong Sell -2
CREATE TABLE list_items (
  list_id      INTEGER       NOT NULL REFERENCES lists (id) ON DELETE CASCADE,
  security_id  INTEGER       NOT NULL REFERENCES securities (id),
  position     SMALLINT      NOT NULL,
  rating       SMALLINT      NOT NULL CHECK (rating BETWEEN -2 AND 2),
  target_price NUMERIC(14,4) CHECK (target_price > 0),
  note         VARCHAR(500),
  PRIMARY KEY (list_id, security_id),
  CONSTRAINT list_items_position_uq UNIQUE (list_id, position) DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX list_items_security_idx ON list_items (security_id);

CREATE TABLE list_likes (
  list_id    INTEGER     NOT NULL REFERENCES lists (id) ON DELETE CASCADE,
  user_id    INTEGER     NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (list_id, user_id)
);

------------------------------------------------------------
-- Comments (on a security XOR a list; one level of replies)
------------------------------------------------------------
CREATE TABLE comments (
  id          SERIAL PRIMARY KEY,
  author_id   INTEGER       NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  security_id INTEGER       REFERENCES securities (id),
  list_id     INTEGER       REFERENCES lists (id) ON DELETE CASCADE,
  parent_id   INTEGER       REFERENCES comments (id) ON DELETE CASCADE,
  body        VARCHAR(1000) NOT NULL CHECK (btrim(body) <> ''),
  created_at  TIMESTAMPTZ   NOT NULL DEFAULT now(),
  edited_at   TIMESTAMPTZ,
  like_count  INTEGER       NOT NULL DEFAULT 0,
  CONSTRAINT comments_one_target CHECK ((security_id IS NULL) <> (list_id IS NULL))
);
CREATE INDEX comments_security_idx ON comments (security_id, created_at) WHERE security_id IS NOT NULL;
CREATE INDEX comments_list_idx     ON comments (list_id, created_at)     WHERE list_id IS NOT NULL;
CREATE INDEX comments_parent_idx   ON comments (parent_id) WHERE parent_id IS NOT NULL;
CREATE INDEX comments_author_idx   ON comments (author_id);

CREATE TABLE comment_likes (
  comment_id INTEGER     NOT NULL REFERENCES comments (id) ON DELETE CASCADE,
  user_id    INTEGER     NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (comment_id, user_id)
);

------------------------------------------------------------
-- Each user's current opinion of each stock: the rating in their most
-- recently published list that includes it (spec 2.22). Drafts never count.
------------------------------------------------------------
CREATE VIEW current_opinions AS
SELECT DISTINCT ON (l.owner_id, li.security_id)
       l.owner_id AS user_id,
       li.security_id,
       li.rating,
       li.target_price,
       l.id AS list_id,
       l.published_at
FROM lists l
JOIN list_items li ON li.list_id = l.id
WHERE l.published_at IS NOT NULL
ORDER BY l.owner_id, li.security_id, l.published_at DESC, l.id DESC;
