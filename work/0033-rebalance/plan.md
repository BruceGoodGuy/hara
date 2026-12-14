# 0033 Rebalance the rest of the day

Goal: when a logged meal (eaten out, swapped, adjusted) pushes the day off target, say so gently and offer to rebalance the meals not eaten yet.

- Core `rebalance.ts` (pure, deterministic): `dayGap`, `gapMatters` (150 kcal or 8% either way, or 10 g protein short), `rebalance` in two modes: "portions" (0.5x to 2x in 0.25 steps) and "swap" (same kind, same meal, conditions respected, then portions). Score weighs kcal gap, protein shortfall, and how much the plan changes. Weights are AI-chosen, need owner review.
- Web: a note above today's menu only after the user changed a meal; buttons Đổi món / Chỉnh phần ăn / Để vậy; a preview sheet with old and new dishes and the day's gap after; Áp dụng applies; a link restores the original menu. No meals left: the note shows the gap only.
- Settings switch "Nhắc khi ngày lệch mục tiêu". localStorage keeps only the switch and the dismissed day (display settings; design test updated).
- The rebalanced menu stays in memory. A rebalanced meal marked eaten is saved as a swapped meal through the existing encrypted meal log, so no change to how health data is stored.
- Cost 0: no AI, no server call.
