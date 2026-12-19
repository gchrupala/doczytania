import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../js/store.js';
import {
  bytesToBase64,
  filePath,
  fileWebUrl,
  fromBase64,
  gitHubRemote,
  llmLogPath,
  parsePerson,
  parseRepo,
  SyncError,
  syncOnce,
  syncPath,
  toBase64,
} from '../js/sync.js';

const T0 = new Date(2026, 10, 2, 12, 0, 0).getTime();
const min = (n) => T0 + n * 60000;

// An in-memory stand-in for the data file on GitHub.
function fakeRemote() {
  const file = { doc: null, sha: null, version: 0 };
  return {
    file,
    async pull() {
      return file.doc ? { doc: structuredClone(file.doc), sha: file.sha } : null;
    },
    async push(doc, sha) {
      if ((sha ?? null) !== file.sha) throw new SyncError('conflict', 409);
      file.version += 1;
      file.doc = structuredClone(doc);
      file.sha = `sha${file.version}`;
      return file.sha;
    },
  };
}

function device() {
  const d = {
    doc: S.emptyDoc(),
    sync: (remote, now) => syncOnce({ remote, getLocal: () => d.doc, apply: (doc) => (d.doc = doc), now }),
  };
  return d;
}

test('repository names, folders and base64 with Polish letters', () => {
  assert.equal(parseRepo(' https://github.com/gchrupala/app-data.git/ '), 'gchrupala/app-data');
  assert.equal(parseRepo('app-data'), null);
  assert.equal(parsePerson(' Grzegorz  Chrupała '), 'grzegorz-chrupała');
  assert.equal(parsePerson(' - / '), null);
  assert.equal(syncPath('grzegorz'), 'grzegorz/doczytania.json');
  const text = '{"title":"Żółta łódź"}';
  assert.equal(fromBase64(toBase64(text)), text);
});

test('two devices end with the same links; nothing is pushed when nothing changed', async () => {
  const remote = fakeRemote();
  const phone = device();
  const laptop = device();
  S.addItem(phone.doc, { url: 'https://example.com/a' }, min(0));
  assert.deepEqual(await phone.sync(remote, min(1)), { pushed: true });
  S.addItem(laptop.doc, { url: 'https://example.com/b' }, min(2));
  await laptop.sync(remote, min(3));
  await phone.sync(remote, min(4));
  assert.equal(phone.doc.items.length, 2);
  assert.equal(S.stableJson(phone.doc), S.stableJson(laptop.doc));
  assert.deepEqual(await laptop.sync(remote, min(5)), { pushed: false });
  assert.equal(remote.file.version, 2);
});

test('a push that loses a race pulls again and merges', async () => {
  const remote = fakeRemote();
  const phone = device();
  S.addItem(phone.doc, { url: 'https://example.com/a' }, min(0));
  const realPush = remote.push;
  let raced = false;
  remote.push = async (doc, sha) => {
    if (!raced) {
      raced = true;
      remote.file.doc = { doczytania: 1, items: [{ id: 'x', url: 'https://example.com/x', addedAt: 1, updatedAt: 1 }], tombstones: {} };
      remote.file.sha = 'other';
    }
    return realPush(doc, sha);
  };
  await phone.sync(remote, min(1));
  assert.deepEqual(remote.file.doc.items.map((i) => i.url), ['https://example.com/x', 'https://example.com/a']);
});

test('a file that is not a Doczytania document stops the sync', async () => {
  const remote = fakeRemote();
  remote.file.doc = { machines: [] };
  remote.file.sha = 's';
  await assert.rejects(device().sync(remote, min(0)), (e) => e.kind === 'bad');
});

