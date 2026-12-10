import { DatabaseSync } from "node:sqlite";
import { renameSync, writeFileSync } from "node:fs";
import { analyze, type Candle } from "../lib/analysis.ts";

const db = new DatabaseSync("backend/data/history.db", { readOnly: true });
const rows = db.prepare("SELECT time / 1000 AS time, open, high, low, close, volume FROM daily ORDER BY time").all() as Candle[];
db.close();
if (rows.length < 2400 || rows.some((bar, index) => index > 0 && bar.time - rows[index - 1].time !== 86400))
  throw Error("連続した確定日足が不足しています");

const response = await fetch("https://api.alternative.me/fng/?limit=0", { signal: AbortSignal.timeout(15000) })
  .then(result => result.ok ? result.json() : null).catch(() => null);
const sentiment = new Map<number, number>();
for (const item of response?.data ?? []) {
  const timestamp = Number(item.timestamp), value = Number(item.value);
  if (timestamp > 0 && value >= 0 && value <= 100) sentiment.set(Math.floor(timestamp / 86400) * 86400, value);
}

const first = Math.floor(rows.length * .75);
const records = [];
let high = Math.max(...rows.slice(0, first).map(bar => bar.high));
for (let index = first; index + 30 < rows.length; index++) {
  const bar = rows[index];
  high = Math.max(high, bar.high);
  const result = analyze(rows.slice(Math.max(0, index - 729), index + 1), high, sentiment.get(bar.time - 86400) ?? null);
  const minimum = Math.min(...rows.slice(index + 1, index + 8).map(next => next.low));
  const gain = rows[index + 30].close / bar.close - 1;
  // Both labels are entirely forward-looking and are only used for scoring.
  records.push({ result, bottom: minimum >= bar.close * .95 && gain >= .10, reversal: gain >= .05 });
}

function stats(samples: typeof records, signal: (item: typeof records[number]) => boolean, label: "bottom" | "reversal") {
  const triggered = samples.filter(signal);
  const hits = triggered.filter(item => item[label]).length;
  const positives = samples.filter(item => item[label]).length;
  return { eligible: samples.length, signals: triggered.length, hits,
    precision: triggered.length ? hits / triggered.length : null,
    baseRate: samples.length ? positives / samples.length : null,
    recall: positives ? hits / positives : null };
}

const result = {
  start: rows[first].time * 1000, end: rows.at(-31)!.time * 1000,
  bottom: stats(records, item => item.result.bottom >= 70, "bottom"),
  reversal: stats(records, item => item.result.reversal >= 85, "reversal"),
  factors: records[0].result.factors.map((factor, index) => ({
    label: factor.label, ...stats(records.filter(item => item.result.factors[index].value !== null),
      item => item.result.factors[index].points > 0, "bottom"),
  })),
};
const latest = analyze(rows.slice(-730), Math.max(...rows.map(bar => bar.high)), sentiment.get(rows.at(-1)!.time - 86400) ?? null);
const output = { ...result, widget: { asOf: rows.at(-1)!.time * 1000, bottom: latest.bottom, reversal: latest.reversal, rsi: latest.rsi } };
writeFileSync("public/score-validation.tmp", JSON.stringify(output));
renameSync("public/score-validation.tmp", "public/score-validation.json");
