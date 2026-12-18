# Affiliate setup — 提携リンクの申請と設定 (P4 / M6)

Runbook for turning the partner links into commission-bearing links. The plan
lives in `docs/ROADMAP.md` (P4 / M6); this file is the how-to.
提携リンクで収益を出すための手順書。計画は ROADMAP の P4 / M6。

## 1. 現状（2026-12-04）

| パートナー | 用途 | 収益化 | 備考 |
|---|---|---|---|
| GetYourGuide | 観光・ツアー | ✅ 稼働中 | 直接提携 `partner_id=UCDLK80`（コードに既定値あり） |
| Tiqets | 美術館・観光施設 | ✅ 稼働 | Travelpayouts `p=2074` `campaign_id=89` |
| Klook | 観光（アジアで先頭） | ✅ 稼働 | Travelpayouts `p=4110` `campaign_id=137` |
| Welcome Pickups | 空港送迎 | ✅ 稼働 | Travelpayouts `p=8919` `campaign_id=627` |
| GetTransfer | 空港送迎 | ✅ 稼働 | Travelpayouts `p=4439` `campaign_id=147` |
| Airalo | eSIM | ✅ 稼働 | Travelpayouts `p=8310` `campaign_id=541` |
| Yesim | eSIM | ✅ 稼働 | Travelpayouts `p=5998` `campaign_id=224` |
| Kiwi.com | 航空券 | ✅ 稼働（日付なし） | 短縮リンク `kiwi.tpo.lv/WeFdCrzp`（`NEXT_PUBLIC_KIWI_LINK` で差し替え可） |
| Booking.com | ホテル | ⏳ 審査待ち | 承認までは通常の検索リンク |
| Trainline | 鉄道 | ⏳ 審査待ち | 同上 |
| Google Flights | 航空券 | — | 提携なし（一時的。後で差し替え予定） |

**選択式ボタン（2026-12-04）:** どの旅行ボタンも、押すとその用途のサイトだけ（最大 4 件）を
一覧で出す（`src/components/shared/PartnerChoice.tsx`、候補は `partnerOptions()`）。
サイトが 1 件だけの用途はボタン自体がそのリンク。サイトの追加・削除は
`src/lib/affiliate.ts` の `PROVIDERS` に 1 行足す／消すだけ。

## 1a. 2026-12-18 の状況と方針変更

- **Booking.com（Travelpayouts経由）**: 審査に「3ヶ月で1,000人以上の訪問」が必要。→ Vercel Web Analytics で訪問者数を記録し、達したら再申請。
- **CJ（直接）**: 振込先に日本・セルビアがなく申請不可。
- **つなぎの宿パートナー**: コード変更なしで追加できる枠を用意した。パートナー管理画面の
  ディープリンクを、プレースホルダ付きのテンプレートとして Vercel に入れる:
  - `NEXT_PUBLIC_HOTELS_ALT_URL` 例: `https://partner.example/search?aid=123&q={city}&in={checkin}&out={checkout}&sub={subid}`
    （使えるもの: `{city}` `{country}` `{checkin}` `{checkout}` `{lat}` `{lng}` `{subid}`）
  - `NEXT_PUBLIC_HOTELS_ALT_NAME` 例: `Agoda`
  - 設定すると「Stay」の選択肢に出て、手数料が出るので Booking.com より上に並ぶ。
- **並び順**: どの用途でも、手数料の出るサイトが先頭（Flights は Kiwi.com → Google Flights）。
- **計測**: Vercel Analytics のカスタムイベント `Partner click`（need / partner / live / page）、`Tickets click`、`Trip planned`。

## 2. 申請の方針 — Travelpayouts を 1 本目にする

5 社へ個別に申請する代わりに、**Travelpayouts**（旅行特化のアフィリエイト
ネットワーク）に 1 回登録し、その中で各ブランドに「参加」する。
支払い口座・税情報・レポートが 1 か所にまとまる。

- Booking.com・Tiqets・Airalo・Welcome Pickups は Travelpayouts での提供が複数の
  情報源で確認できた。Trainline も Travelpayouts にオファーページがある。
  **ただし掲載ブランドは変わるので、登録後にダッシュボードで各ブランドの有無を確認すること。**
