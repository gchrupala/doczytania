// Data model: saved links, their tags and state, search and merging of
// copies from several devices. Pure logic without the DOM; the time is
// passed in as an argument.
//
// The whole state is one document, the same one that is synced:
//   { doczytania: 1, items: [Item], shelves: [Shelf], tombstones: { id: deletedAt },
//     dismissed: { urlKey: at } (books recommended and turned down, see below) }
// Item:
//   id, url, title (typed or shared, may be ''), note, tags [string],
//   kind ('' = guessed from the address), status ('unread' | 'read'),
//   addedAt, updatedAt, readAt (ms or null),
//   rating (optional): 1–5 stars,
//   file (optional, a PDF sent from this app): { name, size, sha256 }; its
//     url is then the address of the file in the data repository,
//   meta (optional, filled in by the GitHub Action in the data repository):
//     { fetchedAt, title, description, site, author, date, lang, words,
//       excerpt, kind, error, isbn, cover (address of a book cover image),
//       mobile: false for a page without a phone version (no viewport),
//       reflow: the text for reading of a PDF or of such a page,
//               { path, words, pages (PDFs only), at } or { error, attempts, at } }
// Shelf: see the shelves section below.

export const DOC_VERSION = 1;
export const STORAGE_KEY = 'doczytania:v1';

export const KINDS = ['article', 'blog', 'paper', 'pdf', 'video', 'podcast', 'thread', 'book'];
export const STATUSES = ['unread', 'read'];

const MAX_TAGS = 20;
const MAX_TEXT = 2000;

export const emptyDoc = () => ({ doczytania: DOC_VERSION, items: [], shelves: [], tombstones: {}, dismissed: {} });

// ---------- addresses ----------

// Query parameters that only track where a click came from.
const TRACKING = /^(utm_\w+|fbclid|gclid|dclid|gbraid|wbraid|msclkid|mc_cid|mc_eid|igshid|igsh|si|ref_src|ref_url|_hsenc|_hsmi|mkt_tok|oly_\w+|vero_\w+|spm|share_id|smid|cmpid|ito|sh|s)$/i;
// "si", "s" and "sh" are tracking only on these hosts; elsewhere they may matter.
const SHORT_TRACKING_HOSTS = /(^|\.)(youtube\.com|youtu\.be|twitter\.com|x\.com|open\.spotify\.com|instagram\.com|threads\.net)$/i;

// A web address with tracking parameters and text fragments removed, or
// null when the input is not an http(s) address.
export function cleanUrl(input) {
  let u;
  try {
    u = new URL(String(input ?? '').trim());
  } catch {
    return null;
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  if (!u.hostname.includes('.') && u.hostname !== 'localhost') return null;
  const shortOk = SHORT_TRACKING_HOSTS.test(u.hostname);
  for (const key of [...u.searchParams.keys()]) {
    if (TRACKING.test(key) && (key.length > 2 || shortOk)) u.searchParams.delete(key);
  }
  if (u.hash.startsWith('#:~:')) u.hash = '';
  let s = u.toString();
  if (!u.search && s.endsWith('?')) s = s.slice(0, -1);
  return s;
}

// The key under which two addresses count as the same link: no scheme, no
// "www.", no fragment, no trailing slash, sorted parameters.
export function urlKey(input) {
  const clean = cleanUrl(input);
  if (!clean) return null;
  const u = new URL(clean);
  u.searchParams.sort();
  const host = u.hostname.toLowerCase().replace(/^(www|m|mobile)\./, '');
  const path = u.pathname.replace(/\/+$/, '');
  const search = u.searchParams.toString();
  return `${host}${u.port ? `:${u.port}` : ''}${path}${search ? `?${search}` : ''}`;
}

export function domainOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

const URL_IN_TEXT = /https?:\/\/[^\s<>"'«»“”]+/i;

// What another app shared (Web Share Target: title, text, url) -> { url,
// title } or null when there is no address. Android apps often put the
// address in the text, sometimes after the title.
export function extractShared({ url, title, text } = {}) {
  const fromUrl = cleanUrl(url);
  const found = String(text ?? '').match(URL_IN_TEXT);
  const fromText = found ? cleanUrl(found[0].replace(/[.,;:!?)\]]+$/, '')) : null;
  const link = fromUrl || fromText;
  if (!link) return null;
  let rest = String(text ?? '');
  if (found) rest = rest.replace(found[0], '');
  rest = rest.replace(/\s+/g, ' ').trim().replace(/[\s:–—-]+$/, '');
  const name = String(title ?? '').trim() || rest;
  return { url: link, title: name === link ? '' : name.slice(0, 300) };
}

// ---------- kinds ----------

const KIND_RULES = [
  ['video', /(^|\.)(youtube\.com|youtu\.be|vimeo\.com|ted\.com|dailymotion\.com|twitch\.tv)$/],
  ['podcast', /(^|\.)(podcasts\.apple\.com|overcast\.fm|pocketcasts\.com|podbean\.com|anchor\.fm|castbox\.fm)$/],
  ['thread', /(^|\.)(twitter\.com|x\.com|bsky\.app|threads\.net|mastodon\.social|reddit\.com|news\.ycombinator\.com|linkedin\.com|facebook\.com)$/],
  ['paper', /(^|\.)(arxiv\.org|aclanthology\.org|openreview\.net|doi\.org|semanticscholar\.org|biorxiv\.org|medrxiv\.org|psyarxiv\.com|ssrn\.com|nature\.com|science\.org|sciencedirect\.com|springer\.com|link\.springer\.com|wiley\.com|jstor\.org|pnas\.org|plos\.org|frontiersin\.org|mdpi\.com|acm\.org|ieee\.org|ieeexplore\.ieee\.org|pubmed\.ncbi\.nlm\.nih\.gov|ncbi\.nlm\.nih\.gov|researchgate\.net|proceedings\.mlr\.press|papers\.nips\.cc|neurips\.cc|isca-archive\.org|jmlr\.org|direct\.mit\.edu|cambridge\.org|tandfonline\.com|sagepub\.com|elifesciences\.org)$/],
  ['book', /(^|\.)(goodreads\.com|lubimyczytac\.pl|openlibrary\.org|books\.google\.com|gutenberg\.org)$/],
  ['blog', /(^|\.)(substack\.com|medium\.com|wordpress\.com|blogspot\.com|ghost\.io|tumblr\.com|bearblog\.dev|lesswrong\.com|github\.io|hashnode\.dev|dev\.to|beehiiv\.com|buttondown\.email)$/],
];

// The kind of a link guessed from its address and, when there are any,
// from what the Action found on the page.
export function guessKind(url, meta) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return 'article';
  }
  const host = u.hostname.toLowerCase();
  const path = u.pathname.toLowerCase();
  if (spotifyEpisode(host, path)) return 'podcast';
  for (const [kind, re] of KIND_RULES) if (re.test(host)) return kind;
  if (/\.pdf$/.test(path) || meta?.kind === 'pdf') return 'pdf';
  if (meta?.kind && KINDS.includes(meta.kind)) return meta.kind;
  if (/^blog\.|\.blog$/.test(host) || /(^|\/)(blog|blogs|posts?)(\/|$)/.test(path)) return 'blog';
  return 'article';
}

const spotifyEpisode = (host, path) => host === 'open.spotify.com' && /^\/(episode|show)\//.test(path);

export const kindOf = (item) => (KINDS.includes(item.kind) ? item.kind : guessKind(item.url, item.meta));

// ---------- tags ----------

