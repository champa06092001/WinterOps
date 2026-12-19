import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { Agent } from '@strands-agents/sdk';
import { WinterOpsStrandsModel } from '../src/agents/winteropsModel.js';
import {
  type PipelineInvocationState,
  winteropsStrandsTools,
} from '../src/agents/winteropsTools.js';
import { initDatabase } from '../src/db/database.js';
import type { WinterOpsRepository } from '../src/db/repository.js';
import { seedIfEmpty } from '../src/db/seed.js';

describe('Strands Agents SDK Pipeline Integration', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'winterops-strands-'));
  let repo: WinterOpsRepository;
  const prevDbPath = process.env.DB_PATH;
  const prevDbProvider = process.env.DB_PROVIDER;
  const prevLlmProvider = process.env.LLM_PROVIDER;

  before(async () => {
    process.env.DB_PROVIDER = 'sqlite';
    process.env.DB_PATH = path.join(tempDir, 'strands-test.db');
    process.env.LLM_PROVIDER = 'deterministic';
    repo = await initDatabase();
    await seedIfEmpty(true);
  });

  after(async () => {
    await repo.close();
    if (prevDbPath === undefined) delete process.env.DB_PATH;
    else process.env.DB_PATH = prevDbPath;
    if (prevDbProvider === undefined) delete process.env.DB_PROVIDER;
    else process.env.DB_PROVIDER = prevDbProvider;
    if (prevLlmProvider === undefined) delete process.env.LLM_PROVIDER;
    else process.env.LLM_PROVIDER = prevLlmProvider;
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('executes all 3 deterministic tools through Strands Agent loop and emits briefing', async () => {
    const district = await repo.getDistrictById('darjeeling');
    assert.ok(district);

    const state: PipelineInvocationState = {
      districtId: 'darjeeling',
      district,
      toolDurations: {},
    };

    const model = new WinterOpsStrandsModel({
      districtId: 'darjeeling',
      districtName: district.name,
    });

    const agent = new Agent({
      name: 'WinterOps Strands Test Agent',
      model,
      tools: winteropsStrandsTools,
      printer: false,
    });

    const result = await agent.invoke('Run cold wave pipeline for darjeeling', {
      invocationState: state,
    });

    assert.equal(result.stopReason, 'endTurn');
    assert.ok(state.weather, 'Expected weather_monitoring_agent tool output');
    assert.ok(state.impact, 'Expected impact_assessment_agent tool output');
    assert.ok(state.allocation, 'Expected resource_allocation_agent tool output');
    assert.ok(state.allocation.allocations.length >= 1);
    assert.ok(state.allocation.totalBlankets > 0);
    assert.match(result.toString(), /Darjeeling/);
  });
});
