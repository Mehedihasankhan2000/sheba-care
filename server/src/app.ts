import cors from 'cors';
import express from 'express';
import { env } from './config/env.js';
import { errorHandler } from './lib/http.js';
import discovery from './routes/discovery.js';
import practices from './routes/practices.js';
import schedules from './routes/schedules.js';

export const app = express();
app.use(cors({ origin: env.clientOrigin }));
app.use(express.json({ limit: '100kb' }));
app.get('/health', (_q, r) => { r.json({ ok: true }); });
app.use('/api', practices, discovery, schedules);
app.use(errorHandler);
