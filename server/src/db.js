// Neon (or any Postgres) when DATABASE_URL is set, otherwise an embedded Postgres for local work.
// Deleting a stay (patient discharge) removes everything recorded for that patient.
const SCHEMA = `
create table if not exists staff (
  id serial primary key, email text unique not null, name text not null,
  role text not null check (role in ('nurse', 'doctor')), password_hash text not null);
create table if not exists units (
  id serial primary key, code text unique not null, key_hash text unique not null,
  nurse_id int not null references staff(id));
create table if not exists patients (
  id serial primary key, first_name text not null, last_name text not null, photo text not null default '');
create table if not exists stays (
  id serial primary key, unit_id int not null references units(id), patient_id int not null references patients(id),
  info text not null default '', admitted_at timestamptz not null default now(), ended_at timestamptz);
create unique index if not exists stays_unit on stays (unit_id) where ended_at is null;
create unique index if not exists stays_patient on stays (patient_id) where ended_at is null;
create table if not exists stay_doctors (
  stay_id int references stays(id) on delete cascade, doctor_id int references staff(id),
  primary key (stay_id, doctor_id));
create table if not exists vitals (
  stay_id int primary key references stays(id) on delete cascade,
  at timestamptz not null default now(), bpm int not null, state text not null, ecg jsonb not null);
create table if not exists anomalies (
  id serial primary key, stay_id int not null references stays(id) on delete cascade,
  at timestamptz not null default now(), type text not null, bpm int not null, ecg jsonb not null);
create index if not exists anomalies_stay on anomalies (stay_id, id desc);
-- Heart rate kept minute by minute, for the trend curve.
create table if not exists trend (
  stay_id int not null references stays(id) on delete cascade, at timestamptz not null,
  low int not null, high int not null, total int not null, n int not null, primary key (stay_id, at));
create table if not exists notes (
  id serial primary key, stay_id int not null references stays(id) on delete cascade,
  doctor_id int not null references staff(id), body text not null,
  at timestamptz not null default now(), read_at timestamptz);
`;

export async function openDb(url = process.env.DATABASE_URL, dir = 'local-db') {
  if (url) {
    const { default: pg } = await import('pg');
    const pool = new pg.Pool({ connectionString: url });
    await pool.query(SCHEMA);
    return { query: async (sql, args) => (await pool.query(sql, args)).rows, close: () => pool.end() };
  }
  const { PGlite } = await import('@electric-sql/pglite');
  const lite = new PGlite(dir === 'memory' ? undefined : dir);
  await lite.exec(SCHEMA);
  return { query: async (sql, args) => (await lite.query(sql, args)).rows, close: () => lite.close() };
}