// "Uczenie maszynowe, #NLP  ai" -> ["uczenie maszynowe", "nlp", "ai"] when
// split on commas; a list without commas is split on spaces.
export function parseTags(input) {
  const raw = Array.isArray(input) ? input : String(input ?? '').split(/[,;\n]/);
  const parts = !Array.isArray(input) && !/[,;\n]/.test(String(input ?? '')) ? String(input ?? '').split(/\s+/) : raw;
  const tags = [];
  for (const p of parts) {
    const t = String(p ?? '').normalize('NFC').replace(/\s+/g, ' ').trim().replace(/^#+\s*/, '').toLowerCase().slice(0, 40);
    if (t && !tags.includes(t)) tags.push(t);
  }
  return tags.slice(0, MAX_TAGS);
}

// ---------- ratings ----------

// 1–5 stars, or 0 for none.
export const parseRating = (x) => (Number.isInteger(Number(x)) && Number(x) >= 1 && Number(x) <= 5 ? Number(x) : 0);

// Ratings brought from Goodreads sit at the start of the note: "★★★★☆ (4/5)".
const NOTE_RATING = /^[★☆]{1,5} \(([1-5])\/5\)[ \t]*(?:\r?\n[ \t]*)*/;

export const ratingOf = (item) => item.rating || Number(NOTE_RATING.exec(item.note ?? '')?.[1] ?? 0);

// The note without a rating at its start.
export const noteOf = (item) => String(item.note ?? '').replace(NOTE_RATING, '');

export const stars = (n) => '★'.repeat(n) + '☆'.repeat(5 - n);

// ---------- titles and descriptions for display ----------

// A shared PDF often comes titled with its file name ("2601.05705.pdf");
// the page's own title is better then.
const FILE_NAME = /^[^\s/]+\.(pdf|epub|djvu|docx?|odt|rtf|txt|md|html?)$/i;
export const titleOf = (item) =>
  (FILE_NAME.test(item.title) && item.meta?.title) || item.title || item.meta?.title || item.file?.name || prettyUrl(item.url);
export const descriptionOf = (item) => item.meta?.description || '';

// The author for display: page labels that are not names go, and long
// lists (papers) are cut to the first names and "i in.".
export function authorOf(item) {
  // A number after a name is page clutter (Goodreads: "Virginia Woolf 2").
  const a = String(item.meta?.author ?? '').replace(/\s+/g, ' ').trim().replace(/(\p{L}) \d{1,3}$/u, '$1');
  if (!a || /^(about the |o )?(authors?|autor(zy|ka)?)$/i.test(a)) return '';
  if (a.length <= 60) return a;
  // Whole names when the list has separators, else whole words.
  const names = a.split(/\s*[,;]\s*/).filter(Boolean);
  let out = names.length > 1 ? names[0] : '';
  for (const name of names.slice(1)) {
    if (`${out}, ${name}`.length > 60) break;
    out = `${out}, ${name}`;
  }
  if (!out || out.length > 60) out = a.slice(0, 60).replace(/[\s,;]+[^\s,;]*$/, '');
  return `${out} i in.`;
}

export function prettyUrl(url) {
  try {
    const u = new URL(url);
    const path = decodeURIComponent(u.pathname).replace(/\/+$/, '');
    return `${u.hostname.replace(/^www\./, '')}${path}`;
  } catch {
    return String(url);
  }
}

// Minutes of reading at 220 words per minute, or null when not known.
export function readingMinutes(item) {
  const w = textOf(item)?.words ?? item.meta?.words;
  return Number.isFinite(w) && w > 0 ? Math.max(1, Math.round(w / 220)) : null;
}

// The text for reading in the app (from the Action), or null.
export const textOf = (item) => (item.meta?.reflow?.path ? item.meta.reflow : null);

// What the Action makes a text for reading from: 'pdf' (a sent file, a PDF
// link or arXiv), 'page' (a page without a phone version) or null.
export function textSource(item) {
  if (item.file) return 'pdf';
  const m = item.meta;
  if (/\.pdf$/i.test(safePath(item.url)) || /(^|\.)arxiv\.org$/.test(domainOf(item.url)) || m?.kind === 'pdf') return 'pdf';
  if (m?.finalUrl && /\.pdf$/i.test(safePath(m.finalUrl))) return 'pdf';
  return m?.mobile === false && !m.error ? 'page' : null;
}

// Waiting for its text: no text and no failed attempt yet.
export const waitingForText = (item) => !item.meta?.reflow && textSource(item) !== null;

function safePath(url) {
  try {
    return new URL(url).pathname;
  } catch {
    return '';
  }
}

// ---------- changes ----------

export function newId(now, random = Math.random) {
  return `${now.toString(36)}-${Math.floor(random() * 36 ** 6).toString(36).padStart(6, '0')}`;
}

export const findByUrl = (doc, url) => {
  const key = urlKey(url);
  return key ? doc.items.find((i) => urlKey(i.url) === key) ?? null : null;
};

// Adds a link. When the same link is already saved, it returns that one
// (moved back to unread, with the new title and tags added) instead.
// Returns { item, existed } or null when the address is not valid.
export function addItem(doc, { url, title = '', note = '', tags = [], kind = '' }, now, random) {
  const clean = cleanUrl(url);
  if (!clean) return null;
  const existing = findByUrl(doc, clean);
  if (existing) {
    const patch = { status: 'unread', readAt: null };
    if (title && !existing.title) patch.title = String(title).slice(0, 300);
    const more = parseTags(tags);
    if (more.length) patch.tags = parseTags([...existing.tags, ...more]);
    updateItem(doc, existing.id, patch, now);
    return { item: existing, existed: true };
  }
  const item = {
    id: newId(now, random),
    url: clean,
    title: String(title ?? '').trim().slice(0, 300),
    note: String(note ?? '').slice(0, MAX_TEXT),
    tags: parseTags(tags),
    kind: KINDS.includes(kind) ? kind : '',
    status: 'unread',
    addedAt: now,
    updatedAt: now,
    readAt: null,
  };
  doc.items.push(item);
  return { item, existed: false };
}

// Adds a PDF file. fileUrl(id) gives the address of the file in the data
// repository. The same file (by its SHA-256) is not added twice: the saved
// one comes back to unread. Returns { item, existed }.
export function addFile(doc, { name, size, sha256, title = '' }, fileUrl, now, random) {
  const existing = doc.items.find((i) => i.file?.sha256 && i.file.sha256 === sha256);
  if (existing) {
    updateItem(doc, existing.id, { status: 'unread' }, now);
    return { item: existing, existed: true };
  }
  const id = newId(now, random);
  const item = {
    id,
    url: cleanUrl(fileUrl(id)),
    title: String(title ?? '').trim().slice(0, 300),
    note: '',
    tags: [],
    kind: '',
    status: 'unread',
    addedAt: now,
    updatedAt: now,
    readAt: null,
    file: parseFile({ name, size, sha256 }),
  };
  doc.items.push(item);
  return { item, existed: false };
}

// Changes the fields in patch that differ; stamps updatedAt when anything
// changed. Returns the item or null.
export function updateItem(doc, id, patch, now) {
  const item = doc.items.find((i) => i.id === id);
  if (!item) return null;
  const next = { ...item };
  if ('title' in patch) next.title = String(patch.title ?? '').trim().slice(0, 300);
  if ('note' in patch) next.note = String(patch.note ?? '').slice(0, MAX_TEXT);
  if ('rating' in patch) {
    const r = parseRating(patch.rating);
    if (r) next.rating = r;
    else delete next.rating;
    next.note = noteOf(next); // the rating now has its own field
  }
  if ('tags' in patch) next.tags = parseTags(patch.tags);
  if ('kind' in patch) next.kind = KINDS.includes(patch.kind) ? patch.kind : '';
  // A sent file keeps its address: it is where the file is.
  if ('url' in patch && !item.file) next.url = cleanUrl(patch.url) ?? item.url;
  if ('status' in patch && STATUSES.includes(patch.status)) {
    next.status = patch.status;
    next.readAt = patch.status === 'read' ? (item.status === 'read' ? item.readAt : now) : null;
  }
  // A read date picked by hand (ms, or null for none).
  if ('readAt' in patch && next.status === 'read') next.readAt = Number.isFinite(patch.readAt) ? patch.readAt : null;
  if (stableJson(next) === stableJson(item)) return item;
  if (next.url !== item.url) delete next.meta; // the Action fetches the new page
  next.updatedAt = Math.max(now, item.updatedAt + 1);
  Object.keys(item).forEach((k) => delete item[k]);
  Object.assign(item, next);
  return item;
}

export const toggleRead = (doc, id, now) => {
  const item = doc.items.find((i) => i.id === id);
  return item ? updateItem(doc, id, { status: item.status === 'read' ? 'unread' : 'read' }, now) : null;
};

// Deletes a link and leaves a tombstone, so other devices delete it too.
export function deleteItem(doc, id, now) {
  const i = doc.items.findIndex((x) => x.id === id);
  if (i < 0) return null;
  const [item] = doc.items.splice(i, 1);
  doc.tombstones[id] = now;
  return item;
}

// Undoes deleteItem (right after it, on the same device).
export function restoreItem(doc, item) {
  delete doc.tombstones[item.id];
  if (!doc.items.some((i) => i.id === item.id)) doc.items.push(item);
}

// Renames a tag on every link, or removes it when the new name is empty.
export function renameTag(doc, from, to, now) {
  const [target] = parseTags([to]);
  let n = 0;
  for (const item of doc.items) {
    if (!item.tags.includes(from)) continue;
    const tags = item.tags.map((t) => (t === from ? target : t)).filter(Boolean);
    updateItem(doc, item.id, { tags }, now);
    n++;
  }
  return n;
}

// ---------- reading and lists ----------

// Tags with the number of links, most used first.
export function tagCounts(items) {
  const counts = new Map();
  for (const i of items) for (const t of i.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pl'));
}

export function kindCounts(items) {
  const counts = new Map();
  for (const i of items) {
    const k = kindOf(i);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return KINDS.filter((k) => counts.has(k)).map((k) => [k, counts.get(k)]);
}

// Lower case without accents, for search: "Łódź" -> "lodz".
export function fold(s) {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/ł/g, 'l')
    .replace(/Ł/g, 'l')
    .toLowerCase();
}

function haystack(item) {
  const m = item.meta ?? {};
  return fold(
    [item.title, item.url, domainOf(item.url), item.file?.name, item.note, item.tags.join(' '), m.title, m.description, m.site, m.author, m.excerpt]
      .filter(Boolean)
      .join(' \n '),
  );
}

// The links that match the filters, newest first (read ones by the time
// they were read). query: words that must all occur, in any field; "#tag"
// requires the tag. status: 'unread' | 'read' | 'all'. kinds: any of these
// (kind: just one).
export function filterItems(items, { query = '', status = 'all', kind = '', kinds = [], tag = '' } = {}) {
  const wanted = kinds.length ? kinds : kind ? [kind] : [];
  const words = [];
  const tags = tag ? [tag] : [];
  for (const w of String(query).trim().split(/\s+/).filter(Boolean)) {
    if (w.startsWith('#') && w.length > 1) tags.push(...parseTags([w]));
    else words.push(fold(w));
  }
  const out = items.filter(
    (i) =>
      (status === 'all' || i.status === status) &&
      (!wanted.length || wanted.includes(kindOf(i))) &&
      tags.every((t) => i.tags.includes(t)) &&
      (!words.length || ((h) => words.every((w) => h.includes(w)))(haystack(i))),
  );
  const when = (i) => (status === 'read' ? (i.readAt ?? i.addedAt) : i.addedAt);
  return out.sort((a, b) => when(b) - when(a) || (a.id < b.id ? 1 : -1));
}

// ---------- shelves ----------
//
// A shelf is a saved choice of links, such as the books read, that can be
// published as a page anyone with the address can see (see js/sync.js and
// polka.html). Shelf:
//   id, name, slug (its name in the public address), description,
//   kind ('' = any), status ('read' | 'unread' | 'all'),
//   tags [string] (a link needs all of them), notes (publish the ratings and notes),
//   public, createdAt, updatedAt

export const SHELF_STATUSES = ['read', 'unread', 'all'];
export const SHELF_FORMAT = 1;

// "Przeczytane książki 2026" -> "przeczytane-ksiazki-2026": for addresses.
export function slugify(input) {
  return fold(input)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+/, '')
    .slice(0, 60)
    .replace(/-+$/, '');
}

function uniqueSlug(doc, wanted, exceptId) {
  const base = slugify(wanted) || 'polka';
  const taken = new Set(doc.shelves.filter((s) => s.id !== exceptId).map((s) => s.slug));
  let slug = base;
  for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;
  return slug;
}

function applyShelfPatch(shelf, patch) {
  if ('name' in patch) shelf.name = String(patch.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 100) || 'Półka';
  if ('description' in patch) shelf.description = String(patch.description ?? '').trim().slice(0, 500);
  if ('kind' in patch) shelf.kind = KINDS.includes(patch.kind) ? patch.kind : '';
  if ('status' in patch) shelf.status = SHELF_STATUSES.includes(patch.status) ? patch.status : 'all';
  if ('tags' in patch) shelf.tags = parseTags(patch.tags);
  if ('notes' in patch) shelf.notes = Boolean(patch.notes);
  if ('public' in patch) shelf.public = Boolean(patch.public);
}

// A new shelf; without fields, the books read. The slug comes from the
// name unless one is given, and is unique among the shelves.
export function addShelf(doc, fields, now, random) {
  const shelf = {
    id: newId(now, random),
    name: '',
    slug: '',
    description: '',
    kind: 'book',
    status: 'read',
    tags: [],
    notes: false,
    public: false,
    createdAt: now,
    updatedAt: now,
  };
  applyShelfPatch(shelf, { name: 'Przeczytane książki', ...fields });
  shelf.slug = uniqueSlug(doc, fields?.slug || shelf.name, shelf.id);
  doc.shelves.push(shelf);
  return shelf;
}

// Changes the fields in patch; stamps updatedAt when anything changed. An
// empty slug in patch makes one from the name.
export function updateShelf(doc, id, patch, now) {
  const shelf = doc.shelves.find((s) => s.id === id);
  if (!shelf) return null;
  const next = { ...shelf };
  applyShelfPatch(next, patch);
  if ('slug' in patch) next.slug = uniqueSlug(doc, patch.slug || next.name, id);
  if (stableJson(next) === stableJson(shelf)) return shelf;
  next.updatedAt = Math.max(now, shelf.updatedAt + 1);
  Object.assign(shelf, next);
  return shelf;
}

// Deletes a shelf and leaves a tombstone, as for links.
export function deleteShelf(doc, id, now) {
  const i = doc.shelves.findIndex((s) => s.id === id);
  if (i < 0) return null;
  const [shelf] = doc.shelves.splice(i, 1);
  doc.tombstones[id] = now;
  return shelf;
}

// Links with this tag never go on a shelf.
export const PRIVATE_TAG = 'prywatne';

// The links on a shelf, newest first (read ones by when they were read).
// Sent files are left out: their address is in the private repository.
// So are links tagged PRIVATE_TAG.
export function shelfItems(items, shelf) {
  return filterItems(
    items.filter((i) => !i.file && !i.tags.includes(PRIVATE_TAG) && shelf.tags.every((t) => i.tags.includes(t))),
    { status: shelf.status, kind: shelf.kind },
  );
}

// What a public shelf shows: no tags, ids, page texts or private files; the
// ratings and notes only when the shelf says so. The same document gives the same
// result on every device, so they do not publish over each other.
export function publicShelf(items, shelf) {
  const list = shelfItems(items, shelf);
  let changedAt = shelf.updatedAt;
  const out = list.map((i) => {
    const m = i.meta ?? {};
    changedAt = Math.max(changedAt, i.readAt ?? 0, i.addedAt);
    const x = { title: titleOf(i), url: i.url, kind: kindOf(i), status: i.status, addedAt: i.addedAt };
    if (i.readAt) x.readAt = i.readAt;
    if (authorOf(i)) x.author = authorOf(i);
    if (m.date) x.date = m.date;
    if (m.site) x.site = m.site;
    if (m.description) x.description = m.description.slice(0, 300);
    if (m.cover) x.cover = m.cover;
    if (shelf.notes && ratingOf(i)) x.rating = ratingOf(i);
    if (shelf.notes && noteOf(i)) x.note = noteOf(i);
    return x;
  });
  const doc = { doczytaniaShelf: SHELF_FORMAT, name: shelf.name, kind: shelf.kind, status: shelf.status, changedAt, items: out };
  if (shelf.description) doc.description = shelf.description;
  return doc;
}

// The files of the public shelves: { "<slug>.json": text }. Of two shelves
// with the same slug (made on two devices at once) the older one wins.
export function shelfFiles(doc) {
  const files = {};
  const shelves = doc.shelves.filter((s) => s.public).sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1));
  for (const shelf of shelves) {
    const name = `${shelf.slug}.json`;
    if (!(name in files)) files[name] = `${JSON.stringify(publicShelf(doc.items, shelf), null, 1)}\n`;
  }
  return files;
}

