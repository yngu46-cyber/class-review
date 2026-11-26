// schema.sql を PGlite（PostgreSQL）で実行し、権限・制約・関数を確認する
// Supabase の auth スキーマとロールは最小限のまねで用意する
// 使い方（site フォルダで）: npm install（初回だけ） → node tests/test-schema.mjs
import { PGlite } from '@electric-sql/pglite';
import fs from 'fs';

const schemaPath = new URL('../supabase/schema.sql', import.meta.url);
const db = new PGlite();
const results = [];
const check = (name, ok, detail = '') => {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `  → ${detail}`}`);
};
async function expectError(name, sql, params, codeOrMessage) {
  try {
    await db.query(sql, params);
    check(name, false, 'エラーにならなかった');
  } catch (e) {
    const ok = e.code === codeOrMessage || e.message === codeOrMessage;
    check(name, ok, `${e.code} ${e.message}`);
  }
}

const A = '00000000-0000-0000-0000-00000000000a';
const B = '00000000-0000-0000-0000-00000000000b';
const C = '00000000-0000-0000-0000-00000000000c';
async function as(role, uid) {
  await db.exec('reset role');
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? '']);
  if (role) await db.exec(`set role ${role}`);
}

await db.exec(`
  create role anon nologin; create role authenticated nologin;
  create schema auth;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
  grant usage on schema public to anon, authenticated;
  insert into auth.users values ('${A}'), ('${B}'), ('${C}');
`);

try {
  await db.exec(fs.readFileSync(schemaPath, 'utf8'));
  check('schema.sql がエラーなく実行できる', true);
} catch (e) {
  check('schema.sql がエラーなく実行できる', false, e.message);
  process.exit(1);
}

// ---------- 授業 ----------
await as('authenticated', A);
const ins = await db.query(`insert into public.courses (name, day, period, term) values ('英語I', 1, 2, '前期') returning id`);
check('授業を追加できる（id を返せる）', ins.rows[0].id === 1);
const by = await db.query(`select id, name from public.courses`);
check('授業を読める', by.rows.length === 1);
await expectError('授業を追加した人（created_by）は読めない', `select created_by from public.courses`, [], '42501');
await expectError('select * でも created_by は読めない', `select * from public.courses`, [], '42501');
await db.query(`insert into public.courses (name, day, period, term) values ('英語I', 3, 1, '前期'), ('線形代数', 4, 2, '通年'), ('実習', null, null, '集中')`);
await expectError('授業の重複は 23505', `insert into public.courses (name, day, period, term) values ('英語I', 1, 2, '前期')`, [], '23505');
await expectError('集中講義の重複も 23505（NULLS NOT DISTINCT）', `insert into public.courses (name, day, period, term) values ('実習', null, null, '集中')`, [], '23505');
await expectError('集中以外で曜日なしは 23514', `insert into public.courses (name, day, period, term) values ('統計', null, null, '前期')`, [], '23514');
await expectError('授業名の前後空白は 23514', `insert into public.courses (name, day, period, term) values (' 統計', 1, 1, '前期')`, [], '23514');
await expectError('created_by を指定した追加は拒否（列権限）', `insert into public.courses (name, day, period, term, created_by) values ('統計', 1, 1, '前期', '${B}')`, [], '42501');
await expectError('授業の変更は拒否', `update public.courses set name = 'x'`, [], '42501');
await expectError('授業の削除は拒否', `delete from public.courses`, [], '42501');
await expectError('全削除（truncate）も拒否', `truncate public.courses cascade`, [], '42501');

await as('anon');
check('ログインしていなくても授業は読める', (await db.query(`select id from public.courses`)).rows.length === 4);
await expectError('ログインしていないと授業を追加できない', `insert into public.courses (name, day, period, term) values ('統計', 1, 1, '前期')`, [], '42501');

// ---------- 口コミ ----------
const review = (courseId, extra = {}) => ({
  course_id: courseId, easiness: 4, difficulty: 2, interest: 3, eval_methods: ['テスト'],
  exam_open_book: '不可', exam_formats: [], comment: 'よい', taken_year: 2026, ...extra,
});
async function addReview(r) {
  return db.query(
    `insert into public.reviews (course_id, easiness, difficulty, interest, eval_methods, exam_open_book, exam_formats, comment, taken_year)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [r.course_id, r.easiness, r.difficulty, r.interest, r.eval_methods, r.exam_open_book, r.exam_formats, r.comment, r.taken_year]);
}
async function ageReviews() {
  await db.exec('reset role');
  await db.exec(`update public.reviews set created_at = created_at - interval '2 minutes'`);
}

