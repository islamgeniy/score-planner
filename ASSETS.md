# Assets

## Files

| File | What it is |
| --- | --- |
| `assets/logo.svg` | The mark: a small board with the next score, in yellow, being placed on it. Its tile is #17493a, so on the dark green rail only the squares show. |
| `assets/logo-wordmark.svg` | Mark and name. The name is drawn as paths, in dark ink, for light backgrounds. |
| `assets/favicon.svg` | Same drawing as the logo. Every edge lands on a whole pixel at 16 px. |
| `assets/icon-192.png`, `assets/icon-512.png` | App icons with transparent corners. |
| `assets/icon-maskable-512.png` | Full-bleed app icon. The squares stay inside the central 80% circle. |
| `assets/apple-touch-icon.png` | 180 x 180, opaque. |
| `assets/social.png` | 1200 x 630 link preview. The courses and scores are invented. |
| `assets/icons.svg` | 33 symbols, `i-NAME`. They take the text colour: `<svg width="20" height="20" aria-hidden="true"><use href="assets/icons.svg#i-add"/></svg>` |
| `assets/empty-scores.svg`, `assets/empty-plan.svg`, `assets/empty-past.svg` | Empty-state drawings, 240 x 140, transparent background. Each has a `-dark` version with the colours of the dark theme. |
| `assets/fonts/` | Barlow Semi Condensed and its licence. Load `fonts.css`. |
| `manifest.webmanifest` | Web app manifest. All URLs are relative. |

## Fonts

Barlow Semi Condensed 400, 500, 600 and 700, from Google Fonts (fonts.gstatic.com, v16). The licence is the SIL Open Font License 1.1, copied from `ofl/barlowsemicondensed` in the google/fonts repository.
Each weight has two files: `-400.woff2` for Latin and `-400-ext.woff2` for extended Latin. The browser fetches the second only when a page uses those letters. Uzbek oʻ and gʻ are covered.
There are no arrow characters in the font, so use the icons.

## Redrawing the PNGs

After changing `logo.svg`, run:

```sh
assets/make-icons.sh
```

It needs a Chromium browser and nothing else. If it does not find one, set `CHROME=/path/to/browser`. The social card is written inside the script. `favicon.svg` and the mark in `logo-wordmark.svg` are copies, so change them by hand.
