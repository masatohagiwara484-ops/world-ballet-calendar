# Day 16 Report — Instagram F1 Weekly Pack & Share Cards (P6 / S2 / N5)

> Bilingual report (English first, then 日本語) — per the immutable Day Report rule.

---

## English

**Goal.** Make the weekly Instagram post a one-tap job for the owner: images,
caption, hashtags and alt text all generated from published data.

**Shipped.**
- `npm run social:week` → `social-posts/week-YYYY-MM-DD/`: 1080×1350 carousel
  (cover · up to five runs · close) rendered by the site's own `next/og` engine
  in The Printed Programme (paper, ink, velvet, brass; Bodoni Moda + Inter),
  `caption.txt` (EN), `caption-ja.txt`, `alt-text.txt`, `post.md` (posting
  checklist, slide copy, swap candidates, exclusions) and `pack.json`.
- Trust rules: published rows only (a `--snapshot` must be all `published`);
  runs without published nights show their opening / final date and "Nights to
  be confirmed", never a nightly listing; confirmed runs with no night in the
  week are dropped; duplicate listings, non-performances and non-Latin titles
  are held back and listed for the owner.
- `npm run social:selftest` (21 checks, renders real PNGs) added to CI.
- S2: share cards were still the pre-redesign dark/Playfair style. Restyled to
  the print system, centred for square crops, week card uses the same selection
  and nights rules, performance card says "Nights to be confirmed". Fixed a live
  bug: three page descriptions showed a literal `&rsquo;` in link previews.
  `SITE_URL` falls back to the live domain.
- Playbook §5a: the first four weeks (Dec 2026).

**Verified.** Real published rows for 7–13 Dec (exported via Supabase MCP,
since the container cannot reach Supabase) → 7 slides, inspected one by one;
OG routes 200 from a production build; a phone-width mock of feed, link card
and square thumbnail.

**Open.** Data issues seen while generating: "George Balanchines" (missing
apostrophe), Met venue stored as "Metro Opera", "Paris Opera Ballet School
Demonstrations" not caught by the non-performance filter, operas duplicated
under the Paris Opera Ballet company, NNTT titles in Japanese only (S7).

---

## 日本語

**ゴール.** 週次の Instagram 投稿を、オーナーが「投稿ボタンを押すだけ」にする。
画像・キャプション・ハッシュタグ・代替テキストをすべて公開済みデータから生成する。

**実装.**
- `npm run social:week` → `social-posts/week-YYYY-MM-DD/` に、1080×1350 の
  カルーセル（表紙・最大5公演・締め）、英日キャプション、代替テキスト、
  投稿手順書 `post.md`、`pack.json` を出力。描画はサイト自身の `next/og`、
  デザインは The Printed Programme。
- 信頼ルール：公開済みのみ。各回未公開の公演は開幕日／千秋楽と
  「Nights to be confirmed」だけを表示し、毎晩公演と読める表現はしない。
  重複掲載・非公演・日本語のみの題名は自動で外し、理由を `post.md` に記載。
- `npm run social:selftest`（21項目＋実画像生成）を CI に追加。
- S2：共有カードが旧デザイン（黒地＋Playfair）のままだったため刷新。正方形
  サムネイルでも題名が切れないよう中央揃え。週カードは各回ルールに準拠。
  本番でリンクプレビューに `&rsquo;` が文字のまま出ていた不具合を修正。
- プレイブック §5a に最初の4週間の投稿計画。

**残課題.** データの誤り（"George Balanchines"、Met の会場名 "Metro Opera"、
バレエ学校デモンストレーションの混入、パリ・オペラ座のオペラ重複、新国立劇場の
日本語題名＝S7）。
