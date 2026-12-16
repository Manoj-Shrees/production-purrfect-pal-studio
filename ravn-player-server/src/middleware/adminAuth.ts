import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config';

/**
 * Middleware protecting Purrfect Pal Admin App upload and catalog curation endpoints.
 * Accepts any configured admin/proxy API key via standard headers or a valid signed admin JWT.
 */
export function adminAuthMiddleware(req: Request, res: Response, next: NextFunction): void {
  const configuredKeys = [
    config.admin.apiKey,
    config.admin.adminKey,
    config.admin.proxyKey
  ].filter(Boolean);

  const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : authHeader.trim();

  const candidateTokens = [
    req.headers['x-api-key'],
    req.headers['x-proxy-key'],
    req.headers['x-admin-token'],
    bearerToken
  ]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .map(v => v.trim());

  if (configuredKeys.length === 0) {
    if (config.nodeEnv === 'production') {
      res.status(503).json({
        success: false,
        error: 'Server admin keys are not configured. Set ADMIN_API_KEY, ADMIN_KEY, or PPS_KEY.'
      });
      return;
    }
    next();
    return;
  }

  const matchesConfiguredKey = candidateTokens.some(token => configuredKeys.includes(token));
  if (matchesConfiguredKey) {
    next();
    return;
  }

  for (const token of candidateTokens) {
    try {
      const decoded = jwt.verify(token, config.jwtSecret) as { role?: string };
      if (decoded && decoded.role === 'admin') {
        next();
        return;
      }
    } catch {
      // Ignore invalid JWT candidate and continue checking
    }
  }

  res.status(401).json({
    success: false,
    error: 'Unauthorized: Valid Purrfect Pal Studio admin credentials are required.'
  });
}
