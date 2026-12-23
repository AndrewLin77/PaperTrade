<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/logo-dark.svg">
    <img src="docs/brand/logo.svg" alt="PaperTrade" width="420">
  </picture>
</h1>

<p align="center">
  <a href="https://github.com/AndrewLin77/PaperTrade/actions/workflows/ci.yml"><img src="https://github.com/AndrewLin77/PaperTrade/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://github.com/AndrewLin77/PaperTrade/actions/workflows/deploy.yml"><img src="https://github.com/AndrewLin77/PaperTrade/actions/workflows/deploy.yml/badge.svg" alt="Deploy"></a>
  <a href="https://github.com/AndrewLin77/PaperTrade/actions/workflows/codeql.yml"><img src="https://github.com/AndrewLin77/PaperTrade/actions/workflows/codeql.yml/badge.svg" alt="CodeQL"></a>
</p>

A full-stack paper-trading platform: research real US stocks, publish rated recommendation lists,
and trade with $100,000 of simulated money against real daily closing prices.

**Live demo: https://d2gw7gujmt1i0p.cloudfront.net** · log in as `joe@shmo.com` / `12345678` to look
around a demo account (read-only), or create your own account to trade. A non-commercial project;
prices come from Massive's free plan.

**App:** TypeScript · React · Vite · Node.js · Express · PostgreSQL<br>
**Cloud:** AWS (CloudFront, EC2, RDS, S3, Lambda, EventBridge, SSM, CloudWatch) · Terraform · Docker<br>
**Quality:** GitHub Actions CI/CD · Vitest · Playwright · CodeQL · tflint · Trivy

## Features

- **Markets.** About 5,900 real stocks and ETFs with S&P 500, Dow 30 and NASDAQ membership and
  sectors. Index summaries computed from closing prices, top movers, sector performance, and a
  searchable, filterable stock screener.
- **Stock pages.** Price statistics, 52-week range, 1-month to 1-year returns, and fundamentals
  (revenue, EPS and more) from each company's latest annual SEC filing.
- **Paper trading.** Buy and sell at real closing prices with a live order estimate, then track
  positions, gains and full trade history in a portfolio.
- **Recommendation lists.** Build lists of stocks rated from Strong Buy to Strong Sell, using an editor
  with undo/redo. Browse, search, like and comment on other people's lists.
- **Social and rankings.** Threaded comments on stocks and lists, a Trending page scored from
  community ratings, and an investor leaderboard with public profiles.
- **Accounts.** Sign-up and login with bcrypt-hashed passwords, Postgres-backed sessions, avatar
  uploads, and a guest mode for browsing.
- **Downloads.** Any list you can see, and your own trade history, as CSV or JSON.

## Architecture

The client is static files in S3 and the API is one Docker container on EC2, both behind one
CloudFront distribution, so the app and its API share one HTTPS origin and API calls need no CORS.
PostgreSQL runs on RDS in private subnets. The VPC has no NAT gateway, which keeps the whole
deployment in the AWS free tier.

```mermaid
flowchart TB
  user(["Browser"])

  subgraph aws["AWS · us-east-1"]
    cf["CloudFront<br>HTTPS · security headers"]
    web[("S3 web<br>React build")]
    media[("S3 media<br>avatars · uploads · exports")]

    subgraph vpc["VPC · no NAT gateway"]
      api["EC2 · Docker<br>Express API<br><i>public subnet, CloudFront only</i>"]
      rds[("RDS PostgreSQL 18<br><i>private subnets</i>")]
      load["λ load-prices<br><i>private subnets</i>"]
    end

    subgraph jobs["Daily price import"]
      sched["EventBridge Scheduler<br>weekdays 18:30 ET"]
      fetch["λ fetch-prices"]
      raw[("S3 raw<br>price archive")]
    end
  end

  massive[["Massive API"]]

  user -- "HTTPS" --> cf
  cf -- "/*" --> web
  cf -- "/avatars/*" --> media
  cf -- "/api/*" --> api
  user -. "pre-signed PUT / GET" .-> media
  api -- "TLS verify-full" --> rds
  sched --> fetch
  fetch --> massive
  fetch -- "&lt;date&gt;.json" --> raw
  raw -- "ObjectCreated" --> load
  load -- "TLS verify-full" --> rds
```

