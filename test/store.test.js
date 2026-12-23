import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../js/store.js';

const T0 = new Date(2026, 10, 2, 12, 0, 0).getTime();
const min = (n) => T0 + n * 60000;
let seq = 0;
const rnd = () => ((seq = (seq + 0.137) % 1), seq);

test('tracking parameters go, real ones stay', () => {
  assert.equal(
    S.cleanUrl('https://example.com/a?utm_source=x&id=5&fbclid=abc#:~:text=foo'),
    'https://example.com/a?id=5',
  );
  assert.equal(S.cleanUrl('https://youtu.be/abc?si=XYZ'), 'https://youtu.be/abc');
  assert.equal(S.cleanUrl('https://example.com/search?s=word'), 'https://example.com/search?s=word');
  assert.equal(S.cleanUrl('https://example.com/a?utm_medium=x'), 'https://example.com/a');
  assert.equal(S.cleanUrl('ftp://example.com/a'), null);
  assert.equal(S.cleanUrl('nie link'), null);
  assert.equal(S.cleanUrl('https://intranet/a'), null);
});

test('the same link under different spellings has one key', () => {
  const k = S.urlKey('https://www.example.com/post/?b=2&a=1#comments');
  assert.equal(k, 'example.com/post?a=1&b=2');
  assert.equal(S.urlKey('http://example.com/post?a=1&b=2&utm_source=t'), k);
  assert.equal(S.urlKey('https://m.example.com/post?a=1&b=2'), k);
  assert.notEqual(S.urlKey('https://example.com/post2'), k);
});

test('shared text from Android apps gives an address and a title', () => {
  assert.deepEqual(S.extractShared({ text: 'Ciekawy tekst https://example.com/a?utm_source=share' }), {
    url: 'https://example.com/a',
    title: 'Ciekawy tekst',
  });
  assert.deepEqual(S.extractShared({ title: 'Tytuł', text: 'https://example.com/b.' }), {
    url: 'https://example.com/b',
    title: 'Tytuł',
  });
  assert.deepEqual(S.extractShared({ url: 'https://example.com/c', text: 'https://example.com/c' }), {
    url: 'https://example.com/c',
    title: '',
  });
  assert.equal(S.extractShared({ text: 'sam tekst bez linku' }), null);
  assert.equal(S.extractShared({}), null);
});

test('kinds are guessed from the address', () => {
  assert.equal(S.guessKind('https://www.youtube.com/watch?v=1'), 'video');
  assert.equal(S.guessKind('https://arxiv.org/abs/2401.00001'), 'paper');
  assert.equal(S.guessKind('https://aclanthology.org/2024.acl-long.1.pdf'), 'paper');
  assert.equal(S.guessKind('https://example.org/files/report.pdf'), 'pdf');
  assert.equal(S.guessKind('https://someone.substack.com/p/x'), 'blog');
  assert.equal(S.guessKind('https://example.com/blog/hello'), 'blog');
  assert.equal(S.guessKind('https://open.spotify.com/episode/abc'), 'podcast');
  assert.equal(S.guessKind('https://bsky.app/profile/a/post/b'), 'thread');
  assert.equal(S.guessKind('https://www.theguardian.com/world/x'), 'article');
  assert.equal(S.guessKind('https://example.com/x', { kind: 'video' }), 'video');
  assert.equal(S.kindOf({ url: 'https://arxiv.org/abs/1', kind: 'blog' }), 'blog');
});

test('tags: commas or spaces, no hash, no duplicates, lower case', () => {
  assert.deepEqual(S.parseTags('Uczenie maszynowe, #NLP, nlp'), ['uczenie maszynowe', 'nlp']);
  assert.deepEqual(S.parseTags('#AI  mowa'), ['ai', 'mowa']);
  assert.deepEqual(S.parseTags(['A', ' a ', '']), ['a']);
  assert.deepEqual(S.parseTags(''), []);
});

test('adding a link twice keeps one and brings it back to unread', () => {
  const doc = S.emptyDoc();
  const first = S.addItem(doc, { url: 'https://example.com/a?utm_source=x', tags: 'nlp' }, min(0), rnd);
  assert.equal(first.existed, false);
  assert.equal(first.item.url, 'https://example.com/a');
  S.toggleRead(doc, first.item.id, min(1));
  assert.equal(doc.items[0].status, 'read');
  assert.equal(doc.items[0].readAt, min(1));
  const again = S.addItem(doc, { url: 'https://www.example.com/a/', title: 'A', tags: 'ai' }, min(2), rnd);
  assert.equal(again.existed, true);
  assert.equal(doc.items.length, 1);
  assert.equal(doc.items[0].status, 'unread');
  assert.equal(doc.items[0].readAt, null);
  assert.equal(doc.items[0].title, 'A');
  assert.deepEqual(doc.items[0].tags, ['nlp', 'ai']);
  assert.equal(S.addItem(doc, { url: 'nie link' }, min(3), rnd), null);
});

test('updates stamp updatedAt only when something changed', () => {
  const doc = S.emptyDoc();
  const { item } = S.addItem(doc, { url: 'https://example.com/a' }, min(0), rnd);
  S.updateItem(doc, item.id, { title: '' }, min(5));
  assert.equal(item.updatedAt, min(0));
  S.updateItem(doc, item.id, { title: 'Nowy', tags: 'x, y' }, min(5));
  assert.equal(item.updatedAt, min(5));
  assert.deepEqual(item.tags, ['x', 'y']);
  item.meta = { fetchedAt: min(6), title: 'Strona' };
  S.updateItem(doc, item.id, { url: 'https://example.com/b' }, min(7));
  assert.equal(item.meta, undefined);
});

test('search ignores case and Polish accents, and understands #tags', () => {
  const doc = S.emptyDoc();
  S.addItem(doc, { url: 'https://example.com/lodz', title: 'Spacer po Łodzi', tags: 'miasta' }, min(0), rnd);
  S.addItem(doc, { url: 'https://arxiv.org/abs/1', title: 'Attention is all you need', tags: 'nlp' }, min(1), rnd);
  const third = S.addItem(doc, { url: 'https://example.com/z' }, min(2), rnd).item;
  third.meta = { fetchedAt: min(3), title: 'Żółta łódź', description: 'O transformerach', excerpt: 'Długi tekst' };
  const titles = (opts) => S.filterItems(doc.items, opts).map(S.titleOf);
  assert.deepEqual(titles({ query: 'lodz' }), ['Żółta łódź', 'Spacer po Łodzi']);
  assert.deepEqual(titles({ query: 'ŁÓDŹ żółta' }), ['Żółta łódź']);
  assert.deepEqual(titles({ query: 'transformer' }), ['Żółta łódź']);
  assert.deepEqual(titles({ query: '#nlp' }), ['Attention is all you need']);
  assert.deepEqual(titles({ tag: 'miasta' }), ['Spacer po Łodzi']);
  assert.deepEqual(titles({ kind: 'paper' }), ['Attention is all you need']);
  S.toggleRead(doc, doc.items[0].id, min(10));
  assert.deepEqual(titles({ status: 'read' }), ['Spacer po Łodzi']);
  assert.equal(S.filterItems(doc.items, { status: 'unread' }).length, 2);
  assert.deepEqual(S.tagCounts(doc.items), [['miasta', 1], ['nlp', 1]]);
  assert.deepEqual(S.kindCounts(doc.items), [['article', 2], ['paper', 1]]);
});

test('parseDoc drops broken items and tombstoned ones', () => {
  const doc = S.parseDoc({
    items: [
      { id: 'a', url: 'https://example.com/a', status: 'read', readAt: 5, addedAt: 1, updatedAt: 5, tags: ['X'] },
      { id: 'b', url: 'javascript:alert(1)' },
      { id: 'c', url: 'https://example.com/c' },
      { id: 'a', url: 'https://example.com/dup' },
      { url: 'https://example.com/noid' },
    ],
    tombstones: { c: 10, bad: 'x' },
  });
  assert.deepEqual(
    doc.items.map((i) => [i.id, i.status, i.tags]),
    [['a', 'read', ['x']]],
  );
  assert.deepEqual(doc.tombstones, { c: 10 });
  assert.equal(S.parseDoc({ machines: [] }), null);
  assert.equal(S.parseDoc(null), null);
});

function twoDevices() {
  const phone = S.emptyDoc();
  S.addItem(phone, { url: 'https://example.com/a', tags: 'nlp' }, min(0), rnd);
  const laptop = S.mergeDocs(S.emptyDoc(), phone);
  return { phone, laptop };
}

test('merging keeps links from both devices and the newer edit', () => {
  const { phone, laptop } = twoDevices();
  const id = phone.items[0].id;
  S.updateItem(phone, id, { title: 'Z telefonu' }, min(5));
  S.updateItem(laptop, id, { title: 'Z laptopa' }, min(6));
  S.addItem(laptop, { url: 'https://example.com/b' }, min(7), rnd);
  const m1 = S.mergeDocs(phone, laptop);
  const m2 = S.mergeDocs(laptop, phone);
  assert.equal(S.stableJson(m1), S.stableJson(m2));
  assert.equal(m1.items.length, 2);
  assert.equal(m1.items.find((i) => i.id === id).title, 'Z laptopa');
});

test('deleted links stay deleted after merging', () => {
  const { phone, laptop } = twoDevices();
  const id = phone.items[0].id;
  S.deleteItem(phone, id, min(5));
  S.updateItem(laptop, id, { title: 'Edycja' }, min(6));
  const m = S.mergeDocs(laptop, phone);
  assert.equal(m.items.length, 0);
  assert.equal(m.tombstones[id], min(5));
});

test('page data from the Action survive a later edit on a device', () => {
  const { phone, laptop } = twoDevices();
  const id = phone.items[0].id;
  // The Action filled in the page data in the repository copy.
  const repo = structuredClone(phone);
  repo.items[0].meta = { fetchedAt: min(2), title: 'Strona', words: 1100 };
  // Meanwhile the laptop marked it read.
  S.toggleRead(laptop, id, min(3));
  const m = S.mergeDocs(laptop, repo);
  assert.equal(m.items[0].status, 'read');
  assert.equal(m.items[0].meta.title, 'Strona');
  assert.equal(S.readingMinutes(m.items[0]), 5);
});

test('the same address saved on two devices becomes one link', () => {
  const phone = S.emptyDoc();
  const laptop = S.emptyDoc();
  const a = S.addItem(phone, { url: 'https://example.com/x', tags: 'a', note: 'z telefonu' }, min(0), rnd).item;
  const b = S.addItem(laptop, { url: 'https://www.example.com/x/', tags: 'b' }, min(1), rnd).item;
  const m1 = S.mergeDocs(phone, laptop);
  const m2 = S.mergeDocs(laptop, phone);
  assert.equal(S.stableJson(m1), S.stableJson(m2));
  assert.equal(m1.items.length, 1);
  assert.equal(m1.items[0].id, a.id);
  assert.deepEqual(m1.items[0].tags, ['a', 'b']);
  assert.equal(m1.items[0].note, 'z telefonu');
  assert.ok(b.id in m1.tombstones);
  // Merging again changes nothing.
  assert.equal(S.stableJson(S.mergeDocs(m1, phone)), S.stableJson(m1));
});

test('renaming and removing tags', () => {
  const doc = S.emptyDoc();
  S.addItem(doc, { url: 'https://example.com/1', tags: 'ml, nlp' }, min(0), rnd);
  S.addItem(doc, { url: 'https://example.com/2', tags: 'ml' }, min(0), rnd);
  assert.equal(S.renameTag(doc, 'ml', 'Uczenie maszynowe', min(1)), 2);
  assert.deepEqual(doc.items.map((i) => i.tags), [['uczenie maszynowe', 'nlp'], ['uczenie maszynowe']]);
  S.renameTag(doc, 'nlp', '', min(2));
  assert.deepEqual(doc.items[0].tags, ['uczenie maszynowe']);
});

