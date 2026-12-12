import { Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import { env } from './config/env.js';
import { verifyToken, AuthUser } from './middleware/auth.js';
import { Doctor, Practice } from './models/practice.js';

let io: Server | null = null;
const room = (id: string) => `practice:${id}`;

export function initSocket(server: HttpServer) {
  io = new Server(server, { cors: { origin: env.clientOrigin } });
  io.use((socket, next) => {
    try { socket.data.user = verifyToken(String(socket.handshake.auth?.token ?? '')); next(); }
    catch { next(new Error('unauthorized')); }
  });
  io.on('connection', socket => {
    const user = socket.data.user as AuthUser;
    // Server decides who may listen: owners always; everyone else only for public (active+verified) practices.
    socket.on('practice:subscribe', async (practiceId: string, ack?: (r: { ok: boolean }) => void) => {
      try {
        const p = await Practice.findById(practiceId).lean();
        if (!p) return ack?.({ ok: false });
        const d = await Doctor.findById(p.doctor).lean();
        const owner = user.role === 'doctor' && d && String(d.userId) === user.id;
        const isPublic = p.status === 'active' && d?.verificationStatus === 'approved';
        if (!owner && !isPublic) return ack?.({ ok: false });
        await socket.join(room(practiceId));
        ack?.({ ok: true });
      } catch { ack?.({ ok: false }); }
    });
    socket.on('practice:unsubscribe', (id: string) => socket.leave(room(String(id))));
  });
  return io;
}
/** Payload is metadata only; clients refetch through authorized REST endpoints. */
export const emitScheduleChanged = (practiceId: string, version: number) =>
  io?.to(room(practiceId)).emit('schedule:changed', { practiceId, version, at: new Date().toISOString() });
export const emitPracticeChanged = (practiceId: string) =>
  io?.to(room(practiceId)).emit('practice:changed', { practiceId, at: new Date().toISOString() });
