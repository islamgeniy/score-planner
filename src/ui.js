// Parts that every screen shares: what is selected, the header and the term menu.

import { h, icon } from './dom.js';
import { activeTerm, change, getState, redraw } from './app.js';
import { editTerm } from './dialogs.js';

// What the student is doing right now. It is not saved.
export const ui = {
  selected: null, //    the square in the entry bar: { courseId, itemId }
  draft: '', //         what is typed for it
  row: null, //         the open row on the course screen: { courseId, itemId, draft }
  editing: false, //    the course table shows inputs
  dating: null, //      the item whose date is being changed on the plan
  focus: null, //       the id to focus after the next redraw
  importing: null, //   the sheet that is being imported
  snapshots: null, //   the list on the data screen
};

export function button(label, onclick, { kind = '', symbol = null, id = null, ...rest } = {}) {
  return h('button', { type: 'button', class: `btn ${kind}`.trim(), id, onclick, ...rest }, symbol && icon(symbol, 'small'), label);
}

export const mini = (label, onclick, rest = {}) => h('button', { type: 'button', class: 'mini', onclick, ...rest }, label);

// The bar at the top of a screen. "about" is the quiet text after the title.
export function header(title, { about = [], actions = [], back = null, termTitle = false, term = activeTerm() } = {}) {
  return h('header', { class: 'top' },
    back,
    termTitle && term
      ? h('h1', { id: 'title', tabindex: '-1' }, termMenu(term, 'title-menu'))
      : [h('h1', { id: 'title', tabindex: '-1' }, title), term && termMenu(term)],
    about.map((words) => h('span', { class: 'q' }, words)),
    h('span', { class: 'sp' }),
    actions);
}

// The term name is a button. It opens a list to switch, edit or add a term.
function termMenu(term, look = 'small-menu') {
  const terms = getState().terms.filter((t) => !t.archived || t.id === term.id);
  const list = h('ul', { class: 'menu', id: 'term-list', hidden: true },
    terms.map((t) => h('li', {}, h('button', {
      type: 'button', 'aria-current': t.id === getState().activeTerm ? 'true' : null, onclick: () => switchTerm(t),
    }, icon(t.id === getState().activeTerm ? 'check' : 'blank', 'small'), h('span', {}, t.name)))),
    h('li', { class: 'line' }, h('button', { type: 'button', onclick: () => editTerm(term) }, icon('edit', 'small'), 'Edit this term')),
    h('li', {}, h('button', { type: 'button', onclick: () => editTerm(null) }, icon('add', 'small'), 'Set up another term')));

  const toggle = h('button', {
    type: 'button', id: 'term-menu', class: look, 'aria-expanded': 'false', 'aria-controls': 'term-list',
    'aria-label': `${term.name}, change term`, onclick: () => show(list.hidden),
  }, h('span', { class: 'term-name' }, term.name), icon('chevron-down', 'small'));

  const wrap = h('span', { class: 'menu-wrap' }, toggle, list);
  const outside = (event) => { if (!wrap.contains(event.target)) show(false); };
  function show(open) {
    list.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    if (open) document.addEventListener('pointerdown', outside);
    else document.removeEventListener('pointerdown', outside);
  }
  wrap.addEventListener('focusout', (event) => { if (event.relatedTarget && !wrap.contains(event.relatedTarget)) show(false); });
  wrap.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !list.hidden) { show(false); toggle.focus(); }
  });
  return wrap;
}

function switchTerm(term) {
  ui.selected = null;
  ui.draft = '';
  if (location.hash.startsWith('#/course/')) location.hash = '#/';
  if (term.id === getState().activeTerm) return redraw();
  change(`Now showing ${term.name}.`, (copy) => { copy.activeTerm = term.id; });
}

// What a screen shows when there is no term to work with.
export function noTerm(title, words) {
  return [
    header(title),
    h('section', { class: 'empty' }, h('p', {}, words), h('a', { class: 'btn', href: '#/' }, 'Start here')),
  ];
}