- Travelpayouts で見つからないブランドだけ、下の「直接申請」に回す。
- GetYourGuide は直接提携のまま（二重計測を避けるため、コードは直接 ID を常に優先する）。

### 手順（オーナーが行う）

| # | やること | URL | 必要な情報 | 目安時間 |
|---|---|---|---|---|
| 1 | Travelpayouts に登録 | https://www.travelpayouts.com/ | メール、氏名、サイト URL `https://www.premierestages.com`、サイトの説明（下の英文を使用） | 10 分 |
| 2 | プロジェクト（サイト）を追加 | ダッシュボード → Projects | サイト URL、カテゴリ（Travel / Events）、月間訪問数の概算 | 5 分 |
| 3 | 各ブランドに参加 | ダッシュボード → Brands（Programs）で Booking.com / Tiqets / Airalo / Welcome Pickups / Trainline を検索し「Join」 | ブランドごとの規約への同意。一部は審査あり | 各 2 分＋審査（即日〜数日、ブランドによる。Booking.com は審査が長めになることがある） |
| 4 | 支払い設定 | ダッシュボード → Payments / Profile | 受取方法（PayPal・銀行送金など）、税情報（個人/法人、住所） | 15 分 |
| 5 | ブランドごとにリンクを 1 本ずつ生成し、値を控える | ダッシュボード → Tools → Links（リンク生成） | 生成された長い URL（`https://tp.media/r?...`）から `marker`・`trs`・`p`・（あれば）`campaign_id` を読み取る | 各 2 分 |
| 6 | 値を Vercel に入れて再デプロイ | 下の §3 | §3 の表 | 10 分 |

サイト説明（申請フォーム用・英文）:
> première is a curated guide to the world's great ballet and opera houses. Readers
> find a performance and plan the trip around it — hotels near the venue, trains
> between cities, airport transfers and things to do. Partner links appear beside
> each performance and on city travel pages, with a clear affiliate disclosure.

### 直接申請（Travelpayouts に無かった場合のみ）

| ブランド | 窓口 | 備考 |
|---|---|---|
| Booking.com | Booking.com Affiliate Partner Programme（https://www.booking.com/affiliate-program/v2/index.html） | `aid` を発行。→ `NEXT_PUBLIC_BOOKING_AID` |
| Trainline | Partnerize 経由（https://www.thetrainline.com/about-us/partnerships/affiliates） | 問い合わせ affiliates@thetrainline.com |
| Tiqets / Airalo / Welcome Pickups | 各社サイトの "Affiliates" / "Partners" ページ | 発行された ID を下表の直接用変数へ |

## 3. 環境変数 — 名前と設定場所

設定場所: **Vercel → プロジェクト `world_ballet_opera_calender` → Settings →
Environment Variables**。Environment は **Production と Preview の両方** にチェック。
`NEXT_PUBLIC_*` は**ビルド時に埋め込まれる**ので、保存後に **Deployments → 最新 → Redeploy**
が必要（保存だけでは反映されない）。値はコミットしない。

### Travelpayouts（推奨ルート）

| 変数 | 値の出どころ | 必須 |
|---|---|---|
| `NEXT_PUBLIC_TP_MARKER` | 生成リンクの `marker=`（あなたのパートナー ID） | ✅ |
| `NEXT_PUBLIC_TP_TRS` | 生成リンクの `trs=`（premierestages.com のプロジェクト ID） | 生成リンクにあれば |
| `NEXT_PUBLIC_TP_P_BOOKING` | Booking.com のリンクの `p=` | ブランドごと |
| `NEXT_PUBLIC_TP_P_TIQETS` | Tiqets のリンクの `p=` | 〃 |
| `NEXT_PUBLIC_TP_P_TRAINLINE` | Trainline のリンクの `p=` | 〃 |
| `NEXT_PUBLIC_TP_P_WELCOME_PICKUPS` | Welcome Pickups のリンクの `p=` | 〃 |
| `NEXT_PUBLIC_TP_P_AIRALO` | Airalo のリンクの `p=` | 〃 |
| `NEXT_PUBLIC_TP_CAMPAIGN_<BRAND>` | そのブランドのリンクに `campaign_id=` があればその値 | 任意 |

