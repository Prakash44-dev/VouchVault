import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { login, logout, me, register, searchUsers } from '../controllers/authController.js';
import { requireAuth } from '../middleware/auth.js';

export function createAuthRouter({ nodeEnv = 'development' } = {}) {
  const router = Router();

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: nodeEnv === 'test' ? 1000 : 25,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many authentication attempts. Please try again later.' },
  });

  router.post('/register', authLimiter, register);
  router.post('/login', authLimiter, login);
  router.post('/logout', logout);
  router.get('/me', requireAuth, me);
  router.get('/users/search', requireAuth, searchUsers);

  return router;
}
