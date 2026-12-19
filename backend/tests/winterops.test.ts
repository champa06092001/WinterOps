import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';

// Use an isolated temporary SQLite database for tests so dev data is untouched
const tempDbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'winterops-test-'));
process.env.DB_PATH = path.join(tempDbDir, 'test.db');
process.env.ENABLE_WEATHER_CRON = 'false';

import cors from 'cors';
import express from 'express';
import { initDatabase } from '../src/db/database.js';
import type { WinterOpsRepository } from '../src/db/repository.js';
import { seedIfEmpty } from '../src/db/seed.js';
import { apiRouter } from '../src/routes/api.js';
import { calculateOptimalAllocation, type ShelterRecord } from '../src/services/allocationSolver.js';
import { evaluateHazardThresholds } from '../src/services/weatherService.js';

describe('WinterOps Unit & Integration Tests', () => {
  let server: http.Server;
  let repo: WinterOpsRepository;
  let baseUrl = '';

  before(async () => {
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
    fs.rmSync(tempDbDir, { recursive: true, force: true });
  });

  describe('1. Weather Hazard Thresholds', () => {
    it('flags CRITICAL when temp <= 2°C', () => {
      const res = evaluateHazardThresholds(1.4, 24, 160, 6.2);
      assert.equal(res.riskLevel, 'critical');
      assert.equal(res.hazardTriggered, true);
      assert.equal(res.hazardType, 'cold_wave');
    });

    it('flags HIGH when temp drops >= 5°C below normal', () => {
      const res = evaluateHazardThresholds(5.6, 15, 420, 11.4);
      assert.equal(res.riskLevel, 'high');
      assert.equal(res.hazardTriggered, true);
      assert.equal(res.hazardType, 'cold_wave');
    });

    it('flags MEDIUM for dense fog (visibility <= 200m)', () => {
      const res = evaluateHazardThresholds(8.9, 11, 175, 12.1);
      assert.equal(res.riskLevel, 'medium');
      assert.equal(res.hazardTriggered, true);
      assert.equal(res.hazardType, 'dense_fog');
    });

    it('flags LOW for normal winter conditions', () => {
      const res = evaluateHazardThresholds(9.2, 9, 640, 10.8);
      assert.equal(res.riskLevel, 'low');
      assert.equal(res.hazardTriggered, false);
      assert.equal(res.hazardType, null);
    });
  });

  describe('2. Deterministic Resource Allocation Solver', () => {
    it('allocates within depot stock bounds and prioritizes higher occupancy', () => {
      const facilities: ShelterRecord[] = [
        {
          shelterId: 'sh-1',
          districtId: 'darjeeling',
          name: 'Low Occupancy Shelter',
          kind: 'shelter',
          capacity: 100,
          currentOccupancy: 30,
          blanketsAvailable: 20,
          foodPacketsAvailable: 40,
          activeVolunteers: 4,
        },
        {
          shelterId: 'sh-2',
          districtId: 'darjeeling',
          name: 'High Occupancy Shelter',
          kind: 'shelter',
          capacity: 100,
          currentOccupancy: 95,
          blanketsAvailable: 10,
          foodPacketsAvailable: 20,
          activeVolunteers: 3,
        },
        {
          shelterId: 'dp-1',
          districtId: 'siliguri',
          name: 'Central Depot',
          kind: 'depot',
          capacity: 0,
          currentOccupancy: 0,
          blanketsAvailable: 180,
          foodPacketsAvailable: 250,
          activeVolunteers: 8,
        },
      ];

      const allocs = calculateOptimalAllocation('darjeeling', facilities, 25);
      assert.ok(allocs.length >= 1);
      assert.equal(allocs[0].toShelterId, 'sh-2');

      const boostedAllocs = calculateOptimalAllocation(
        'darjeeling',
        facilities,
        25,
        { temperatureC: 0.5, windSpeedKmh: 28, visibilityMeters: 120, normalMinTempC: 6.2 },
        { newsUrgencyBoost: 2, matchingHeadlinesCount: 3, topHeadline: 'Severe cold wave hits hills' }
      );
      assert.ok(boostedAllocs[0].blankets >= allocs[0].blankets);
      assert.match(boostedAllocs[0].rationale, /Currents API \+2 urgency/);
      assert.match(boostedAllocs[0].rationale, /Live weather 0\.5°C/);

      const totalBlankets = allocs.reduce((s, a) => s + a.blankets, 0);
      const totalFood = allocs.reduce((s, a) => s + a.foodPackets, 0);
      const totalVolunteers = allocs.reduce((s, a) => s + a.volunteersAssigned, 0);

      assert.ok(totalBlankets <= 180);
      assert.ok(totalFood <= 250);
      assert.ok(totalVolunteers <= 8);
    });
  });

  describe('3. REST API End-to-End Flow', () => {
    it('GET /health returns ok with 5 monitored districts', async () => {
      const res = await fetch(`${baseUrl}/health`);
      assert.equal(res.status, 200);
      const body = (await res.json()) as { status: string; districtsMonitored: number };
      assert.equal(body.status, 'ok');
      assert.equal(body.districtsMonitored, 5);
    });

    it('POST /incidents validates input and creates + updates an incident', async () => {
      const badRes = await fetch(`${baseUrl}/incidents`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ districtId: 'darjeeling', locationNote: 'x' }),
      });
      assert.equal(badRes.status, 400);

      const createRes = await fetch(`${baseUrl}/incidents`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          districtId: 'darjeeling',
          reportedBy: 'volunteer',
          reporterName: 'Test Unit',
          locationNote: 'Near Batasia Loop — 14 stranded tourists',
          peopleAffected: 14,
          urgentNeeds: ['blankets', 'food'],
        }),
      });
      assert.equal(createRes.status, 201);
      const created = (await createRes.json()) as { reportId: string; status: string };
      assert.equal(created.status, 'open');

      const patchRes = await fetch(`${baseUrl}/incidents/${created.reportId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'assigned' }),
      });
      assert.equal(patchRes.status, 200);
      const patched = (await patchRes.json()) as { status: string };
      assert.equal(patched.status, 'assigned');
    });

    it('PATCH /resources adjusts stock counts safely', async () => {
      const res = await fetch(`${baseUrl}/resources`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shelterId: 'sh-kal-01',
          blanketsDelta: 25,
          foodDelta: -10,
          occupancyDelta: 5,
          volunteersDelta: 2,
        }),
      });
      assert.equal(res.status, 200);
      const updated = (await res.json()) as { blanketsAvailable: number; activeVolunteers: number };
      assert.equal(updated.blanketsAvailable, 135);
      assert.equal(updated.activeVolunteers, 13);
    });

    it('POST /pipeline/simulate -> POST /plans/:id/approve updates inventory and logs alert', async () => {
      const simRes = await fetch(`${baseUrl}/pipeline/simulate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ districtId: 'kalimpong' }),
      });
      assert.equal(simRes.status, 201);
      const simBody = (await simRes.json()) as {
        plan: {
          planId: string;
          status: string;
          allocations: Array<{ blankets: number }>;
          supervisorReport?: {
            supervisorName: string;
            guardrailVerified: boolean;
            agentChecks: Array<{ agentName: string }>;
          };
        };
      };
      assert.equal(simBody.plan.status, 'AWAITING_APPROVAL');
      assert.ok(simBody.plan.allocations.length >= 1);
      assert.equal(simBody.plan.supervisorReport?.supervisorName, 'Central Supervisor Agent');
      assert.equal(simBody.plan.supervisorReport?.guardrailVerified, true);
      assert.equal(simBody.plan.supervisorReport?.agentChecks.length, 4);

      const approveRes = await fetch(`${baseUrl}/plans/${simBody.plan.planId}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ approverName: 'Test Commander' }),
      });
      assert.equal(approveRes.status, 200);
      const approveBody = (await approveRes.json()) as {
        plan: { status: string; approvedBy: string; snsDispatched: boolean };
        alerts: { dispatchedCount: number };
      };
      assert.equal(approveBody.plan.status, 'APPROVED');
      assert.equal(approveBody.plan.approvedBy, 'Test Commander');
      assert.equal(approveBody.plan.snsDispatched, true);
      assert.ok(approveBody.alerts.dispatchedCount >= 1);

      const alertsRes = await fetch(`${baseUrl}/alerts`);
      assert.equal(alertsRes.status, 200);
      const alerts = (await alertsRes.json()) as Array<{ plan_id: string }>;
      assert.ok(alerts.some((a) => a.plan_id === simBody.plan.planId));
    });

    it('GET /resources/recommend combines weather and Currents API signals', async () => {
      const res = await fetch(`${baseUrl}/resources/recommend?district=darjeeling`);
      assert.equal(res.status, 200);
      const body = (await res.json()) as {
        districtId: string;
        weather: { temperatureC: number };
        newsSignal: { source: string };
        allocations: Array<{ blankets: number; rationale: string }>;
      };
      assert.equal(body.districtId, 'darjeeling');
      assert.ok(typeof body.weather.temperatureC === 'number');
      assert.ok(body.allocations.length >= 1);
    });

    it('GET /supervisor/status returns Central Supervisor Agent monitoring all 4 agents', async () => {
      const res = await fetch(`${baseUrl}/supervisor/status`);
      assert.equal(res.status, 200);
      const body = (await res.json()) as {
        supervisorActive: boolean;
        monitoredAgents: string[];
        latestAudit: { guardrailVerified: boolean; agentChecks: unknown[] } | null;
      };
      assert.equal(body.supervisorActive, true);
      assert.equal(body.monitoredAgents.length, 4);
      assert.equal(body.latestAudit?.guardrailVerified, true);
      assert.equal(body.latestAudit?.agentChecks.length, 4);
    });

    it('replaces repeated pending simulations and cleans up rejected/deleted plans', async () => {
      const sim1 = await fetch(`${baseUrl}/pipeline/simulate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ districtId: 'bardhaman' }),
      });
      assert.equal(sim1.status, 201);
      const body1 = (await sim1.json()) as { plan: { planId: string } };

      const sim2 = await fetch(`${baseUrl}/pipeline/simulate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ districtId: 'bardhaman' }),
      });
      assert.equal(sim2.status, 201);
      const body2 = (await sim2.json()) as { plan: { planId: string } };

      const plansAfterSim = (await (await fetch(`${baseUrl}/plans`)).json()) as Array<{
        planId: string;
        districtId: string;
        status: string;
      }>;
      const pendingForBardhaman = plansAfterSim.filter(
        (p) => p.districtId === 'bardhaman' && p.status === 'AWAITING_APPROVAL'
      );
      assert.equal(pendingForBardhaman.length, 1);
      assert.equal(pendingForBardhaman[0].planId, body2.plan.planId);
      assert.ok(!plansAfterSim.some((p) => p.planId === body1.plan.planId));

      const rejectRes = await fetch(`${baseUrl}/plans/${body2.plan.planId}/reject`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Test cleanup' }),
      });
      assert.equal(rejectRes.status, 200);

      const cleanupRes = await fetch(`${baseUrl}/plans/cleanup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scope: 'rejected', districtIds: ['bardhaman'] }),
      });
      assert.equal(cleanupRes.status, 200);
      const cleanupBody = (await cleanupRes.json()) as { deletedPlans: number };
      assert.equal(cleanupBody.deletedPlans, 1);

      const plansAfterCleanup = (await (await fetch(`${baseUrl}/plans`)).json()) as Array<{
        planId: string;
      }>;
      assert.ok(!plansAfterCleanup.some((p) => p.planId === body2.plan.planId));
    });
  });
});
