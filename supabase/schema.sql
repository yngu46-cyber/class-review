-- 授業口コミサイトのデータベース定義（設計書 4〜6章）
-- Supabase の SQL Editor に全文を貼り付けて、一度だけ実行する。
-- 選択肢や上限値を変えるときは js/config.js と合わせること。

-- ============================================================
-- テーブル
-- ============================================================

create table public.courses (
  id bigint generated always as identity primary key,
  name text not null check (char_length(name) between 1 and 50 and name = btrim(name)),
  day smallint check (day between 1 and 6),        -- 1=月〜6=土
  period smallint check (period between 1 and 7),
  term text not null check (term in ('前期', '後期', '通年', '集中')),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  -- 集中講義は曜日・時限なし、それ以外は両方必須
  check (
    (term = '集中' and day is null and period is null)
    or (term <> '集中' and day is not null and period is not null)
  ),
  -- 同じ授業の二重登録を防ぐ（集中講義の空の曜日・時限も同じ値とみなす）
  unique nulls not distinct (name, day, period, term)
);

create table public.reviews (
  id bigint generated always as identity primary key,
  course_id bigint not null references public.courses (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  easiness smallint not null check (easiness between 1 and 5),
  difficulty smallint not null check (difficulty between 1 and 5),
  interest smallint not null check (interest between 1 and 5),
  eval_methods text[] not null check (
    cardinality(eval_methods) >= 1
    and eval_methods <@ array['テスト', 'レポート', '出席', '小テスト']
  ),
  exam_open_book text not null check (exam_open_book in ('持ち込み可', '一部可', '不可', 'テストなし', '不明')),
  exam_formats text[] not null default '{}' check (exam_formats <@ array['選択式', '記述式', '論述', '計算']),
  comment text not null default '' check (char_length(comment) <= 140),
  taken_year smallint not null check (taken_year >= 2000),  -- 今年以下かはトリガーで確認
  created_at timestamptz not null default now(),
  -- 1人1授業1件
  unique (course_id, user_id)
);

create index reviews_course_id_created_at_idx on public.reviews (course_id, created_at desc);

create table public.reports (
  id bigint generated always as identity primary key,
  review_id bigint not null references public.reviews (id) on delete cascade,
  reporter_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  reason text not null check (reason in ('誹謗中傷', '個人情報', '教員の特定', '無関係な内容', 'その他')),
  created_at timestamptz not null default now(),
  -- 同じ人が同じ口コミを何度も通報できない
  unique (review_id, reporter_id)
);

-- ============================================================
-- 権限（設計書 5章）
-- サイトからは「授業を読む」「決められた列だけ追加する」以外は何もできないようにする。
-- 口コミの読み取りは下の関数経由だけにする（投稿特典をデータベースで守るため）。
-- 管理者は Supabase の管理画面から操作する（ここの制限を受けない）。
-- ============================================================

alter table public.courses enable row level security;
alter table public.reviews enable row level security;
alter table public.reports enable row level security;

revoke all on public.courses, public.reviews, public.reports from anon, authenticated;

-- created_by（追加した人の匿名ID）は読ませない。同じ人が追加した授業を結び付けられないようにする
grant select (id, name, day, period, term, created_at) on public.courses to anon, authenticated;
grant insert (name, day, period, term) on public.courses to authenticated;
grant insert (course_id, easiness, difficulty, interest, eval_methods, exam_open_book, exam_formats, comment, taken_year)
  on public.reviews to authenticated;
grant insert (review_id, reason) on public.reports to authenticated;

-- 匿名サインインした利用者は authenticated として扱われる
create policy "誰でも授業を読める" on public.courses
  for select to anon, authenticated using (true);
create policy "自分の名前で授業を追加できる" on public.courses
  for insert to authenticated with check (created_by = auth.uid());
create policy "自分の名前で口コミを追加できる" on public.reviews
  for insert to authenticated with check (user_id = auth.uid());
create policy "自分の名前で通報できる" on public.reports
  for insert to authenticated with check (reporter_id = auth.uid());

-- ============================================================
-- 関数（設計書 4.5）
-- security definer：権限の制限を越えて読めるので、返す列を必要最小限にしている。
-- user_id はどの関数からも返さない。
-- ============================================================

-- 今の利用者が、どれか1つの授業に口コミを書いたか
create or replace function public.has_posted()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.reviews where user_id = auth.uid());
$$;

-- 今の利用者が、この授業に口コミを書いたか
create or replace function public.has_posted_for(p_course_id bigint)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.reviews where user_id = auth.uid() and course_id = p_course_id);
$$;

