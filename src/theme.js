// Light or dark. This runs in <head> before the first paint, so the page never flashes the wrong colours.
// index.html loads it as a plain script, because modules only run after the page is there.
// main.js imports it too: after an update, a browser may still show an older saved index.html without it.
// The choice belongs to this device, so it is kept apart from the scores and is not in backups.

globalThis.theme ??= (() => {
  const KEY = 'score-planner-theme';
  const BAR = { light: '#17493a', dark: '#132b22' }; // the browser's own bar, same as --rail in style.css
  const system = matchMedia('(prefers-color-scheme: dark)');

  function read() {
    try {
      const saved = localStorage.getItem(KEY);
      return saved === 'light' || saved === 'dark' ? saved : 'system';
    } catch {
      return 'system'; // the browser may block storage
    }
  }

  let choice = read(); // 'system', 'light' or 'dark'
  const shown = () => (choice === 'system' ? (system.matches ? 'dark' : 'light') : choice);

  function show() {
    document.documentElement.dataset.theme = shown();
    document.querySelector('meta[name=theme-color]').content = BAR[shown()];
    dispatchEvent(new Event('themechange'));
  }

  function set(next) {
    choice = next;
    try {
      if (next === 'system') localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, next);
    } catch { /* the choice then lasts until the page is closed */ }
    show();
  }

  system.addEventListener('change', show);
  addEventListener('storage', (event) => { // the choice was changed in another tab
    if (event.key !== KEY && event.key !== null) return;
    choice = read();
    show();
  });
  show();
  return { choice: () => choice, shown, set };
})();
