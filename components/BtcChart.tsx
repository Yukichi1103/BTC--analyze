"use client";
import { useEffect, useRef, useState } from "react";
import { createChart, CandlestickSeries, HistogramSeries, LineSeries, ColorType, type UTCTimestamp } from "lightweight-charts";
import type { Candle } from "@/lib/analysis";

function mountChart(element: HTMLElement) {
  const chart = createChart(element, {
    autoSize: true,
    layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: "#94A3B8" },
    grid: { vertLines: { color: "#1b2638" }, horzLines: { color: "#1b2638" } },
    timeScale: { timeVisible: true },
  });
  const candles = chart.addSeries(CandlestickSeries, {
    upColor: "#00DFA2", downColor: "#FF4D67", wickUpColor: "#00DFA2", wickDownColor: "#FF4D67", borderVisible: false,
  });
  const volume = chart.addSeries(HistogramSeries, { priceFormat: { type: "volume" }, priceScaleId: "" });
  volume.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
  const line = chart.addSeries(LineSeries, { color: "#F7931A", visible: false });
  const average = chart.addSeries(LineSeries, { color: "#8B5CF6", visible: false, priceLineVisible: false });
  return { chart, candles, volume, line, average };
}

export default function BtcChart({ data }: { data: Candle[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [lineMode, setLineMode] = useState(false);
  const [showAverage, setShowAverage] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const instance = useRef<ReturnType<typeof mountChart> | null>(null);
  const populated = useRef(false);
  useEffect(() => {
    if (!ref.current) return;
    const mounted = mountChart(ref.current);
    instance.current = mounted;
    return () => { mounted.chart.remove(); instance.current = null; populated.current = false; };
  }, []);
  useEffect(() => {
    if (!instance.current || !data.length) return;
    const { chart, candles, volume, line, average } = instance.current;
    candles.setData(data.map(candle => ({ ...candle, time: candle.time as UTCTimestamp })));
    line.setData(data.map(candle => ({ time: candle.time as UTCTimestamp, value: candle.close })));
    average.setData(data.slice(19).map((candle, index) => ({
      time: candle.time as UTCTimestamp,
      value: data.slice(index, index + 20).reduce((sum, bar) => sum + bar.close, 0) / 20,
    })));
    volume.setData(data.map(candle => ({
      time: candle.time as UTCTimestamp, value: candle.volume,
      color: candle.close >= candle.open ? "#00DFA244" : "#FF4D6744",
    })));
    if (!populated.current) { chart.timeScale().fitContent(); populated.current = true; }
  }, [data]);
  useEffect(() => {
    instance.current?.candles.applyOptions({ visible: !lineMode });
    instance.current?.line.applyOptions({ visible: lineMode });
    instance.current?.average.applyOptions({ visible: showAverage });
  }, [lineMode, showAverage]);
  useEffect(() => {
    if (!expanded) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") setExpanded(false); };
    addEventListener("keydown", close);
    return () => removeEventListener("keydown", close);
  }, [expanded]);
  return <div className={expanded ? "chart-expanded card" : undefined}>
    <div className="tabs">
      <button onClick={() => setLineMode(!lineMode)} aria-pressed={lineMode}>{lineMode ? "ローソク足に切替" : "ラインに切替"}</button>
      <button onClick={() => setShowAverage(!showAverage)} aria-pressed={showAverage}>SMA20</button>
      <button onClick={() => setExpanded(!expanded)} aria-pressed={expanded}>{expanded ? "拡大を閉じる" : "チャートを拡大"}</button>
    </div>
    <div ref={ref} className="chart" aria-label="BTC/JPY 価格チャート" />
  </div>;
}
