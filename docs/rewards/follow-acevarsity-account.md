# Follow Ace Varsity reward

The login social prompt reports a successful follow of the `acevarsityng` profile to the Ace Points service as the `follow_acevarsity_account` activity.

Enable the matching activity in the Ace Points admin page so the server can award the reward exactly once per user:

- Activity key: `follow_acevarsity_account`
- Title: `Follow Ace Varsity on Ace Varsity`
- Category: `engagement`
- Base points: `50`
- Source: `client_claim`
- Frequency: `once_ever`
- Enabled: yes

The browser only reports the follow action. The reward registry controls the amount and one-time limit.
