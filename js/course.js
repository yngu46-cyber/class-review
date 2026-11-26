// 授業ページ：集計・口コミ一覧・投稿フォーム・通報

const courseId = Number(getQueryParam('id'));

const pageMessage = document.getElementById('page-message');
const courseSection = document.getElementById('course-section');
const courseTitle = document.getElementById('course-title');
const statsBox = document.getElementById('stats');
const reviewsMessage = document.getElementById('reviews-message');
const reviewList = document.getElementById('review-list');
const lockedNotice = document.getElementById('locked-notice');
const alreadyPosted = document.getElementById('already-posted');
const form = document.getElementById('review-form');
const formMessage = document.getElementById('form-message');
const submitButton = document.getElementById('submit-button');
const commentInput = document.getElementById('comment');
const commentCount = document.getElementById('comment-count');
const yearSelect = document.getElementById('taken-year');

// フォームの <div class="choices" data-name="..."> に並べる選択肢
const RATING_OPTIONS = ['1', '2', '3', '4', '5'];
const CHOICE_OPTIONS = {
  easiness: RATING_OPTIONS,
  difficulty: RATING_OPTIONS,
  interest: RATING_OPTIONS,
  eval_methods: EVAL_METHODS,
  exam_open_book: OPEN_BOOK_OPTIONS,
  exam_formats: EXAM_FORMATS,
};

// ---------- フォームの準備 ----------

function buildChoices() {
  for (const box of form.querySelectorAll('.choices')) {
    const { name, type } = box.dataset; // type は 'radio' か 'checkbox'
    for (const option of CHOICE_OPTIONS[name]) {
      const input = createElement('input', { attrs: { type, name, value: option } });
      box.append(createElement('label', { className: 'choice' }, [
        input,
        createElement('span', { text: option }),
      ]));
    }
  }
}

function buildYearOptions() {
  const thisYear = new Date().getFullYear();
  for (let year = thisYear; year >= thisYear - 5; year--) {
    yearSelect.append(createElement('option', { text: `${year}年度`, attrs: { value: year } }));
  }
}

function updateCommentCount() {
  commentCount.textContent = `${commentInput.value.length} / ${COMMENT_MAX}`;
}

function readForm() {
  const data = new FormData(form);
  return {
    // 未選択だと Number(null) は 0 になり、入力チェックで弾かれる
    easiness: Number(data.get('easiness')),
    difficulty: Number(data.get('difficulty')),
    interest: Number(data.get('interest')),
    eval_methods: data.getAll('eval_methods'),
    exam_open_book: data.get('exam_open_book'),
    exam_formats: data.getAll('exam_formats'),
    comment: data.get('comment').trim(),
    taken_year: Number(data.get('taken_year')),
  };
}

// ---------- 表示 ----------

function renderStats(stats) {
  statsBox.replaceChildren();
  if (stats.count === 0) {
    statsBox.append(createElement('p', { className: 'muted', text: 'まだ口コミがありません。最初の口コミを書いてみませんか？' }));
    return;
  }

  const ratings = createElement('dl', { className: 'rating-list' });
  const items = [
    ['楽単度', stats.avgEasiness],
    ['難易度', stats.avgDifficulty],
    ['面白さ', stats.avgInterest],
  ];
  for (const [label, value] of items) {
    ratings.append(createElement('div', { className: 'rating' }, [
      createElement('dt', { text: label }),
      createElement('dd', {}, [
        createElement('span', { className: 'rating-value', text: value.toFixed(1) }),
        ' / 5',
      ]),
    ]));
  }

  statsBox.append(
    createElement('p', { className: 'muted', text: `口コミ${stats.count}件の平均` }),
    ratings,
    renderCounts('評価方法', stats.evalMethods),
    renderCounts('テストの持ち込み', stats.openBook),
    renderCounts('出題形式', stats.examFormats),
  );
}

// 例：「評価方法　テスト 3件 ・ レポート 1件」（0件の選択肢は出さない）
function renderCounts(title, counts) {
  const parts = Object.entries(counts)
    .filter(([, count]) => count > 0)
    .map(([label, count]) => `${label} ${count}件`);
  return createElement('p', { className: 'count-line' }, [
    createElement('span', { className: 'count-title', text: title }),
    parts.length > 0 ? parts.join(' ・ ') : '情報なし',
  ]);
}

