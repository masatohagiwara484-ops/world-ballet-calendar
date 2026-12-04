# Day 16 Report — Ingestion Phase 0: accurate data for more houses

_Date: 2026-12-03_

> Bilingual report (English first, then 日本語) — per the immutable Day Report rule.

---

## 1. Goal / ゴール

**EN:** The first full 37-house crawl ran on the owner's Mac on 2026-12-03.
About 15 houses came back with an accurate full season; most of the rest failed
because of faults in our pipeline, not because of the houses. The owner's
priority: raise the number of houses with **accurate** data, and turn the crawl
into an efficient weekly workflow with no wasted runs.

**JA:** 2026-12-03、オーナーのMacで初めて全37館をクロールした。正確な全シーズンが
取れたのは約15館。残りの多くは館側ではなく**こちらのパイプラインの不具合**で失敗していた。
オーナーの優先順位は「正確なデータが取れる館の数を増やす」こと、そしてクロールを
無駄のない週次ワークフローにすること。

---

## 2. Shipped / 成果

**EN:**
- **Write failures fixed.** Six houses (PNB, Washington, Finnish, Hong Kong, NDT,
  Zürich) crashed on a missing company row → `ensureCompany` inserts it first.
  A work-slug clash broke production writes → `dedupeWorkSlugs`.
- **No more false cancellations.** Runs that simply ended, and rows that were
  never published, are no longer reported as "cancelled" on every crawl.
- **Faster crawl.** "Load more" no longer clicks 40 times at Paris, NYCB, SFB
  and Boston: it stops after three rounds without new items.
- **Telegram off by default for this workflow.** `INGEST_TELEGRAM=off`, and the
  first send error turns Telegram off for the rest of the run.
- **Junk filtered at the source and at publish.** Open trainings, open studios,
  pre-performance talks, advent calendars, family mornings, chamber music, and
  visiting companies at the Royal Ballet (Ballet Black, London City Ballet).
  The publish guard (terminal and Telegram alike) now applies the same company
  rules.
- **New extractor.** `INGEST_MODEL` (default Claude Opus 5.5, effort medium)
  replaces Haiku 4.5. The model is told which company it is reading and the
  titles already on file, so guest companies are left out and titles stay
  stable (no more "Nutcracker" vs "The Nutcracker" duplicates). **Every row must
  be grounded in the page text** — a row whose title and quoted evidence are
  not on the page is dropped and logged. Cut-off answers are split and re-read;
  refusals are logged.
- **House health table** at the end of each run — OK / THIN / FAIL / CACHED with
  productions, months covered and the reason — saved to
  `scripts/ingest/.reports/health-latest.json`. `--retry` re-crawls only the
  THIN and FAIL houses.
- **Month-paged calendars:** a source can now carry a `monthUrl` template
  (`{YYYY}`/`{MM}`) — the fix for Munich and Vienna returning December only, once
  the real month URL is read in Chrome.
- **`review:pending -- --tidy`** rejects only rows that could never publish
  (ended, implausible dates, non-performances, visiting companies, legacy
  `…-0026` ids, cancel markers of ended runs). Everything else stays for the owner.
- **`npm run ingest:compare`** re-runs the saved model inputs against several
  models, so the model choice rests on our own pages, not on guesswork.
- Self-tests extended (grounding, filters, ended-run cancellations, month URLs);
  all green.

**JA:**
- **書き込みエラー解消。** 6館（PNB、ワシントン、フィンランド、香港、NDT、チューリッヒ）が
  カンパニー行の欠落でクラッシュ → `ensureCompany` で先に作成。作品スラッグ衝突も
  `dedupeWorkSlugs` で解消。
- **誤った「中止」判定を解消。** 終演した公演や未公開の行を毎回「中止」と報告しない。
- **クロール高速化。** パリ・NYCB・SFB・ボストンで「もっと見る」を40回押し続ける問題を修正
  （3回増えなければ停止）。