test('the GitHub remote: errors by status, private repositories only, pushes with sha', async () => {
  const calls = [];
  const responses = [];
  const fetch = async (url, options) => {
    calls.push({ url, options });
    const [status, body] = responses.shift();
    return { ok: status < 300, status, json: async () => body, text: async () => JSON.stringify(body) };
  };
  const remote = gitHubRemote({ repo: 'o/r', token: 't', path: 'grzegorz-chrupała/doczytania.json', fetch });
  responses.push([200, { private: false }]);
  await assert.rejects(remote.checkRepo(), (e) => e.kind === 'public');
  responses.push([401, {}]);
  await assert.rejects(remote.checkRepo(), (e) => e.kind === 'auth');
  responses.push([404, {}]);
  assert.equal(await remote.pull(), null);
  assert.match(calls.at(-1).url, /contents\/grzegorz-chrupa%C5%82a\/doczytania\.json$/);
  responses.push([201, { content: { sha: 'new' } }]);
  assert.equal(await remote.push(S.emptyDoc(), 'old', 'msg'), 'new');
  const body = JSON.parse(calls.at(-1).options.body);
  assert.equal(body.sha, 'old');
  assert.equal(JSON.parse(fromBase64(body.content)).doczytania, 1);
  assert.equal(calls.at(-1).options.headers.Authorization, 'Bearer t');
});

test('records of the language model: one file a request, outside the folder the Action reads', () => {
  assert.equal(llmLogPath('grzegorz-chrupała', Date.UTC(2026, 11, 19, 17, 31, 20, 754)), 'grzegorz-chrupała/doczytania-llm/2026-12-19T17-31-20-754Z.json');
});

test('PDF files: paths, upload as base64, a file already there counts as sent, texts read raw', async () => {
  assert.equal(filePath('grzegorz-chrupała', 'abc-123', 'pdf'), 'grzegorz-chrupała/doczytania/abc-123.pdf');
  assert.equal(
    fileWebUrl('o/r', 'grzegorz-chrupała/doczytania/abc-123.pdf'),
    'https://github.com/o/r/blob/HEAD/grzegorz-chrupa%C5%82a/doczytania/abc-123.pdf',
  );
  const calls = [];
  const responses = [];
  const fetch = async (url, options) => {
    calls.push({ url, options });
    const [status, body] = responses.shift();
    return { ok: status < 300, status, json: async () => body, text: async () => body };
  };
  const remote = gitHubRemote({ repo: 'o/r', token: 't', path: 'ja/doczytania.json', fetch });
  const bytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0xff, 0x00]);
  responses.push([201, {}]);
  await remote.putFile('ja/doczytania/x.pdf', bytes, 'msg');
  assert.equal(calls.at(-1).options.method, 'PUT');
  assert.equal(JSON.parse(calls.at(-1).options.body).content, bytesToBase64(bytes));
  assert.equal(atob(bytesToBase64(bytes)).charCodeAt(5), 0xff);
  responses.push([422, {}], [200, {}]);
  await remote.putFile('ja/doczytania/x.pdf', bytes, 'msg');
  responses.push([422, {}], [404, {}]);
  await assert.rejects(remote.putFile('ja/doczytania/x.pdf', bytes, 'msg'), (e) => e.kind === 'conflict');
  responses.push([200, '# Tytuł\n']);
  assert.equal(await remote.readText('ja/doczytania/x.md'), '# Tytuł\n');
  assert.equal(calls.at(-1).options.headers.Accept, 'application/vnd.github.raw+json');
  assert.match(calls.at(-1).url, /contents\/ja\/doczytania\/x\.md$/);
  responses.push([404, {}]);
  await assert.rejects(remote.readText('ja/doczytania/y.md'), (e) => e.kind === 'notFound');
});

// ---------- public shelves ----------

import { gitBlobSha, pagesRepo, publishShelves, shelfFolder, shelfPageUrl, shelfRawUrl } from '../js/sync.js';

