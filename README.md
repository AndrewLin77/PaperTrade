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