- **CloudFront** routes `/api/*` to the API host, `/avatars/*` to the media bucket and everything else
  to the client. The host's security group admits only CloudFront's address ranges; there is no SSH.
- **The browser uploads and downloads files directly** with short-lived pre-signed S3 URLs that the API
  signs, so file bytes never pass through the API.
- **Prices arrive by themselves.** Each weekday evening a Lambda outside the VPC fetches the day from
  Massive into an S3 archive. The new file starts a second Lambda inside the VPC, which loads it into
  PostgreSQL. One Lambda can't do both for free: inside the VPC it would need a NAT gateway to reach the
  internet, and outside it can't reach the database.
- **Configuration and secrets** are SSM parameters, which the host reads at each deploy. Both database
  clients verify the RDS certificate (`sslmode=verify-full`).
- Everything is Terraform in [`infra/`](infra/README.md): eight modules, remote state with S3 locking.

### Delivery

```mermaid
flowchart TB
  pr["Pull request or push"] --> ci
  subgraph ci["CI"]
    direction LR
    c1["tsc · builds<br>Docker image"]
    c2["Vitest on<br>Postgres + S3Mock"]
    c3["Playwright<br>end-to-end"]
    c4["Terraform fmt · validate<br>tflint · Trivy"]
    c5["CodeQL"]
    c1 ~~~ c2 ~~~ c3 ~~~ c4 ~~~ c5
  end
  ci -- "merged to main, CI green" --> deploy
  subgraph deploy["Deploy · GitHub OIDC role, no stored AWS keys"]
    direction LR
    d1["Image<br>→ ECR"] --> d2["SSM Run Command:<br>migrate, swap container,<br>health check, roll back"] --> d3["Lambda<br>code"] --> d4["Client → S3<br>CloudFront invalidation"] --> d5["Smoke<br>test"]
  end
```

Every pull request runs the whole suite. A merge to `main` deploys itself: GitHub Actions assumes an
IAM role through OIDC (no AWS keys stored in GitHub), and a release that fails its health check rolls
back to the previous image.

## Engineering highlights

- **Infrastructure as code.** The AWS stack is Terraform modules (network, database, storage, app,
  edge, jobs, observability, deploy role), linted with tflint and scanned with Trivy in CI. Each role
  gets only the permissions it needs, and each finding accepted to stay free is listed with its reason.
- **Zero-key CI/CD.** Deploys assume a role through GitHub OIDC, restricted to this repository's
  `production` environment. The release script applies migrations, swaps the container, waits for
  the health check, and restarts the previous image if the new one is not healthy.
- **Production hardening.** zod-validated configuration that fails at start-up, Helmet with a strict
  CSP, an Origin check against CSRF, per-route rate limits (logins, sign-ups, trades, comments,
  uploads), structured JSON logs with request IDs, liveness and readiness checks, and graceful
  shutdown on SIGTERM.
- **Real market data pipeline.** Idempotent importers pull the security universe (NASDAQ Trader,
  S&P 500 list), daily prices (Massive, formerly Polygon.io) and fundamentals (SEC EDGAR XBRL). Each
  run is a single transaction that writes nothing on failure. A rate limiter respects the free
  plan's 5 requests a minute, and the price import can be stopped and resumed: it fetches only the
  dates it is missing.
- **Scheduled, serverless price import.** In AWS, EventBridge Scheduler runs a Lambda each weekday
  evening that saves the day's prices to an S3 archive; the new file triggers a second Lambda inside the
  VPC that loads it into PostgreSQL with the same importer the CLI uses. Splitting the two avoids a NAT
  gateway, so it stays free, and any day can be loaded again from its archived file.
