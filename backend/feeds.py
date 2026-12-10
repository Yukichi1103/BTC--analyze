"""Fetch public RSS headings and post optional daily alerts."""
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
import json
import os
import math
from pathlib import Path
from urllib.parse import urlsplit
from xml.etree import ElementTree

import httpx

ROOT = Path(__file__).resolve().parent.parent
FEEDS = {"Federal Reserve": "https://www.federalreserve.gov/feeds/press_all.xml",
         "CoinDesk": "https://www.coindesk.com/arc/outboundfeeds/rss/",
         "Cointelegraph": "https://cointelegraph.com/rss"}


def category(title, source):
    title = title.lower()
    if any(word in title for word in ("crash", "liquidation", "hack", "collapse")):
        return "暴落警戒材料"
    if source == "Federal Reserve" or any(word in title for word in ("etf", "inflation", "regulation")):
        return "重要イベント"
    if any(word in title for word in ("rally", "inflow", "record high")):
        return "強気材料"
    if any(word in title for word in ("outflow", "decline", "slump")):
        return "弱気材料"
    return "中立"


def publish_news(client):
    entries = {}
    for source, url in FEEDS.items():
        try:
            response = client.get(url)
            response.raise_for_status()
            if len(response.content) > 2_000_000:
                continue
            root = ElementTree.fromstring(response.content)
            for item in root.findall(".//item"):
                title, url, published = (item.findtext(field, "").strip() for field in ("title", "link", "pubDate"))
                if not title or not published or urlsplit(url).scheme != "https":
                    continue
                try:
                    date = parsedate_to_datetime(published).astimezone(timezone.utc).isoformat()
                except (ValueError, TypeError):
                    continue
                entries[url] = {"title": title[:250], "url": url, "date": date,
                                "source": source, "category": category(title, source)}
        except (httpx.HTTPError, ElementTree.ParseError):
            continue
    if entries:
        data = {"updated": datetime.now(timezone.utc).isoformat(),
                "items": sorted(entries.values(), key=lambda item: item["date"], reverse=True)[:30]}
        (ROOT / "public" / "news.json").write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")


def notify(client):
    webhook = os.getenv("DISCORD_WEBHOOK_URL")
    if not webhook:
        return
    parsed = urlsplit(webhook)
    if parsed.scheme != "https" or parsed.hostname != "discord.com" or not parsed.path.startswith("/api/webhooks/"):
        raise ValueError("無効なDiscord Webhookです")
    result = client.get("https://public.bitbank.cc/btc_jpy/ticker")
    result.raise_for_status()
    ticker = result.json()["data"]
    price, opening = float(ticker["last"]), float(ticker["open"])
    if not all(math.isfinite(value) and value > 0 for value in (price, opening)):
        raise ValueError("無効なbitbank価格です")
    change = 100 * (price / opening - 1)
    drop = float(os.getenv("DISCORD_DAILY_DROP") or "5")
    level = float(os.getenv("DISCORD_PRICE_LEVEL") or "0")
    conditions = []
    if change <= -drop:
        conditions.append("24時間下落")
    if change <= -10:
        conditions.append("24時間で10%以上下落")
    if level > 0 and price <= level:
        conditions.append("指定価格以下")
    scores_path = ROOT / "public" / "score-validation.json"
    reasons = []
    if scores_path.exists():
        scores = json.loads(scores_path.read_text(encoding="utf-8"))["widget"]
        now = datetime.now(timezone.utc).timestamp() * 1000
        if 0 <= now - scores["asOf"] <= 48 * 3600 * 1000:
            for threshold in (70, 85):
                if scores["bottom"] >= threshold:
                    conditions.append(f"日足底値スコア{threshold}以上")
            if scores["reversal"] >= 85:
                conditions.append("日足反転条件成立")
            for threshold in (30, 20):
                if scores["rsi"] is not None and scores["rsi"] < threshold:
                    conditions.append(f"日足RSI {threshold}未満")
            reasons.append(f"底値 {scores['bottom']} / 反転 {scores['reversal']} / RSI {scores['rsi']}")
    state_file = ROOT / "backend" / "alert-state.json"
    previous = json.loads(state_file.read_text(encoding="utf-8")) if state_file.exists() else []
    activated = [condition for condition in conditions if condition not in previous]
    if activated:
        time = datetime.fromtimestamp(ticker["timestamp"] / 1000, timezone.utc).isoformat()
        link = os.getenv("DASHBOARD_URL", "")
        content = f"BTC/JPY ¥{price:,.0f} · 24h {change:+.2f}%\n{' / '.join(activated)} · {time}\n{' '.join(reasons)}\n{link}"
        try:
            response = client.post(webhook, json={"content": content, "allowed_mentions": {"parse": []}})
        except httpx.HTTPError:
            raise RuntimeError("Discordへの接続に失敗しました") from None
        if not response.is_success:
            raise RuntimeError(f"Discordが通知を拒否しました HTTP {response.status_code}")
    temporary = state_file.with_suffix(".tmp")
    temporary.write_text(json.dumps(conditions, ensure_ascii=False), encoding="utf-8")
    temporary.replace(state_file)


if __name__ == "__main__":
    with httpx.Client(timeout=12, follow_redirects=False) as connection:
        publish_news(connection)
        notify(connection)
