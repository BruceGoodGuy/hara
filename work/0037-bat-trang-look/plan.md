# 0037 Bát Tràng look

Goal: the owner said the app looks less like AI slop now but still lacks taste. One visual direction, applied with restraint.

Direction (AI-chosen, owner to review): blue-and-white Vietnamese porcelain. The cobalt-ring plate is the one signature element; everything around it stays quiet.

- Type: Be Vietnam Pro (designed for Vietnamese diacritics) replaces Inter Tight. The app CSS asked for "Inter Tight" while the loaded family was "Inter Tight Variable", so the app was falling back to the system font.
- Colour: porcelain background (#EEF1F5) and table tone, cobalt kept.
- Dish thumbnails: round and zoomed so the food fills the plate.
- Cards without borders; secondary buttons as cobalt outline instead of grey pills.
- Tab bar fully opaque so content no longer shows through.
- Switch rows on the Me screen get breathing room.

## Dependency
`@fontsource/be-vietnam-pro@5.2.8` (published 2025-09-17, OFL-1.1, self-hosted font files, no runtime code). Newer 5.3.1 skipped: under 7 days old. `@fontsource-variable/inter-tight` removed. No behaviour change, cost 0đ.
