import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { AuditLog } from '../src/models/AuditLog.js';
import { startTestDb, stopTestDb, clearTestDb, createTestApp } from './testSetup.js';

describe('Authentication & Server-Side Sessions', () => {
  let app;

  beforeAll(async () => {
    await startTestDb();
    app = createTestApp();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await stopTestDb();
  });

  it('registers user with forced USER role (blocks mass assignment) and HttpOnly session cookie', async () => {
    const agent = request.agent(app);

    const res = await agent.post('/api/auth/register').send({
      name: 'Alice Owner',
      email: 'alice@example.com',
      password: 'StrongPassword123!',
      role: 'ADMIN', // Attempted privilege escalation
    });

    expect(res.status).toBe(201);
    expect(res.body.user.email).toBe('alice@example.com');
    expect(res.body.user.role).toBe('USER');
    expect(res.body.user.passwordHash).toBeUndefined();

    const setCookie = res.headers['set-cookie']?.[0] || '';
    expect(setCookie).toContain('vouchvault.sid=');
    expect(setCookie).toContain('HttpOnly');

    const meRes = await agent.get('/api/auth/me');
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.email).toBe('alice@example.com');

    const registerEvents = await AuditLog.find({ action: 'REGISTER' }).lean();
    expect(registerEvents).toHaveLength(1);
    expect(registerEvents[0].actorEmail).toBe('alice@example.com');
  });

  it('rotates session on login, records one LOGIN event, and rejects bad passwords', async () => {
    const agent = request.agent(app);
    await agent.post('/api/auth/register').send({
      name: 'Alice',
      email: 'alice@example.com',
      password: 'StrongPassword123!',
    });

    const badRes = await request(app).post('/api/auth/login').send({
      email: 'alice@example.com',
      password: 'WrongPassword!',
    });
    expect(badRes.status).toBe(401);
    expect(badRes.body.error).toBe('Invalid email or password');

    const loginAgent = request.agent(app);
    const okRes = await loginAgent.post('/api/auth/login').send({
      email: 'alice@example.com',
      password: 'StrongPassword123!',
    });
    expect(okRes.status).toBe(200);
    expect(okRes.body.user.email).toBe('alice@example.com');

    const loginEvents = await AuditLog.find({ action: 'LOGIN', outcome: 'SUCCESS' }).lean();
    expect(loginEvents).toHaveLength(1);
    const failedEvents = await AuditLog.find({ action: 'LOGIN_FAILED', outcome: 'DENIED' }).lean();
    expect(failedEvents).toHaveLength(1);

    const logoutRes = await loginAgent
      .post('/api/auth/logout')
      .set('Origin', 'http://localhost:5173');
    expect(logoutRes.status).toBe(200);

    const afterLogout = await loginAgent.get('/api/auth/me');
    expect(afterLogout.status).toBe(401);
  });

  it('searches users safely without exposing self or sensitive fields', async () => {
    const alice = request.agent(app);
    await alice.post('/api/auth/register').send({
      name: 'Alice',
      email: 'alice@example.com',
      password: 'StrongPassword123!',
    });

    await request(app).post('/api/auth/register').send({
      name: 'Bob Viewer',
      email: 'bob@example.com',
      password: 'StrongPassword123!',
    });

    const searchRes = await alice.get('/api/auth/users/search?q=bob');
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.users).toHaveLength(1);
    expect(searchRes.body.users[0]).toEqual({
      id: expect.any(String),
      name: 'Bob Viewer',
      email: 'bob@example.com',
    });

    // Regex metacharacters must not throw 500
    const regexRes = await alice.get('/api/auth/users/search?q=.*%5B');
    expect(regexRes.status).toBe(200);
    expect(regexRes.body.users).toEqual([]);
  });
});
