// PortfolioRepository — cash, positions and trades. The order-filling methods are meant to run inside
// one transaction (withTx), after lockCash() has locked the user's row.
import { START_CASH, TRADE_PAGE_SIZE, type Holding, type Side, type TradeRow } from '@papertrade/shared';
import { BaseRepository } from './BaseRepository';

/** A security as an order sees it: its id and the latest close the server will fill at. */
export interface PricedSecurity {
  id: number;
  symbol: string;
  name: string;
  close: number | null;
  asOf: string | null;
}

export interface PositionRow {
  symbol: string;
  name: string;
  shares: number;
  avgCost: number;
  close: number | null;
  changePct: number | null;
}

const TRADE_COLUMNS = `t.id, t.executed_at AS "executedAt", t.side, s.symbol, t.shares, t.price, t.total`;

export class PortfolioRepository extends BaseRepository {
  /**
   * The user's cash, locking their row until the transaction ends. Every order for the same user waits
   * here for the one before it, so simultaneous orders can never spend the same cash twice.
   */
  async lockCash(userId: number): Promise<number | null> {
    const row = await this.one<{ cash: number }>('SELECT cash FROM users WHERE id = $1 FOR UPDATE', [userId]);
    return row?.cash ?? null;
  }

  async cash(userId: number): Promise<number | null> {
    const row = await this.one<{ cash: number }>('SELECT cash FROM users WHERE id = $1', [userId]);
    return row?.cash ?? null;
  }

  async setCash(userId: number, cash: number): Promise<void> {
    await this.sql.query('UPDATE users SET cash = $2 WHERE id = $1', [userId, cash]);
  }

  /** Case-insensitive lookup with the latest close; close is null if the security has never been priced. */
  pricedSecurity(symbol: string): Promise<PricedSecurity | null> {
    return this.one<PricedSecurity>(
      `SELECT s.id, s.symbol, s.name, sn.close, sn.as_of AS "asOf"
       FROM securities s LEFT JOIN security_snapshots sn ON sn.security_id = s.id
       WHERE s.symbol = upper($1)`,
      [symbol],
    );
  }

  position(userId: number, securityId: number): Promise<Holding | null> {
    return this.one<Holding>(
      'SELECT shares, avg_cost AS "avgCost" FROM positions WHERE user_id = $1 AND security_id = $2',
      [userId, securityId],
    );
  }

  /** Writes the position after a fill; null removes it (a position with no shares ceases to exist). */
  async savePosition(userId: number, securityId: number, holding: Holding | null): Promise<void> {
    if (!holding) {
      await this.sql.query('DELETE FROM positions WHERE user_id = $1 AND security_id = $2', [userId, securityId]);
      return;
    }
    await this.sql.query(
      `INSERT INTO positions (user_id, security_id, shares, avg_cost) VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, security_id) DO UPDATE SET shares = EXCLUDED.shares, avg_cost = EXCLUDED.avg_cost`,
      [userId, securityId, holding.shares, holding.avgCost],
    );
  }

  async insertTrade(t: {
    userId: number; securityId: number; side: Side; shares: number; price: number; total: number; priceDate: string;
  }): Promise<number> {
    const row = await this.one<{ id: number }>(
      `INSERT INTO trades (user_id, security_id, side, shares, price, total, price_date)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [t.userId, t.securityId, t.side, t.shares, t.price, t.total, t.priceDate],
    );
    return row!.id;
  }

  async trade(id: number): Promise<TradeRow> {
    const row = await this.one<TradeRow>(
      `SELECT ${TRADE_COLUMNS} FROM trades t JOIN securities s ON s.id = t.security_id WHERE t.id = $1`,
      [id],
    );
    return row!;
  }

  /** Every position with its latest close, by symbol. */
  positions(userId: number): Promise<PositionRow[]> {
    return this.many<PositionRow>(
      `SELECT s.symbol, s.name, p.shares, p.avg_cost AS "avgCost", sn.close, sn.change_pct AS "changePct"
       FROM positions p
       JOIN securities s ON s.id = p.security_id
       LEFT JOIN security_snapshots sn ON sn.security_id = p.security_id
       WHERE p.user_id = $1
       ORDER BY s.symbol`,
      [userId],
    );
  }

  /** One page of trades, newest first (trades_user_time_idx), plus the total count. */
  async trades(userId: number, page: number): Promise<{ rows: TradeRow[]; total: number }> {
    const [rows, count] = await Promise.all([
      this.many<TradeRow>(
        `SELECT ${TRADE_COLUMNS} FROM trades t JOIN securities s ON s.id = t.security_id
         WHERE t.user_id = $1
         ORDER BY t.executed_at DESC, t.id DESC
         LIMIT $2 OFFSET $3`,
        [userId, TRADE_PAGE_SIZE, (page - 1) * TRADE_PAGE_SIZE],
      ),
      this.one<{ total: number }>('SELECT count(*)::int AS total FROM trades WHERE user_id = $1', [userId]),
    ]);
    return { rows, total: count?.total ?? 0 };
  }

  /** Every trade, newest first (capped, so one request cannot read an unbounded history). */
  allTrades(userId: number, cap = 100_000): Promise<TradeRow[]> {
    return this.many<TradeRow>(
      `SELECT ${TRADE_COLUMNS} FROM trades t JOIN securities s ON s.id = t.security_id
       WHERE t.user_id = $1
       ORDER BY t.executed_at DESC, t.id DESC
       LIMIT $2`,
      [userId, cap],
    );
  }

  /** Erases positions and trades and restores the starting cash. Lists and comments are untouched. */
  async reset(userId: number): Promise<void> {
    await this.sql.query('DELETE FROM positions WHERE user_id = $1', [userId]);
    await this.sql.query('DELETE FROM trades WHERE user_id = $1', [userId]);
    await this.sql.query('UPDATE users SET cash = $2 WHERE id = $1', [userId, START_CASH]);
  }
}
