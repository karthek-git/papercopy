import { WebSocketServer } from 'ws';

const SESSION_ID = /^[A-Za-z0-9_-]{16,64}$/;
const ROLES = new Set(['pc', 'phone']);

/**
 * Dumb relay: forwards text frames between the "pc" and "phone" of one session.
 * It never parses or logs frame content and keeps at most one phone frame in memory
 * while waiting for the PC. A session ends when either side closes or the ttl expires.
 */
export function attachRelay(httpServer, { maxBytes = 2_000_000, ttlMs = 600_000 } = {}) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: maxBytes });
  const sessions = new Map();

  function endSession(id, code = 1000) {
    const session = sessions.get(id);
    if (!session) return;
    sessions.delete(id);
    clearTimeout(session.timer);
    session.buffered = null;
    for (const role of ROLES) session[role]?.close(code);
  }

  function join(ws, id, role) {
    let session = sessions.get(id);
    if (!session) {
      session = { pc: null, phone: null, buffered: null, timer: null };
      session.timer = setTimeout(() => endSession(id, 4408), ttlMs);
      session.timer.unref?.();
      sessions.set(id, session);
    }
    if (session[role]) {
      ws.close(4409);
      return;
    }
    session[role] = ws;
    if (role === 'pc' && session.buffered !== null) {
      ws.send(session.buffered);
      session.buffered = null;
    }
    const other = role === 'pc' ? 'phone' : 'pc';

    ws.on('message', (data, isBinary) => {
      if (isBinary) {
        ws.close(1003);
        return;
      }
      const text = data.toString();
      const peer = session[other];
      if (peer && peer.readyState === peer.OPEN) peer.send(text);
      else if (role === 'phone' && session.buffered === null) session.buffered = text;
      else if (role === 'phone') ws.close(1008);
    });
    ws.on('close', () => {
      if (session[role] === ws) endSession(id);
    });
  }

  httpServer.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url, 'http://relay.invalid');
    if (url.pathname !== '/relay') {
      socket.destroy();
      return;
    }
    const id = url.searchParams.get('session') ?? '';
    const role = url.searchParams.get('role') ?? '';
    wss.handleUpgrade(req, socket, head, (ws) => {
      ws.on('error', () => {});
      if (!SESSION_ID.test(id) || !ROLES.has(role)) ws.close(4400);
      else join(ws, id, role);
    });
  });
}