test('a file name as title gives way to the page title', () => {
  const item = { url: 'https://arxiv.org/pdf/2601.05705', title: '2601.05705.pdf', meta: { title: 'Logic-Parametric NLI' } };
  assert.equal(S.titleOf(item), 'Logic-Parametric NLI');
  assert.equal(S.titleOf({ ...item, meta: {} }), '2601.05705.pdf');
  assert.equal(S.titleOf({ ...item, title: 'Mój tytuł.pdf' }), 'Mój tytuł.pdf');
});

test('a PDF file is added once, keeps its address and shows its name until there is a title', () => {
  const doc = S.emptyDoc();
  const sha256 = 'a'.repeat(64);
  const fileUrl = (id) => `https://github.com/o/r/blob/main/ja/doczytania/${id}.pdf`;
  const { item, existed } = S.addFile(doc, { name: 'raport.pdf', size: 1234, sha256 }, fileUrl, T0, rnd);
  assert.equal(existed, false);
  assert.equal(item.url, fileUrl(item.id));
  assert.deepEqual(item.file, { name: 'raport.pdf', size: 1234, sha256 });
  assert.equal(S.titleOf(item), 'raport.pdf');
  assert.equal(S.kindOf(item), 'pdf');
  assert.ok(S.waitingForText(item));
  S.toggleRead(doc, item.id, min(1));
  const again = S.addFile(doc, { name: 'kopia.pdf', size: 1234, sha256 }, fileUrl, min(2), rnd);
  assert.equal(again.existed, true);
  assert.equal(doc.items.length, 1);
  assert.equal(doc.items[0].status, 'unread');
  S.updateItem(doc, item.id, { url: 'https://example.com/inny' }, min(3));
  assert.equal(doc.items[0].url, fileUrl(item.id));
  assert.equal(S.filterItems(doc.items, { query: 'raport' }).length, 1);
});

test('the text of a PDF from the Action is read, merged by fetchedAt and gives the reading time', () => {
  const base = { id: 'p1', url: 'https://arxiv.org/abs/2604.10333', title: '', status: 'unread', addedAt: T0, updatedAt: T0 };
  const withText = {
    ...base,
    meta: { fetchedAt: min(5), title: 'Artykuł', reflow: { path: 'ja/doczytania/p1.md', words: 22000, pages: 60, at: min(5) } },
  };
  const parsed = S.parseDoc({ items: [withText] }).items[0];
  assert.deepEqual(S.textOf(parsed), { path: 'ja/doczytania/p1.md', words: 22000, pages: 60, at: min(5) });
  assert.equal(S.readingMinutes(parsed), 100);
  assert.equal(S.waitingForText(parsed), false);
  // A device without the text yet, with a newer edit: the edit and the text both stay.
  const edited = { ...base, title: 'Mój tytuł', updatedAt: min(6), meta: { fetchedAt: min(1), title: 'Artykuł' } };
  const merged = S.mergeDocs({ items: [edited] }, { items: [withText] }).items[0];
  assert.equal(merged.title, 'Mój tytuł');
  assert.equal(S.textOf(merged).path, 'ja/doczytania/p1.md');
  // A failed attempt is kept, but there is no text; broken values are dropped.
  const failed = S.parseDoc({ items: [{ ...base, meta: { fetchedAt: min(5), reflow: { error: 'HTTPError: 403', attempts: 1, at: min(5) } } }] }).items[0];
  assert.equal(S.textOf(failed), null);
  assert.equal(failed.meta.reflow.error, 'HTTPError: 403');
  const broken = S.parseDoc({ items: [{ ...base, meta: { fetchedAt: min(5), reflow: { path: '../x', at: min(5) } }, file: { size: 3 } }] }).items[0];
  assert.equal(broken.meta.reflow, undefined);
  assert.equal(broken.file, undefined);
  assert.ok(S.waitingForText(broken));
  assert.equal(S.waitingForText({ ...base, url: 'https://example.com/post' }), false);
});

test('a page without a phone version waits for a text; one with a phone version does not', () => {
  const base = { id: 'w1', url: 'https://example.org/?p=1', title: '', status: 'unread', addedAt: T0, updatedAt: T0 };
  const desktop = S.parseDoc({ items: [{ ...base, meta: { fetchedAt: min(1), title: 'Wywiad', mobile: false } }] }).items[0];
  assert.equal(desktop.meta.mobile, false);
  assert.equal(S.textSource(desktop), 'page');
  assert.ok(S.waitingForText(desktop));
  const phone = S.parseDoc({ items: [{ ...base, meta: { fetchedAt: min(1), mobile: true } }] }).items[0];
  assert.equal(phone.meta.mobile, true);
  assert.equal(S.textSource(phone), null);
  assert.equal(S.waitingForText(phone), false);
  assert.equal(S.waitingForText({ ...base }), false); // not fetched yet: not known
  assert.equal(S.parseDoc({ items: [{ ...base, meta: { fetchedAt: min(1), mobile: 'no' } }] }).items[0].meta.mobile, undefined);
  const done = { ...desktop, meta: { ...desktop.meta, reflow: { path: 'ja/doczytania/w1.md', words: 2254, at: min(2) } } };
  assert.equal(S.waitingForText(done), false);
  assert.equal(S.readingMinutes(done), 10);
  // A copy from an older app without meta.mobile, as new as the full one:
  // the full one wins on either side.
  const old = { ...done, meta: { ...done.meta } };
  delete old.meta.mobile;
  assert.equal(S.mergeDocs({ items: [old] }, { items: [done] }).items[0].meta.mobile, false);
  assert.equal(S.mergeDocs({ items: [done] }, { items: [old] }).items[0].meta.mobile, false);
  // A PDF behind a redirect stays a PDF, whatever the page says.
  assert.equal(S.textSource({ ...base, meta: { fetchedAt: min(1), mobile: false, finalUrl: 'https://example.org/a.pdf' } }), 'pdf');
});

// ---------- shelves ----------

function library() {
  const doc = S.emptyDoc();
  const add = (url, fields, status, at) => {
    const { item } = S.addItem(doc, { url, ...fields }, min(at), rnd);
    if (status === 'read') S.updateItem(doc, item.id, { status: 'read' }, min(at + 1));
    return item;
  };
  add('https://www.goodreads.com/book/show/1', { title: 'Middlemarch', note: '★★★★★', tags: ['klasyka'] }, 'read', 1);
  add('https://www.goodreads.com/book/show/2', { title: 'Patria' }, 'read', 3);
  add('https://www.goodreads.com/book/show/3', { title: 'Artemis', tags: ['klasyka'] }, 'unread', 5);
  add('https://example.com/blog/post', { title: 'Wpis' }, 'read', 7);
  return doc;
}

test('slugs: ASCII from Polish names, unique among shelves', () => {
  assert.equal(S.slugify(' Przeczytane książki — 2026! '), 'przeczytane-ksiazki-2026');
  assert.equal(S.slugify('Łódź'), 'lodz');
  const doc = S.emptyDoc();
  const a = S.addShelf(doc, {}, min(0), rnd);
  const b = S.addShelf(doc, {}, min(1), rnd);
  assert.deepEqual([a.name, a.slug, a.kind, a.status, a.public], ['Przeczytane książki', 'przeczytane-ksiazki', 'book', 'read', false]);
  assert.equal(b.slug, 'przeczytane-ksiazki-2');
  S.updateShelf(doc, b.id, { slug: 'Do przeczytania' }, min(2));
  assert.equal(b.slug, 'do-przeczytania');
  S.updateShelf(doc, b.id, { slug: '', name: 'Ulubione' }, min(3));
  assert.equal(b.slug, 'ulubione');
  assert.equal(S.updateShelf(doc, b.id, { name: 'Ulubione' }, min(9)).updatedAt, min(3));
});

test('a shelf holds the links of its kind, status and tags, newest first; sent files stay out', () => {
  const doc = library();
  const titles = (fields) => S.shelfItems(doc.items, S.addShelf(doc, fields, min(10), rnd)).map((i) => i.title);
  assert.deepEqual(titles({}), ['Patria', 'Middlemarch']);
  assert.deepEqual(titles({ status: 'all', tags: 'klasyka' }), ['Artemis', 'Middlemarch']);
  assert.deepEqual(titles({ kind: '', status: 'read' }), ['Wpis', 'Patria', 'Middlemarch']);
  S.addFile(doc, { name: 'a.pdf', size: 1, sha256: 'ab' }, (id) => `https://github.com/o/r/blob/HEAD/${id}.pdf`, min(11), rnd);
  assert.deepEqual(titles({ kind: '', status: 'unread' }), ['Artemis']);
});

test('ratings: their own field, read from a Goodreads note, moved out of it when set', () => {
  const doc = S.emptyDoc();
  const { item } = S.addItem(doc, { url: 'https://example.com/b', note: '★★★★☆ (4/5)\n\nVery good.', kind: 'book' }, 1, rnd);
  assert.equal(S.ratingOf(item), 4);
  assert.equal(S.noteOf(item), 'Very good.');
  S.updateItem(doc, item.id, { rating: '5' }, 2);
  assert.equal(item.rating, 5);
  assert.equal(item.note, 'Very good.');
  assert.equal(S.ratingOf(item), 5);
  S.updateItem(doc, item.id, { rating: 0 }, 3);
  assert.equal(S.ratingOf(item), 0);
  assert.ok(!('rating' in item));
  const { item: only } = S.addItem(doc, { url: 'https://example.com/c', note: '★★☆☆☆ (2/5)' }, 4, rnd);
  assert.equal(S.noteOf(only), '');
  assert.equal(S.ratingOf({ note: 'I give it ★★★ (3/5)' }), 0);
  const back = S.parseDoc(JSON.parse(JSON.stringify({ ...doc, items: [...doc.items, { ...item, id: 'x', url: 'https://example.com/d', rating: 7 }] })));
  assert.deepEqual(back.items.map((i) => i.rating ?? 0), [0, 0, 0]);
  S.updateItem(back, back.items[0].id, { rating: 3 }, 5);
  assert.equal(S.parseDoc(JSON.parse(JSON.stringify(back))).items[0].rating, 3);
});

test('a read date set by hand: kept for read links, ignored for unread ones, null for none', () => {
  const doc = S.emptyDoc();
  const { item } = S.addItem(doc, { url: 'https://example.com/r' }, 1, rnd);
  S.updateItem(doc, item.id, { readAt: 500 }, 2);
  assert.equal(item.readAt, null);
  S.updateItem(doc, item.id, { status: 'read', readAt: 50 }, 3);
  assert.equal(item.readAt, 50);
  S.updateItem(doc, item.id, { status: 'read' }, 4);
  assert.equal(item.readAt, 50);
  S.updateItem(doc, item.id, { status: 'read', readAt: null }, 5);
  assert.equal(item.readAt, null);
  S.updateItem(doc, item.id, { status: 'unread' }, 6);
  S.updateItem(doc, item.id, { status: 'read' }, 7);
  assert.equal(item.readAt, 7);
});

test('the public shelf shows ratings apart from notes, both only with notes on', () => {
  const doc = S.emptyDoc();
  const a = S.addItem(doc, { url: 'https://example.com/a', title: 'A', note: '★★★☆☆ (3/5)\n\nMeh.', kind: 'book' }, 1, rnd).item;
  const b = S.addItem(doc, { url: 'https://example.com/b', title: 'B', kind: 'book' }, 2, rnd).item;
  S.updateItem(doc, a.id, { status: 'read' }, 3);
  S.updateItem(doc, b.id, { status: 'read', rating: 5 }, 4);
  const shelf = S.addShelf(doc, { notes: true }, 5, rnd);
  assert.deepEqual(S.publicShelf(doc.items, shelf).items.map((i) => [i.title, i.rating, i.note]), [['B', 5, undefined], ['A', 3, 'Meh.']]);
  S.updateShelf(doc, shelf.id, { notes: false }, 6);
  assert.deepEqual(S.publicShelf(doc.items, shelf).items.map((i) => [i.rating, i.note]), [[undefined, undefined], [undefined, undefined]]);
});

