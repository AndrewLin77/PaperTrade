# Wolfiehood — Team Wizards (CSE 316)

PERN app for researching real stocks, sharing recommendation lists, and trading with simulated money.

## Layout

| Folder    | What lives there |
|-----------|------------------|
| `shared/` | Pure rules used by server, client and seed generator (TradingRules, ListPolicy, Rating, validators) |
| `server/` | Express API: controllers → services → repositories, middleware, error hierarchy, SQL schema |
| `client/` | React (Vite) app: screens, modals, components, API facade, contexts, Edit List undo/redo |
| `scripts/`| Developer npm scripts: import universe/prices/fundamentals, generate/reset sample data |
| `tests/`  | Playwright e2e specs (one per use-case group) and script/seed specs with recorded fixtures |

## Setup

```bash
npm install
cp .env.example .env        # fill in DATABASE_URL, MASSIVE_API_KEY, EDGAR_USER_AGENT
npm run db:schema
npm run import:universe
npm run import:prices       # ~1 hour first time (5 req/min)
npm run import:fundamentals
npm run seed
npm run dev
```

## Sample data

`npm run seed` fills an empty database with a realistic community: 500 users, 2,000 lists,
20,000 comments, 50,000 trades and 10,000 likes, all traded at real imported closing prices.
It refuses to run if there are any users. `npm run reset` erases **all** users and everything
they made (your own account too), then generates the same data again. Market data is never touched.

| Log in as | Password |
|-----------|----------|
| joe@shmo.com | 12345678 |
| jane@doe.com | abcdefgh |
| any other sample user (`…@example.com`) | wolfiehood |

Both scripts take `--seed <number>` (default 316) and `--size full|test`, e.g.
`npm run reset -- --seed 7 --size test`. The same seed and market data always give the
same data, apart from timestamps, which are placed relative to when you run it.

Tests never use your development database: they use `TEST_DATABASE_URL` (its name must
contain "test"), with invented prices, and `npm run db:schema:test` creates it.
`SEED_FULL=1 npm test` also times a full-size reset.
