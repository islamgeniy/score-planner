# Score Planner

A score table, planner and reminder for one student. Enter each score as you get it. The table shows what is secured, what you can still reach, and what you need on the rest.

**[Open the app](https://islamgeniy.github.io/score-planner/)**

It is a plain web page: no account, no server, no build step. Your data stays in your browser.

## Run it

```sh
npm start
```

Then open http://127.0.0.1:8451. This needs Node 22 or newer. Opening `index.html` directly does not work, because browsers block scripts from `file:` pages.

## Test it

```sh
npm test
```

There is nothing to install.

## Your data

- Scores are saved in this browser, on this computer (IndexedDB). Other browsers and devices do not see them.
- Clearing the browser data erases them. Use **Data > Save backup** now and then.
- The first change of each day keeps a snapshot of the data from before it, for 14 days.
- Backup files end in `.scores.json`. Git ignores them, so your scores do not end up in this repository.

## Light and dark

The app follows your system. The switch at the bottom of the menu changes it, and **Data > Appearance** can go back to following the system. The choice is kept on each device and is not part of a backup.

## Import a spreadsheet

Copy the table of one course and paste it in **Data**. It needs the columns `Component`, `Score`, `Max Score` and `Weight`. Other columns are ignored, and `7,5` and `30,0%` are read correctly.

## Reminders

The page can notify you only while it is open. For everything else, download the calendar file in **Reminders** and add it to your calendar.

## Where things are

| Path | What it does |
| --- | --- |
| `src/core.js` | All the score maths. Pure functions, no page and no storage. Start here. |
| `src/store.js` | Saving, snapshots and backup files |
| `src/app.js` | The current data, changes and undo |
| `src/theme.js` | Light or dark, set before the page is painted |
| `src/screens/` | One file per screen |
| `src/sample.js` | The invented sample data |
| `sw.js` | Offline use |
| `tools/serve.js` | The local server behind `npm start` |
| `tests/` | Tests, run with `npm test` |
| `LOGIC.md` | How the maths works, with an example |
| `SPEC.md` | The rules the app follows |

## Put it online

`.github/workflows/deploy.yml` runs the tests and publishes to GitHub Pages on every push to `main`. Turn it on once in the repository settings: **Pages > Source > GitHub Actions**.
