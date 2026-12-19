import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import express from 'express';

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'winterops-i18n-test-'));
process.env.DB_PATH = path.join(tempDir, 'winterops-i18n.db');
process.env.LLM_PROVIDER = 'deterministic';
process.env.ENABLE_WEATHER_CRON = 'false';

const { initDatabase } = await import('../src/db/database.js');
const { seedIfEmpty } = await import('../src/db/seed.js');
const { apiRouter } = await import('../src/routes/api.js');
const { resolveDistrictLanguage, translatePlanAlert } = await import(
  '../src/services/alertTranslationService.js'
);

describe('Multilingual Regional SNS/SMS Alert Translation', () => {
  let server: ReturnType<express.Express['listen']>;
  let baseUrl = '';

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
      // SQLite WAL handle may remain open on Windows until process exit
    }
  });

  it('resolves regional languages accurately by district and state', () => {
    assert.equal(resolveDistrictLanguage('darjeeling').code, 'bn');
    assert.equal(resolveDistrictLanguage('lucknow-up').code, 'hi');
    assert.equal(resolveDistrictLanguage('shimla-hp').code, 'hi');
    assert.equal(resolveDistrictLanguage('nilgiris-tn').code, 'ta');
    assert.equal(resolveDistrictLanguage('pune-mh').code, 'mr');
    assert.equal(resolveDistrictLanguage('amritsar-pb').code, 'pa');
  });

  it('translates outbound alert messages into Bengali and Hindi preserving plan details', async () => {
    const bnAlert = await translatePlanAlert({
      planId: 'plan-bn-101',
      districtId: 'darjeeling',
      districtName: 'Darjeeling',
      summary: 'Dispatch 120 blankets and 200 food packets.',
      approverName: 'Cmdr. S. Mukherjee',
    });
    assert.equal(bnAlert.languageCode, 'bn');
    assert.ok(bnAlert.translatedMessage.includes('উইন্টারঅপস'));
    assert.ok(bnAlert.translatedMessage.includes('plan-bn-101'));
    assert.ok(bnAlert.translatedMessage.includes('Darjeeling'));

    const hiAlert = await translatePlanAlert({
      planId: 'plan-hi-202',
      districtId: 'shimla-hp',
      districtName: 'Shimla',
      summary: 'Dispatch 90 blankets and 150 meal kits.',
      approverName: 'Cmdr. R. Verma',
    });
    assert.equal(hiAlert.languageCode, 'hi');
    assert.ok(hiAlert.translatedMessage.includes('विंटरऑप्स'));
    assert.ok(hiAlert.translatedMessage.includes('plan-hi-202'));
    assert.ok(hiAlert.translatedMessage.includes('Shimla'));

    const teAlert = await translatePlanAlert({
      planId: 'plan-te-303',
      districtId: 'hyderabad-tg',
      districtName: 'Hyderabad',
      summary: 'Dispatch 75 blankets and 100 meal kits.',
      approverName: 'Cmdr. K. Rao',
    });
    assert.equal(teAlert.languageCode, 'te');
    assert.ok(teAlert.translatedMessage.includes('వింటర్‌ఆప్స్'));
    assert.ok(teAlert.translatedMessage.includes('plan-te-303'));

    const taAlert = await translatePlanAlert({
      planId: 'plan-ta-404',
      districtId: 'nilgiris-tn',
      districtName: 'The Nilgiris (Ooty)',
      summary: 'Dispatch 60 blankets and 80 meal kits.',
      approverName: 'Cmdr. M. Sundar',
    });
    assert.equal(taAlert.languageCode, 'ta');
    assert.ok(taAlert.translatedMessage.includes('வின்டர்ஆப்ஸ்'));
    assert.ok(taAlert.translatedMessage.includes('plan-ta-404'));
  });

  it('dispatches regional SNS/SMS alert logs on plan approval via REST API', async () => {
    const simRes = await fetch(`${baseUrl}/pipeline/simulate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ districtId: 'darjeeling' }),
    });
    assert.equal(simRes.status, 201);
    const simData = (await simRes.json()) as { plan: { planId: string } };

    const approveRes = await fetch(`${baseUrl}/plans/${simData.plan.planId}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ approverName: 'Cmdr. S. Mukherjee' }),
    });
    assert.equal(approveRes.status, 200);
    const approveData = (await approveRes.json()) as {
      alerts: {
        channels: string[];
        languageCode: string;
        languageName: string;
        translatedMessage: string;
      };
    };

    assert.equal(approveData.alerts.languageCode, 'bn');
    assert.equal(approveData.alerts.languageName, 'Bengali');
    assert.ok(approveData.alerts.channels.includes('sns-sms'));
    assert.ok(approveData.alerts.translatedMessage.includes('উইন্টারঅপস'));

    const alertsRes = await fetch(`${baseUrl}/alerts`);
    assert.equal(alertsRes.status, 200);
    const logs = (await alertsRes.json()) as Array<{
      plan_id: string;
      channel: string;
      message: string;
    }>;
    const smsLog = logs.find(
      (l) => l.plan_id === simData.plan.planId && l.channel === 'sns-sms'
    );
    assert.ok(smsLog, 'Expected sns-sms log entry in alert_logs');
    assert.ok(smsLog.message.includes('উইন্টারঅপস'));
  });
});
