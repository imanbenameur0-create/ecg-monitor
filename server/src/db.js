// Neon (or any Postgres) when DATABASE_URL is set, otherwise an embedded Postgres for local work.
const SCHEMA = `
create table if not exists users (
  id serial primary key, email text unique not null, name text not null,
  password_hash text not null, invite_code text unique not null);
create table if not exists devices (
  owner_id int primary key references users(id) on delete cascade,
  token_hash text unique not null);
create table if not exists family (
  patient_id int references users(id) on delete cascade,
  follower_id int references users(id) on delete cascade,
  primary key (patient_id, follower_id));
create table if not exists status (
  user_id int primary key references users(id) on delete cascade,
  at timestamptz not null default now(), bpm int not null, state text not null, ecg jsonb not null);
create table if not exists events (
  id serial primary key, user_id int not null references users(id) on delete cascade,
  at timestamptz not null default now(), type text not null, bpm int not null, ecg jsonb not null);
create index if not exists events_user on events (user_id, id desc);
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
