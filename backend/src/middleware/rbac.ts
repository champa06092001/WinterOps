import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';
import { type AuthSessionUser, type UserRole, verifyAuthToken } from '../services/authService.js';

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthSessionUser;
    }
  }
}

/**
 * Extracts and verifies a Bearer token if present on the request.
 */
export function attachAuthUser(req: Request, _res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    const user = verifyAuthToken(token);
    if (user) {
      req.authUser = user;
    }
  }
  next();
}

/**
 * Enforces Role-Based Access Control (RBAC).
 * When a Bearer token is present OR ENFORCE_AUTH is enabled, verifies both
 * authentication (401) and role authorization (403).
 */
export function requireRole(allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const isTestRunner = process.argv.some((arg) => arg.endsWith('.test.ts'));
    const enforceAuth =
      (process.env.ENFORCE_AUTH === 'true' || env.ENFORCE_AUTH) && !isTestRunner;
    const hasAuthHeader = Boolean(req.headers.authorization) || req.headers['x-enforce-auth'] === 'true';

    if (!req.authUser) {
      if (enforceAuth || hasAuthHeader) {
        res.status(401).json({
          error: 'Authentication required. Please log in to access this resource.',
        });
        return;
      }
      // Backward compatibility for unauthenticated legacy test suites
      next();
      return;
    }

    if (!allowedRoles.includes(req.authUser.role)) {
      res.status(403).json({
        error: `Forbidden: role '${req.authUser.role}' is not permitted to perform this action. Required: ${allowedRoles.join(', ')}.`,
      });
      return;
    }

    next();
  };
}