test('links tagged prywatne stay off every shelf and its public file', () => {
  const doc = library();
  const shelf = S.addShelf(doc, { status: 'all', public: true }, min(10), rnd);
  const patria = doc.items.find((i) => i.title === 'Patria');
  S.updateItem(doc, patria.id, { tags: [...patria.tags, '#Prywatne'] }, min(11));
  assert.deepEqual(S.shelfItems(doc.items, shelf).map((i) => i.title), ['Artemis', 'Middlemarch']);
  assert.ok(!Object.values(S.shelfFiles(doc)).join('').includes('Patria'));
  assert.deepEqual(S.shelfItems(doc.items, S.addShelf(doc, { status: 'all', tags: 'prywatne' }, min(12), rnd)), []);
});

test('the public shelf shows no tags or ids, notes only when asked, and is the same on every device', () => {
  const doc = library();
  const shelf = S.addShelf(doc, { name: 'Książki', description: 'Co czytam' }, min(10), rnd);
  const pub = S.publicShelf(doc.items, shelf);
  assert.equal(pub.doczytaniaShelf, 1);
  assert.deepEqual([pub.name, pub.description, pub.kind, pub.status], ['Książki', 'Co czytam', 'book', 'read']);
  assert.deepEqual(Object.keys(pub.items[1]).sort(), ['addedAt', 'kind', 'readAt', 'status', 'title', 'url']);
  S.updateShelf(doc, shelf.id, { notes: true }, min(11));
  assert.equal(S.publicShelf(doc.items, shelf).items[1].note, '★★★★★');
  // Copies of the document give the same files; only public shelves are files.
  S.updateShelf(doc, shelf.id, { public: true }, min(12));
  S.addShelf(doc, { name: 'Prywatna' }, min(13), rnd);
  const files = S.shelfFiles(doc);
  assert.deepEqual(Object.keys(files), ['ksiazki.json']);
  assert.deepEqual(S.shelfFiles(S.parseDoc(JSON.parse(JSON.stringify(doc)))), files);
});

test('shelves merge by id, the newer edit wins, deleted ones stay deleted, old data without shelves load', () => {
  const phone = library();
  const shelf = S.addShelf(phone, { name: 'Książki' }, min(10), rnd);
  const laptop = S.mergeDocs(S.emptyDoc(), phone);
  S.updateShelf(laptop, shelf.id, { public: true }, min(12));
  S.updateShelf(phone, shelf.id, { name: 'Moje książki' }, min(11));
  let merged = S.mergeDocs(phone, laptop);
  assert.deepEqual([merged.shelves.length, merged.shelves[0].name, merged.shelves[0].public], [1, 'Książki', true]);
  S.deleteShelf(phone, shelf.id, min(13));
  merged = S.mergeDocs(laptop, phone);
  assert.equal(merged.shelves.length, 0);
  assert.deepEqual(S.parseDoc({ items: [] }).shelves, []);
  const parsed = S.parseDoc({ items: [], shelves: [{ id: 'x', name: '  ', slug: 'Zła Nazwa', kind: 'zzz', status: '?', updatedAt: 5 }] }).shelves[0];
  assert.deepEqual([parsed.name, parsed.slug, parsed.kind, parsed.status, parsed.public], ['Półka', 'zla-nazwa', '', 'all', false]);
});

test('book covers: kept from the page data (https only) and shown on the public shelf', () => {
  const doc = S.parseDoc({
    items: [
      { id: 'a', url: 'https://www.goodreads.com/book/show/1', title: 'A', status: 'read', addedAt: 1, updatedAt: 1, readAt: 2,
        meta: { fetchedAt: 5, kind: 'book', isbn: '9780262034333', cover: 'https://covers.openlibrary.org/b/id/13118432-M.jpg' } },
      { id: 'b', url: 'https://www.goodreads.com/book/show/2', title: 'B', status: 'read', addedAt: 1, updatedAt: 1, readAt: 3,
        meta: { fetchedAt: 5, cover: 'javascript:alert(1)' } },
    ],
  });
  assert.equal(doc.items[0].meta.isbn, '9780262034333');
  assert.equal(doc.items[1].meta.cover, undefined);
  const shelf = S.addShelf(doc, {}, 10, rnd);
  const [b, a] = S.publicShelf(doc.items, shelf).items;
  assert.equal(a.cover, 'https://covers.openlibrary.org/b/id/13118432-M.jpg');
  assert.equal(b.cover, undefined);
});

test('authors for display: no page labels, long lists cut', () => {
  const a = (author) => S.authorOf({ meta: { author } });
  assert.equal(a('George Eliot'), 'George Eliot');
  assert.equal(a('Author'), '');
  assert.equal(a('Virginia Woolf 2'), 'Virginia Woolf');
  assert.equal(a('About the author'), '');
  assert.equal(a(undefined), '');
  assert.equal(
    a('Aw; Khai Loong; Kotar; Klemen; Lee; Wanhee; Kim; Seungwoo; Jedoui; Khaled; Venkatesh; Rahul'),
    'Aw, Khai Loong, Kotar, Klemen, Lee, Wanhee, Kim, Seungwoo i in.',
  );
  assert.equal(
    a('Guadalupe Rodríguez Ferrante, Leandro P. Casiraghi, Ignacio Spiousas i in.'),
    'Guadalupe Rodríguez Ferrante, Leandro P. Casiraghi i in.',
  );
  assert.equal(a('Zezi Zeng Yuke Zhao Muzhao Tian Yifan Yang Qi Dai Bei Liu Kai Qiu Bohan'), 'Zezi Zeng Yuke Zhao Muzhao Tian Yifan Yang Qi Dai Bei Liu i in.');
});

test('several kinds can be chosen at once', () => {
  const doc = S.emptyDoc();
  for (const url of ['https://arxiv.org/abs/1', 'https://x.substack.com/p/a', 'https://example.com/news', 'https://www.goodreads.com/book/show/1']) {
    S.addItem(doc, { url }, min(1), rnd);
  }
  const kinds = (k) => S.filterItems(doc.items, { kinds: k }).map(S.kindOf).sort();
  assert.deepEqual(kinds(['paper', 'blog']), ['blog', 'paper']);
  assert.deepEqual(kinds([]).length, 4);
  assert.deepEqual(S.filterItems(doc.items, { kind: 'book' }).map(S.kindOf), ['book']);
});

// ---------- books from Open Library ----------

const OL_ANSWER = {
  numFound: 4,
  docs: [
    {
      key: '/works/OL676009W',
      title: 'Мастер и Маргарита',
      author_name: ['Михаил Булгаков'],
      first_publish_year: 1966,
      cover_i: 12947486,
      editions: { docs: [{ key: '/books/OL39222496M', title: 'Mistrz i  Małgorzata', cover_i: 12857086, isbn: ['8375108553', '9788375108552'] }] },
    },
    { key: '/works/OL109524W', title: 'Solaris', author_name: ['Stanisław Lem'], first_publish_year: 1961, cover_i: 12313764 },
    { key: '/works/OL109524W', title: 'Solaris again' },
    { key: '/books/OL1M', title: 'An edition, not a work' },
    { key: '/works/OL2W', title: 42 },
    { key: '/works/OL3W', title: '<b>Bez okładki</b>', cover_i: '7', first_publish_year: -5, editions: { docs: [{ isbn: ['bad', '030640615X'] }] } },
    null,
  ],
};

test('a search for a book needs two letters and is not a tag filter', () => {
  assert.equal(S.bookSearchUrl('a'), null);
  assert.equal(S.bookSearchUrl('  '), null);
  assert.equal(S.bookSearchUrl('#książki'), null);
  assert.equal(S.bookSearchUrl('lem #sf'), null);
  const u = new URL(S.bookSearchUrl('  Mistrz   i Małgorzata '));
  assert.equal(u.origin + u.pathname, 'https://openlibrary.org/search.json');
  assert.equal(u.searchParams.get('q'), 'Mistrz i Małgorzata');
  assert.equal(u.searchParams.get('limit'), String(S.BOOK_RESULTS));
  assert.match(u.searchParams.get('fields'), /editions\.isbn/);
  assert.equal(u.searchParams.has('lang'), false);
  assert.equal(new URL(S.bookSearchUrl('solaris', { lang: 'nl' })).searchParams.get('lang'), 'nl');
  assert.equal(new URL(S.bookSearchUrl('solaris', { lang: 'xx&q=1' })).searchParams.has('lang'), false);
  assert.equal(new URL(S.bookSearchUrl('solaris', { limit: 3 })).searchParams.get('limit'), '3');
});

test('the languages one reads: known codes, each once', () => {
  assert.deepEqual(S.parseLanguages(['pl', 'en-GB', 'EN', 'nl_NL', 'xx', 7, null, 'nb', 'nn-NO']), ['pl', 'en', 'nl', 'no']);
  assert.deepEqual(S.parseLanguages('pl'), []);
  assert.deepEqual(S.parseLanguages(S.BOOK_LANGUAGES).length, 20);
  assert.deepEqual(S.defaultLanguages(['nl-NL', 'en-US', 'pl']), ['pl', 'nl', 'en']);
  assert.deepEqual(S.defaultLanguages(undefined), ['pl']);
});

test('books from an Open Library answer: the matching edition, each work once, junk dropped', () => {
  const books = S.parseBooks(OL_ANSWER);
  assert.deepEqual(books, [
    {
      url: 'https://openlibrary.org/works/OL676009W',
      title: 'Mistrz i Małgorzata',
      workTitle: 'Мастер и Маргарита',
      author: 'Михаил Булгаков',
      year: 1966,
      cover: 'https://covers.openlibrary.org/b/id/12857086-M.jpg',
      isbn: '9788375108552',
    },
    {
      url: 'https://openlibrary.org/works/OL109524W',
      title: 'Solaris',
      author: 'Stanisław Lem',
      year: 1961,
      cover: 'https://covers.openlibrary.org/b/id/12313764-M.jpg',
    },
    { url: 'https://openlibrary.org/works/OL3W', title: '<b>Bez okładki</b>', author: '', isbn: '030640615X' },
  ]);
  assert.deepEqual(S.parseBooks(null), []);
  assert.deepEqual(S.parseBooks({ docs: 'nope' }), []);
});

test('books in a language: a work without an edition in it keeps the edition matching the words', () => {
  const work = (n, edition) => ({ key: `/works/OL${n}W`, title: `Work ${n}`, editions: { docs: [edition] } });
  const inDutch = S.parseBooks(
    {
      docs: [
        work(1, { title: 'De onoverwinnelijke', language: ['dut'] }),
        work(2, { title: 'Der Unbesiegbare', language: ['ger'] }),
        work(3, { title: 'Bez języka' }),
        work(4, { title: 'Alleen hier', language: ['ger'] }),
      ],
    },
    'nl',
  );
  assert.deepEqual(inDutch.map((b) => [b.title, !!b.otherLanguage]), [
    ['De onoverwinnelijke', false],
    ['Der Unbesiegbare', true],
    ['Bez języka', true],
    ['Alleen hier', true],
  ]);
  const typed = S.parseBooks({
    docs: [work(1, { title: 'The Invincible', language: ['eng'] }), work(2, { title: 'Niezwyciężony', language: ['pol'] }), work(3, { title: 'Typed' })],
  });
  assert.equal(typed.some((b) => 'otherLanguage' in b), false);
  const books = S.booksInLanguage(inDutch, typed);
  assert.deepEqual(books.map((b) => b.title), ['De onoverwinnelijke', 'Niezwyciężony', 'Typed', 'Alleen hier']);
  assert.equal(books.some((b) => 'otherLanguage' in b), false);
});

