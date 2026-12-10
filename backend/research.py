"""Publish reproducible research based on closed bitbank BTC/JPY daily candles."""
from datetime import datetime, timezone
import json
import math
from pathlib import Path
import sqlite3
from statistics import mean, pstdev

from history import DB, DAY, collect

ROOT = Path(__file__).resolve().parent.parent
HORIZONS = (1, 7, 30, 90, 180)


def quantile(values, probability):
    ordered = sorted(values)
    return ordered[round((len(ordered) - 1) * probability)]


def fit(samples):
    xs, ys = zip(*samples)
    x_mean, y_mean = mean(xs), mean(ys)
    # Ridge regularization on the standardized feature's original return scale.
    slope = sum((x - x_mean) * (y - y_mean) for x, y in samples)
    slope /= sum((x - x_mean) ** 2 for x in xs) + 0.1
    return y_mean - slope * x_mean, slope


def walk_forward(closes, horizon):
    features = [None] * 20 + [math.log(closes[i] / closes[i - 20]) for i in range(20, len(closes))]
    targets = [math.log(closes[i + horizon] / closes[i]) for i in range(len(closes) - horizon)]
    errors, baseline, predictions = [], [], {}
    test_start = int(len(closes) * 0.75)
    coefficients = calibration = None
    for origin in range(test_start, len(closes)):
        if (origin - test_start) % 7 == 0:
            # Training labels end before calibration starts. Calibration labels end by the forecast origin.
            validation_end = origin - horizon + 1
            validation_start = validation_end - 180
            train_end = validation_start - horizon + 1
            if train_end <= 250:
                continue
            coefficients = fit([(features[i], targets[i]) for i in range(20, train_end)])
            intercept, slope = coefficients
            calibration = [targets[i] - (intercept + slope * features[i])
                           for i in range(validation_start, validation_end)]
        if coefficients is None:
            continue
        intercept, slope = coefficients
        estimate = intercept + slope * features[origin]
        offsets = [quantile(calibration, p) for p in (0.01, 0.10, 0.50, 0.90)]
        crash, lower, median, upper = [closes[origin] * math.exp(estimate + offset) for offset in offsets]
        actual = closes[origin + horizon] if origin < len(targets) else None
        predictions[origin] = {"crash": crash, "lower": lower, "median": median, "upper": upper,
                               "actual": actual, "reference": closes[origin]}
        if actual is not None:
            errors.append((abs(median - actual) / actual, lower <= actual <= upper))
            baseline.append(abs(closes[origin] - actual) / actual)
    return predictions, {
        "samples": len(errors), "mape": mean(value for value, _ in errors) if errors else None,
        "coverage": mean(hit for _, hit in errors) if errors else None,
        "baselineMape": mean(baseline) if baseline else None,
    }


def persistence_forecast(closes, horizon):
    start = int(len(closes) * .75)

    def band(index):
        completed = range(index - horizon - 179, index - horizon + 1)
        residuals = [math.log(closes[i + horizon] / closes[i]) for i in completed]
        reference = closes[index]
        crash, low, high = [reference * math.exp(quantile(residuals, p)) for p in (.01, .10, .90)]
        return min(crash, reference), min(low, reference), max(high, reference)

    errors, coverage = [], []
    for index in range(start, len(closes) - horizon):
        actual = closes[index + horizon]
        _, low, high = band(index)
        errors.append(abs(closes[index] - actual) / actual)
        coverage.append(low <= actual <= high)
    crash, lower, upper = band(len(closes) - 1)
    reference = closes[-1]
    return {"crash": min(crash, reference), "lower": min(lower, reference), "upper": max(upper, reference),
            "median": reference, "reference": reference, "actual": None, "model": "価格据え置き",
            "samples": len(errors), "mape": mean(errors), "baselineMape": mean(errors), "coverage": mean(coverage)}


