"use client";

import { useEffect, useState } from "react";
import Validation from "./Validation";

type Forecast = {
  model?: string;
  days: number; origin: number; reference: number; lower: number; median: number; upper: number;
  crash: number; actual: number | null; samples: number; mape: number | null;
  baselineMape: number | null; coverage: number | null;
};
type Strategy = {
  name: string; entries: number; total: number; drawdown: number; annual: number;
  sharpe: number | null; sortino: number | null; win: number | null; curve: number[];
};
export type ResearchData = {
  source: string; asOf: number; start: number; high: number; forecasts: Forecast[]; archive: Forecast[];
  strategies: Strategy[];
  crashes: { date: string; similarity: number; drawdown: number; return30: number; volatility: number; smaGap: number }[];
};

export function useResearch() {
  const [data, setData] = useState<ResearchData | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch("./research.json", { signal: controller.signal, cache: "no-cache" })
      .then(response => { if (!response.ok) throw Error("研究データ取得不可"); return response.json(); })
      .then(setData).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, []);
  return { data, failed };
}

const pct = (value: number | null) => value == null ? "—" : `${(value * 100).toFixed(2)}%`;
const money = (value: number | null) => value == null ? "未確定" : `¥${Math.round(value).toLocaleString("ja-JP")}`;
const date = (value: number) => new Date(value).toISOString().slice(0, 10);
const colors = ["#f7931a", "#00dfa2", "#b99aff", "#ff7188", "#70c9fa"];

export default function Research({ data, failed }: ReturnType<typeof useResearch>) {
  if (!data) return <section className="card dashboard-section" id="research"><h2>バックテスト・価格予測</h2><p>{failed ? "検証データを取得できません。" : "検証データを取得中…"}</p></section>;
  const maximum = Math.max(1, ...data.strategies.flatMap(item => item.curve));
  return <section className="card dashboard-section" id="research">
    <h2>バックテスト</h2>
    <p className="muted">{data.source} · {date(data.start)}～{date(data.asOf)} · 翌日始値で約定 · 片道手数料0.10%、スリッページ0.05%</p>
    <svg viewBox="0 0 600 145" width="100%" role="img" aria-label="初期資産を1とした戦略別資産推移">
      <line x1="0" x2="600" y1={140 - 135 / maximum} y2={140 - 135 / maximum} stroke="#475569" />
      {data.strategies.map((strategy, index) => <polyline key={strategy.name} fill="none" stroke={colors[index]} strokeWidth="2"
        points={strategy.curve.map((value, i) => `${600 * i / Math.max(1, strategy.curve.length - 1)},${140 - 135 * value / maximum}`).join(" ")} />)}
    </svg>
    <div className="table-scroll"><table><thead><tr>{["戦略","総収益","年率","最大下落","購入","勝率","シャープ","ソルティノ"].map(label => <th key={label}>{label}</th>)}</tr></thead>
      <tbody>{data.strategies.map((strategy, index) => <tr key={strategy.name}><th style={{ color: colors[index] }}>{strategy.name}</th><td>{pct(strategy.total)}</td><td>{pct(strategy.annual)}</td><td>{pct(strategy.drawdown)}</td><td>{strategy.entries}</td><td>{pct(strategy.win)}</td><td>{strategy.sharpe?.toFixed(2) ?? "—"}</td><td>{strategy.sortino?.toFixed(2) ?? "—"}</td></tr>)}</tbody>
    </table></div>
    <h2>価格予測</h2>
    <p className="muted">{data.forecasts[0]?.model ?? "旧リッジ回帰"} · {date(data.asOf)} 確定日足起点。過去リターンの10–90パーセンタイルを参考範囲、1パーセンタイルを急落ケースとして使用。</p>
    <div className="table-scroll"><table><thead><tr>{["期間","中央値","起点比","下振れ～上振れ","急落ケース","平均誤差","据え置き誤差","区間内率","評価数"].map(label => <th key={label}>{label}</th>)}</tr></thead>
      <tbody>{data.forecasts.map(item => <tr key={item.days}><th>{item.days}日</th><td>{money(item.median)}</td><td>{pct(item.median / item.reference - 1)}</td><td>{money(item.lower)} ～ {money(item.upper)}</td><td>{money(item.crash)}</td><td>{pct(item.mape)}</td><td>{pct(item.baselineMape)}</td><td>{pct(item.coverage)}</td><td>{item.samples}</td></tr>)}</tbody>
    </table></div>
    <details><summary>保存済み予測と実績</summary><div className="table-scroll"><table>
      <thead><tr><th>起点（UTC）</th><th>期間</th><th>モデル</th><th>予測中心値</th><th>実績終値</th></tr></thead>
      <tbody>{data.archive.slice(0, 100).map(item => <tr key={`${item.origin}:${item.days}:${item.model}`}><td>{date(item.origin)}</td><td>{item.days}日</td><td>{item.model ?? "旧リッジ回帰"}</td><td>{money(item.median)}</td><td>{money(item.actual)}</td></tr>)}</tbody>
    </table></div></details>
    <h2>過去の急落との比較</h2>
    <p className="muted">30日間のピークからの下落、騰落率、日次対数ボラティリティ、SMA20乖離の尺度調整済みユークリッド距離 d から 1/(1+d) を計算。類似度はその後の値動きを保証しません。</p>
    <div className="table-scroll"><table><thead><tr><th>比較日</th><th>類似度</th><th>下落率</th><th>30日騰落率</th><th>日次変動性</th><th>SMA乖離</th></tr></thead>
      <tbody>{data.crashes.map(item => <tr key={item.date}><td>{item.date}</td><td>{pct(item.similarity)}</td><td>{pct(item.drawdown)}</td><td>{pct(item.return30)}</td><td>{pct(item.volatility)}</td><td>{pct(item.smaGap)}</td></tr>)}</tbody>
    </table></div>
    <Validation />
  </section>;
}
