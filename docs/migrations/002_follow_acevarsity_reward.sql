-- Register the one-time Ace Points reward for following @acevarsityng in-app.
-- Run in the Supabase SQL editor. This is safe to re-run.
begin;

insert into public.reward_activities (
  activity_key,
  title,
  description,
  category,
  base_points,
  source,
  frequency,
  is_enabled,
  multiplier_eligible,
  requires_verified,
  daily_limit,
  sort_order
)
values (
  'follow_acevarsity_account',
  'Follow Ace Varsity on Ace Varsity',
  'Follow the @acevarsityng profile on Ace Varsity. Awarded once per user.',
  'engagement',
  50,
  'client_claim',
  'once_ever',
  true,
  false,
  false,
  null,
  coalesce((select max(sort_order) + 1 from public.reward_activities), 0)
)
on conflict (activity_key) do update
set title = excluded.title,
    description = excluded.description,
    category = excluded.category,
    base_points = excluded.base_points,
    source = excluded.source,
    frequency = excluded.frequency,
    is_enabled = excluded.is_enabled,
    multiplier_eligible = excluded.multiplier_eligible,
    requires_verified = excluded.requires_verified,
    daily_limit = excluded.daily_limit;

commit;
