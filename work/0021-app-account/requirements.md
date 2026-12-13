# 0021 — /app uses the signed-in account

Owner ask (2026-12-13 07:09Z): "trong lúc tôi ra ngoài hãy làm hết tất cả các việc có thể", "Để hara có thể release càng sớm càng tốt", "gộp hết đi".

- A signed-in person's onboarding answers are saved to their profile and come back on their next visit.
- Today's targets come from `@hara/core` (rule: numbers shown to users are computed by core), not the prototype's own maths.
- Someone signed in without a profile starts onboarding; someone not signed in keeps the sample preview.