// ---------- books from Open Library ----------
//
// A book is found by title or author in the Open Library search (no key,
// open to pages on any site). Each result is a work; its first edition in
// the answer is the one that best matches the query, so a Polish title
// gives the Polish edition: its title, cover and ISBN. The address is the
// work's page, the same for every edition. The answer is untrusted: only
// short strings, a work key, ISBNs and a numeric cover id are kept.
// Book: { url, title, workTitle (when it differs), author, year, cover, isbn }
//
// A language (an ISO 639-1 code) makes the search show each work in its
// edition in that language; the works found stay the same. A work without
// such an edition comes in some other one, so it then takes the edition
// that matches the words typed (booksInLanguage).

const OPEN_LIBRARY = 'https://openlibrary.org';
const BOOK_FIELDS = [
  'key',
  'title',
  'author_name',
  'first_publish_year',
  'cover_i',
  'subject',
  'ratings_average',
  'ratings_count',
  'already_read_count',
  'want_to_read_count',
  'editions',
  'editions.key',
  'editions.title',
  'editions.isbn',
  'editions.cover_i',
  'editions.language',
].join(',');
export const BOOK_RESULTS = 10;

// The languages offered for book editions: ISO 639-1, as the search takes
// them, and the MARC code of the language of an edition in its answer.
const MARC = {
  ar: 'ara', be: 'bel', bg: 'bul', ca: 'cat', cs: 'cze', cy: 'wel', da: 'dan', de: 'ger', el: 'gre', en: 'eng',
  eo: 'epo', es: 'spa', et: 'est', eu: 'baq', fa: 'per', fi: 'fin', fr: 'fre', ga: 'gle', gl: 'glg', he: 'heb',
  hi: 'hin', hr: 'hrv', hu: 'hun', hy: 'arm', id: 'ind', is: 'ice', it: 'ita', ja: 'jpn', ka: 'geo', ko: 'kor',
  la: 'lat', lt: 'lit', lv: 'lav', mk: 'mac', nl: 'dut', no: 'nor', pl: 'pol', pt: 'por', ro: 'rum', ru: 'rus',
  sk: 'slo', sl: 'slv', sq: 'alb', sr: 'srp', sv: 'swe', tr: 'tur', uk: 'ukr', vi: 'vie', yi: 'yid', zh: 'chi',
};
export const BOOK_LANGUAGES = Object.keys(MARC);
const MAX_LANGUAGES = 20;

// The languages one reads: known codes, each once, in the order given.
// Language tags ("en-GB") count as their language.
export function parseLanguages(list) {
  const out = [];
  for (const x of Array.isArray(list) ? list : []) {
    const code = String(x ?? '').toLowerCase().split(/[-_]/)[0];
    if (code === 'nb' || code === 'nn') {
      if (!out.includes('no')) out.push('no');
    } else if (BOOK_LANGUAGES.includes(code) && !out.includes(code)) out.push(code);
  }
  return out.slice(0, MAX_LANGUAGES);
}

// Before any are chosen: Polish and the languages of the browser.
export const defaultLanguages = (browser) => parseLanguages(['pl', ...(Array.isArray(browser) ? browser : [])]);

// The words of a search for a book: not a "#tag" filter and at least two letters.
export function bookQuery(input) {
  const q = String(input ?? '').replace(/\s+/g, ' ').trim();
  return q.length >= 2 && !/(^|\s)#/.test(q) ? q.slice(0, 200) : '';
}

// The search address; lang ('' for none) picks the language of the editions.
export function bookSearchUrl(input, { lang = '', limit = BOOK_RESULTS } = {}) {
  const q = bookQuery(input);
  if (!q) return null;
  const params = new URLSearchParams({ q, limit: String(limit), fields: BOOK_FIELDS });
  if (BOOK_LANGUAGES.includes(lang)) params.set('lang', lang);
  return `${OPEN_LIBRARY}/search.json?${params}`;
}

