import { expect, test } from "vitest";
import { analyze, indicators } from "./analysis";

const bars = (rise: number) => Array.from({ length: 250 }, (_, i) => {
  const close = 100 + i * rise;
  return { time: i, open: close, high: close + 1, low: close - 1, close, volume: 10 };
});

test("横ばいのOHLCVでは価格と出来高から計算できる指標が手計算値に一致する", () => {
  expect(indicators(bars(0))).toMatchObject({
    rsi: 50, sma20: 100, ema26: 100, macd: 0, signal: 0, histogram: 0, lower: 100, upper: 100,
    atr: 2, adx: 0, obv: 0, vwap: 100, stochastic: 50, stochasticD: 50, volumeChange: 0,
    goldenCross: false, deadCross: false, rsiDivergence: false, macdDivergence: false,
  });
});

test("直線上昇ではWilder ADX、MACD、OBVと移動平均が既知値に収束する", () => {
  const data = indicators(bars(1));
  expect(data.adx).toBeCloseTo(100);
  expect(data.macd).toBeCloseTo(7);
  expect(data.signal).toBeCloseTo(7);
  expect(data.obv).toBe(2490);
  expect(data.vwap).toBeCloseTo(339.5);
});

test("欠測の市場心理は得点に加算せず配点を追跡できる", () => {
  const data = analyze(bars(0), null);
  expect(data.factors.find(factor => factor.label === "市場心理")).toMatchObject({ value: null, points: 0 });
  expect(data.factors.reduce((sum, item) => sum + item.max, 0)).toBe(100);
  expect(data.factors.reduce((sum, item) => sum + item.points, 0)).toBe(data.bottom);
});
