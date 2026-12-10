// The widget parameter can override the published dashboard URL.
const defaultDashboard = "https://yukichi1103.github.io/BTC--analyze/";
const dashboard = typeof args.widgetParameter === "string" && /^https:\/\//.test(args.widgetParameter)
  ? args.widgetParameter.replace(/\/*$/, "/") : defaultDashboard;
const api = "https://public.bitbank.cc/btc_jpy";
async function get(url) {
  if (!url) return null;
  try {
    const request = new Request(url);
    request.timeoutInterval = 8;
    return await request.loadJSON();
  } catch { return null; }
}
const day = new Date().toISOString().slice(0, 10).replace(/-/g, "");
const [quote, candles, research, scores] = await Promise.all([
  get(api + "/ticker"), get(api + "/candlestick/15min/" + day), get(dashboard && dashboard + "research.json"),
  get(dashboard && dashboard + "score-validation.json"),
]);
const widget = new ListWidget();
widget.backgroundColor = new Color("#111827");
if (dashboard) widget.url = dashboard;
const large = config.widgetFamily === "large";
const small = config.widgetFamily === "small";
function label(text, size, color) {
  const view = widget.addText(text);
  view.font = Font.mediumSystemFont(size);
  view.textColor = new Color(color);
  view.minimumScaleFactor = 0.6;
}
const currency = value => "¥" + Math.round(value).toLocaleString("ja-JP");
const ticker = quote?.data;
label("₿ BTC / JPY", 12, "#F7931A");
widget.addSpacer(4);
if (ticker && Number(ticker.last) > 0 && Number(ticker.open) > 0) {
  label(currency(Number(ticker.last)), small ? 22 : 30, "#FFFFFF");
  const change = (Number(ticker.last) / Number(ticker.open) - 1) * 100;
  label(`24h ${change >= 0 ? "+" : ""}${change.toFixed(2)}%`, 12, change >= 0 ? "#00DFA2" : "#FF4D67");
} else label("価格を取得できません", 13, "#FF4D67");
const prices = (candles?.data?.candlestick?.[0]?.ohlcv || []).slice(-48).map(row => Number(row[3])).filter(Number.isFinite);
if (prices.length >= 2) {
  const width = small ? 130 : 260, height = large ? 90 : small ? 24 : 44;
  const canvas = new DrawContext();
  canvas.size = new Size(width, height);
  canvas.opaque = false;
  const top = Math.max(...prices), bottom = Math.min(...prices);
  const path = new Path();
  prices.forEach((price, index) => {
    const point = new Point(2 + index * (width - 4) / (prices.length - 1),
      2 + (height - 4) * (top - price) / (top - bottom || 1));
    if (index === 0) path.move(point);
    else path.addLine(point);
  });
  canvas.addPath(path);
  canvas.setStrokeColor(new Color("#8B5CF6"));
  canvas.setLineWidth(2);
  canvas.strokePath();
  widget.addImage(canvas.getImage()).imageSize = new Size(width, height);
}
if (large) {
  const prediction = research?.forecasts?.find(item => item.days === 1);
  if (prediction) {
    label("1日予測レンジ", 12, "#94A3B8");
    label(currency(prediction.lower) + " ～ " + currency(prediction.upper), 14, "#FFFFFF");
    label("起点 " + new Date(prediction.origin).toISOString().slice(0, 10) + " UTC", 10, "#94A3B8");
  } else label("予測データ取得不可", 12, "#94A3B8");
}
if (!small && scores?.widget) {
  const data = scores.widget;
  label(`確定日足 · 底値 ${data.bottom} / 反転 ${data.reversal}`, 12, "#FFFFFF");
  if (large && data.rsi != null) label(`RSI ${data.rsi.toFixed(1)} · ${new Date(data.asOf).toISOString().slice(0, 10)} UTC`, 10, "#94A3B8");
}
widget.addSpacer();
const timestamp = Number(ticker?.timestamp);
if (timestamp > 0) {
  const time = new Date(timestamp).toLocaleString("ja-JP", { hour: "2-digit", minute: "2-digit" });
  label(`市場データ ${time}${Date.now() - timestamp > 120000 ? " · 更新停止" : ""}`, 10, "#94A3B8");
}
widget.refreshAfterDate = new Date(Date.now() + 15 * 60_000);
if (config.runsInWidget) Script.setWidget(widget);
else await widget.presentMedium();
Script.complete();
