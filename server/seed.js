// Creates the staff accounts and fixed devices, locally or in the database of DATABASE_URL.
// Passwords and device keys are generated once, kept out of git, and listed in ../accounts.txt.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { openDb } from './src/db.js';
import { sha } from './src/app.js';

const password = () => randomBytes(8).toString('base64url');
const key = () => randomBytes(24).toString('hex');
const file = new URL('./accounts.local.json', import.meta.url);

const data = existsSync(file) ? JSON.parse(readFileSync(file)) : {
  staff: [
    ['infirmier1@ecg.test', 'Infirmier 1', 'nurse'], ['infirmier2@ecg.test', 'Infirmier 2', 'nurse'],
    ['docteur1@ecg.test', 'Docteur 1', 'doctor'], ['docteur2@ecg.test', 'Docteur 2', 'doctor'],
  ].map(([email, name, role]) => ({ email, name, role, password: password() })),
  units: [
    { code: 'ESP-01', nurse: 'infirmier1@ecg.test', key: key() },
    { code: 'ESP-02', nurse: 'infirmier1@ecg.test', key: key() },
    { code: 'ESP-03', nurse: 'infirmier2@ecg.test', key: key() },
  ],
};
writeFileSync(file, JSON.stringify(data, null, 2));

const db = await openDb();
for (const s of data.staff)
  await db.query(
    `insert into staff (email, name, role, password_hash) values ($1, $2, $3, $4)
     on conflict (email) do update set name = $2, role = $3, password_hash = $4`,
    [s.email, s.name, s.role, await bcrypt.hash(s.password, 10)]);
for (const u of data.units)
  await db.query(
    `insert into units (code, key_hash, nurse_id) select $1, $2, id from staff where email = $3
     on conflict (code) do update set key_hash = excluded.key_hash, nurse_id = excluded.nurse_id`,
    [u.code, sha(u.key), u.nurse]);
await db.close();

writeFileSync(new URL('../app/accounts.txt', import.meta.url), [
  'COMPTES (ne pas publier ce fichier)', '',
  ...data.staff.map((s) => `${s.name.padEnd(12)} ${s.email.padEnd(22)} mot de passe: ${s.password}`), '',
  'APPAREILS', '',
  ...data.units.map((u) => `${u.code}  infirmier: ${u.nurse}  clé: ${u.key}`), '',
].join('\n'));
console.log(`${data.staff.length} accounts and ${data.units.length} devices written to ${
  process.env.DATABASE_URL ? 'the online database' : 'the local database'}`);
