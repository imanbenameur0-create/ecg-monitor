// Stands in for the ESP32 with SYNTHETIC data.  Usage: npm run simulate -- <device key from accounts.txt> [api url]
const [token, api = 'http://localhost:3000'] = process.argv.slice(2);
if (!token) { console.error('Usage: npm run simulate -- <device key from accounts.txt> [api url]'); process.exit(1); }

const bump = (t, at, width, height) => height * Math.exp(-(((t - at) / width) ** 2));
const beat = (t, odd) => odd
  ? bump(t, 0.35, 0.06, 0.9) - bump(t, 0.5, 0.08, 0.5)
  : bump(t, 0.18, 0.03, 0.15) - bump(t, 0.33, 0.012, 0.12) + bump(t, 0.36, 0.014, 1)
    - bump(t, 0.39, 0.012, 0.25) + bump(t, 0.6, 0.05, 0.3);

let n = 0;
setInterval(async () => {
  n++;
  const state = n % 10 === 0 ? 'abnormal_beat' : n % 25 === 0 ? 'tachycardia' : 'normal';
  const bpm = state === 'tachycardia' ? 135 : 68 + Math.round(Math.random() * 8);
  const period = 60 / bpm;
  const ecg = Array.from({ length: 250 }, (_, i) => {
    const s = i / 100, k = Math.floor(s / period);
    return Math.round(1000 * beat(((s % period) / period) * 0.85, state === 'abnormal_beat' && k === 1)) / 1000;
  });
  try {
    const res = await fetch(`${api}/ingest`, {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ bpm, state, ecg, event: state !== 'normal' }),
    });
    console.log(res.status, state, bpm);
    if (res.status === 401) process.exit(1);
  } catch (e) { console.log(e.message); }
}, 3000);
