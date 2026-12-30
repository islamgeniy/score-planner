// Small helpers to build the page. Text always becomes a text node, never HTML.

const AS_PROPERTY = new Set(['value', 'checked', 'disabled', 'selected']);

// h('button', { class: 'btn', onclick: save }, 'Save') makes one element with its children.
export function h(tag, props = {}, ...children) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (value === null || value === undefined || value === false) continue;
    if (name.startsWith('on')) element.addEventListener(name.slice(2), value);
    else if (tag === 'option' && name === 'value') element.setAttribute(name, value);
    else if (AS_PROPERTY.has(name)) continue; // set below, after the children exist
    else element.setAttribute(name, value === true ? '' : value);
  }
  append(element, children);
  for (const name of AS_PROPERTY) if (props[name] !== undefined && props[name] !== null) element[name] = props[name];
  return element;
}

export function append(element, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    element.append(child instanceof Node ? child : String(child));
  }
  return element;
}

export function replace(element, ...children) {
  element.replaceChildren();
  return append(element, children);
}

const SVG = 'http://www.w3.org/2000/svg';

export function svg(tag, attributes = {}, ...children) {
  const element = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  return append(element, children);
}

// An icon from assets/icons.svg. It is decoration: the button around it carries the words.
export const icon = (name, size = '') => svg('svg', { class: `icon ${size}`.trim(), 'aria-hidden': 'true' },
  svg('use', { href: `assets/icons.svg#i-${name}` }));

// A drawing for an empty screen. Both versions are in the page and style.css shows the one for the theme.
export const drawing = (name) => [['', 'for-light'], ['-dark', 'for-dark']].map(([end, look]) =>
  h('img', { src: `assets/empty-${name}${end}.svg`, class: look, alt: '', width: '240', height: '140' }));

export const bold = (...children) => h('b', {}, ...children);

export function options(choices, selected) {
  return choices.map(([value, label]) => h('option', { value, selected: value === selected }, label));
}

export function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = h('a', { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
