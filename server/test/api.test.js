import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { once } from 'node:events';
import WebSocket from 'ws';
import { createApp, sha } from '../src/app.js';
import { openDb } from '../src/db.js';

test('nurse admits, doctor follows, discharge erases, device is reused', async () => {
  const db = await openDb('', 'memory');
  const hash = await bcrypt.hash('motdepasse', 4);
  for (const [email, role] of [['n1', 'nurse'], ['n2', 'nurse'], ['d1', 'doctor'], ['d2', 'doctor']])
    await db.query('insert into staff (email, name, role, password_hash) values ($1, $1, $2, $3)', [email, role, hash]);
  await db.query('insert into units (code, key_hash, nurse_id) values ($1, $2, 1)', ['ESP-01', sha('key1')]);

  const app = createApp(db, 'test-secret');
  const server = app.listen(0);
  const sockets = app.locals.live.attach(server);
  const base = `http://localhost:${server.address().port}`;
  const call = async (method, path, token, body) => {
    const res = await fetch(base + path, { method, body: body && JSON.stringify(body),
      headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) } });
    const text = await res.text();
    return { status: res.status, body: text.startsWith('{') || text.startsWith('[') ? JSON.parse(text) : text };
  };
  const login = async (email) => (await call('POST', '/auth/login', null, { email, password: 'motdepasse' })).body.token;
  try {
    const n1 = await login('n1'), n2 = await login('n2'), d1 = await login('d1'), d2 = await login('d2');
    const reading = { bpm: 130, state: 'tachycardia', ecg: [0, 1, 0], event: true };

    assert.equal((await call('POST', '/ingest', 'key1', reading)).status, 204); // free device: ignored
    assert.equal((await call('POST', '/units/1/patient', n2, { firstName: 'X', lastName: 'Y' })).status, 403);
    assert.equal((await call('POST', '/units/1/patient', d1, { name: 'X' })).status, 403);
    const stay = (await call('POST', '/units/1/patient', n1, { firstName: '=Patient', lastName: 'A', doctorIds: [3] })).body.stayId;
    assert.equal((await call('POST', '/units/1/patient', n1, { firstName: 'B', lastName: 'B' })).status, 409);
    assert.equal((await call('GET', '/units/1', n1)).body.events.length, 0);

    await call('POST', '/ingest', 'key1', reading);
    assert.equal((await call('GET', '/units/1', d1)).body.events[0].type, 'tachycardia');
    assert.equal((await call('GET', '/units/1', d2)).status, 403);
    assert.equal((await call('GET', '/units', d2)).body.length, 0);
    const trend = (await call('GET', '/units/1/trend?hours=0', d1)).body;
    assert.equal(trend.points[0].avg, 130);
    assert.equal(trend.events.length, 1);
    assert.equal((await call('GET', '/units/1/trend', d2)).status, 403);
    const csv = (await call('GET', `/units/1/export?stay=${stay}`, d1)).body;
    assert.match(csv, /"'=Patient A"/);
    assert.match(csv, /tachycardia/);

    const note = `/units/1/notes?stay=${stay}`;
    assert.equal((await call('POST', note, n1, { body: 'x' })).status, 403);
    assert.equal((await call('POST', note, d1, { body: 'Surveiller' })).status, 201);
    assert.equal((await call('GET', '/units', n1)).body[0].unread, 1);
    const noteId = (await call('GET', '/units/1', n1)).body.notes[0].id;
    assert.equal((await call('PUT', `/units/1/notes/${noteId}/read?stay=${stay}`, n1)).status, 204);
    assert.equal((await call('GET', '/units', n1)).body[0].unread, 0);

    // Keeping the history: it comes back when the same patient is admitted again.
    assert.equal((await call('DELETE', `/units/1/patient?stay=${stay}`, n1)).status, 204);
    const found = (await call('GET', '/patients?q=patient', n1)).body[0];
    assert.equal(found.admitted, false);
    const again = (await call('POST', '/units/1/patient', n1, { patientId: found.id, doctorIds: [3] })).body.stayId;
    assert.equal((await call('GET', '/units/1', n1)).body.events.length, 1);

    // Live channel: the allowed doctor gets each new piece, another doctor is turned away.
    const watch = async (token) => {
      const socket = new WebSocket(base.replace('http', 'ws') + '/live');
      await once(socket, 'open');
      socket.send(JSON.stringify({ token, unit: 1 }));
      return socket;
    };
    await once(await watch(d2), 'close');
    const watcher = await watch(d1);
    await new Promise((done) => setTimeout(done, 300));
    const received = once(watcher, 'message');
    const piece = { bpm: 70, state: 'normal', ecg: [1, 2], live: true };
    await call('POST', '/ingest', 'key1', piece);
    assert.deepEqual(JSON.parse((await received)[0]).samples, [1, 2]);
    await call('POST', '/ingest', 'key1', piece);
    assert.deepEqual((await call('GET', '/units/1', d1)).body.ecg, [1, 2, 1, 2]);
    const closed = once(watcher, 'close');

    assert.equal((await call('DELETE', `/units/1/patient?stay=${again}`, d1)).status, 403);
    assert.equal((await call('DELETE', '/units/1/patient?stay=999', n1)).status, 409);
    assert.equal((await call('DELETE', `/units/1/patient?stay=${again}&erase=1`, n1)).status, 204);
    await closed;
    assert.equal((await db.query('select * from anomalies')).length, 0);
    assert.equal((await db.query('select * from trend')).length, 0);
    assert.equal((await db.query('select * from notes')).length, 0);
    assert.equal((await call('GET', '/units/1', d1)).status, 403);
    assert.equal((await call('POST', '/units/1/patient', n1, { firstName: 'Patient', lastName: 'B' })).status, 201);
    assert.equal((await call('GET', '/units/1', n1)).body.events.length, 0);
  } finally {
    sockets.close();
    server.close();
    await db.close();
  }
});
