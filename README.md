# 予約カレンダーアプリ（Googleカレンダー連携）

Jicoo のような「空き時間を選ぶだけで予約できる」ページです。

- Googleカレンダーの予定を見て、**空いている時間だけ**を表示
- 予約するとGoogleカレンダーに予定を作成し、**Google Meet URLを自動発行**
- ゲストにGoogleから**招待メールが自動送信**（メール配信サービス不要）
- 予定の前後バッファ、受付時間、何時間前まで予約可能か、何日先まで予約可能か を設定可能
- ゲスト用のキャンセルリンク（署名付き・改ざん不可）
- スマホ対応

## 1. まずデモで動かす（Google設定なし）

```bash
npm install
cp .env.example .env.local   # MOCK_GOOGLE=1 のままでOK
npm run dev
```
http://localhost:3000 を開く。予約はメモリ上に保存されます。

## 管理画面

`/admin` を開き、パスワード（`ADMIN_PASSWORD`、未設定なら `ADMIN_SECRET`）でログインします。
- これからの予約・過去30日の予約の一覧（お名前・会社名・メール・メッセージ・Meetリンク）
- 予約のキャンセル（お客様にもGoogleからキャンセル通知が届きます）
- Google連携の状態、現在の受付時間・メニュー設定の確認
- **設定の変更（`/admin/settings`）**：チーム名・曜日ごとの受付時間・休業日・予約メニュー（追加/削除/非公開、所要時間、刻み、前後の間隔、締切、予約可能期間、場所、入力項目、色）
- QRコードページ（`/qr`）へのリンク

## データの保存先（Supabase: mambalike-app）

| テーブル | 中身 |
|---|---|
| `booking_settings` | 全体設定（チーム名・受付時間・休業日）※1行だけ |
| `booking_event_types` | 予約メニュー（1行＝1メニュー） |
| `bookings` | 予約の記録（予約・キャンセル時に自動で書き込み） |

すべて RLS 有効・ポリシーなし（アプリのサーバーだけが `SUPABASE_SERVICE_ROLE_KEY` で読み書き）。
`SUPABASE_URL` と `SUPABASE_SERVICE_ROLE_KEY` を設定しないと、設定はメモリ上だけ（再起動で元に戻る）になります。
空き時間の判定は引き続き Googleカレンダーの予定で行います。

## 2. メニュー・受付時間の変更

管理画面の「⚙ 設定を変更」から行います（Supabase未接続時の初期値は `config/booking.config.ts`）。
- `weeklyHours` … 曜日ごとの受付時間
- `eventTypes` … 予約メニュー（所要時間、刻み、バッファ、締切、説明文など）
- `blockedDates` … 休業日

## 3. Googleカレンダーと連携する

1. [Google Cloud Console](https://console.cloud.google.com/) でプロジェクトを作成し、**Google Calendar API** を有効化
2. 「Google Auth Platform」で同意画面を作成（対象：外部）。「対象」→ **テストユーザー** に、予約を入れるカレンダーのGoogleアカウントを追加
3. 「クライアント」→ **ウェブ アプリケーション** を作成。承認済みのリダイレクトURI：`{APP_URL}/api/auth/google/callback`
4. Vercel の環境変数に `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` / `APP_URL` を設定し、`MOCK_GOOGLE` を削除して Redeploy
5. 管理画面の「**Googleカレンダーと連携する**」を押して、予約を入れたいアカウントで許可（鍵は Supabase の `booking_google` に自動保存）

> 同意画面が「テスト」のままだと連携が7日で切れます。管理画面に赤い表示が出たら「Googleカレンダーと連携する」を押し直してください（1分で終わります）。「アプリを公開」で本番にできれば切れなくなります。

## LINE通知

予約・キャンセルのたびに、LINEグループ（または個人）へお知らせを送ります。

1. LINE公式アカウントを作成し、Messaging API を有効化
2. Webhook URL：`{APP_URL}/api/line/webhook`（「Webhookの利用」をオン）
3. Vercel に `LINE_CHANNEL_SECRET` と `LINE_CHANNEL_ACCESS_TOKEN` を設定して Redeploy
4. 公式アカウントを通知したいLINEグループに招待し、グループで「面談登録」（面談予約の通知）または「パーソナル登録」（パーソナル予約の通知）と送る。止めるときは「面談解除」「パーソナル解除」
5. 管理画面の「LINEにテスト通知」で確認

## 前日リマインド

毎日18時ごろ（Vercel の定期実行 `vercel.json`）、翌日に予約がある方へ、連携アカウントのGmailから案内メールを送ります（日時・内容・担当・Meet/Zoomのリンク・キャンセル用リンク）。

- Vercel に `CRON_SECRET`（英数字30文字以上）を設定
- Google連携で「メール送信」も許可が必要（管理画面に案内が出たら連携し直す）
- 管理画面の「明日の分を今すぐ送る」で手動送信も可能。送った記録は `bookings.reminder_sent_at`（二重送信しない）
- 設定画面でオン・オフ可

## パーソナル予約（同じコードで2つ目のサイト）

Vercel で同じリポジトリをもう1つのプロジェクトとして公開し、環境変数 `DB_PREFIX=personal_` を付けると、パーソナル予約のサイトになります。

- データは Supabase の `personal_booking_settings` / `personal_booking_event_types` / `personal_bookings`（面談予約とは別）
- 管理画面の設定で **店舗**（名前・住所・曜日ごとの受付時間）と **トレーナー**（名前・Googleカレンダーのメール・担当店舗）を登録
- お客様は予約ページで店舗を選び → 日時を選ぶ。担当店舗のトレーナーの誰かが空いていれば枠が出て、予約時に空いている人（その日の予約が少ない人から）に自動で割り当て
- トレーナーのGoogleカレンダーは、連携アカウントに「予定の表示（時間枠のみ）」以上で共有するとかぶりを避けられる（共有なしでも、このサイトの予約どうしは重ならない）
- Google連携・リマインドの送信元・LINE通知先は面談予約と共通（LINEには「【パーソナル】」が付く）。連携のつなぎ直しは面談予約の管理画面で行う
- 環境変数：`DB_PREFIX` `SUPABASE_URL` `SUPABASE_SERVICE_ROLE_KEY` `ADMIN_PASSWORD` `ADMIN_SECRET` `APP_URL` `GOOGLE_CLIENT_ID` `GOOGLE_CLIENT_SECRET` `CRON_SECRET` `LINE_CHANNEL_ACCESS_TOKEN`

## 4. 公開（例: Vercel）

GitHubにpushして [Vercel](https://vercel.com) でインポート → Environment Variables に `.env.local` と同じ値（`MOCK_GOOGLE` 以外）を設定 → デプロイ。
`APP_URL` とGoogleのリダイレクトURIを本番URLに合わせてください。

## テスト

```bash
npm test
```
