import { useEffect, useState } from "react";
import { io } from "socket.io-client";
import type { Candle } from "./analysis";

const base = "https://public.bitbank.cc/btc_jpy";
const durations: Record<string, number> = {
  "1min": 60, "5min": 300, "15min": 900, "30min": 1800,
  "1hour": 3600, "4hour": 14400, "1day": 86400, "1week": 604800,
};
type Ticker = { last: number; open: number; high: number; low: number; vol: number; timestamp: number };
type Trade = { transaction_id: number; executed_at: number; price: string; amount: string };

export function candleStart(frame: string, seconds: number, anchor: number): number {
  if (frame === "1month") {
    const date = new Date(seconds * 1000);
    return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1) / 1000;
  }
  const duration = durations[frame];
  return anchor + Math.floor((seconds - anchor) / duration) * duration;
}

function parseTicker(raw: Record<string, unknown>): Ticker | null {
  const ticker = { last: Number(raw.last), open: Number(raw.open), high: Number(raw.high),
    low: Number(raw.low), vol: Number(raw.vol), timestamp: Number(raw.timestamp) };
  return Object.values(ticker).every(Number.isFinite) && ticker.last > 0 &&
    ticker.open > 0 && ticker.timestamp > 0 ? ticker : null;
}

async function fetchMarket(path: string, signal: AbortSignal) {
  const response = await fetch(base + path, { signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]) });
  if (!response.ok) throw Error(`HTTP ${response.status}`);
  const result = await response.json();
  if (result.success !== 1) throw Error("bitbankの応答エラー");
  return result.data;
}

export function useMarket(frame: string) {
  const [ticker, setTicker] = useState<Ticker | null>(null);
  const [snapshot, setSnapshot] = useState<{ frame: string; candles: Candle[] }>({ frame: "", candles: [] });
  const [status, setStatus] = useState("接続中");
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const socket = io("https://stream.bitbank.cc", {
      transports: ["websocket"], reconnectionDelay: 1000, reconnectionDelayMax: 15000,
    });
    let history: Candle[] = [];
    let published = Infinity;
    let pending: Trade[] = [];
    let loading = false;
    let latestTicker = 0;
    let lastSocketTickerAt = 0;
    const yearly = ["1day", "1week", "1month"].includes(frame);
    setError("");

    function renderCandles() {
      if (!history.length) return;
      const candles = history.slice(0, -1);
      let last = { ...history[history.length - 1] };
      for (const trade of pending) {
        const price = Number(trade.price), amount = Number(trade.amount);
        if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(amount) || amount <= 0) continue;
        const start = candleStart(frame, Math.floor(trade.executed_at / 1000), last.time);
        if (start < last.time) continue;
        if (start > last.time) {
          candles.push(last);
          last = { time: start, open: price, high: price, low: price, close: price, volume: amount };
        } else {
          last.high = Math.max(last.high, price);
          last.low = Math.min(last.low, price);
          last.close = price;
          last.volume += amount;
        }
      }
      setSnapshot({ frame, candles: [...candles, last] });
    }

    async function refresh() {
      if (loading) return;
      loading = true;
      try {
        const now = new Date();
        const previous = yearly ? String(now.getUTCFullYear() - 1) :
          new Date(+now - 86400000).toISOString().slice(0, 10).replaceAll("-", "");
        const current = yearly ? String(now.getUTCFullYear()) : now.toISOString().slice(0, 10).replaceAll("-", "");
        const currentData = await fetchMarket(`/candlestick/${frame}/${current}`, signal);
        const previousData = history.length ? null :
          await fetchMarket(`/candlestick/${frame}/${previous}`, signal).catch(() => null);
        if (signal.aborted) return;
        const currentSeries = currentData.candlestick?.[0];
        const rows = [...(previousData?.candlestick?.[0]?.ohlcv ?? []), ...(currentSeries?.ohlcv ?? [])];
        const merged = new Map(history.map(candle => [candle.time, candle]));
        for (const row of rows) {
          const [open, high, low, close, volume, millis] = row.map(Number);
          if ([open, high, low, close, volume, millis].every(Number.isFinite) && close > 0 && millis > 0)
            merged.set(Math.floor(millis / 1000), { time: Math.floor(millis / 1000), open, high, low, close, volume });
        }
        history = [...merged.values()].sort((a, b) => a.time - b.time).slice(-3000);
        if (!history.length) throw Error("ローソク足データなし");
        published = Number(currentSeries?.timestamp) || Infinity;
        pending = pending.filter(trade => trade.executed_at > published);
        renderCandles();
        setError("");
      } catch (cause) {
        if (!signal.aborted) setError(`ローソク足の更新停止: ${String(cause)}`);
      } finally {
        loading = false;
      }
    }

    function acceptTicker(raw: Record<string, unknown>) {
      const next = parseTicker(raw);
      if (!next || next.timestamp < latestTicker) return;
      latestTicker = next.timestamp;
      setTicker(existing => existing && existing.timestamp > next.timestamp ? existing : next);
    }

    async function fallback() {
      if (socket.connected && Date.now() - lastSocketTickerAt < 60_000) return;
      try {
        const raw = await fetchMarket("/ticker", signal);
        if (signal.aborted) return;
        acceptTicker(raw);
        if (!socket.connected || Date.now() - lastSocketTickerAt >= 60_000)
          setStatus(Date.now() - latestTicker < 120_000 ? "RESTで更新" : "価格の更新停止");
      } catch {
        if (!signal.aborted) setStatus("価格の更新停止");
      }
    }

    socket.on("connect", () => {
      socket.emit("join-room", "ticker_btc_jpy");
      socket.emit("join-room", "transactions_btc_jpy");
      void refresh();
    });
    socket.on("disconnect", () => { setStatus("再接続中"); void fallback(); });
    socket.on("connect_error", () => setStatus("接続エラー"));
    socket.on("message", packet => {
      const data = packet?.message?.data;
      if (!data) return;
      if (packet.room_name === "ticker_btc_jpy") {
        lastSocketTickerAt = Date.now();
        acceptTicker(data);
        if (Date.now() - latestTicker < 60_000) setStatus("リアルタイム接続");
      }
      if (packet.room_name === "transactions_btc_jpy" && Array.isArray(data.transactions)) {
        const unique = new Map(pending.map(trade => [trade.transaction_id, trade]));
        for (const trade of data.transactions as Trade[]) {
          if (Number.isSafeInteger(trade.transaction_id) && Number.isFinite(trade.executed_at) &&
            (published === Infinity || trade.executed_at > published)) unique.set(trade.transaction_id, trade);
        }
        pending = [...unique.values()].sort((a,b) => a.executed_at - b.executed_at ||
          a.transaction_id - b.transaction_id).slice(-5000);
        if (published !== Infinity) renderCandles();
      }
    });
    void refresh();
    void fallback();
    const interval = setInterval(() => { void refresh(); void fallback(); }, 30_000);
    return () => { clearInterval(interval); controller.abort(); socket.removeAllListeners(); socket.disconnect(); };
  }, [frame]);

  return { ticker, candles: snapshot.frame === frame ? snapshot.candles : [], status, error };
}
