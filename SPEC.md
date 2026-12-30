# Score Planner: build spec

One student, one laptop (MacBook Air 13, browser area 1470 x 830), also usable down to 390 px wide.
A static web page. No build step, no framework, no server, no accounts, no external requests.
Data stays in this browser (IndexedDB). Served from a public GitHub Pages site under a sub-path, so every URL is relative.
The repository is public: **never put a real person's scores in it.** Tests and samples use invented data.

Look: `design/A-score-table-home.png` and `-course.png` are the approved design. `design/A-score-table.html` holds the exact CSS and markup values. Match them.

## Ownership (one writer per path)

| Path | Owner |
| --- | --- |
| `assets/**`, `manifest.webmanifest`, `ASSETS.md` | assets |
| `index.html`, `src/**`, `sw.js`, `README.md`, `.github/**`, `package.json` | builder |
| `tests/core.test.js`, `tests/property.test.js` | logic |
| `tests/ui-*.test.js`, `tests/store.test.js` | builder |
| `SPEC.md` | lead |

## Assets contract

- `assets/fonts/barlow-semi-condensed-{400,500,600,700}.woff2` (latin + latin-ext if small), `assets/fonts/fonts.css`, `assets/fonts/OFL.txt`
- `assets/logo.svg` (mark), `assets/logo-wordmark.svg`, `assets/favicon.svg`, `assets/icon-192.png`, `assets/icon-512.png`, `assets/icon-maskable-512.png`, `assets/apple-touch-icon.png` (180), `assets/social.png` (1200 x 630)
- `assets/icons.svg`: one sprite of `<symbol id="i-NAME" viewBox="0 0 24 24">`, `currentColor`, 1.6 stroke, round caps. Names: scores plan goals reminders past data add back close check edit delete import export calendar warning info chevron-down chevron-right undo search bell-off copy more flag target book clock file lock
- `assets/empty-*.svg`: `empty-scores`, `empty-plan`, `empty-past`: small line drawings in the palette
- Palette: green #17493a, deep green #17694c, mid #62ac86, light #a5d2b6, pale #dcead0, ground #eef3ee, line #c6d6ca, ink #10291f, quiet #486257, yellow #fff36b, red #c93a22, red text #a92c17

## Data

```js
State  = { version: 1, activeTerm: id|null, terms: [Term], settings: Settings }
Settings = { gpaGoal: 4.0, cutoffMargin: 6, trackMargin: 5, lastBackup: iso|null,
             reminders: { exam: [14, 7, 1], assignment: [3, 1], quiz: [3, 1], hour: 18, sameDay: true } }  // days before
Term   = { id, name, start: 'YYYY-MM-DD'|null, weeks: 15, midtermsStart: date|null, midtermsEnd: date|null, finalsStart: date|null, finalsEnd: date|null, archived: false, courses: [Course] }
Course = { id, code, name, credits, letter: null|'A+'..'F', goalLetter: null|letter, target: null|number,
           cutoffs: { source: 'none'|'announced'|'earlier'|'other', label: '', lines: { 'A+': 73, ... } },
           classes: null | { total, missed, failShare: 0.25 }, items: [Item] }
Item   = { id, name, kind: 'Midterm'|'Final'|'Quiz'|'Assignment'|'Project'|'Attendance'|'Other',
           weight, score: null|number, max, due: null|'YYYY-MM-DD'|'YYYY-MM-DDTHH:mm', submitted: false,
           partial: null | { done, of: number|null }, guess: null|number }   // guess = expected %, for "what if"
```

An empty score is **waiting**, never zero. A typed 0 is a zero.
`partial` means the score is an average over `done` of `of` pieces of that item.

## `src/core.js` (pure ES module: no DOM, no clock, no storage; `now` is always an argument)

Letters: `POINTS = {A+:4.5, A0:4, B+:3.5, B0:3, C+:2.5, C0:2, D+:1.5, D0:1, F:0}`; `LETTERS` best first. `EPS = 1e-9`.
All results unrounded. Percentages are 0..100.

1. `itemPoints(item)` -> `{ earned, lost, open, graded, provisional }`, with r = score/max and w = weight.
   - no score: `{0, 0, w, 0, false}`
   - score, no partial: earned w·r, lost max(0, w − w·r), open 0, graded w. (r may exceed 1: earned may exceed w.)
   - partial, `of` known: share = min(1, done/of); earned w·r·share, lost max(0, w·share·(1−r)), open w·(1−share), graded w·share
   - partial, `of` null: as a full score, but `provisional: true`
