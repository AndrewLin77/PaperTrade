// Rebuilds security_snapshots from daily_prices. Called after every price import.
import type { Queryable } from './Database';

export async function rebuildSnapshots(db: Queryable): Promise<number> {
  await db.query('DELETE FROM security_snapshots');
  const res = await db.query(`
    INSERT INTO security_snapshots (
      security_id, as_of, close, prev_close, change, change_pct, open, high, low, volume,
      avg_volume_3m, high_52w, low_52w, return_1w, return_1m, return_3m, return_6m, return_1y)
    SELECT s.id, cur.trade_date, cur.close, prev.close,
           cur.close - prev.close,
           CASE WHEN prev.close > 0 THEN cur.close / prev.close - 1 END,
           cur.open, cur.high, cur.low, cur.volume,
           agg.avg_volume_3m, agg.high_52w, agg.low_52w,
           CASE WHEN r1w.close > 0 THEN cur.close / r1w.close - 1 END,
           CASE WHEN r1m.close > 0 THEN cur.close / r1m.close - 1 END,
           CASE WHEN r3m.close > 0 THEN cur.close / r3m.close - 1 END,
           CASE WHEN r6m.close > 0 THEN cur.close / r6m.close - 1 END,
           CASE WHEN r1y.close > 0 THEN cur.close / r1y.close - 1 END
    FROM securities s
    CROSS JOIN LATERAL (
      SELECT * FROM daily_prices d WHERE d.security_id = s.id ORDER BY trade_date DESC LIMIT 1
    ) cur
    LEFT JOIN LATERAL (
      SELECT close FROM daily_prices d
      WHERE d.security_id = s.id AND d.trade_date < cur.trade_date
      ORDER BY trade_date DESC LIMIT 1
    ) prev ON true
    CROSS JOIN LATERAL (
      SELECT round(avg(volume) FILTER (WHERE trade_date > cur.trade_date - interval '3 months'))::bigint AS avg_volume_3m,
             max(high) AS high_52w,
             min(low)  AS low_52w
      FROM daily_prices d
      WHERE d.security_id = s.id AND d.trade_date > cur.trade_date - interval '1 year'
    ) agg
    -- A return is NULL (shown as "—") when there is no close that far back.
    LEFT JOIN LATERAL (SELECT close FROM daily_prices d WHERE d.security_id = s.id
      AND d.trade_date <= cur.trade_date - interval '7 days'  ORDER BY trade_date DESC LIMIT 1) r1w ON true
    LEFT JOIN LATERAL (SELECT close FROM daily_prices d WHERE d.security_id = s.id
      AND d.trade_date <= cur.trade_date - interval '1 month'  ORDER BY trade_date DESC LIMIT 1) r1m ON true
    LEFT JOIN LATERAL (SELECT close FROM daily_prices d WHERE d.security_id = s.id
      AND d.trade_date <= cur.trade_date - interval '3 months' ORDER BY trade_date DESC LIMIT 1) r3m ON true
    LEFT JOIN LATERAL (SELECT close FROM daily_prices d WHERE d.security_id = s.id
      AND d.trade_date <= cur.trade_date - interval '6 months' ORDER BY trade_date DESC LIMIT 1) r6m ON true
    LEFT JOIN LATERAL (SELECT close FROM daily_prices d WHERE d.security_id = s.id
      AND d.trade_date <= cur.trade_date - interval '1 year'   ORDER BY trade_date DESC LIMIT 1) r1y ON true
  `);
  return res.rowCount ?? 0;
}
