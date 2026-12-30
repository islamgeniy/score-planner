#!/bin/sh
# Redraws every PNG in this folder from logo.svg and the social card below.
# Needs only a Chromium browser. Set CHROME=/path/to/browser if none is found.
set -eu
cd "$(dirname "$0")"

find_browser() {
  for b in "${CHROME:-}" \
    "$HOME"/Library/Caches/ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell \
    "$HOME"/.cache/ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell \
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
    "/Applications/Chromium.app/Contents/MacOS/Chromium" \
    "$(command -v google-chrome || true)" "$(command -v chromium || true)"; do
    if [ -n "$b" ] && [ -x "$b" ]; then echo "$b"; return; fi
  done
  echo "No Chromium browser found. Set CHROME." >&2; exit 1
}
BROWSER=$(find_browser)
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT

# shoot page.html width height out.png
shoot() {
  rm -f "$TMP/out.png"
  "$BROWSER" --headless --hide-scrollbars --disable-gpu --user-data-dir="$TMP/profile" \
    --default-background-color=00000000 --force-device-scale-factor=1 \
    --window-size="$2,$3" --screenshot="$TMP/out.png" "file://$1" >/dev/null 2>&1
  [ -s "$TMP/out.png" ] || { echo "Could not draw $4" >&2; exit 1; }
  mv "$TMP/out.png" "$4"; echo "$4"
}

# The three squares and the yellow one, without the rounded tile.
BOARD=$(sed -e 's/.*<rect[^>]*rx="6"[^>]*>//' -e 's/<\/svg>.*//' logo.svg)
[ -n "$BOARD" ] || { echo "logo.svg has changed shape" >&2; exit 1; }

# page name size background svg-body : a square picture of that many pixels
page() {
  printf '<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:%s}svg{display:block;width:%spx;height:%spx}</style><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">%s</svg>' "$3" "$2" "$2" "$4" > "$TMP/$1.html"
}
TILE="<rect width=\"32\" height=\"32\" rx=\"6\" fill=\"#17493a\"/>$BOARD"
page icon-512 512 transparent "$TILE"
page icon-192 192 transparent "$TILE"
# Maskable: the board shrinks to 11/16, which keeps edges on whole pixels and its corners inside the safe circle (80% across).
page maskable 512 '#17493a' "<g transform=\"translate(16 16) scale(.6875) translate(-16 -16)\">$BOARD</g>"
page touch 180 '#17493a' "<g transform=\"translate(16 16) scale(.888889) translate(-16 -16)\">$BOARD</g>"

shoot "$TMP/icon-512.html" 512 512 icon-512.png
shoot "$TMP/icon-192.html" 192 192 icon-192.png
shoot "$TMP/maskable.html" 512 512 icon-maskable-512.png
shoot "$TMP/touch.html" 180 180 apple-touch-icon.png

# Social card. Courses and scores are invented; the sums are right.
font() { printf "@font-face{font-family:B;font-weight:%s;src:url(data:font/woff2;base64,%s)}" "$1" "$(base64 < "fonts/barlow-semi-condensed-$1.woff2" | tr -d '\n')"; }
{
  echo '<!doctype html><meta charset="utf-8"><style>'
  font 500; font 600
  cat <<'CSS'
*{box-sizing:border-box;margin:0}
body{width:1200px;height:630px;overflow:hidden;background:#eef3ee;color:#10291f;font:500 24px/1.2 B;font-variant-numeric:tabular-nums}
header{height:158px;background:#17493a;color:#fff;display:flex;align-items:center;gap:24px;padding:0 56px}
header svg{width:112px;height:112px;margin-left:-14px}
h1{font-size:60px;font-weight:600;letter-spacing:-.01em}
header p{margin-left:auto;font-size:27px;color:#cfe3d6;text-align:right}
table{position:absolute;left:56px;top:194px;width:1088px;height:396px;background:#fff;border-radius:10px;outline:2px solid #c6d6ca;border-collapse:collapse;overflow:hidden}
th{height:52px;font-size:21px;font-weight:500;color:#486257;text-align:left;border-bottom:2px solid #c6d6ca;background:#f8fbf7}
td{height:86px;border-bottom:2px solid #dfe8e0}tr:last-child td{border:0}
th:first-child,td:first-child{padding-left:26px}
.on td{background:#e3f0e6}.n{font-weight:600;font-size:28px}.b{font-weight:600;font-size:30px}
.c{display:flex;gap:4px}.c i{width:54px;height:60px;border-radius:3px;display:flex;align-items:center;justify-content:center;font:600 24px B}
.c i.w{width:78px;font-size:27px}
.a{background:#17694c;color:#fff}.m{background:#62ac86}.l{background:#a5d2b6}.p{background:#dcead0}
.c .o{border:2px dashed #93ab9b;background:#fff;color:#5a7366;font-weight:500}.y{background:#fff36b;border:3px solid #10291f}
CSS
  echo '</style><header><svg viewBox="0 0 32 32">'"$BOARD"'</svg><h1>Score Planner</h1><p>What you have secured,<br>and what you still need</p></header>'
  cat <<'HTML'
<table><tr><th>Course<th>Midterm<th>Quizzes<th>Homework<th>Final<th>Secured<th>You need</tr>
<tr><td class="n">Algebra<td><div class="c"><i class="w m">88</i></div><td><div class="c"><i class="a">100</i><i class="l">70</i></div><td><div class="c"><i class="a">95</i><i class="m">85</i><i class="o">10</i></div><td><div class="c"><i class="w o">30</i></div><td class="b">52.9<td class="b">68%</tr>
<tr><td class="n">Physics<td><div class="c"><i class="w l">71</i></div><td><div class="c"><i class="p">60</i><i class="o">5</i></div><td><div class="c"><i class="m">90</i><i class="m">82</i><i class="o">10</i></div><td><div class="c"><i class="w o">30</i></div><td class="b">41.5<td class="b">74%</tr>
<tr class="on"><td class="n">World History<td><div class="c"><i class="w m">80</i></div><td><div class="c"><i class="m">90</i><i class="m">80</i></div><td><div class="c"><i class="a">100</i><i class="y"></i><i class="o">10</i></div><td><div class="c"><i class="w o">30</i></div><td class="b">42.5<td class="b">65%</tr>
<tr><td class="n">Chemistry<td><div class="c"><i class="w p">64</i></div><td><div class="c"><i class="m">90</i><i class="o">5</i></div><td><div class="c"><i class="a">100</i><i class="l">75</i><i class="o">10</i></div><td><div class="c"><i class="w o">30</i></div><td class="b">41.2<td class="b">64%</tr></table>
HTML
} > "$TMP/social.html"
shoot "$TMP/social.html" 1200 630 social.png
