// データの読み書き（Phase 2：Supabase 版）
//
// 試作版の data.js と同じ関数名・同じ戻り値にしてあるので、画面側のコード（search.js など）はそのまま動く。
// データベース側の定義は supabase/schema.sql を参照。
// 読み込む前に、Supabase の本体（CDN）と js/supabase-config.js が必要。

class DataError extends Error {
  constructor(code, message, detail = {}) {
    super(message);
    this.code = code;
    this.detail = detail;
  }
}

const Data = (() => {
  const client = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

  // ページを開いたら、まだなら匿名サインインする（画面には何も出ない。IDはブラウザに保存される）
  const ready = (async () => {
    const { data } = await client.auth.getSession();
    if (data.session) return;
    const { error } = await client.auth.signInAnonymously();
    if (error) throw new DataError('AUTH', '接続に失敗しました。ページを読み込み直してください。');
  })();
  // どの関数も最初に await ready するので、失敗はそこで画面に伝わる
  ready.catch(() => {});

  // Supabase（PostgreSQL）のエラーを、画面で見分けやすい DataError に変える
  // 23505：一意制約違反（重複）、23503：参照先がない、23514：CHECK 制約違反
  function toDataError(error, duplicateCode = 'DUPLICATE', duplicateMessage = '同じデータがすでにあります') {
    if (error instanceof DataError) return error;
    if (error.code === '23505') return new DataError(duplicateCode, duplicateMessage);
    if (error.code === '23503') return new DataError('NOT_FOUND', '対象が見つかりません');
    if (error.message === 'RATE_LIMIT') return new DataError('RATE_LIMIT', '短い時間に続けて操作しています。少し時間をおいてからお試しください。');
    if (error.code === '23514' || error.message === 'INVALID_YEAR') return new DataError('INVALID', '入力内容が正しくありません');
    return new DataError('NETWORK', '通信に失敗しました。時間をおいてもう一度お試しください。');
  }

  async function rpc(name, args = {}) {
    await ready;
    const { data, error } = await client.rpc(name, args);
    if (error) throw toDataError(error);
    return data;
  }

  function withLabel(course) {
    return { ...course, label: courseLabel(course) };
  }

  function toNumber(value) {
    return value === null || value === undefined ? null : Number(value);
  }

  // データベースは0件の選択肢を返さないので、0で埋める
  function fillCounts(counts, options) {
    const filled = {};
    for (const option of options) filled[option] = counts[option] ?? 0;
    return filled;
  }

  async function searchCourses(query) {
    const rows = await rpc('search_courses', { p_query: normalizeCourseName(query) });
    return rows.map((row) => ({
      ...withLabel(row),
      reviewCount: Number(row.review_count),
      avgEasiness: toNumber(row.avg_easiness),
    }));
  }

  async function getCourse(courseId) {
    if (!Number.isInteger(courseId) || courseId <= 0) return null;
    await ready;
    const { data, error } = await client
      .from('courses')
      .select('id, name, day, period, term')
      .eq('id', courseId)
      .maybeSingle();
    if (error) throw toDataError(error);
    return data ? withLabel(data) : null;
  }

  async function getCourseStats(courseId) {
    const stats = await rpc('course_stats', { p_course_id: courseId });
    return {
      count: Number(stats.count),
      avgEasiness: toNumber(stats.avgEasiness),
      avgDifficulty: toNumber(stats.avgDifficulty),
      avgInterest: toNumber(stats.avgInterest),
      evalMethods: fillCounts(stats.evalMethods, EVAL_METHODS),
      openBook: fillCounts(stats.openBook, OPEN_BOOK_OPTIONS),
      examFormats: fillCounts(stats.examFormats, EXAM_FORMATS),
    };
  }

  // 投稿していない人には2件だけ返る（データベースの course_reviews 関数で判定）
  async function getReviews(courseId) {
    const result = await rpc('course_reviews', { p_course_id: courseId });
    return { reviews: result.reviews, hiddenCount: Number(result.hiddenCount) };
  }

  async function hasPosted() {
    return rpc('has_posted');
  }

  async function hasPostedFor(courseId) {
    return rpc('has_posted_for', { p_course_id: courseId });
  }

  async function addReview(courseId, input) {
    const error = validateReview(input);
    if (error) throw new DataError('INVALID', error);
    await ready;
    // user_id はデータベースが自動で入れる（自分のID以外は入れられない）
    const { error: insertError } = await client.from('reviews').insert({
      course_id: courseId,
      easiness: input.easiness,
      difficulty: input.difficulty,
      interest: input.interest,
      eval_methods: input.eval_methods,
      exam_open_book: input.exam_open_book,
      exam_formats: input.exam_formats,
      comment: input.comment,
      taken_year: input.taken_year,
    });
    if (insertError) throw toDataError(insertError, 'ALREADY_POSTED', 'この授業にはもう投稿済みです');
  }

  async function addCourse(input) {
    const error = validateCourse(input);
    if (error) throw new DataError('INVALID', error);

    const isIntensive = input.term === '集中';
    const course = {
      name: normalizeCourseName(input.name),
      day: isIntensive ? null : input.day,
      period: isIntensive ? null : input.period,
      term: input.term,
    };

    await ready;
    const { data, error: insertError } = await client.from('courses').insert(course).select('id').single();
    if (!insertError) return data.id;

    // 重複していたら、既存の授業を探して画面に案内する
    if (insertError.code === '23505') {
      let query = client.from('courses').select('id, name, day, period, term').eq('name', course.name).eq('term', course.term);
      query = isIntensive ? query.is('day', null).is('period', null) : query.eq('day', course.day).eq('period', course.period);
      const { data: existing } = await query.maybeSingle();
      if (existing) {
        throw new DataError('DUPLICATE', '同じ授業がすでにあります', { course: withLabel(existing) });
      }
    }
    throw toDataError(insertError);
  }

  // 授業の追加画面で出す「似た授業」の候補（最大5件）
  async function findSimilarCourses(name) {
    if (!normalizeCourseName(name)) return [];
    return (await searchCourses(name)).slice(0, 5);
  }

  async function reportReview(reviewId, reason) {
    if (!REPORT_REASONS.includes(reason)) throw new DataError('INVALID', '通報の理由を選んでください');
    await ready;
    const { error } = await client.from('reports').insert({ review_id: reviewId, reason });
    if (error) throw toDataError(error, 'ALREADY_REPORTED', 'この口コミはすでに通報済みです');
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
  };
})();
