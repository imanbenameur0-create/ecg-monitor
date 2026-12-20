import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { openDb } from '../src/db.js';

test('account, device link, family access and events', async () => {
  const db = await openDb('', 'memory');
  const server = createApp(db, 'test-secret').listen(0);
  const base = `http://localhost:${server.address().port}`;
  const call = async (method, path, token, body) => {
    const res = await fetch(base + path, { method, body: body && JSON.stringify(body),
      headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) } });
    return { status: res.status, body: res.status === 204 ? null : await res.json() };
  };
  const register = async (name) =>
    (await call('POST', '/auth/register', null, { name, email: `${name}@test.tn`, password: 'motdepasse' })).body.token;
  try {
    const patient = await register('patient'), relative = await register('relative'), stranger = await register('stranger');
    const me = (await call('GET', '/me', patient)).body;
    const key = (await call('POST', '/device', patient)).body.token;
    const reading = { bpm: 140, state: 'tachycardia', ecg: [0, 1, 0], event: true };
    assert.equal((await call('POST', '/ingest', 'wrong-key', reading)).status, 401);
    assert.equal((await call('POST', '/ingest', key, { ...reading, bpm: 'x' })).status, 400);
    assert.equal((await call('POST', '/ingest', key, reading)).status, 204);

    const path = `/patients/${me.id}/events`;
    assert.equal((await call('GET', path, relative)).status, 403);
    assert.equal((await call('POST', '/family/join', relative, { code: me.invite_code })).status, 204);
    assert.equal((await call('GET', path, relative)).body[0].type, 'tachycardia');
    assert.equal((await call('GET', `/patients/${me.id}/status`, relative)).body.status.online, true);
    assert.equal((await call('GET', path, stranger)).status, 403);

    const relativeId = (await call('GET', '/me', relative)).body.id;
    await call('DELETE', `/family/followers/${relativeId}`, patient);
    assert.equal((await call('GET', path, relative)).status, 403);
    assert.equal((await call('POST', '/family/join', relative, { code: me.invite_code })).status, 404);
  } finally {
    server.close();
    await db.close();
  }
});
