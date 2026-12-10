"use client";

import { useEffect, useState } from "react";

type NewsData = { updated: string; items: { title: string; url: string; date: string; source: string; category: string }[] };

export function useNews() {
  const [sentiment, setSentiment] = useState<{ score: number; time: number } | null>(null);
  const [news, setNews] = useState<NewsData | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    function refresh() {
      fetch("https://api.alternative.me/fng/?limit=1", { signal: controller.signal }).then(r => r.json()).then(result => {
        const score = Number(result.data?.[0]?.value), time = Number(result.data?.[0]?.timestamp) * 1000;
        if (score >= 0 && score <= 100 && time > 0) setSentiment({ score, time });
      }).catch(() => {});
      fetch("./news.json", { signal: controller.signal, cache: "no-cache" }).then(r => {
        if (!r.ok) throw Error();
        return r.json();
      }).then(setNews).catch(() => {});
    }
    refresh();
    const timer = setInterval(refresh, 15 * 60_000);
    return () => { controller.abort(); clearInterval(timer); };
  }, []);
  return { sentiment, news };
}

export default function News({ sentiment, news }: ReturnType<typeof useNews>) {
  return <section className="card dashboard-section" id="news"><h2>ニュース・市場心理</h2>
    <p>{sentiment ? <>Fear &amp; Greed Index {sentiment.score}/100 · {new Date(sentiment.time).toLocaleDateString("ja-JP")} · <a href="https://alternative.me/crypto/fear-and-greed-index/">Alternative.me</a></> : "市場心理を取得できません。"}</p>
    {news ? <><p className="muted">取得 {new Date(news.updated).toLocaleString("ja-JP")} · 見出しのキーワードで分類</p>
      <ul>{news.items.filter(item => item.url.startsWith("https://")).map(item => <li key={item.url}>
        <a href={item.url} target="_blank" rel="noreferrer">{item.title}</a>
        <div className="muted">{item.category} · {item.source} · {new Date(item.date).toLocaleString("ja-JP")}</div>
      </li>)}</ul></> : <p>ニュースを取得できません。</p>}
  </section>;
}
