// 試作用のダミーデータ（Phase 1 だけで使う）
// 列の名前は設計書 4章のテーブルと同じにしてあるので、Phase 2 でそのまま置き換えられる。
// day：1=月〜6=土、集中講義は null

const DUMMY_COURSES = [
  { id: 1, name: '英語I', day: 1, period: 2, term: '前期', created_by: 'dummy-admin', created_at: '2026-04-01T00:00:00Z' },
  { id: 2, name: '英語I', day: 3, period: 1, term: '前期', created_by: 'dummy-admin', created_at: '2026-04-01T00:00:00Z' },
  { id: 3, name: 'プログラミング演習II', day: 2, period: 3, term: '後期', created_by: 'dummy-admin', created_at: '2026-04-01T00:00:00Z' },
  { id: 4, name: '線形代数', day: 4, period: 2, term: '通年', created_by: 'dummy-admin', created_at: '2026-04-01T00:00:00Z' },
  { id: 5, name: '心理学入門', day: 5, period: 4, term: '前期', created_by: 'dummy-admin', created_at: '2026-04-01T00:00:00Z' },
  { id: 6, name: '経済学概論', day: 1, period: 5, term: '後期', created_by: 'dummy-admin', created_at: '2026-04-01T00:00:00Z' },
  { id: 7, name: 'インターンシップ実習', day: null, period: null, term: '集中', created_by: 'dummy-admin', created_at: '2026-04-01T00:00:00Z' },
  { id: 8, name: 'データサイエンス入門', day: 6, period: 2, term: '前期', created_by: 'dummy-admin', created_at: '2026-04-01T00:00:00Z' },
];

const DUMMY_REVIEWS = [
  {
    id: 1, course_id: 1, user_id: 'dummy-1',
    easiness: 4, difficulty: 2, interest: 3,
    eval_methods: ['出席', '小テスト'], exam_open_book: 'テストなし', exam_formats: [],
    comment: '毎回の小テストをちゃんと受ければ単位は取れる。', taken_year: 2026, created_at: '2026-07-20T10:00:00Z',
  },
  {
    id: 2, course_id: 1, user_id: 'dummy-2',
    easiness: 5, difficulty: 1, interest: 2,
    eval_methods: ['出席'], exam_open_book: 'テストなし', exam_formats: [],
    comment: '出席重視。内容は高校の復習くらい。', taken_year: 2025, created_at: '2025-07-25T10:00:00Z',
  },
  {
    id: 3, course_id: 1, user_id: 'dummy-3',
    easiness: 4, difficulty: 2, interest: 4,
    eval_methods: ['出席', 'レポート'], exam_open_book: 'テストなし', exam_formats: [],
    comment: '最後に英作文のレポートあり。ペアワークが多めで楽しい。', taken_year: 2025, created_at: '2025-07-30T10:00:00Z',
  },
  {
    id: 4, course_id: 3, user_id: 'dummy-1',
    easiness: 2, difficulty: 4, interest: 5,
    eval_methods: ['レポート', 'テスト'], exam_open_book: '持ち込み可', exam_formats: ['記述式'],
    comment: '毎週の課題が重いけど力はつく。ポインタでつまずく人が多い。', taken_year: 2025, created_at: '2026-02-01T10:00:00Z',
  },
  {
    id: 5, course_id: 3, user_id: 'dummy-4',
    easiness: 2, difficulty: 5, interest: 4,
    eval_methods: ['レポート', 'テスト'], exam_open_book: '持ち込み可', exam_formats: ['記述式', '選択式'],
    comment: 'テストは紙でコードを書く。過去の課題を見直すのが一番の対策。', taken_year: 2025, created_at: '2026-02-05T10:00:00Z',
  },
  {
    id: 6, course_id: 4, user_id: 'dummy-2',
    easiness: 2, difficulty: 4, interest: 3,
    eval_methods: ['テスト', '小テスト'], exam_open_book: '不可', exam_formats: ['計算', '記述式'],
    comment: '演習問題を解いておけばテストは大丈夫。', taken_year: 2025, created_at: '2026-02-10T10:00:00Z',
  },
  {
    id: 7, course_id: 5, user_id: 'dummy-3',
    easiness: 5, difficulty: 1, interest: 5,
    eval_methods: ['レポート'], exam_open_book: 'テストなし', exam_formats: [],
    comment: '話がとにかく面白い。レポート1本で評価。', taken_year: 2026, created_at: '2026-08-01T10:00:00Z',
  },
  {
    id: 8, course_id: 5, user_id: 'dummy-4',
    easiness: 4, difficulty: 2, interest: 4,
    eval_methods: ['レポート', '出席'], exam_open_book: 'テストなし', exam_formats: [],
    comment: '', taken_year: 2026, created_at: '2026-08-03T10:00:00Z',
  },
  {
    id: 9, course_id: 6, user_id: 'dummy-1',
    easiness: 3, difficulty: 3, interest: 3,
    eval_methods: ['テスト'], exam_open_book: '一部可', exam_formats: ['選択式', '論述'],
    comment: 'A4一枚だけ持ち込み可。スライドの太字が出る。', taken_year: 2025, created_at: '2026-02-12T10:00:00Z',
  },
];
