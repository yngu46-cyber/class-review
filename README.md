# 授業クチコミ（仮）

匿名で書ける授業口コミサイトです。データは Supabase（`supabase/schema.sql`）に保存されます。

公開版：https://yngu46-cyber.github.io/class-review/

## 開き方

`index.html` をダブルクリックしてブラウザで開くだけで動きます（ネットにつながっている必要があります）。
**PC で開いても本番のデータベースに書き込まれる**ので、試すときは管理画面で消せるような内容にしてください。
スマホでの見た目は、PCのブラウザの開発者ツール（Chrome なら F12 →「デバイスのツールバー」）で確認できます。

## できること

- トップで授業名を検索する（空欄なら全件）
- 授業ページで集計と口コミを見る。**投稿前は2件だけ**表示される
- 口コミを投稿すると、すべての授業の口コミが全件読めるようになる
- 同じ授業に2回目の投稿はできない
- 口コミを通報する
- 授業を追加する（名前を入れると似た授業が候補に出る。同じ授業は二重登録できない）

利用者はログインせず、ブラウザごとに Supabase の匿名サインインで見分けています（別のブラウザ・シークレットウィンドウは別の人になる）。

## ファイルの役割

| ファイル | 役割 |
|---|---|
| `index.html` / `js/search.js` | トップ（検索） |
| `course.html` / `js/course.js` | 授業ページ（集計・口コミ・投稿・通報） |
| `add-course.html` / `js/add-course.js` | 授業の追加 |
| `terms.html` | 利用規約（試作版） |
| `js/config.js` | 選択肢・上限値・入力チェック。曜日や時限の数はここで変える（`supabase/schema.sql` の制約も合わせて変える） |
| `js/supabase-config.js` | 接続先（Project URL と anon key）。**service_role / secret key は絶対に書かない** |
| `js/data-supabase.js` | データの読み書き（Supabase 版）。画面はこれを使う |
| `js/data.js` / `js/dummy-data.js` | 試作版のデータ層（ダミーデータ + localStorage）。テスト専用 |
| `js/util.js` | 共通の小さな関数（要素の作成など） |
| `css/style.css` | 見た目（スマホ優先、ダークモード対応） |
| `supabase/schema.sql` | データベースの定義（テーブル・権限・関数・連投制限）。Supabase の SQL Editor で実行する |

## テスト

Node.js が必要です。`site` フォルダで次を実行します。

| コマンド | 内容 |
|---|---|
| `node tests/test-data.js` | 試作版 `js/data.js` のデータ処理（検索・集計・投稿特典・重複防止など）を確認 |
| `node tests/test-e2e.js` | Chrome を自動操作し、スマホ幅で画面のボタン操作を確認（40項目）。Chrome が必要 |
| `node tests/test-schema.mjs` | `supabase/schema.sql` を PC 上の PostgreSQL（PGlite）で実行し、権限・制約・関数を確認（46項目）。初回だけ `npm install` が必要 |

E2E テストはサイトを一時フォルダにコピーし、データ層を試作版に差し替えて動かすので、本番のデータベースには書き込みません。

## 守っていること

- 口コミなど利用者が書いた文字は、すべて `textContent` で表示している（`util.js` の `createElement`）。`innerHTML` は使わない
- 権限はデータベース側（RLS・列ごとの権限・関数）で守る。画面のチェックは使いやすさのためだけ
