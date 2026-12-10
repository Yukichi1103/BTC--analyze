"use client";

import { useEffect, useState } from "react";

type Metrics = { eligible: number; signals: number; hits: number; precision: number | null; baseRate: number | null; recall: number | null };
type ScoreReport = { start: number; end: number; bottom: Metrics; reversal: Metrics; factors: (Metrics & { label: string })[] };
type ModelReport = { from: number; asOf: number; periods: { days: number; samples: number; models: { name: string; mape: number }[] }[];
  strategy: { threshold: number; maximum: number; eligible: number; hits: number } };
const pct = (value: number | null) => value == null ? "—" : `${(value * 100).toFixed(2)}%`;
const date = (value: number) => new Date(value).toISOString().slice(0, 10);

export default function Validation() {
  const [scores, setScores] = useState<ScoreReport | null>(null);
  const [models, setModels] = useState<ModelReport | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const get = (path: string) => fetch(path, { signal: controller.signal, cache: "no-cache" }).then(response => {
      if (!response.ok) throw Error("検証データ取得不可");
      return response.json();
    });
    get("./score-validation.json").then(setScores).catch(() => {});
    get("./model-comparison.json").then(setModels).catch(() => {});
    return () => controller.abort();
  }, []);
  return <section className="card dashboard-section" id="validation">
    <h2>底値・反転スコアの独立評価</h2>
    {scores ? <>
      <p className="muted">{date(scores.start)}～{date(scores.end)} UTC。確定日足、固定配点、末尾25%を評価。底値は「翌7日の安値が起点比−5%以上、かつ30日後終値が+10%以上」。反転は「30日後終値が+5%以上」。</p>
      <div className="table-scroll"><table><thead><tr>{["条件","評価日数","検知数","的中数","適合率","自然発生率","再現率"].map(v => <th key={v}>{v}</th>)}</tr></thead><tbody>
        {[{ ...scores.bottom, label: "底値 ≥70" }, { ...scores.reversal, label: "反転 ≥85" }, ...scores.factors].map(item =>
          <tr key={item.label}><th>{item.label}</th><td>{item.eligible}</td><td>{item.signals}</td><td>{item.hits}</td><td>{pct(item.precision)}</td><td>{pct(item.baseRate)}</td><td>{pct(item.recall)}</td></tr>)}
      </tbody></table></div>
      <p className="muted">要因別は得点が正の日を検知とし、欠測を除外。日次の将来期間は重複します。</p>
      {scores.bottom.precision != null && scores.bottom.baseRate != null &&
        scores.bottom.precision < scores.bottom.baseRate &&
        <p className="warn">底値70点以上の適合率は、この期間の自然発生率を下回りました。</p>}
    </> : <p>独立評価データを取得できません。</p>}
    <h2>7モデルのウォークフォワード比較</h2>
    {models ? <>
      <p className="muted">{date(models.from)}～{date(models.asOf)} UTC。28日ごとに再学習し、各時点で確定済みの学習ラベルを使用。同じ日付で平均絶対百分率誤差を比較。</p>
      <div className="table-scroll"><table><thead><tr><th>期間</th>{models.periods[0].models.map(item => <th key={item.name}>{item.name}</th>)}<th>評価日数</th></tr></thead><tbody>
        {models.periods.map(item => <tr key={item.days}><th>{item.days}日</th>{item.models.map(model => <td key={model.name}>{pct(model.mape)}</td>)}<td>{item.samples}</td></tr>)}
      </tbody></table></div>
      <p>採用モデルは価格据え置きです。7モデル中の最小誤差は
        {models.periods.map(period => `${period.days}日: ${period.models.reduce((best, item) => item.mape < best.mape ? item : best).name}`).join("、")}。
        同じ評価区間だけで生じた差を根拠にモデルは切り替えていません。</p>
      <p>従来の機械学習戦略は{models.strategy.eligible}回の判定で購入条件「予測上昇率が{pct(models.strategy.threshold)}を超える」に{models.strategy.hits}回一致。予測上昇率の最大値は{pct(models.strategy.maximum)}でした。</p>
    </> : <p>モデル比較データを取得できません。</p>}
  </section>;
}
