# Follow Ace Varsity reward

The login social prompt reports a successful follow of the `acevarsityng` profile to the Ace Points service as the `follow_acevarsity_account` activity.

Run [`../migrations/002_follow_acevarsity_reward.sql`](../migrations/002_follow_acevarsity_reward.sql) in the Supabase SQL editor. It creates or updates the activity with these settings:

- Activity key: `follow_acevarsity_account`
- Title: `Follow Ace Varsity on Ace Varsity`
- Category: `engagement`
- Base points: `50`
- Source: `client_claim`
- Frequency: `once_ever`
- Enabled: yes

The browser only reports the follow action. The reward registry controls the amount and one-time limit; `once_ever` ensures repeated follows or prompt visits cannot earn it again.