- **Layered API.** Controllers → services → repositories, with a typed error hierarchy, request
  validation and SQL migrations.
- **Shared domain rules.** Trading rules, list policy and validators live in one `shared/` package
  used by the server, the client and the seed generator, so every layer enforces the same rules.
- **Direct-to-S3 files.** Avatars go from the browser straight to S3 through pre-signed URLs signed
  for one exact type and size; the API then reads the first bytes back and accepts only real PNG, JPEG
  or WebP images. Downloads are written to private storage and handed out as 5-minute pre-signed links,
  with CSV cells protected against spreadsheet formula injection.
- **Public demo, safely.** The sample accounts' passwords are published, so on the live site they are
  read-only: one middleware refuses every write by a demo account unless it is on a short list of
  allowed actions, so new routes are covered by default.
- **Static security analysis.** GitHub CodeQL scans every push and pull request, plus a weekly run,
  with the `security-extended` query suite (injection, XSS, path traversal, insecure
  session and cookie handling, and more).
- **Realistic sample data.** A deterministic, seeded generator creates 500 users, 2,000 lists,
  20,000 comments, 50,000 trades and 10,000 likes. Every sample trade happens at a real imported
  price and follows the trading rules.
- **Tests.** About 180 unit, integration, importer, seed and Lambda tests (Vitest) run against an
  invented market with provider-format fixtures, so they need no keys and no network. 64 Playwright
  end-to-end tests cover each use-case group. CI runs them all against real PostgreSQL and S3Mock
  service containers.

## Background

PaperTrade began as a two-person final project for a full-stack web development course, where I
designed and built most of the app: the database schema, all three data importers, accounts,
markets and stock pages, trading and the portfolio, recommendation lists, rankings, sample data,
and the end-to-end test suite. My teammate built the first version of the server-side comments and
likes. I now maintain and extend it independently.

---

## Running it locally

From a fresh clone to the running app takes about **10 minutes** with the quick price import, or
about **1 hour** with a full year of prices, almost all of it waiting on the price provider's
free-plan limit of 5 requests a minute.

### 1. Install the prerequisites