await as('authenticated', A);
await addReview(review(1));
check('口コミを追加できる（user_id は自動で自分）', true);
await expectError('1分以内の連続投稿は RATE_LIMIT', `insert into public.reviews (course_id, easiness, difficulty, interest, eval_methods, exam_open_book, taken_year) values (2, 3, 3, 3, '{テスト}', '不可', 2026)`, [], 'RATE_LIMIT');
await ageReviews(); await as('authenticated', A);
await expectError('同じ授業への2件目は 23505', `insert into public.reviews (course_id, easiness, difficulty, interest, eval_methods, exam_open_book, taken_year) values (1, 3, 3, 3, '{テスト}', '不可', 2026)`, [], '23505');
await expectError('選択肢以外の評価方法は 23514', `insert into public.reviews (course_id, easiness, difficulty, interest, eval_methods, exam_open_book, taken_year) values (2, 3, 3, 3, '{試験}', '不可', 2026)`, [], '23514');
await expectError('評価方法が空は 23514', `insert into public.reviews (course_id, easiness, difficulty, interest, eval_methods, exam_open_book, taken_year) values (2, 3, 3, 3, '{}', '不可', 2026)`, [], '23514');
await expectError('楽単度6は 23514', `insert into public.reviews (course_id, easiness, difficulty, interest, eval_methods, exam_open_book, taken_year) values (2, 6, 3, 3, '{テスト}', '不可', 2026)`, [], '23514');
await expectError('141文字のコメントは 23514', `insert into public.reviews (course_id, easiness, difficulty, interest, eval_methods, exam_open_book, taken_year, comment) values (2, 3, 3, 3, '{テスト}', '不可', 2026, repeat('あ', 141))`, [], '23514');
await expectError('来年の受講年度は INVALID_YEAR', `insert into public.reviews (course_id, easiness, difficulty, interest, eval_methods, exam_open_book, taken_year) values (2, 3, 3, 3, '{テスト}', '不可', extract(year from now())::int + 1)`, [], 'INVALID_YEAR');
await expectError('他人の user_id での投稿は拒否（列権限）', `insert into public.reviews (course_id, user_id, easiness, difficulty, interest, eval_methods, exam_open_book, taken_year) values (2, '${B}', 3, 3, 3, '{テスト}', '不可', 2026)`, [], '42501');
await expectError('存在しない授業への投稿は 23503', `insert into public.reviews (course_id, easiness, difficulty, interest, eval_methods, exam_open_book, taken_year) values (999, 3, 3, 3, '{テスト}', '不可', 2026)`, [], '23503');
await expectError('口コミを直接読むことはできない', `select * from public.reviews`, [], '42501');
await expectError('口コミの削除は拒否', `delete from public.reviews`, [], '42501');

await as('authenticated', B); await addReview(review(1, { easiness: 2, eval_methods: ['レポート', '出席'], exam_formats: ['論述'] }));
await ageReviews();
await as('authenticated', C); await addReview(review(1, { easiness: 5, exam_open_book: '持ち込み可' }));
await ageReviews();

// ---------- 関数 ----------
await as('authenticated', A);
let r = (await db.query(`select public.course_reviews(1) as v`)).rows[0].v;
check('投稿済み（A）は全3件、hiddenCount 0', r.reviews.length === 3 && r.hiddenCount === 0);
check('口コミに user_id が含まれない', r.reviews.every((x) => !('user_id' in x)));
check('新しい順', new Date(r.reviews[0].created_at) >= new Date(r.reviews[2].created_at));