2. `courseTotals(course)` -> `{ earned, lost, open, graded, weight, missing, ceiling, pace, provisional, issue }`
   - weight = Σ weights; missing = 100 − weight when issue is `under`, else 0; ceiling = earned + open; pace = 100·earned/graded or null when graded is 0
   - issue: `'over'` when weight > 100 + 1e-6, `'under'` when weight < 100 − 1e-6, else null. Never rescale.
3. `needed(course, target)` -> number|null: 100·(target − earned)/open; null when open ≤ EPS. May be below 0 or above 100.
4. `goalState(course, target, trackMargin = 5)` -> `{ state, need, short, ceiling }`. Checked in this order:
   1. target null: `none`
   2. issue `over`: `blocked`
   3. open + missing ≤ EPS: provisional ? `unclear` : earned ≥ target − EPS ? `reached` : `missed` (short = target − earned)
   4. earned ≥ target − EPS and not provisional: `secured`
   5. not provisional and ceiling + missing < target − EPS: `out` (short = target − ceiling − missing)
   6. graded ≥ 50, a Midterm or Final has a score, and earned + open·pace/100 ≥ target + trackMargin: `track`
   7. need is null, need ≤ EPS or need > 100 + EPS: `unclear`. The answer depends on weight that is not entered yet or on an average that can still move, so the UI says what to fill in, not a number.
   8. otherwise `needs` (so `needs` always comes with a need from above 0 to 100)
   `need` is always `needed()`; `short` is 0 unless stated.
5. `neededOn(course, itemId, target)` -> `{ percent, score, state }`: what this one unscored item must be, with every other open part at its assumed %.
   - target null, issue `over`, or course provisional: `{ percent: null, score: null, state: 'unknown' }` (checked after `done`)
   - assumed % of an open item = `guess` if set, else `expected(course, item)·100`
   - percent = 100·(target − earned − Σ others open·assumed/100)/item open. null and `state:'done'` if the item has nothing open
   - state `any` when percent ≤ EPS (score 0); `impossible` when percent > 100 + EPS (score null); else `score`. The UI words `impossible` as "not if the rest goes as assumed", because better work elsewhere can still save the target.
   - score = percent/100·max rounded **up** to a step: 0.5 when max ≤ 40, else 1 (subtract EPS before rounding up)
6. `expected(course, item)` -> 0..1: weighted average r (capped at 1) of scored items of the same kind (Midterm and Final count as one kind), else 1 for Attendance, else pace/100 capped at 1, else 0.7.
7. `letterFor(total, lines)` -> best letter whose line ≤ total + EPS, else `'F'`; null when no lines.
8. `letterRange(course, margin = 6)` -> `{ low, high, exact }|null`
   - posted letter: `{letter, letter, exact:true}`; source `none` or no lines: null
   - null when issue is not null or the course is provisional
   - finished (open + missing ≤ EPS): `announced` gives the exact letter with `exact:false` low = high; otherwise letterFor(earned − margin) .. letterFor(earned + margin)
   - unfinished: null when graded < 50 or no exam is scored; otherwise a = max(0, pace − 10), b = min(100, pace + 10); low/high totals = earned + open·a/100, earned + open·b/100; margin is applied as above except for `announced` (0)
9. `gpa(courses, pick = c => c.letter)` -> `{ value: number|null, counted, credits }`: credit-weighted over courses where pick returns a known letter.
10. `gpaBounds(courses)` -> `{ low, high }`: courses without a letter as F, and as A+. null when there are no credits.
11. `gpaBudget(courses, goal)` -> `{ slack, steps }`: slack = Σ credits·4.5 − Σ posted credits·(4.5 − points) − goal·Σ credits; steps = floor(slack/(0.5·largest credits among unposted courses) + EPS), so the promise holds in whichever course the steps are spent, 0 when none are unposted, negative means the goal is out of reach.
12. `gains(courses)` -> `[ { courseId, itemId, gain, points, tier, open, expected } ]` for open items of courses without a posted letter, skipping gain ≤ EPS except in tier 1.
    points = open·(1 − expected), the points likely lost in that course (show this one).
    gain = points·credits/3, used only for ranking. Tier by goalState with the course target: 1 when the item is Attendance and `attendance` says `risk`; 2 `needs`, `unclear`; 3 `track`; 4 `secured`, `reached`, `none`, `blocked`. Skip `out` and `missed` courses.
    Sort: tier, then gain descending, then due (nulls last), then course order.
