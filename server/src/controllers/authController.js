import bcrypt from 'bcryptjs';
import { User } from '../models/User.js';
import { recordAuditEvent } from '../services/auditService.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function regenerateSession(req) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((err) => {
      if (err) return reject(err);
      return resolve();
    });
  });
}

function saveSession(req) {
  return new Promise((resolve, reject) => {
    req.session.save((err) => {
      if (err) return reject(err);
      return resolve();
    });
  });
}

function destroySession(req) {
  return new Promise((resolve, reject) => {
    req.session.destroy((err) => {
      if (err) return reject(err);
      return resolve();
    });
  });
}

function escapeRegex(input) {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export async function register(req, res, next) {
  try {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (name.length < 2 || name.length > 80) {
      return res.status(400).json({ error: 'Name must be between 2 and 80 characters' });
    }
    if (!EMAIL_REGEX.test(email) || email.length > 160) {
      return res.status(400).json({ error: 'Please provide a valid email address' });
    }
    if (password.length < 8 || password.length > 128) {
      return res.status(400).json({ error: 'Password must be between 8 and 128 characters' });
    }

    const existing = await User.findOne({ email }).lean();
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const adminBootstrapEmail = req.app.locals.adminBootstrapEmail || '';
    const role = adminBootstrapEmail && email === adminBootstrapEmail ? 'ADMIN' : 'USER';

    const user = await User.create({
      name,
      email,
      passwordHash,
      role,
    });

    await regenerateSession(req);
    req.session.userId = user._id.toString();
    await saveSession(req);

    await recordAuditEvent(
      {
        actorId: user._id,
        actorEmail: user.email,
        action: 'REGISTER',
        outcome: 'SUCCESS',
      },
      req.app.locals.auditHmacSecret
    );

    return res.status(201).json({ user: user.toJSON() });
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }
    return next(err);
  }
}

export async function login(req, res, next) {
  try {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!EMAIL_REGEX.test(email) || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const user = await User.findOne({ email }).select('+passwordHash');
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      await recordAuditEvent(
        {
          actorId: user._id,
          actorEmail: user.email,
          action: 'LOGIN_FAILED',
          outcome: 'DENIED',
        },
        req.app.locals.auditHmacSecret
      );
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    await regenerateSession(req);
    req.session.userId = user._id.toString();
    await saveSession(req);

    await recordAuditEvent(
      {
        actorId: user._id,
        actorEmail: user.email,
        action: 'LOGIN',
        outcome: 'SUCCESS',
      },
      req.app.locals.auditHmacSecret
    );

    return res.json({ user: user.toJSON() });
  } catch (err) {
    return next(err);
  }
}

export async function logout(req, res, next) {
  try {
    const userId = req.session?.userId;
    if (userId) {
      const user = await User.findById(userId).lean();
      if (user) {
        await recordAuditEvent(
          {
            actorId: user._id,
            actorEmail: user.email,
            action: 'LOGOUT',
            outcome: 'SUCCESS',
          },
          req.app.locals.auditHmacSecret
        );
      }
      await destroySession(req);
    }

    res.clearCookie('vouchvault.sid');
    return res.json({ message: 'Logged out successfully' });
  } catch (err) {
    return next(err);
  }
}

export async function me(req, res) {
  return res.json({ user: req.user.toJSON() });
}

export async function searchUsers(req, res, next) {
  try {
    const q = typeof req.query?.q === 'string' ? req.query.q.trim() : '';
    if (q.length < 2) {
      return res.json({ users: [] });
    }

    const safePattern = new RegExp(escapeRegex(q), 'i');
    const users = await User.find({
      _id: { $ne: req.user._id },
      $or: [{ email: safePattern }, { name: safePattern }],
    })
      .select('name email')
      .limit(10)
      .lean();

    return res.json({
      users: users.map((u) => ({
        id: u._id.toString(),
        name: u.name,
        email: u.email,
      })),
    });
  } catch (err) {
    return next(err);
  }
}
