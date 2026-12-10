"use client";

import { useEffect, useState } from "react";

type Entry = { time: number; side: "購入" | "売却"; qty: number; price: number; equity: number };
type Account = { initial: number; cash: number; btc: number; basis: number; realized: number; entries: Entry[] };
const key = "btc-paper-v1";
const yen = (value: number) => `¥${Math.round(value).toLocaleString("ja-JP")}`;
const fresh = (initial: number): Account => ({ initial, cash: initial, btc: 0, basis: 0, realized: 0, entries: [] });

export default function Paper({ price, timestamp }: { price?: number; timestamp?: number }) {
  const [account, setAccount] = useState<Account | null>(null);
  const [amount, setAmount] = useState("0.01");
  const [initial, setInitial] = useState("1000000");
  const [message, setMessage] = useState("");
  useEffect(() => {
    try {
      const stored = localStorage.getItem(key);
      const loaded = stored ? JSON.parse(stored) as Account : fresh(1_000_000);
      if (!Number.isFinite(loaded.cash) || !Number.isFinite(loaded.btc) || !Array.isArray(loaded.entries)) throw Error();
      setAccount(loaded);
      setInitial(String(loaded.initial));
    } catch { setMessage("保存済み台帳を読み込めません。"); }
  }, []);
  function save(next: Account) {
    try { localStorage.setItem(key, JSON.stringify(next)); setAccount(next); setMessage(""); }
    catch { setMessage("台帳を保存できません。"); }
  }
  function trade(side: Entry["side"]) {
    const qty = Number(amount);
    if (!account || !price || !timestamp || Date.now() - timestamp > 120_000) { setMessage("新しい価格を受信してください。"); return; }
    if (!Number.isFinite(qty) || qty < 0.00000001 || qty > 1000) { setMessage("数量を確認してください。"); return; }
    const buy = side === "購入";
    const total = price * qty * (buy ? 1.0015 : 0.9985);
    if (buy ? total > account.cash : qty > account.btc) { setMessage("仮想残高が不足しています。"); return; }
    const baseSold = buy ? 0 : account.basis * qty / account.btc;
    const next = {
      ...account, cash: account.cash + (buy ? -total : total), btc: account.btc + (buy ? qty : -qty),
      basis: account.basis + (buy ? total : -baseSold), realized: account.realized + (buy ? 0 : total - baseSold),
    };
    next.entries = [...account.entries, { time: Date.now(), side, qty, price, equity: next.cash + next.btc * price }];
    save(next);
  }
  const equity = account && price ? account.cash + account.btc * price : null;
  const curve = account ? [account.initial, ...account.entries.slice(-100).map(entry => entry.equity)] : [];
  const ceiling = Math.max(...curve, 1), floor = Math.min(...curve, ceiling);
  return <section className="card dashboard-section" id="paper"><h2>仮想投資</h2>
    <p className="muted">端末内に保存する仮想取引。片道コスト0.15%。</p>
    {account && <><div className="indicator-values">
      <div className="metric"><small>仮想現金</small>{yen(account.cash)}</div>
      <div className="metric"><small>保有BTC</small>{account.btc.toFixed(8)}</div>
      <div className="metric"><small>平均取得単価</small>{account.btc ? yen(account.basis / account.btc) : "—"}</div>
      <div className="metric"><small>含み損益</small>{price ? yen(account.btc * price - account.basis) : "—"}</div>
      <div className="metric"><small>確定損益</small>{yen(account.realized)}</div>
      <div className="metric"><small>総資産・収益率</small>{equity == null ? "—" : `${yen(equity)} · ${((equity / account.initial - 1) * 100).toFixed(2)}%`}</div>
    </div>{curve.length > 1 && <svg viewBox="0 0 500 82" width="100%" role="img" aria-label="仮想取引時点の資産推移">
      <polyline fill="none" stroke="#00DFA2" strokeWidth="2" points={curve.map((value, index) =>
        `${index * 500 / (curve.length - 1)},${78 - 74 * (value - floor) / (ceiling - floor || 1)}`).join(" ")} />
    </svg>}<div className="row">
      <label>数量 (BTC) <input type="number" min="0.00000001" step="0.00000001" value={amount} onChange={event => setAmount(event.target.value)} /></label>
      <button onClick={() => trade("購入")}>仮想購入</button><button onClick={() => trade("売却")}>仮想売却</button>
    </div><details><summary>仮想取引履歴</summary><div className="table-scroll"><table><thead><tr><th>日時</th><th>操作</th><th>BTC</th><th>参照価格</th><th>約定時評価額</th></tr></thead><tbody>
      {account.entries.slice(-100).reverse().map((entry, index) => <tr key={`${entry.time}-${index}`}><td>{new Date(entry.time).toLocaleString("ja-JP")}</td><td>{entry.side}</td><td>{entry.qty}</td><td>{yen(entry.price)}</td><td>{yen(entry.equity)}</td></tr>)}
    </tbody></table></div></details></>}
    <details><summary>初期資金・リセット</summary><div className="row">
      <label>初期資金 (円) <input type="number" min="1" max="1000000000" value={initial} onChange={event => setInitial(event.target.value)} /></label>
      <button onClick={() => { const value = Number(initial); if (Number.isSafeInteger(value) && value >= 1 && value <= 1e9 && confirm("この端末の仮想取引履歴をリセットしますか？")) save(fresh(value)); }}>仮想台帳をリセット</button>
    </div></details>{message && <p role="status">{message}</p>}
  </section>;
}