13. `attendance(classes)` -> `{ allowed, left, state }|null` (null also when total ≤ 0): allowed = max(0, ceil(failShare·total − EPS) − 1); left = allowed − missed; state `failed` when left < 0, `risk` when left ≤ 1, else `ok`.
14. `tasks(term, now, days = 14)` -> items with a due date that are still due (no score, or open > EPS, or provisional), not submitted, whose due is before now + days, with `overdue`. Not Attendance. Sorted by due. A date without a time is due at 23:59 local time. Overdue items stay listed.
15. `lessons(courses)` -> `[ { kind, lost, share } ]` (share 0..1) over scored items, largest first, kinds with lost ≤ EPS omitted.
16. `weekOf(term, now)` -> 1-based week number clamped to 0..weeks (0 before the start), null when start is null. Weeks are blocks of 7 days counted from the start date.
17. `parseNumber(text)` -> number|null: trims, accepts decimal comma or point, a trailing %, spaces, and "1 234,5". Rejects anything else, including negatives.
18. `parseSheet(text)` -> `{ items, warnings, total }`: tab-, semicolon- or comma-separated text; finds the header row with Component, Score, Max Score, Weight (any case, any column, extra columns allowed); stops at the first row without a component name after the table starts; weights: a `%` sign means percent, otherwise if they total ≤ 1.5 multiply by 100. kind is guessed from the name (mid, final, quiz/mcq, assign/homework/lab, project, attend, else Other). Warnings (plain strings): weights not totalling 100, score above max, sheet total differing by more than 0.02 from ours, no table found. The separator (tab, then semicolon, then comma) is the first one that yields a header row.
19. `reminders(term, settings, now)` -> `[ { id, at: Date, title, body, courseId, itemId } ]` in the future only, sorted. For each item with a due date that is still due as in 14 (not Attendance): exam/assignment/quiz day offsets at `hour`:00 local time; Project and Other use the assignment offsets; `sameDay` adds one 3 hours before a due date that has a time. Submitted items get none. A day listed twice gives one reminder.
20. `toICS(events, stamp)` -> RFC 5545 text: CRLF, lines folded at 75 octets, escaped text, stable UIDs, one VEVENT per reminder of 15 minutes with a VALARM at the start.
21. `validate(value)` -> `{ ok: true, state } | { ok: false, error }`: checks a backup, fills missing optional fields, rejects wrong types, NaN, negative weights, max ≤ 0, `failShare` outside 0..1, `guess` outside 0..100, unknown letters or kinds, duplicate ids.

## `src/store.js`

IndexedDB `score-planner`: store `state` (one record) and `snapshots` (one per day, keep 14). Saves are queued, last write wins, and failures show in the UI. Two tabs: a `BroadcastChannel` message reloads the other tab's state. Calls `navigator.storage.persist()` after the first real save. Backup file: `score-planner-YYYY-MM-DD.scores.json`. Restoring first keeps a snapshot, so it can be undone.

## Screens (hash routes, all real and working)

- **Scores** `#/`: the table, the entry bar, Do these next, Points most likely to slip, key. Click a square: the entry bar loads it, focus goes to Score. Typing previews live ("With 95 you secure ... and need ..."). Enter saves and moves to the next open square; Esc cancels; arrow keys move between squares. "Try it only" stores a guess, shown as a pencil-style square, never counted as a score. Saves can be undone.
- **Course** `#/course/ID`: item table with inline editing, what the final must be (editable guesses), ladder against cut-offs, reminders of this course, add, edit, reorder and delete items, weights check.
- **Plan** `#/plan`: overdue, then due items by week for the term, mark submitted, change a date in place, exam weeks shown.
- **Goals** `#/goals`: per course goal letter, target points, cut-offs and their source; GPA goal, planned GPA, budget in words.
- **Reminders** `#/reminders`: offsets, the upcoming list, download `.ics`, browser notification while the page is open (asked for only on a click). Says plainly that a closed page cannot notify.
- **Past terms** `#/past`: finished terms, GPA by term, lessons (points lost by kind), archive this term, type in an old term by letters only.
- **Data** `#/data`: import a sheet (paste or CSV, preview, choose or create the course), backup, restore, snapshots, erase. Says where the data lives.
- First run: "Import a sheet", "Set up a term", "Look around with sample data". Sample data is labelled everywhere and one click removes it.

## Themes

Light and dark, chosen as System (default), Light or Dark. `src/theme.js` sets `data-theme` on `<html>` before the first paint. All colours are variables in `src/style.css`, defined once per theme. The choice lives in `localStorage`, never in the state or a backup.
Squares: in both themes a stronger score stands out more from the page. That means darker greens on light and brighter greens on dark, so the scale is not simply inverted. `tests/ui-theme.test.js` checks that order and a contrast of 4.5:1 for all text.

Rules: say "waiting", never "missing". Estimates are labelled. No streaks, no guilt, no exclamation marks. Text from the user goes in through `textContent` only. Strict CSP `<meta>` with `default-src 'self'` and no inline script. Keyboard and screen-reader usable, visible focus, contrast 4.5:1, `prefers-reduced-motion` respected. Dates `Wed 14 Apr`, 24-hour time.
