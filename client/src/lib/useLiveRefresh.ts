import { useEffect, useRef } from 'react';
import { io, Socket } from 'socket.io-client';

let socket: Socket | null = null;
const getSocket = () => (socket ??= io(import.meta.env.VITE_API_URL ?? 'http://localhost:5000', { auth: { token: localStorage.getItem('token') } }));

/** Subscribes (server-authorized) to a practice room and calls onChange on schedule/practice events. */
export function useLiveRefresh(practiceId: string | undefined, onChange: () => void) {
  const cb = useRef(onChange); cb.current = onChange;
  useEffect(() => {
    if (!practiceId) return;
    const s = getSocket();
    const handler = (e: { practiceId: string }) => { if (e.practiceId === practiceId) cb.current(); };
    const sub = () => s.emit('practice:subscribe', practiceId);
    sub(); s.on('connect', sub);
    s.on('schedule:changed', handler); s.on('practice:changed', handler);
    return () => { s.emit('practice:unsubscribe', practiceId); s.off('connect', sub); s.off('schedule:changed', handler); s.off('practice:changed', handler); };
  }, [practiceId]);
}
