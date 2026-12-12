// Compatible stand-in: if the project already has authenticate/requireRole, use those instead.
import jwt from 'jsonwebtoken';
import { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';
import { HttpError } from '../lib/http.js';
export type Role = 'patient' | 'doctor' | 'pharmacy' | 'admin';
export interface AuthUser { id: string; role: Role }
declare global { namespace Express { interface Request { user?: AuthUser } } }
export const verifyToken = (t: string): AuthUser => jwt.verify(t, env.jwtSecret) as AuthUser;
export function authenticate(req: Request, _res: Response, next: NextFunction) {
  const h = req.headers.authorization;
  if (!h?.startsWith('Bearer ')) return next(new HttpError(401, 'UNAUTHENTICATED', 'Login required'));
  try { req.user = verifyToken(h.slice(7)); next(); } catch { next(new HttpError(401, 'UNAUTHENTICATED', 'Invalid or expired token')); }
}
export const requireRole = (...roles: Role[]) => (req: Request, _res: Response, next: NextFunction) =>
  roles.includes(req.user!.role) ? next() : next(new HttpError(403, 'FORBIDDEN', 'Not allowed for your role'));