test('a found book is added with its page data, once', () => {
  const doc = S.emptyDoc();
  const [master] = S.parseBooks(OL_ANSWER);
  const res = S.addBook(doc, master, T0, rnd);
  assert.equal(res.existed, false);
  const item = res.item;
  assert.equal(item.url, 'https://openlibrary.org/works/OL676009W');
  assert.equal(item.title, 'Mistrz i Małgorzata');
  assert.equal(S.kindOf(item), 'book');
  assert.equal(S.authorOf(item), 'Михаил Булгаков');
  assert.deepEqual(item.meta, {
    fetchedAt: T0,
    title: 'Mistrz i Małgorzata',
    site: 'Open Library',
    kind: 'book',
    author: 'Михаил Булгаков',
    date: '1966',
    cover: 'https://covers.openlibrary.org/b/id/12857086-M.jpg',
    isbn: '9788375108552',
    mobile: true,
  });
  // Nothing left for the Action to fetch.
  assert.equal(S.waitingForMeta(doc), false);
  // The page data survive saving and a sync with a copy without them.
  const copy = S.parseDoc(JSON.parse(JSON.stringify(doc)));
  assert.deepEqual(copy.items[0].meta, item.meta);
  const merged = S.mergeDocs(doc, { ...copy, items: [{ ...copy.items[0], meta: undefined }] });
  assert.deepEqual(merged.items[0].meta, item.meta);

  S.toggleRead(doc, item.id, min(1));
  const again = S.addBook(doc, master, min(2), rnd);
  assert.equal(again.existed, true);
  assert.equal(doc.items.length, 1);
  assert.equal(doc.items[0].status, 'unread');
  assert.equal(S.addBook(doc, { title: 'Bez adresu' }, min(3), rnd), null);
});

test('a found book already on the list: by its page, or by title and author', () => {
  const doc = S.emptyDoc();
  const [master, solaris] = S.parseBooks(OL_ANSWER);
  assert.equal(S.bookOnList(doc.items, solaris), null);
  const fromGoodreads = S.addItem(doc, { url: 'https://www.goodreads.com/book/show/95558.Solaris', title: 'Solaris: (Polish edition)' }, T0, rnd).item;
  fromGoodreads.meta = { fetchedAt: T0, author: 'Stanislaw Lem' };
  assert.equal(S.bookOnList(doc.items, solaris), fromGoodreads);
  // The same title by another author is another book.
  assert.equal(S.bookOnList(doc.items, { ...solaris, author: 'Andrzej Sapkowski' }), null);
  // Only books count.
  S.addItem(doc, { url: 'https://example.com/mistrz', title: 'Mistrz i Małgorzata' }, T0, rnd);
  assert.equal(S.bookOnList(doc.items, master), null);
  // The work title counts as well.
  const russian = S.addItem(doc, { url: 'https://lubimyczytac.pl/ksiazka/1/mm', title: 'Мастер и Маргарита' }, T0, rnd).item;
  assert.equal(S.bookOnList(doc.items, master), russian);
  const added = S.addBook(doc, master, min(1), rnd).item;
  assert.equal(S.bookOnList(doc.items, master), added);
});

// ---------- recommendations ----------

const book = (doc, n, { rating = 0, read = false, author = 'Stanisław Lem', title = `Książka ${n}` } = {}, at = min(n)) => {
  const item = S.addBook(doc, { url: `https://openlibrary.org/works/OL${n}W`, title, author }, at, rnd).item;
  if (read) S.updateItem(doc, item.id, { status: 'read' }, at);
  if (rating) S.updateItem(doc, item.id, { rating }, at);
  return item;
};

test('subjects as terms: parts of each once, no generic parts, catalogue labels or people', () => {
  const terms = S.subjectTerms([
    'Fiction, science fiction, general',
    'Science fiction',
    'Space ships -- Fiction.',
    'nyt:combined-print-and-e-book-fiction=2008-01-01',
    'Accessible book',
    'Protected DAISY',
    'Lem, Stanisław, 1921-2006',
    'Polish Science fiction',
    'Reading Level-Grade 11',
    'Planets (Fiction)',
    42,
  ]);
  assert.deepEqual(terms, [
    { key: 'science fiction', label: 'science fiction' },
    { key: 'space ships', label: 'Space ships' },
    { key: 'polish science fiction', label: 'Polish Science fiction' },
    { key: 'planets', label: 'Planets' },
  ]);
  assert.deepEqual(S.subjectTerms(null), []);
  assert.equal(S.subjectTerms(Array.from({ length: 30 }, (_, i) => `Temat ${String.fromCharCode(97 + i)}x`)).length, 15);
});

test('search answers keep subjects and readers for recommendations, not in the saved book', () => {
  const [solaris] = S.parseBooks({
    docs: [
      {
        key: '/works/OL1W',
        title: 'Solaris',
        author_name: ['Stanisław Lem'],
        subject: ['Science fiction', '  Planets ', 7, ''],
        already_read_count: 40,
        want_to_read_count: 60,
        ratings_average: 4.1234,
        ratings_count: 25,
      },
      { key: '/works/OL2W', title: 'B', ratings_average: 9, ratings_count: 3, already_read_count: -1 },
    ],
  });
  assert.deepEqual(solaris.subjects, ['Science fiction', 'Planets']);
  assert.equal(solaris.readers, 100);
  assert.deepEqual(solaris.ratings, { average: 4.12, count: 25 });
  const doc = S.emptyDoc();
  const item = S.addBook(doc, solaris, T0, rnd).item;
  assert.equal(JSON.stringify(item).includes('Planets'), false);
  assert.equal(JSON.stringify(item).includes('readers'), false);
  assert.match(new URL(S.bookSearchUrl('solaris')).searchParams.get('fields'), /(^|,)subject(,|$)/);
});

test('the books that say most about one’s taste: high ratings first, low ones never', () => {
  const doc = S.emptyDoc();
  const unread = book(doc, 1);
  const five = book(doc, 2, { read: true, rating: 5 });
  const two = book(doc, 3, { read: true, rating: 2 });
  const read = book(doc, 4, { read: true });
  const four = book(doc, 5, { read: true, rating: 4 });
  S.addItem(doc, { url: 'https://example.com/artykul' }, min(6), rnd);
  assert.deepEqual(S.recommendationSeeds(doc.items).map((i) => i.id), [five.id, four.id, read.id, unread.id]);
  assert.deepEqual(S.recommendationSeeds(doc.items, { max: 2 }).map((i) => i.id), [five.id, four.id]);
  assert.deepEqual(S.recommendationSeeds(doc.items, { seedId: two.id }).map((i) => i.id), [two.id]);
  assert.equal(S.bookWeight(two), -0.5);
  // A Goodreads rating in the note counts.
  const gr = S.addItem(doc, { url: 'https://www.goodreads.com/book/show/1', note: '★☆☆☆☆ (1/5)\nNudne.' }, min(7), rnd).item;
  assert.equal(S.bookWeight(gr), -1);
});

test('the books recommendations come from: added or read lately, with a tag', () => {
  const doc = S.emptyDoc();
  const DAY = 86400000;
  const now = T0 + 400 * DAY;
  const old = book(doc, 1, { read: true, rating: 5 }, T0);
  const added = book(doc, 2, {}, now - 10 * DAY);
  const read = book(doc, 3, {}, now - 200 * DAY);
  S.updateItem(doc, read.id, { status: 'read' }, now - 20 * DAY);
  const tagged = book(doc, 4, { read: true }, now - 50 * DAY);
  S.updateItem(doc, tagged.id, { tags: ['sf'] }, now - 50 * DAY);
  S.addItem(doc, { url: 'https://example.com/nowy', tags: ['sf'] }, now - DAY, rnd);
  // A read book with no date of reading: only "read any time".
  const undated = book(doc, 5, { read: true }, now - 5 * DAY);
  doc.items.find((i) => i.id === undated.id).readAt = null;
  const ids = (f) => S.recommendationBooks(doc.items, f, now).map((i) => i.id);
  assert.deepEqual(ids(), [old.id, added.id, read.id, tagged.id, undated.id]);
  assert.deepEqual(ids({ date: 'added', days: 30 }), [added.id, undated.id]);
  assert.deepEqual(ids({ date: 'read', days: 30 }), [read.id]);
  assert.deepEqual(ids({ date: 'read', days: 90 }), [read.id, tagged.id]);
  assert.deepEqual(ids({ date: 'read', days: 0 }), [old.id, read.id, tagged.id, undated.id]);
  assert.deepEqual(ids({ tag: 'sf' }), [tagged.id]);
  assert.deepEqual(ids({ date: 'added', days: 30, tag: 'sf' }), []);
  // At least a rating; a Goodreads one in the note counts.
  S.updateItem(doc, read.id, { rating: 4 }, now);
  S.updateItem(doc, tagged.id, { note: '★★★☆☆ (3/5)' }, now);
  assert.deepEqual(ids({ rating: 5 }), [old.id]);
  assert.deepEqual(ids({ rating: 4 }), [old.id, read.id]);
  assert.deepEqual(ids({ rating: 3, date: 'read', days: 90 }), [read.id, tagged.id]);
  assert.deepEqual(S.recommendationSeeds(S.recommendationBooks(doc.items, { date: 'read', days: 90 }, now)).map((i) => i.id), [read.id, tagged.id]);
});

test('the subjects of a book of the list: looked up by title and author, its own work preferred', () => {
  const doc = S.emptyDoc();
  const ol = book(doc, 7, { title: 'Solaris: powieść', author: 'Stanisław Lem, Jan Kowalski' });
  const u = new URL(S.subjectLookupUrl(ol));
  assert.equal(u.searchParams.get('q'), 'Solaris Stanisław Lem');
  assert.equal(S.subjectKey(ol), 'OL7W');
  const answer = {
    docs: [
      { key: '/works/OL99W', title: 'Solaris', author_name: ['Stanisław Lem'], subject: ['Other'] },
      { key: '/works/OL7W', title: 'Solaris', author_name: ['Stanisław Lem'], subject: ['Science fiction'] },
    ],
  };
  assert.deepEqual(S.parseSubjectLookup(answer, ol), ['Science fiction']);
  const gr = S.addItem(doc, { url: 'https://www.goodreads.com/book/show/95558', title: 'Solaris' }, T0, rnd).item;
  gr.meta = { fetchedAt: T0, author: 'Stanislaw Lem' };
  assert.equal(S.subjectKey(gr), 'goodreads.com/book/show/95558');
  assert.deepEqual(S.parseSubjectLookup(answer, gr), ['Other']);
  assert.deepEqual(S.parseSubjectLookup({ docs: [{ key: '/works/OL5W', title: 'Inna', subject: ['X'] }] }, gr), []);
  assert.deepEqual(S.parseSubjectLookup(null, gr), []);
  assert.equal(S.subjectLookupUrl({ ...gr, title: 'x', meta: undefined, url: 'https://x.org/a' }), null);
});

// ---------- descriptions of books ----------

