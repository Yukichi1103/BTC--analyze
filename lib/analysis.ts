export type Candle={time:number;open:number;high:number;low:number;close:number;volume:number};
export function sma(values:number[],period:number){if(values.length<period)return null;return values.slice(-period).reduce((a,b)=>a+b,0)/period}
export function ema(values:number[],period:number){if(!values.length)return null;const k=2/(period+1);return values.reduce((v,x,i)=>i===0?x:x*k+v*(1-k),values[0])}
export function rsi(values: number[], period = 14) {
  if (values.length <= period || period < 1) return null;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i++) {
    const change = values[i] - values[i - 1];
    gain += Math.max(change, 0) / period;
    loss += Math.max(-change, 0) / period;
  }
  for (let i = period + 1; i < values.length; i++) {
    const change = values[i] - values[i - 1];
    gain = (gain * (period - 1) + Math.max(change, 0)) / period;
    loss = (loss * (period - 1) + Math.max(-change, 0)) / period;
  }
  return gain + loss ? 100 * gain / (gain + loss) : 50;
}
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const clamp = (value: number) => Math.min(1, Math.max(0, value));

function smoothed(values: number[], period: number, alpha: number) {
  if (values.length < period) return [];
  const series = [mean(values.slice(0, period))];
  for (const value of values.slice(period)) series.push(series.at(-1)! + alpha * (value - series.at(-1)!));
  return series;
}

export function indicators(candles: Candle[]) {
  const closes = candles.map(candle => candle.close);
  const window = candles.slice(-20);
  const avg = sma(closes, 20);
  const deviation = avg === null ? null : Math.sqrt(mean(window.map(candle => (candle.close - avg) ** 2)));
  const fast = smoothed(closes, 12, 2 / 13);
  const slow = smoothed(closes, 26, 2 / 27);
  const macd = slow.map((value, index) => fast[index + 14] - value);
  const signal = smoothed(macd, 9, 2 / 10);
  const ranges: number[] = [], positive: number[] = [], negative: number[] = [];
  let obv = 0;
  for (let i = 1; i < candles.length; i++) {
    const bar = candles[i], previous = candles[i - 1];
    ranges.push(Math.max(bar.high - bar.low, Math.abs(bar.high - previous.close), Math.abs(bar.low - previous.close)));
    const up = bar.high - previous.high, down = previous.low - bar.low;
    positive.push(up > Math.max(0, down) ? up : 0);
    negative.push(down > Math.max(0, up) ? down : 0);
    obv += Math.sign(bar.close - previous.close) * bar.volume;
  }
  const atr = smoothed(ranges, 14, 1 / 14);
  const plus = smoothed(positive, 14, 1 / 14), minus = smoothed(negative, 14, 1 / 14);
  const dx = atr.map((range, i) => range && plus[i] + minus[i] ?
    100 * Math.abs(plus[i] - minus[i]) / (plus[i] + minus[i]) : 0);
  const stoch = candles.slice(13).map((bar, i) => {
    const span = candles.slice(i, i + 14);
    const high = Math.max(...span.map(c => c.high)), low = Math.min(...span.map(c => c.low));
    return high > low ? 100 * (bar.close - low) / (high - low) : 50;
  });
  const volume = window.reduce((sum, bar) => sum + bar.volume, 0);
  const prevVolume = candles.at(-2)?.volume;
  const distance = (prices: number[]) => (sma(prices, 50) ?? 0) - (sma(prices, 200) ?? 0);
  const before = distance(closes.slice(0, -1)), after = distance(closes);
  function divergence(values: (number | null)[], bearish = false) {
    const pivots: number[] = [];
    const pivot = (i: number) => bearish ? -candles[i].high : candles[i].low;
    for (let i = Math.max(2, candles.length - 60); i < candles.length - 2; i++) {
      if (values[i] != null && [-2, -1, 1, 2].every(offset => pivot(i) < pivot(i + offset))) pivots.push(i);
    }
    const a = pivots.at(-2), b = pivots.at(-1);
    if (a === undefined || b === undefined || b < candles.length - 8) return false;
    return pivot(b) < pivot(a) && (bearish ? values[b]! < values[a]! : values[b]! > values[a]!);
  }
  const rsiValues = closes.map((_, i) => i >= closes.length - 60 ? rsi(closes.slice(0, i + 1)) : null);
  const macdValues = [...Array<null>(Math.min(25, closes.length)).fill(null), ...macd];
  return {
    rsi: rsi(closes), sma20: avg, ema26: slow.at(-1) ?? null,
    macd: macd.at(-1) ?? null, signal: signal.at(-1) ?? null,
    histogram: signal.length ? macd.at(-1)! - signal.at(-1)! : null,
    lower: avg !== null && deviation !== null ? avg - 2 * deviation : null,
    upper: avg !== null && deviation !== null ? avg + 2 * deviation : null,
    atr: atr.at(-1) ?? null, adx: smoothed(dx, 14, 1 / 14).at(-1) ?? null,
    obv: candles.length ? obv : null,
    vwap: volume ? window.reduce((sum, c) => sum + (c.high + c.low + c.close) / 3 * c.volume, 0) / volume : null,
    stochastic: stoch.at(-1) ?? null, stochasticD: sma(stoch, 3),
    volumeChange: prevVolume ? (candles.at(-1)!.volume / prevVolume - 1) * 100 : null,
    goldenCross: closes.length >= 201 && before <= 0 && after > 0,
    deadCross: closes.length >= 201 && before >= 0 && after < 0,
    rsiDivergence: divergence(rsiValues), macdDivergence: divergence(macdValues),
    rsiBearishDivergence: divergence(rsiValues, true), macdBearishDivergence: divergence(macdValues, true),
  };
}

