# 0025 Me screen: account rows and real weigh-in count

Risk: medium. No new data stored, no auth logic changed. Uses the existing `POST /api/v1/auth/logout`.

## Changes
- Me screen, signed in only: a "Your health data" row that opens `/app/du-lieu`, and a "Sign out" row.
- `account.ts`: `logout()` posts to `/api/v1/auth/logout` (same-origin). On success the bridge goes to `/`; on failure it shows the save-error toast.
- Today weight row and Me "Weight and portions" row: "day N of 28" uses the real weigh-in count from the last 28 days instead of a fixed 1.
- `hara-app.js` still makes no network calls; both actions go through `haraHooks`.

## Checks
- Unit test for `logout()` (URL, method, failure).
- jsdom smoke: rows render when signed in, sign-out posts once, count reads 4 with 4 saved weigh-ins.
- No new dependency.
