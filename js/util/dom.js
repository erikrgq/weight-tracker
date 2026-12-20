/* Tiny DOM helpers. Text only, never innerHTML. */
export const $ = id => document.getElementById(id);
export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  kids.flat().forEach(c => { if (c !== null && c !== undefined && c !== false) el.append(c); });
  return el;
}
const NS = 'http://www.w3.org/2000/svg';
export function s(tag, attrs, text) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, v);
  if (text !== undefined) el.textContent = text;
  return el;
}
export const clear = el => { while (el.firstChild) el.removeChild(el.firstChild); };
export const setStatus = (el, msg, kind) => { el.textContent = msg || ''; el.className = 'status' + (kind ? ' ' + kind : ''); };
export function fillSelect(sel, opts, wanted) {
  const keep = wanted !== undefined ? wanted : sel.value;
  clear(sel);
  opts.forEach(([v, label]) => sel.append(h('option', { value: v, text: label })));
  if (opts.some(([v]) => v === keep)) sel.value = keep;
}
export function pager(box, page, pages, onChange) {
  clear(box);
  if (pages <= 1) return;
  box.append(h('button', { type: 'button', text: '← Newer', disabled: page <= 1, onclick: () => onChange(page - 1) }),
             h('span', { text: `Page ${page} of ${pages}` }),
             h('button', { type: 'button', text: 'Older →', disabled: page >= pages, onclick: () => onChange(page + 1) }));
}