export function analyze(candles: Candle[], ath: number | null, sentiment: number | null = null) {
  const tech = indicators(candles);
  const close = candles.at(-1)?.close;
  const prior = candles.at(-2)?.close;
  const volumeAverage = sma(candles.slice(0, -1).map(bar => bar.volume), 20);
  const volumeRatio = volumeAverage ? candles.at(-1)!.volume / volumeAverage : null;
  const drawdown = ath && close ? (close / ath - 1) * 100 : null;
  const gap = close && tech.sma20 ? (close / tech.sma20 - 1) * 100 : null;
  const vol = close && tech.atr != null ? 100 * tech.atr / close : null;
  const recovering = close != null && prior != null && close > prior;
  const evidence: [string, number, number | null, number][] = [
    ["RSI", 15, tech.rsi, tech.rsi == null ? 0 : clamp((45 - tech.rsi) / 25)],
    ["MACDヒストグラム", 10, tech.histogram, tech.histogram != null && tech.histogram < 0 ? 1 : 0],
    ["出来高倍率", 15, volumeRatio, volumeRatio == null ? 0 : clamp(volumeRatio - 1)],
    ["SMA20乖離率 (%)", 15, gap, gap == null ? 0 : clamp(-gap / 8)],
    ["市場心理", 10, sentiment, sentiment == null ? 0 : clamp((50 - sentiment) / 35)],
    ["取得範囲の最高値からの下落率 (%)", 10, drawdown, drawdown == null ? 0 : clamp(-drawdown / 60)],
    ["ボリンジャー下限", 10, tech.lower, close != null && tech.lower != null && close <= tech.lower ? 1 : 0],
    ["強気ダイバージェンス", 10, close == null ? null : Number(tech.rsiDivergence || tech.macdDivergence), tech.rsiDivergence || tech.macdDivergence ? 1 : 0],
    ["ATR比率 (%)", 5, vol, vol == null ? 0 : clamp(vol / 5)],
  ];
  const factors = evidence.map(([label, max, value, ratio]) => ({ label, max, value, points: Math.round(max * ratio) }));
  const bottom = factors.reduce((sum, factor) => sum + factor.points, 0);
  const reversalChecks = [
    { label: "前の足の終値を上回る", met: recovering, points: 15 },
    { label: "MACDがシグナルを上回る", met: (tech.histogram ?? 0) > 0, points: 30 },
    { label: "RSIが50以上", met: (tech.rsi ?? 0) >= 50, points: 20 },
    { label: "終値がSMA20を上回る", met: (gap ?? 0) > 0, points: 25 },
    { label: "上昇時の出来高倍率が1.25以上", met: recovering && (volumeRatio ?? 0) >= 1.25, points: 10 },
  ];
  const reversal = reversalChecks.reduce((sum, check) => sum + (check.met ? check.points : 0), 0);
  const market = tech.rsi == null ? "データ不足" : tech.rsi < 30 ? "売られすぎ" :
    tech.rsi > 70 ? "買われすぎ" : reversal >= 85 ? "反転確認条件に一致" :
    bottom >= 50 ? "底値形成候補" : reversal >= 60 ? "反転兆候" :
    (tech.adx ?? 25) < 20 ? "レンジ相場" : (gap ?? 0) > 0 ? "強気相場" : "弱気・調整相場";
  return { ...tech, bottom, reversal, factors, reversalChecks, drawdown, market };
}
export function summary(a:ReturnType<typeof analyze>){const confidence=a.rsi==null?"計算に必要なデータが不足しています。":"短期データだけに基づくため不確実性があります。";return `現在は「${a.market}」と判定しています。${a.rsi!=null?`RSIは${a.rsi.toFixed(1)}です。`:""} 底値スコアは${a.bottom}点ですが、これは到達確率ではありません。反転確認スコアは${a.reversal}点で、売られすぎと反転を分離して評価しています。${confidence}`}