test('the description of a work: plain text, without links, notes after a rule, credits and quotes around it', () => {
  assert.equal(S.workJsonUrl({ url: 'https://openlibrary.org/works/OL46615W' }), 'https://openlibrary.org/works/OL46615W.json');
  assert.equal(S.workJsonUrl({ url: 'https://openlibrary.org/works/OL46615W/Austerlitz' }), 'https://openlibrary.org/works/OL46615W.json');
  assert.equal(S.workJsonUrl({ url: 'https://openlibrary.org/books/OL1M' }), null);
  assert.equal(S.workJsonUrl(null), null);
  // As Open Library has them.
  const austerlitz = {
    description: {
      type: '/type/text',
      value: `"Austerlitz is the story of a man's search for the answer to his life's central riddle. There, faced with the void at the heart of twentieth-century Europe, he struggles to rescue his heritage from oblivion."--P. [2] of cover.`,
    },
  };
  assert.equal(
    S.parseWorkDescription(austerlitz),
    "Austerlitz is the story of a man's search for the answer to his life's central riddle. There, faced with the void at the heart of twentieth-century Europe, he struggles to rescue his heritage from oblivion.",
  );
  const markdown = {
    description:
      'The first of the **Earthsea** books. See [Le Guin](https://openlibrary.org/authors/OL1A) ([source][1])\r\n\r\nA boy  learns\r\nmagic.<br>On Roke.\r\n\r\n----------\r\nAlso contained in:\r\n\r\n - [The Earthsea Quartet](https://openlibrary.org/works/OL2W)\r\n\r\n  [1]: https://en.wikipedia.org/wiki/A_Wizard_of_Earthsea',
  };
  assert.equal(S.parseWorkDescription(markdown), 'The first of the Earthsea books. See Le Guin\n\nA boy learns magic.\n\nOn Roke.');
  assert.equal(S.parseWorkDescription({ description: 'A family saga &amp; more.\n-- Provided by publisher.' }), 'A family saga & more.');
  // A bare "--" after the quotes; a subtitle first (as Open Library has them).
  assert.equal(
    S.parseWorkDescription({ description: '"Features the work of Eliot Porter, known for his innovative techniques in color photography"--' }),
    'Features the work of Eliot Porter, known for his innovative techniques in color photography',
  );
  assert.equal(
    S.parseWorkDescription({ description: 'Subtitle: How our minds, society, and neurosexism create difference\r\n\r\nDrawing on the latest research.\r\n\r\nCornelia Fine is an academic psychologist.' }),
    'Drawing on the latest research.\n\nCornelia Fine is an academic psychologist.',
  );
  assert.equal(S.parseWorkDescription({ description: 'The war of 1914--1918.' }), 'The war of 1914--1918.');
  // Quotes inside stay.
  assert.equal(S.parseWorkDescription({ description: '"Big Brother" is watching. "Not me," says Winston.' }), '"Big Brother" is watching. "Not me," says Winston.');
  for (const none of [{}, { description: '' }, { description: { type: '/type/text' } }, { description: 42 }, null, 'text']) {
    assert.equal(S.parseWorkDescription(none), '');
  }
  // A long one ends with a whole sentence, else a whole word.
  const sentence = 'Winston Smith works in the Ministry of Truth, where he alters the records. ';
  const long = S.parseWorkDescription({ description: sentence.repeat(20) });
  assert.ok(long.length <= 1000);
  assert.ok(long.endsWith('records.'));
  const words = S.parseWorkDescription({ description: 'word '.repeat(300) });
  assert.ok(words.length <= 1000);
  assert.ok(words.endsWith('word…'));
});

test('a description from Open Library goes into the page data of a book without one, newer for other devices', () => {
  const doc = S.emptyDoc();
  const ol = book(doc, 7, { title: 'Austerlitz', author: 'W. G. Sebald' });
  assert.equal(S.describable(ol), true);
  const before = ol.meta;
  assert.equal(S.setDescription(doc, ol.id, 'A man searches for his past.', min(1)), true);
  assert.equal(S.descriptionOf(ol), 'A man searches for his past.');
  assert.equal(ol.meta.fetchedAt, before.fetchedAt + 1); // added at min(7), looked up "before" it: still newer
  assert.equal(ol.meta.mobile, true);
  assert.equal(ol.meta.cover, before.cover);
  assert.equal(S.describable(ol), false);
  // Not replaced, and nothing for an empty one.
  assert.equal(S.setDescription(doc, ol.id, 'Another.', min(20)), false);
  assert.equal(S.descriptionOf(ol), 'A man searches for his past.');
  const other = book(doc, 8, { title: 'Stoner' });
  assert.equal(S.setDescription(doc, other.id, '  ', min(20)), false);
  assert.equal(S.setDescription(doc, 'no-such-id', 'X.', min(20)), false);
  assert.equal(S.setDescription(doc, other.id, 'A quiet life.', min(20)), true);
  assert.equal(other.meta.fetchedAt, min(20));
  // The device that looked it up wins over one with the page data before.
  const older = JSON.parse(JSON.stringify(doc));
  delete older.items.find((i) => i.id === other.id).meta.description;
  older.items.find((i) => i.id === other.id).meta.fetchedAt = min(8);
  const merged = S.mergeDocs(older, doc);
  assert.equal(S.descriptionOf(merged.items.find((i) => i.id === other.id)), 'A quiet life.');
  assert.equal(S.descriptionOf(S.mergeDocs(doc, older).items.find((i) => i.id === other.id)), 'A quiet life.');
  // Only books with page data without an error: the Action fills in the rest.
  const waiting = S.addItem(doc, { url: 'https://www.goodreads.com/book/show/1', title: 'Lalka', kind: 'book' }, min(30), rnd).item;
  assert.equal(S.describable(waiting), false);
  assert.equal(S.setDescription(doc, waiting.id, 'A doll.', min(31)), false);
  waiting.meta = { fetchedAt: min(30), error: 'HTTP 403' };
  assert.equal(S.describable(waiting), false);
  waiting.meta = { fetchedAt: min(30), title: 'Lalka', author: 'Bolesław Prus' };
  assert.equal(S.describable(waiting), true);
  const article = S.addItem(doc, { url: 'https://example.org/a', title: 'Artykuł' }, min(30), rnd).item;
  article.meta = { fetchedAt: min(30) };
  assert.equal(S.describable(article), false);
  // A book from elsewhere: its work found by title and author.
  const answer = { docs: [{ key: '/works/OL9W', title: 'Lalka', author_name: ['Bolesław Prus'] }] };
  assert.equal(S.workJsonUrl(S.findWork(answer, waiting)), 'https://openlibrary.org/works/OL9W.json');
  assert.equal(S.findWork({ docs: [{ key: '/works/OL5W', title: 'Faraon', author_name: ['Bolesław Prus'] }] }, waiting), null);
});

test('books imported with only facts or a cut-off description get one, and keep the facts after it', () => {
  const doc = S.emptyDoc();
  const imported = (n, description, isbn) => {
    const item = S.addItem(doc, { url: `https://www.goodreads.com/book/show/${n}`, title: `Book ${n}`, kind: 'book' }, min(n), rnd).item;
    item.meta = { fetchedAt: min(n), title: `Book ${n}`, site: 'Goodreads', author: 'Ann Author', mobile: true, description, ...(isbn ? { isbn } : {}) };
    return item;
  };
  // As in a real list: pages and publisher (however long), a publisher, the first words of one.
  const pages = imported(1, '149 str. · Anchor', '9780385494328');
  const longPublisher = imported(2, '352 str. · Belknap Press: An Imprint of Harvard University Press');
  const publisher = imported(3, 'WEIDENFELD & NICOLSON');
  const cut = imported(4, 'Can octopuses feel pain and pleasure? What about crabs,…');
  const sentence = imported(5, 'A man searches for his past.');
  const real = imported(6, '"A controversial, idea-driven book that challenges everything you know about sex, marriage, family."');
  assert.deepEqual([pages, longPublisher, publisher, cut, sentence, real].map(S.describable), [true, true, true, true, false, false]);
  assert.equal(S.stubDescription(''), true);
  assert.equal(S.stubDescription('496 str.'), true);
  assert.equal(S.stubDescription('Seuil'), true);
  assert.equal(S.stubDescription('Short.\n\n149 str.'), false);

  assert.equal(S.setDescription(doc, pages.id, 'A history of two hours.', min(10)), true);
  assert.equal(S.descriptionOf(pages), 'A history of two hours.\n\n149 str. · Anchor');
  assert.equal(S.describable(pages), false);
  assert.equal(S.setDescription(doc, publisher.id, 'A novel.', min(10)), true);
  assert.equal(S.descriptionOf(publisher), 'A novel.\n\nWEIDENFELD & NICOLSON');
  // A cut-off beginning goes.
  assert.equal(S.setDescription(doc, cut.id, 'Can octopuses feel pain and pleasure? What about crabs, shrimps, bees?', min(10)), true);
  assert.equal(S.descriptionOf(cut), 'Can octopuses feel pain and pleasure? What about crabs, shrimps, bees?');
  // A long one is cut after a sentence so that the facts fit.
  const long = Array.from({ length: 40 }, (_, i) => `Sentence number ${i} is here.`).join(' ');
  assert.equal(S.setDescription(doc, longPublisher.id, long, min(10)), true);
  const text = S.descriptionOf(longPublisher);
  assert.ok(text.length <= 1000, text.length);
  assert.match(text, /is here\.\n\n352 str\. · Belknap Press: An Imprint of Harvard University Press$/);
  // Nothing that would still count as none (it would be looked up again and again).
  const bare = imported(7, '');
  assert.equal(S.setDescription(doc, bare.id, 'Novel', min(10)), false);
  assert.equal(S.describable(bare), true);

  // The edition with the ISBN, and its work.
  assert.equal(S.isbnJsonUrl(pages), 'https://openlibrary.org/isbn/9780385494328.json');
  assert.equal(S.isbnJsonUrl({ meta: { isbn: '0-385-49432-x' } }), 'https://openlibrary.org/isbn/038549432X.json');
  assert.equal(S.isbnJsonUrl({ meta: { isbn: '12345' } }), null);
  assert.equal(S.isbnJsonUrl(sentence), null);
  const edition = { key: '/books/OL7440455M', title: 'The Gift', works: [{ key: '/works/OL1855885W' }] };
  assert.equal(S.editionWorkUrl(edition), 'https://openlibrary.org/works/OL1855885W.json');
  assert.equal(S.parseWorkDescription(edition), '');
  assert.equal(S.parseWorkDescription({ ...edition, description: { type: '/type/text', value: 'Of the edition.' } }), 'Of the edition.');
  for (const bad of [null, {}, { works: [] }, { works: [{ key: '/authors/OL1A' }] }, { works: 'x' }]) assert.equal(S.editionWorkUrl(bad), null);
  // An edition with the ISBN is the book only with its title (Open Library has wrong ISBNs).
  assert.equal(S.sameTitle("Einstein's Clocks, Poincare's Maps", "Einstein's Clocks and Poincaré's Maps: Empires of Time"), true);
  assert.equal(S.sameTitle('The knowledge machine', 'The Knowledge Machine: How Irrationality Created Modern Science'), true);
  assert.equal(S.sameTitle('Jadąc do Babadag', 'Jadac do Babadag'), true);
  assert.equal(S.sameTitle('Danubio', 'Cuentos de los hermanos Grimm'), false);
  assert.equal(S.sameTitle('', 'Danubio'), false);
  assert.equal(S.sameTitle(undefined, 'Danubio'), false);

  // Every work of the same title and author, its own first: one book is often several works.
  const lalka = S.addItem(doc, { url: 'https://openlibrary.org/works/OL3W', title: 'Lalka', kind: 'book' }, min(20), rnd).item;
  lalka.meta = { fetchedAt: min(20), title: 'Lalka', author: 'Bolesław Prus', site: 'Open Library' };
  const answer = {
    docs: [
      { key: '/works/OL1W', title: 'Lalka', author_name: ['Bolesław Prus'] },
      { key: '/works/OL2W', title: 'Lalka', author_name: ['Someone Else'] },
      { key: '/works/OL3W', title: 'Lalka (Polish edition)', author_name: ['B. Prus'] },
      { key: '/works/OL4W', title: 'Faraon', author_name: ['Bolesław Prus'] },
      { key: '/works/OL5W', title: 'LALKA: powieść', author_name: ['Prus, Bolesław'] },
    ],
  };
  assert.deepEqual(S.findWorks(answer, lalka).map((b) => S.workOf(b.url)), ['OL3W', 'OL1W', 'OL5W']);
  assert.equal(S.workOf(S.findWork(answer, lalka).url), 'OL3W');
  assert.deepEqual(S.findWorks({ docs: [] }, lalka), []);
});

