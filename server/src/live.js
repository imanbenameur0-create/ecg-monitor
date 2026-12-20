// Live channel: pushes each new piece of signal to the screens watching that patient.
import { WebSocketServer } from 'ws';

const KEEP = 250;                                   // samples kept for a screen that only polls

export function createLive(authorize) {
  const watchers = new Map();                       // stay id -> open sockets
  const curves = new Map();                         // stay id -> latest samples

  return {
    // The last samples of a stay, after adding a new piece to them.
    add(stay, samples) {
      const curve = [...(curves.get(stay) ?? []), ...samples].slice(-KEEP);
      curves.set(stay, curve);
      return curve;
    },
    publish(stay, reading) {
      const message = JSON.stringify(reading);
      for (const socket of watchers.get(stay) ?? []) socket.send(message);
    },
    // Closing makes the screens reconnect, which checks their rights again.
    drop(stay, forget = false) {
      for (const socket of watchers.get(stay) ?? []) socket.close();
      if (forget) curves.delete(stay);
    },
    attach(server) {
      const sockets = new WebSocketServer({ server, path: '/live', maxPayload: 2000 });
      sockets.on('connection', (socket) => {
        const late = setTimeout(() => socket.close(), 5000);
        socket.on('error', () => {});
        socket.once('message', async (data) => {
          clearTimeout(late);
          try {
            const { token, unit } = JSON.parse(data);
            const stay = await authorize(String(token), Number(unit));
            if (!stay || socket.readyState !== socket.OPEN) return socket.close();
            if (!watchers.has(stay)) watchers.set(stay, new Set());
            watchers.get(stay).add(socket);
            socket.on('close', () => watchers.get(stay)?.delete(socket));
          } catch {
            socket.close();
          }
        });
      });
      return sockets;
    },
  };
}