function renderReviews(result) {
  reviewList.replaceChildren(...result.reviews.map(renderReview));
  if (result.reviews.length === 0) {
    reviewList.append(createElement('li', { className: 'muted', text: 'まだ口コミがありません。' }));
  }

  lockedNotice.hidden = result.hiddenCount === 0;
  if (result.hiddenCount > 0) {
    lockedNotice.replaceChildren(
      `ほかに${result.hiddenCount}件の口コミがあります。どれか1つの授業に口コミを書くと、すべて読めるようになります。`,
      createElement('a', { text: '口コミを書く', attrs: { href: '#form-section' } }),
    );
  }
}

function renderReview(review) {
  const meta = `${review.taken_year}年度受講 ・ 楽単${review.easiness} ・ 難易度${review.difficulty} ・ 面白さ${review.interest}`;
  let details = `評価：${review.eval_methods.join('・')} ／ 持ち込み：${review.exam_open_book}`;
  if (review.exam_formats.length > 0) details += ` ／ 形式：${review.exam_formats.join('・')}`;

  const item = createElement('li', { className: 'review' }, [
    createElement('p', { className: 'review-meta', text: meta }),
    createElement('p', { className: 'review-details', text: details }),
  ]);
  if (review.comment) {
    item.append(createElement('p', { className: 'review-comment', text: review.comment }));
  }
  item.append(createReportControl(review.id));
  return item;
}

// 「通報」ボタンを押すと、理由の選択と送信ボタンが出る
function createReportControl(reviewId) {
  const toggleButton = createElement('button', { className: 'link-button', text: '通報', attrs: { type: 'button' } });
  const reasonSelect = createElement('select', { attrs: { 'aria-label': '通報の理由' } }, [
    createElement('option', { text: '理由を選ぶ', attrs: { value: '' } }),
    ...REPORT_REASONS.map((reason) => createElement('option', { text: reason, attrs: { value: reason } })),
  ]);
  const sendButton = createElement('button', { className: 'small-button', text: '送信', attrs: { type: 'button' } });
  const status = createElement('span', { className: 'muted' });
  const panel = createElement('div', { className: 'report-panel' }, [reasonSelect, sendButton, status]);
  panel.hidden = true;

  toggleButton.addEventListener('click', () => {
    panel.hidden = !panel.hidden;
  });

  sendButton.addEventListener('click', async () => {
    if (!reasonSelect.value) {
      status.textContent = '理由を選んでください';
      return;
    }
    try {
      await Data.reportReview(reviewId, reasonSelect.value);
      panel.replaceChildren(createElement('span', { className: 'muted', text: '通報しました。内容を確認して対応します。' }));
    } catch (error) {
      status.textContent = error instanceof DataError ? error.message : '通報に失敗しました';
    }
  });

  return createElement('div', { className: 'report' }, [toggleButton, panel]);
}

// 集計・一覧・フォームの表示をまとめて最新にする
async function refresh() {
  const [stats, reviews, postedHere] = await Promise.all([
    Data.getCourseStats(courseId),
    Data.getReviews(courseId),
    Data.hasPostedFor(courseId),
  ]);
  renderStats(stats);
  renderReviews(reviews);
  form.hidden = postedHere;
  alreadyPosted.hidden = !postedHere;
}

// ---------- 投稿 ----------

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const input = readForm();
  const error = validateReview(input);
  if (error) {
    showMessage(formMessage, error, 'error');
    return;
  }

  submitButton.disabled = true;
  try {
    await Data.addReview(courseId, input);
    form.reset();
    updateCommentCount();
    showMessage(formMessage, '');
    await refresh();
    showMessage(reviewsMessage, '投稿しました。ありがとうございます！すべての口コミが読めるようになりました。', 'success');
    document.getElementById('reviews-heading').scrollIntoView({ behavior: 'smooth' });
  } catch (err) {
    const message = err instanceof DataError ? err.message : '投稿に失敗しました。時間をおいてもう一度お試しください。';
    showMessage(formMessage, message, 'error');
  } finally {
    submitButton.disabled = false;
  }
});

commentInput.addEventListener('input', updateCommentCount);

// ---------- 最初の表示 ----------

async function loadPage() {
  const course = await Data.getCourse(courseId);
  if (!course) {
    showMessage(pageMessage, '授業が見つかりませんでした。トップに戻って検索してください。', 'error');
    return;
  }
  document.title = `${course.label} | ${SITE_NAME}`;
  courseTitle.textContent = course.label;
  commentInput.maxLength = COMMENT_MAX;
  buildChoices();
  buildYearOptions();
  updateCommentCount();
  await refresh();
  courseSection.hidden = false;
}

loadPage().catch((err) => {
  const message = err instanceof DataError ? err.message : '読み込みに失敗しました。ページを読み込み直してください。';
  showMessage(pageMessage, message, 'error');
});