// A list: two loved science fiction books by Lem, a disliked romance, a
// thriller to read; subjects as Open Library has them.
function tasteFixture() {
  const doc = S.emptyDoc();
  const solaris = book(doc, 1, { read: true, rating: 5, title: 'Solaris' });
  const eden = book(doc, 2, { read: true, rating: 4, title: 'Eden' });
  const romance = book(doc, 3, { read: true, rating: 1, title: 'Romans', author: 'Ktoś Inny' });
  const thriller = book(doc, 4, { title: 'Thriller', author: 'Jo Nesbø' });
  const subjects = {
    OL1W: ['Science fiction', 'Planets -- Fiction', 'Polish fiction'],
    OL2W: ['Fiction, science fiction, general', 'Space ships', 'Polish fiction'],
    OL3W: ['Love stories', 'Fiction, romance, general'],
    OL4W: ['Detective and mystery stories', 'Polish fiction'],
  };
  const profile = S.tasteProfile(doc.items, (i) => subjects[S.subjectKey(i)] ?? null);
  return { doc, profile, solaris, eden, romance, thriller };
}

test('the taste profile: subjects and authors weighted by ratings, with the books they come from', () => {
  const { profile, solaris, eden, romance } = tasteFixture();
  const sf = profile.terms.get('science fiction');
  assert.equal(sf.label, 'Science fiction');
  assert.ok(Math.abs(sf.weight - (3 / 3 + 2 / 3)) < 1e-9);
  // A book counts as much whatever the number of its subjects.
  const many = S.tasteProfile([solaris, eden], (i) => (i.id === solaris.id ? Array.from({ length: 12 }, (_, k) => `Temat ${k}`) : ['Jeden']), () => 1);
  const total = (id) => [...many.terms.values()].reduce((sum, t) => sum + (t.books.find(([b]) => b === id)?.[1] ?? 0), 0);
  assert.ok(Math.abs(total(solaris.id) - 1) < 1e-9);
  assert.ok(total(eden.id) <= 1);
  assert.deepEqual(profile.books.get(solaris.id).terms, ['science fiction', 'planets', 'polish fiction']);
  assert.deepEqual(sf.books.map(([id]) => id), [solaris.id, eden.id]);
  assert.ok(profile.terms.get('love stories').weight < 0);
  assert.deepEqual(profile.terms.get('love stories').books, []);
  assert.equal(profile.authors.get('stanislaw lem').weight, 5);
  assert.ok(profile.terms.get('polish fiction').weight > sf.weight);
  assert.equal(profile.terms.has('romance'), true);
  // Books like one: every subject of that book alone.
  const one = S.tasteProfile([romance], () => ['Love stories'], () => 1);
  assert.ok(Math.abs(one.terms.get('love stories').weight - 1 / 3) < 1e-9);
});

test('the searches: the strongest subject, then one of each book drawn by weight; authors of loved books', () => {
  const { profile } = tasteFixture();
  const qs = S.recommendationQueries(profile, { subjects: 3, random: () => 0 });
  assert.deepEqual(
    qs.map((q) => [q.type, q.value]),
    [
      ['subject', 'Polish fiction'],
      ['subject', 'Science fiction'], // Solaris
      ['subject', 'Space ships'], // Eden
      ['author', 'Stanisław Lem'],
    ],
  );
  // Another draw takes other books first, the less liked too; negative
  // subjects never come.
  const other = S.recommendationQueries(profile, { subjects: 3, random: () => 0.99 });
  assert.equal(other[1].value, 'Detective and mystery stories');
  // More searches than books: the strongest subjects left.
  assert.equal(S.recommendationQueries(profile, { subjects: 5, random: () => 0 }).filter((q) => q.type === 'subject').length, 5);
  assert.equal(S.recommendationQueries(profile, { subjects: 10 }).some((q) => q.value === 'Love stories'), false);
  const u = new URL(S.recommendationUrl(qs[0], { lang: 'pl' }));
  assert.equal(u.searchParams.get('subject'), 'Polish fiction');
  assert.equal(u.searchParams.get('lang'), 'pl');
  // Only works with a Polish edition: lang alone leaves the others in.
  assert.equal(u.searchParams.get('language'), 'pol');
  assert.equal(new URL(S.recommendationUrl(qs[0])).searchParams.has('language'), false);
  assert.match(u.searchParams.get('fields'), /subject/);
  assert.equal(new URL(S.recommendationUrl(qs[3])).searchParams.get('author'), 'Stanisław Lem');
  assert.equal(S.recommendationUrl({ type: 'subject', value: '  ' }), null);
});

test('recommendations: ranked by the profile, without books on the list, turned down or of another language', () => {
  const { doc, profile, solaris, eden } = tasteFixture();
  const ol = (n, title, author, subject, extra = {}) => ({ key: `/works/OL${n}W`, title, author_name: [author], subject, ...extra });
  const results = [
    {
      query: { type: 'subject', key: 'science fiction', value: 'Science fiction' },
      books: S.parseBooks({
        docs: [
          ol(1, 'Solaris', 'Stanisław Lem', ['Science fiction']), // on the list
          ol(10, 'Diuna', 'Frank Herbert', ['Science fiction', 'Planets']),
          ol(11, 'Kochanie', 'Ktoś', ['Love stories', 'Science fiction']),
          ol(12, 'Nudy', 'Ktoś Trzeci', ['Love stories']),
          ol(13, 'Fiasko', 'Stanisław Lem', ['Science fiction', 'Space ships'], { already_read_count: 500 }),
          ol(14, 'Niezwyciężony', 'Stanisław Lem', ['Science fiction']),
          ol(15, 'Cyberiada', 'Stanisław Lem', ['Science fiction']),
          ol(16, 'Odrzucona', 'Ktoś', ['Science fiction']),
          ol(18, 'Statki', 'Ktoś Piąty', ['Space ships', 'Science fiction']),
          ol(17, 'Bez tematów', 'Ktoś Czwarty'),
        ],
      }),
    },
    {
      query: { type: 'subject', key: 'planets', value: 'Planets' },
      books: S.parseBooks({ docs: [ol(10, 'Diuna', 'Frank Herbert', ['Science fiction', 'Planets']), ol(17, 'Bez tematów', 'Ktoś Czwarty')] }),

    },
  ];
  S.dismissBook(doc, 'https://openlibrary.org/works/OL16W', min(10));
  const recs = S.rankRecommendations(results, profile, doc.items, doc.dismissed);
  const titles = recs.map((r) => r.book.title);
  assert.deepEqual(titles.slice(0, 2), ['Fiasko', 'Diuna']);
  assert.equal(titles.includes('Solaris'), false); // on the list
  assert.equal(titles.includes('Odrzucona'), false); // turned down
  assert.equal(titles.includes('Nudy'), false); // only a disliked subject
  assert.ok(titles.includes('Bez tematów')); // the subjects it was found under count
  assert.equal(titles.filter((t) => ['Fiasko', 'Niezwyciężony', 'Cyberiada'].includes(t)).length, 2); // two per author
  assert.equal(titles.includes('Kochanie'), false); // one liked subject in common, and a disliked one
  const fiasko = recs[0];
  assert.equal(fiasko.sameAuthor, true);
  assert.deepEqual(fiasko.because, [solaris.id, eden.id]);
  assert.deepEqual(fiasko.topics, ['Science fiction', 'Space ships']);
  assert.equal('readers' in fiasko.book, false);
  const diuna = recs[1];
  assert.equal(diuna.sameAuthor, false);
  assert.deepEqual(diuna.topics, ['Science fiction', 'Planets']);
  assert.deepEqual(S.rankRecommendations(results, profile, doc.items, doc.dismissed, { max: 1 }).length, 1);
  assert.deepEqual(recs.find((r) => r.book.title === 'Statki').because, [eden.id, solaris.id]);
  // Like one book of the list at most perBook times before the others.
  const spread = S.rankRecommendations(results, profile, doc.items, doc.dismissed, { perBook: 1 });
  assert.deepEqual(spread.slice(0, 2).map((r) => r.because[0]), [solaris.id, eden.id]);
  assert.equal(spread.length, recs.length);
  // A book found only in another language than the one asked for goes.
  const foreign = [{ query: results[0].query, books: [{ ...results[0].books[1], otherLanguage: true }] }];
  assert.equal(S.rankRecommendations(foreign, profile, doc.items, {}, { onlyLanguage: true }).length, 0);
  assert.equal(S.rankRecommendations(foreign, profile, doc.items, {}).length, 1);
});

// Subjects as Open Library has them (December 2026).
const OL_SUBJECTS = {
  wimpy: ['School stories', 'Families', 'Diaries', 'Middle schools', 'Family life', 'Fiction', "Children's stories", 'Schools', 'Friendship', 'Juvenile fiction', 'Comics & Graphic Novels', 'Socialization', 'Interpersonal Relations', 'Child', 'Humorous fiction', 'Friends', 'Family', "Children's fiction", 'Polish language materials', 'Large type books', 'JUVENILE FICTION -- Humorous Stories', 'Humorous stories', 'Translations into Chinese'],
  bikont: ['Collective memory', 'Jews', 'Diaries', 'Holocaust, Jewish (1939-1945)', 'History', 'Ethnic relations', 'Biography', 'Antisemitism', 'Europe, ethnic relations', 'Jews, poland', 'Poland, history', 'Memory', 'HISTORY / Holocaust', 'HISTORY / Europe / Eastern', 'Holocaust', 'Massakrer'],
  patria: ['Romance literature', 'Terrorism', 'Fiction', 'Families', 'Victims of terrorism', 'Terrorists', 'Violencia', 'ETA (Organization)', 'Ficción', 'Forgiveness', 'Fiction, war & military', 'Fiction, family life', 'New York Times reviewed', 'Novela'],
  bergreen: ['Open Library Staff Picks', 'Travel', 'Voyages around the world', 'Nonfiction', 'History', 'Explorers', 'Biography', 'New York Times reviewed', 'Explorers, juvenile literature', 'Voyages and travels, juvenile literature', 'JUVENILE NONFICTION / History / Exploration & Discovery', 'Juvenile literature', 'Portugal, biography'],
  moonwalking: ['New York Times bestseller', 'Memory', 'memory improvement', 'mnemonics', 'brain training', 'neuroscience', 'psychology', 'personal development', 'Large type books', 'nyt:paperback-nonfiction=2012-03-18', 'New York Times reviewed', 'Self-Improvement', 'Memoir', 'Nonfiction'],
};

test('children’s books and fiction told from the subjects; catalogue labels are no subjects', () => {
  assert.equal(S.forChildren(OL_SUBJECTS.wimpy), true);
  // "Juvenile literature" for an edition for the young: still a book for adults.
  assert.equal(S.forChildren(OL_SUBJECTS.bergreen), false);
  assert.equal(S.forChildren(OL_SUBJECTS.bikont), false);
  assert.equal(S.formOf(OL_SUBJECTS.patria), 'fiction');
  assert.equal(S.formOf(OL_SUBJECTS.wimpy), 'fiction');
  assert.equal(S.formOf(OL_SUBJECTS.bikont), 'nonfiction');
  assert.equal(S.formOf(OL_SUBJECTS.moonwalking), 'nonfiction');
  assert.equal(S.formOf(['Planets']), '');
  const keys = S.subjectTerms(OL_SUBJECTS.moonwalking).map((t) => t.key);
  for (const k of ['new york times bestseller', 'new york times reviewed', 'nonfiction']) assert.equal(keys.includes(k), false, k);
  const wimpy = S.subjectTerms(OL_SUBJECTS.wimpy).map((t) => t.key);
  assert.equal(wimpy.some((k) => /translations|language materials|large type/.test(k)), false);
  assert.ok(S.subjectTerms(['HISTORY / Holocaust']).some((t) => t.key === 'holocaust'));
  assert.ok(S.termPrior('families') < S.termPrior('holocaust'));
  // Narrators are not authors.
  const [foer] = S.parseBooks({ docs: [{ key: '/works/OL15683431W', title: 'Moonwalking with Einstein', author_name: ['Joshua Foer', 'Mike Chamberlain (Narrator) Joshua Foer'] }] });
  assert.equal(foer.author, 'Joshua Foer');
});

