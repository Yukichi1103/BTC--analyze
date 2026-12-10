import type { analyze } from "@/lib/analysis";

export default function Indicators({ data }: { data: ReturnType<typeof analyze> }) {
  const values = [
    ["RSI", data.rsi], ["EMA26", data.ema26], ["SMA20", data.sma20], ["MACD", data.macd],
    ["MACDシグナル", data.signal], ["MACDヒストグラム", data.histogram],
    ["ボリンジャー下限", data.lower], ["ボリンジャー上限", data.upper],
    ["ATR", data.atr], ["ADX", data.adx], ["OBV", data.obv], ["VWAP（直近20本）", data.vwap],
    ["ストキャスティクス %K", data.stochastic], ["ストキャスティクス %D", data.stochasticD],
    ["前足比出来高 (%)", data.volumeChange],
  ] as const;
  return <section className="card dashboard-section">
    <h2>テクニカル指標・スコアの根拠</h2>
    <div className="indicator-values">{values.map(([name, value]) => <div className="metric" key={name}><small>{name}</small>{value?.toLocaleString("ja-JP", { maximumFractionDigits: 2 }) ?? "データ不足"}</div>)}</div>
    <p>確認シグナル {[
      data.goldenCross && "ゴールデンクロス", data.deadCross && "デッドクロス",
      data.rsiDivergence && "RSI強気ダイバージェンス", data.macdDivergence && "MACD強気ダイバージェンス",
      data.rsiBearishDivergence && "RSI弱気ダイバージェンス", data.macdBearishDivergence && "MACD弱気ダイバージェンス",
    ].filter(Boolean).join(" / ") || "該当なし・またはデータ不足"}</p>
    <details open><summary>底値スコアの配点</summary><div className="table-scroll"><table>
      <thead><tr><th>根拠</th><th>観測値</th><th>得点</th></tr></thead>
      <tbody>{data.factors.map(factor => <tr key={factor.label}><th>{factor.label}</th><td>{factor.value?.toFixed(2) ?? "取得不可"}</td><td>{factor.value == null ? "—" : factor.points} / {factor.max}</td></tr>)}</tbody>
    </table></div></details>
    <details><summary>反転確認条件</summary><ul>{data.reversalChecks.map(check => <li key={check.label}>{check.label} · {check.met ? check.points : 0} / {check.points}</li>)}</ul></details>
  </section>;
}
