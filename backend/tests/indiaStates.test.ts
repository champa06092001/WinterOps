import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import cors from 'cors';
import express from 'express';
import { INDIA_STATES_CATALOG } from '../src/data/indiaCatalog.js';
import { initDatabase } from '../src/db/database.js';
import type { WinterOpsRepository } from '../src/db/repository.js';
import { seedIfEmpty } from '../src/db/seed.js';
import { apiRouter } from '../src/routes/api.js';

describe('Pan-India State-First Pipeline Tests', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'winterops-india-'));
  let server: http.Server;
  let repo: WinterOpsRepository;
  let baseUrl = '';

  const prevDbPath = process.env.DB_PATH;
  const prevDbProvider = process.env.DB_PROVIDER;
  const prevLlmProvider = process.env.LLM_PROVIDER;

  before(async () => {
    process.env.DB_PROVIDER = 'sqlite';
    process.env.DB_PATH = path.join(tempDir, 'india-test.db');
    process.env.LLM_PROVIDER = 'deterministic';
    repo = await initDatabase();
    await seedIfEmpty(true);

    const app = express();
    app.use(cors());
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
    await repo.close();
    if (prevDbPath === undefined) delete process.env.DB_PATH;
    else process.env.DB_PATH = prevDbPath;
    if (prevDbProvider === undefined) delete process.env.DB_PROVIDER;
    else process.env.DB_PROVIDER = prevDbProvider;
    if (prevLlmProvider === undefined) delete process.env.LLM_PROVIDER;
    else process.env.LLM_PROVIDER = prevLlmProvider;
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('GET /states returns all 36 Indian States and Union Territories with complete district lists', async () => {
    assert.equal(INDIA_STATES_CATALOG.length, 36);
    const res = await fetch(`${baseUrl}/states`);
    assert.equal(res.status, 200);
    const states = (await res.json()) as Array<{
      stateId: string;
      kind: string;
      hydrated: boolean;
      totalDistrictCount: number;
      allDistrictNames: string[];
    }>;
    assert.equal(states.length, 36);
    assert.equal(states.filter((s) => s.kind === 'state').length, 28);
    assert.equal(states.filter((s) => s.kind === 'ut').length, 8);
    const wb = states.find((s) => s.stateId === 'west-bengal');
    const up = states.find((s) => s.stateId === 'uttar-pradesh');
    assert.equal(wb?.hydrated, true);
    assert.ok((wb?.totalDistrictCount ?? 0) >= 23);
    assert.equal(up?.totalDistrictCount, 75);
    assert.ok(up?.allDistrictNames.includes('Ayodhya'));
  });

  it('activates Himachal Pradesh lazily and runs state-level Strands pipeline across all districts', async () => {
    const actRes = await fetch(
      `${baseUrl}/states/himachal-pradesh/activate?refreshWeather=false`,
      { method: 'POST' }
    );
    assert.equal(actRes.status, 200);
    const actBody = (await actRes.json()) as {
      state: { stateId: string; name: string };
      districts: Array<{ districtId: string; state: string }>;
      shelters: Array<{ shelterId: string; kind: string }>;
    };
    assert.equal(actBody.state.name, 'Himachal Pradesh');
    assert.equal(actBody.districts.length, 5);
    assert.ok(actBody.shelters.some((s) => s.kind === 'depot'));

    const pipeRes = await fetch(`${baseUrl}/states/himachal-pradesh/pipeline`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ simulateColdWave: true }),
    });
    assert.equal(pipeRes.status, 201);
    const pipeBody = (await pipeRes.json()) as {
      state: { stateId: string; districtsAnalyzed: number };
      hazards: Array<{ id: string }>;
      plan: {
        planId: string;
        status: string;
        allocations: Array<{ fromDepotId: string; fromDepotName: string; blankets: number; toDistrictId: string }>;
        supervisorReport?: { guardrailVerified: boolean; agentChecks: unknown[] };
      };
    };

    assert.equal(pipeBody.state.districtsAnalyzed, 5);
    assert.ok(pipeBody.hazards.length >= 1);
    assert.equal(pipeBody.plan.status, 'AWAITING_APPROVAL');
    assert.ok(pipeBody.plan.allocations.length >= 1);
    // All allocations for Himachal Pradesh must come from Himachal Pradesh's own depot, never West Bengal
    for (const alloc of pipeBody.plan.allocations) {
      assert.equal(alloc.fromDepotId, 'dp-himachal-pradesh');
    }
    assert.equal(pipeBody.plan.supervisorReport?.guardrailVerified, true);
    assert.equal(pipeBody.plan.supervisorReport?.agentChecks.length, 4);

    // Approve the generated state plan and verify atomic transfer succeeds
    const approveRes = await fetch(`${baseUrl}/plans/${pipeBody.plan.planId}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ approverName: 'State Nodal Officer' }),
    });
    assert.equal(approveRes.status, 200);
    const approved = (await approveRes.json()) as {
      plan: { status: string; approvedBy: string };
    };
    assert.equal(approved.plan.status, 'APPROVED');
    assert.equal(approved.plan.approvedBy, 'State Nodal Officer');

    // Also verify Madhya Pradesh uses only Bhopal Central Relief Depot (never West Bengal or Himachal depots)
    const mpRes = await fetch(`${baseUrl}/states/madhya-pradesh/pipeline`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ simulateColdWave: false }),
    });
    assert.equal(mpRes.status, 201);
    const mpBody = (await mpRes.json()) as {
      plan: {
        allocations: Array<{ fromDepotId: string; fromDepotName: string }>;
      };
    };
    assert.ok(mpBody.plan.allocations.length >= 1);
    for (const alloc of mpBody.plan.allocations) {
      assert.equal(alloc.fromDepotId, 'dp-madhya-pradesh');
      assert.equal(alloc.fromDepotName, 'Bhopal Central Relief Depot');
    }
  });
});
