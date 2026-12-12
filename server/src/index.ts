import { createServer } from 'http';
import mongoose from 'mongoose';
import { app } from './app.js';
import { env } from './config/env.js';
import { Practice } from './models/practice.js';
import { initSocket } from './socket.js';

await mongoose.connect(env.mongoUri);
await Practice.syncIndexes(); // ensures the 2dsphere index
const server = createServer(app);
initSocket(server);
server.listen(env.port, () => console.log(`API on :${env.port}`));