def strategies(rows, predictions):
    names = ("長期保有", "固定比率の月次積立", "RSI", "複合指標", "機械学習")
    start = min(predictions) + 1
    closes = [row[4] for row in rows]
    months = [datetime.fromtimestamp(row[0] / 1000, timezone.utc).strftime("%Y-%m") for row in rows]
    deposits = len(set(months[start:]))
    result = []
    for name in names:
        cash, units, entries, entry_cost, trades = 1., 0., 0, 0., []
        curve = []
        for i in range(start, len(rows)):
            opening = rows[i][1]
            differences = [closes[j] - closes[j - 1] for j in range(i - 14, i)]
            total_move = sum(abs(change) for change in differences)
            strength = 100 * sum(max(change, 0) for change in differences) / total_move if total_move else 50
            trend = closes[i - 1] / mean(closes[i - 20:i]) - 1
            predicted = predictions.get(i - 1)
            forecast_return = predicted["median"] / predicted["reference"] - 1 if predicted else 0
            enter = {"長期保有": i == start, "固定比率の月次積立": i == start or months[i] != months[i - 1],
                     "RSI": strength < 30, "複合指標": strength < 35 and trend < -0.04,
                     "機械学習": forecast_return > 0.005}[name]
            exit_position = {"RSI": strength >= 55, "複合指標": trend >= 0, "機械学習": forecast_return < -0.005}.get(name, False)
            if units and exit_position:
                proceeds = units * opening * 0.9985
                trades.append(proceeds / entry_cost - 1)
                cash, units = cash + proceeds, 0.
            if enter and cash > 1e-9 and (not units or name == "固定比率の月次積立"):
                amount = min(cash, 1 / deposits) if name == "固定比率の月次積立" else cash
                cash -= amount
                units += amount / (opening * 1.0015)
                entry_cost = amount
                entries += 1
            curve.append(cash + units * closes[i] * 0.9985)
        peak, drawdown = 1., 0.
        for equity in curve:
            peak = max(peak, equity)
            drawdown = min(drawdown, equity / peak - 1)
        returns = [b / a - 1 for a, b in zip([1.] + curve, curve)]
        vol = pstdev(returns)
        downside = math.sqrt(mean(min(0, item) ** 2 for item in returns))
        result.append({"name": name, "entries": entries, "total": curve[-1] - 1, "drawdown": drawdown,
                       "annual": curve[-1] ** (365 / len(curve)) - 1,
                       "sharpe": mean(returns) * math.sqrt(365) / vol if vol else None,
                       "sortino": mean(returns) * math.sqrt(365) / downside if downside else None,
                       "win": mean(value > 0 for value in trades) if trades else None,
                       "curve": curve[::7] + [curve[-1]]})
    return result


def crash_similarity(rows):
    def vector(index):
        window = rows[index - 30:index + 1]
        prices = [row[4] for row in window]
        return [prices[-1] / max(prices) - 1, prices[-1] / prices[0] - 1,
                pstdev(math.log(b / a) for a, b in zip(prices, prices[1:])),
                prices[-1] / mean(prices[-20:]) - 1]

    recent = vector(len(rows) - 1)
    dates = {datetime.fromtimestamp(row[0] / 1000, timezone.utc).strftime("%Y-%m-%d"): i
             for i, row in enumerate(rows)}
    events = []
    for date in ("2018-12-15", "2020-03-13", "2021-05-19", "2022-11-21"):
        i = dates.get(date)
        if i is None or i < 30:
            continue
        values = vector(i)
        scales = (0.3, 0.3, 0.05, 0.2)
        distance = math.sqrt(sum(((a - b) / scale) ** 2 for a, b, scale in zip(recent, values, scales)))
        events.append({"date": date, "similarity": 1 / (1 + distance), "drawdown": values[0],
                       "return30": values[1], "volatility": values[2], "smaGap": values[3]})
    return sorted(events, key=lambda item: item["similarity"], reverse=True)


def publish():
    DB.parent.mkdir(exist_ok=True)
    with sqlite3.connect(DB) as db:
        db.execute("CREATE TABLE IF NOT EXISTS daily (time INTEGER PRIMARY KEY, open REAL, high REAL, low REAL, close REAL, volume REAL)")
        collect(db, 2018)
        rows = db.execute("SELECT * FROM daily ORDER BY time").fetchall()
    if len(rows) < 2400 or any(b[0] - a[0] != DAY for a, b in zip(rows, rows[1:])):
        raise ValueError("検証に必要な連続日足が不足しています")
    output = ROOT / "public" / "research.json"
    old = json.loads(output.read_text(encoding="utf-8")) if output.exists() else {}
    archived = {(item["origin"], item["days"], item.get("model", "旧リッジ回帰")): item for item in old.get("archive", [])}
    forecasts = []
    ridge = []
    closes = [row[4] for row in rows]
    for days in HORIZONS:
        predictions, metrics = walk_forward(closes, days)
        if days == 1:
            results = strategies(rows, predictions)
            start = rows[min(predictions) + 1][0]
        ridge.append({**predictions[len(rows) - 1], **metrics, "days": days, "origin": rows[-1][0]})
        latest = {**persistence_forecast(closes, days), "days": days, "origin": rows[-1][0]}
        forecasts.append(latest)
        archived.setdefault((latest["origin"], days, latest["model"]), latest.copy())
    observed = {row[0]: row[4] for row in rows}
    for item in archived.values():
        item["actual"] = observed.get(item["origin"] + DAY * item["days"])
    data = {"source": "bitbank BTC/JPY (UTC)", "asOf": rows[-1][0], "start": start,
            "high": max(row[2] for row in rows), "forecasts": forecasts, "ridge": ridge, "strategies": results,
            "crashes": crash_similarity(rows), "archive": sorted(archived.values(), key=lambda item: item["origin"], reverse=True)}
    temporary = output.with_suffix(".tmp")
    temporary.write_text(json.dumps(data, ensure_ascii=False, allow_nan=False, separators=(",", ":")), encoding="utf-8")
    temporary.replace(output)


if __name__ == "__main__":
    publish()
