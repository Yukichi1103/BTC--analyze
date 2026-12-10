"""Collect closed UTC daily BTC/JPY bars and run a reproducible baseline."""
import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
import sqlite3
import time

import httpx

DB = Path(__file__).parent / "data" / "history.db"
DAY = 86_400_000


def collect(db, start_year):
    now = datetime.now(timezone.utc)
    cutoff = int(now.timestamp() * 1000) // DAY * DAY
    with httpx.Client(timeout=12) as client:
        for year in range(start_year, now.year + 1):
            response = client.get(f"https://public.bitbank.cc/btc_jpy/candlestick/1day/{year}")
            response.raise_for_status()
            payload = response.json()
            if payload["success"] != 1:
                raise RuntimeError(f"bitbank rejected year {year}")
            rows = []
            for opening, high, low, close, volume, timestamp in payload["data"]["candlestick"][0]["ohlcv"]:
                if timestamp < cutoff:
                    rows.append((timestamp, float(opening), float(high), float(low), float(close), float(volume)))
            with db:
                db.executemany("INSERT OR REPLACE INTO daily VALUES (?, ?, ?, ?, ?, ?)", rows)
            time.sleep(0.3)


def backtest(rows, fee=0.001, slippage=0.0005):
    if len(rows) < 31 or any(b[0] - a[0] != DAY for a, b in zip(rows, rows[1:])):
        raise ValueError("連続する確定日足が31本以上必要です")
    closes = [row[4] for row in rows]
    results = {}
    first_index = 15
    for strategy in ("buy_and_hold", "rsi"):
        cash, units, entries, peak, drawdown = 1.0, 0.0, 0, 1.0, 0.0
        for index in range(first_index, len(rows)):
            opening, close = rows[index][1], closes[index]
            # The signal uses closes through the previous day. Orders fill at today's open.
            differences = [b - a for a, b in zip(closes[index - 15:index - 1], closes[index - 14:index])]
            gains = sum(max(change, 0) for change in differences)
            losses = sum(max(-change, 0) for change in differences)
            rsi = 100 * gains / (gains + losses) if gains + losses else 50
            if cash and (strategy == "buy_and_hold" or rsi < 30):
                units, cash = cash / (opening * (1 + slippage) * (1 + fee)), 0.0
                entries += 1
            elif units and strategy == "rsi" and rsi >= 55:
                cash, units = units * opening * (1 - slippage) * (1 - fee), 0.0
            equity = cash + units * close * (1 - slippage) * (1 - fee)
            peak = max(peak, equity)
            drawdown = min(drawdown, equity / peak - 1)
        results[strategy] = {"total_return": equity - 1, "max_drawdown": drawdown, "entries": entries}
    return {"source": "bitbank BTC/JPY 1day UTC", "fee": fee, "slippage": slippage,
            "start_utc": datetime.fromtimestamp(rows[first_index][0] / 1000, timezone.utc).isoformat(),
            "end_utc": datetime.fromtimestamp(rows[-1][0] / 1000, timezone.utc).isoformat(),
            "closed_bars": len(rows), "strategies": results}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--collect", action="store_true")
    parser.add_argument("--start-year", type=int, default=2018)
    args = parser.parse_args()
    DB.parent.mkdir(exist_ok=True)
    with sqlite3.connect(DB) as db:
        db.execute("CREATE TABLE IF NOT EXISTS daily (time INTEGER PRIMARY KEY, open REAL, high REAL, low REAL, close REAL, volume REAL)")
        if args.collect:
            collect(db, args.start_year)
        print(json.dumps(backtest(db.execute("SELECT * FROM daily ORDER BY time").fetchall()), indent=2))
