# 授業クチコミ（仮）— Phase 1 試作版

ダミーデータで動く画面の試作です（`workflow_MVP開発計画.md` の Phase 1）。

## 開き方

`index.html` をダブルクリックしてブラウザで開くだけで動きます。サーバーは不要です。
スマホでの見た目は、PCのブラウザの開発者ツール（Chrome なら F12 →「デバイスのツールバー」）で確認できます。

## 試せること

- トップで授業名を検索する（空欄なら全件）
- 授業ページで集計と口コミを見る。**投稿前は2件だけ**表示される
- 口コミを投稿すると、すべての授業の口コミが全件読めるようになる
- 同じ授業に2回目の投稿はできない
- 口コミを通報する
- 授業を追加する（名前を入れると似た授業が候補に出る。同じ授業は二重登録できない）
- フッターの「試作データをリセット」で、追加した内容を消してダミーデータに戻す

追加した内容はブラウザ（localStorage）に保存されます。

## ファイルの役割

| ファイル | 役割 |
|---|---|
| `index.html` / `js/search.js` | トップ（検索） |
| `course.html` / `js/course.js` | 授業ページ（集計・口コミ・投稿・通報） |
| `add-course.html` / `js/add-course.js` | 授業の追加 |
| `terms.html` | 利用規約（試作版） |
| `js/config.js` | 選択肢・上限値・入力チェック。曜日や時限の数はここで変える |
| `js/dummy-data.js` | ダミーデータ（Phase 1 のみ） |
| `js/data.js` | データの読み書き。**Phase 2 ではこのファイルだけを Supabase 版に置き換える** |
| `js/util.js` | 共通の小さな関数（要素の作成など） |
| `css/style.css` | 見た目（スマホ優先、ダークモード対応） |

## テスト

Node.js が必要です。`site` フォルダで次を実行します。

| コマンド | 内容 |
|---|---|
| `node tests/test-data.js` | `js/data.js` のデータ処理（検索・集計・投稿特典・重複防止など）を確認 |
| `node tests/test-e2e.js` | Chrome を自動操作し、スマホ幅で画面のボタン操作を確認（40項目）。Chrome が必要 |
| `node tests/test-schema.mjs` | `supabase/schema.sql` を PC 上の PostgreSQL（PGlite）で実行し、権限・制約・関数を確認（46項目）。初回だけ `npm install` が必要 |

E2E テストは毎回まっさらなブラウザで動くので、自分のブラウザの試作データには影響しません。
Phase 2 で `data.js` を Supabase 版に置き換えたら、`test-data.js` は作り直しが必要です（`test-e2e.js` は画面の確認なので、ほぼそのまま使えます）。

## 守っていること

- 口コミなど利用者が書いた文字は、すべて `textContent` で表示している（`util.js` の `createElement`）。`innerHTML` は使わない
