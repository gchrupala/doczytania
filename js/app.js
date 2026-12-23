// User interface: renders the views from the document in store.js and
// handles input, links shared from other apps and sync.

import { dropTitle, renderMarkdown } from './reader.js';
import * as S from './store.js';
import {
  DEFAULT_SHELF_REPO,
  filePath,
  fileWebUrl,
  gitBlobSha,
  gitHubRemote,
  llmLogPath,
  parsePerson,
  parseRepo,
  publishShelves,
  shelfFolder,
  shelfPageUrl,
  syncOnce,
  syncPath,
} from './sync.js';

// Shown at the bottom of the settings: the same as VERSION in sw.js, the
// version of the app files (test/site.test.js checks).
const VERSION = '51';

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
const KIND_MANY = {
  article: 'Artykuły',
  blog: 'Blogi',
  paper: 'Publikacje',
  pdf: 'PDF',
  video: 'Wideo',
  podcast: 'Podcasty',
  thread: 'Wpisy',
  book: 'Książki',
};
// Libreria: the same app and data as a home library, with books only,
// recommendations of books like them and a look of its own (libreria.css,
// under <html data-skin="libreria">). Chosen in the settings, on this
// device (prefs.skin; index.html sets the attribute before the first
// paint). See applySkin.
let SKIN = '';
let APP_NAME = 'Doczytania';
const isBook = (i) => S.kindOf(i) === 'book';
const listItems = () => (SKIN ? doc.items.filter(isBook) : doc.items);

const SHELF_STATUS = { read: 'przeczytane', unread: 'do przeczytania', all: 'wszystkie' };
const STATUS_TABS = [
  ['unread', 'Do przeczytania'],
  ['read', 'Przeczytane'],
  ['all', 'Wszystkie'],
];

const ICON = {
  gear: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/></svg>',
  cloud: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17.5 19H7a5 5 0 1 1 1.1-9.9A6 6 0 0 1 19.6 11a4 4 0 0 1-2.1 8Z"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  edit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/></svg>',
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5 8 12l7 7"/></svg>',
  search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  file: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z"/><path d="M14 3v5h5M12 11v6M9 14h6"/></svg>',
  book: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6.5C10.5 5 8 4.5 4 4.5v13c4 0 6.5.5 8 2 1.5-1.5 4-2 8-2v-13c-4 0-6.5.5-8 2Z"/><path d="M12 6.5v13"/></svg>',
  spark: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 3.5 12.9 9l5.6 2-5.6 2L11 18.5 9.1 13l-5.6-2 5.6-2Z"/><path d="m18.5 15 .8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8Z"/></svg>',
};

const storage = openStorage();
let doc = S.loadDoc(storage);
let saveFailed = !storage;

const PREFS_KEY = 'doczytania:prefs';
const prefs = { status: 'unread', kinds: [], tag: '', readerSize: 2, ...readJson(PREFS_KEY) };
// Before several kinds could be chosen there was one.
if (!Array.isArray(prefs.kinds)) prefs.kinds = [];
if (prefs.kind) prefs.kinds = [prefs.kind];
delete prefs.kind;
// The languages of book editions: those one reads, and the one chosen
// for the search ('' for the edition that matches the words typed).
prefs.bookLangs = Array.isArray(prefs.bookLangs) ? S.parseLanguages(prefs.bookLangs) : S.defaultLanguages(navigator.languages);
if (!prefs.bookLangs.includes(prefs.bookLang)) prefs.bookLang = '';
// The language of the recommended books ('' for any).
if (!prefs.bookLangs.includes(prefs.recsLang)) prefs.recsLang = '';
// Who finds recommendations: Open Library ('') or the language model ('llm').
prefs.recsSource = prefs.recsSource === 'llm' ? 'llm' : '';
// Which books recommendations come from (S.recommendationBooks).
{
  const f = prefs.recsFrom ?? {};
  const date = ['added', 'read'].includes(f.date) ? f.date : '';
  const days = S.REC_PERIODS.includes(f.days) ? f.days : 90;
  const rating = S.REC_RATINGS.includes(f.rating) ? f.rating : 0;
  prefs.recsFrom = { date, days, tag: typeof f.tag === 'string' ? f.tag : '', rating };
}
// The filters of the list: Libreria keeps its own (books only).
let listPrefs = prefs;

// The page's look, colours, icon and filters for the skin chosen.
const pageLook = [...document.querySelectorAll('meta[name="theme-color"], link[rel="icon"]')].map((el) => [el, el.content ?? el.href]);
function applySkin() {
  SKIN = prefs.skin === 'libreria' ? 'libreria' : '';
  APP_NAME = SKIN ? 'Libreria' : 'Doczytania';
  if (SKIN) prefs.libreria = { status: 'unread', tag: '', ...(prefs.libreria && typeof prefs.libreria === 'object' ? prefs.libreria : {}), kinds: [] };
  listPrefs = SKIN ? prefs.libreria : prefs;
  if (SKIN) document.documentElement.dataset.skin = SKIN;
  else delete document.documentElement.dataset.skin;
  for (const [el, original] of pageLook) {
    if (el.tagName === 'META') el.content = SKIN ? (el.media.includes('dark') ? '#13201c' : '#f2ebdd') : original;
    else el.href = SKIN ? new URL('icons/libreria.svg', location.href).href : original;
  }
}
applySkin();

const ui = {
  view: 'list', // 'list' | 'settings' | 'reader' | 'recs'
  query: '',
  books: null, // the search in Open Library: { query, lang, state: 'loading' | 'done' | 'error' | 'offline', results }
  editId: null,
  editIntro: '', // text above the edit form, e.g. after sharing
  toast: null, // { text, action, run }
  toastTimer: 0,
  confirmDelete: false,
  syncRepo: null,
  syncPerson: null,
  syncToken: null,
  syncError: null,
  syncConnecting: false,
  importMsg: '',
  shelfEdit: null, // the id of the shelf being edited, or 'new'
  folds: new Map(), // the parts of the settings opened or closed by the reader: id → open
  shelfDraft: null, // what is typed in the shelf form, kept across redraws
  readerId: null, // the link whose text is open
  readerFor: null, // which text is being loaded (textKey)
  readerHtml: null,
  readerError: null,
  readerImages: new Map(), // figure cache key -> object URL, for the open text
  listScroll: 0,
  recs: null, // recommendations: { seedId, lang, state: 'loading' | 'done' | 'error' | 'offline' | 'none' | 'unknown', progress, results, at }
  recsSeed: null, // the book the recommendations are like, or null for the whole list
};

const app = document.getElementById('app');
const sheet = document.getElementById('sheet');

function openStorage() {
  try {
    const ls = window.localStorage;
    ls.setItem('doczytania:probe', '1');
    ls.removeItem('doczytania:probe');
    return ls;
  } catch {
    return null;
  }
}

function readJson(key) {
  try {
    return JSON.parse(storage?.getItem(key) ?? 'null') ?? {};
  } catch {
    return {};
  }
}

function savePrefs() {
  try {
    storage?.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Filters then last until the page closes.
  }
}

function persist() {
  if (!S.saveDoc(storage, doc)) saveFailed = true;
  scheduleSync();
}

// ---------- sync with GitHub ----------
//
// The connection (repository, person and token) is kept on this device
// only, under its own key, so it never goes into a backup file or into the
// shared data. The data go to <person>/doczytania.json in the repository.

const SYNC_KEY = 'doczytania:sync';
const SYNC_DELAY = 5000;
const DEFAULT_SYNC_REPO = 'gchrupala/app-data';
// Page data for new links come from a GitHub Action a minute or so after a
// push; look for them a few times while the app is open.
const META_CHECK_DELAY = 75000;
const META_CHECKS = 4;
let syncConfig = loadSyncConfig();
const sync = { busy: false, again: false, timer: 0, metaTimer: 0, metaChecks: 0 };

function loadSyncConfig() {
  const c = readJson(SYNC_KEY);
  if (c?.repo && c?.token && c?.person) return c;
  // Myo on the same site uses the same kind of connection: offer it.
  const myo = readJson('myo:sync');
  if (myo?.repo && myo?.token) Object.assign(ui, { syncRepo: myo.repo, syncPerson: myo.person ?? '', syncToken: myo.token });
  return null;
}

const remoteFor = (c) => gitHubRemote({ repo: c.repo, token: c.token, path: syncPath(c.person) });

function saveSyncConfig() {
  try {
    if (syncConfig) storage?.setItem(SYNC_KEY, JSON.stringify(syncConfig));
    else storage?.removeItem(SYNC_KEY);
  } catch {
    // Without storage the connection lasts until the page closes.
  }
}

function scheduleSync(delay = SYNC_DELAY) {
  if (!syncConfig) return;
  clearTimeout(sync.timer);
  sync.timer = setTimeout(syncNow, delay);
}

async function syncNow() {
  const config = syncConfig;
  if (!config) return;
  if (sync.busy) {
    sync.again = true;
    return;
  }
  clearTimeout(sync.timer);
  sync.timer = 0;
  sync.busy = true;
  render();
  let result = { error: null };
  try {
    // Files first: the Action starts when the data file changes.
    await uploadPending(config);
    await syncOnce({
      remote: remoteFor(config),
      getLocal: () => doc,
      apply: (merged) => {
        doc = merged;
        if (!S.saveDoc(storage, doc)) saveFailed = true;
      },
      now: Date.now(),
    });
    result = { lastSyncAt: Date.now(), error: null, ...(await publish(config)) };
  } catch (e) {
    // Being offline is not shown as an error; the next change, a return to
    // the app or getting back online tries again.
    result = e?.kind === 'network' ? {} : { error: e?.kind ?? 'bad' };
  } finally {
    sync.busy = false;
    if (syncConfig === config) {
      syncConfig = { ...config, ...result };
      saveSyncConfig();
    }
    render();
    if (sync.again) {
      sync.again = false;
      scheduleSync(1000);
    } else {
      watchForMeta();
    }
  }
}

// Publishes the public shelves when they differ from what this device
// published last. Its errors are shown with the shelves; the sync itself
// went through.
async function publish(config) {
  const repo = config.shelfRepo ?? DEFAULT_SHELF_REPO;
  const folder = shelfFolder(config.person);
  const files = S.shelfFiles(doc);
  const hash = await gitBlobSha(S.stableJson({ repo, folder, files }));
  // A device that never published leaves the files alone until it has a
  // public shelf: its data may come from an app version without shelves.
  if (hash === config.publishedHash || (!config.publishedHash && !Object.keys(files).length)) return {};
  try {
    await publishShelves({ repo, token: config.token, folder, files });
    return { publishedHash: hash, publishedAt: Date.now(), publishError: null };
  } catch (e) {
    return e?.kind === 'network' ? {} : { publishError: e?.kind ?? 'bad' };
  }
}

function watchForMeta() {
  clearTimeout(sync.metaTimer);
  if (!syncConfig || syncConfig.error || !S.waitingForMeta(doc) || sync.metaChecks >= META_CHECKS) return;
  sync.metaTimer = setTimeout(() => {
    sync.metaChecks += 1;
    if (document.visibilityState === 'visible') syncNow();
  }, META_CHECK_DELAY);
}

async function connectSync(repoInput, personInput, tokenInput) {
  const repo = parseRepo(repoInput);
  const person = parsePerson(personInput);
  const token = String(tokenInput ?? '').trim();
  Object.assign(ui, { syncRepo: repoInput, syncPerson: personInput, syncToken: token, syncError: null });
  if (!repo) ui.syncError = 'repoFormat';
  else if (!person) ui.syncError = 'person';
  else if (!token) ui.syncError = 'token';
  if (ui.syncError) {
    render();
    return;
  }
  ui.syncConnecting = true;
  render();
  try {
    await remoteFor({ repo, person, token }).checkRepo();
    syncConfig = { repo, person, token, lastSyncAt: null, error: null };
    saveSyncConfig();
    Object.assign(ui, { syncRepo: null, syncPerson: null, syncToken: null, syncConnecting: false });
    await syncNow();
  } catch (e) {
    Object.assign(ui, { syncError: e?.kind ?? 'bad', syncConnecting: false });
    render();
  }
}

const SYNC_ERRORS = {
  repoFormat: 'Wpisz repozytorium jako właściciel/nazwa, np. gchrupala/app-data.',
  person: 'Wpisz imię. Od niego zależy folder z danymi w repozytorium.',
  token: 'Wklej token.',
  auth: 'GitHub nie przyjął tokena. Mógł wygasnąć; utwórz nowy i połącz ponownie.',
  forbidden: 'Token nie ma prawa zapisu w tym repozytorium (Contents: Read and write).',
  notFound: 'Nie ma takiego repozytorium albo token nie ma do niego dostępu.',
  public: 'To repozytorium jest publiczne. Użyj prywatnego.',
  conflict: 'Plik w repozytorium zmieniał się w trakcie. Spróbuj jeszcze raz.',
  bad: 'Synchronizacja się nie udała. Plik w repozytorium może być uszkodzony.',
};

// ---------- formatting ----------

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const rtf = new Intl.RelativeTimeFormat('pl', { numeric: 'auto' });
const dateFmt = new Intl.DateTimeFormat('pl', { day: 'numeric', month: 'short', year: 'numeric' });
const timeFmt = new Intl.DateTimeFormat('pl', { hour: '2-digit', minute: '2-digit' });

function ago(ms, now = Date.now()) {
  const s = (ms - now) / 1000;
  if (s > -60) return 'przed chwilą';
  if (s > -3600) return rtf.format(Math.round(s / 60), 'minute');
  const day = (d) => new Date(d).setHours(0, 0, 0, 0);
  const days = Math.round((day(ms) - day(now)) / 86400000);
  if (days === 0) return `dziś, ${timeFmt.format(ms)}`;
  if (days > -7) return rtf.format(days, 'day');
  return dateFmt.format(ms);
}

// ---------- views ----------

function render() {
  const focus = rememberFocus();
  if (ui.view === 'reader' && !readerItem()) ui.view = 'list'; // deleted on another device
  const titles = { settings: `Ustawienia — ${APP_NAME}`, recs: `Polecane — ${APP_NAME}` };
  document.title = ui.view === 'reader' ? `${S.titleOf(readerItem())} — ${APP_NAME}` : (titles[ui.view] ?? APP_NAME);
  if (ui.view === 'reader') renderReader();
  else app.innerHTML = ui.view === 'settings' ? settingsView() : ui.view === 'recs' ? recsView() : listView();
  renderSheet();
  renderToast();
  restoreFocus(focus);
}

function rememberFocus() {
  const el = document.activeElement;
  if (!el?.id || !app.contains(el)) return null;
  return { id: el.id, start: el.selectionStart, end: el.selectionEnd };
}

function restoreFocus(f) {
  if (!f) return;
  const el = document.getElementById(f.id);
  if (!el) return;
  el.focus({ preventScroll: true });
  if (f.start != null && el.setSelectionRange) {
    try {
      el.setSelectionRange(f.start, f.end);
    } catch {
      // Some input types have no selection.
    }
  }
}

function syncButton() {
  if (!syncConfig) return '';
  const state = sync.busy ? 'busy' : syncConfig.error ? 'error' : 'ok';
  const label = sync.busy
    ? 'Synchronizuję…'
    : syncConfig.error
      ? 'Synchronizacja nie działa'
      : syncConfig.lastSyncAt
        ? `Zsynchronizowano ${ago(syncConfig.lastSyncAt)}. Synchronizuj teraz`
        : 'Synchronizuj teraz';
  return `<button class="icon-btn sync-${state}" type="button" data-action="${syncConfig.error ? 'settings' : 'sync-now'}" title="${esc(label)}" aria-label="${esc(label)}">${ICON.cloud}</button>`;
}

function notices() {
  const out = [];
  if (saveFailed) out.push('<p class="notice">Przeglądarka nie zapisuje danych na tym urządzeniu (np. tryb prywatny). Po zamknięciu strony zmiany przepadną.</p>');
  if (syncConfig?.error) out.push('<button class="notice notice-link" type="button" data-action="settings">Synchronizacja z GitHubem nie działa. Szczegóły w ustawieniach.</button>');
  return out.join('');
}

function listView() {
  // Recommendations once there are books; PDFs only in Doczytania.
  const recs = SKIN || doc.items.some(isBook)
    ? `<button class="icon-btn" type="button" data-action="recs" title="Polecane książki" aria-label="Polecane książki">${ICON.spark}</button>`
    : '';
  const pdf = SKIN ? '' : `<button class="icon-btn" type="button" data-action="pick-pdf" title="Dodaj plik PDF" aria-label="Dodaj plik PDF">${ICON.file}</button>`;
  const tool = recs + pdf;
  const placeholder = SKIN ? 'Szukaj na półce albo książki' : 'Szukaj albo wklej link';
  return `<header class="bar">
      <h1>${APP_NAME}</h1>
      <div class="bar-actions">${syncButton()}${tool}<button class="icon-btn" type="button" data-action="settings" aria-label="Ustawienia" title="Ustawienia">${ICON.gear}</button></div>
    </header>
    ${notices()}
    <form class="search" id="search-form" role="search">
      <span class="search-icon">${ICON.search}</span>
      <input id="q" type="search" enterkeyhint="search" placeholder="${placeholder}" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(ui.query)}" aria-label="${placeholder}">
      <span id="search-actions" class="search-actions">${searchActions()}</span>
    </form>
    <div id="results">${results()}</div>`;
}