- **Node.js 20 or later** (https://nodejs.org)
- **PostgreSQL**, running locally (https://www.postgresql.org/download; developed on version 18).
  You need a user that can create databases; the default `postgres` superuser is fine.
- **Docker**, for the local file storage (S3Mock, an S3 stand-in) that avatars and downloads use
  (https://www.docker.com/products/docker-desktop). Without it everything else works.
- **Google Chrome**, only for the end-to-end tests

### 2. Get two keys (about 5 minutes, both free)

| Key | How to get it | Used for |
|-----|---------------|----------|
| **Massive API key** | Create a free account at https://massive.com (formerly Polygon.io) and copy your API key from your dashboard. The free plan is enough. | Daily stock prices |
| **SEC EDGAR User-Agent** | Nothing to sign up for. The SEC only asks every program to identify itself with a name and email, e.g. `Jane Doe jane@example.com`. | Company fundamentals (revenue, EPS, …) |

### 3. Clone, install and configure (about 2 minutes)

```bash
git clone https://github.com/AndrewLin77/PaperTrade.git
cd PaperTrade
npm install
cp .env.example .env          # Windows Command Prompt: copy .env.example .env
```

Open `.env` and fill it in:

| Variable | What to put |
|----------|-------------|
| `DATABASE_URL` | `postgres://USER:PASSWORD@localhost:5432/papertrade`, with your PostgreSQL user and password. The database is created for you |
| `TEST_DATABASE_URL` | The same, with a database name containing "test", e.g. `…/papertrade_test`. Only the tests use it |
| `SESSION_SECRET` | Any long random string |
| `PORT` | Leave as `4000` |
| `NODE_ENV` | Leave as `dev` |
| `MASSIVE_API_KEY` | Your Massive key |
| `EDGAR_USER_AGENT` | Your name and email, e.g. `Jane Doe jane@example.com` |
| `S3_BUCKET`, `S3_ENDPOINT` | Leave as `papertrade-media` and `http://localhost:9090` (the local file storage) |

`npm install` may warn that it skipped esbuild's install scripts; that is harmless.

### 4. Load the data

Run these in order. Each prints what it did and how long it took. If one fails, it writes nothing
and tells you what to fix, so you can simply run it again.

| Step | Command | Time | What it does |
|------|---------|------|--------------|
| 1 | `npm run db:schema` | seconds | Creates the database and its tables |
| 2 | `npm run import:universe` | seconds | About 5,900 stocks and ETFs, with S&P 500, Dow 30 and NASDAQ membership and sectors |
| 3 | `npm run import:prices` | **~55 min** | A year of daily closing prices (272 requests at 5 a minute) |
|   | *or, to start sooner:* `npm run import:prices -- --days 14` | **~3 min** | The last two weeks only; see below |
| 4 | `npm run import:fundamentals` | ~1 min | The latest annual report of every company that files one (over 3,000) |
| 5 | `npm run seed` | under a minute | 500 sample users, 2,000 lists, 20,000 comments, 50,000 trades, 10,000 likes |

**The quick way:** with `--days 14` everything works, but statistics that need more history (52-week
high and low, 1-month to 1-year returns) show a dash. To fill them in later, stop the app, run
`npm run import:prices` with no options, and it fetches only the older dates it doesn't have yet. You
can stop the price import at any time and run it again to continue where it stopped.

### 5. Run it

```bash
docker compose up -d s3   # local file storage for avatars and downloads; leave it running
npm run dev
```

Open **http://localhost:5173** (the API runs on port 4000). Log in as one of the sample users:

| Email | Password |
|-------|----------|
| joe@shmo.com | 12345678 |
| jane@doe.com | abcdefgh |
| any other sample user | papertrade |

The other 498 sample users' emails have the form `first.last.N@example.com`; the app never shows
email addresses, so Joe and Jane are the easiest to use. Or choose **Continue as Guest**, or create
your own account. Things to try: Markets → find a stock → Trade; Lists → Create List; Trending;
Investors.

### Or run the production build in Docker

```bash
docker compose up --build
```

This builds the same image that runs in production (the API and the built client, with no TypeScript
tooling), applies migrations to a Postgres container, and serves the app at **http://localhost:8080**.
The database starts empty. Load it from your machine through port 5433, e.g.
`DATABASE_URL=postgres://postgres:postgres@localhost:5433/papertrade npm run import:universe`, then the other
steps in section 4. To use your existing database instead, set
`COMPOSE_DATABASE_URL=postgres://USER:PASSWORD@host.docker.internal:5432/papertrade`.

### Or deploy it to AWS

[`infra/`](infra/README.md) defines the whole AWS deployment in Terraform: CloudFront in front of the
client in S3 and the API on EC2, RDS PostgreSQL, the S3 media bucket, the scheduled price-import
Lambdas, alarms and a budget alert, sized for the free tier (see [Architecture](#architecture)).
GitHub Actions deploys every push to `main` that passes CI, assuming an IAM role through OIDC.
[infra/README.md](infra/README.md) walks through the first setup, and what it costs after the free
period (about $25 a month; `terraform destroy` takes it all down).

The sample users' passwords above are public, so a deployment sets `DEMO_READ_ONLY=true`: anyone can
log in as Joe or Jane and look around, but the server refuses those accounts' trades, lists, comments
and account changes, and a banner suggests creating an account instead. Locally the setting is off.

## If something goes wrong

| You see | Do this |
|---------|---------|
| `MASSIVE_API_KEY is not set` or `Massive refused … (HTTP 401/403)` | Check the key in `.env`. The message ends with Massive's own reason; a date older than your plan's history is also refused, so try a smaller `--days` |
| `[1/…] <today's date>: not published yet, will retry next run` | Normal. Today's prices appear after the market closes; the other dates are imported, and today is fetched next time |
| `EDGAR_USER_AGENT is not set` or `The SEC refused … (HTTP 403)` | Put a name **and** an email in `EDGAR_USER_AGENT` |
| `password authentication failed` or `ECONNREFUSED` | Check that PostgreSQL is running and that the user and password in `DATABASE_URL` are right |
| `There are no stocks yet`, `No securities in the database` or `There is no market data to trade at` | Run the steps in section 4 in order |
| `npm run seed` says `There are already … users` | Use `npm run reset` instead (it replaces all users; see below) |
| "Something went wrong" in the app after pulling new code | Run `npm run db:schema` again: it applies only new migrations |
| Port 4000 or 5173 already in use | Stop the other program. If you must change `PORT`, start the app with `API_PORT` set to the same number |

## Sample data

`npm run seed` fills an empty database. It refuses to run if there are any users. `npm run reset`
erases **all** users and everything they made (your own accounts too), then generates the sample
data again. Market data is never touched. Both take `--seed <number>` (default 316) and
`--size full|test`, e.g. `npm run reset -- --seed 7 --size test`. The same seed and market data
always give the same data, apart from timestamps, which are placed relative to when you run it.
Every sample trade was made at a real imported closing price and follows the trading rules.

## Keeping the data current

Rerun `npm run import:prices` (it fetches only the days you don't have) and, now and then,
`npm run import:fundamentals` (it replaces the old figures). `npm run import:universe` is safe to
rerun and never duplicates. `npm run snapshots` rebuilds the per-stock summaries from stored prices,
though the price import already does this. (In AWS, new prices arrive by themselves every weekday
evening: see [infra/README.md](infra/README.md#5-new-prices-every-day).)

Price data must not be committed or redistributed: each person imports their own copy with their own
key. `.env`, `data/` and database dumps are ignored by git.

## Tests

Tests never touch your development database. They use `TEST_DATABASE_URL`, with an invented market
of 32 securities and invented prices, so they need no keys and no network.

```bash
npm run db:schema:test   # once (and again after pulling new migrations)
npm test                 # unit, integration, import and seed tests (Vitest), about 10 seconds
npm run test:e2e         # end-to-end tests (Playwright), about 1 minute
```

- Without `TEST_DATABASE_URL`, `npm test` skips the database tests and runs the rest.
- `npm run test:e2e` starts its own API (port 4100) and app (port 5174) on the test database, so it
  can run alongside `npm run dev`. The sample data is reset before every test.
- They need the local file storage running (`docker compose up -d s3`). `npm test` also checks the
  S3 code against it when you set `S3_TEST_ENDPOINT=http://localhost:9090`.
- It uses your installed Google Chrome. To use Playwright's own browser instead, run
  `npx playwright install chromium` once, then `PW_CHANNEL=chromium npm run test:e2e`.
- `SEED_FULL=1 npm test` also times a full-size reset and the rankings on full-size data.
- In Windows PowerShell, set a variable for one command like this:
  `$env:SEED_FULL='1'; npm test` (then `Remove-Item Env:SEED_FULL`).
- `npm run build` checks that the client compiles for production.

## Project layout

| Folder    | What lives there |
|-----------|------------------|
| `shared/` | Pure rules used by server, client and seed generator (TradingRules, ListPolicy, Rating, validators) |
| `server/` | Express API: controllers → services → repositories, middleware, error hierarchy, SQL migrations |
| `client/` | React (Vite) app: screens, modals, components, API facade, contexts, Edit List undo/redo |
| `scripts/`| Developer npm scripts: import universe/prices/fundamentals, generate/reset sample data |
| `lambdas/`| The AWS price import: fetch-prices (Massive → S3 archive) and load-prices (S3 → PostgreSQL), bundled by `npm run build:lambdas` |
| `infra/`  | Terraform for the AWS deployment ([infra/README.md](infra/README.md)) |
| `tests/`  | Unit and integration tests (Vitest), import and seed tests with fixtures in each provider's format, and Playwright end-to-end specs (one per use-case group) |