- **Telegram はこのワークフローでは停止。** `INGEST_TELEGRAM=off`、送信エラー時も自動停止。
- **ゴミ行を抽出時と公開時の両方で除外。** 公開トレーニング、オープンスタジオ、プレトーク、
  アドベントカレンダー、室内楽、ロイヤル・バレエの客演カンパニーなど。公開ガード
  （ターミナル・Telegram共通）も同じ規則を適用。
- **新しい抽出器。** `INGEST_MODEL`（既定 Claude Opus 5.5、effort medium）。
  モデルに「どのカンパニーのページか」と既存タイトルを渡し、客演を除外しタイトルを固定。
  **全行がページ本文に根拠を持つことを検証** — タイトルも引用もページに無い行は破棄して記録。
  出力切れはチャンクを分割して再読、拒否はログに記録。
- **館ごとの健全性表**（OK / THIN / FAIL / CACHED、公演数・カバー月数・理由）を毎回出力し
  `scripts/ingest/.reports/health-latest.json` に保存。`--retry` で THIN/FAIL の館だけ再クロール。
- **月ごとのカレンダー対応：** `monthUrl` テンプレート（`{YYYY}`/`{MM}`）。ミュンヘン・
  ウィーンが12月分しか取れない問題の修正手段（実URLはChromeで確認してから設定）。
- **`review:pending -- --tidy`**：公開され得ない行だけを却下。他はオーナー確認用に残す。
- **`npm run ingest:compare`**：保存済みの入力で複数モデルを比較し、根拠を持ってモデルを選ぶ。
- セルフテスト追加（根拠検証、フィルタ、終演の中止判定、月URL）— すべて合格。

### Review follow-up / レビュー指摘の反映

**EN:** A `code_reviewer` pass found no blockers; seven fixes applied:
pending rows the house stops listing are debounced and rejected (they could
otherwise be approved later); a **partial read** (refusal, failed or cut-off
chunk) no longer counts absences, so it can't cancel live rows, and marks the
house THIN; grounding now rejects a fabricated quote and a date whose day is not
in the quote; refusals retry on the previous model (server-side fallback);
the max_tokens split can't drop a tail; "gala … guest" and in-title "Einführung"
no longer drop real shows; the health report is written only by real crawls and
merged, so `--retry` keeps the full picture. Work-slug de-duplication also
checks the suffixed slug.

**JA:** `code_reviewer` の確認でブロッカーは無し。7件を修正：掲載が消えた未承認行は
猶予後に却下（後から誤承認されないように）。**部分的な読み取り**（拒否・失敗・出力切れ）
では「消えた」と数えず公開中の行を中止扱いにしない（館は THIN 表示）。根拠検証は
偽の引用と、引用に無い日付を拒否。拒否時は前世代モデルで自動再試行。出力切れ分割で
末尾を失わない。「ガラ…ゲスト」や題名中の「Einführung」で本物の公演を落とさない。
健全性レポートは実クロール時のみ保存し統合（`--retry` 後も全体像を保持）。

---

## 3. Not done yet / 未対応

**EN:** Per-house repairs that need Chrome on the Mac: the Met (JSON-LD gone),
Bayerische Staatsoper and Wiener Staatsoper/Staatsballett (month URLs), Royal
Opera, Boston, Royal Swedish, Zürich, Hungarian, Joffrey (bot wall), Bolshoi and
Mariinsky (no source). They are listed in the `season-refresh` skill, step 3.
None of this was run against live sites from the cloud container — it cannot
reach the houses, Supabase or the API. The next Mac run is the real test.

**JA:** Mac上のChromeが必要な館ごとの修理：メト（JSON-LD消失）、バイエルン国立歌劇場と
ウィーン国立歌劇場/バレエ（月URL）、ロイヤル・オペラ、ボストン、スウェーデン王立、
チューリッヒ、ハンガリー、ジョフリー（ボット対策）、ボリショイ・マリインスキー（ソース無し）。
`season-refresh` スキルの手順3に記載。クラウド環境からは館・Supabase・APIに届かないため、
本番での確認は次回のMac実行で行う。