`<BRAND>` = `BOOKING` · `TIQETS` · `TRAINLINE` · `WELCOME_PICKUPS` · `AIRALO`。
`marker` と、そのブランドの `p` の **両方** が入ったブランドだけが Travelpayouts 経由に切り替わる。

### 直接提携（Travelpayouts を使わないブランド）

| 変数 | ブランド |
|---|---|
| `NEXT_PUBLIC_BOOKING_AID` | Booking.com |
| `NEXT_PUBLIC_GYG_PARTNER_ID` | GetYourGuide（未設定でも既定値 `UCDLK80` で稼働） |
| `NEXT_PUBLIC_TIQETS_PARTNER` | Tiqets |
| `NEXT_PUBLIC_TRAINLINE_PID` | Trainline |
| `NEXT_PUBLIC_WELCOME_PICKUPS_REF` | Welcome Pickups |
| `NEXT_PUBLIC_AIRALO_REF` | Airalo |

直接 ID が入っているブランドは常に直接リンクになり、Travelpayouts では包まない（二重計測防止）。

### 安全性

- どの変数も未設定なら、リンクは各社の通常ページ（検索・路線ページ・国別ページ）として動く。
  `npm run affiliate:selftest` が「ID なし／直接 ID／Travelpayouts」の 3 通りを検証する。
- 入れた後の確認: 本番の都市ページ（例 `/cities/vienna`）で「Hotels」リンクのリンク先が
  `https://tp.media/r?marker=…` になり、中の `u=` に日付付きの Booking.com 検索が入っていること。
  **Travelpayouts ダッシュボードで生成したリンクと、パラメータ名が一致しているかを一度見比べること。**
  `/partners` のステータスも "live" に変わる。

## 4. クリック計測（どのページのどのリンクか）

すべての提携リンクに `placement`（配置名）が付き、各社のサブ ID として渡る:
Booking 直接 `label=`、GetYourGuide `cmp=`、Travelpayouts `sub_id=`。
これで **各社のレポート上で「どの配置が売上を生んだか」** まで分かる（クリック数だけでなく成約）。

| placement | 場所 |
|---|---|
| `perf-desk` | 公演ページ・予約デスク（ホテル・移動・体験） |
| `perf-phonebar` | 公演ページ・スマホ下部バーの Stay |
| `row-stay` | 一覧行（検索・今週・都市・カンパニー・作品・人物）の Stay nearby |
| `tile-stay` | Opening soon タイル／同じ作品の他都市タイルの Stay |
| `city` / `city-bar` | 都市ページのトリップ欄／スマホ下部バー |
| `cities-index` | `/cities` 一覧の Stay |
| `home-cities` | ホーム「Where to go」の Stay |
| `cal-timeline` / `cal-weeks` / `cal-trips` | `/calendar` のタイムライン／混雑週／トリップ |
| `journal` | ジャーナル記事の Plan your trip |

### サイト側のクリック数（提案・未実装）

サブ ID は「成約」を各社レポートで見せるが、サイト横断のクリック数は見えない。次の 2 案:

1. **Vercel Web Analytics のカスタムイベント（推奨）** — `@vercel/analytics` を入れ、
   提携リンクのクリックで `track('partner_click', { partner, placement, path })`。
   リンクに `data-partner` / `data-placement` を付け、レイアウトに 1 つのクリック
   リスナーを置くだけで全リンクを拾える（各コンポーネントの変更不要）。
   注意: カスタムイベントは Vercel の有料プラン機能。レイアウトへの追加はデザイン担当と調整。
2. **`/go` リダイレクト経由** — リンクを `/go?to=…&p=…` にし、サーバーで記録して 302。
   プラン不要だが記録先（Supabase テーブル＝migration）が要り、オープンリダイレクト
   対策（許可ドメインのみ）が必須。`rel="sponsored"` は維持できる。
