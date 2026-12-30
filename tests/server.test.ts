import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Accounts } from '../server/accounts.ts';
import { createApi } from '../server/api.ts';
import { openDatabase } from '../server/database.ts';
import { KitchenStore } from '../server/kitchens.ts';
import { serveStatic } from '../server/static.ts';

const folder = mkdtempSync(join(tmpdir(), 'daybatch-'));
const db = openDatabase(join(folder, 'test.sqlite'));
let time = Date.now();
let server: Server, base: string;
const PASSWORD = 'correct horse battery';
const operation = (id: string, name = id) => ({ id, date: '2026-11-06', type: 'ingredient', payload: { id, name, unit: 'g', par: 0 } });

before(async () => {
  writeFileSync(join(folder, 'index.html'), '<title>Daybatch</title>');
  const api = createApi({ accounts: new Accounts(db, { openSignUp: true, now: () => time }), kitchens: new KitchenStore(db) });
  const pages = serveStatic(folder);
  server = createServer(async (req, res) => { if (!await api(req, res)) pages(req, res); });
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => { server.close(); server.closeAllConnections(); db.close(); rmSync(folder, { recursive: true, force: true }); });

function post(path: string, body: unknown, cookie = '', headers: Record<string, string> = {}) {
  return fetch(base + path, {
    method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body),
    headers: { origin: base, 'content-type': 'application/json', cookie, ...headers },
  });
}
async function signUp(email: string) {
  const response = await post('/api/sign-up', { name: 'Test Cook', email, password: PASSWORD });
  assert.equal(response.status, 200);
  const header = response.headers.get('set-cookie')!;
  assert.match(header, /HttpOnly; SameSite=Strict/);
  return header.split(';')[0];
}
const session = async (cookie: string) => (await (await fetch(`${base}/api/session`, { headers: { cookie } })).json()).user;

test('sign-up, sign-out and sign-in, without storing the password or the session token', async () => {
  const cookie = await signUp('Ana@Example.test ');
  assert.equal((await session(cookie)).email, 'ana@example.test');
  const stored = JSON.stringify([db.prepare('SELECT * FROM users').all(), db.prepare('SELECT * FROM sessions').all()]);
  assert.ok(!stored.includes(PASSWORD) && !stored.includes(cookie.split('=')[1]));
  await post('/api/sign-out', {}, cookie);
  assert.equal(await session(cookie), null, 'the old cookie stops working on the server too');
  assert.equal((await post('/api/sign-in', { email: 'ana@example.test', password: PASSWORD })).status, 200);
  assert.equal((await post('/api/sign-up', { name: 'B', email: 'ana@example.test', password: PASSWORD })).status, 409);
});

test('sessions expire after 30 days', async () => {
  const cookie = await signUp('late@example.test');
  const start = time;
  time += 31 * 86_400_000;
  assert.equal(await session(cookie), null);
  time = start;
});

test('wrong passwords and unknown emails look the same, then lock for 15 minutes', async () => {
  await signUp('lock@example.test');
  const guess = (email: string, password = 'wrong password') => post('/api/sign-in', { email, password });
  const [wrong, unknown] = await Promise.all([guess('lock@example.test'), guess('nobody@example.test')]);
  assert.deepEqual([wrong.status, await wrong.json()], [unknown.status, await unknown.json()]);
  const burst = await Promise.all(Array.from({ length: 8 }, () => guess('lock@example.test')));
  assert.equal(burst.filter(r => r.status === 401).length, 4, 'parallel guesses share one limit');
  assert.equal((await guess('lock@example.test', PASSWORD)).status, 429);
  time += 15 * 60_000;
  assert.equal((await guess('lock@example.test', PASSWORD)).status, 200);
});

test('only the first person can sign up unless the owner opens it', async () => {
  const accounts = new Accounts(openDatabase(':memory:'));
  const details = (n: number) => ({ name: 'Cook', email: `cook${n}@example.test`, password: PASSWORD });
  const results = await Promise.allSettled([accounts.signUp(details(1)), accounts.signUp(details(2))]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1, 'even when two arrive together');
  assert.equal(accounts.canSignUp(), false);
  await assert.rejects(accounts.signUp(details(3)), /turned off/);
});

test('kitchens are private, saved once per operation, and never overwritten by a stale tab', async () => {
  const [ana, ben] = [await signUp('ana2@example.test'), await signUp('ben@example.test')];
  assert.equal((await fetch(`${base}/api/kitchen`)).status, 401);
  assert.equal((await post('/api/kitchen', { revision: 0, operation: operation('rice') }, ana)).status, 200);
  const retry = await (await post('/api/kitchen', { revision: 0, operation: operation('rice') }, ana)).json();
  assert.deepEqual([retry.revision, retry.state.ingredients.length], [1, 1]);
  assert.equal((await post('/api/kitchen', { revision: 0, operation: operation('beans') }, ana)).status, 409);
  const bens = await (await fetch(`${base}/api/kitchen`, { headers: { cookie: ben } })).json();
  assert.deepEqual([bens.revision, bens.state.ingredients], [0, []]);
  const both = await Promise.all(['a', 'b'].map(id => post('/api/kitchen', { revision: 1, operation: operation(id) }, ana)));
  assert.deepEqual(both.map(r => r.status).sort(), [200, 409]);
});

test('writes from other sites, wrong types, bad JSON and oversized bodies are refused', async () => {
  const cookie = await signUp('guard@example.test');
  const body = { revision: 0, operation: operation('salt') };
  assert.equal((await post('/api/kitchen', body, cookie, { origin: 'https://evil.test' })).status, 403);
  assert.equal((await post('/api/kitchen', body, cookie, { origin: 'null' })).status, 403);
  assert.equal((await post('/api/kitchen', body, cookie, { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await post('/api/kitchen', '{bad', cookie)).status, 400);
  assert.equal((await post('/api/kitchen', { ...body, userId: 'ben' }, cookie)).status, 422);
  assert.equal((await post('/api/kitchen', { revision: 0, operation: { ...body.operation, date: '2026-02-30' } }, cookie)).status, 422);
  assert.equal((await fetch(`${base}/api/kitchen`, { method: 'DELETE' })).status, 405);
  assert.equal((await fetch(`${base}/api/other`)).status, 404);
  const large = await post('/api/kitchen', 'x'.repeat(1_800_001), cookie).then(r => r.status, () => 'closed');
  assert.ok(large === 413 || large === 'closed', String(large));
});

test('pages are served with a security policy and nothing outside the folder is', async () => {
  const page = await fetch(base);
  assert.match(await page.text(), /Daybatch/);
  assert.match(page.headers.get('content-security-policy')!, /frame-ancestors 'none'/);
  for (const path of ['/..%2f..%2fpackage.json', '/%00', '/missing.js']) assert.equal((await fetch(base + path)).status, 404, path);
  assert.equal((await fetch(`${base}/%E0%A4%A`)).status, 400);
});

test('records survive a restart and two copies can start on the same new file', () => {
  const path = join(folder, 'shared.sqlite');
  const [first, second] = [openDatabase(path), openDatabase(path)];
  first.prepare('INSERT INTO users VALUES (?, ?, ?, ?, ?)').run('u1', 'u@example.test', 'U', 'x', 0);
  new KitchenStore(first).write('u1', 0, operation('flour'));
  assert.equal(new KitchenStore(second).read('u1').state.ingredients[0].name, 'flour');
  first.close(); second.close();
  const reopened = openDatabase(path);
  assert.equal(new KitchenStore(reopened).read('u1').revision, 1);
  reopened.close();
});
