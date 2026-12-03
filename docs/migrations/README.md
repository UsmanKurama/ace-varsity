# Database migrations

Applied directly to the live Supabase project (tdxvvurjzajilfltqrqj) on 2026-12-01.
`docs/schema.sql` is the original baseline and is now out of date; export the current schema with
`supabase db pull` when you want a fresh copy.

| Migration | What it does |
|---|---|
| 002_harden_profiles_cbt_and_activity_rpcs | Blocks client edits to role, premium, XP, streaks, account status and email_verified (insert and update). Users can only record activity/achievements for themselves. Removes the direct-insert policy on cbt_attempts so scores can only be written by submit_gst_attempt. Adds profiles.premium_expires_at. |
| 003_premium_payments_and_gating | Adds premium_plans (₦500 / 30 days) and payments (read-only for clients), server-only create_pending_payment / complete_payment / mark_payment_failed, is_premium_active and my_premium_status. Explanations in get_question_reveal and submit_gst_attempt are premium-only; submit_gst_attempt now rejects duplicate question ids. Adds get_attempt_review (premium only). |
| 004_admin_payments_tools | Adds premium_admin_log (admin-only read), admin_payment_summary() and admin_set_premium(email, action, days, note). Both functions refuse non-admins; every manual grant/revoke needs a note and is logged. |
| 005_offer_pricing_saved_views_goals | Adds premium_plans.list_price_kobo (regular price, ₦7,500) and promo_ends_at; get_premium_offer() returns price, regular price and discount %; create_pending_payment charges the regular price automatically once promo_ends_at passes. Adds saved_resources, resource_views and study_goals (own-rows-only RLS, https/relative URL check, per-user caps) and record_resource_view(). |

## Edge functions (deployed to Supabase)
- `premium-checkout` (JWT required): starts a Paystack payment and verifies it.
- `paystack-webhook` (no JWT; verifies Paystack's HMAC signature).
- `delete-account` (JWT required): lets a student delete their own account; refuses admin/moderator accounts.

Both are plain JavaScript. Required secret: `PAYSTACK_SECRET_KEY`.

## Changing the price, regular price, offer end date or period
```sql
-- amount_kobo = launch price, list_price_kobo = regular price (kobo; 50000 = ₦500)
update public.premium_plans set amount_kobo = 50000, list_price_kobo = 750000, duration_days = 30 where code = 'premium';
-- End the launch offer on a date (the regular price is charged automatically afterwards):
update public.premium_plans set promo_ends_at = '2027-01-31 23:59:00+01' where code = 'premium';
```
The discount % shown on the Premium page is calculated from these two prices. Only advertise a regular price you will really charge.