test('shelf addresses: folder in ASCII, a static page for the site repository, polka.html for others', async () => {
  assert.equal(shelfFolder('grzegorz-chrupała'), 'grzegorz-chrupala');
  assert.equal(pagesRepo('https://gchrupala.github.io/doczytania/polka.html?p=a/b'), 'gchrupala/doczytania');
  assert.equal(pagesRepo('http://localhost:8080/'), null);
  assert.equal(
    shelfPageUrl('https://gchrupala.github.io/doczytania/', 'gchrupala/doczytania', 'ja', 'ksiazki'),
    'https://gchrupala.github.io/doczytania/polka/ja/ksiazki/',
  );
  assert.equal(shelfPageUrl('http://localhost:8080/', 'o/r', 'ja', 'ksiazki'), 'http://localhost:8080/polka.html?p=ja/ksiazki&r=o/r');
  // A custom domain: the default repository needs no mention.
  assert.equal(
    shelfPageUrl('https://grzegorz.chrupala.me/doczytania/', 'gchrupala/doczytania', 'ja', 'ksiazki'),
    'https://grzegorz.chrupala.me/doczytania/polka/ja/ksiazki/',
  );
  assert.equal(shelfRawUrl('o/r', 'ja/ksiazki'), 'https://raw.githubusercontent.com/o/r/shelves/ja/ksiazki.json');
  assert.equal(await gitBlobSha('hello\n'), 'ce013625030ba8dba906f756967f9e9ca394464a');
});

// An in-memory GitHub repository: a main branch and maybe a shelves branch.
// Trees are { path: text }.
function fakeGitHub() {
  const gh = { trees: { t0: { 'index.html': 'app' } }, commits: { c0: { tree: 't0', parents: [] } }, refs: { main: 'c0' }, calls: [] };
  let n = 0;
  const id = (p) => `${p}${(n += 1)}`;
  gh.commit = (files, parents = []) => {
    const t = id('t');
    gh.trees[t] = { ...files };
    const c = id('c');
    gh.commits[c] = { tree: t, parents };
    return c;
  };
  gh.files = (branch = 'shelves') => (gh.refs[branch] ? gh.trees[gh.commits[gh.refs[branch]].tree] : null);
  gh.fetch = async (url, { method = 'GET', body } = {}) => {
    const path = url.replace('https://api.github.com/repos/o/r/', '');
    gh.calls.push(`${method} ${path.replace(/\?.*/, '')}`);
    const json = (status, data) => ({ ok: status < 300, status, json: async () => data });
    const b = body ? JSON.parse(body) : {};
    let m;
    if (method === 'GET' && path === 'git/ref/heads/shelves') {
      return gh.refs.shelves ? json(200, { object: { sha: gh.refs.shelves } }) : json(404, {});
    }
    if (method === 'GET' && (m = path.match(/^git\/commits\/(\w+)$/))) {
      const c = gh.commits[m[1]];
      return c ? json(200, { sha: m[1], tree: { sha: c.tree }, parents: c.parents.map((sha) => ({ sha })) }) : json(404, {});
    }
    if (method === 'GET' && (m = path.match(/^contents\/ja\?ref=(\w+)$/))) {
      const files = gh.trees[gh.commits[m[1]].tree];
      const names = Object.keys(files).filter((p) => p.startsWith('ja/'));
      if (!names.length) return json(404, {});
      return json(200, await Promise.all(names.map(async (p) => ({ type: 'file', name: p.slice(3), sha: await gitBlobSha(files[p]) }))));
    }
    if (method === 'POST' && path === 'git/trees') {
      const files = b.base_tree ? { ...gh.trees[b.base_tree] } : {};
      for (const e of b.tree) {
        assert.equal(e.mode, '100644');
        if (e.sha === null) delete files[e.path];
        else files[e.path] = e.content;
      }
      const t = id('t');
      gh.trees[t] = files;
      return json(201, { sha: t });
    }
    if (method === 'POST' && path === 'git/commits') {
      const c = id('c');
      gh.commits[c] = { tree: b.tree, parents: b.parents };
      return json(201, { sha: c });
    }
    if (method === 'POST' && path === 'git/refs') {
      assert.ok(!gh.refs.shelves);
      gh.refs[b.ref.replace('refs/heads/', '')] = b.sha;
      return json(201, {});
    }
    if (method === 'POST' && path === 'dispatches') {
      gh.dispatches = [...(gh.dispatches ?? []), b.event_type];
      return gh.failDispatch ? json(403, {}) : json(204, {});
    }
    if (method === 'PATCH' && path === 'git/refs/heads/shelves') {
      assert.equal(b.force, true);
      gh.refs.shelves = b.sha;
      return json(200, {});
    }
    return json(500, {});
  };
  return gh;
}

