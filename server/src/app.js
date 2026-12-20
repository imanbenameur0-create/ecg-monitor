import express from 'express';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { createHash, randomBytes } from 'node:crypto';

const sha = (s) => createHash('sha256').update(s).digest('hex');
const newCode = () => randomBytes(5).toString('hex').toUpperCase();
const TYPES = ['abnormal_beat', 'tachycardia', 'bradycardia', 'irregular'];
const STATES = ['normal', 'leads_off', ...TYPES];

export function createApp(db, secret) {
  const app = express();
  app.set('trust proxy', 1);
  app.use(cors(), express.json({ limit: '32kb' }));

  const fail = (res, code, message) => res.status(code).json({ error: message });
  const bearer = (req) => (req.headers.authorization || '').replace(/^Bearer /, '');
  const session = (id) => ({ token: jwt.sign({ id }, secret, { expiresIn: '30d' }) });
  const auth = (req, res, next) => {
    try { req.userId = jwt.verify(bearer(req), secret).id; next(); }
    catch { fail(res, 401, 'Veuillez vous reconnecter'); }
  };
  const limit = rateLimit({ windowMs: 15 * 60_000, limit: 30 });

  app.post('/auth/register', limit, async (req, res) => {
    const { name, email, password } = req.body ?? {};
    if (!String(name ?? '').trim() || !/^\S+@\S+\.\S+$/.test(email ?? '') || String(password ?? '').length < 8)
      return fail(res, 400, 'Nom, e-mail valide et mot de passe de 8 caractères minimum');
    const rows = await db.query(
      `insert into users (email, name, password_hash, invite_code) values ($1, $2, $3, $4)
       on conflict (email) do nothing returning id`,
      [String(email).toLowerCase(), String(name).trim(), await bcrypt.hash(String(password), 10), newCode()]);
    if (!rows.length) return fail(res, 409, 'Cet e-mail est déjà utilisé');
    res.status(201).json(session(rows[0].id));
  });

  app.post('/auth/login', limit, async (req, res) => {
    const { email, password } = req.body ?? {};
    const [user] = await db.query('select * from users where email = $1', [String(email).toLowerCase()]);
    if (!user || !(await bcrypt.compare(String(password), user.password_hash)))
      return fail(res, 401, 'E-mail ou mot de passe incorrect');
    res.json(session(user.id));
  });

  app.get('/me', auth, async (req, res) => {
    const [user] = await db.query('select id, name, email, invite_code from users where id = $1', [req.userId]);
    if (!user) return fail(res, 401, 'Compte introuvable');
    const device = await db.query('select 1 from devices where owner_id = $1', [req.userId]);
    const followers = await db.query(
      'select u.id, u.name from family f join users u on u.id = f.follower_id where f.patient_id = $1', [req.userId]);
    const following = await db.query(
      'select u.id, u.name from family f join users u on u.id = f.patient_id where f.follower_id = $1', [req.userId]);
    res.json({ ...user, hasDevice: device.length > 0, followers, following });
  });

  // Secret key the app hands to the ESP32 during Wi-Fi setup. One device per user.
  app.post('/device', auth, async (req, res) => {
    const token = randomBytes(24).toString('hex');
    await db.query(
      `insert into devices (owner_id, token_hash) values ($1, $2)
       on conflict (owner_id) do update set token_hash = excluded.token_hash`, [req.userId, sha(token)]);
    res.status(201).json({ token });
  });

  app.post('/family/join', auth, limit, async (req, res) => {
    const [patient] = await db.query('select id from users where invite_code = $1',
      [String(req.body?.code ?? '').trim().toUpperCase()]);
    if (!patient || patient.id === req.userId) return fail(res, 404, "Code d'invitation invalide");
    await db.query('insert into family values ($1, $2) on conflict do nothing', [patient.id, req.userId]);
    res.status(204).end();
  });

  // Removing a follower also changes the code, so they cannot simply join again.
  app.delete('/family/followers/:id', auth, async (req, res) => {
    await db.query('delete from family where patient_id = $1 and follower_id = $2',
      [req.userId, Number(req.params.id) || 0]);
    await db.query('update users set invite_code = $2 where id = $1', [req.userId, newCode()]);
    res.status(204).end();
  });
  app.delete('/family/following/:id', auth, async (req, res) => {
    await db.query('delete from family where follower_id = $1 and patient_id = $2',
      [req.userId, Number(req.params.id) || 0]);
    res.status(204).end();
  });

  // A user sees their own data and that of the people who invited them, nobody else's.
  const allowed = async (req, res, next) => {
    req.patient = Number(req.params.id) || 0;
    const ok = req.patient === req.userId || (await db.query(
      'select 1 from family where patient_id = $1 and follower_id = $2', [req.patient, req.userId])).length;
    ok ? next() : fail(res, 403, 'Accès refusé');
  };
  app.get('/patients/:id/status', auth, allowed, async (req, res) => {
    const [row] = await db.query(
      `select at, bpm, state, ecg, now() - at < interval '30 seconds' as online from status where user_id = $1`,
      [req.patient]);
    const [last] = await db.query(
      'select id, type, bpm, at from events where user_id = $1 order by id desc limit 1', [req.patient]);
    res.json({ status: row ?? null, lastEvent: last ?? null });
  });
  app.get('/patients/:id/events', auth, allowed, async (req, res) => {
    res.json(await db.query('select * from events where user_id = $1 order by id desc limit 50', [req.patient]));
  });

  // Called by the ESP32 (or the simulator).
  app.post('/ingest', async (req, res) => {
    const [device] = await db.query('select owner_id from devices where token_hash = $1', [sha(bearer(req))]);
    if (!device) return fail(res, 401, 'Appareil inconnu');
    const { bpm, state, ecg = [], event = false } = req.body ?? {};
    if (!Number.isInteger(bpm) || bpm < 0 || bpm > 300 || !STATES.includes(state)
        || !Array.isArray(ecg) || ecg.length > 1000 || !ecg.every(Number.isFinite))
      return fail(res, 400, 'Mesure invalide');
    await db.query(
      `insert into status (user_id, bpm, state, ecg) values ($1, $2, $3, $4)
       on conflict (user_id) do update set at = now(), bpm = $2, state = $3, ecg = $4`,
      [device.owner_id, bpm, state, JSON.stringify(ecg)]);
    if (event && TYPES.includes(state))
      await db.query('insert into events (user_id, type, bpm, ecg) values ($1, $2, $3, $4)',
        [device.owner_id, state, bpm, JSON.stringify(ecg)]);
    res.status(204).end();
  });

  app.use((err, req, res, next) => {
    console.error(err.message);
    fail(res, err.status || 500, err.status ? 'Requête invalide' : 'Erreur du serveur');
  });
  return app;
}
