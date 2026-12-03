-- ============================================================
-- 001_verify_cbt_security.sql  (READ-ONLY CHECKS + one optional hardening step)
-- Run the SELECTs first in the Supabase SQL editor. Nothing here deletes data.
-- ============================================================

-- 1) Do the functions the frontend calls exist in the live database?
--    Expect a row for each. Any missing name means docs/schema.sql and the
--    live DB have drifted, or that feature will fail at runtime.
select p.proname, p.prosecdef as security_definer
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('submit_gst_attempt','get_question_reveal','get_my_cbt_rank',
                    'record_daily_activity','check_and_award_achievements',
                    'get_follow_counts','change_username','change_bio');

-- 2) Can a signed-in user insert their own cbt_attempts row directly
--    (and so write any score they like)?
select policyname, cmd, with_check
from pg_policies
where schemaname = 'public' and tablename = 'cbt_attempts';

-- 3) OPTIONAL HARDENING -- only run if step 1 shows submit_gst_attempt exists
--    with security_definer = true (it then writes attempts itself, so the
--    direct-insert policy is no longer needed).
-- drop policy if exists "cbt_attempts_insert_own" on public.cbt_attempts;
