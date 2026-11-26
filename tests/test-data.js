// data.js のロジックを Node 上で確認する（ブラウザの localStorage は簡易版で代用）
// 使い方（site フォルダで）: node tests/test-data.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const jsDir = path.join(__dirname, '..', 'js');
const store = {};
const context = vm.createContext({
  structuredClone, console,
  localStorage: {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  },
});
const code = ['config.js', 'dummy-data.js', 'data.js']
  .map((f) => fs.readFileSync(path.join(jsDir, f), 'utf8')).join('\n')
  + '\n;globalThis.Data = Data; globalThis.validateReview = validateReview;';
vm.runInContext(code, context);
const { Data } = context;

const goodReview = {
  easiness: 4, difficulty: 2, interest: 5, eval_methods: ['テスト'], exam_open_book: '不可',
  exam_formats: ['記述式'], comment: '<script>alert(1)</script>', taken_year: 2026,
};

(async () => {
  let r = await Data.searchCourses('');
  assert.strictEqual(r.length, 8); assert.strictEqual(r[0].reviewCount, 3);
  r = await Data.searchCourses('ｅｉｇｏ'); assert.strictEqual(r.length, 0);
  r = await Data.searchCourses('英語'); assert.strictEqual(r.length, 2);
  assert.strictEqual(r[0].label, '英語I（月2・前期）');
  assert.strictEqual((await Data.getCourse(7)).label, 'インターンシップ実習（集中）');

  const stats = await Data.getCourseStats(1);
  assert.strictEqual(stats.count, 3); assert.strictEqual(stats.avgEasiness, 4.3);
  assert.strictEqual(stats.evalMethods['出席'], 3);

  let rv = await Data.getReviews(1);
  assert.strictEqual(rv.reviews.length, 2); assert.strictEqual(rv.hiddenCount, 1);
  assert.ok(!('user_id' in rv.reviews[0]), 'user_id を隠す');

  await assert.rejects(Data.addReview(1, { ...goodReview, easiness: 0 }), { code: 'INVALID' });
  await Data.addReview(5, goodReview);
  await assert.rejects(Data.addReview(5, goodReview), { code: 'ALREADY_POSTED' });
  rv = await Data.getReviews(1);
  assert.strictEqual(rv.reviews.length, 3); assert.strictEqual(rv.hiddenCount, 0);

  await assert.rejects(Data.addCourse({ name: ' 英語Ｉ ', term: '前期', day: 1, period: 2 }), { code: 'DUPLICATE' });
  await assert.rejects(Data.addCourse({ name: '統計学', term: '前期', day: 0, period: 2 }), { code: 'INVALID' });
  const id = await Data.addCourse({ name: '統計学', term: '集中', day: 0, period: 0 });
  assert.strictEqual((await Data.getCourse(id)).day, null);
  assert.strictEqual((await Data.findSimilarCourses('英語')).length, 2);

  await Data.reportReview(1, '誹謗中傷');
  await assert.rejects(Data.reportReview(1, 'その他'), { code: 'ALREADY_REPORTED' });

  assert.ok(store['kuchikomi-prototype-v1'], '保存されている');
  await Data.resetPrototype();
  assert.strictEqual(await Data.hasPosted(), false);
  console.log('すべてのテストに合格');
})().catch((e) => { console.error(e); process.exit(1); });
