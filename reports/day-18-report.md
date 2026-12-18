# Day 18 Report — Product-review fixes: "Checked" dates, measurement, consent

> Bilingual report (English first, then 日本語) — per the immutable Day Report rule.

---

## English

**Goal.** Act on the 2026-12-17 product review (score 45.5 / 100) with the
owner's decisions D1–D5: make the age of every date visible and honest, start
measuring, and fix what the review found.

**Shipped.**
- **"Checked" dates (D2–D4).** Migration 014 adds `performances.last_checked`,
  backfilled from the best evidence held (later of approval and last crawl
  sighting). It moves on *every* confirmation — a crawl that finds a live run
  unchanged (or only its price moved), an official page identical to the last
  good read, and every approval (terminal and Telegram share
  `src/lib/checked-stamp.ts`). It never publishes or edits a run.
- **Freshness rule (D1).** `src/lib/freshness.ts`: checked ≤ 30 days → normal;
  31–90 days → "please reconfirm with the house"; not checked for 90 days →
  withheld from every list (data layer), its own page noindexed with a warning.
  Live data on 18 Dec: every house reads as checked in December except the
  Metropolitan Opera (last seen 4 Aug), which is withheld until re-crawled.
- **Shown everywhere (D3).** Performance page, every performance row, company
  pages ("Every run checked against … since date"), home numbers, footer ("Latest check against the houses …", one cached one-row query); claims about
  every run use the oldest check ("every run checked since …"), sitemap `lastmod` from real
  approvals instead of the build time. Copy (D5): "every date checked with the
  house" became "each run checked against the house's own listing".
- **Measurement.** Vercel Web Analytics (cookieless) with `Partner click`,
  `Tickets click` and `Trip planned` events — also the evidence for the
  Booking.com application (1,000 visitors in 3 months).
- **Affiliate.** Earning partners list first (Kiwi before Google Flights); a
  second hotel partner can be added from Vercel with a URL template
  (`NEXT_PUBLIC_HOTELS_ALT_URL`) while Booking.com waits.
- **Consent.** A print-style banner; the Travelpayouts script and Google Maps
  load only after "Allow both". Privacy page updated.
- **Trust & SEO.** `/about` (dancer-run, how dates are checked), Journal byline
  (Person in JSON-LD), guide notes on Nutcracker / Swan Lake / Giselle and Paris
  / London / Vienna / New York (drafts for the owner's voice), newsletter on
  performance pages.
- **Bugs.** Stay label now reads the link's check-in / check-out; the home
  count-up always lands on the real figure; search results kept dropping the
  provenance fields (found during visual check).
- Self-tests: freshness + stay label in `nights:selftest`; affiliate order and
  template in `affiliate:selftest`. Lint, type check, all self-tests and the
  production build pass.

**Review.** `code_reviewer`: deploy-order blocker fixed in code (the 90-day rule switches on only once migration 014 is live); cache hits skip rows already missing; approvals stamp the crawl's read time and only rows they moved; `audit-published` warns two weeks before a run is withheld.

**Owner next.** Apply migration 014 · enable Web Analytics in Vercel · submit
the sitemap in Search Console · rewrite the About and guide drafts · find a
hotel partner that pays to Japan/Serbia · run the weekly refresh.

---

## 日本語

**目的.** 2026-12-17 のプロダクトレビュー（45.5点）に、オーナー決定 D1〜D5 で対応。
日付の鮮度を見える化し、計測を始め、指摘された不具合を直す。

**実装.**
- **「確認済み」の日付（D2〜D4）.** migration 014 で `performances.last_checked` を追加
  （承認日と最後にクロールで確認した日の新しい方で初期化）。確認のたびに更新される —
  クロールで公開中の公演が変わっていない（または価格だけ変わった）とき、公式ページが
  前回と同一のとき、承認したとき（ターミナルと Telegram は同じ `src/lib/checked-stamp.ts`）。
  公開・編集は一切しない。
- **鮮度ルール（D1）.** 30日以内＝通常表示、31〜90日＝「劇場で再確認を」、
  90日以上未確認＝全一覧から除外（データ層）、公演ページは警告＋noindex。
  12/18 時点の実データでは、メトロポリタン・オペラ（最終確認 8/4）以外は全館12月確認済み。
- **表示（D3）.** 公演ページ、全公演行、劇団ページ、トップの数字、フッター
  （「Latest check against the houses …」。全公演についての表示は最も古い確認日を使う）、sitemap の lastmod。文言（D5）も実態に合わせて変更。
- **計測.** Vercel Web Analytics（Cookieなし）と、`Partner click`・`Tickets click`・
  `Trip planned` のイベント。Booking.com 再申請の訪問者数の証拠にもなる。
- **アフィリエイト.** 手数料の出るサイトを先頭に（Flights は Kiwi が先頭）。Booking.com
  承認までのつなぎとして、Vercel の環境変数（URLテンプレート）だけで宿パートナーを追加できる。
- **Cookie同意.** バナーを追加。Travelpayouts のスクリプトと Google Maps は「Allow both」後のみ読み込む。
- **信頼・SEO.** `/about`、Journal の署名、作品3本・都市4つのガイド文（オーナーの言葉に
  書き直す前提の下書き）、公演ページのニュースレター登録。
- **不具合.** 宿の表示をリンクのチェックイン／アウトに統一、トップの数字が必ず実数で止まる、
  検索結果で確認日が落ちていた不具合（画面確認で発見）を修正。

**オーナーの次の作業.** migration 014 の適用・Vercel で Web Analytics を有効化・
Search Console に sitemap 登録・About とガイド文の書き直し・日本／セルビアで受け取れる
宿パートナー探し・週次リフレッシュの実行。