const D = '00000000-0000-0000-0000-00000000000d';
await db.exec('reset role'); await db.exec(`insert into auth.users values ('${D}')`);
await as('authenticated', D);
check('未投稿（D）は has_posted が false', (await db.query(`select public.has_posted() as v`)).rows[0].v === false);
r = (await db.query(`select public.course_reviews(1) as v`)).rows[0].v;
check('未投稿（D）は2件だけ、hiddenCount 1', r.reviews.length === 2 && r.hiddenCount === 1);
await as('anon');
r = (await db.query(`select public.course_reviews(1) as v`)).rows[0].v;
check('ログインなし（anon）も2件だけ', r.reviews.length === 2);

await as('authenticated', A);
check('has_posted_for(1) は true / (2) は false',
  (await db.query(`select public.has_posted_for(1) as a, public.has_posted_for(2) as b`)).rows[0].a === true
  && (await db.query(`select public.has_posted_for(2) as b`)).rows[0].b === false);

const s = (await db.query(`select public.course_stats(1) as v`)).rows[0].v;
check('集計：件数3・楽単度の平均3.7', s.count === 3 && Number(s.avgEasiness) === 3.7, JSON.stringify(s));
check('集計：評価方法の件数', s.evalMethods['テスト'] === 2 && s.evalMethods['レポート'] === 1 && s.evalMethods['出席'] === 1, JSON.stringify(s.evalMethods));
check('集計：持ち込み・出題形式', s.openBook['不可'] === 2 && s.openBook['持ち込み可'] === 1 && s.examFormats['論述'] === 1, JSON.stringify(s));
const empty = (await db.query(`select public.course_stats(4) as v`)).rows[0].v;
check('口コミ0件の授業の集計', empty.count === 0 && empty.avgEasiness === null && Object.keys(empty.evalMethods).length === 0, JSON.stringify(empty));

let sr = (await db.query(`select * from public.search_courses('')`)).rows;
check('検索：空文字で全4件、口コミの多い順', sr.length === 4 && sr[0].id === 1 && Number(sr[0].review_count) === 3, JSON.stringify(sr[0]));
sr = (await db.query(`select * from public.search_courses('英語')`)).rows;
check('検索：「英語」で2件', sr.length === 2);
sr = (await db.query(`select * from public.search_courses('%')`)).rows;
check('検索：「%」はワイルドカードにならない', sr.length === 0);

// ---------- 通報 ----------
await as('authenticated', D);
await db.query(`insert into public.reports (review_id, reason) values (1, '誹謗中傷')`);
check('通報できる', true);
await expectError('同じ口コミへの二重通報は 23505', `insert into public.reports (review_id, reason) values (1, 'その他')`, [], '23505');
await expectError('理由が選択肢以外は 23514', `insert into public.reports (review_id, reason) values (2, '嫌い')`, [], '23514');
await expectError('通報は読めない', `select * from public.reports`, [], '42501');

// ---------- 授業の追加制限 ----------
await as('authenticated', B);
for (let i = 1; i <= 10; i++) await db.query(`insert into public.courses (name, day, period, term) values ($1, 1, 1, '前期')`, [`科目${i}`]);
await expectError('授業の追加は1日10件まで', `insert into public.courses (name, day, period, term) values ('科目11', 1, 1, '前期')`, [], 'RATE_LIMIT');

// ---------- 管理者（管理画面では auth.uid() が空） ----------
await as(null, null);
await db.exec(`delete from public.reviews where id = 1`);
check('管理者は口コミを削除でき、通報も一緒に消える', (await db.query(`select count(*)::int as n from public.reports`)).rows[0].n === 0);
await db.exec(`insert into public.courses (name, day, period, term) values ('管理者登録', 2, 2, '前期')`);
check('管理者は管理画面から授業を登録できる（created_by 空）', true);

const failed = results.filter((x) => !x).length;
console.log(`\n合計 ${results.length} 件: 成功 ${results.length - failed} / 失敗 ${failed}`);
process.exit(failed ? 1 : 0);
