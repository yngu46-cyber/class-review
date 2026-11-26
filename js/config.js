// 選択肢・上限値と入力チェックをまとめたファイル
// 画面（フォーム）とデータ（data.js）の両方から使う。
// 値を変えるときはここだけ直せばよい。Phase 2 ではデータベースの CHECK 制約もこれに合わせる。

// 自分の大学に合わせて調整する（設計書 11章の「残っていること」）
const DAYS = ['月', '火', '水', '木', '金', '土'];
const MAX_PERIOD = 7;

const TERMS = ['前期', '後期', '通年', '集中'];
const EVAL_METHODS = ['テスト', 'レポート', '出席', '小テスト'];
const OPEN_BOOK_OPTIONS = ['持ち込み可', '一部可', '不可', 'テストなし', '不明'];
const EXAM_FORMATS = ['選択式', '記述式', '論述', '計算'];
const REPORT_REASONS = ['誹謗中傷', '個人情報', '教員の特定', '無関係な内容', 'その他'];

const NAME_MAX = 50;
const COMMENT_MAX = 140;
const OLDEST_YEAR = 2000;
// 投稿していない人に見せる口コミの件数
const PREVIEW_COUNT = 2;

const SITE_NAME = '授業クチコミ（仮）';

// 全角英数字を半角にするなど表記を揃え、前後と連続する空白を整える
// 例：「 英語Ⅰ　Ａ 」→「英語I A」
function normalizeCourseName(name) {
  return String(name ?? '').normalize('NFKC').trim().replace(/\s+/g, ' ');
}

function isRating(value) {
  return Number.isInteger(value) && value >= 1 && value <= 5;
}

function isSubsetOf(values, options) {
  return values.every((value) => options.includes(value));
}

// 口コミの入力チェック。問題があればメッセージを、なければ null を返す
function validateReview(input) {
  if (!isRating(input.easiness)) return '楽単度を選んでください';
  if (!isRating(input.difficulty)) return '難易度を選んでください';
  if (!isRating(input.interest)) return '面白さを選んでください';
  if (input.eval_methods.length === 0) return '評価方法を1つ以上選んでください';
  if (!isSubsetOf(input.eval_methods, EVAL_METHODS)) return '評価方法の選択が正しくありません';
  if (!OPEN_BOOK_OPTIONS.includes(input.exam_open_book)) return 'テストの持ち込みを選んでください';
  if (!isSubsetOf(input.exam_formats, EXAM_FORMATS)) return '出題形式の選択が正しくありません';
  if (input.comment.length > COMMENT_MAX) return `コメントは${COMMENT_MAX}文字以内にしてください`;
  const thisYear = new Date().getFullYear();
  if (!Number.isInteger(input.taken_year) || input.taken_year < OLDEST_YEAR || input.taken_year > thisYear) {
    return '受講年度を選んでください';
  }
  return null;
}

// 授業の入力チェック。問題があればメッセージを、なければ null を返す
function validateCourse(input) {
  const name = normalizeCourseName(input.name);
  if (!name) return '授業名を入力してください';
  if (name.length > NAME_MAX) return `授業名は${NAME_MAX}文字以内にしてください`;
  if (!TERMS.includes(input.term)) return '学期を選んでください';
  // 集中講義は曜日・時限を持たない
  if (input.term !== '集中') {
    if (!Number.isInteger(input.day) || input.day < 1 || input.day > DAYS.length) return '曜日を選んでください';
    if (!Number.isInteger(input.period) || input.period < 1 || input.period > MAX_PERIOD) return '時限を選んでください';
  }
  return null;
}

// 画面に出す授業名。例：「英語I（月2・前期）」「インターンシップ実習（集中）」
function courseLabel(course) {
  const when = course.term === '集中' ? '集中' : `${DAYS[course.day - 1]}${course.period}・${course.term}`;
  return `${course.name}（${when}）`;
}
