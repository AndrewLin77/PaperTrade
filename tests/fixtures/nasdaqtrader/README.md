Invented Nasdaq Trader symbol directories in the real file format, for tests/scripts/scripts.spec.ts. The symbols beyond the Dow 30,
BRK.B, QQQ and SPY are invented fillers (NQ…, NY…, NX…), and every CIK is invented. Counts the tests rely on:
nasdaqlisted.txt 1,109 rows (2 + 5 test issues, 51 ETFs); otherlisted.txt 327 rows (1 test issue); the
S&P file 432 rows, one of which (GONE) is in neither directory.