-- 授業名の一部で検索（空文字なら全件）。口コミ件数と楽単度の平均つき。口コミが多い順
create or replace function public.search_courses(p_query text)
returns table (id bigint, name text, day smallint, period smallint, term text, review_count bigint, avg_easiness numeric)
language sql stable security definer set search_path = ''
as $$
  select c.id, c.name, c.day, c.period, c.term, count(r.id), round(avg(r.easiness), 1)
  from public.courses c
  left join public.reviews r on r.course_id = c.id
  where strpos(lower(c.name), lower(coalesce(p_query, ''))) > 0
  group by c.id
  order by count(r.id) desc, c.name
  limit 100;
$$;

-- 授業の集計。集計値だけなので、投稿していない人にも返してよい
create or replace function public.course_stats(p_course_id bigint)
returns json
language sql stable security definer set search_path = ''
as $$
  select json_build_object(
    'count', (select count(*) from public.reviews where course_id = p_course_id),
    'avgEasiness', (select round(avg(easiness), 1) from public.reviews where course_id = p_course_id),
    'avgDifficulty', (select round(avg(difficulty), 1) from public.reviews where course_id = p_course_id),
    'avgInterest', (select round(avg(interest), 1) from public.reviews where course_id = p_course_id),
    'evalMethods', (
      select coalesce(json_object_agg(m, n), '{}'::json)
      from (
        select m, count(*) as n
        from public.reviews r cross join lateral unnest(r.eval_methods) as m
        where r.course_id = p_course_id
        group by m
      ) t
    ),
    'openBook', (
      select coalesce(json_object_agg(exam_open_book, n), '{}'::json)
      from (
        select exam_open_book, count(*) as n
        from public.reviews
        where course_id = p_course_id
        group by exam_open_book
      ) t
    ),
    'examFormats', (
      select coalesce(json_object_agg(m, n), '{}'::json)
      from (
        select m, count(*) as n
        from public.reviews r cross join lateral unnest(r.exam_formats) as m
        where r.course_id = p_course_id
        group by m
      ) t
    )
  );
$$;

-- 口コミ一覧（新しい順）。投稿していない人には2件だけ返す（js/config.js の PREVIEW_COUNT と同じ）
create or replace function public.course_reviews(p_course_id bigint)
returns json
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_limit int := case when public.has_posted() then null else 2 end;  -- null は「制限なし」
  v_total int;
  v_reviews json;
begin
  select count(*) into v_total from public.reviews where course_id = p_course_id;

  select coalesce(json_agg(t order by t.created_at desc), '[]'::json) into v_reviews
  from (
    select id, course_id, easiness, difficulty, interest, eval_methods, exam_open_book,
           exam_formats, comment, taken_year, created_at
    from public.reviews
    where course_id = p_course_id
    order by created_at desc
    limit v_limit
  ) t;

  return json_build_object('reviews', v_reviews, 'hiddenCount', v_total - json_array_length(v_reviews));
end;
$$;

grant execute on function
  public.has_posted(),
  public.has_posted_for(bigint),
  public.search_courses(text),
  public.course_stats(bigint),
  public.course_reviews(bigint)
to anon, authenticated;

-- ============================================================
-- いたずら対策のトリガー（設計書 6章）
-- 制限にかかると 'RATE_LIMIT' というエラーになり、画面で「少し時間をおいて」と表示する
-- ============================================================

create or replace function public.check_review_insert()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.taken_year > extract(year from now()) then
    raise exception 'INVALID_YEAR';
  end if;
  -- 1分に1件まで
  if exists (
    select 1 from public.reviews
    where user_id = new.user_id and created_at > now() - interval '1 minute'
  ) then
    raise exception 'RATE_LIMIT';
  end if;
  -- 1日20件まで
  if (
    select count(*) from public.reviews
    where user_id = new.user_id and created_at > now() - interval '1 day'
  ) >= 20 then
    raise exception 'RATE_LIMIT';
  end if;
  return new;
end;
$$;

create trigger reviews_check_insert
  before insert on public.reviews
  for each row execute function public.check_review_insert();

create or replace function public.check_course_insert()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  -- 管理画面からの登録（created_by が空）は制限しない。サイトからは1日10件まで
  if new.created_by is not null and (
    select count(*) from public.courses
    where created_by = new.created_by and created_at > now() - interval '1 day'
  ) >= 10 then
    raise exception 'RATE_LIMIT';
  end if;
  return new;
end;
$$;

create trigger courses_check_insert
  before insert on public.courses
  for each row execute function public.check_course_insert();

create or replace function public.check_report_insert()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  -- 1日30件まで
  if (
    select count(*) from public.reports
    where reporter_id = new.reporter_id and created_at > now() - interval '1 day'
  ) >= 30 then
    raise exception 'RATE_LIMIT';
  end if;
  return new;
end;
$$;

create trigger reports_check_insert
  before insert on public.reports
  for each row execute function public.check_report_insert();
