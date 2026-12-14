# 0044 White base

Risk: low (CSS tokens).

User found the green page background ugly and asked for white mixed with green plus shadows so items float.

- `--bg` light becomes #F4F7EC (near-white with a green tint); dark unchanged.
- Tab bar white with an upward shadow; active tab is an avocado pill (#A4CC55, dark text).
- Soft elevation `--elev` (two layered shadows, colour from `--shc`, darker in dark mode) on dish rows, banners, cards, diary thumbs, picked dishes and the macro tray.
- Dish hero bar tracks and the picker rail use the light tints.
- theme-color for /app is #f4f7ec.

Contrast: ink on #F4F7EC stays above AA (ink3 #434C3C about 9:1).
