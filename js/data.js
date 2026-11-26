// データの読み書きをまとめたファイル
//
// Phase 1（今）：ダミーデータを使い、追加した内容はブラウザの localStorage に保存する
// Phase 2     ：このファイルの中身だけを Supabase の呼び出しに置き換える
//
// どの関数も async（Promise を返す）にしてある。Supabase の呼び出しも Promise を返すので、
// 画面側のコード（search.js など）は Phase 2 でもほぼ書き換えずに済む。

// 画面側でエラーの種類を見分けるためのエラー。code で判定する
class DataError extends Error {
  constructor(code, message, detail = {}) {
    super(message);
    this.code = code;
    this.detail = detail;
  }
}

const Data = (() => {
  const STORAGE_KEY = 'kuchikomi-prototype-v1';
  // 試作では「自分」を固定のIDで表す。Phase 2 では匿名サインインで発行されるIDになる
  const MY_USER_ID = 'me';

  let state = loadState();

  function loadState() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) return JSON.parse(saved);
    } catch (e) {
      // 保存領域が使えない（プライベートブラウズなど）ときはダミーデータから始める
    }
    return {
      courses: structuredClone(DUMMY_COURSES),
      reviews: structuredClone(DUMMY_REVIEWS),
      reports: [],
    };
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      // 保存できなくても、ページを開いている間は動く
    }
  }

  function nextId(rows) {
    return rows.reduce((max, row) => Math.max(max, row.id), 0) + 1;
  }

  function reviewsOf(courseId) {
    return state.reviews.filter((review) => review.course_id === courseId);
  }

  // 平均を小数第1位で返す。値がなければ null
  function average(numbers) {
    if (numbers.length === 0) return null;
    const sum = numbers.reduce((a, b) => a + b, 0);
    return Math.round((sum / numbers.length) * 10) / 10;
  }

  // 選択肢ごとの件数を数える。例：{ テスト: 3, レポート: 1, 出席: 0, 小テスト: 2 }
  function countValues(values, options) {
    const counts = {};
    for (const option of options) counts[option] = 0;
    for (const value of values) {
      if (value in counts) counts[value] += 1;
    }
    return counts;
  }

  // 他の利用者の user_id は画面に渡さない（設計書 5章：同じ人の投稿を紐付けられないように）
  function toPublicReview(review) {
    const { user_id, ...publicFields } = review;
    return publicFields;
  }

  function withLabel(course) {
    return { ...course, label: courseLabel(course) };
  }

  // 授業名の一部で検索する。空文字なら全件。口コミが多い順に並べる
  async function searchCourses(query) {
    const q = normalizeCourseName(query).toLowerCase();
    return state.courses
      .filter((course) => course.name.toLowerCase().includes(q))
      .map((course) => {
        const reviews = reviewsOf(course.id);
        return {
          ...withLabel(course),
          reviewCount: reviews.length,
          avgEasiness: average(reviews.map((r) => r.easiness)),
        };
      })
      .sort((a, b) => b.reviewCount - a.reviewCount || a.name.localeCompare(b.name, 'ja'));
  }

  async function getCourse(courseId) {
    const course = state.courses.find((c) => c.id === courseId);
    return course ? withLabel(course) : null;
  }

  // 授業の集計。集計値だけなので、投稿していない人にも見せてよい（設計書 4.5 の course_stats）
  async function getCourseStats(courseId) {
    const reviews = reviewsOf(courseId);
    return {
      count: reviews.length,
      avgEasiness: average(reviews.map((r) => r.easiness)),
      avgDifficulty: average(reviews.map((r) => r.difficulty)),
      avgInterest: average(reviews.map((r) => r.interest)),
      evalMethods: countValues(reviews.flatMap((r) => r.eval_methods), EVAL_METHODS),
      openBook: countValues(reviews.map((r) => r.exam_open_book), OPEN_BOOK_OPTIONS),
      examFormats: countValues(reviews.flatMap((r) => r.exam_formats), EXAM_FORMATS),
    };
  }

  // 口コミ一覧（新しい順）。投稿していない人には PREVIEW_COUNT 件だけ返す
  async function getReviews(courseId) {
    const all = reviewsOf(courseId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map(toPublicReview);
    const shown = (await hasPosted()) ? all : all.slice(0, PREVIEW_COUNT);
    return { reviews: shown, hiddenCount: all.length - shown.length };
  }

  // どれか1つの授業に口コミを書いたか（投稿特典の判定）
  async function hasPosted() {
    return state.reviews.some((review) => review.user_id === MY_USER_ID);
  }

  // この授業に口コミを書いたか（1人1授業1件）
  async function hasPostedFor(courseId) {
    return reviewsOf(courseId).some((review) => review.user_id === MY_USER_ID);
  }

  async function addReview(courseId, input) {
    // Phase 2 ではデータベースの CHECK 制約が同じチェックをする
    const error = validateReview(input);
    if (error) throw new DataError('INVALID', error);
    if (!(await getCourse(courseId))) throw new DataError('NOT_FOUND', '授業が見つかりません');
    if (await hasPostedFor(courseId)) throw new DataError('ALREADY_POSTED', 'この授業にはもう投稿済みです');

    const review = {
      id: nextId(state.reviews),
      course_id: courseId,
      user_id: MY_USER_ID,
      easiness: input.easiness,
      difficulty: input.difficulty,
      interest: input.interest,
      eval_methods: input.eval_methods,
      exam_open_book: input.exam_open_book,
      exam_formats: input.exam_formats,
      comment: input.comment,
      taken_year: input.taken_year,
      created_at: new Date().toISOString(),
    };
    state.reviews.push(review);
    saveState();
    return review.id;
  }

  async function addCourse(input) {
    const error = validateCourse(input);
    if (error) throw new DataError('INVALID', error);

    const isIntensive = input.term === '集中';
    const course = {
      id: nextId(state.courses),
      name: normalizeCourseName(input.name),
      day: isIntensive ? null : input.day,
      period: isIntensive ? null : input.period,
      term: input.term,
      created_by: MY_USER_ID,
      created_at: new Date().toISOString(),
    };

    // Phase 2 ではデータベースの一意制約 (name, day, period, term) が同じチェックをする
    const duplicate = state.courses.find((c) =>
      c.name === course.name && c.day === course.day && c.period === course.period && c.term === course.term);
    if (duplicate) {
      throw new DataError('DUPLICATE', '同じ授業がすでにあります', { course: withLabel(duplicate) });
    }

    state.courses.push(course);
    saveState();
    return course.id;
  }

  // 授業の追加画面で出す「似た授業」の候補（最大5件）
  async function findSimilarCourses(name) {
    const q = normalizeCourseName(name).toLowerCase();
    if (!q) return [];
    return state.courses
      .filter((course) => {
        const courseName = course.name.toLowerCase();
        return courseName.includes(q) || q.includes(courseName);
      })
      .slice(0, 5)
      .map(withLabel);
  }

  async function reportReview(reviewId, reason) {
    if (!REPORT_REASONS.includes(reason)) throw new DataError('INVALID', '通報の理由を選んでください');
    if (!state.reviews.some((r) => r.id === reviewId)) throw new DataError('NOT_FOUND', '口コミが見つかりません');
    // Phase 2 ではデータベースの一意制約 (review_id, reporter_id) が同じチェックをする
    if (state.reports.some((r) => r.review_id === reviewId && r.reporter_id === MY_USER_ID)) {
      throw new DataError('ALREADY_REPORTED', 'この口コミはすでに通報済みです');
    }
    state.reports.push({
      id: nextId(state.reports),
      review_id: reviewId,
      reporter_id: MY_USER_ID,
      reason,
      created_at: new Date().toISOString(),
    });
    saveState();
  }

  // 試作専用：追加した内容を消してダミーデータに戻す（投稿特典の確認用）
  async function resetPrototype() {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (e) {
      // 何もしない
    }
    state = loadState();
  }

  return {
    searchCourses,
    getCourse,
    getCourseStats,
    getReviews,
    hasPosted,
    hasPostedFor,
    addReview,
    addCourse,
    findSimilarCourses,
    reportReview,
    resetPrototype,
  };
})();