test('recommendations need subjects that say something: no school diary for a book on a pogrom', () => {
  const doc = S.emptyDoc();
  const add = (n, title, author, key, rating) => {
    const item = book(doc, n, { read: true, rating, title, author });
    return [item, key];
  };
  const seeds = [add(1, 'My z Jedwabnego', 'Anna Bikont', 'bikont', 5), add(2, 'Patria', 'Fernando Aramburu', 'patria', 5), add(3, 'Over the Edge of the World', 'Laurence Bergreen', 'bergreen', 4)];
  const subjectsById = Object.fromEntries(seeds.map(([i, k]) => [i.id, OL_SUBJECTS[k]]));
  const profile = S.tasteProfile(doc.items, (i) => subjectsById[i.id]);
  const ol = (n, title, author, subject) => ({ key: `/works/OL${n}W`, title, author_name: [author], subject });
  const wimpy = ol(20, 'Diary of a Wimpy Kid', 'Jeff Kinney', OL_SUBJECTS.wimpy);
  const moon = ol(21, 'Moonwalking with Einstein', 'Joshua Foer', OL_SUBJECTS.moonwalking);
  const neighbours = ol(22, 'Sąsiedzi', 'Jan Tomasz Gross', ['Jews', 'Holocaust, Jewish (1939-1945)', 'Poland, history', 'Antisemitism', 'Massacres']);
  const saga = ol(23, 'Saga rodu', 'Ktoś', ['Fiction', 'Families', 'Family life', 'Love']);
  const basque = ol(24, 'Los peces de la amargura', 'Fernando Aramburu', ['Fiction', 'Terrorism', 'Short stories']);
  const terror = ol(25, 'Powieść o zamachu', 'Ktoś Inny', ['Fiction', 'Terrorism', 'Victims of terrorism', 'Families']);
  const results = [
    { query: { type: 'subject', key: 'diaries', value: 'Diaries' }, books: S.parseBooks({ docs: [wimpy, moon, saga] }) },
    { query: { type: 'subject', key: 'holocaust', value: 'Holocaust' }, books: S.parseBooks({ docs: [neighbours] }) },
    { query: { type: 'subject', key: 'families', value: 'Families' }, books: S.parseBooks({ docs: [saga, wimpy] }) },
    { query: { type: 'subject', key: 'terrorism', value: 'Terrorism' }, books: S.parseBooks({ docs: [terror] }) },
    { query: { type: 'author', key: 'fernando aramburu', value: 'Fernando Aramburu' }, books: S.parseBooks({ docs: [basque] }) },
  ];
  const recs = S.rankRecommendations(results, profile, doc.items, {});
  const titles = recs.map((r) => r.book.title);
  assert.equal(titles.includes('Diary of a Wimpy Kid'), false); // for children, like no book of the list
  assert.equal(titles.includes('Moonwalking with Einstein'), false); // only "Memory" in common
  assert.equal(titles.includes('Saga rodu'), false); // only broad subjects
  assert.deepEqual(recs.find((r) => r.book.title === 'Sąsiedzi').because, [seeds[0][0].id]);
  assert.deepEqual(recs.find((r) => r.book.title === 'Powieść o zamachu').because, [seeds[1][0].id]);
  assert.ok(titles.includes('Los peces de la amargura')); // the same author
  // A child's book on the list (a daughter's, on the same list): books for
  // children like it, not like the books for adults.
  const kid = book(doc, 9, { read: true, rating: 5, title: 'Mikołajek', author: 'René Goscinny' });
  subjectsById[kid.id] = ["Children's stories", 'Schools', 'Humorous stories', 'Juvenile fiction', 'Diaries', 'Friendship', 'Families'];
  const mixed = S.tasteProfile(doc.items, (i) => subjectsById[i.id]);
  assert.equal(mixed.books.get(kid.id).forChildren, true);
  const withKids = S.rankRecommendations(results, mixed, doc.items, {});
  assert.deepEqual(withKids.find((r) => r.book.title === 'Diary of a Wimpy Kid')?.because, [kid.id]);
  assert.deepEqual(withKids.find((r) => r.book.title === 'Sąsiedzi').because, [seeds[0][0].id]);
});

test('books turned down stay so on every device; taking one back wins when later', () => {
  const a = S.emptyDoc();
  const b = S.emptyDoc();
  const url = 'https://openlibrary.org/works/OL5W';
  S.dismissBook(a, url, min(1));
  assert.equal(S.isDismissed(a, url), true);
  let m = S.mergeDocs(a, b);
  assert.equal(S.isDismissed(m, 'https://openlibrary.org/works/OL5W/'), true);
  S.dismissBook(b, url, min(2), true);
  m = S.mergeDocs(a, b);
  assert.equal(S.isDismissed(m, url), false);
  assert.deepEqual(S.mergeDocs(b, a).dismissed, m.dismissed);
  // Old data without the field load; junk goes.
  assert.deepEqual(S.parseDoc({ items: [] }).dismissed, {});
  assert.deepEqual(S.parseDoc({ items: [], dismissed: { x: 'y', z: 0, k: 5 } }).dismissed, { k: 5 });
  assert.equal(S.stableJson(S.mergeDocs(S.parseDoc({ items: [] }), null)), S.stableJson(S.parseDoc({ items: [] })));
});

// ---------- recommendations by a language model ----------

const KEY = 'sk-ant-api03-abcdefghijklmnopqrstuvwxyz_0123456789';
const MISTRAL_KEY = 'test-key-not-a-real-one-000';

test('the provider, key and model for the language model: a key as pasted, a model of the provider', () => {
  assert.equal(S.parseLlmConfig(null), null);
  assert.equal(S.parseLlmConfig({ key: 'za krótki' }), null);
  assert.equal(S.parseLlmConfig({ key: 'sk-ant api03 with spaces in it' }), null);
  // Kept before Mistral came: Anthropic.
  assert.deepEqual(S.parseLlmConfig({ key: ` ${KEY} `, model: 'gpt' }), { provider: 'anthropic', key: KEY, model: 'claude-opus-5-5' });
  assert.deepEqual(S.parseLlmConfig({ key: KEY, model: 'claude-haiku-5-5' }), { provider: 'anthropic', key: KEY, model: 'claude-haiku-5-5' });
  assert.deepEqual(S.parseLlmConfig({ provider: 'mistral', key: MISTRAL_KEY }), { provider: 'mistral', key: MISTRAL_KEY, model: 'mistral-5-flash' });
  assert.deepEqual(S.parseLlmConfig({ provider: 'mistral', key: MISTRAL_KEY, model: 'claude-opus-5-5' }).model, 'mistral-5-flash');
  assert.deepEqual(S.llmModels('mistral').map((m) => m.id), ['mistral-5-flash']);
  // Models chosen before, by their aliases or gone: Flash.
  for (const model of ['mistral-large-latest', 'mistral-small-latest', 'mistral-large-4-0']) {
    assert.equal(S.parseLlmConfig({ provider: 'mistral', key: MISTRAL_KEY, model }).model, 'mistral-5-flash');
  }
  assert.equal(S.parseLlmConfig({ provider: 'mistral', key: MISTRAL_KEY, model: 'mistral-5-flash' }).model, 'mistral-5-flash');
  assert.equal(S.parseLlmConfig({ provider: 'toString', key: KEY }).provider, 'anthropic');
});

test('a key is checked by listing the models; the model chosen must be among them', () => {
  assert.deepEqual(S.llmKeyCheck('mistral', MISTRAL_KEY), { url: 'https://api.mistral.ai/v1/models', headers: { authorization: `Bearer ${MISTRAL_KEY}` } });
  const anthropic = S.llmKeyCheck('anthropic', KEY);
  assert.equal(anthropic.url, 'https://api.anthropic.com/v1/models?limit=1');
  assert.equal(anthropic.headers['x-api-key'], KEY);
  assert.equal('anthropic-beta' in anthropic.headers, false);
  const list = { object: 'list', data: [{ id: 'mistral-large-4-0', aliases: ['mistral-large-4', 'mistral-large-latest'] }, { id: 'mistral-5-0-flash', aliases: ['mistral-5-flash'] }] };
  assert.equal(S.llmHasModel(list, 'mistral-large-latest'), true);
  assert.equal(S.llmHasModel(list, 'mistral-5-flash'), true);
  assert.equal(S.llmHasModel(list, 'mistral-tiny-latest'), false);
  assert.equal(S.llmHasModel({ data: [{ id: 'claude-opus-5-5' }] }, 'claude-haiku-5-5'), true);
});

test('the books the language model hears of: no private ones, rated first, at most max', () => {
  const doc = S.emptyDoc();
  const toRead = book(doc, 1, { title: 'Do przeczytania' }, min(5));
  const read = book(doc, 2, { read: true, title: 'Przeczytana' });
  const five = book(doc, 3, { read: true, rating: 5, title: 'Na piątkę' });
  const one = book(doc, 4, { read: true, rating: 1, title: 'Na jedynkę' });
  const secret = book(doc, 5, { read: true, rating: 5, title: 'Pamiętnik' });
  S.updateItem(doc, secret.id, { tags: ['prywatne'] }, min(6));
  S.addItem(doc, { url: 'https://example.com/artykul', title: 'Artykuł' }, min(7), rnd);
  assert.deepEqual(S.llmBooks(doc.items).map((i) => i.id), [five.id, one.id, read.id, toRead.id]);
  assert.deepEqual(S.llmBooks(doc.items, { max: 2 }).map((i) => i.id), [five.id, one.id]);
  // One book asked for goes even when private: it was asked for.
  assert.deepEqual(S.llmBooks(doc.items, { seedId: secret.id }).map((i) => i.id), [secret.id]);
});

test('the request: numbered books, structured answer; Anthropic with fallbacks where there are any, Mistral with a JSON schema', () => {
  const doc = S.emptyDoc();
  const five = book(doc, 1, { read: true, rating: 5, title: 'Sąsiedzi', author: 'Jan Tomasz Gross' });
  book(doc, 2, { title: 'Solaris' });
  S.updateItem(doc, five.id, { note: 'moja notatka, nie dla modelu' }, min(3));
  const books = S.llmBooks(doc.items);
  const { url, headers, body } = S.llmRequest(books, { model: 'claude-opus-5-5', key: KEY, lang: 'pl', exclude: ['Strach', 'Strach', ''] });
  assert.equal(url, 'https://api.anthropic.com/v1/messages');
  assert.equal(headers['x-api-key'], KEY);
  assert.equal(headers['anthropic-version'], '2026-10-21');
  assert.equal(headers['anthropic-dangerous-direct-browser-access'], 'true');
  assert.equal(headers['anthropic-beta'], 'server-side-fallback-2026-07-01');
  assert.equal(headers['content-type'], 'application/json');
  assert.equal(body.model, 'claude-opus-5-5');
  assert.equal(body.fallbacks, 'default');
  assert.equal(body.output_config.effort, 'medium');
  assert.equal(body.output_config.format.type, 'json_schema');
  assert.deepEqual(body.output_config.format.schema.required, ['books']);
  assert.equal('thinking' in body || 'temperature' in body, false);
  const prompt = body.messages[0].content;
  assert.match(prompt, /^1\. Sąsiedzi — Jan Tomasz Gross \| read, rated 5\/5$/m);
  assert.match(prompt, /^2\. Solaris — Stanisław Lem \| to read$/m);
  assert.match(prompt, /published in Polish/);
  assert.match(prompt, /Not these, recommended before: "Strach"\./);
  assert.doesNotMatch(prompt, /notatka/);
  assert.match(prompt, /original edition, in its own language, not translated/);
  // Authors as shown in the app: page labels are not names.
  const other = S.emptyDoc();
  book(other, 1, { title: 'The Old Ways', author: 'Author' });
  assert.match(S.llmPrompt(S.llmBooks(other.items)), /^1\. The Old Ways \| to read$/m);
  // Haiku has no fallbacks.
  const haiku = S.llmRequest(books, { model: 'claude-haiku-5-5', key: KEY });
  assert.equal('fallbacks' in haiku.body, false);
  assert.equal('anthropic-beta' in haiku.headers, false);
  assert.doesNotMatch(haiku.body.messages[0].content, /published in|recommended before/);
  assert.match(S.llmRequest([five], { seed: true }).body.messages[0].content, /books like this one/);
  // Mistral: chat completions, the key as a bearer token, the same prompt.
  const mistral = S.llmRequest(books, { model: 'mistral-5-flash', key: MISTRAL_KEY, lang: 'pl' });
  assert.equal(mistral.url, 'https://api.mistral.ai/v1/chat/completions');
  assert.deepEqual(mistral.headers, { authorization: `Bearer ${MISTRAL_KEY}`, 'content-type': 'application/json' });
  assert.equal(mistral.body.model, 'mistral-5-flash');
  assert.equal(mistral.body.response_format.type, 'json_schema');
  assert.equal(mistral.body.response_format.json_schema.strict, true);
  assert.deepEqual(mistral.body.response_format.json_schema.schema, body.output_config.format.schema);
  assert.equal(mistral.body.messages[0].content, S.llmRequest(books, { model: 'claude-opus-5-5', lang: 'pl' }).body.messages[0].content);
  assert.equal('fallbacks' in mistral.body || 'output_config' in mistral.body, false);
  // It reasons, as little as it can, with room for it.
  assert.equal(mistral.body.max_tokens, 16000);
  assert.equal(mistral.body.reasoning_effort, 'low');
  assert.equal('reasoning_effort' in body, false);
  // The book most like it: one number, which cannot go on and on.
  assert.deepEqual(body.output_config.format.schema.properties.books.items.properties.like, { type: 'integer' });
});

