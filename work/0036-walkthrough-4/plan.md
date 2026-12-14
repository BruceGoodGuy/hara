# 0036 Four fixes the owner picked after the new-user walkthrough

Risk: low. No storage, auth, payment or AI-cost change (AI stays off; this only hides its promises).

1. AI promises hidden while AI is off: `AI_LIVE=false` in `hara-app.js` hides the "new AI dishes" and "photos of meals out" rows, the AI allowance rows and the "ask AI for a similar dish" button. Flip it when the AI budget goes above 0 đ.
2. Even meals: `planWeek` now also fits each meal to a share of the day (breakfast 25%, lunch 35%, dinner 40%; with a snack 22/30/33/15) and charges candidates whose meals drift more than 8 points from that share. It keeps whichever fit (whole day or meal by meal) scores better, and tries 24 candidates a day instead of 12. These shares are a planning default chosen by AI, not a health rule; owner to review.
   Measured on the library over 30 weeks at 2,080 kcal / 128 g: breakfast went from 7–58% of the day to 17–33%, lunch 10–60% to 26–43%, dinner 14–60% to 32–48%.
   Also: when one-bowl dishes run out of unused options but mains still have some (or the other way), the planner uses the kind that still has new dishes.
3. Homepage line now reads "App tính calo giúp bạn, chia sẵn từng hộp".
4. AI labels on recipes keep the AI badge but drop "chưa được duyệt".

No new dependency.
