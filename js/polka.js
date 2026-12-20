// The public page of a shelf: polka.html?p=<folder>/<slug>[&r=<owner/repo>],
// or a static page built by tools/build-site.mjs (polka/<folder>/<slug>/),
// which already holds the list and says which shelf it is in data-shelf.
// Reads the shelf file the app published (see publishShelves in sync.js)
// from raw.githubusercontent.com; a static page falls back to the copy built
// with it, and keeps what it has when neither loads. Needs no account and no
// app data.

import { esc, matching, listHtml, parseShelf, shelfHtml } from './shelf-view.js';
import { pageShelfRepo, parseRepo, parseShelfPath, shelfRawUrl } from './sync.js';

const app = document.getElementById('app');

let shelf = null;
let query = '';

// A cover that does not load (or is Open Library's empty pixel) goes.
function watchCovers(box) {
  for (const img of box.querySelectorAll('.shelf-cover')) {
    const drop = () => {
      img.closest('.shelf-item')?.classList.remove('with-cover');
      img.remove();
    };
    if (img.complete && img.naturalWidth < 5) drop();
    img.addEventListener('error', drop);
    img.addEventListener('load', () => img.naturalWidth < 5 && drop());
  }
}

// A description shows two lines; a tap shows all of it.
app.addEventListener('click', (e) => {
  const desc = e.target.closest('.item-desc.more');
  if (desc) desc.setAttribute('aria-expanded', String(desc.classList.toggle('open')));
});

function renderList() {
  const box = document.getElementById('shelf-items');
  box.innerHTML = listHtml(matching(shelf.items, query), shelf.kind);
  watchCovers(box);
}

function render() {
  document.title = `${shelf.name} — Doczytania`;
  app.innerHTML = shelfHtml(shelf);
  watchCovers(app);
  document.getElementById('q')?.addEventListener('input', (e) => {
    query = e.target.value;
    renderList();
  });
}

function fail(text) {
  app.innerHTML = `<header class="shelf-header"><h1>Półka</h1></header><p class="empty">${esc(text)}</p>`;
}

async function load(url) {
  const res = await fetch(url);
  if (!res.ok) return { status: res.status };
  return { shelf: parseShelf(await res.json()) };
}

async function start() {
  const built = parseShelfPath(app.dataset.shelf ?? '');
  const params = new URLSearchParams(location.search);
  const path = built ?? parseShelfPath(params.get('p'));
  const repo = parseRepo(params.get('r') ?? '') ?? pageShelfRepo(location.href);
  if (!path || !repo) return fail('W adresie brakuje półki.');
  const sources = [shelfRawUrl(repo, path)];
  // The copy on this site, if its static pages are built (not for shelves
  // of another repository).
  if (built) sources.push(new URL('polka.json', location.href).href);
  else if (!params.get('r')) sources.push(new URL(`polka/${path}/polka.json`, location.href).href);
  let status = null;
  for (const url of sources) {
    try {
      const got = await load(url);
      if (got.shelf) {
        shelf = got.shelf;
        return render();
      }
      status ??= got.status ?? 'bad';
    } catch {
      status ??= 'network';
    }
  }
  if (built) return watchCovers(app); // the list the page was built with
  if (status === 404) return fail('Nie ma takiej półki. Jeśli dopiero ją opublikowano, pojawi się tu po kilku minutach.');
  if (status === 'network') return fail('Nie udało się wczytać półki. Sprawdź połączenie z internetem.');
  return fail('Nie udało się wczytać półki.');
}

start();
