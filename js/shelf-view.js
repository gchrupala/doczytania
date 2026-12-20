// The HTML of a public shelf, without the DOM: the shelf page renders it in
// the browser (js/polka.js) and tools/build-site.mjs writes it into static
// pages, which can be read without JavaScript.

import { fold } from './store.js';

const KIND_ONE = {
  article: 'Artykuł',
  blog: 'Blog',
  paper: 'Publikacja',
  pdf: 'PDF',
  video: 'Wideo',
  podcast: 'Podcast',
  thread: 'Wpis',
  book: 'Książka',
};

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const dateFmt = new Intl.DateTimeFormat('pl', { day: 'numeric', month: 'short', year: 'numeric' });
const day = (ms) => (Number.isFinite(ms) && ms > 0 ? dateFmt.format(ms) : '');
const plural = (n, one, few, many) => (n === 1 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : many);
export const countText = (n, kind) => `${n} ${kind === 'book' ? plural(n, 'książka', 'książki', 'książek') : plural(n, 'pozycja', 'pozycje', 'pozycji')}`;
const safeUrl = (u) => (/^https?:\/\//i.test(String(u ?? '')) ? String(u) : null);

// A shelf file as the app publishes it (see publicShelf in store.js), checked;
// null when it is not one.
export function parseShelf(data) {
  if (!data || data.doczytaniaShelf !== 1 || !Array.isArray(data.items)) return null;
  return { name: String(data.name || 'Półka'), description: data.description, kind: data.kind, changedAt: data.changedAt, items: data.items };
}

export function itemHtml(i, shelfKind) {
  const info = [
    i.author,
    i.date ? String(i.date).slice(0, i.kind === 'book' ? 4 : 10) : '',
    !shelfKind && KIND_ONE[i.kind] ? KIND_ONE[i.kind] : '',
    i.site && i.kind !== 'book' ? i.site : '',
    i.readAt ? `przeczytano ${day(i.readAt)}` : i.status === 'unread' ? `dodano ${day(i.addedAt)}` : '',
  ].filter(Boolean);
  const rating = Number.isInteger(i.rating) && i.rating >= 1 && i.rating <= 5 ? i.rating : 0;
  const url = safeUrl(i.url);
  const title = url
    ? `<a class="item-title" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(i.title)}</a>`
    : `<span class="item-title">${esc(i.title)}</span>`;
  const cover = /^https:\/\//.test(String(i.cover ?? ''))
    ? `<img class="shelf-cover" src="${esc(i.cover)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`
    : '';
  return `<li class="item shelf-item${cover ? ' with-cover' : ''}">${cover}<div class="item-body">
    ${title}
    ${info.length ? `<p class="item-info">${info.map(esc).join(' · ')}</p>` : ''}
    ${i.description ? `<button type="button" class="item-desc more" aria-expanded="false"><span class="desc-text">${esc(i.description)}</span></button>` : ''}
    ${rating ? `<p class="stars" role="img" aria-label="Ocena: ${rating} z 5">${'★'.repeat(rating)}${'☆'.repeat(5 - rating)}</p>` : ''}
    ${i.note ? `<p class="item-note">${esc(i.note)}</p>` : ''}
  </div></li>`;
}

// The items matching what is typed in the search field.
export function matching(items, query) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return items;
  return items.filter((i) => {
    const h = fold([i.title, i.author, i.date, i.site, i.description, i.note].filter(Boolean).join(' \n '));
    return words.every((w) => h.includes(w));
  });
}

export const listHtml = (items, kind) =>
  items.length ? `<ul class="items">${items.map((i) => itemHtml(i, kind)).join('')}</ul>` : '<p class="empty">Nic tu nie pasuje.</p>';

// The whole page; the search field only where a script makes it work.
export function shelfHtml(shelf, { search = true } = {}) {
  const facts = [countText(shelf.items.length, shelf.kind), shelf.changedAt ? `ostatnia zmiana ${day(shelf.changedAt)}` : ''].filter(Boolean);
  return `<header class="shelf-header">
      <h1>${esc(shelf.name)}</h1>
      ${shelf.description ? `<p class="shelf-desc">${esc(shelf.description)}</p>` : ''}
      <p class="item-info">${facts.map(esc).join(' · ')}</p>
    </header>
    ${search && shelf.items.length > 8
      ? `<form class="search" role="search" onsubmit="return false">
      <input id="q" type="search" enterkeyhint="search" placeholder="Szukaj na półce" autocomplete="off" spellcheck="false" aria-label="Szukaj na półce">
    </form>`
      : ''}
    <div id="shelf-items">${listHtml(shelf.items, shelf.kind)}</div>
    <p class="version">Półka z <a href="./">Doczytań</a></p>`;
}
