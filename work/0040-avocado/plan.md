# 0040 Avocado green, part 1

The owner switched the brand colour to avocado green and asked for the layout of a reference design they shared (green canvas, big white rounded cards, big bold titles, stacked coloured meal blocks, pill chips, a tab bar with a white pill for the active tab).

Part 1 (this PR): colour tokens, Today, tab bar, chips, cards.
- Colours: page background #A4CC55 with white cards; accent text #3B5A14 (8.6:1 on white, 4.7:1 on the green); secondary text darkened so it stays readable on the green. Dark mode uses a deep green with a light avocado accent. Plate rims turn green.
- Today: big title "Calo hôm nay" with a row of four numbers (calories, protein, carbs, fibre; left or eaten). The meals are stacked coloured blocks (breakfast green, lunch yellow, dinner orange, snack purple) with the meal's kcal on the right.
- Tab bar: green bar, icons only, the active tab is a white pill with its label. Every tab keeps an accessible name.

Part 2 (next PR): dish detail, gram ruler for portions, ingredient picker, weight screen, sign-in.

No new dependency, cost 0đ.