test('publishing creates the branch, writes new and changed shelves, removes others and keeps no history', async () => {
  const gh = fakeGitHub();
  const publish = (files) => publishShelves({ repo: 'o/r', token: 't', folder: 'ja', files, fetch: gh.fetch });
  const history = () => gh.commits[gh.refs.shelves].parents.length;
  assert.deepEqual(await publish({}), { written: 0, deleted: 0 });
  assert.deepEqual(gh.calls, ['GET git/ref/heads/shelves']); // nothing to publish: no branch made
  assert.deepEqual(await publish({ 'a.json': 'A\n', 'b.json': 'Ż\n' }), { written: 2, deleted: 0 });
  assert.deepEqual(Object.keys(gh.files()).sort(), ['README.md', 'ja/a.json', 'ja/b.json']);
  assert.equal(gh.files()['ja/b.json'], 'Ż\n');
  assert.equal(history(), 0);
  gh.calls = [];
  assert.deepEqual(await publish({ 'a.json': 'A\n', 'b.json': 'Ż\n' }), { written: 0, deleted: 0 });
  assert.deepEqual(gh.calls, ['GET git/ref/heads/shelves', `GET git/commits/${gh.refs.shelves}`, 'GET contents/ja']);
  // Someone else's folder, added on top of ours (as older app versions did).
  gh.refs.shelves = gh.commit({ ...gh.files(), 'ty/x.json': 'X\n' }, [gh.refs.shelves]);
  assert.deepEqual(await publish({ 'a.json': 'A2\n' }), { written: 1, deleted: 1 });
  assert.deepEqual(gh.files(), { 'README.md': gh.files()['README.md'], 'ja/a.json': 'A2\n', 'ty/x.json': 'X\n' });
  assert.equal(history(), 0);
  // Nothing changed, but there is history to drop.
  gh.refs.shelves = gh.commit(gh.files(), [gh.refs.shelves]);
  const before = gh.files();
  assert.deepEqual(await publish({ 'a.json': 'A2\n' }), { written: 0, deleted: 0 });
  assert.deepEqual(gh.files(), before);
  assert.equal(history(), 0);
  // Each publish asks for the site to be built again; a refusal is no error.
  assert.deepEqual(gh.dispatches, ['doczytania-shelves', 'doczytania-shelves', 'doczytania-shelves']);
  gh.failDispatch = true;
  assert.deepEqual(await publish({ 'a.json': 'A3\n' }), { written: 1, deleted: 0 });
  // The other branches are not touched.
  assert.equal(gh.refs.main, 'c0');
  assert.ok(gh.calls.every((c) => !c.includes('main')));
});

test('publishing without access to the repository says so', async () => {
  const fetch = async () => ({ ok: false, status: 404, json: async () => ({}) });
  await assert.rejects(publishShelves({ repo: 'o/r', token: 't', folder: 'ja', files: { 'a.json': '{}' }, fetch }), (e) => e.kind === 'notFound');
  // A public repository the token can read but not write.
  const reads = { 'git/ref/heads/shelves': { object: { sha: 'c1' } }, 'git/commits/c1': { tree: { sha: 't1' }, parents: [] } };
  const forbidden = async (url, { method = 'GET' } = {}) => {
    const path = url.replace('https://api.github.com/repos/o/r/', '').replace(/\?.*/, '');
    return method === 'GET' ? { ok: true, status: 200, json: async () => reads[path] ?? [] } : { ok: false, status: 403, json: async () => ({}) };
  };
  await assert.rejects(publishShelves({ repo: 'o/r', token: 't', folder: 'ja', files: { 'a.json': '{}' }, fetch: forbidden }), (e) => e.kind === 'forbidden');
});
