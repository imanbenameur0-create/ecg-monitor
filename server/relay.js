// For the Wokwi simulation only. The simulated ESP32 is too slow to open a secure connection while
// reading the heart, so it sends plain HTTP to this computer, which forwards it to the server.
// The real board connects to the server directly.
import http from 'node:http';

const [target = 'https://ecg-monitor-l6mr.onrender.com'] = process.argv.slice(2);

http.createServer(async (req, res) => {
  if (req.method !== 'POST' || req.url !== '/ingest') return res.writeHead(404).end();
  try {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      if ((size += chunk.length) > 100_000) return res.writeHead(413).end();
      chunks.push(chunk);
    }
    const answer = await fetch(`${target}/ingest`, {
      method: 'POST', body: Buffer.concat(chunks),
      headers: { 'content-type': 'application/json', authorization: req.headers.authorization ?? '' },
    });
    console.log(new Date().toLocaleTimeString(), answer.status);
    res.writeHead(answer.status).end();
  } catch (e) {
    console.log(e.message);
    res.writeHead(502).end();
  }
}).listen(3001, '127.0.0.1', () => console.log(`relay: http://localhost:3001 -> ${target}`));
