import express from 'express';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { rateLimit } from 'express-rate-limit';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createLive } from './live.js';

export const sha = (s) => createHash('sha256').update(s).digest('hex');
const TYPES = ['abnormal_beat', 'tachycardia', 'bradycardia', 'irregular'];
const STATES = ['normal', 'leads_off', ...TYPES];

export function createApp(db, secret) {
  const app = express();
  app.set('trust proxy', 1);
  app.use(cors(), express.json({ limit: '300kb' }));
  // The web version of the app, built with `npm run web` in app/.
  app.use(express.static(fileURLToPath(new URL('../public', import.meta.url))));

  const fail = (res, code, message) => res.status(code).json({ error: message });
  const bearer = (req) => (req.headers.authorization || '').replace(/^Bearer /, '');

  const auth = async (req, res, next) => {
    let id;
    try { id = jwt.verify(bearer(req), secret).sid; } catch { /* handled below */ }
    const [user] = id ? await db.query('select id, name, email, role from staff where id = $1', [id]) : [];
    if (!user) return fail(res, 401, 'Veuillez vous reconnecter');
    req.user = user;
    next();
  };
  const only = (role, message) => (req, res, next) => (req.user.role === role ? next() : fail(res, 403, message));
  const nurseOnly = only('nurse', 'Réservé aux infirmiers');
  const doctorOnly = only('doctor', 'Réservé aux médecins');

  app.post('/auth/login', rateLimit({ windowMs: 15 * 60_000, limit: 30 }), async (req, res) => {
    const { email, password } = req.body ?? {};
    const [user] = await db.query('select * from staff where email = $1', [String(email).toLowerCase()]);
    if (!user || !(await bcrypt.compare(String(password), user.password_hash)))
      return fail(res, 401, 'E-mail ou mot de passe incorrect');
    res.json({ token: jwt.sign({ sid: user.id }, secret, { expiresIn: '12h' }) });
  });

  app.get('/me', auth, (req, res) => res.json(req.user));
  app.get('/doctors', auth, async (req, res) => {
    res.json(await db.query("select id, name from staff where role = 'doctor' order by name"));
  });

  // A nurse sees the devices bound to them; a doctor only those whose current patient lists them.
  const visible = (user, unitId) => db.query(
    `select u.id, u.code, s.id as "stayId", s.patient_id as "patientId",
            p.first_name || ' ' || p.last_name as patient, p.photo, s.info, s.admitted_at as "admittedAt",
            v.bpm, v.state, v.at, v.ecg, v.at is not null and now() - v.at < interval '30 seconds' as online,
            a.id as "lastId", a.type as "lastType", a.bpm as "lastBpm",
            (select count(*)::int from notes n where n.stay_id = s.id and n.read_at is null) as unread
     from units u
     left join stays s on s.unit_id = u.id and s.ended_at is null
     left join patients p on p.id = s.patient_id
     left join vitals v on v.stay_id = s.id
     left join lateral (select id, type, bpm from anomalies where stay_id = s.id order by id desc limit 1) a on true
     where ${user.role === 'nurse' ? 'u.nurse_id = $1'
    : 'exists (select 1 from stay_doctors d where d.stay_id = s.id and d.doctor_id = $1)'}
       and ($2 = 0 or u.id = $2)
     order by u.code`, [user.id, unitId]);

  const live = createLive(async (token, unitId) => {
    let id;
    try { id = jwt.verify(token, secret).sid; } catch { return null; }
    const [user] = await db.query('select id, role from staff where id = $1', [id]);
    return user && unitId > 0 ? (await visible(user, unitId))[0]?.stayId : null;
  });
  app.locals.live = live;

  app.get('/units', auth, async (req, res) => {
    res.json((await visible(req.user, 0)).map(({ ecg, ...unit }) => unit));
  });

  const unit = async (req, res, next) => {
    const id = Number(req.params.id);
    const [found] = id > 0 ? await visible(req.user, id) : [];
    if (!found) return fail(res, 403, 'Accès refusé');
    req.unit = found;
    next();
  };
  // Includes what was kept from earlier stays of the same patient.
  const anomalies = (patientId, limit) => db.query(
    `select a.* from anomalies a join stays s on s.id = a.stay_id
     where s.patient_id = $1 order by a.id desc limit ${limit}`, [patientId]);
  const notes = (patientId) => db.query(
    `select n.id, n.body, n.at, n.read_at as "readAt", d.name as doctor from notes n
     join stays s on s.id = n.stay_id join staff d on d.id = n.doctor_id
     where s.patient_id = $1 order by n.id desc limit 100`, [patientId]);

  app.get('/units/:id', auth, unit, async (req, res) => {
    const doctors = await db.query(
      'select s.id, s.name from stay_doctors d join staff s on s.id = d.doctor_id where d.stay_id = $1',
      [req.unit.stayId]);
    res.json({ ...req.unit, doctors, events: await anomalies(req.unit.patientId, 50),
      notes: await notes(req.unit.patientId) });
  });

  // Heart rate over all the patient's stays (or the last hours), grouped in steps of "step" seconds.
  const period = `from trend t join stays s on s.id = t.stay_id
     where s.patient_id = $1 and ($2::int = 0 or t.at > now() - $2::int * interval '1 hour')`;
  const trend = (patientId, hours, step) => db.query(
    `select to_timestamp(floor(extract(epoch from t.at) / $3::int) * $3::int) as at,
            round(sum(t.total)::numeric / sum(t.n))::int as avg, min(t.low) as low, max(t.high) as high
     ${period} group by 1 order by 1`, [patientId, hours, step]);

  app.get('/units/:id/trend', auth, unit, async (req, res) => {
    const hours = Math.min(Math.max(Math.trunc(Number(req.query.hours)) || 0, 0), 8760);
    const [{ span }] = await db.query(
      `select coalesce(extract(epoch from max(t.at) - min(t.at)), 0)::int as span ${period}`,
      [req.unit.patientId, hours]);
    const step = Math.max(1, Math.ceil(span / 180 / 60)) * 60;   // at most about 180 points
    res.json({ step, points: await trend(req.unit.patientId, hours, step),
      events: (await anomalies(req.unit.patientId, 500)).map(({ at, type, bpm }) => ({ at, type, bpm })) });
  });

  app.get('/patients', auth, nurseOnly, async (req, res) => {
    const search = `%${String(req.query.q ?? '').trim().toLowerCase().replace(/[%_\\]/g, '')}%`;
    res.json(await db.query(
      `select p.id, p.first_name || ' ' || p.last_name as name, p.photo,
              exists (select 1 from stays s where s.patient_id = p.id and s.ended_at is null) as admitted
       from patients p where lower(p.first_name || ' ' || p.last_name) like $1
       order by p.last_name, p.first_name limit 20`, [search]));
  });

  async function setDoctors(stayId, ids) {
    const list = [...new Set((Array.isArray(ids) ? ids : []).map(Number).filter((n) => n > 0))];
    await db.query('delete from stay_doctors where stay_id = $1', [stayId]);
    for (const id of list)
      await db.query(
        "insert into stay_doctors select $1, id from staff where id = $2 and role = 'doctor'", [stayId, id]);
  }

  app.post('/units/:id/patient', auth, nurseOnly, unit, async (req, res) => {
    if (req.unit.stayId) return fail(res, 409, 'Cet appareil a déjà un patient');
    let patientId = Number(req.body?.patientId) || 0;
    if (patientId) {
      const [known] = await db.query('select 1 from patients where id = $1', [patientId]);
      if (!known) return fail(res, 404, 'Patient introuvable');
    } else {
      const first = String(req.body?.firstName ?? '').trim().slice(0, 60);
      const last = String(req.body?.lastName ?? '').trim().slice(0, 60);
      const photo = String(req.body?.photo ?? '');
      if (!first || !last) return fail(res, 400, 'Le nom et le prénom sont obligatoires');
      if (photo && !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]{1,200000}$/.test(photo))
        return fail(res, 400, 'Photo invalide');
      patientId = (await db.query(
        'insert into patients (first_name, last_name, photo) values ($1, $2, $3) returning id',
        [first, last, photo]))[0].id;
    }
    const [stay] = await db.query(
      'insert into stays (unit_id, patient_id, info) values ($1, $2, $3) on conflict do nothing returning id',
      [req.unit.id, patientId, String(req.body?.info ?? '').trim().slice(0, 200)]);
    if (!stay) return fail(res, 409, 'Ce patient est déjà associé à un appareil');
    await setDoctors(stay.id, req.body?.doctorIds);
    res.status(201).json({ stayId: stay.id });
  });

  // The stay id guards against acting on a patient who was admitted after the screen was loaded.
  const sameStay = (req, res, next) => Number(req.query.stay) === req.unit.stayId
    ? next() : fail(res, 409, 'Le patient a changé, actualisez la page');

  app.put('/units/:id/doctors', auth, nurseOnly, unit, sameStay, async (req, res) => {
    await setDoctors(req.unit.stayId, req.body?.doctorIds);
    live.drop(req.unit.stayId);
    res.status(204).end();
  });

  app.post('/units/:id/notes', auth, doctorOnly, unit, sameStay, async (req, res) => {
    const body = String(req.body?.body ?? '').trim().slice(0, 1000);
    if (!body) return fail(res, 400, 'La note est vide');
    await db.query('insert into notes (stay_id, doctor_id, body) values ($1, $2, $3)',
      [req.unit.stayId, req.user.id, body]);
    res.status(201).end();
  });

  // "Bien reçu": only for notes of the patient currently on this nurse's device.
  app.put('/units/:id/notes/:note/read', auth, nurseOnly, unit, sameStay, async (req, res) => {
    await db.query(
      `update notes set read_at = now() where id = $1 and read_at is null
       and stay_id in (select id from stays where patient_id = $2)`,
      [Number(req.params.note) || 0, req.unit.patientId]);
    res.status(204).end();
  });

  // Discharge frees the device. With erase=1 everything recorded for the patient is deleted too;
  // the patient's name and photo stay, so they can be found again.
  app.delete('/units/:id/patient', auth, nurseOnly, unit, sameStay, async (req, res) => {
    if (req.query.erase === '1') await db.query('delete from stays where patient_id = $1', [req.unit.patientId]);
    else {
      await db.query('delete from vitals where stay_id = $1', [req.unit.stayId]);
      await db.query('update stays set ended_at = now() where id = $1', [req.unit.stayId]);
    }
    live.drop(req.unit.stayId, true);
    res.status(204).end();
  });

  app.get('/units/:id/export', auth, unit, sameStay, async (req, res) => {
    // Quoted, and a leading quote mark stops spreadsheet programs from running a cell as a formula.
    const cell = (v) => `"${String(v).replace(/^([=+\-@])/, "'$1").replaceAll('"', '""')}"`;
    const rows = [
      ['Appareil', req.unit.code], ['Patient', req.unit.patient], ['Informations', req.unit.info],
      ['Admission', new Date(req.unit.admittedAt).toISOString()], [],
      ['Date (UTC)', 'Anomalie', 'BPM', 'Extrait ECG'],
      ...(await anomalies(req.unit.patientId, 5000)).reverse()
        .map((e) => [new Date(e.at).toISOString(), e.type, e.bpm, e.ecg.join(' ')]),
      [], ['Date (UTC)', 'BPM moyen', 'BPM min', 'BPM max'],
      ...(await trend(req.unit.patientId, 0, 60)).map((p) => [new Date(p.at).toISOString(), p.avg, p.low, p.high]),
      [], ['Date (UTC)', 'Médecin', 'Note', 'Bien reçu'],
      ...(await notes(req.unit.patientId)).reverse()
        .map((n) => [new Date(n.at).toISOString(), n.doctor, n.body, n.readAt ? 'oui' : 'non']),
    ];
    res.type('text/csv').send(rows.map((r) => r.map(cell).join(';')).join('\r\n'));
  });

  // Called by the ESP32 (or the simulator) with its permanent key. Nothing is kept for a free device.
  app.post('/ingest', async (req, res) => {
    const [device] = await db.query(
      `select s.id as stay from units u left join stays s on s.unit_id = u.id and s.ended_at is null
       where u.key_hash = $1`,
      [sha(bearer(req))]);
    if (!device) return fail(res, 401, 'Appareil inconnu');
    // live: true means "ecg" is only the new piece since the last message; otherwise it is a whole curve.
    const { bpm, state, ecg = [], event = false, live: piece = false } = req.body ?? {};
    if (!Number.isInteger(bpm) || bpm < 0 || bpm > 300 || !STATES.includes(state)
        || !Array.isArray(ecg) || ecg.length > 1000 || !ecg.every(Number.isFinite))
      return fail(res, 400, 'Mesure invalide');
    if (device.stay) {
      if (piece) live.publish(device.stay, { bpm, state, samples: ecg });
      const curve = piece ? live.add(device.stay, ecg) : ecg;
      await db.query(
        `insert into vitals (stay_id, bpm, state, ecg) values ($1, $2, $3, $4)
         on conflict (stay_id) do update set at = now(), bpm = $2, state = $3, ecg = $4`,
        [device.stay, bpm, state, JSON.stringify(curve)]);
      if (bpm > 0 && state !== 'leads_off')
        await db.query(
          `insert into trend as t (stay_id, at, low, high, total, n)
           values ($1, date_trunc('minute', now()), $2::int, $2::int, $2::int, 1)
           on conflict (stay_id, at) do update set low = least(t.low, $2::int), high = greatest(t.high, $2::int),
             total = t.total + $2::int, n = t.n + 1`, [device.stay, bpm]);
      if (event && TYPES.includes(state))
        await db.query('insert into anomalies (stay_id, type, bpm, ecg) values ($1, $2, $3, $4)',
          [device.stay, state, bpm, JSON.stringify(curve)]);
    }
    res.status(204).end();
  });

  app.use((err, req, res, next) => {
    console.error(err.message);
    fail(res, err.status || 500, err.status ? 'Requête invalide' : 'Erreur du serveur');
  });
  return app;
}
