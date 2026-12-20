import { randomBytes } from 'node:crypto';
import { createApp } from './app.js';
import { openDb } from './db.js';

if (process.env.DATABASE_URL && !process.env.JWT_SECRET) throw new Error('JWT_SECRET is required in production');
// Without JWT_SECRET (local work only), sessions end when the server restarts.
const secret = process.env.JWT_SECRET || randomBytes(32).toString('hex');
const port = process.env.PORT || 3000;
const app = createApp(await openDb(), secret);
const server = app.listen(port, () => console.log(`API on http://localhost:${port}`));
app.locals.live.attach(server);
