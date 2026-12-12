import dotenv from 'dotenv';
import { fileURLToPath } from 'url';

dotenv.config({ path: fileURLToPath(new URL('../../.env', import.meta.url)) });

const need = (k: string) => { const v = process.env[k]; if (!v) throw new Error(`Missing env var ${k}`); return v; };
export const env = {
  port: Number(process.env.PORT ?? 5000),
  mongoUri: need('MONGODB_URI'),
  jwtSecret: need('JWT_SECRET'),
  geoapifyKey: need('GEOAPIFY_API_KEY'),
  clientOrigin: process.env.CLIENT_ORIGIN ?? 'http://localhost:5173',
};
