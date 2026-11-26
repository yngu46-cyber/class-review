-- 2026-11-26：授業を追加した人の匿名ID（created_by）をサイトから読めないようにする
-- schema.sql を実行済みのデータベースで、SQL Editor から一度だけ実行する（schema.sql にも反映済み）
revoke select on public.courses from anon, authenticated;
grant select (id, name, day, period, term, created_at) on public.courses to anon, authenticated;
