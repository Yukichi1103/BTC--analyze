# BTC AI Analyzer

bitbankの無料公開APIを利用する、個人用のBTC/JPY分析ダッシュボードです。注文・出金・自動売買機能はありません。

## 現在動作する機能

- bitbank WebSocketによる現在価格、24時間高値・安値・出来高のリアルタイム表示
- 公開REST APIによる複数時間足ローソク足と出来高チャート
- RSI、SMA、MACDを用いた底値スコアと反転確認スコア（両者を分離）
- 実データから生成する日本語のルールベース分析
- レスポンシブUI、PWAマニフェスト、iPhoneホーム画面追加
- Scriptableウィジェット、FastAPIプロキシ/設定検証の基盤
- 指標計算の自動テスト

底値スコアはテクニカル条件の一致度です。配点と観測値は画面で確認できます。確定日足を使った5戦略のバックテスト、リッジ回帰による5期間の価格予測、急落比較、RSS、市場心理、端末内の仮想取引を表示します。

## Windowsで起動

Node.js 20.9以上が必要です。初回は `setup.bat`、以後は `start.bat` をダブルクリックします。手動なら `npm install`、`npm run dev` の順に実行し、<http://localhost:3000> を開きます。

## FastAPI（任意）

Python 3.11以上をインストール後、`cd backend`、`python -m venv .venv`、`.venv\\Scripts\\pip install -r requirements.txt`、`.venv\\Scripts\\uvicorn main:app --reload` の順です。現フロントはサーバー停止中でも公開APIへ直接接続します。

## Scriptable

1. iPhoneにScriptableをインストールし、`scriptable/btc-widget.js`を新規スクリプトへ貼り付けます。
2. ホーム画面にScriptableウィジェットを追加し、このスクリプトを選択します。
3. 公開済みダッシュボードURLをWidget Parameterに指定します。

iOSが更新間隔を管理するためリアルタイム更新は保証されません。ローカルホストURLはiPhoneからPCへ直接つながらない点にも注意してください。

## セキュリティと無料運用

公開先は GitHub Pages の無料枠（公開リポジトリ）を想定しています。公開される内容はアプリのソースと公開市場データです。スマホからは発行された HTTPS URL を開けば、PCの電源や自宅のWi-Fiに依存せず、ブラウザとbitbankが直接通信します。

1. このプロジェクトを GitHub の公開リポジトリへアップロードし、Settings → Pages → Source を GitHub Actions に設定します。
2. このリポジトリのビルドは `/BTC--analyze` をベースパスとして使用します。フォーク先で公開する場合はワークフローの `NEXT_PUBLIC_BASE_PATH` を変更します。
3. `main` へのプッシュで **Update and deploy BTC Analyzer** が実行されます。Pages設定後に手動でも実行できます。公開先はデプロイジョブに表示されます。ワークフローは毎日01:23 UTCに分析を更新し、発行済み予測と確認できた実績をリポジトリに保存します。
4. Discordを使う場合だけ `DISCORD_WEBHOOK_URL` を Actions の **Secret** に登録します。任意のVariablesは `DISCORD_DAILY_DROP`（既定5）、`DISCORD_PRICE_LEVEL`、`DASHBOARD_URL` です。条件の新規成立を日次実行で確認します。

GitHubのスケジュールは遅延や停止があり、公開リポジトリは60日間活動がないと定期実行が無効になる場合があります。静的ページとbitbankへの直接接続は引き続き利用できます。無料運用では分析・Discordの日次更新を前提としています。

iPhoneでは公開URLをSafariで開き、共有メニューから「ホーム画面に追加」を選びます。ScriptableのWidget Parameterにも同じURLを設定します。

ローカルで分析を更新するには `backend\.venv\Scripts\python.exe backend\research.py` と `backend\.venv\Scripts\python.exe backend\feeds.py` を実行します。ローカルDiscordはPythonプロセスの環境変数にWebhookを設定します。

## 検証

作業済みの項目と残作業は [開発チェックリスト](DEVELOPMENT_CHECKLIST.md) に記録しています。既存の仮想環境があるPCでは `start-api.bat` でAPIを起動でき、`backtest.bat` で確定日足の取得と基準バックテストを実行できます。同じWi-Fiのスマホからは、Windowsのネットワーク設定で許可されている場合に `http://<PCのLAN IP>:3000` を開いてください。LAN利用中はPCの稼働が必要です。

`npm test` と `npm run build` を実行します。投資判断は利用者自身で行ってください。
