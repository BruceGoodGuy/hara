# 0045 Depth and motion

User asked for shadows on buttons, checkboxes and charts, animation when things show or hide, and hover on selectable items, without lag.

- CSS only, no new dependency. Animations touch transform and opacity only, 150-280 ms, one shared easing.
- Shadows: primary buttons, steppers, switch track (inset), checked checkbox and level dot, weight chart card, milestone tiles.
- Show/hide: screen change fades in (opacity only, so fixed children do not move), sheet slides with easing, toast rises in, open details fades in, active tab pill settles.
- Hover only on devices with a pointer (`@media (hover:hover)`); press states scale down slightly.
- Existing `prefers-reduced-motion` rule turns all of it off.
- JS: `render()` adds an `enter` class only when the screen changes, so re-renders on the same screen do not flash.