const shortText = (x, max) => (typeof x === 'string' ? x.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const coverUrl = (id) => (Number.isInteger(id) && id > 0 ? `https://covers.openlibrary.org/b/id/${id}-M.jpg` : '');

// The books in an answer of the search, in its order, each work once.
// With lang (that of the search), a book whose edition is not in that
// language is marked otherLanguage. Subjects and the numbers of readers and
// ratings, when the answer has them, are kept for recommendations; addBook
// does not save them.
export function parseBooks(json, lang = '') {
  const docs = isObj(json) && Array.isArray(json.docs) ? json.docs : [];
  const out = [];
  const seen = new Set();
  for (const d of docs) {
    const work = isObj(d) && typeof d.key === 'string' ? /^\/works\/OL\d+W$/.exec(d.key)?.[0] : null;
    if (!work || seen.has(work)) continue;
    const eds = isObj(d.editions) && Array.isArray(d.editions.docs) ? d.editions.docs : [];
    const ed = isObj(eds[0]) ? eds[0] : {};
    const workTitle = shortText(d.title, 300);
    const title = shortText(ed.title, 300) || workTitle;
    if (!title) continue;
    seen.add(work);
    // Narrators, translators and the like are not authors.
    const authors = Array.isArray(d.author_name)
      ? [...new Set(d.author_name.map((a) => shortText(a, 100)).filter((a) => a && !/\((narrator|reader|translator|illustrator|editor|foreword|introduction|afterword)/i.test(a)))]
      : [];
    const book = { url: `${OPEN_LIBRARY}${work}`, title, author: authors.slice(0, 3).join(', ') };
    if (workTitle && workTitle !== title) book.workTitle = workTitle;
    const year = d.first_publish_year;
    if (Number.isInteger(year) && year > 0 && year < 3000) book.year = year;
    const cover = coverUrl(ed.cover_i) || coverUrl(d.cover_i);
    if (cover) book.cover = cover;
    const isbns = Array.isArray(ed.isbn) ? ed.isbn.filter((i) => typeof i === 'string' && /^(\d{9}[\dX]|\d{13})$/.test(i)) : [];
    const isbn = isbns.find((i) => i.length === 13) ?? isbns[0];
    if (isbn) book.isbn = isbn;
    if (MARC[lang] && !(Array.isArray(ed.language) && ed.language.includes(MARC[lang]))) book.otherLanguage = true;
    const subjects = Array.isArray(d.subject) ? d.subject.map((x) => shortText(x, 100)).filter(Boolean).slice(0, MAX_SUBJECTS) : [];
    if (subjects.length) book.subjects = subjects;
    const readers = ['already_read_count', 'want_to_read_count'].reduce((n, k) => n + (Number.isInteger(d[k]) && d[k] > 0 ? d[k] : 0), 0);
    if (readers) book.readers = readers;
    if (Number.isInteger(d.ratings_count) && d.ratings_count > 0 && Number.isFinite(d.ratings_average) && d.ratings_average >= 1 && d.ratings_average <= 5) {
      book.ratings = { average: Math.round(d.ratings_average * 100) / 100, count: d.ratings_count };
    }
    out.push(book);
  }
  return out;
}

// The books of a search in a language, where a work without an edition in
// it takes the one of the same search without a language (typed).
export function booksInLanguage(inLanguage, typed) {
  const byUrl = new Map(typed.map((b) => [b.url, b]));
  return inLanguage.map(({ otherLanguage, ...book }) => (otherLanguage && byUrl.get(book.url)) || book);
}

// A title without its subtitle or edition note, for comparing.
const mainTitle = (t) =>
  fold(t)
    .split(/\s*[:([]/)[0]
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

// The book as already on the list: the same page, or a book with the same
// title (without a subtitle) by, when both name one, an author of the same
// surname. Or null.
export function bookOnList(items, book) {
  const key = urlKey(book.url);
  const same = items.find((i) => urlKey(i.url) === key);
  if (same) return same;
  const titles = new Set([book.title, book.workTitle].filter(Boolean).map(mainTitle).filter(Boolean));
  const surname = fold(String(book.author ?? '').split(',')[0]).trim().split(/\s+/).pop();
  return (
    items.find((i) => {
      if (kindOf(i) !== 'book' || !titles.has(mainTitle(titleOf(i)))) return false;
      const author = fold(i.meta?.author ?? '');
      return !surname || !author || author.includes(surname);
    }) ?? null
  );
}

// Adds a book found in Open Library. Its author, year, cover and ISBN are
// its page data at once (fetched now), so the Action has nothing to fetch;
// mobile: true (Open Library pages have a phone version) spares it the
// check it makes once for every page without one.
// Returns { item, existed } as addItem.
export function addBook(doc, book, now, random) {
  const res = addItem(doc, { url: book?.url, title: book?.title, kind: 'book' }, now, random);
  if (!res || res.item.meta) return res;
  const meta = parseMeta({
    fetchedAt: now,
    title: book.title,
    site: 'Open Library',
    kind: 'book',
    author: book.author,
    date: book.year ? String(book.year) : '',
    cover: book.cover,
    isbn: book.isbn,
    mobile: true,
  });
  res.item.meta = meta;
  return res;
}

// ---------- recommendations ----------
//
// Books like the ones on the list, found in Open Library. Books there have
// subjects ("Science fiction", "Space ships -- Fiction"). The subjects of
// the books rated high, read or waiting to be read add up to a profile (a
// low rating counts against its subjects), and the books found under its
// strongest subjects and authors are ranked by how well they match it. The
// subjects of the books on the list are looked up from the app and kept on
// the device, not in the document. A recommendation turned down goes into
// doc.dismissed, so no device recommends it again.

const MAX_SUBJECTS = 40;
const TERMS_PER_BOOK = 15;
export const MAX_SEEDS = 24;
export const RECOMMENDATIONS = 20;
const MAX_DISMISSED = 1000;

// Parts of subjects that say nothing about what a book is about (folded).
const GENERIC_TERMS = new Set([
  'fiction', 'general', 'literature', 'novel', 'novels', 'roman', 'romans', 'powiesc', 'literatura', 'proza', 'fiction general',
  'accessible book', 'protected daisy', 'in library', 'large type books', 'lending library', 'open library staff picks',
  'translations into english', 'translations into polish', 'english language', 'fiction in english', 'long now manual for civilization',
  'internet archive wishlist', 'overdrive', 'textbooks', 'readers', 'popular works', 'specimens', 'criticism and interpretation',
  'history and criticism', 'juvenile literature', 'translations', 'nonfiction', 'non-fiction', 'new york times bestseller',
  'new york times reviewed', 'bestsellers', 'bestseller', 'open syllabus project', 'official', 'early works to 1800',
  'large print books', 'juvenile nonfiction', 'juvenile fiction',
]);
const NOT_A_TERM = /^(nyt|award|series|reading level|grade \d|translations into|new york times)|language materials$|[:=]|^\d/;
// Broad subjects that say little on their own: a book about a pogrom and a
// diary of a schoolboy share "Diaries" and "Families" (folded).
const WEAK_TERMS = new Set([
  'families', 'family', 'family life', 'interpersonal relations', 'friendship', 'friends', 'love', 'life', 'women', 'men',
  'children', 'child', 'youth', 'diaries', 'schools', 'history', 'biography', 'social life and customs', 'manners and customs',
  'politics and government', 'social conditions', 'civilization', 'correspondence', 'anecdotes', 'humor', 'humorous stories',
  'description and travel', 'travel', 'memoir', 'psychology', 'philosophy', 'social aspects', 'english', 'american',
]);
export const termPrior = (key) => (WEAK_TERMS.has(key) ? 0.3 : 1);

// Books for children or young people: their own catalogue labels, not
// "Juvenile literature", which Open Library also gives books for adults
// with an edition for the young.
const FOR_CHILDREN = /juvenile fiction|children'?s (stories|fiction|books|literature|poetry)|picture books|young adult (fiction|literature)|board books|stories in rhyme|nursery rhymes|dla dzieci|dla mlodziezy|kinderbuch|jeunesse|literatura infantil|literatura juvenil/;
export const forChildren = (subjects) => (Array.isArray(subjects) ? subjects : []).some((s) => typeof s === 'string' && FOR_CHILDREN.test(fold(s)));

// Fiction or not, from the subjects: 'fiction', 'nonfiction', or '' when
// they say too little.
const FICTION = /\bfiction\b|\bficcion\b|\bnovela\b|\bnovels?\b|\bpowiesc|\bshort stories\b|\bopowiadania\b|\bfantasy\b/;
const NONFICTION = /\bnon-?fiction\b/;
export function formOf(subjects) {
  let fiction = 0;
  let non = 0;
  for (const s of Array.isArray(subjects) ? subjects : []) {
    const f = fold(s);
    if (NONFICTION.test(f)) non += 1;
    else if (FICTION.test(f)) fiction += 1;
  }
  if (fiction > non) return 'fiction';
  return non || subjectTerms(subjects).length >= 3 ? 'nonfiction' : '';
}
// "Lem, Stanisław, 1921-2006": a person, not a subject.
const PERSON_SUBJECT = /,\s*(\d{4}-(\d{4})?|-\d{4})\.?$/;

// The subjects of a book as terms to compare: each part of a subject once
// ("Fiction, science fiction, general" -> science fiction), generic parts
// and catalogue labels left out. [{ key (folded), label }]
export function subjectTerms(subjects) {
  const out = [];
  const seen = new Set();
  for (const subject of Array.isArray(subjects) ? subjects : []) {
    if (typeof subject !== 'string' || /^[a-z_]+:/i.test(subject.trim()) || PERSON_SUBJECT.test(subject.trim())) continue;
    for (const part of subject.split(/\s*(?:--|[,;()[\]]|\s\/\s)\s*/)) {
      const label = part.replace(/\s+/g, ' ').trim().replace(/\.$/, '');
      const key = fold(label).replace(/[^\p{L}\p{N}&' -]+/gu, ' ').replace(/\s+/g, ' ').trim();
      if (key.length < 3 || GENERIC_TERMS.has(key) || NOT_A_TERM.test(key) || seen.has(key)) continue;
      seen.add(key);
      out.push({ key, label: label.slice(0, 60) });
      if (out.length >= TERMS_PER_BOOK) return out;
    }
  }
  return out;
}

// How much a book on the list says about one's taste: high ratings most,
// a low one against.
export function bookWeight(item) {
  const r = ratingOf(item);
  if (r) return [0, -1, -0.5, 0.5, 2, 3][r];
  return item.status === 'read' ? 1 : 0.6;
}

// The Open Library work of an address, "OL…W", or null.
export const workOf = (url) => /^https:\/\/openlibrary\.org\/works\/(OL\d+W)(\/|$)/.exec(String(url ?? ''))?.[1] ?? null;

// Under which key the subjects of a book are kept on the device.
export const subjectKey = (item) => workOf(item.url) ?? urlKey(item.url) ?? item.id;

// The books whose subjects make the profile: the one asked for, or those
// that say most about one's taste (then the latest), at most max.
export function recommendationSeeds(items, { seedId = null, max = MAX_SEEDS } = {}) {
  const books = items.filter((i) => kindOf(i) === 'book');
  if (seedId) return books.filter((i) => i.id === seedId);
  const when = (i) => i.readAt ?? i.addedAt;
  return books
    .filter((i) => bookWeight(i) > 0)
    .sort((a, b) => bookWeight(b) - bookWeight(a) || when(b) - when(a) || (a.id < b.id ? -1 : 1))
    .slice(0, max);
}

// The periods the books recommendations come from can be limited to, in
// days, shortest first; 0 for any time.
export const REC_PERIODS = [7, 14, 30, 60, 90, 180, 365, 730, 1825, 0];
// The lowest ratings they can be limited to; 0 for any (unrated too).
export const REC_RATINGS = [0, 3, 4, 5];

// The books recommendations come from: those added (date 'added') or read
// (date 'read') in the last `days` days, or any time when days is 0; with
// the tag and at least the rating, when given. Books only; '' as date for
// all of them.
export function recommendationBooks(items, { date = '', days = 0, tag = '', rating = 0 } = {}, now) {
  const since = days > 0 ? now - days * 86400000 : -Infinity;
  return items.filter((i) => {
    if (kindOf(i) !== 'book' || (tag && !i.tags.includes(tag))) return false;
    if (rating && ratingOf(i) < rating) return false;
    if (date === 'read') return i.status === 'read' && (i.readAt ?? (days > 0 ? -Infinity : 0)) >= since;
    if (date === 'added') return i.addedAt >= since;
    return true;
  });
}

const authorNames = (item) =>
  String(item.meta?.author ?? '')
    .split(/\s*[,;&]\s*|\s+(?:i|and)\s+/)
    .map((a) => a.replace(/\s+/g, ' ').trim())
    .filter((a) => a.length > 2)
    .slice(0, 2);

const titleText = (t) => String(t ?? '').split(/\s*[:([]/)[0].replace(/\s+/g, ' ').trim();

// The search that finds a book of the list in Open Library, for its
// subjects: its title without a subtitle and its first author. Null when it
// has no title.
export function subjectLookupUrl(item) {
  const title = titleText(titleOf(item));
  if (title.length < 2) return null;
  const q = [title, authorNames(item)[0]].filter(Boolean).join(' ').slice(0, 200);
  const params = new URLSearchParams({ q, limit: '5', fields: 'key,title,author_name,subject' });
  return `${OPEN_LIBRARY}/search.json?${params}`;
}

// The subjects of a book of the list from that search: of its own work when
// the answer has it, else of a book of the same title and author. [] when
// it is not there.
export const parseSubjectLookup = (json, item) => findWork(json, item)?.subjects ?? [];

// The book of the list in that search (as from parseBooks): its own work
// when the answer has it, else a book of the same title and author; null.
export const findWork = (json, item) => findWorks(json, item)[0] ?? null;

// All such books, its own work first: Open Library often has one book as
// several works, of which only one has a description.
export function findWorks(json, item) {
  const books = parseBooks(json);
  const work = workOf(item.url);
  const own = books.filter((b) => work && workOf(b.url) === work);
  return [...own, ...books.filter((b) => !own.includes(b) && bookOnList([{ ...item, kind: 'book' }], b))];
}

// ---------- descriptions of books ----------
//
// A book from Open Library comes without a description (the search gives
// none), so the description of its work is looked up: when the book is
// added, and for the books of the list without one when asked (settings).
// It goes into meta.description, where a page's description is, with
// meta.fetchedAt moved on, so other devices take it. A book whose address
// is not a work of Open Library is looked up by its ISBN (isbnJsonUrl,
// editionWorkUrl), then by title and author (subjectLookupUrl, findWorks).
// Only books with page data (meta) without an error: the data repository's
// Action fills in the others and would replace a description added to them.

const DESCRIPTION_MAX = 1000; // as parseMeta keeps

// A short line is no description: books imported from Goodreads have only
// facts ("149 str. · Anchor" however long the publisher, a publisher) or
// the first words of one, cut off ("Can octopuses feel pain and pleasure?
// What about crabs,…"). A short sentence is one.
const STUB_MAX = 60;
const PAGES = /^\d+\s*(?:str\.|s\.|pp?\.|pages?)(?:\s*·.*)?$/i;
const CUT_OFF = /(?:…|\.\.\.)$/;
export const stubDescription = (text) => {
  const t = String(text ?? '').trim();
  if (t.includes('\n')) return false;
  if (!t || PAGES.test(t)) return true;
  return t.length < STUB_MAX && (CUT_OFF.test(t) || !/[.!?]["”’)]?$/.test(t));
};

// Such facts stay after the description; a cut-off beginning does not.
const keptFacts = (text) => {
  const t = String(text ?? '').trim();
  return stubDescription(t) && !CUT_OFF.test(t) ? t : '';
};

// Whether a book may get a description from Open Library.
export const describable = (item) =>
  kindOf(item) === 'book' && Boolean(item.meta) && !item.meta.error && stubDescription(item.meta.description);

// The work of a book (or of a book from a search) as JSON, with its
// description; null when its address is not a work.
export function workJsonUrl(item) {
  const work = workOf(item?.url);
  return work ? `${OPEN_LIBRARY}/works/${work}.json` : null;
}

// The edition with the book's ISBN as JSON (Open Library redirects it to
// /books/OL…M.json): its work, sometimes its own description. Null without
// an ISBN.
export function isbnJsonUrl(item) {
  const isbn = String(item?.meta?.isbn ?? '').replace(/[\s-]/g, '').toUpperCase();
  return /^(\d{9}[\dX]|\d{13})$/.test(isbn) ? `${OPEN_LIBRARY}/isbn/${isbn}.json` : null;
}

// Whether two titles name the same book: most words of the shorter one
// (without its subtitle) in the other: "Einstein's Clocks, Poincare's Maps"
// and "Einstein's Clocks and Poincaré's Maps: Empires of Time". An ISBN may
// be another book's: Open Library has "Danubio" by Magris with the ISBN of
// Grimm's tales. As same_title in the data repository's Action.
const titleWords = (t) =>
  new Set(
    fold(t)
      .split(/\s*[:([]/)[0]
      .split(/[^\p{L}\p{N}]+/u)
      .filter((w) => w.length > 1),
  );
export function sameTitle(a, b) {
  const x = titleWords(a);
  const y = titleWords(b);
  const common = [...x].filter((w) => y.has(w)).length;
  return x.size > 0 && y.size > 0 && common >= 0.6 * Math.min(x.size, y.size);
}

// The work of that edition as JSON, or null.
export function editionWorkUrl(json) {
  const key = isObj(json) && Array.isArray(json.works) && isObj(json.works[0]) ? json.works[0].key : '';
  const work = /^\/works\/(OL\d+W)$/.exec(String(key ?? ''))?.[1];
  return work ? `${OPEN_LIBRARY}/works/${work}.json` : null;
}

// Credits at the end of a description: "--P. [2] of cover.",
// "--Provided by publisher.", "-- Back cover", a bare "--".
const DESCRIPTION_CREDIT =
  /\s*--\s*(?:p\.\s*\[?\d+\]?\s*of cover|provided by publisher|(?:from )?(?:the )?publisher(?:'s)?(?: description| summary)?|(?:from )?(?:the )?(?:book )?jacket(?: flap)?|(?:back |front )?cover|amazon(?:\.com)?|goodreads(?:\.com)?|wikipedia)?\.?\s*$/i;
const ENTITIES = { amp: '&', quot: '"', apos: "'", '#39': "'", nbsp: ' ', lt: '<', gt: '>' };

// The description of a work (Open Library's JSON) as plain text: without
// Markdown and HTML, links, notes after a rule ("Also contained in"),
// credits and quotes around the whole; paragraphs apart by a blank line; at
// most DESCRIPTION_MAX characters, cut after a sentence if it can be. '' when
// there is none.
export function parseWorkDescription(json) {
  const raw = isObj(json) ? (isObj(json.description) ? json.description.value : json.description) : '';
  if (typeof raw !== 'string') return '';
  let text = raw
    .replace(/\r\n?/g, '\n')
    .split(/\n[ \t]*-{3,}[ \t]*(?:\n|$)/)[0]
    .replace(/^[ \t]*\[[^\]\n]*\]:[ \t]*\S+.*$/gm, '')
    .replace(/\(?\[source\]\[[^\]]*\]\)?/gi, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]\n]+)\]\([^)\s]*\)/g, '$1')
    .replace(/\[([^\]\n]+)\]\[[^\]]*\]/g, '$1')
    .replace(/<br\s*\/?>|<\/p>/gi, '\n\n')
    .replace(/<[^>\n]+>/g, '')
    .replace(/&(amp|quot|apos|#39|nbsp|lt|gt);/g, (_, e) => ENTITIES[e])
    .replace(/(\*\*|__)(\S(?:[^*_\n]*\S)?)\1/g, '$2')
    .replace(DESCRIPTION_CREDIT, '')
    // The subtitle, which the list shows already.
    .replace(/^\s*subtitle:[^\n]*\n/i, '');
  let paragraphs = text
    .split(/\n\s*\n/)
    .map((x) => x.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  text = paragraphs.join('\n\n');
  // Quoted from a cover as a whole.
  const quoted = /^["“](.*)["”]$/s.exec(text);
  if (quoted && !/["“”]/.test(quoted[1])) text = quoted[1].trim();
  return cutText(text, DESCRIPTION_MAX);
}

// At most max characters, cut after a sentence if it can be, else after a
// word with "…".
function cutText(text, max) {
  if (text.length <= max) return text;
  const head = text.slice(0, max - 1);
  const sentence = head.search(/[.!?…]["”’)]?\s[^.!?…]*$/);
  if (sentence > max / 2) return head.slice(0, sentence + 1 + (/["”’)]/.test(head[sentence + 1]) ? 1 : 0)).trim();
  return `${head.replace(/\s+\S*$/, '')}…`;
}

// The description from Open Library into a book's page data, where it has
// none, followed by the facts that were there; whether it changed. now:
// when it was looked up.
export function setDescription(doc, id, text, now) {
  const item = doc.items.find((i) => i.id === id);
  const synopsis = String(text ?? '').trim();
  if (!item || !synopsis || !describable(item)) return false;
  const facts = keptFacts(item.meta.description);
  const description = [cutText(synopsis, DESCRIPTION_MAX - (facts ? facts.length + 2 : 0)), facts].filter(Boolean).join('\n\n');
  // One that would still count as none would be looked up again and again.
  if (stubDescription(description)) return false;
  item.meta = { ...item.meta, description, fetchedAt: Math.max(now, item.meta.fetchedAt + 1) };
  return true;
}

// The taste of the list: subjects and authors with weights summed over the
// books (a book's weight spread over its subjects), and for each the books
// it comes from, strongest first. subjectsOf(item): the subjects of a book
// in Open Library, or null when not known. weightOf: bookWeight, or another
// (the same for all, for books like one).
export function tasteProfile(items, subjectsOf, weightOf = bookWeight) {
  const terms = new Map();
  const authors = new Map();
  const books = new Map();
  const add = (map, key, label, id, w) => {
    const entry = map.get(key) ?? { key, label, weight: 0, books: [] };
    entry.weight += w;
    if (w > 0) entry.books.push([id, w]);
    map.set(key, entry);
  };
  for (const item of items) {
    if (kindOf(item) !== 'book') continue;
    const w = weightOf(item);
    if (!w) continue;
    const subjects = subjectsOf(item) ?? [];
    const found = subjectTerms(subjects);
    // A book counts as much whatever the number of its subjects: a well
    // catalogued one does not outweigh the others. Broad subjects less.
    for (const t of found) add(terms, t.key, t.label, item.id, (w * termPrior(t.key)) / Math.max(found.length, 3));
    for (const name of authorNames(item)) add(authors, fold(name), name, item.id, w);
    // Known only from subjects: no subjects, nothing to tell.
    const young = subjects.length ? forChildren(subjects) : null;
    books.set(item.id, { key: item.id, weight: w, terms: found.map((t) => t.key), form: formOf(subjects), forChildren: young });
  }
  for (const map of [terms, authors]) for (const e of map.values()) e.books.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  return { terms, authors, books };
}

// The first `fixed` of the ranked entries, then a draw weighted by weight
// among the next ones, n in all: another round brings other books.
function draw(ranked, fixed, n, pool, random) {
  const chosen = ranked.slice(0, Math.min(fixed, n));
  const rest = ranked.slice(chosen.length, chosen.length + pool);
  while (chosen.length < n && rest.length) {
    let r = random() * rest.reduce((sum, e) => sum + e.weight, 0);
    let i = 0;
    while (i < rest.length - 1 && (r -= rest[i].weight) > 0) i++;
    chosen.push(...rest.splice(i, 1));
  }
  return chosen;
}

const byWeight = (a, b) => b.weight - a.weight || (a.key < b.key ? -1 : 1);

// The searches for candidates: [{ type: 'subject' | 'author', key, value }].
// The strongest subject, then the strongest one of each of the books drawn
// by weight, so that they come from many books, not the best rated ones
// alone. Authors only of a book rated 4 or more, or of several read ones.
export function recommendationQueries(profile, { subjects = 6, authors = 2, random = Math.random } = {}) {
  const terms = [...profile.terms.values()].filter((t) => t.weight > 0).sort(byWeight);
  const people = [...profile.authors.values()].filter((a) => a.weight >= 2).sort(byWeight);
  const chosen = terms.slice(0, Math.min(1, subjects));
  const books = [...(profile.books?.values() ?? [])].filter((b) => b.weight > 0).sort(byWeight);
  for (const b of draw(books, 0, books.length, books.length, random)) {
    if (chosen.length >= subjects) break;
    const best = b.terms
      .map((k) => profile.terms.get(k))
      .filter((t) => t?.weight > 0 && !chosen.includes(t))
      .sort(byWeight)[0];
    if (best) chosen.push(best);
  }
  // Fewer books than searches: the strongest subjects left.
  for (const t of terms) if (chosen.length < subjects && !chosen.includes(t)) chosen.push(t);
  return [
    ...chosen.map((t) => ({ type: 'subject', key: t.key, value: t.label })),
    ...draw(people, 1, authors, 8, random).map((a) => ({ type: 'author', key: a.key, value: a.label })),
  ];
}

// The search for a query, with lang ('' for none): only works with an
// edition in that language (language, a MARC code; lang alone only picks
// the edition shown and leaves works in other languages in), that edition
// shown.
export function recommendationUrl(query, { lang = '', limit = 30 } = {}) {
  const value = shortText(query?.value, 100);
  if (!value) return null;
  const params = new URLSearchParams({ [query.type === 'author' ? 'author' : 'subject']: value, limit: String(limit), fields: BOOK_FIELDS });
  if (BOOK_LANGUAGES.includes(lang)) {
    params.set('lang', lang);
    params.set('language', MARC[lang]);
  }
  return `${OPEN_LIBRARY}/search.json?${params}`;
}

// The candidates from the searches, ranked by how well they match the
// profile. Left out: books on the list, those turned down and, with
// onlyLanguage, those without an edition in the language of the search. At
// most perAuthor books by one author, and perBook most like one book of the
// list before the others get their turn. Each comes with why: because (ids
// of the books of the list it is most like: by the same author, then
// sharing most subjects), topics (subjects shared, the strongest first) and
// sameAuthor. A book needs two subjects in common, one that says something:
// not a broad one, nor one the answers of 3/4 of the searches have. Subjects
// weigh less the more searches bring them (in q of Q: log((Q+1)/q) /
// log(Q+1)), and like matches like: fiction fiction, the rest the rest, books
// for children books for children (otherwise 0.3 for each difference): a
// school diary is like a child's book on the list, not a book on a pogrom.
// results: [{ query, books }], books as from parseBooks.
export function rankRecommendations(results, profile, items, dismissed = {}, { max = RECOMMENDATIONS, perAuthor = 2, perBook = 3, onlyLanguage = false } = {}) {
  const top = (map) => Math.max(0, ...[...map.values()].map((e) => e.weight)) || 1;
  const maxTerm = top(profile.terms);
  const maxAuthor = top(profile.authors);
  const found = new Map();
  for (const { query, books } of results) {
    for (const book of Array.isArray(books) ? books : []) {
      const key = urlKey(book.url);
      if (!key || dismissed[key] > 0 || (onlyLanguage && book.otherLanguage)) continue;
      const seen = found.get(key);
      if (seen) {
        seen.queries.push(query);
        if (!seen.book.subjects && book.subjects) seen.book = book;
      } else found.set(key, { book, queries: [query] });
    }
  }
  // In how many of the searches' answers each subject is.
  const inSearches = new Map();
  let searches = 0;
  for (const { books } of results) {
    if (!Array.isArray(books) || !books.length) continue;
    searches += 1;
    const keys = new Set(books.flatMap((b) => subjectTerms(b.subjects).map((t) => t.key)));
    for (const k of keys) inSearches.set(k, (inSearches.get(k) ?? 0) + 1);
  }
  const specific = (key) => (searches < 3 ? 1 : Math.log((searches + 1) / Math.max(1, inSearches.get(key) ?? 1)) / Math.log(searches + 1));
  const everywhere = (key) => searches >= 3 && (inSearches.get(key) ?? 0) >= 0.75 * searches;
  const out = [];
  for (const { book, queries } of found.values()) {
    if (bookOnList(items, book)) continue;
    let terms = subjectTerms(book.subjects);
    if (!terms.length) terms = queries.filter((q) => q.type === 'subject').map((q) => ({ key: q.key, label: q.value }));
    const author = String(book.author ?? '')
      .split(', ')
      .map((a) => profile.authors.get(fold(a.trim())))
      .find(Boolean);
    const sameAuthor = author?.weight > 0;
    const form = formOf(book.subjects);
    const young = book.subjects?.length ? forChildren(book.subjects) : null;
    const fits = (id) => {
      const b = profile.books?.get(id);
      const sameForm = !form || !b?.form || b.form === form;
      const sameReaders = young === null || b?.forChildren == null || b.forChildren === young;
      return (sameForm ? 1 : 0.3) * (sameReaders ? 1 : 0.3);
    };
    const shared = [];
    const like = new Map();
    let telling = false;
    let common = 0;
    for (const t of terms) {
      const p = profile.terms.get(t.key);
      if (!p) continue;
      const s = specific(t.key);
      const liked = p.books.reduce((sum, [, w]) => sum + w, 0);
      const weight = (p.books.reduce((sum, [id, w]) => sum + w * fits(id), 0) + (p.weight - liked)) * s;
      shared.push({ ...p, weight });
      if (weight <= 0) continue;
      common += 1;
      for (const [id, w] of p.books) like.set(id, (like.get(id) ?? 0) + w * fits(id) * s);
      if (termPrior(t.key) === 1 && !everywhere(t.key) && p.books.some(([id]) => fits(id) === 1)) telling = true;
    }
    if (!sameAuthor && !(telling && common >= 2)) continue;
    const subjectScore = shared.reduce((sum, t) => sum + Math.max(-1, t.weight / maxTerm), 0) / Math.sqrt(Math.max(terms.length, 3));
    const authorScore = author ? 0.5 * Math.max(-1, Math.min(1, author.weight / maxAuthor)) : 0;
    if (subjectScore + authorScore <= 0) continue;
    const readers = (book.readers ?? 0) + (book.ratings?.count ?? 0);
    const quality = book.ratings?.count >= 5 ? 0.15 * (book.ratings.average - 3.5) : 0;
    const score = subjectScore + authorScore + 0.25 * (queries.length - 1) + 0.1 * Math.log10(1 + readers) + quality;
    const topics = shared.filter((t) => t.weight > 0).sort(byWeight);
    // Books by the same author before any other.
    if (author?.weight > 0) for (const [id, w] of author.books) like.set(id, (like.get(id) ?? 0) + 1000 * w);
    // A second book only when it is about as alike as the first.
    const alike = [...like].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
    const because = alike.filter(([, w], i) => i === 0 || (i === 1 && w >= alike[0][1] / 2)).map(([id]) => id);
    const { otherLanguage, readers: _r, ratings: _q, ...kept } = book;
    out.push({ book: kept, score: Math.round(score * 1000) / 1000, because, topics: topics.slice(0, 3).map((t) => t.label), sameAuthor });
  }
  out.sort((a, b) => b.score - a.score || (a.book.url < b.book.url ? -1 : 1));
  const perName = new Map();
  const perSeed = new Map();
  const nameOf = (r) => fold(String(r.book.author ?? '').split(', ')[0]).trim();
  const fits = (r) => !nameOf(r) || (perName.get(nameOf(r)) ?? 0) < perAuthor;
  const kept = [];
  const take = (r) => {
    const name = nameOf(r);
    if (name) perName.set(name, (perName.get(name) ?? 0) + 1);
    if (r.because[0]) perSeed.set(r.because[0], (perSeed.get(r.because[0]) ?? 0) + 1);
    kept.push(r);
  };
  const later = [];
  for (const r of out) {
    if (!fits(r)) continue;
    if ((perSeed.get(r.because[0]) ?? 0) >= perBook) later.push(r);
    else take(r);
  }
  for (const r of later) if (fits(r)) take(r);
  return kept.slice(0, max);
}

// A recommended book turned down (at > 0) or taken back (at < 0); the
// later of the two wins when copies merge.
export function dismissBook(doc, url, now, undo = false) {
  const key = urlKey(url);
  if (!key) return;
  doc.dismissed = parseDismissed({ ...doc.dismissed, [key]: undo ? -now : now });
}

export const isDismissed = (doc, url) => (doc.dismissed?.[urlKey(url)] ?? 0) > 0;

function parseDismissed(raw) {
  const entries = isObj(raw) ? Object.entries(raw).filter(([k, at]) => k && Number.isFinite(at) && at !== 0) : [];
  entries.sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]) || (a[0] < b[0] ? -1 : 1));
  return Object.fromEntries(entries.slice(0, MAX_DISMISSED));
}

function mergeDismissed(a, b) {
  const out = { ...a };
  for (const [k, at] of Object.entries(b)) {
    const other = out[k];
    if (other === undefined || Math.abs(at) > Math.abs(other) || (Math.abs(at) === Math.abs(other) && at > other)) out[k] = at;
  }
  return parseDismissed(out);
}

// ---------- recommendations by a language model ----------
//
// A language model picks books for the list, with the reader's own API key:
// Claude (Anthropic) or Mistral. Each book it names is then looked up in
// Open Library, so only real books with a page show, as editions in the
// chosen language. The key stays on the device (app.js); a request tells
// only the titles, authors, states and ratings of the books chosen,
// without notes and without books tagged PRIVATE_TAG (one book asked for by
// name goes all the same).

export const LLM_PROVIDERS = {
  anthropic: { name: 'Anthropic', model: 'Claude', keys: 'https://platform.claude.com/settings/keys', api: 'https://api.anthropic.com/v1' },
  mistral: { name: 'Mistral AI', model: 'Mistral', keys: 'https://console.mistral.ai/api-keys', api: 'https://api.mistral.ai/v1' },
};
// Prices in dollars per million tokens, in and out. Mistral's models
// reason before they answer, always: reasoning and maxTokens as sent.
export const LLM_MODELS = [
  { id: 'claude-opus-5-5', provider: 'anthropic', name: 'Claude Opus 5.5', price: [4, 20], fallbacks: true },
  { id: 'claude-sonnet-5-5', provider: 'anthropic', name: 'Claude Sonnet 5.5', price: [2, 10], fallbacks: true },
  { id: 'claude-haiku-5-5', provider: 'anthropic', name: 'Claude Haiku 5.5', price: [0.1, 0.5], fallbacks: false },
  // Mistral: only Flash, by version (the "-latest" aliases are not
  // documented for the newest). It takes "low", "high" or "max"; "low" was
  // as good as "high" in half the time, and a model that refuses the field
  // gets the request again without it (app.js). Large 4 is gone: three times
  // as slow (over a minute at "low"), six times the price, and it named the
  // well-known books more than ones like the reader's. was: the ids kept
  // before, on the device.
  { id: 'mistral-5-flash', provider: 'mistral', name: 'Mistral 5 Flash', price: [0.21, 0.6], reasoning: 'low', maxTokens: 16000, was: ['mistral-small-latest', 'mistral-large-latest', 'mistral-large-4-0'] },
];
export const llmModels = (provider) => LLM_MODELS.filter((m) => m.provider === provider);
export const llmModel = (id) => LLM_MODELS.find((m) => m.id === id) ?? LLM_MODELS[0];
const ANTHROPIC_VERSION = '2026-10-21';
const LLM_BOOKS = 150; // at most, in a request
const LLM_RECS = 12; // asked for
const LLM_EXCLUDED = 40; // titles recommended before, at most

// The provider, key and model kept on the device, or null without a key.
// Kept before Mistral came: Anthropic.
export function parseLlmConfig(raw) {
  const key = isObj(raw) && typeof raw.key === 'string' ? raw.key.trim() : '';
  if (!llmKeyLooksRight(key)) return null;
  const provider = Object.hasOwn(LLM_PROVIDERS, raw.provider ?? '') ? raw.provider : 'anthropic';
  const models = llmModels(provider);
  return { provider, key, model: (models.find((m) => m.id === raw.model || m.was?.includes(raw.model)) ?? models[0]).id };
}
// A key as pasted: one word of at least 20 letters, digits, "-" and "_".
export const llmKeyLooksRight = (key) => /^[\w-]{20,300}$/.test(String(key ?? '').trim());

// The headers of a request to the provider, the key included.
export function llmHeaders(provider, key, model = '') {
  if (provider === 'mistral') return { authorization: `Bearer ${key}` };
  const headers = {
    'x-api-key': key,
    'anthropic-version': ANTHROPIC_VERSION,
    // The API answers pages in a browser only with this header.
    'anthropic-dangerous-direct-browser-access': 'true',
  };
  if (model && llmModel(model).fallbacks) headers['anthropic-beta'] = 'server-side-fallback-2026-07-01';
  return headers;
}

// The request that checks a key (the list of models, which costs nothing).
export const llmKeyCheck = (provider, key) => ({
  url: `${LLM_PROVIDERS[provider].api}/models${provider === 'anthropic' ? '?limit=1' : ''}`,
  headers: llmHeaders(provider, key),
});

// Whether the answer to llmKeyCheck lists the model; true when it lists
// none (Anthropic's lists only one).
export function llmHasModel(json, model) {
  const list = isObj(json) && Array.isArray(json.data) ? json.data.filter(isObj) : [];
  if (list.length < 2) return true;
  return list.some((m) => m.id === model || (Array.isArray(m.aliases) && m.aliases.includes(model)));
}

// The books a request tells about: of the books given, those not tagged
// PRIVATE_TAG, rated first (the best first), then read, then to read, the
// latest first among the same; at most max. With seedId only that book.
export function llmBooks(items, { seedId = null, max = LLM_BOOKS } = {}) {
  const books = items.filter((i) => kindOf(i) === 'book' && titleOf(i));
  if (seedId) return books.filter((i) => i.id === seedId);
  const rank = (i) => (ratingOf(i) ? 10 + ratingOf(i) : i.status === 'read' ? 1 : 0);
  const when = (i) => i.readAt ?? i.addedAt;
  return books
    .filter((i) => !i.tags.includes(PRIVATE_TAG))
    .sort((a, b) => rank(b) - rank(a) || when(b) - when(a) || (a.id < b.id ? -1 : 1))
    .slice(0, max);
}

const LLM_SCHEMA = {
  type: 'object',
  properties: {
    books: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          author: { type: 'string' },
          why: { type: 'string' },
          // One number: a list of them could go on and on under a schema.
          like: { type: 'integer' },
        },
        required: ['title', 'author', 'why', 'like'],
        additionalProperties: false,
      },
    },
  },
  required: ['books'],
  additionalProperties: false,
};

const languageName = (code) => {
  try {
    return new Intl.DisplayNames(['en'], { type: 'language' }).of(code) || code;
  } catch {
    return code;
  }
};

// What the model is asked: books like `books` (as from llmBooks, numbered
// from 1). seed: the books are the one book asked for. lang: only books
// published in that language. exclude: titles recommended before.
export function llmPrompt(books, { lang = '', seed = false, exclude = [], count = LLM_RECS } = {}) {
  const lines = books.map((b, n) => {
    const author = shortText(authorOf(b), 150);
    const r = ratingOf(b);
    const state = [b.status === 'read' ? 'read' : 'to read', r ? `rated ${r}/5` : ''].filter(Boolean).join(', ');
    return `${n + 1}. ${shortText(titleOf(b), 200)}${author ? ` — ${author}` : ''} | ${state}`;
  });
  const before = [...new Set(exclude.map((t) => shortText(t, 200)).filter(Boolean))].slice(0, LLM_EXCLUDED);
  const rules = [
    'Only books you are sure exist. Title as on the original edition, in its own language, not translated; author as usually written. They will be looked up in a library catalogue.',
    'Not the books of the list. At most two books by one author. Mix well-known books with less-known ones.',
    "Several people may share the list, for instance a parent and a child: books for children only as like the children's books of the list, books for adults as like the books for adults.",
  ];
  if (MARC[lang]) rules.push(`Only books published in ${languageName(lang)}, written in it or translated.`);
  if (before.length) rules.push(`Not these, recommended before: ${before.map((t) => `"${t}"`).join('; ')}.`);
  return [
    seed
      ? 'A reader asks for books like this one from their reading list:'
      : "Below are books from a reader's list, one per line: number, title — author | whether read, and their rating from 1 to 5 (1–2: they did not like it).",
    '',
    ...lines,
    '',
    `Recommend ${count} books ${seed ? 'like it' : 'this reader is likely to enjoy'}.`,
    ...rules.map((r) => `- ${r}`),
    '',
    "For each book give: title; author; why: one short sentence in Polish on what links it to the reader's books, without its title; like: the number of the book of the list it is most like.",
    'Choose without long deliberation.',
  ].join('\n');
}

// The request for books like `books`, to the provider of the model: { url,
// headers, body }. Options as for llmPrompt.
export function llmRequest(books, { model, key = '', ...options } = {}) {
  const m = llmModel(model);
  const content = llmPrompt(books, options);
  const headers = { ...llmHeaders(m.provider, key, m.id), 'content-type': 'application/json' };
  if (m.provider === 'mistral') {
    return {
      url: `${LLM_PROVIDERS.mistral.api}/chat/completions`,
      headers,
      body: {
        model: m.id,
        max_tokens: m.maxTokens,
        reasoning_effort: m.reasoning,
        response_format: { type: 'json_schema', json_schema: { name: 'books', schema: LLM_SCHEMA, strict: true } },
        messages: [{ role: 'user', content }],
      },
    };
  }
  const body = {
    model: m.id,
    max_tokens: 16000,
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: LLM_SCHEMA } },
    messages: [{ role: 'user', content }],
  };
  // Declined by the model's safeguards, the request runs again on another.
  if (m.fallbacks) body.fallbacks = 'default';
  return { url: `${LLM_PROVIDERS.anthropic.api}/messages`, headers, body };
}

// The model that answered: one of LLM_MODELS by its id, else the one asked
// (Mistral answers with the version an alias stands for), but not another
// model of Anthropic's (a fallback: another price).
function answeredBy(json, asked) {
  const named = LLM_MODELS.find((x) => x.id === json?.model);
  if (named) return named;
  const m = asked ? llmModel(asked) : null;
  return m?.provider === 'mistral' ? m : null;
}

// What a request cost, in dollars, from the answer; null for a model of
// unknown price.
export function llmCost(json, asked = '') {
  const m = answeredBy(json, asked);
  const u = json?.usage;
  if (!m || !isObj(u)) return null;
  const n = (...keys) => keys.map((k) => u[k]).find((x) => Number.isFinite(x) && x > 0) ?? 0;
  return (n('input_tokens', 'prompt_tokens') * m.price[0] + n('output_tokens', 'completion_tokens') * m.price[1]) / 1e6;
}

// The text of an answer and why it stopped, from either provider.
function answerText(json) {
  const choice = Array.isArray(json.choices) && isObj(json.choices[0]) ? json.choices[0] : null;
  if (choice) {
    const content = choice.message?.content;
    const text =
      typeof content === 'string'
        ? content
        : Array.isArray(content)
          ? content.filter((c) => isObj(c) && c.type === 'text' && typeof c.text === 'string').map((c) => c.text).join('')
          : '';
    const stop = choice.finish_reason === 'length' || choice.finish_reason === 'model_length' ? 'long' : '';
    return { text, stop };
  }
  const text = Array.isArray(json.content)
    ? json.content
        .filter((b) => isObj(b) && b.type === 'text' && typeof b.text === 'string')
        .map((b) => b.text)
        .join('')
    : '';
  return { text, stop: json.stop_reason === 'refusal' ? 'refusal' : json.stop_reason === 'max_tokens' ? 'long' : '' };
}

// The whole objects of the "books" array of an answer cut short, in their
// order; null without such an array.
export function salvageBooks(text) {
  const at = text.indexOf('"books"');
  const start = at < 0 ? -1 : text.indexOf('[', at);
  if (start < 0) return null;
  const out = [];
  let depth = 0;
  let from = -1;
  let inString = false;
  let escaped = false;
  for (let i = start + 1; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (c === '\\') escaped = true;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === '{') {
      if (depth === 0) from = i;
      depth += 1;
    } else if (c === '}' && depth > 0) {
      depth -= 1;
      if (depth === 0) {
        try {
          out.push(JSON.parse(text.slice(from, i + 1)));
        } catch {
          // Not whole after all.
        }
      }
    } else if (c === ']' && depth === 0) break;
  }
  return out;
}

// The books of an answer to llmRequest: { recs: [{ title, author, why,
// because }], model, cost, cut }, because the ids of the books of the list it
// is most like, cut when the answer was cut short (its whole books kept); or
// { error } ('refusal', 'long', 'format'). asked: the model asked.
export function parseLlmAnswer(json, books, asked = '') {
  if (!isObj(json)) return { error: 'format' };
  const { text, stop } = answerText(json);
  if (stop === 'refusal') return { error: 'refusal' };
  let data = null;
  let cut = false;
  try {
    data = JSON.parse(text);
  } catch {
    const whole = salvageBooks(text);
    if (!whole?.length) return { error: stop || 'format' };
    data = { books: whole };
    cut = true;
  }
  if (!isObj(data) || !Array.isArray(data.books)) return { error: 'format' };
  const recs = [];
  const seen = new Set();
  for (const x of data.books) {
    const title = isObj(x) ? shortText(x.title, 200) : '';
    const key = mainTitle(title);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const like = (Array.isArray(x.like) ? x.like : [x.like]).filter((n) => Number.isInteger(n) && n >= 1 && n <= books.length);
    recs.push({
      title,
      author: shortText(x.author, 150),
      why: shortText(x.why, 300),
      because: [...new Set(like.map((n) => books[n - 1].id))].slice(0, 3),
    });
  }
  const model = answeredBy(json, asked)?.id ?? shortText(json.model, 100);
  return { recs: recs.slice(0, RECOMMENDATIONS), model, cost: llmCost(json, asked), cut };
}

// What is kept of one request to the language model, to check later how
// it went: the address and body of the request (the books and the prompt;
// not its headers, which carry the key), the answer as it came or the
// error, how long the model and the lookups took (ms) and what became of
// each book named ({ title, author, outcome: 'shown', 'onList', 'unknown'
// or 'failed', found: the book in Open Library }).
// retried: the refusal of a first request with reasoning_effort, when the
// request went again without it.
export function llmLogEntry({ at, app = '', model, lang = '', seed = false, request, answer = null, error = null, took = null, books = [], retried = null }) {
  const m = llmModel(model);
  return {
    doczytaniaLlm: 1,
    at: new Date(at).toISOString(),
    app,
    provider: m.provider,
    model: m.id,
    lang,
    seed,
    request: { url: request?.url ?? '', body: request?.body ?? null },
    answer,
    error,
    took,
    books,
    retried,
  };
}

// The message of an error answer of either provider, or ''.
export function llmErrorMessage(json) {
  const m = json?.error?.message ?? json?.message ?? (Array.isArray(json?.detail) ? json.detail[0]?.msg : json?.detail);
  return typeof m === 'string' ? m.slice(0, 200) : '';
}

// What went wrong with a request, from its status and answer: 'key',
// 'access', 'credit', 'limit', 'busy' or 'bad'.
export function llmErrorKind(status, json) {
  const message = llmErrorMessage(json);
  if (status === 401) return 'key';
  if (status === 402 || /credit balance|billing|payment|insufficient (funds|credit)/i.test(message)) return 'credit';
  if (status === 403) return 'access';
  if (status === 429) return 'limit';
  if (status === 529 || status >= 500) return 'busy';
  return 'bad';
}

// The search that finds a recommended book in Open Library: its title and
// first author, with lang only works with an edition in that language.
export function bookLookupUrl({ title, author } = {}, { lang = '' } = {}) {
  const q = [titleText(title), surnameOf(author)].filter(Boolean).join(' ').slice(0, 200);
  if (q.length < 2) return null;
  const params = new URLSearchParams({ q, limit: '5', fields: BOOK_FIELDS });
  if (BOOK_LANGUAGES.includes(lang)) {
    params.set('lang', lang);
    params.set('language', MARC[lang]);
  }
  return `${OPEN_LIBRARY}/search.json?${params}`;
}

// The surname of the first author, as a model writes names ("W.G. Sebald",
// "Martin Luther King Jr."): initials and middle names are written in many
// ways, and a search for one way misses the others.
function surnameOf(author) {
  const words = String(author ?? '').split(/\s*[,;&]\s*|\s+(?:and|i)\s+/)[0].trim().split(/\s+/);
  const names = words.filter((w) => !/^(jr|sr|[ivx]+)\.?$/i.test(w) && w.replace(/[\p{P}]/gu, '').length > 1);
  return names.at(-1) ?? words.at(-1) ?? '';
}

// The book of a search (as from parseBooks) that is the one recommended:
// the same title (without subtitles, of the edition or of the work) by an
// author of the same surname; or, by that author, a title that contains the
// other. Null when none.
export function matchBook(books, { title, author } = {}) {
  const asked = { id: '', url: '', kind: 'book', title: String(title ?? ''), tags: [], meta: { author: String(author ?? '') } };
  const same = books.find((b) => bookOnList([asked], b));
  if (same) return same;
  const t = mainTitle(title);
  const a = fold(String(author ?? ''));
  if (t.length < 4 || !a) return null;
  return (
    books.find((b) => {
      const surname = fold(String(b.author ?? '').split(',')[0]).trim().split(/\s+/).pop();
      if (!surname || !a.includes(surname)) return false;
      return [b.title, b.workTitle].filter(Boolean).map(mainTitle).some((x) => x.length >= 4 && (x.includes(t) || t.includes(x)));
    }) ?? null
  );
}

// ---------- reading, checking and saving the document ----------

const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
const num = (x) => (Number.isFinite(x) ? x : null);

function parseMeta(m) {
  if (!isObj(m) || !Number.isFinite(m.fetchedAt)) return undefined;
  const out = { fetchedAt: m.fetchedAt };
  for (const k of ['title', 'description', 'site', 'author', 'date', 'lang', 'excerpt', 'kind', 'error', 'finalUrl', 'isbn']) {
    if (typeof m[k] === 'string' && m[k]) out[k] = m[k].slice(0, k === 'excerpt' ? 1500 : 1000);
  }
  if (typeof m.cover === 'string' && /^https:\/\//.test(m.cover)) out.cover = m.cover.slice(0, 500);
  if (Number.isFinite(m.words)) out.words = m.words;
  if (Number.isFinite(m.attempts)) out.attempts = m.attempts;
  if (typeof m.mobile === 'boolean') out.mobile = m.mobile;
  const reflow = parseReflow(m.reflow);
  if (reflow) out.reflow = reflow;
  return out;
}

function parseReflow(r) {
  if (!isObj(r) || !Number.isFinite(r.at)) return undefined;
  const out = { at: r.at };
  if (typeof r.path === 'string' && r.path && !r.path.includes('..')) out.path = r.path.slice(0, 300);
  if (typeof r.error === 'string' && r.error) out.error = r.error.slice(0, 300);
  for (const k of ['words', 'pages', 'attempts']) if (Number.isFinite(r[k])) out[k] = r[k];
  return out.path || out.error ? out : undefined;
}

function parseShelf(x) {
  if (!isObj(x) || typeof x.id !== 'string' || !x.id) return null;
  const updatedAt = num(x.updatedAt) ?? 0;
  const shelf = { id: x.id, name: '', slug: '', description: '', kind: '', status: 'all', tags: [], notes: false, public: false };
  applyShelfPatch(shelf, {
    name: typeof x.name === 'string' ? x.name : '',
    description: typeof x.description === 'string' ? x.description : '',
    kind: x.kind,
    status: x.status,
    tags: Array.isArray(x.tags) ? x.tags : [],
    notes: x.notes === true,
    public: x.public === true,
  });
  shelf.slug = slugify(typeof x.slug === 'string' ? x.slug : '') || slugify(shelf.name) || 'polka';
  shelf.createdAt = num(x.createdAt) ?? updatedAt;
  shelf.updatedAt = updatedAt;
  return shelf;
}

function parseFile(f) {
  if (!isObj(f) || typeof f.name !== 'string') return undefined;
  const out = { name: f.name.slice(0, 200) || 'plik.pdf' };
  if (Number.isFinite(f.size)) out.size = f.size;
  if (typeof f.sha256 === 'string' && /^[0-9a-f]{64}$/.test(f.sha256)) out.sha256 = f.sha256;
  return out;
}

function parseItem(x) {
  if (!isObj(x) || typeof x.id !== 'string' || !x.id) return null;
  const url = cleanUrl(x.url);
  if (!url) return null;
  const addedAt = num(x.addedAt) ?? num(x.updatedAt) ?? 0;
  const item = {
    id: x.id,
    url,
    title: typeof x.title === 'string' ? x.title.slice(0, 300) : '',
    note: typeof x.note === 'string' ? x.note.slice(0, MAX_TEXT) : '',
    tags: parseTags(Array.isArray(x.tags) ? x.tags : []),
    kind: KINDS.includes(x.kind) ? x.kind : '',
    status: STATUSES.includes(x.status) ? x.status : 'unread',
    addedAt,
    updatedAt: num(x.updatedAt) ?? addedAt,
    readAt: x.status === 'read' ? num(x.readAt) : null,
  };
  const rating = parseRating(x.rating);
  if (rating) item.rating = rating;
  const file = parseFile(x.file);
  if (file) item.file = file;
  const meta = parseMeta(x.meta);
  if (meta) item.meta = meta;
  return item;
}

// A document from JSON (storage, the repository or a backup file), checked
// and completed; null when it is not a Doczytania document.
export function parseDoc(raw) {
  if (!isObj(raw) || !Array.isArray(raw.items)) return null;
  const tombstones = {};
  if (isObj(raw.tombstones)) {
    for (const [id, at] of Object.entries(raw.tombstones)) if (Number.isFinite(at)) tombstones[id] = at;
  }
  const seen = new Set();
  const items = [];
  for (const x of raw.items) {
    const item = parseItem(x);
    if (item && !seen.has(item.id) && !(item.id in tombstones)) {
      seen.add(item.id);
      items.push(item);
    }
  }
  const shelves = [];
  for (const x of Array.isArray(raw.shelves) ? raw.shelves : []) {
    const shelf = parseShelf(x);
    if (shelf && !seen.has(shelf.id) && !(shelf.id in tombstones)) {
      seen.add(shelf.id);
      shelves.push(shelf);
    }
  }
  return { doczytania: DOC_VERSION, items, shelves, tombstones, dismissed: parseDismissed(raw.dismissed) };
}

export function loadDoc(storage) {
  try {
    const text = storage?.getItem(STORAGE_KEY);
    return (text && parseDoc(JSON.parse(text))) || emptyDoc();
  } catch {
    return emptyDoc();
  }
}

export function saveDoc(storage, doc) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(doc));
    return true;
  } catch {
    return false;
  }
}

// ---------- merging copies from two devices ----------

// The newer page data. On a tie the fuller copy wins: an older version of
// the app drops the fields it does not know (meta.mobile), and its copy
// must not hide them on a device that knows them.
function newerMeta(a, b) {
  const fa = a?.fetchedAt ?? -1;
  const fb = b?.fetchedAt ?? -1;
  if (fa !== fb) return fa > fb ? a : b;
  if (!a || !b) return a ?? b;
  const ka = Object.keys(a).length;
  const kb = Object.keys(b).length;
  if (ka !== kb) return ka > kb ? a : b;
  return stableJson(a) >= stableJson(b) ? a : b;
}

// The newer of two versions of a link. Fields go by updatedAt; the page
// data (meta) go by fetchedAt, because the Action changes them without
// touching updatedAt.
function mergeItem(a, b) {
  let base;
  if (a.updatedAt !== b.updatedAt) base = a.updatedAt > b.updatedAt ? a : b;
  else base = stableJson({ ...a, meta: undefined }) >= stableJson({ ...b, meta: undefined }) ? a : b;
  let meta = newerMeta(a.meta, b.meta);
  // A changed address means the page data of the old one no longer apply.
  if (meta && meta !== base.meta && (meta === a.meta ? a : b).url !== base.url) meta = base.meta;
  const out = { ...base, addedAt: Math.min(a.addedAt, b.addedAt) };
  if (meta) out.meta = meta;
  else delete out.meta;
  return out;
}

// Two links with the same address saved on different devices become one:
// the id of the earlier one, the newer fields, the tags of both. The other
// id gets a tombstone, so both devices arrive at the same result.
function dedupe(items, tombstones) {
  const byKey = new Map();
  for (const item of [...items].sort((a, b) => a.addedAt - b.addedAt || (a.id < b.id ? -1 : 1))) {
    const key = urlKey(item.url) ?? item.id;
    const first = byKey.get(key);
    if (!first) {
      byKey.set(key, item);
      continue;
    }
    const newer = item.updatedAt > first.updatedAt ? item : first;
    const merged = {
      ...newer,
      id: first.id,
      addedAt: first.addedAt,
      tags: parseTags([...first.tags, ...item.tags]),
      note: [first.note, item.note].filter(Boolean).filter((n, i, all) => all.indexOf(n) === i).join('\n\n').slice(0, MAX_TEXT),
      updatedAt: Math.max(first.updatedAt, item.updatedAt),
    };
    const meta = newerMeta(first.meta, item.meta);
    if (meta) merged.meta = meta;
    else delete merged.meta;
    byKey.set(key, merged);
    tombstones[item.id] = Math.max(tombstones[item.id] ?? 0, item.updatedAt);
  }
  return [...byKey.values()];
}

// Merges the local document with the one from the repository (or null).
// The result does not depend on which side is which.
export function mergeDocs(local, remote) {
  const a = parseDoc(local) ?? emptyDoc();
  const b = remote ? (parseDoc(remote) ?? emptyDoc()) : emptyDoc();
  const tombstones = { ...a.tombstones };
  for (const [id, at] of Object.entries(b.tombstones)) tombstones[id] = Math.max(tombstones[id] ?? 0, at);
  const byId = new Map();
  for (const item of [...a.items, ...b.items]) {
    if (item.id in tombstones) continue;
    const other = byId.get(item.id);
    byId.set(item.id, other ? mergeItem(other, item) : item);
  }
  const items = dedupe([...byId.values()], tombstones).sort((x, y) => x.addedAt - y.addedAt || (x.id < y.id ? -1 : 1));
  // Shelves: the newer version of each, as for the fields of a link.
  const shelvesById = new Map();
  for (const shelf of [...a.shelves, ...b.shelves]) {
    if (shelf.id in tombstones) continue;
    const other = shelvesById.get(shelf.id);
    const newer =
      !other || shelf.updatedAt > other.updatedAt || (shelf.updatedAt === other.updatedAt && stableJson(shelf) > stableJson(other));
    if (newer) shelvesById.set(shelf.id, shelf);
  }
  const shelves = [...shelvesById.values()].sort((x, y) => x.createdAt - y.createdAt || (x.id < y.id ? -1 : 1));
  return { doczytania: DOC_VERSION, items, shelves, tombstones, dismissed: mergeDismissed(a.dismissed, b.dismissed) };
}

// JSON with sorted keys, to compare documents.
export function stableJson(value) {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value)
      .sort()
      .filter((k) => value[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${stableJson(value[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

// Links still waiting for page data or a text from the Action.
export const waitingForMeta = (doc) => doc.items.some((i) => !i.meta || waitingForText(i));
