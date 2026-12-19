import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import express from 'express';

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'winterops-rbac-test-'));
process.env.DB_PATH = path.join(tempDir, 'winterops-rbac.db');
process.env.LLM_PROVIDER = 'deterministic';
process.env.ENABLE_WEATHER_CRON = 'false';

const { initDatabase } = await import('../src/db/database.js');
const { seedIfEmpty } = await import('../src/db/seed.js');
const { apiRouter } = await import('../src/routes/api.js');

describe('RBAC, Volunteer OSRM Routing & Citizen Chatbot Escalation', () => {
  let server: ReturnType<express.Express['listen']>;
  let baseUrl = '';
  let adminToken = '';
  let volunteerToken = '';
  let userToken = '';

  before(async () => {
    await initDatabase();
    await seedIfEmpty(true);
    const app = express();
    app.use(express.json());
    app.use('/api', apiRouter);
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}/api`;
        }
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // Ignore Windows SQLite WAL handle lock on exit
    }
  });

  it('authenticates Admin, Volunteer, and Normal User with location', async () => {
    const adminRes = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'admin', username: 'admin', password: 'admin123' }),
    });
    assert.equal(adminRes.status, 200);
    const adminData = (await adminRes.json()) as { token: string; user: { role: string } };
    assert.equal(adminData.user.role, 'admin');
    adminToken = adminData.token;

    const volRes = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        role: 'volunteer',
        username: 'volunteer',
        password: 'volunteer123',
      }),
    });
    assert.equal(volRes.status, 200);
    const volData = (await volRes.json()) as { token: string; user: { role: string } };
    assert.equal(volData.user.role, 'volunteer');
    volunteerToken = volData.token;

    const userRes = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        role: 'user',
        name: 'Asha Devi',
        phone: '+91-9800000001',
        locationName: 'Darjeeling',
      }),
    });
    assert.equal(userRes.status, 200);
    const userData = (await userRes.json()) as {
      token: string;
      user: { role: string; locationName: string; districtId: string };
    };
    assert.equal(userData.user.role, 'user');
    assert.equal(userData.user.districtId, 'darjeeling');
    userToken = userData.token;
  });

  it('enforces RBAC: blocks Volunteer and Normal User from approving plans, allows Admin', async () => {
    const simRes = await fetch(`${baseUrl}/pipeline/simulate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${volunteerToken}`,
      },
      body: JSON.stringify({ districtId: 'darjeeling' }),
    });
    assert.equal(simRes.status, 201);
    const simData = (await simRes.json()) as { plan: { planId: string } };

    // Volunteer cannot approve
    const volApprove = await fetch(`${baseUrl}/plans/${simData.plan.planId}/approve`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${volunteerToken}`,
      },
      body: JSON.stringify({}),
    });
    assert.equal(volApprove.status, 403);

    // Normal User cannot approve
    const userApprove = await fetch(`${baseUrl}/plans/${simData.plan.planId}/approve`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({}),
    });
    assert.equal(userApprove.status, 403);

    // Admin can approve
    const adminApprove = await fetch(`${baseUrl}/plans/${simData.plan.planId}/approve`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ approverName: 'Cmdr. S. Mukherjee' }),
    });
    assert.equal(adminApprove.status, 200);
  });

  it('computes open-source relief route for Volunteer', async () => {
    const routeRes = await fetch(
      `${baseUrl}/routes/optimize?fromLat=26.7271&fromLng=88.3953&toLat=27.041&toLng=88.2663`,
      {
        headers: { Authorization: `Bearer ${volunteerToken}` },
      }
    );
    assert.equal(routeRes.status, 200);
    const routeData = (await routeRes.json()) as {
      distanceKm: number;
      durationMinutes: number;
      coordinates: Array<[number, number]>;
      steps: Array<{ instruction: string }>;
    };
    assert.ok(routeData.distanceKm > 0);
    assert.ok(routeData.durationMinutes > 0);
    assert.ok(routeData.coordinates.length >= 2);
    assert.ok(routeData.steps.length >= 1);

    // Normal user is forbidden from volunteer route optimizer
    const denied = await fetch(
      `${baseUrl}/routes/optimize?fromLat=26.7271&fromLng=88.3953&toLat=27.041&toLng=88.2663`,
      {
        headers: { Authorization: `Bearer ${userToken}` },
      }
    );
    assert.equal(denied.status, 403);
  });

  it('loads Normal User dashboard and escalates critical chatbot issue to Admin incidents', async () => {
    const dashRes = await fetch(`${baseUrl}/user/dashboard`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(dashRes.status, 200);
    const dashData = (await dashRes.json()) as {
      weather: { temperatureC: number };
      newsSignal: { articles: unknown[] };
    };
    assert.equal(typeof dashData.weather.temperatureC, 'number');
    assert.ok(Array.isArray(dashData.newsSignal.articles));

    // Non-critical weather query
    const normalChat = await fetch(`${baseUrl}/user/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({ message: 'What is the weather like right now?' }),
    });
    assert.equal(normalChat.status, 200);
    const normalData = (await normalChat.json()) as { escalated: boolean; reply: string };
    assert.equal(normalData.escalated, false);
    assert.ok(normalData.reply.length > 10);

    // Critical issue triggers automated incident for Admin
    const criticalChat = await fetch(`${baseUrl}/user/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userToken}`,
      },
      body: JSON.stringify({
        message: 'We are stranded outside with no blankets and need medical help urgently!',
      }),
    });
    assert.equal(criticalChat.status, 200);
    const critData = (await criticalChat.json()) as {
      escalated: boolean;
      escalatedIncident?: { reportId: string; locationNote: string };
    };
    assert.equal(critData.escalated, true);
    assert.ok(critData.escalatedIncident?.locationNote.includes('[AUTO-ESCALATED BY CHATBOT]'));
  });
});
