"""Fixed-parameter walk-forward comparison on identical forecast dates."""
import json
import sqlite3

import numpy as np
from lightgbm import LGBMRegressor
from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import Ridge
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from xgboost import XGBRegressor

from history import DB
from research import ROOT, HORIZONS, walk_forward


def features(rows, close):
    changes = np.diff(close, prepend=close[0])
    return np.array([[close[i] - close[i - offset] for offset in (1, 3, 7, 14, 30, 60)] + [
        np.std(changes[i - 20:i + 1]),
        np.log1p(rows[i][5]) - np.mean([np.log1p(row[5]) for row in rows[i - 20:i]]),
        np.log(rows[i][2] / rows[i][3]),
    ] for i in range(60, len(rows))])


def compare(rows):
    prices = np.asarray([row[4] for row in rows])
    log_close = np.log(prices)
    x = features(rows, log_close)
    start = int(len(rows) * .75)
    names = ["価格据え置き", "リッジ回帰", "LightGBM", "XGBoost", "Random Forest", "移動平均", "アンサンブル"]
    results = []
    for horizon in HORIZONS:
        errors = {name: [] for name in names}
        for origin in range(start, len(rows) - horizon, 28):
            train_indices = np.arange(60, origin - horizon + 1)
            test_indices = np.arange(origin, min(origin + 28, len(rows) - horizon))
            train = x[train_indices - 60]
            test = x[test_indices - 60]
            target = log_close[train_indices + horizon] - log_close[train_indices]
            models = [
                make_pipeline(StandardScaler(), Ridge(alpha=10)),
                LGBMRegressor(n_estimators=60, max_depth=3, num_leaves=7, min_child_samples=40,
                              verbosity=-1, n_jobs=1, random_state=42),
                XGBRegressor(n_estimators=60, max_depth=3, learning_rate=.05, n_jobs=1, random_state=42),
                RandomForestRegressor(n_estimators=60, max_depth=5, min_samples_leaf=40, n_jobs=1, random_state=42),
            ]
            log_returns = []
            for model in models:
                model.fit(train, target)
                predictor = model.booster_ if isinstance(model, LGBMRegressor) else model
                log_returns.append(predictor.predict(test))
            current, actual = prices[test_indices], prices[test_indices + horizon]
            candidates = [current, *(current * np.exp(prediction) for prediction in log_returns),
                          np.array([np.mean(prices[i - 19:i + 1]) for i in test_indices]),
                          current * np.exp(np.mean(log_returns, axis=0))]
            for name, prediction in zip(names, candidates):
                errors[name].extend(np.abs(prediction / actual - 1))
        results.append({"days": horizon, "samples": len(errors[names[0]]),
                        "models": [{"name": name, "mape": float(np.mean(errors[name]))} for name in names]})
    original, _ = walk_forward(prices.tolist(), 1)
    eligible = [item["median"] / item["reference"] - 1 for i, item in original.items() if i + 1 < len(rows)]
    return {"source": "bitbank BTC/JPY 日足", "from": rows[start][0], "asOf": rows[-1][0],
            "periods": results, "strategy": {"threshold": .005, "eligible": len(eligible),
                                             "maximum": max(eligible), "hits": sum(v > .005 for v in eligible)}}


if __name__ == "__main__":
    with sqlite3.connect(DB) as db:
        bars = db.execute("SELECT * FROM daily ORDER BY time").fetchall()
    if len(bars) < 2400 or any(b[0] - a[0] != 86400000 for a, b in zip(bars, bars[1:])):
        raise ValueError("連続する確定日足が2400本以上必要です")
    output = ROOT / "public" / "model-comparison.json"
    temporary = output.with_suffix(".tmp")
    temporary.write_text(json.dumps(compare(bars), ensure_ascii=False, allow_nan=False), encoding="utf-8")
    temporary.replace(output)