const pastedUrl = () => (/\s/.test(ui.query.trim()) ? null : S.cleanUrl(ui.query));

function searchActions() {
  const pasted = pastedUrl();
  return `${ui.query ? `<button class="icon-btn small" type="button" data-action="clear-query" aria-label="Wyczyść">${ICON.close}</button>` : ''}
    ${pasted ? '<button class="btn primary" type="submit">Dodaj</button>' : navigator.clipboard?.readText && !ui.query ? '<button class="btn" type="button" data-action="paste">Wklej</button>' : ''}`;
}

function results() {
  const all = listItems();
  const counts = { unread: 0, read: 0, all: all.length };
  for (const i of all) counts[i.status] += 1;
  const scoped = listPrefs.status === 'all' ? all : all.filter((i) => i.status === listPrefs.status);
  const kinds = S.kindCounts(scoped);
  const tags = S.tagCounts(scoped);
  listPrefs.kinds = listPrefs.kinds.filter((k) => kinds.some(([x]) => x === k));
  if (listPrefs.tag && !tags.some(([t]) => t === listPrefs.tag)) listPrefs.tag = '';
  const items = S.filterItems(all, { query: ui.query, status: listPrefs.status, kinds: listPrefs.kinds, tag: listPrefs.tag });
  const pasted = pastedUrl();
  const known = pasted && S.findByUrl(doc, pasted);

  const tabs = STATUS_TABS.map(
    ([key, label]) =>
      `<button type="button" role="tab" aria-selected="${listPrefs.status === key}" data-action="status" data-status="${key}">${label} <span class="count">${counts[key]}</span></button>`,
  ).join('');

  const chip = (action, value, label, count, on) =>
    `<button type="button" class="chip${on ? ' on' : ''}" aria-pressed="${on}" data-action="${action}" data-value="${esc(value)}">${esc(label)} <span class="count">${count}</span></button>`;
  const kindChips = kinds.length > 1 || listPrefs.kinds.length ? kinds.map(([k, n]) => chip('kind', k, KIND_MANY[k], n, listPrefs.kinds.includes(k))).join('') : '';
  const tagChips = tags.map(([t, n]) => chip('tag', t, `#${t}`, n, listPrefs.tag === t)).join('');
  const filters = kindChips || tagChips ? `<div class="chips" aria-label="Filtry">${kindChips}${tagChips}</div>` : '';

  let body;
  if (items.length) body = `<ul class="items">${items.map(itemView).join('')}</ul>`;
  else if (!all.length) body = pasted ? '' : emptyHelp();
  else if (pasted) body = '';
  else body = `<p class="empty">Nic tu nie pasuje${ui.query || listPrefs.kinds.length || listPrefs.tag ? '. <button type="button" class="link" data-action="clear-filters">Pokaż wszystko</button>' : '.'}</p>`;

  const addHint = pasted
    ? `<p class="add-hint">${known ? 'Ten link już jest na liście. „Dodaj” przywróci go do przeczytania.' : SKIN ? 'To jest link. Naciśnij „Dodaj”, żeby zapisać go jako książkę.' : 'To jest link. Naciśnij „Dodaj”, żeby go zapisać.'}</p>`
    : '';
  // In Doczytania, while only books are shown.
  const onlyBooks = SKIN || (listPrefs.kinds.length === 1 && listPrefs.kinds[0] === 'book');
  const teaser = onlyBooks && all.some(isBook) && !ui.query
    ? `<button type="button" class="recs-teaser" data-action="recs">${ICON.spark}<span>Polecane: książki podobne do Twoich</span></button>`
    : '';
  return `${addHint}${booksBlock()}${teaser}<div class="tabs" role="tablist">${tabs}</div>${filters}${body}`;
}

// ---------- books from Open Library ----------
//
// What is typed in the search field goes to Open Library only when asked
// (a button), not with every key: searching the list stays on the device.

let bookSearch = null; // the AbortController of the search under way
const BOOK_TIMEOUT = 20000;

const typedBookQuery = () => (pastedUrl() ? '' : S.bookQuery(ui.query));

const languageNames = (() => {
  try {
    return new Intl.DisplayNames('pl', { type: 'language' });
  } catch {
    return null;
  }
})();
const langName = (code) => languageNames?.of(code) ?? code;
const collator = new Intl.Collator('pl');

function booksBlock() {
  const query = typedBookQuery();
  if (!query) return '';
  const b = ui.books?.query === query ? ui.books : null;
  if (!b) {
    return `<button type="button" class="book-search" data-action="book-search">${ICON.book}<span>Szukaj książki „${esc(query)}” w Open Library</span></button>`;
  }
  const head = `<div class="books-head"><h2>Książki z Open Library</h2><button type="button" class="icon-btn small" data-action="book-close" aria-label="Zamknij wyniki" title="Zamknij">${ICON.close}</button></div>`;
  const langs = prefs.bookLangs.length
    ? `<div class="chips book-langs" role="group" aria-label="Język wydania"><span class="chips-label">Język wydania:</span>${['', ...prefs.bookLangs]
        .map((code) => {
          const on = b.lang === code;
          return `<button type="button" class="chip${on ? ' on' : ''}" aria-pressed="${on}" data-action="book-lang" data-value="${code}">${code ? esc(langName(code)) : 'jak wpisano'}</button>`;
        })
        .join('')}</div>`
    : '';
  let body;
  if (b.state === 'loading') body = '<p class="book-state" role="status">Szukam w Open Library…</p>';
  else if (b.state !== 'done') {
    const why = b.state === 'offline' ? 'Brak połączenia z internetem.' : 'Open Library nie odpowiada.';
    body = `<p class="book-state" role="status">${why} <button type="button" class="link" data-action="book-search">Spróbuj jeszcze raz</button></p>`;
  } else if (!b.results.length) body = '<p class="book-state" role="status">Nic nie znaleziono.</p>';
  else body = `<ul class="items">${b.results.map(bookView).join('')}</ul>`;
  return `<section class="books" aria-label="Książki z Open Library">${head}${langs}${body}</section>`;
}

function bookView(book, index) {
  const onList = S.bookOnList(doc.items, book);
  const same = onList && S.urlKey(onList.url) === S.urlKey(book.url);
  const info = [esc(book.author), book.year ?? ''].filter(Boolean).join(' · ');
  const state = onList
    ? `<p class="item-state">${same ? 'Jest na liście' : `Na liście jest już „${esc(S.titleOf(onList))}”`}${onList.status === 'read' ? ' (przeczytana)' : ''}.</p>`
    : '';
  const cover = book.cover && !brokenCovers.has(book.cover)
    ? `<img class="item-cover" src="${esc(book.cover)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`
    : '';
  const add = same && onList.status === 'unread'
    ? ''
    : `<button type="button" class="btn small" data-action="book-add" aria-label="Dodaj „${esc(book.title)}”">Dodaj</button>`;
  return `<li class="item book${cover ? ' with-cover' : ''}" data-book="${index}">
    ${cover}
    <div class="item-body">
      <a class="item-title" href="${esc(book.url)}" target="_blank" rel="noopener noreferrer">${esc(book.title)}</a>
      ${info ? `<p class="item-info">${info}</p>` : ''}
      ${state}
    </div>
    ${add}
  </li>`;
}

