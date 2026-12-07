// The public page of a shelf: polka.html?p=<folder>/<slug>[&r=<owner/repo>].
// Reads the shelf file the app published (see publishShelves in sync.js)
// from raw.githubusercontent.com; needs no account and no app data.

import { fold } from './store.js';
import { pageShelfRepo, parseRepo, parseShelfPath, shelfRawUrl } from './sync.js';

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

const app = document.getElementById('app');
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const dateFmt = new Intl.DateTimeFormat('pl', { day: 'numeric', month: 'short', year: 'numeric' });
const day = (ms) => (Number.isFinite(ms) && ms > 0 ? dateFmt.format(ms) : '');
const plural = (n, one, few, many) => (n === 1 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : many);
const countText = (n, kind) => `${n} ${kind === 'book' ? plural(n, 'książka', 'książki', 'książek') : plural(n, 'pozycja', 'pozycje', 'pozycji')}`;
const safeUrl = (u) => (/^https?:\/\//i.test(String(u ?? '')) ? String(u) : null);

let shelf = null;
let query = '';

function itemView(i, shelfKind) {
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
    ${i.description ? `<p class="item-desc">${esc(i.description)}</p>` : ''}
    ${rating ? `<p class="stars" role="img" aria-label="Ocena: ${rating} z 5">${'★'.repeat(rating)}${'☆'.repeat(5 - rating)}</p>` : ''}
    ${i.note ? `<p class="item-note">${esc(i.note)}</p>` : ''}
  </div></li>`;
}

function matching() {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return shelf.items;
  return shelf.items.filter((i) => {
    const h = fold([i.title, i.author, i.date, i.site, i.description, i.note].filter(Boolean).join(' \n '));
    return words.every((w) => h.includes(w));
  });
}

function renderList() {
  const items = matching();
  const box = document.getElementById('shelf-items');
  box.innerHTML = items.length
    ? `<ul class="items">${items.map((i) => itemView(i, shelf.kind)).join('')}</ul>`
    : '<p class="empty">Nic tu nie pasuje.</p>';
  // A cover that does not load (or is Open Library's empty pixel) goes.
  for (const img of box.querySelectorAll('.shelf-cover')) {
    const drop = () => {
      img.closest('.shelf-item')?.classList.remove('with-cover');
      img.remove();
    };
    img.addEventListener('error', drop);
    img.addEventListener('load', () => img.naturalWidth < 5 && drop());
  }
}

function render() {
  document.title = `${shelf.name} — Doczytania`;
  const facts = [countText(shelf.items.length, shelf.kind), shelf.changedAt ? `ostatnia zmiana ${day(shelf.changedAt)}` : ''].filter(Boolean);
  app.innerHTML = `<header class="shelf-header">
      <h1>${esc(shelf.name)}</h1>
      ${shelf.description ? `<p class="shelf-desc">${esc(shelf.description)}</p>` : ''}
      <p class="item-info">${facts.map(esc).join(' · ')}</p>
    </header>
    ${shelf.items.length > 8
      ? `<form class="search" role="search" onsubmit="return false">
      <input id="q" type="search" enterkeyhint="search" placeholder="Szukaj na półce" autocomplete="off" spellcheck="false" aria-label="Szukaj na półce">
    </form>`
      : ''}
    <div id="shelf-items"></div>
    <p class="version">Półka z <a href="./">Doczytań</a></p>`;
  renderList();
  document.getElementById('q')?.addEventListener('input', (e) => {
    query = e.target.value;
    renderList();
  });
}

function fail(text) {
  app.innerHTML = `<header class="shelf-header"><h1>Półka</h1></header><p class="empty">${esc(text)}</p>`;
}

async function start() {
  const params = new URLSearchParams(location.search);
  const path = parseShelfPath(params.get('p'));
  const repo = parseRepo(params.get('r') ?? '') ?? pageShelfRepo(location.href);
  if (!path || !repo) return fail('W adresie brakuje półki.');
  let res;
  try {
    res = await fetch(shelfRawUrl(repo, path));
  } catch {
    return fail('Nie udało się wczytać półki. Sprawdź połączenie z internetem.');
  }
  if (res.status === 404) return fail('Nie ma takiej półki. Jeśli dopiero ją opublikowano, pojawi się tu po kilku minutach.');
  try {
    if (!res.ok) throw new Error();
    const data = await res.json();
    if (!data || data.doczytaniaShelf !== 1 || !Array.isArray(data.items)) throw new Error();
    shelf = { name: String(data.name || 'Półka'), description: data.description, kind: data.kind, changedAt: data.changedAt, items: data.items };
  } catch {
    return fail('Nie udało się wczytać półki.');
  }
  render();
}

start();