test('the answer: books with the books of the list they are like, or what went wrong, from either provider', () => {
  const doc = S.emptyDoc();
  const a = book(doc, 1, { title: 'Sąsiedzi' });
  const b = book(doc, 2, { title: 'Solaris' });
  const books = [a, b];
  const BOOKS = [
    { title: 'Strach', author: 'Jan Tomasz Gross', why: 'Ten sam autor, ta sama historia.', like: [1, 1, 7] },
    { title: '  Strach: antysemityzm w Polsce ', author: 'J. T. Gross', why: 'Drugi raz.', like: [1] },
    { title: '', author: 'Nikt', why: '', like: [] },
    { title: 'Niezwyciężony', author: 'Stanisław Lem', why: 'Jak Solaris.', like: [2, 1] },
  ];
  const RECS = [
    { title: 'Strach', author: 'Jan Tomasz Gross', why: 'Ten sam autor, ta sama historia.', because: [a.id] },
    { title: 'Niezwyciężony', author: 'Stanisław Lem', why: 'Jak Solaris.', because: [b.id, a.id] },
  ];
  const claude = (extra = {}) => ({
    model: 'claude-opus-5-5',
    stop_reason: 'end_turn',
    usage: { input_tokens: 2000, output_tokens: 3000 },
    content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: JSON.stringify({ books: BOOKS }) }],
    ...extra,
  });
  const res = S.parseLlmAnswer(claude(), books, 'claude-opus-5-5');
  assert.deepEqual(res.recs, RECS);
  assert.equal(res.model, 'claude-opus-5-5');
  assert.equal(res.cost, (2000 * 4 + 3000 * 20) / 1e6);
  // Answered by a fallback model: another price, not known.
  const fallback = S.parseLlmAnswer(claude({ model: 'claude-opus-5' }), books, 'claude-opus-5-5');
  assert.equal(fallback.model, 'claude-opus-5');
  assert.equal(fallback.cost, null);
  assert.deepEqual(S.parseLlmAnswer(claude({ stop_reason: 'refusal', content: [] }), books), { error: 'refusal' });
  assert.deepEqual(S.parseLlmAnswer({ stop_reason: 'max_tokens', content: [{ type: 'text', text: '{"books": [' }] }, books), { error: 'long' });
  assert.deepEqual(S.parseLlmAnswer({ content: [{ type: 'text', text: '{"titles": []}' }] }, books), { error: 'format' });
  assert.deepEqual(S.parseLlmAnswer(null, books), { error: 'format' });
  // Mistral: the JSON as the message's content; the version for the alias.
  const mistral = (content, finish = 'stop') => ({
    object: 'chat.completion',
    model: 'mistral-5-0-flash',
    usage: { prompt_tokens: 1000, completion_tokens: 2000, total_tokens: 3000 },
    choices: [{ index: 0, finish_reason: finish, message: { role: 'assistant', content } }],
  });
  const m = S.parseLlmAnswer(mistral(JSON.stringify({ books: BOOKS })), books, 'mistral-5-flash');
  assert.deepEqual(m.recs, RECS);
  assert.equal(m.model, 'mistral-5-flash');
  assert.equal(m.cost, (1000 * 0.21 + 2000 * 0.6) / 1e6);
  assert.deepEqual(S.parseLlmAnswer(mistral([{ type: 'text', text: JSON.stringify({ books: BOOKS }) }]), books, 'mistral-5-flash').recs, RECS);
  // Reasoning first (as Mistral's models answer), then the answer.
  const thinking = { type: 'thinking', thinking: [{ type: 'text', text: 'The user wants 12 book recommendations… {"books": [' }] };
  assert.deepEqual(S.parseLlmAnswer(mistral([thinking, { type: 'text', text: JSON.stringify({ books: BOOKS }) }]), books, 'mistral-5-flash').recs, RECS);
  // All of it spent on reasoning (as it came, with 4000 tokens): too long.
  assert.deepEqual(S.parseLlmAnswer(mistral([thinking], 'length'), books, 'mistral-5-flash'), { error: 'long' });
  assert.deepEqual(S.parseLlmAnswer(mistral('{"books": [{"tit', 'length'), books), { error: 'long' });
  // Cut short (a model can go on writing to the limit): its whole books.
  const cutShort = `{"books":[${JSON.stringify({ title: 'Strach } ]', author: 'Jan Tomasz Gross', why: 'Ten sam "autor".', like: 1 })},{"title":"Fiasko","author":"Stanisław Lem","why":"x","like":[1,2,3,4,5,6,7`;
  const cut = S.parseLlmAnswer(mistral(cutShort, 'length'), books, 'mistral-5-flash');
  assert.equal(cut.cut, true);
  assert.deepEqual(cut.recs, [{ title: 'Strach } ]', author: 'Jan Tomasz Gross', why: 'Ten sam "autor".', because: [a.id] }]);
  assert.equal(m.cut, false);
  assert.deepEqual(S.salvageBooks('no books here'), null);
  assert.deepEqual(S.parseLlmAnswer(mistral('Oto książki:'), books), { error: 'format' });
});

test('errors of the language model by kind, with the message of either provider', () => {
  assert.equal(S.llmErrorKind(401, {}), 'key');
  assert.equal(S.llmErrorKind(401, { detail: 'Invalid API Key' }), 'key');
  assert.equal(S.llmErrorKind(403, {}), 'access');
  assert.equal(S.llmErrorKind(400, { error: { message: 'Your credit balance is too low to access the Anthropic API.' } }), 'credit');
  assert.equal(S.llmErrorKind(402, null), 'credit');
  assert.equal(S.llmErrorKind(429, null), 'limit');
  assert.equal(S.llmErrorKind(529, null), 'busy');
  assert.equal(S.llmErrorKind(500, null), 'busy');
  assert.equal(S.llmErrorKind(400, { error: { message: 'max_tokens: too large' } }), 'bad');
  assert.equal(S.llmErrorMessage({ error: { message: 'max_tokens: too large' } }), 'max_tokens: too large');
  assert.equal(S.llmErrorMessage({ object: 'error', message: 'Invalid model: x', type: 'invalid_model' }), 'Invalid model: x');
  assert.equal(S.llmErrorMessage({ detail: [{ msg: 'Field required', loc: ['body', 'model'] }] }), 'Field required');
  assert.equal(S.llmErrorMessage(null), '');
});

test('a recommended book is looked up in Open Library and must be the same book', () => {
  const url = new URL(S.bookLookupUrl({ title: 'Neighbors: The Destruction of the Jewish Community in Jedwabne', author: 'Jan T. Gross, Someone' }, { lang: 'pl' }));
  assert.equal(url.searchParams.get('q'), 'Neighbors Gross');
  // The surname only: initials are written in many ways.
  const q = (author) => new URL(S.bookLookupUrl({ title: 'Book', author })).searchParams.get('q');
  assert.equal(q('W.G. Sebald'), 'Book Sebald');
  assert.equal(q('Jim Al-Khalili'), 'Book Al-Khalili');
  assert.equal(q('Martin Luther King Jr.'), 'Book King');
  assert.equal(q('Chris Knight and Jerome Lewis'), 'Book Knight');
  assert.equal(q('Lem'), 'Book Lem');
  assert.equal(url.searchParams.get('lang'), 'pl');
  assert.equal(url.searchParams.get('language'), 'pol');
  assert.equal(new URL(S.bookLookupUrl({ title: 'Solaris', author: '' })).searchParams.has('lang'), false);
  assert.equal(S.bookLookupUrl({ title: '', author: '' }), null);
  const found = S.parseBooks(
    {
      docs: [
        { key: '/works/OL1W', title: 'Neighbors in the Hood', author_name: ['Someone Else'] },
        { key: '/works/OL2W', title: 'Neighbors', author_name: ['Jan Tomasz Gross'], editions: { docs: [{ title: 'Sąsiedzi', language: ['pol'] }] } },
      ],
    },
    'pl',
  );
  // The work title counts as well as the title of the edition.
  assert.equal(S.matchBook(found, { title: 'Neighbors: The Destruction…', author: 'Jan T. Gross' })?.url, 'https://openlibrary.org/works/OL2W');
  assert.equal(S.matchBook(found, { title: 'Sąsiedzi', author: 'Gross' })?.url, 'https://openlibrary.org/works/OL2W');
  // Another author: not the book.
  assert.equal(S.matchBook(found, { title: 'Neighbors', author: 'Fred Rogers' }), null);
  // A title the catalogue has longer, by the same author.
  const longer = S.parseBooks({ docs: [{ key: '/works/OL3W', title: 'The Emperor of All Maladies a biography of cancer', author_name: ['Siddhartha Mukherjee'] }] });
  assert.equal(S.matchBook(longer, { title: 'The Emperor of All Maladies', author: 'Siddhartha Mukherjee' })?.url, 'https://openlibrary.org/works/OL3W');
  assert.equal(S.matchBook(longer, { title: 'Emperor', author: 'Siddhartha Mukherjee' })?.url, 'https://openlibrary.org/works/OL3W');
  assert.equal(S.matchBook(longer, { title: 'The Gene', author: 'Siddhartha Mukherjee' }), null);
});

test('what is kept of a request to the language model: never its headers, which carry the key', () => {
  const doc = S.emptyDoc();
  const books = [book(doc, 1, { read: true, rating: 5, title: 'Solaris' })];
  const request = S.llmRequest(books, { model: 'mistral-5-flash', key: MISTRAL_KEY });
  const entry = S.llmLogEntry({
    at: Date.UTC(2026, 11, 19, 17, 31, 20, 754),
    app: '35',
    model: 'mistral-5-flash',
    request,
    answer: { choices: [] },
    took: [12000, 3000],
    books: [{ title: 'Fiasko', author: 'Stanisław Lem', outcome: 'shown' }],
  });
  assert.equal(entry.at, '2026-12-19T17:31:20.754Z');
  assert.equal(entry.provider, 'mistral');
  assert.deepEqual(Object.keys(entry.request), ['url', 'body']);
  assert.equal(entry.request.body.model, 'mistral-5-flash');
  assert.equal(JSON.stringify(entry).includes(MISTRAL_KEY), false);
  assert.equal(entry.error, null);
});