async function searchBooks() {
  const query = typedBookQuery();
  const lang = prefs.bookLang;
  if (!S.bookSearchUrl(query)) return;
  bookSearch?.abort();
  const ctl = new AbortController();
  bookSearch = ctl;
  const timer = setTimeout(() => ctl.abort(), BOOK_TIMEOUT);
  ui.books = { query, lang, state: 'loading', results: [] };
  renderResults();
  // Without lang, Open Library shows the editions in the browser's language;
  // "*" leaves it the edition that best matches the words typed. A search in
  // a language needs that one too, for the works without an edition in it.
  const get = async (l) => {
    const res = await fetch(S.bookSearchUrl(query, { lang: l }), { signal: ctl.signal, headers: l ? {} : { 'Accept-Language': '*' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return S.parseBooks(await res.json(), l);
  };
  let next;
  try {
    const results = lang ? S.booksInLanguage(...(await Promise.all([get(lang), get('')]))) : await get('');
    next = { query, lang, state: 'done', results };
  } catch {
    next = { query, lang, state: navigator.onLine === false ? 'offline' : 'error', results: [] };
  } finally {
    clearTimeout(timer);
  }
  if (bookSearch !== ctl) return; // a newer search took its place
  bookSearch = null;
  ui.books = next;
  if (ui.view === 'list') renderResults();
}

// Several books can be added from one search: the field and the results stay.
function addBook(book) {
  const res = S.addBook(doc, book, Date.now());
  if (!res) return;
  rememberSubjects(res.item, book.subjects);
  persist();
  describeAdded(res.item.id);
  if (listPrefs.status === 'read') listPrefs.status = 'unread';
  listPrefs.kinds = [];
  listPrefs.tag = '';
  savePrefs();
  renderResults();
  toast(res.existed ? 'Ta książka już była. Jest znowu do przeczytania.' : `Zapisano „${book.title}”.`, 'Edytuj', () => openEdit(res.item.id));
}

// While typing in the search field only the results change, so the field
// (and the phone keyboard) stays as it is.
function renderResults() {
  const actions = document.getElementById('search-actions');
  const box = document.getElementById('results');
  if (!actions || !box) return render();
  actions.innerHTML = searchActions();
  box.innerHTML = results();
}

function itemView(item) {
  const kind = S.kindOf(item);
  const minutes = S.readingMinutes(item);
  const site = item.file ? 'Plik' : item.meta?.site || S.domainOf(item.url);
  const author = S.authorOf(item);
  // For a book the author says more than the site it came from.
  const rating = S.ratingOf(item);
  const starsHtml = rating ? `<span class="stars" role="img" aria-label="Ocena: ${rating} z 5">${S.stars(rating)}</span>` : '';
  const info = (
    SKIN
      ? [
          starsHtml,
          esc(author),
          esc(String(item.meta?.date ?? '').slice(0, 4)),
          item.status === 'read' && item.readAt ? `przeczytana ${esc(dateFmt.format(item.readAt))}` : '',
        ]
      : [starsHtml, esc(author), kind === 'book' && author ? '' : esc(site), KIND_ONE[kind], minutes ? `${minutes} min` : '', esc(ago(item.addedAt))]
  )
    .filter(Boolean)
    .join(' · ');
  const note = S.noteOf(item);
  const desc = S.descriptionOf(item);
  const read = item.status === 'read';
  const tags = item.tags.length
    ? `<div class="item-tags">${item.tags.map((t) => `<button type="button" class="tag" data-action="tag" data-value="${esc(t)}">#${esc(t)}</button>`).join('')}</div>`
    : '';
  const cover = item.meta?.cover && !brokenCovers.has(item.meta.cover)
    ? `<img class="item-cover" src="${esc(item.meta.cover)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`
    : '';
  return `<li class="item${read ? ' read' : ''}${cover ? ' with-cover' : ''}" data-id="${esc(item.id)}">
    <button type="button" class="check" data-action="toggle" aria-pressed="${read}" aria-label="${read ? 'Przywróć do przeczytania' : 'Oznacz jako przeczytane'}" title="${read ? 'Przywróć do przeczytania' : 'Przeczytane'}">${ICON.check}</button>
    ${cover}
    <div class="item-body">
      <a class="item-title" href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">${esc(S.titleOf(item))}</a>
      <p class="item-info">${info}</p>
      ${descHtml(item.id, desc)}
      ${note ? `<p class="item-note">${esc(note)}</p>` : ''}
      ${tags}
      ${textButton(item)}
    </div>
    <button type="button" class="icon-btn small edit" data-action="edit" aria-label="Edytuj" title="Edytuj">${ICON.edit}</button>
  </li>`;
}

// A description: two lines, all of it on a tap. Any one can be longer than
// two lines on a narrow screen (beside a cover, in a larger font), so each
// opens.
const openDescs = new Set();
function descHtml(id, desc) {
  if (!desc) return '';
  const open = openDescs.has(id);
  return `<button type="button" class="item-desc more${open ? ' open' : ''}" data-action="desc" aria-expanded="${open}"><span class="desc-text">${esc(desc)}</span></button>`;
}

// Book covers that did not load (offline, gone, or an empty pixel): not
// shown again until the app is opened anew.
const brokenCovers = new Set();
function dropCover(img) {
  brokenCovers.add(img.getAttribute('src'));
  img.closest('.item')?.classList.remove('with-cover');
  img.remove();
}
app.addEventListener('error', (e) => e.target.classList?.contains('item-cover') && dropCover(e.target), true);
app.addEventListener('load', (e) => e.target.classList?.contains('item-cover') && e.target.naturalWidth < 5 && dropCover(e.target), true);

// "Read" for a link with a text; for a sent file, where its text is.
function textButton(item) {
  if (S.textOf(item)) {
    return `<button type="button" class="btn small read-text" data-action="reader">${ICON.book} Czytaj</button>`;
  }
  if (!item.file) return '';
  if (pendingFiles.has(item.id)) return '<p class="item-state">Plik czeka na wysłanie do GitHuba.</p>';
  if (item.meta?.reflow?.error) return '<p class="item-state">Nie udało się przygotować tekstu.</p>';
  return '<p class="item-state">GitHub przygotowuje tekst…</p>';
}

function emptyHelp() {
  if (SKIN) {
    return `<div class="empty help">
    <p><strong>Półka jest pusta.</strong></p>
    <p>Wpisz w pole powyżej tytuł albo autora i naciśnij „Szukaj książki”. Książki z Doczytań (rodzaj „Książka”) są tu same.</p>
  </div>`;
  }
  return `<div class="empty help">
    <p><strong>Lista jest pusta.</strong></p>
    <p>Wklej link w pole powyżej albo udostępnij go z innej aplikacji. Sposoby dodawania na telefonie i komputerze są w <button type="button" class="link" data-action="settings">ustawieniach</button>.</p>
  </div>`;
}

// ---------- recommendations (Libreria) ----------
//
// Books like those on the list, from Open Library (see the recommendations
// section of store.js). Only on request: the titles and authors of the
// books go to Open Library when a button is pressed, then the strongest
// subjects and authors. The subjects of the books of the list and the last
// recommendations stay on this device. With the reader's own API key a
// language model (Mistral or Claude) can pick the books instead (llmRecs).

const SUBJECTS_KEY = 'doczytania:subjects';
const RECS_KEY = 'doczytania:recs';
const SUBJECTS_FRESH = 60 * 86400000; // looked up again after two months
const MAX_SUBJECT_ENTRIES = 800;
const LOOKUPS_AT_ONCE = 3;
let recsSearch = null; // the AbortController of the recommendations under way

// The language model (S.llmRequest): the provider, the reader's own API key
// and the model, on this device only, under a key of their own, like the
// GitHub token: never in the data, a backup or a sync.
const LLM_KEY = 'doczytania:llm';
const LLM_TIMEOUT = 180000;
let llm = S.parseLlmConfig(readJson(LLM_KEY));

function saveLlm() {
  try {
    if (llm) storage?.setItem(LLM_KEY, JSON.stringify(llm));
    else storage?.removeItem(LLM_KEY);
  } catch {
    // Without storage the key lasts until the page closes.
  }
}

// Who finds the recommendations now: the language model when chosen and
// set up, else Open Library ('').
const recsSource = () => (llm && prefs.recsSource === 'llm' ? 'llm' : '');
// The provider of the model set up: { name, model, keys, api }.
const llmWho = () => S.LLM_PROVIDERS[llm?.provider] ?? S.LLM_PROVIDERS.mistral;
function llmErrorText(kind) {
  const { name } = llmWho();
  const texts = {
    key: `${name} nie przyjmuje klucza API. Sprawdź go w ustawieniach.`,
    access: 'Ten klucz API nie ma dostępu do wybranego modelu.',
    credit: `Na koncie ${name} skończyły się środki.`,
    limit: `Limit zapytań do ${name}. Spróbuj za chwilę.`,
    busy: `${name} jest przeciążony. Spróbuj za chwilę.`,
    net: `${name} nie odpowiada.`,
    refusal: 'Model nie chciał odpowiedzieć.',
    long: 'Odpowiedź modelu się nie zmieściła.',
    format: 'Model odpowiedział w nieoczekiwanej postaci.',
    bad: `${name} nie przyjął zapytania.`,
  };
  return texts[kind] ?? texts.bad;
}
const llmModelName = (id) => S.LLM_MODELS.find((m) => m.id === id)?.name ?? id;
// A cost in dollars: cents, or tenths of a cent below one.
const usd = (x) => (x < 0.001 ? 'poniżej 0,001 $' : `ok. ${x.toFixed(x < 0.01 ? 3 : 2).replace('.', ',')} $`);

// A request to the provider's API (headers with the key, from store.js);
// errors carry kind (as from S.llmErrorKind, or 'net' without an answer)
// and the API's message.
async function llmFetch(url, { method = 'GET', headers = {}, body, signal } = {}) {
  const ctl = new AbortController();
  const stop = () => ctl.abort();
  signal?.addEventListener('abort', stop);
  const timer = setTimeout(stop, LLM_TIMEOUT);
  try {
    let res;
    try {
      res = await fetch(url, { method, signal: ctl.signal, headers, body: body ? JSON.stringify(body) : undefined });
    } catch (e) {
      if (signal?.aborted) throw e;
      throw Object.assign(new Error('no answer'), { kind: 'net' });
    }
    let json = null;
    try {
      json = await res.json();
    } catch {
      // Not JSON: the status tells.
    }
    if (!res.ok) {
      throw Object.assign(new Error(`HTTP ${res.status}`), { kind: S.llmErrorKind(res.status, json), detail: S.llmErrorMessage(json), status: res.status, answer: json });
    }
    return json;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
}

// The key is checked (listing the models costs nothing) before it is kept,
// and the model chosen must be on the account.
async function saveLlmKey(provider, keyInput, model) {
  const who = S.LLM_PROVIDERS[provider];
  const key = String(keyInput ?? '').trim();
  Object.assign(ui, { llmProvider: provider, llmKey: key, llmModel: model, llmError: '' });
  if (!who) return;
  if (!S.llmKeyLooksRight(key)) {
    ui.llmError = 'Wklej cały klucz API.';
    render();
    return;
  }
  ui.llmChecking = true;
  render();
  try {
    const check = S.llmKeyCheck(provider, key);
    const models = await llmFetch(check.url, { headers: check.headers });
    ui.llmChecking = false;
    if (!S.llmHasModel(models, model)) {
      ui.llmError = `Na tym koncie nie ma modelu ${llmModelName(model)}. Wybierz inny.`;
      render();
      return;
    }
    llm = S.parseLlmConfig({ provider, key, model });
    saveLlm();
    prefs.recsSource = 'llm';
    savePrefs();
    Object.assign(ui, { llmProvider: null, llmKey: null, llmModel: null });
    render();
    toast(`Klucz zapisany. Polecane książki dobiera teraz ${who.model}.`);
  } catch (e) {
    ui.llmChecking = false;
    ui.llmError =
      e?.kind === 'key'
        ? `${who.name} nie przyjmuje tego klucza. Sprawdź, czy wkleił się cały; nowy klucz może zacząć działać dopiero po kilku minutach.`
        : navigator.onLine === false
          ? 'Brak połączenia z internetem.'
          : `Nie mogę sprawdzić klucza: ${who.name} nie odpowiada.`;
    render();
  }
}

// A model chosen after the key was saved must be on the account too (a
// model in preview may not be); if not, the one before comes back.
async function checkLlmModel(before) {
  const { provider, key, model } = llm ?? {};
  if (!model || model === before) return;
  let models;
  try {
    const check = S.llmKeyCheck(provider, key);
    models = await llmFetch(check.url, { headers: check.headers });
  } catch {
    return; // the search will tell
  }
  if (S.llmHasModel(models, model) || llm?.model !== model) return;
  llm = S.parseLlmConfig({ ...llm, model: before });
  saveLlm();
  render();
  toast(`Na tym koncie nie ma modelu ${llmModelName(model)}.`);
}

function writeSubjects(all) {
  const kept = Object.entries(all)
    .filter(([, v]) => v && Number.isFinite(v.at) && Array.isArray(v.subjects))
    .sort((a, b) => b[1].at - a[1].at)
    .slice(0, MAX_SUBJECT_ENTRIES);
  try {
    storage?.setItem(SUBJECTS_KEY, JSON.stringify(Object.fromEntries(kept)));
  } catch {
    // Looked up again next time.
  }
}

// A book added from a search in Open Library comes with its subjects.
function rememberSubjects(item, subjects) {
  if (!item || !Array.isArray(subjects) || !subjects.length) return;
  writeSubjects({ ...readJson(SUBJECTS_KEY), [S.subjectKey(item)]: { at: Date.now(), subjects: subjects.slice(0, 40) } });
}

// The books recommendations come from, as chosen; a tag no book has any
// more counts as none.
function recsFrom() {
  const { date, days, tag, rating } = prefs.recsFrom;
  const known = tag && doc.items.some((i) => isBook(i) && i.tags.includes(tag));
  return { date, days: date ? days : 0, tag: known ? tag : '', rating };
}
const PERIOD_TEXT = {
  7: 'w ostatnim tygodniu',
  14: 'w ostatnich 2 tygodniach',
  30: 'w ostatnim miesiącu',
  60: 'w ostatnich 2 miesiącach',
  90: 'w ostatnich 3 miesiącach',
  180: 'w ostatnich 6 miesiącach',
  365: 'w ostatnim roku',
  730: 'w ostatnich 2 latach',
  1825: 'w ostatnich 5 latach',
  0: 'kiedykolwiek',
};
const periodLabel = (date, days) => `${date === 'read' ? 'Przeczytane' : 'Dodane'} ${PERIOD_TEXT[days]}`;
const matchText = (n) => (n ? `Pasuje: ${countText(n, 'book')}.` : '');
const recsPool = () => S.recommendationBooks(doc.items, recsFrom(), Date.now());
// Which filter recommendations were found with: none for one book.
const recsKey = (seedId) => (seedId ? '' : Object.values(recsFrom()).join('|'));

function setRecsFrom(patch) {
  Object.assign(prefs.recsFrom, patch);
  savePrefs();
  refreshRecs();
}

// After the books, language or source change: Open Library looks again at
// once when it was asked before; the language model, which costs, only when
// asked, so its last answer for these books shows, if any.
function refreshRecs() {
  if (recsSource() === 'llm' || ui.recs?.source === 'llm') {
    dropRecsSearch();
    ui.recs = savedRecs(ui.recsSeed);
    render();
  } else if (ui.recs && (ui.recsSeed || recsPool().length)) findRecs();
  else render();
}

// Stops looking for what is no longer shown: Open Library at once; an
// answer of the language model, paid for, is still kept (findRecs).
function dropRecsSearch() {
  if (recsSearch && ui.recs?.source !== 'llm') recsSearch.abort();
  recsSearch = null;
}

// The last recommendations found, when for the same book (or the same
// books), language and source; else null.
function savedRecs(seedId) {
  const saved = readJson(RECS_KEY);
  const same =
    Array.isArray(saved.results) &&
    (saved.seedId ?? null) === seedId &&
    (saved.lang ?? '') === prefs.recsLang &&
    (saved.from ?? '') === recsKey(seedId) &&
    (saved.source ?? '') === recsSource();
  return same ? { ...saved, state: 'done' } : null;
}

// The recommendations view; the last ones found for the same book (or the
// same books) and language show at once. start: look for them right away.
function showRecs(seedId, { replace = false, start = false } = {}) {
  if (ui.view === 'list') ui.listScroll = window.scrollY;
  ui.view = 'recs';
  ui.recsSeed = seedId;
  // A search for other books than these stops.
  if (recsSearch && ui.recs?.seedId !== seedId) dropRecsSearch();
  if (!recsSearch) ui.recs = savedRecs(seedId);
  if (replace || history.state?.screen === 'edit') replaceNav('recs');
  else if (history.state?.screen !== 'recs') pushNav('recs');
  render();
  window.scrollTo(0, 0);
  if (start && !ui.recs) findRecs();
}

// null when Open Library has no such thing (404) and missing is true.
async function getJson(url, signal, anyLanguage, missing = false) {
  const ctl = new AbortController();
  const stop = () => ctl.abort();
  signal.addEventListener('abort', stop);
  const timer = setTimeout(stop, BOOK_TIMEOUT);
  try {
    // As in searchBooks: "*" leaves Open Library the edition that matches.
    const res = await fetch(url, { signal: ctl.signal, headers: anyLanguage ? { 'Accept-Language': '*' } : {} });
    if (missing && res.status === 404) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
  }
}

// run(x) for each of list, at most size at a time.
async function inPool(list, size, run) {
  let next = 0;
  const worker = async () => {
    while (next < list.length) await run(list[next++]);
  };
  await Promise.all(Array.from({ length: Math.min(size, list.length) }, worker));
}

// ---------- descriptions of books ----------
//
// From Open Library (see store.js): the description of a book just added
// from it, and those of the books of the list without one when asked in
// the settings (their titles, authors and ISBNs go to Open Library only
// then). Books Open Library has no description of are kept on this device
// for a while (NODESC_KEY), so asking again goes on with the others.

const NODESC_KEY = 'doczytania:nodesc'; // { id: when checked }
const NODESC_FRESH = 90 * 86400000; // checked again after three months
const WORKS_TRIED = 3; // works of the same title and author
let describing = null; // { done, total, found, none, failed, stop } while the books of the list are described
let descriptionsResult = null; // the same when it is over

// The description of a book in Open Library: of its work, else of the
// edition with its ISBN (when its title is the book's) or that edition's
// work, else of a work of the same
// title and author ('' when none has one). Throws when Open Library does
// not answer.
async function fetchDescription(item, signal) {
  const tried = new Set();
  const ofWork = async (url) => {
    if (!url || tried.has(url)) return '';
    tried.add(url);
    return S.parseWorkDescription(await getJson(url, signal, true, true));
  };
  let text = await ofWork(S.workJsonUrl(item));
  const isbn = !text && S.isbnJsonUrl(item);
  if (isbn) {
    const edition = await getJson(isbn, signal, true, true);
    if (edition && S.sameTitle(edition.title, S.titleOf(item))) {
      text = (await ofWork(S.editionWorkUrl(edition))) || S.parseWorkDescription(edition);
    }
  }
  const search = !text && S.subjectLookupUrl(item);
  if (search) {
    for (const work of S.findWorks(await getJson(search, signal, true), item).slice(0, WORKS_TRIED)) {
      text = await ofWork(S.workJsonUrl(work));
      if (text) break;
    }
  }
  return text;
}

// The description of a book just added, in the background. Open Library is
// sometimes slow or does not answer: asked again later while the app is
// open (and when it is online again). Without a description there the data
// repository's Action looks for one on Goodreads, by the book's ISBN.
const DESCRIBE_AGAIN = [60000, 300000];
async function describeAdded(id, tries = 0) {
  const item = doc.items.find((i) => i.id === id);
  if (!item || !S.describable(item)) return;
  if (navigator.onLine === false) {
    window.addEventListener('online', () => describeAdded(id, tries), { once: true });
    return;
  }
  try {
    const text = await fetchDescription(item, new AbortController().signal);
    if (S.setDescription(doc, id, text, Date.now())) {
      persist();
      if (ui.view === 'list' && !ui.editId) renderResults();
    }
  } catch {
    if (tries < DESCRIBE_AGAIN.length) setTimeout(() => describeAdded(id, tries + 1), DESCRIBE_AGAIN[tries]);
  }
}

// The books checked lately without a description found: id → when.
function checkedWithout() {
  const since = Date.now() - NODESC_FRESH;
  return new Map(Object.entries(readJson(NODESC_KEY)).filter(([, at]) => Number.isFinite(at) && at > since));
}

// Books without a description, and those of them not checked lately.
function undescribed() {
  const books = doc.items.filter(S.describable);
  const checked = checkedWithout();
  return { books, unchecked: books.filter((i) => !checked.has(i.id)) };
}

// The descriptions of the books of the list that have none and were not
// checked lately. A few at a time; saved on the device every 20, so a stop
// (or a closed app) keeps what was found and asking again goes on, but
// synced once at the end: the whole list would go up every few seconds.
async function describeBooks() {
  if (describing) return;
  const books = undescribed().unchecked;
  const ctl = new AbortController();
  describing = { done: 0, total: books.length, found: 0, none: 0, failed: 0, stop: () => ctl.abort() };
  descriptionsResult = null;
  render();
  const checked = checkedWithout();
  let unsaved = 0;
  const save = () => {
    unsaved = 0;
    if (!S.saveDoc(storage, doc)) saveFailed = true;
    try {
      storage?.setItem(NODESC_KEY, JSON.stringify(Object.fromEntries(checked)));
    } catch {
      // Checked again next time.
    }
  };
  await inPool(books, LOOKUPS_AT_ONCE, async (item) => {
    if (ctl.signal.aborted) return;
    try {
      const text = await fetchDescription(item, ctl.signal);
      if (S.setDescription(doc, item.id, text, Date.now())) describing.found += 1;
      else {
        describing.none += 1;
        checked.set(item.id, Date.now());
      }
      unsaved += 1;
    } catch {
      if (ctl.signal.aborted) return;
      describing.failed += 1;
    }
    describing.done += 1;
    if (unsaved >= 20) save();
    if (ui.view === 'settings') renderDescribing();
  });
  save();
  persist();
  descriptionsResult = { ...describing, stopped: ctl.signal.aborted };
  describing = null;
  if (ui.view === 'settings') render();
}

// Descriptions missing from books of the list, under the languages: only
// when there are such books, or while they are looked up, or after.
function describingHtml() {
  if (describing) {
    const d = describing;
    return `<div class="row describe-row"><span role="status">Pobieram opisy… ${d.done} z ${d.total}${d.found ? `, pobrane: ${d.found}` : ''}</span>
      <button class="btn small" type="button" data-action="stop-describing">Zatrzymaj</button></div>`;
  }
  const r = descriptionsResult;
  const result = r
    ? `<p class="field-note" role="status">${[`${r.stopped ? 'Zatrzymane. ' : ''}Pobrane opisy: ${r.found}`, r.none ? `Open Library nie ma opisu: ${r.none}` : '', r.failed ? `bez odpowiedzi: ${r.failed}` : ''].filter(Boolean).join('; ')}.</p>`
    : '';
  const { books, unchecked } = undescribed();
  if (!books.length) return result;
  const checked = books.length - unchecked.length;
  const summary = `Bez opisu: ${books.length} ${plural(books.length, 'książka', 'książki', 'książek')}${checked ? `, w tym ${checked} bez opisu w Open Library` : ''}`;
  if (!unchecked.length) return `${result}<p class="field-note">${summary}.</p>`;
  return `${result}<div class="row describe-row"><span>${summary}</span>
      <button class="btn small" type="button" data-action="describe-books">Pobierz${checked ? ` (${unchecked.length})` : ''}</button></div>
    <p class="field-note">Z Open Library; trafią tam ich tytuły, autorzy i ISBN.</p>`;
}

// Only the progress changes, so the rest of the settings stays as it is.
function renderDescribing() {
  const box = document.getElementById('describing');
  if (box) box.innerHTML = describingHtml();
  else render();
}

async function findRecs() {
  const seedId = ui.recsSeed;
  const lang = prefs.recsLang;
  const from = recsKey(seedId);
  const source = recsSource();
  // Asked again, the language model hears what it recommended before.
  const before = source && ui.recs?.source === source && ui.recs.seedId === seedId ? (ui.recs.results ?? []).map((r) => r.book.title) : [];
  recsSearch?.abort();
  const ctl = new AbortController();
  recsSearch = ctl;
  const set = (patch) => {
    if (recsSearch !== ctl) return;
    ui.recs = { ...ui.recs, ...patch };
    if (ui.view === 'recs') render();
  };
  const progress = source ? `${llmWho().model} dobiera książki… To może chwilę potrwać.` : 'Sprawdzam, o czym są Twoje książki…';
  ui.recs = { seedId, lang, from, source, state: 'loading', progress, results: [] };
  render();
  try {
    const search = { seedId, lang, signal: ctl.signal, set, before };
    const found = source ? await llmRecs(search) : await openLibraryRecs(search);
    if (found.state) return set(found);
    Object.assign(found, { seedId, lang, from, source, at: Date.now() });
    try {
      storage?.setItem(RECS_KEY, JSON.stringify(found));
    } catch {
      // Shown now, not kept.
    }
    set({ ...found, state: 'done', progress: '' });
  } catch (e) {
    if (navigator.onLine === false) set({ state: 'offline', progress: '' });
    else if (e?.kind) set({ state: 'llm-error', kind: e.kind, detail: e.detail ?? '', progress: '' });
    else set({ state: 'error', progress: '' });
  } finally {
    if (recsSearch === ctl) recsSearch = null;
  }
}

// Books like those on the list by their subjects in Open Library: { results,
// known, asked }, or { state } when there is nothing to go by.
async function openLibraryRecs({ seedId, lang, signal, set }) {
  const pool = seedId ? doc.items : recsPool();
  const seeds = S.recommendationSeeds(pool, { seedId });
  if (!seeds.length) return { state: 'none' };
  // The subjects of the books, looked up once in a while.
  const subjects = readJson(SUBJECTS_KEY);
  const now = Date.now();
  const missing = seeds.filter((i) => !(now - (subjects[S.subjectKey(i)]?.at ?? 0) < SUBJECTS_FRESH));
  let done = 0;
  await inPool(missing, LOOKUPS_AT_ONCE, async (item) => {
    const url = S.subjectLookupUrl(item);
    try {
      const found = url ? S.parseSubjectLookup(await getJson(url, signal, true), item) : [];
      subjects[S.subjectKey(item)] = { at: Date.now(), subjects: found.slice(0, 40) };
    } catch (e) {
      if (signal.aborted) throw e;
      // Not known this time; tried again next time.
    }
    done += 1;
    set({ progress: `Sprawdzam, o czym są Twoje książki… ${done} z ${missing.length}` });
  });
  writeSubjects(subjects);
  if (!seeds.some((i) => S.subjectKey(i) in subjects)) throw new Error('no answers');
  const subjectsOf = (i) => subjects[S.subjectKey(i)]?.subjects ?? null;
  // Books like one: that book alone, its author too.
  const profile = seedId ? S.tasteProfile(seeds, subjectsOf, () => 2) : S.tasteProfile(pool, subjectsOf);
  const queries = S.recommendationQueries(profile);
  if (!queries.length) return { state: 'unknown' };
  set({ progress: 'Szukam podobnych książek…' });
  const results = (
    await Promise.all(
      queries.map(async (query) => {
        try {
          return { query, books: S.parseBooks(await getJson(S.recommendationUrl(query, { lang }), signal, !lang), lang) };
        } catch (e) {
          if (signal.aborted) throw e;
          return null;
        }
      }),
    )
  ).filter(Boolean);
  if (!results.length) throw new Error('no answers');
  const ranked = S.rankRecommendations(results, profile, doc.items, doc.dismissed, { onlyLanguage: Boolean(lang) });
  // How many of the books looked up Open Library knows the subjects of.
  const known = seeds.filter((i) => subjects[S.subjectKey(i)]?.subjects?.length).length;
  return { results: ranked, known, asked: seeds.length };
}

// Books picked by the language model, each then found in Open Library, so
// that only real books with a page show, as editions in the language
// chosen: { results, model, cost, asked, onList, unknown }, or { state }.
async function llmRecs({ seedId, lang, signal, set, before }) {
  const books = S.llmBooks(seedId ? doc.items : recsPool(), { seedId });
  if (!books.length) return { state: 'private' };
  const request = S.llmRequest(books, { model: llm.model, key: llm.key, lang, seed: Boolean(seedId), exclude: before });
  const started = Date.now();
  const log = { at: started, app: VERSION, model: llm.model, lang, seed: Boolean(seedId), request };
  let json;
  try {
    try {
      json = await llmFetch(request.url, { method: 'POST', headers: request.headers, body: request.body, signal });
    } catch (e) {
      // A model that takes no reasoning_effort: once more without it.
      if (e.kind !== 'bad' || !('reasoning_effort' in request.body)) throw e;
      const { reasoning_effort: _, ...body } = request.body;
      request.body = body;
      log.retried = { status: e.status ?? null, answer: e.answer ?? null };
      json = await llmFetch(request.url, { method: 'POST', headers: request.headers, body, signal });
    }
  } catch (e) {
    if (!signal.aborted) keepLlmLog({ ...log, answer: e.answer ?? null, error: { kind: e.kind ?? 'net', status: e.status ?? null }, took: [Date.now() - started, 0] });
    throw e;
  }
  const answered = Date.now();
  log.answer = json;
  const answer = S.parseLlmAnswer(json, books, llm.model);
  if (answer.error) {
    keepLlmLog({ ...log, error: { kind: answer.error }, took: [answered - started, 0] });
    throw Object.assign(new Error(answer.error), { kind: answer.error });
  }
  // What became of each book named, for the record.
  const fate = answer.recs.map((rec) => ({ title: rec.title, author: rec.author, outcome: 'onList', found: null }));
  // Books the model named under the title they have on the list need no
  // looking up.
  const recs = answer.recs.map((rec, n) => [rec, n]).filter(([rec]) => !S.bookOnList(doc.items, { url: '', title: rec.title, author: rec.author }));
  const found = [];
  let done = 0;
  let failed = 0;
  let unknown = 0;
  let onList = answer.recs.length - recs.length;
  // The books found so far, in the model's order, each once.
  const shown = () => {
    const seen = new Set();
    return found.filter((r) => r && !seen.has(r.book.url) && seen.add(r.book.url));
  };
  set({ progress: `Sprawdzam polecone książki w Open Library… 0 z ${recs.length}` });
  await inPool(recs, LOOKUPS_AT_ONCE, async ([rec, n]) => {
    const url = S.bookLookupUrl(rec, { lang });
    try {
      const book = url ? S.matchBook(S.parseBooks(await getJson(url, signal, !lang), lang), rec) : null;
      if (book) fate[n].found = { url: book.url, title: book.title, author: book.author };
      if (!book) {
        unknown += 1;
        fate[n].outcome = 'unknown';
      } else if (S.bookOnList(doc.items, book) || S.isDismissed(doc, book.url)) onList += 1;
      else {
        found[n] = { book, because: rec.because, why: rec.why, topics: [], sameAuthor: false };
        fate[n].outcome = 'shown';
      }
    } catch (e) {
      if (signal.aborted) throw e;
      failed += 1;
      fate[n].outcome = 'failed';
      fate[n].error = e.name === 'AbortError' ? 'timeout' : String(e.message ?? e).slice(0, 200);
    }
    done += 1;
    // Shown as they come.
    set({ progress: `Sprawdzam polecone książki w Open Library… ${done} z ${recs.length}`, results: shown() });
  });
  const took = [answered - started, Date.now() - answered];
  keepLlmLog({ ...log, took, books: fate });
  if (recs.length && failed === recs.length) throw new Error('no answers');
  return {
    results: shown(),
    model: answer.model,
    cost: answer.cost,
    cut: answer.cut,
    asked: answer.recs.length,
    onList,
    unknown: unknown + failed,
    took,
  };
}

// The record of a request to the language model goes to the data
// repository, <person>/doczytania-llm/, when sync is on; without its key
// (S.llmLogEntry). A record only: a failure is not reported.
function keepLlmLog(fields) {
  const config = syncConfig;
  if (!config) return;
  const entry = S.llmLogEntry(fields);
  const bytes = new TextEncoder().encode(`${JSON.stringify(entry, null, 1)}\n`);
  remoteFor(config)
    .putFile(llmLogPath(config.person, fields.at), bytes, `Doczytania: ${S.llmModel(fields.model).name}`)
    .catch(() => {});
}

function recsView() {
  const r = ui.recs;
  const seed = ui.recsSeed ? doc.items.find((i) => i.id === ui.recsSeed) : null;
  const source = recsSource();
  const all = `<button type="button" class="link" data-action="recs-all">${SKIN ? 'Polecane do całej półki' : 'Polecane do wszystkich książek'}</button>`;
  let intro;
  if (source) {
    intro = seed
      ? `<p class="recs-intro">Książki, które ${llmWho().model} uważa za podobne do „${esc(S.titleOf(seed))}”. ${all}</p>`
      : `<p class="recs-intro">Książki, które ${llmWho().model} dobiera do Twoich: przede wszystkim do tych, które oceniasz najwyżej. Niska ocena odsuwa podobne książki.</p>`;
  } else {
    intro = seed
      ? `<p class="recs-intro">Książki podobne do „${esc(S.titleOf(seed))}”: o tym samym i tego samego autora. ${all}</p>`
      : '<p class="recs-intro">Książki podobne do Twoich: o tym samym co te, które oceniasz najwyżej, i tych samych autorów. Niska ocena odsuwa podobne książki.</p>';
  }
  // Who looks for them, when the language model is set up.
  const sources = llm
    ? `<div class="chips recs-source" role="group" aria-label="Kto szuka"><span class="chips-label">Szuka:</span>${[
        ['', 'Open Library'],
        ['llm', llmWho().model],
      ]
        .map(([v, label]) => {
          const on = source === v;
          return `<button type="button" class="chip${on ? ' on' : ''}" aria-pressed="${on}" data-action="recs-source" data-value="${v}">${label}</button>`;
        })
        .join('')}</div>`
    : '';
  const langs = prefs.bookLangs.length
    ? `<div class="chips book-langs" role="group" aria-label="Język wydania"><span class="chips-label">Wydane:</span>${['', ...prefs.bookLangs]
        .map((code) => {
          const on = prefs.recsLang === code;
          return `<button type="button" class="chip${on ? ' on' : ''}" aria-pressed="${on}" data-action="recs-lang" data-value="${code}">${code ? esc(langName(code)) : 'w dowolnym języku'}</button>`;
        })
        .join('')}</div>`
    : '';
  // Which books: added or read lately, with a rating, with a tag.
  let filters = '';
  let pool = null;
  if (!seed && doc.items.some(isBook)) {
    const f = recsFrom();
    pool = recsPool();
    const select = (name, label, options, value) =>
      `<select id="recs-${name}" data-recs="${name}" aria-label="${label}">${options
        .map(([v, l]) => `<option value="${esc(String(v))}"${String(v) === String(value) ? ' selected' : ''}>${esc(l)}</option>`)
        .join('')}</select>`;
    const ratings = [[0, 'z dowolną oceną'], [5, 'ocenionych na 5'], [4, 'ocenionych na 4–5'], [3, 'ocenionych na 3–5']];
    const tags = S.tagCounts(doc.items.filter(isBook));
    filters = `<div class="recs-filter" role="group" aria-label="Z których książek polecać">
        <span class="chips-label">Z książek:</span>
        ${select('date', 'Które', [['', 'wszystkich'], ['added', 'dodanych'], ['read', 'przeczytanych']], f.date)}
        ${select('rating', 'Ocena', ratings, f.rating)}
        ${tags.length ? select('tag', 'Tag', [['', 'z dowolnym tagiem'], ...tags.map(([t]) => [t, `#${t}`])], f.tag) : ''}
      </div>
      ${
        f.date
          ? `<div class="recs-period">
        <label for="recs-days">${periodLabel(f.date, f.days)}</label>
        <input type="range" id="recs-days" data-recs="days" min="0" max="${S.REC_PERIODS.length - 1}" step="1" value="${S.REC_PERIODS.indexOf(f.days)}" aria-valuetext="${PERIOD_TEXT[f.days]}">
      </div>`
          : ''
      }
      ${f.date || f.tag || f.rating ? `<p class="field-note recs-count" aria-live="polite">${matchText(pool.length)}</p>` : ''}`;
  }
  const find = (label, primary = false) => `<button class="btn${primary ? ' primary' : ''}" type="button" data-action="recs-find">${ICON.spark} ${label}</button>`;
  let body;
  if (!doc.items.some(isBook)) {
    body = `<p class="empty">Na ${SKIN ? 'półce' : 'liście'} nie ma jeszcze książek. Dodaj kilka i oceń te przeczytane, a ${APP_NAME} ${SKIN ? 'poleci' : 'polecą'} podobne.</p>`;
  } else if (pool && !pool.length) {
    body = `<p class="book-state" role="status">Żadna książka nie pasuje. <button type="button" class="link" data-action="recs-from-all">Wszystkie książki</button></p>`;
  } else if (!r) {
    const note = source
      ? `${seed ? 'Tytuł, autor i ocena tej książki trafią' : 'Tytuły, autorzy, oceny i stan wybranych książek (bez notatek i bez książek z tagiem #prywatne) trafią'} do ${esc(llmModelName(llm.model))} (${esc(llmWho().name)}) dopiero po naciśnięciu przycisku, a polecone książki potem do Open Library.`
      : 'Tytuły i autorzy Twoich książek trafią do Open Library dopiero po naciśnięciu przycisku.';
    body = `<div class="row">${find('Znajdź książki dla mnie', true)}</div>
      <p class="field-note">${note}</p>`;
  } else if (r.state === 'loading') {
    // Books from the language model show while the rest are looked up.
    const shown = (r.results ?? []).map((rec, index) => [rec, index]).filter(([rec]) => !S.isDismissed(doc, rec.book.url));
    body = `<p class="book-state" role="status">${esc(r.progress)}</p>${
      shown.length ? `<ul class="items recs">${shown.map(([rec, index]) => recView(rec, index, !seed)).join('')}</ul>` : ''
    }`;
  } else if (r.state === 'llm-error') {
    const fix = ['key', 'access', 'credit'].includes(r.kind)
      ? '<button type="button" class="link" data-action="settings">Ustawienia</button>'
      : '<button type="button" class="link" data-action="recs-find">Spróbuj jeszcze raz</button>';
    const detail = r.kind === 'bad' && r.detail ? ` (${esc(r.detail)})` : '';
    body = `<p class="book-state" role="status">${esc(llmErrorText(r.kind))}${detail} ${fix}</p>`;
  } else if (r.state === 'private') {
    body = `<p class="book-state" role="status">Wybrane książki mają tag #prywatne, więc nie trafią do modelu językowego.</p>`;
  } else if (r.state === 'error' || r.state === 'offline') {
    const why = r.state === 'offline' ? 'Brak połączenia z internetem.' : 'Open Library nie odpowiada.';
    body = `<p class="book-state" role="status">${why} <button type="button" class="link" data-action="recs-find">Spróbuj jeszcze raz</button></p>`;
  } else if (r.state === 'none') {
    body = `<p class="book-state" role="status">${pool?.length < doc.items.filter(isBook).length ? 'Wybrane książki mają' : 'Twoje książki mają'} niskie oceny, więc nie ma z czego polecać.</p>`;
  } else if (r.state === 'unknown') {
    body = `<p class="book-state" role="status">Open Library nie zna tematów ${seed ? 'tej książki' : 'Twoich książek'}, więc nie ma z czego polecać.</p>`;
  } else {
    const shown = r.results.map((rec, index) => [rec, index]).filter(([rec]) => !S.isDismissed(doc, rec.book.url));
    body = `${shown.length ? `<ul class="items recs">${shown.map(([rec, index]) => recView(rec, index, !seed)).join('')}</ul>` : '<p class="book-state">Nic nowego tym razem.</p>'}
      <div class="row recs-more">${find('Szukaj innych')}</div>
      <p class="field-note">${r.source ? llmNote(r) : `Z Open Library, ${esc(ago(r.at))}.${
        !seed && r.asked > 1 ? ` Open Library zna tematy ${r.known} z ${r.asked} sprawdzonych książek.` : ''
      } Każde szukanie losuje część tematów, więc daje trochę inne książki.`}</p>`;
  }
  return `<header class="bar">
      <button class="icon-btn" type="button" data-action="back" aria-label="Wróć" title="Wróć">${ICON.back}</button>
      <h1>Polecane</h1>
      <span class="bar-spacer"></span>
    </header>
    ${intro}
    ${sources}
    ${filters}
    ${langs}
    ${body}`;
}

// The provider of a model (by its id, else the one set up).
const llmProviderOf = (id) => S.LLM_PROVIDERS[S.LLM_MODELS.find((m) => m.id === id)?.provider] ?? llmWho();

// Under the books from the language model: which model, when, at what cost,
// and what of its answer is not shown.
function llmNote(r) {
  const cost = Number.isFinite(r.cost) ? `, koszt ${usd(r.cost)}` : '';
  const seconds = (ms) => `${Math.max(1, Math.round(ms / 1000))} s`;
  const took = Array.isArray(r.took) ? ` (model ${seconds(r.took[0])}, Open Library ${seconds(r.took[1])})` : '';
  const left = [
    r.onList ? `${SKIN ? 'na półce' : 'na liście'} albo odrzucone: ${r.onList}` : '',
    r.unknown ? `nieznalezione w Open Library${r.lang ? ' w tym języku' : ''}: ${r.unknown}` : '',
  ].filter(Boolean);
  const cut = r.cut ? ' Odpowiedź modelu była ucięta: są książki, które zdążył opisać.' : '';
  return `${esc(llmModelName(r.model))}, ${esc(ago(r.at))}${took}${cost}. ${llmProviderOf(r.model).model} polecił ${r.asked} ${plural(r.asked, 'książkę', 'książki', 'książek')}${left.length ? `; ${left.join('; ')}` : ''}.${cut} „Szukaj innych” pomija to, co już polecił.`;
}

// A title without its subtitle, at most about 50 characters.
function shortTitle(title) {
  const t = title.split(/\s*[:;]\s|\s[([]/)[0].trim() || title;
  return t.length > 50 ? `${t.slice(0, 49).trimEnd()}…` : t;
}

function recView(rec, index, withBooks) {
  const { book } = rec;
  const onList = S.bookOnList(doc.items, book);
  const info = [esc(book.author), book.year ?? ''].filter(Boolean).join(' · ');
  const like = withBooks
    ? rec.because
        .map((id) => doc.items.find((i) => i.id === id))
        .filter(Boolean)
        .map((i) => `„${esc(shortTitle(S.titleOf(i)))}”`)
    : [];
  const why = [
    like.length ? `Jak ${like.join(' i ')}` : '',
    rec.sameAuthor ? 'ten sam autor' : '',
    rec.topics.length ? rec.topics.map(esc).join(', ') : '',
  ].filter(Boolean);
  const cover = book.cover && !brokenCovers.has(book.cover)
    ? `<img class="item-cover" src="${esc(book.cover)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`
    : '';
  const actions = onList
    ? `<p class="item-state">Jest na ${SKIN ? 'półce' : 'liście'}${onList.status === 'read' ? ' (przeczytana)' : ''}.</p>`
    : `<div class="rec-actions">
        <button type="button" class="btn small primary" data-action="rec-add">Chcę przeczytać</button>
        <button type="button" class="btn small" data-action="rec-read">Przeczytana</button>
      </div>`;
  const dismiss = onList
    ? ''
    : `<button type="button" class="icon-btn small rec-dismiss" data-action="rec-dismiss" aria-label="Nie dla mnie: „${esc(book.title)}”" title="Nie dla mnie">${ICON.close}</button>`;
  return `<li class="item rec${cover ? ' with-cover' : ''}" data-rec="${index}">
    ${cover}
    <div class="item-body">
      <a class="item-title" href="${esc(book.url)}" target="_blank" rel="noopener noreferrer">${esc(book.title)}</a>
      ${info ? `<p class="item-info">${info}</p>` : ''}
      ${why.length ? `<p class="rec-why">${why.join(' · ')}</p>` : ''}
      ${rec.why ? `<p class="rec-note">${esc(rec.why)}</p>` : ''}
    </div>
    ${dismiss}
    ${actions}
  </li>`;
}

// A recommended book goes on the list, to read or read (then rated at once).
function addRecommended(index, read) {
  const book = ui.recs?.results?.[index]?.book;
  if (!book) return;
  const now = Date.now();
  const res = S.addBook(doc, book, now);
  if (!res) return;
  rememberSubjects(res.item, book.subjects);
  if (read) S.updateItem(doc, res.item.id, { status: 'read' }, now);
  persist();
  describeAdded(res.item.id);
  if (read) openEdit(res.item.id, 'Przeczytana. Jak ją oceniasz?');
  else {
    render();
    toast(`Zapisano „${book.title}”.`, 'Edytuj', () => openEdit(res.item.id));
  }
}

// ---------- edit sheet ----------

function renderSheet() {
  const item = ui.editId && doc.items.find((i) => i.id === ui.editId);
  if (!item) {
    if (sheet.open) sheet.close();
    sheet.dataset.id = '';
    ui.editId = null;
    return;
  }
  if (sheet.open && sheet.dataset.id === item.id) return; // keep what is being typed
  sheet.dataset.id = item.id;
  const guessed = S.guessKind(item.url, item.meta);
  const kinds = [`<option value="">Automatycznie (${KIND_ONE[guessed]})</option>`]
    .concat(S.KINDS.map((k) => `<option value="${k}"${item.kind === k ? ' selected' : ''}>${KIND_ONE[k]}</option>`))
    .join('');
  const known = S.tagCounts(doc.items).map(([t]) => t);
  const suggestions = known.length
    ? `<div class="chips tag-suggest" aria-label="Twoje tagi">${known
        .slice(0, 40)
        .map((t) => `<button type="button" class="chip${item.tags.includes(t) ? ' on' : ''}" data-action="sheet-tag" data-value="${esc(t)}">#${esc(t)}</button>`)
        .join('')}</div>`
    : '';
  const meta = item.meta;
  const waitingText = S.waitingForText(item) && syncConfig;
  // Libreria: a book from Open Library has nothing to say about its page.
  const page = SKIN && meta && !meta.error
    ? ''
    : meta
    ? meta.error
      ? `<p class="field-note">Nie udało się pobrać opisu strony (${esc(meta.error)}).</p>`
      : `<p class="field-note">${item.file ? 'Opis pliku' : 'Opis strony'} pobrany ${esc(ago(meta.fetchedAt))}${meta.title && meta.title !== item.title ? `: „${esc(meta.title)}”` : ''}.</p>`
    : syncConfig
      ? waitingText
        ? '<p class="field-note">Tytuł i tekst do czytania pojawią się po synchronizacji, gdy GitHub przetworzy PDF.</p>'
        : '<p class="field-note">Tytuł, opis i czas czytania pojawią się po synchronizacji, gdy GitHub pobierze stronę.</p>'
      : '';
  const text = S.textOf(item);
  const reflow = meta?.reflow;
  const fromPage = text ? !text.pages : S.textSource(item) === 'page';
  const textNote = text
    ? `<p class="field-note">${fromPage ? 'Strona nie ma wersji na telefon, więc jest tekst do czytania' : 'Tekst do czytania'}: ${[text.pages ? `${text.pages} str.` : '', S.readingMinutes(item) ? `${S.readingMinutes(item)} min` : ''].filter(Boolean).join(', ')}. <button type="button" class="link" data-action="reader">Czytaj</button></p>`
    : reflow?.error
      ? `<p class="field-note">Nie udało się przygotować tekstu ${fromPage ? 'ze strony' : 'z PDF-a'} (${esc(reflow.error)}).</p>`
      : waitingText && meta
        ? `<p class="field-note">Tekst do czytania pojawi się po synchronizacji, gdy GitHub ${fromPage ? 'przygotuje stronę' : 'przetworzy PDF'}.</p>`
        : '';
  const link = item.file
    ? `<a class="sheet-link" href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">Plik: ${esc(item.file.name)}${item.file.size ? ` (${esc(sizeText(item.file.size))})` : ''}</a>`
    : `<a class="sheet-link" href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">${esc(S.prettyUrl(item.url))}</a>`;
  const urlField = item.file
    ? ''
    : `<label for="f-url">Adres</label>
    <input id="f-url" name="url" type="url" value="${esc(item.url)}" autocapitalize="off" spellcheck="false">`;
  sheet.innerHTML = `<form method="dialog" id="edit-form" class="edit">
    <div class="sheet-head">
      <h2>${ui.editIntro ? esc(ui.editIntro) : 'Edycja'}</h2>
      <button type="button" class="icon-btn small" data-action="sheet-close" aria-label="Zamknij">${ICON.close}</button>
    </div>
    ${link}
    ${page}
    ${textNote}
    ${isBook(item) ? `<div class="row"><button type="button" class="btn small similar" data-action="recs-similar">${ICON.spark} Podobne książki</button></div>` : ''}
    <label for="f-title">Tytuł</label>
    <input id="f-title" name="title" type="text" value="${esc(item.title)}" placeholder="${esc(meta?.title || item.file?.name || S.prettyUrl(item.url))}">
    <label for="f-tags">Tagi <span class="hint">(oddzielone przecinkami)</span></label>
    <input id="f-tags" name="tags" type="text" value="${esc(item.tags.join(', '))}" autocapitalize="off" spellcheck="false">
    ${suggestions}
    ${SKIN
      ? `<input type="hidden" name="kind" value="${esc(item.kind)}">`
      : `<label for="f-kind">Rodzaj</label>
    <select id="f-kind" name="kind">${kinds}</select>`}
    ${ratingField(S.ratingOf(item))}
    <label for="f-note">Notatka</label>
    <textarea id="f-note" name="note" rows="3">${esc(S.noteOf(item))}</textarea>
    ${urlField}
    <label class="check-row"><input type="checkbox" name="read"${item.status === 'read' ? ' checked' : ''}> Przeczytane</label>
    <label for="f-read-day">Kiedy przeczytane <span class="hint">(można zostawić puste)</span></label>
    <input id="f-read-day" name="readDay" type="date" value="${dayInput(item.readAt)}" max="${dayInput(Date.now())}">
    <div class="sheet-actions">
      <button type="button" class="btn${ui.confirmDelete ? ' danger' : ''}" data-action="delete">${ui.confirmDelete ? 'Na pewno usunąć?' : 'Usuń'}</button>
      <button type="submit" class="btn primary">Gotowe</button>
    </div>
  </form>`;
  if (!sheet.open) {
    sheet.showModal();
    if (ui.editIntro) sheet.querySelector('#f-tags')?.focus();
    else sheet.querySelector('.sheet-head button')?.focus();
  }
}

// A date input's value for a time (local day), and back (noon that day).
const pad2 = (n) => String(n).padStart(2, '0');
function dayInput(t) {
  if (!t) return '';
  const d = new Date(t);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
function dayTime(value) {
  const [y, m, d] = String(value).split('-').map(Number);
  return y && m && d ? new Date(y, m - 1, d, 12).getTime() : null;
}

// Five stars; tapping the chosen one again takes the rating away.
function ratingField(rating) {
  const starButtons = [1, 2, 3, 4, 5]
    .map((n) => `<button type="button" class="star${n <= rating ? ' on' : ''}" data-action="sheet-rate" data-value="${n}" aria-label="${n} z 5" aria-pressed="${n === rating}">★</button>`)
    .join('');
  return `<div class="field-label" id="f-rating-label">Ocena</div>
    <div class="rating" role="group" aria-labelledby="f-rating-label">
      <input type="hidden" name="rating" value="${rating}">
      ${starButtons}
      <button type="button" class="link rating-clear" data-action="sheet-rate" data-value="0"${rating ? '' : ' hidden'}>Bez oceny</button>
    </div>`;
}

function setSheetRating(n) {
  const box = sheet.querySelector('.rating');
  const input = box?.querySelector('input[name="rating"]');
  if (!input) return;
  const rating = n === Number(input.value) ? 0 : n;
  input.value = String(rating);
  for (const b of box.querySelectorAll('.star')) {
    const v = Number(b.dataset.value);
    b.classList.toggle('on', v <= rating);
    b.setAttribute('aria-pressed', String(v === rating));
  }
  box.querySelector('.rating-clear').hidden = !rating;
}

function openEdit(id, intro = '') {
  ui.editId = id;
  ui.editIntro = intro;
  ui.confirmDelete = false;
  pushNav('edit');
  render();
}

function saveSheet() {
  const form = sheet.querySelector('#edit-form');
  if (!form || !ui.editId) return;
  const f = new FormData(form);
  const patch = {
    title: f.get('title'),
    tags: f.get('tags'),
    kind: f.get('kind'),
    note: f.get('note'),
    rating: f.get('rating'),
    status: f.get('read') ? 'read' : 'unread',
  };
  if (f.has('url')) patch.url = f.get('url');
  // The read date only when it was changed: an untouched one keeps its time,
  // and an empty one on a link just marked read means now.
  const item = doc.items.find((i) => i.id === ui.editId);
  const day = String(f.get('readDay') ?? '');
  if (patch.status === 'read' && item && day !== dayInput(item.readAt)) patch.readAt = day ? dayTime(day) : null;
  S.updateItem(doc, ui.editId, patch, Date.now());
  persist();
}

function closeSheet() {
  ui.editId = null;
  ui.editIntro = '';
  ui.confirmDelete = false;
  if (navDepth() && history.state?.screen === 'edit') history.back();
  render();
}

// ---------- settings ----------

function settingsView() {
  const tags = S.tagCounts(doc.items);
  return `<header class="bar">
      <button class="icon-btn" type="button" data-action="back" aria-label="Wróć">${ICON.back}</button>
      <h1>Ustawienia</h1>
      <span class="bar-spacer"></span>
    </header>
    ${notices()}
    ${syncSection()}
    ${skinSection()}
    ${booksSection()}
    ${llmSection()}
    ${shelvesSection()}
    ${tags.length ? tagsSection(tags) : ''}
    ${helpSection()}
    <p class="version">${APP_NAME} ${VERSION} · ${SKIN ? `książek: ${listItems().length}` : `linków: ${doc.items.length}`} · <a href="https://github.com/gchrupala/doczytania" target="_blank" rel="noopener">kod</a></p>`;
}

// Parts of the settings that fold: closed (or open) as given, then as the
// reader left them until the app is opened anew (ui.folds).
function foldOpen(id, byDefault) {
  return (ui.folds.has(id) ? ui.folds.get(id) : byDefault) ? ' open' : '';
}
function foldSection(id, title, body, byDefault = false) {
  return `<section class="fold"><details data-fold="${id}"${foldOpen(id, byDefault)}>
      <summary><h2>${title}</h2></summary>
      ${body}
    </details></section>`;
}
app.addEventListener('toggle', (e) => e.target.dataset?.fold && ui.folds.set(e.target.dataset.fold, e.target.open), true);

// How to add links and books, open while the list is empty.
function helpSection() {
  if (SKIN) {
    return foldSection(
      'help',
      'Jak to działa',
      `<p><strong>Dodawanie:</strong> tytuł albo autor w polu wyszukiwania i „Szukaj książki” (albo Enter); wpisane słowa trafiają do Open Library dopiero wtedy. Można też wkleić link do książki, np. z Lubimyczytać albo Goodreads.</p>
      <p><strong>Polecane</strong> (gwiazdki u góry): książki podobne do tych, które oceniasz najwyżej; niska ocena odsuwa podobne, krzyżyk odrzuca na dobre. Do jednej książki: „Podobne książki” w jej edycji.</p>
      <p>Libreria to Doczytania z samymi książkami: te same dane i synchronizacja. Wszystkie linki wrócą w wyglądzie Doczytania.</p>`,
      !doc.items.length,
    );
  }
  const base = new URL('./', location.href).href;
  const bookmarklet = `javascript:(()=>{window.open('${base}?url='+encodeURIComponent(location.href)+'&title='+encodeURIComponent(document.title),'doczytania')})()`;
  return foldSection(
    'help',
    'Jak dodawać',
    `<p><strong>Telefon:</strong> zainstaluj aplikację (Chrome → ⋮ → „Zainstaluj aplikację”), potem w dowolnej aplikacji „Udostępnij” → Doczytania.</p>
      <p><strong>Komputer:</strong> przeciągnij <a class="btn small bookmarklet" href="${esc(bookmarklet)}" data-action="bookmarklet">+ Doczytania</a> na pasek zakładek albo wklej link w pole wyszukiwania.</p>
      <p><strong>Książki:</strong> tytuł albo autor w polu wyszukiwania i „Szukaj książki”; wpisane słowa trafiają do Open Library dopiero wtedy. Gwiazdki u góry: książki podobne do Twoich.</p>
      <p><strong>PDF:</strong> udostępnij plik, dodaj go przyciskiem z kartką u góry listy albo przeciągnij na listę (potrzebna synchronizacja). GitHub zrobi z niego tekst do czytania na telefonie, tak samo z linków do PDF-ów, arXiv i stron bez wersji na telefon.</p>`,
    !doc.items.length,
  );
}

// The language model for recommendations: the provider, the key, checked
// when saved, and the model.
const LLM_NOTES = {
  'claude-opus-5-5': ' (najlepszy)',
  'claude-haiku-5-5': ' (najtańszy)',
};
const LLM_PROVIDER_ORDER = ['mistral', 'anthropic'];
function llmSection() {
  const options = (provider, value) =>
    S.llmModels(provider)
      .map((m) => `<option value="${m.id}"${m.id === value ? ' selected' : ''}>${esc(m.name + (LLM_NOTES[m.id] ?? ''))}</option>`)
      .join('');
  // One model of a provider needs no choosing.
  const modelField = (provider, value, attrs) =>
    S.llmModels(provider).length > 1
      ? `<label for="llm-model">Model</label>
        <select id="llm-model"${attrs}>${options(provider, value)}</select>`
      : `<input type="hidden" id="llm-model" value="${esc(S.llmModels(provider)[0].id)}">`;
  const about = `Każde szukanie kosztuje: z Mistralem i Claude Haiku zwykle ułamek centa, z Claude Opus kilka centów; koszt widać pod wynikami. Ustaw na koncie u dostawcy limit wydatków. Do dostawcy trafiają tylko tytuły, autorzy, oceny i stan wybranych książek, bez notatek i bez książek z tagiem #prywatne, i dopiero po naciśnięciu „Znajdź”. Klucz nie trafia do danych, kopii ani synchronizacji. Przy włączonej synchronizacji każde zapytanie i odpowiedź modelu (bez klucza) zapisują się w repozytorium z danymi, w <code>${esc(syncConfig?.person ?? 'osoba')}/doczytania-llm/</code>.`;
  if (llm) {
    const one = S.llmModels(llm.provider).length === 1;
    return `<section>
      <h2>Model językowy</h2>
      <p>Polecane książki dobiera też ${esc(one ? llmModelName(llm.model) : llmWho().model)} (${esc(llmWho().name)}). Klucz …${esc(llm.key.slice(-4))} zostaje na tym urządzeniu.</p>
      ${one ? '' : `<div class="edit llm-edit">${modelField(llm.provider, llm.model, ' data-llm="model"')}</div>`}
      <div class="row">
        <button class="btn small${ui.confirmLlmForget ? ' danger' : ''}" type="button" data-action="llm-forget">${ui.confirmLlmForget ? 'Na pewno?' : 'Usuń klucz'}</button>
      </div>
      <details class="more" data-fold="llm-more"${foldOpen('llm-more', false)}>
        <summary>Koszt i co trafia do dostawcy</summary>
        <p class="field-note">${about}</p>
      </details>
    </section>`;
  }
  const provider = S.LLM_PROVIDERS[ui.llmProvider] ? ui.llmProvider : LLM_PROVIDER_ORDER[0];
  const who = S.LLM_PROVIDERS[provider];
  return `<section>
      <h2>Model językowy</h2>
      <p class="field-note">Polecane książki może dobierać też Mistral albo Claude z Twoim kluczem API. Lepiej niż tematy z Open Library rozumie, co łączy książki.</p>
      <details class="more" data-fold="llm-key"${foldOpen('llm-key', Boolean(ui.llmError || ui.llmChecking || ui.llmKey))}>
      <summary>Dodaj klucz API</summary>
      <form id="llm-form" class="edit llm-edit" novalidate>
        <label for="llm-provider">Dostawca</label>
        <select id="llm-provider" data-llm="provider">${LLM_PROVIDER_ORDER.map(
          (id) => `<option value="${id}"${id === provider ? ' selected' : ''}>${esc(`${S.LLM_PROVIDERS[id].model} (${S.LLM_PROVIDERS[id].name})`)}</option>`,
        ).join('')}</select>
        <label for="llm-key">Klucz API ${esc(who.name)} <a class="label-link" href="${who.keys}" target="_blank" rel="noopener">utwórz</a></label>
        <input id="llm-key" class="token" type="text" placeholder="${provider === 'anthropic' ? 'sk-ant-…' : ''}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" value="${esc(ui.llmKey ?? '')}">
        ${modelField(provider, ui.llmModel ?? S.llmModels(provider)[0].id, '')}
        ${ui.llmError ? `<p class="error" role="alert">${esc(ui.llmError)}</p>` : ''}
        <button class="btn primary wide" type="submit"${ui.llmChecking ? ' disabled' : ''}>${ui.llmChecking ? 'Sprawdzam klucz…' : 'Zapisz'}</button>
      </form>
      <p class="field-note">Klucz zostaje na tym urządzeniu. ${about}</p>
      </details>
    </section>`;
}

// The look of the app on this device: Doczytania or Libreria.
function skinSection() {
  const option = (value, title) =>
    `<label><input type="radio" name="skin" value="${value}"${SKIN === value ? ' checked' : ''}> ${title}</label>`;
  return `<section>
      <h2>Wygląd</h2>
      <div class="segmented" role="radiogroup" aria-label="Wygląd">${option('', 'Doczytania')}${option('libreria', 'Libreria')}</div>
      <p class="field-note">Libreria pokazuje tylko książki. Na tym urządzeniu; dane te same.</p>
    </section>`;
}

// ---------- shelves ----------

const plural = (n, one, few, many) => (n === 1 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : many);
const countText = (n, kind) => `${n} ${kind === 'book' ? plural(n, 'książka', 'książki', 'książek') : plural(n, 'pozycja', 'pozycje', 'pozycji')}`;

const PUBLISH_ERRORS = {
  auth: 'GitHub nie przyjął tokena. Mógł wygasnąć; utwórz nowy i połącz ponownie.',
  forbidden: 'Token nie może zapisywać w repozytorium {repo}.',
  notFound: 'Nie ma repozytorium {repo} albo token nie ma do niego dostępu.',
  conflict: 'Pliki półek zmieniały się w trakcie. Spróbuję przy następnej synchronizacji.',
  bad: 'Publikowanie półek się nie udało.',
};
const TOKEN_HELP =
  ' Dodaj to repozytorium do tokena (Repository access) z uprawnieniem Contents: Read and write: <a href="https://github.com/settings/personal-access-tokens" target="_blank" rel="noopener">tokeny na GitHubie</a>.';

function shelfUrl(shelf) {
  if (!syncConfig || !shelf.public) return null;
  return shelfPageUrl(new URL('./', location.href).href, syncConfig.shelfRepo ?? DEFAULT_SHELF_REPO, shelfFolder(syncConfig.person), shelf.slug);
}

function shelvesSection() {
  const c = syncConfig;
  const repo = c?.shelfRepo ?? DEFAULT_SHELF_REPO;
  const rows = doc.shelves.map((shelf) => (ui.shelfEdit === shelf.id ? `<li>${shelfForm(shelf)}</li>` : shelfRow(shelf))).join('');
  const anyPublic = doc.shelves.some((s) => s.public);
  let state = '';
  if (!c) state = anyPublic ? '<p class="field-note">Półki opublikują się po połączeniu synchronizacji z GitHubem.</p>' : '';
  else if (c.publishError) {
    const help = c.publishError === 'forbidden' || c.publishError === 'notFound' ? TOKEN_HELP : '';
    state = `<p class="error" role="alert">${esc((PUBLISH_ERRORS[c.publishError] ?? PUBLISH_ERRORS.bad).replace('{repo}', repo))}${help}</p>`;
  } else if (c.publishedAt && (anyPublic || c.publishedHash)) {
    state = `<span role="status">Opublikowano ${esc(ago(c.publishedAt))}; strona półki pokazuje zmiany po kilku minutach.</span>`;
  }
  const repoLine = c && (anyPublic || repo !== DEFAULT_SHELF_REPO)
    ? `Pliki półek: ${esc(repo)}, gałąź <code>shelves</code> (<button type="button" class="link" data-action="shelf-repo">zmień</button>).`
    : '';
  // An error stands alone; a note and the place of the files go in one line.
  if (state && !state.startsWith('<p')) state = `<p class="field-note">${state} ${repoLine}</p>`;
  else if (repoLine) state += `<p class="field-note">${repoLine}</p>`;
  return `<section>
    <h2>Półki</h2>
    <p class="field-note">Wybrane linki, np. przeczytane książki. Publiczną widzi każdy, kto ma link. Bez linków z <code>#${S.PRIVATE_TAG}</code>.</p>
    ${rows ? `<ul class="shelf-list">${rows}</ul>` : ''}
    ${ui.shelfEdit === 'new' ? shelfForm(null) : `<div class="row"><button class="btn small" type="button" data-action="shelf-new">Dodaj półkę</button></div>`}
    ${state}
  </section>`;
}

function shelfRow(shelf) {
  const n = S.shelfItems(doc.items, shelf).length;
  const summary = [
    shelf.kind ? KIND_MANY[shelf.kind] : 'Wszystkie rodzaje',
    SHELF_STATUS[shelf.status],
    ...shelf.tags.map((t) => `#${t}`),
    shelf.notes ? 'z ocenami i notatkami' : '',
    shelf.public ? 'publiczna' : 'prywatna',
  ]
    .filter(Boolean)
    .join(' · ');
  const url = shelfUrl(shelf);
  return `<li class="shelf">
    <div class="shelf-head">
      <div class="shelf-name"><strong>${esc(shelf.name)}</strong> <span class="count">${esc(countText(n, shelf.kind))}</span></div>
      <button class="btn small" type="button" data-action="shelf-edit" data-value="${esc(shelf.id)}">Zmień</button>
    </div>
    <p class="field-note">${esc(summary)}</p>
    ${url ? `<p class="shelf-url"><a class="shelf-link" href="${esc(url)}" target="_blank" rel="noopener">${esc(url.replace(/^https?:\/\//, ''))}</a> <button class="link" type="button" data-action="shelf-copy" data-value="${esc(url)}">Kopiuj</button></p>` : ''}
  </li>`;
}

function shelfForm(shelf) {
  const d = ui.shelfDraft ?? {
    name: shelf?.name ?? 'Przeczytane książki',
    description: shelf?.description ?? '',
    kind: shelf ? shelf.kind : 'book',
    status: shelf?.status ?? 'read',
    tags: (shelf?.tags ?? []).join(', '),
    notes: shelf?.notes ?? false,
    public: shelf?.public ?? false,
    slug: shelf?.slug ?? '',
  };
  const kinds = [`<option value="">Wszystkie rodzaje</option>`]
    .concat(S.KINDS.map((k) => `<option value="${k}"${d.kind === k ? ' selected' : ''}>${KIND_MANY[k]}</option>`))
    .join('');
  const statuses = S.SHELF_STATUSES.map((st) => `<option value="${st}"${d.status === st ? ' selected' : ''}>${SHELF_STATUS[st][0].toUpperCase()}${SHELF_STATUS[st].slice(1)}</option>`).join('');
  return `<form id="shelf-form" class="edit shelf-form" novalidate>
    <label for="sh-name">Nazwa</label>
    <input id="sh-name" name="name" type="text" value="${esc(d.name)}">
    <label for="sh-description">Opis <span class="hint">(widoczny na stronie półki)</span></label>
    <textarea id="sh-description" name="description" rows="2">${esc(d.description)}</textarea>
    <label for="sh-kind">Rodzaj</label>
    <select id="sh-kind" name="kind">${kinds}</select>
    <label for="sh-status">Linki</label>
    <select id="sh-status" name="status">${statuses}</select>
    <label for="sh-tags">Tagi <span class="hint">(tylko linki z tymi tagami; puste: bez względu na tagi)</span></label>
    <input id="sh-tags" name="tags" type="text" value="${esc(d.tags)}" autocapitalize="off" spellcheck="false">
    <label class="check-row"><input id="sh-notes" type="checkbox" name="notes"${d.notes ? ' checked' : ''}> Pokaż oceny i notatki</label>
    <label class="check-row"><input id="sh-public" type="checkbox" name="public"${d.public ? ' checked' : ''}> Publiczna: zobaczy ją każdy, kto ma link</label>
    <label for="sh-slug">Nazwa w adresie <span class="hint">(pusta: z nazwy półki)</span></label>
    <input id="sh-slug" name="slug" type="text" value="${esc(d.slug)}" autocapitalize="off" spellcheck="false">
    <div class="sheet-actions">
      ${shelf ? `<button type="button" class="btn" data-action="shelf-delete" data-value="${esc(shelf.id)}">Usuń</button>` : '<span></span>'}
      <span class="row">
        <button type="button" class="btn" data-action="shelf-cancel">Anuluj</button>
        <button type="submit" class="btn primary">Zapisz</button>
      </span>
    </div>
  </form>`;
}

function shelfFormValues(form) {
  const f = new FormData(form);
  return {
    name: f.get('name'),
    description: f.get('description'),
    kind: f.get('kind'),
    status: f.get('status'),
    tags: f.get('tags'),
    notes: f.has('notes'),
    public: f.has('public'),
    slug: f.get('slug'),
  };
}

function editShelf(id) {
  ui.shelfEdit = id;
  ui.shelfDraft = null;
  render();
  document.getElementById('sh-name')?.focus();
}

function saveShelf(form) {
  const values = shelfFormValues(form);
  const now = Date.now();
  if (ui.shelfEdit === 'new') S.addShelf(doc, values, now);
  else S.updateShelf(doc, ui.shelfEdit, values, now);
  ui.shelfEdit = null;
  ui.shelfDraft = null;
  persist();
  render();
}

function booksSection() {
  const chosen = prefs.bookLangs
    .map(
      (code) =>
        `<button type="button" class="chip" data-action="lang-remove" data-value="${code}" aria-label="Usuń: ${esc(langName(code))}" title="Usuń">${esc(langName(code))} <span aria-hidden="true">×</span></button>`,
    )
    .join('');
  const rest = S.BOOK_LANGUAGES.filter((c) => !prefs.bookLangs.includes(c))
    .map((c) => [c, langName(c)])
    .sort((a, b) => collator.compare(a[1], b[1]));
  return `<section>
    <h2>Książki</h2>
    <div class="chips lang-list" role="group" aria-label="Języki, w których czytasz">${chosen}<select id="lang-add" class="lang-add" aria-label="Dodaj język"><option value="">+ język</option>${rest
      .map(([c, name]) => `<option value="${c}">${esc(name)}</option>`)
      .join('')}</select></div>
    <p class="field-note">Języki wydań do wyboru przy wynikach z Open Library (na tym urządzeniu).</p>
    <div id="describing">${describingHtml()}</div>
  </section>`;
}

function tagsSection(tags) {
  return foldSection(
    'tags',
    `Tagi <span class="count">${tags.length}</span>`,
    `<ul class="tag-list">${tags
      .map(
        ([t, n]) => `<li><span>#${esc(t)} <span class="count">${n}</span></span>
        <span class="row"><button class="btn small" type="button" data-action="rename-tag" data-value="${esc(t)}">Zmień</button>
        <button class="btn small" type="button" data-action="remove-tag" data-value="${esc(t)}">Usuń</button></span></li>`,
      )
      .join('')}</ul>`,
  );
}

function syncSection() {
  const c = syncConfig;
  const error = c ? c.error : ui.syncError;
  const errorHtml = error ? `<p class="error" role="alert">${esc(SYNC_ERRORS[error] ?? SYNC_ERRORS.bad)}</p>` : '';
  const head = '<h2>Synchronizacja i kopia</h2>';
  if (c) {
    const status = sync.busy ? 'Synchronizuję…' : c.lastSyncAt ? `Ostatnio ${ago(c.lastSyncAt)}` : 'Jeszcze nie';
    return `<section>${head}
      <p>${esc(c.repo)} · ${esc(c.person)}<br><span class="field-note" role="status">${esc(status)}</span></p>
      ${errorHtml}
      <div class="row">
        <button class="btn small" type="button" data-action="sync-now"${sync.busy ? ' disabled' : ''}>Synchronizuj</button>
        <button class="btn small${ui.confirmDisconnect ? ' danger' : ''}" type="button" data-action="sync-off">${ui.confirmDisconnect ? 'Na pewno?' : 'Odłącz'}</button>
      </div>
      ${backupHtml()}
    </section>`;
  }
  return `<section>${head}
    <p class="field-note">Prywatne repozytorium GitHub, jak w Myo. Token może być ten sam.</p>
    <form id="sync-form" class="edit" novalidate>
      <label for="sync-repo">Repozytorium</label>
      <input id="sync-repo" type="text" placeholder="właściciel/nazwa" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(ui.syncRepo ?? DEFAULT_SYNC_REPO)}">
      <label for="sync-person">Imię</label>
      <input id="sync-person" type="text" placeholder="np. Grzegorz" autocomplete="off" spellcheck="false" value="${esc(ui.syncPerson ?? '')}">
      <label for="sync-token">Token <a class="label-link" href="https://github.com/settings/personal-access-tokens/new?name=Doczytania&amp;description=Doczytania+sync&amp;expires_in=366&amp;contents=write" target="_blank" rel="noopener">utwórz</a></label>
      <input id="sync-token" class="token" type="text" placeholder="github_pat_…" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" value="${esc(ui.syncToken ?? '')}">
      ${errorHtml}
      <button class="btn primary wide" type="submit"${ui.syncConnecting ? ' disabled' : ''}>${ui.syncConnecting ? 'Łączę…' : 'Połącz'}</button>
    </form>
    ${backupHtml()}
  </section>`;
}

// A copy of the data in a file, with or without the sync.
function backupHtml() {
  return `<p class="field-note backup">Kopia w pliku: <button class="link" type="button" data-action="export">pobierz</button> · <button class="link" type="button" data-action="pick-import">wczytaj</button></p>
    ${ui.importMsg ? `<p class="field-note" role="status">${esc(ui.importMsg)}</p>` : ''}`;
}

// ---------- toast ----------

function toast(text, action, run) {
  clearTimeout(ui.toastTimer);
  ui.toast = { text, action, run };
  ui.toastTimer = setTimeout(() => {
    ui.toast = null;
    renderToast();
  }, 6000);
  renderToast();
}

function renderToast() {
  let el = document.getElementById('toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    el.setAttribute('role', 'status');
    document.body.append(el);
  }
  const host = sheet.open ? sheet : document.body;
  if (el.parentNode !== host) host.append(el);
  el.className = ui.toast ? 'toast show' : 'toast';
  el.innerHTML = ui.toast
    ? `<span>${esc(ui.toast.text)}</span>${ui.toast.action ? `<button type="button" class="link" data-action="toast">${esc(ui.toast.action)}</button>` : ''}`
    : '';
}

// ---------- navigation (the phone's back gesture) ----------

const navDepth = () => Number(history.state?.depth ?? 0);

function pushNav(screen) {
  try {
    history.pushState({ screen, depth: navDepth() + 1 }, '');
  } catch {
    // Embedded frames may refuse; buttons still work.
  }
}

function replaceNav(screen) {
  try {
    history.replaceState({ screen, depth: navDepth() }, '');
  } catch {
    // See pushNav.
  }
}

window.addEventListener('popstate', () => {
  const screen = history.state?.screen ?? 'list';
  if (screen !== 'edit' && ui.editId) {
    ui.editId = null;
    ui.editIntro = '';
  }
  const wasReader = ui.view === 'reader' || ui.view === 'recs';
  if (screen === 'list') ui.view = 'list';
  else if (screen === 'settings') ui.view = 'settings';
  else if (screen === 'recs') ui.view = 'recs';
  else if (screen === 'reader' && readerItem()) ui.view = 'reader';
  render();
  if (wasReader && ui.view === 'list') window.scrollTo(0, ui.listScroll);
});

function goSettings() {
  ui.view = 'settings';
  ui.confirmDisconnect = false;
  ui.shelfEdit = null;
  ui.shelfDraft = null;
  pushNav('settings');
  render();
  window.scrollTo(0, 0);
}

function goBack() {
  if (navDepth()) history.back();
  else {
    ui.view = 'list';
    render();
  }
}

// ---------- adding links ----------

function addLink(input, { fromShare = false } = {}) {
  const now = Date.now();
  const res = S.addItem(doc, SKIN ? { ...input, kind: 'book' } : input, now);
  if (!res) {
    toast('To nie jest link, który da się zapisać.');
    return null;
  }
  sync.metaChecks = 0;
  persist();
  if (listPrefs.status === 'read') listPrefs.status = 'unread';
  listPrefs.kinds = [];
  listPrefs.tag = '';
  savePrefs();
  ui.query = '';
  if (fromShare) openEdit(res.item.id, res.existed ? 'Już było na liście' : 'Zapisano');
  else {
    render();
    toast(res.existed ? 'Ten link już był. Jest znowu do przeczytania.' : 'Zapisano.', 'Edytuj', () => openEdit(res.item.id));
  }
  return res;
}

// Links shared from other apps (Web Share Target, manifest) and from the
// bookmarklet arrive as ?url=&title=&text= in the address.
function takeSharedLink() {
  const params = new URLSearchParams(location.search);
  if (!['url', 'text', 'title'].some((k) => params.has(k))) return;
  const shared = S.extractShared({ url: params.get('url'), title: params.get('title'), text: params.get('text') });
  try {
    history.replaceState({ screen: 'list', depth: 0 }, '', location.pathname);
  } catch {
    // The parameters then stay in the address bar; harmless.
  }
  if (shared) addLink(shared, { fromShare: true });
  else toast('W udostępnionym tekście nie było linku.');
}

// ---------- reading view ----------
//
// The text for reading (Markdown from the Action) is fetched from the data
// repository when it is first opened, then kept in the cache storage for
// reading offline. The place where reading stopped is kept per link.

const readerItem = () => (ui.readerId ? (doc.items.find((i) => i.id === ui.readerId) ?? null) : null);
const textKey = (item) => new URL(`texts/${item.id}.md?at=${S.textOf(item).at}`, location.href).href;

const READER_ERRORS = {
  nosync: 'Tekst jest w repozytorium z danymi. Żeby go otworzyć, połącz synchronizację w ustawieniach.',
  network: 'Brak internetu, a tego tekstu nie otwierano jeszcze na tym urządzeniu.',
  notFound: 'Tekstu nie ma jeszcze w repozytorium. Spróbuj za chwilę.',
  auth: 'GitHub nie przyjął tokena. Połącz synchronizację ponownie w ustawieniach.',
  bad: 'Nie udało się wczytać tekstu.',
};

async function loadText(item) {
  const key = textKey(item);
  const cache = await openCache(TEXTS_CACHE);
  const hit = await cache?.match(key);
  if (hit) return hit.text();
  if (!syncConfig) throw Object.assign(new Error('nosync'), { kind: 'nosync' });
  const text = await remoteFor(syncConfig).readText(S.textOf(item).path);
  try {
    // A new version of the text: the old one and its figures go.
    for (const req of (await cache?.keys()) ?? []) if (req.url.includes(`/texts/${item.id}.`)) await cache.delete(req);
    await cache?.put(key, new Response(text, { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } }));
  } catch {
    // Not kept for offline; it still opens now.
  }
  return text;
}

function openReader(id) {
  const item = doc.items.find((i) => i.id === id);
  if (!item || !S.textOf(item)) return;
  if (ui.view === 'list') ui.listScroll = window.scrollY;
  for (const url of ui.readerImages.values()) URL.revokeObjectURL(url);
  ui.readerImages.clear();
  const here = history.state?.screen;
  Object.assign(ui, { view: 'reader', readerId: id, readerHtml: null, readerError: null });
  if (here === 'edit' || here === 'reader') replaceNav('reader');
  else pushNav('reader');
  render();
  window.scrollTo(0, 0);
  const key = textKey(item);
  ui.readerFor = key;
  loadText(item)
    .then((md) => {
      if (ui.readerFor !== key) return;
      ui.readerHtml = renderMarkdown(dropTitle(md, S.titleOf(item)));
      render();
      restorePosition(id);
    })
    .catch((e) => {
      if (ui.readerFor !== key) return;
      ui.readerError = e?.kind ?? 'bad';
      render();
    });
}

// The text itself is not rebuilt on every render (sync state, a toggle),
// so the scroll position and a selection stay where they are.
function renderReader() {
  const item = readerItem();
  const key = `${item.id}:${prefs.readerSize}:${ui.readerHtml ? 'text' : (ui.readerError ?? 'loading')}`;
  const body = document.getElementById('reader-body');
  if (body?.dataset.key === key) {
    document.getElementById('reader-bar').innerHTML = readerBar(item);
    document.getElementById('reader-end').innerHTML = readerEnd(item);
    return;
  }
  app.innerHTML = `<header class="bar reader-bar" id="reader-bar">${readerBar(item)}</header>
    <article class="reader size-${prefs.readerSize}" id="reader-body" data-key="${esc(key)}" lang="${esc(item.meta?.lang || '')}">${readerContent(item)}</article>
    <footer class="reader-end" id="reader-end">${readerEnd(item)}</footer>`;
  showFigures(item);
}

// Figures of the text (<id>.figures/<name> next to it in the data
// repository) are loaded when they come near the screen and kept in the
// cache storage with the text. Their size is known in advance, so the page
// does not jump while they load.
const figureKey = (item, src) => new URL(`texts/${src}?at=${S.textOf(item).at}`, location.href).href;
let figureObserver = null;

function showFigures(item) {
  figureObserver?.disconnect();
  figureObserver = null;
  const imgs = [...document.querySelectorAll('#reader-body img[data-src]')];
  if (!imgs.length) return;
  if ('IntersectionObserver' in window) {
    figureObserver = new IntersectionObserver(
      (entries, observer) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          observer.unobserve(e.target);
          loadFigure(item, e.target);
        }
      },
      { rootMargin: '1500px 0px' },
    );
  }
  for (const img of imgs) {
    const url = ui.readerImages.get(figureKey(item, img.dataset.src));
    if (url) img.src = url;
    else if (figureObserver) figureObserver.observe(img);
    else loadFigure(item, img);
  }
}

async function loadFigure(item, img) {
  const src = img.dataset.src;
  const key = figureKey(item, src);
  try {
    let url = ui.readerImages.get(key);
    if (!url) {
      const cache = await openCache(TEXTS_CACHE);
      let blob = await (await cache?.match(key))?.blob();
      if (!blob) {
        if (!syncConfig) throw new Error('nosync');
        const dir = S.textOf(item).path.replace(/[^/]*$/, '');
        const bytes = await remoteFor(syncConfig).readBytes(dir + src);
        blob = new Blob([bytes], { type: src.endsWith('.png') ? 'image/png' : 'image/jpeg' });
        try {
          await cache?.put(key, new Response(blob, { headers: { 'Content-Type': blob.type } }));
        } catch {
          // Not kept for offline; it still shows now.
        }
      }
      url = ui.readerImages.get(key) ?? URL.createObjectURL(blob);
      ui.readerImages.set(key, url);
    }
    img.src = url;
  } catch {
    img.closest('figure')?.classList.add('missing');
  }
}

function readerBar(item) {
  return `<button class="icon-btn" type="button" data-action="back" aria-label="Wróć" title="Wróć">${ICON.back}</button>
    <p class="reader-bar-title">${esc(S.titleOf(item))}</p>
    <div class="bar-actions">
      <button class="icon-btn small text-size" type="button" data-action="reader-size" data-value="-1" aria-label="Mniejsze litery" title="Mniejsze litery"${prefs.readerSize <= 0 ? ' disabled' : ''}>A−</button>
      <button class="icon-btn small text-size" type="button" data-action="reader-size" data-value="1" aria-label="Większe litery" title="Większe litery"${prefs.readerSize >= 4 ? ' disabled' : ''}>A+</button>
    </div>`;
}

function readerContent(item) {
  const text = S.textOf(item);
  const m = item.meta ?? {};
  const author = m.author && m.author.length > 90 ? `${m.author.slice(0, 88).replace(/[\s;,]+\S*$/, '')} i in.` : m.author;
  const info = [
    esc(author || ''),
    esc(item.file ? item.file.name : m.site || S.domainOf(item.url)),
    text.pages ? `${text.pages} str. PDF` : '',
    S.readingMinutes(item) ? `${S.readingMinutes(item)} min` : '',
    `<a href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">${item.file ? 'plik PDF' : 'oryginał'}</a>`,
  ]
    .filter(Boolean)
    .join(' · ');
  let body;
  if (ui.readerHtml) body = `<div class="reader-text">${ui.readerHtml}</div>`;
  else if (ui.readerError) {
    body = `<p class="error" role="alert">${esc(READER_ERRORS[ui.readerError] ?? READER_ERRORS.bad)}</p>
      <div class="row"><button class="btn" type="button" data-action="reader-retry">Spróbuj ponownie</button></div>`;
  } else body = '<p class="field-note" role="status">Wczytuję tekst…</p>';
  return `<h1>${esc(S.titleOf(item))}</h1>
    <p class="reader-info">${info}</p>
    <p class="reader-warn">${text.pages ? 'Tekst wyciągnięty z PDF-a, bez wzorów; rysunki i tabele jako obrazki.' : 'Tekst wyciągnięty ze strony.'}</p>
    ${body}`;
}

function readerEnd(item) {
  if (!ui.readerHtml) return '';
  const read = item.status === 'read';
  return `<button class="btn${read ? '' : ' primary'}" type="button" data-action="reader-toggle">${read ? 'Przywróć do przeczytania' : 'Oznacz jako przeczytane'}</button>
    <button class="btn" type="button" data-action="back">Wróć do listy</button>`;
}

const POS_KEY = 'doczytania:pos';
let posTimer = 0;

function savePosition() {
  if (ui.view !== 'reader' || !ui.readerHtml) return;
  const max = document.documentElement.scrollHeight - window.innerHeight;
  if (max <= 0) return;
  const all = readJson(POS_KEY);
  all[ui.readerId] = [Math.round((window.scrollY / max) * 10000) / 10000, Date.now()];
  const kept = Object.entries(all)
    .sort((a, b) => b[1][1] - a[1][1])
    .slice(0, 100);
  try {
    storage?.setItem(POS_KEY, JSON.stringify(Object.fromEntries(kept)));
  } catch {
    // The place is then not remembered.
  }
}

function restorePosition(id) {
  const at = readJson(POS_KEY)[id]?.[0];
  if (!(at > 0)) return;
  const max = document.documentElement.scrollHeight - window.innerHeight;
  window.scrollTo(0, at * max);
}

window.addEventListener('scroll', () => {
  if (ui.view !== 'reader') return;
  clearTimeout(posTimer);
  posTimer = setTimeout(savePosition, 400);
});

// ---------- PDF files ----------
//
// A PDF added on this device waits in the cache storage until the next sync
// sends it to <person>/doczytania/<id>.pdf in the data repository. There
// the Action takes the title from it and turns it into a text.

const FILES_CACHE = 'doczytania-files';
const TEXTS_CACHE = 'doczytania-texts';
const SHARE_CACHE = 'doczytania-share'; // files shared from other apps (sw.js)
const MAX_FILE = 40 * 1024 * 1024;
const pendingFiles = new Set();
const pendingKey = (id) => new URL(`pending/${id}.pdf`, location.href).href;
const failedUploads = new Set();

async function openCache(name) {
  try {
    return 'caches' in window ? await caches.open(name) : null;
  } catch {
    return null;
  }
}

// Files waiting to be sent; files and texts of deleted links go.
async function loadPendingFiles() {
  const ids = new Set(doc.items.map((i) => i.id));
  try {
    const files = await openCache(FILES_CACHE);
    for (const req of (await files?.keys()) ?? []) {
      const id = req.url.match(/\/pending\/([^/]+)\.pdf$/)?.[1];
      if (id && ids.has(id)) pendingFiles.add(id);
      else await files.delete(req);
    }
    const texts = await openCache(TEXTS_CACHE);
    for (const req of (await texts?.keys()) ?? []) {
      const id = req.url.match(/\/texts\/([^/.]+)\./)?.[1]; // <id>.md and <id>.figures/...
      if (!id || !ids.has(id)) await texts.delete(req);
    }
  } catch {
    // Tried again at the next start.
  }
}

async function uploadPending(config) {
  if (!pendingFiles.size) return;
  const cache = await openCache(FILES_CACHE);
  const remote = remoteFor(config);
  for (const id of [...pendingFiles]) {
    const item = doc.items.find((i) => i.id === id);
    const res = await cache?.match(pendingKey(id));
    if (!item || !res) {
      pendingFiles.delete(id);
      await cache?.delete(pendingKey(id));
      continue;
    }
    try {
      await remote.putFile(filePath(config.person, id, 'pdf'), await res.arrayBuffer(), `Doczytania: plik ${item.file?.name ?? id}`);
    } catch (e) {
      // No connection or no access stops the whole sync; anything else is
      // about this file, which waits for the next sync.
      if (['network', 'auth', 'forbidden', 'notFound'].includes(e?.kind)) throw e;
      if (!failedUploads.has(id)) toast(`Nie udało się wysłać pliku ${item.file?.name ?? ''}. Spróbuję przy następnej synchronizacji.`);
      failedUploads.add(id);
      continue;
    }
    pendingFiles.delete(id);
    await cache?.delete(pendingKey(id));
  }
}

async function sha256Hex(bytes) {
  try {
    const hash = await crypto.subtle.digest('SHA-256', bytes);
    return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return undefined;
  }
}

const sizeText = (bytes) =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} kB` : `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;

async function addPdfFiles(files) {
  const config = syncConfig;
  if (!config) {
    toast('Pliki PDF trafiają do repozytorium z danymi. Najpierw połącz synchronizację.', 'Ustawienia', goSettings);
    return;
  }
  const added = [];
  for (const file of files) {
    const name = file.name || 'plik.pdf';
    if (file.size > MAX_FILE) {
      toast(`${name} ma ponad 40 MB. Takiego pliku nie da się wysłać.`);
      continue;
    }
    const bytes = await file.arrayBuffer();
    if (new TextDecoder().decode(new Uint8Array(bytes, 0, Math.min(5, bytes.byteLength))) !== '%PDF-') {
      toast(`${name} nie jest plikiem PDF.`);
      continue;
    }
    const sha256 = await sha256Hex(bytes);
    const res = S.addFile(doc, { name, size: file.size, sha256 }, (id) => fileWebUrl(config.repo, filePath(config.person, id, 'pdf')), Date.now());
    if (!res.existed) {
      const cache = await openCache(FILES_CACHE);
      try {
        await cache.put(pendingKey(res.item.id), new Response(new Blob([bytes], { type: 'application/pdf' })));
        pendingFiles.add(res.item.id);
      } catch {
        // No room to keep it until the sync: send it now or give up.
        try {
          await remoteFor(config).putFile(filePath(config.person, res.item.id, 'pdf'), bytes, `Doczytania: plik ${name}`);
        } catch {
          doc.items = doc.items.filter((i) => i.id !== res.item.id);
          toast(`Nie udało się zapisać pliku ${name}.`);
          continue;
        }
      }
    }
    added.push(res);
  }
  if (!added.length) return;
  sync.metaChecks = 0;
  persist();
  scheduleSync(500);
  if (listPrefs.status === 'read') listPrefs.status = 'unread';
  Object.assign(listPrefs, { kinds: [], tag: '' });
  savePrefs();
  ui.query = '';
  if (added.length === 1) openEdit(added[0].item.id, added[0].existed ? 'Ten PDF już był na liście' : 'Zapisano PDF');
  else {
    render();
    toast(`Zapisano pliki PDF: ${added.length}.`);
  }
}

// A file shared from another app: sw.js keeps it and opens ?file=<key>.
async function takeSharedFile() {
  const key = new URLSearchParams(location.search).get('file');
  if (!key) return;
  try {
    history.replaceState({ screen: 'list', depth: 0 }, '', location.pathname);
  } catch {
    // The parameter then stays in the address bar; harmless.
  }
  const cache = await openCache(SHARE_CACHE);
  const url = new URL(`shared/${encodeURIComponent(key)}`, location.href).href;
  const res = await cache?.match(url);
  if (!res) {
    toast('Nie udało się odebrać pliku.');
    return;
  }
  const name = decodeURIComponent(res.headers.get('X-File-Name') || '') || 'plik.pdf';
  const blob = await res.blob();
  await addPdfFiles([new File([blob], name, { type: blob.type || 'application/pdf' })]);
  for (const req of await cache.keys()) await cache.delete(req);
}

// PDFs dragged onto the window (on a computer).
document.addEventListener('dragover', (e) => {
  if (![...(e.dataTransfer?.types ?? [])].includes('Files')) return;
  e.preventDefault();
  document.body.classList.add('dropping');
});
document.addEventListener('dragleave', (e) => {
  if (!e.relatedTarget) document.body.classList.remove('dropping');
});
document.addEventListener('drop', (e) => {
  if (!e.dataTransfer?.files?.length) return;
  e.preventDefault();
  document.body.classList.remove('dropping');
  addPdfFiles([...e.dataTransfer.files]);
});

// ---------- backup ----------

function exportDoc() {
  const blob = new Blob([`${JSON.stringify(doc, null, 1)}\n`], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `doczytania-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function importDoc(file) {
  try {
    const parsed = S.parseDoc(JSON.parse(await file.text()));
    if (!parsed) throw new Error();
    const before = doc.items.length;
    doc = S.mergeDocs(doc, parsed);
    persist();
    ui.importMsg = `Wczytano. Nowych linków: ${doc.items.length - before}.`;
  } catch {
    ui.importMsg = 'To nie jest plik z kopią Doczytań.';
  }
  render();
}

// ---------- events ----------

let lastToggle = null;

app.addEventListener('click', onClick);
sheet.addEventListener('click', onClick);

function onClick(e) {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const action = el.dataset.action;
  const id = el.closest('[data-id]')?.dataset.id;
  const value = el.dataset.value;
  switch (action) {
    case 'settings':
      goSettings();
      break;
    case 'back':
      goBack();
      break;
    case 'sync-now':
      syncNow();
      break;
    case 'sync-off':
      if (!ui.confirmDisconnect) {
        ui.confirmDisconnect = true;
        render();
        setTimeout(() => {
          ui.confirmDisconnect = false;
          if (ui.view === 'settings') render();
        }, 4000);
        break;
      }
      ui.confirmDisconnect = false;
      syncConfig = null;
      saveSyncConfig();
      render();
      break;
    case 'status':
      listPrefs.status = el.dataset.status;
      savePrefs();
      render();
      break;
    case 'kind':
      listPrefs.kinds = listPrefs.kinds.includes(value) ? listPrefs.kinds.filter((k) => k !== value) : [...listPrefs.kinds, value];
      savePrefs();
      render();
      break;
    case 'tag':
      listPrefs.tag = listPrefs.tag === value ? '' : value;
      savePrefs();
      render();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      break;
    case 'clear-filters':
      Object.assign(prefs, { kinds: [], tag: '' });
      ui.query = '';
      savePrefs();
      render();
      break;
    case 'book-search':
      searchBooks();
      break;
    case 'desc': {
      const open = !openDescs.has(id);
      if (open) openDescs.add(id);
      else openDescs.delete(id);
      el.classList.toggle('open', open);
      el.setAttribute('aria-expanded', String(open));
      break;
    }
    case 'describe-books':
      describeBooks();
      break;
    case 'stop-describing':
      describing?.stop();
      break;
    case 'recs':
      showRecs(null);
      break;
    case 'recs-all':
      showRecs(null, { replace: true });
      break;
    case 'recs-similar': {
      const target = ui.editId;
      saveSheet();
      ui.editId = null;
      ui.editIntro = '';
      showRecs(target, { start: true });
      break;
    }
    case 'recs-find':
      findRecs();
      break;
    case 'recs-from-all':
      setRecsFrom({ date: '', tag: '', rating: 0 });
      break;
    case 'recs-lang':
      prefs.recsLang = prefs.bookLangs.includes(value) ? value : '';
      savePrefs();
      refreshRecs();
      break;
    case 'recs-source':
      prefs.recsSource = value === 'llm' ? 'llm' : '';
      savePrefs();
      dropRecsSearch();
      ui.recs = savedRecs(ui.recsSeed);
      render();
      break;
    case 'llm-forget':
      if (!ui.confirmLlmForget) {
        ui.confirmLlmForget = true;
        render();
        setTimeout(() => {
          ui.confirmLlmForget = false;
          if (ui.view === 'settings') render();
        }, 4000);
        break;
      }
      ui.confirmLlmForget = false;
      llm = null;
      saveLlm();
      render();
      toast('Klucz API usunięty z tego urządzenia.');
      break;
    case 'rec-add':
    case 'rec-read':
      addRecommended(Number(el.closest('[data-rec]')?.dataset.rec), action === 'rec-read');
      break;
    case 'rec-dismiss': {
      const book = ui.recs?.results?.[Number(el.closest('[data-rec]')?.dataset.rec)]?.book;
      if (!book) break;
      S.dismissBook(doc, book.url, Date.now());
      persist();
      render();
      toast('Ta książka nie będzie już polecana.', 'Cofnij', () => {
        S.dismissBook(doc, book.url, Date.now(), true);
        persist();
        render();
      });
      break;
    }
    case 'book-lang':
      prefs.bookLang = prefs.bookLangs.includes(value) ? value : '';
      savePrefs();
      searchBooks();
      break;
    case 'lang-remove':
      prefs.bookLangs = prefs.bookLangs.filter((c) => c !== value);
      if (prefs.bookLang === value) prefs.bookLang = '';
      savePrefs();
      render();
      break;
    case 'book-close':
      bookSearch?.abort();
      bookSearch = null;
      ui.books = null;
      renderResults();
      break;
    case 'book-add': {
      const book = ui.books?.results?.[Number(el.closest('[data-book]')?.dataset.book)];
      if (book) addBook(book);
      break;
    }
    case 'clear-query':
      ui.query = '';
      render();
      document.getElementById('q')?.focus();
      break;
    case 'paste':
      navigator.clipboard
        .readText()
        .then((text) => {
          const shared = S.extractShared({ text });
          if (shared) addLink(shared);
          else toast('W schowku nie ma linku.');
        })
        .catch(() => toast('Przeglądarka nie dała dostępu do schowka. Wklej link w pole.'));
      break;
    case 'toggle': {
      const item = S.toggleRead(doc, id, Date.now());
      if (!item) break;
      persist();
      lastToggle = id;
      render();
      if (listPrefs.status !== 'all') {
        toast(item.status === 'read' ? 'Przeczytane.' : 'Znowu do przeczytania.', 'Cofnij', () => {
          if (lastToggle !== id) return;
          S.toggleRead(doc, id, Date.now());
          persist();
          render();
        });
      }
      break;
    }
    case 'edit':
      openEdit(id);
      break;
    case 'reader': {
      const target = id ?? ui.editId;
      if (sheet.open) {
        saveSheet();
        ui.editId = null;
        ui.editIntro = '';
      }
      openReader(target);
      break;
    }
    case 'reader-retry':
      openReader(ui.readerId);
      break;
    case 'reader-size':
      prefs.readerSize = Math.max(0, Math.min(4, prefs.readerSize + Number(value)));
      savePrefs();
      render();
      break;
    case 'reader-toggle': {
      S.toggleRead(doc, ui.readerId, Date.now());
      persist();
      render();
      break;
    }
    case 'sheet-close':
      saveSheet();
      closeSheet();
      break;
    case 'sheet-rate':
      setSheetRating(Number(value));
      break;
    case 'sheet-tag': {
      const input = sheet.querySelector('#f-tags');
      const tags = S.parseTags(input.value.includes(',') || !input.value.trim() ? input.value : input.value.replace(/\s+/g, ', '));
      const next = tags.includes(value) ? tags.filter((t) => t !== value) : [...tags, value];
      input.value = next.join(', ');
      el.classList.toggle('on', next.includes(value));
      break;
    }
    case 'delete': {
      if (!ui.confirmDelete) {
        ui.confirmDelete = true;
        el.classList.add('danger');
        el.textContent = 'Na pewno usunąć?';
        break;
      }
      const item = S.deleteItem(doc, ui.editId, Date.now());
      persist();
      closeSheet();
      if (item) {
        toast('Usunięto.', 'Cofnij', () => {
          S.restoreItem(doc, item);
          persist();
          render();
        });
      }
      break;
    }
    case 'toast': {
      const run = ui.toast?.run;
      ui.toast = null;
      renderToast();
      run?.();
      break;
    }
    case 'bookmarklet':
      e.preventDefault();
      toast('Przeciągnij ten przycisk na pasek zakładek.');
      break;
    case 'export':
      exportDoc();
      break;
    case 'pick-import':
      pickFiles('application/json,.json', false, ([file]) => importDoc(file));
      break;
    case 'pick-pdf':
      pickFiles('application/pdf,.pdf', true, addPdfFiles);
      break;
    case 'rename-tag': {
      const to = prompt(`Nowa nazwa tagu #${value}:`, value);
      if (to == null || !to.trim()) break;
      S.renameTag(doc, value, to, Date.now());
      persist();
      render();
      break;
    }
    case 'shelf-new':
      editShelf('new');
      break;
    case 'shelf-edit':
      editShelf(value);
      break;
    case 'shelf-cancel':
      ui.shelfEdit = null;
      ui.shelfDraft = null;
      render();
      break;
    case 'shelf-delete': {
      const shelf = doc.shelves.find((s) => s.id === value);
      if (!shelf || !confirm(`Usunąć półkę „${shelf.name}”?${shelf.public ? ' Jej publiczna strona zniknie.' : ''}`)) break;
      S.deleteShelf(doc, value, Date.now());
      ui.shelfEdit = null;
      ui.shelfDraft = null;
      persist();
      render();
      break;
    }
    case 'shelf-copy':
      navigator.clipboard
        ?.writeText(value)
        .then(() => toast('Skopiowano link do półki.'))
        .catch(() => toast('Przeglądarka nie dała dostępu do schowka.'));
      break;
    case 'shelf-repo': {
      const input = prompt('Publiczne repozytorium na pliki półek (właściciel/nazwa):', syncConfig?.shelfRepo ?? DEFAULT_SHELF_REPO);
      if (input == null || !syncConfig) break;
      const repo = parseRepo(input);
      if (!repo) {
        toast('Wpisz repozytorium jako właściciel/nazwa.');
        break;
      }
      syncConfig = { ...syncConfig, shelfRepo: repo, publishedHash: null, publishError: null };
      saveSyncConfig();
      syncNow();
      break;
    }
    case 'remove-tag': {
      if (!confirm(`Usunąć tag #${value} ze wszystkich linków?`)) break;
      S.renameTag(doc, value, '', Date.now());
      if (listPrefs.tag === value) listPrefs.tag = '';
      persist();
      render();
      break;
    }
  }
}

// The toast lives in the sheet while it is open.
document.body.addEventListener('click', (e) => {
  if (e.target.closest('#toast [data-action="toast"]') && !app.contains(e.target) && !sheet.contains(e.target)) onClick(e);
});

// The shelf form survives redraws (a sync in the background) as typed.
const keepShelfDraft = (e) => {
  if (e.target.form?.id === 'shelf-form') ui.shelfDraft = shelfFormValues(e.target.form);
};
app.addEventListener('change', keepShelfDraft);

app.addEventListener('change', (e) => {
  if (e.target.name !== 'skin') return;
  prefs.skin = e.target.value === 'libreria' ? 'libreria' : '';
  savePrefs();
  applySkin();
  render();
  toast(SKIN ? 'Libreria: tylko książki.' : 'Doczytania: wszystkie linki.');
});

// Which books recommendations come from.
app.addEventListener('change', (e) => {
  const { recs } = e.target.dataset ?? {};
  const value = e.target.value;
  if (recs === 'date') setRecsFrom({ date: ['added', 'read'].includes(value) ? value : '' });
  else if (recs === 'days' && S.REC_PERIODS[Number(value)] !== undefined) setRecsFrom({ days: S.REC_PERIODS[Number(value)] });
  else if (recs === 'rating' && S.REC_RATINGS.includes(Number(value))) setRecsFrom({ rating: Number(value) });
  else if (recs === 'tag') setRecsFrom({ tag: value });
});

// The language model: before the key is saved its provider (the models
// follow), after it the model.
app.addEventListener('change', (e) => {
  const what = e.target.dataset?.llm;
  if (what === 'provider' && !llm) {
    Object.assign(ui, { llmProvider: e.target.value, llmKey: document.getElementById('llm-key')?.value ?? '', llmModel: null, llmError: '' });
    render();
  } else if (what === 'model' && llm) {
    const before = llm.model;
    llm = S.parseLlmConfig({ ...llm, model: e.target.value });
    saveLlm();
    checkLlmModel(before);
  }
});

// While the period slider moves: its label and how many books match; the
// books are chosen when it stops.
app.addEventListener('input', (e) => {
  if (e.target.id !== 'recs-days') return;
  const days = S.REC_PERIODS[Number(e.target.value)];
  if (days === undefined) return;
  const from = { ...recsFrom(), days };
  e.target.setAttribute('aria-valuetext', PERIOD_TEXT[days]);
  const label = app.querySelector('label[for="recs-days"]');
  if (label) label.textContent = periodLabel(from.date, days);
  const count = app.querySelector('.recs-count');
  if (count) count.textContent = matchText(S.recommendationBooks(doc.items, from, Date.now()).length);
});

app.addEventListener('change', (e) => {
  if (e.target.id !== 'lang-add' || !e.target.value) return;
  prefs.bookLangs = S.parseLanguages([...prefs.bookLangs, e.target.value]);
  savePrefs();
  render();
});

app.addEventListener('input', (e) => {
  keepShelfDraft(e);
  if (e.target.id !== 'q') return;
  ui.query = e.target.value;
  renderResults();
});

// File inputs live outside the views: a sync that redraws the view while
// the file dialog is open would otherwise lose the chosen file.
function pickFiles(accept, multiple, onFiles) {
  const input = document.createElement('input');
  Object.assign(input, { type: 'file', accept, multiple, hidden: true });
  input.addEventListener('change', () => {
    if (input.files?.length) onFiles([...input.files]);
    input.remove();
  });
  input.addEventListener('cancel', () => input.remove());
  document.body.append(input);
  input.click();
}

app.addEventListener('submit', (e) => {
  e.preventDefault();
  if (e.target.id === 'search-form') {
    const shared = S.extractShared({ text: ui.query });
    if (shared && !/\s/.test(ui.query.trim())) addLink(shared);
    else if (SKIN && typedBookQuery()) searchBooks();
    else document.getElementById('q')?.blur();
  } else if (e.target.id === 'shelf-form') {
    saveShelf(e.target);
  } else if (e.target.id === 'llm-form') {
    saveLlmKey(document.getElementById('llm-provider').value, document.getElementById('llm-key').value, document.getElementById('llm-model').value);
  } else if (e.target.id === 'sync-form') {
    connectSync(
      document.getElementById('sync-repo').value,
      document.getElementById('sync-person').value,
      document.getElementById('sync-token').value,
    );
  }
});

// A link pasted into the search field is added at once when nothing else
// was typed there.
app.addEventListener('paste', (e) => {
  if (e.target.id !== 'q' || e.target.value.trim()) return;
  const text = e.clipboardData?.getData('text') ?? '';
  const shared = S.extractShared({ text });
  if (!shared || text.trim().split(/\s+/).length > 12) return;
  e.preventDefault();
  addLink(shared);
});

// Picking a read date ticks "read".
sheet.addEventListener('input', (e) => {
  if (e.target.id === 'f-read-day' && e.target.value) {
    const box = sheet.querySelector('input[name="read"]');
    if (box) box.checked = true;
  }
});

sheet.addEventListener('submit', (e) => {
  e.preventDefault();
  saveSheet();
  closeSheet();
});

// Escape or a tap outside the sheet: save and close.
sheet.addEventListener('cancel', (e) => {
  e.preventDefault();
  saveSheet();
  closeSheet();
});
sheet.addEventListener('click', (e) => {
  if (e.target === sheet) {
    saveSheet();
    closeSheet();
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    swRegistration?.update().catch(() => {});
    if (syncConfig) syncNow();
  } else if (sync.timer) {
    // Push pending changes before the app goes to the background.
    syncNow();
  }
});

window.addEventListener('online', () => syncNow());

// Another tab of the app changed the data.
window.addEventListener('storage', (e) => {
  if (e.key !== S.STORAGE_KEY) return;
  doc = S.loadDoc(storage);
  render();
});

// ---------- start ----------

let swRegistration = null;

try {
  history.replaceState({ screen: 'list', depth: 0 }, '');
} catch {
  // See pushNav.
}
render();
takeSharedLink();
takeSharedFile();
loadPendingFiles().then(() => {
  render();
  if (syncConfig) syncNow();
});

if ('serviceWorker' in navigator && window.isSecureContext) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // A new version took over: reload into it, unless the user is editing
    // or reading.
    if (!hadController || reloading || ui.editId || ui.view === 'reader') return;
    reloading = true;
    window.location.reload();
  });
  navigator.serviceWorker
    .register('sw.js')
    .then((reg) => {
      swRegistration = reg;
    })
    .catch(() => {});
}
