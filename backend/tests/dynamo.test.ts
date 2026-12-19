import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  GetCommand,
  PutCommand,
  TransactWriteCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import { DynamoRepository } from '../src/db/dynamoRepository.js';
import type { PlanRecord, ShelterEntity } from '../src/db/repository.js';

describe('DynamoRepository Unit Tests', () => {
  it('aggregates multiple allocations from the same depot into a single TransactWrite update', async () => {
    const sentCommands: unknown[] = [];
    const depot: ShelterEntity = {
      shelterId: 'dp-sil-01',
      districtId: 'siliguri',
      name: 'Siliguri Central Depot',
      kind: 'depot',
      coordinates: { lat: 26.7, lng: 88.4 },
      capacity: 0,
      currentOccupancy: 0,
      blanketsAvailable: 500,
      foodPacketsAvailable: 600,
      activeVolunteers: 20,
    };
    const shelterA: ShelterEntity = {
      shelterId: 'sh-darj-01',
      districtId: 'darjeeling',
      name: 'Town Hall Shelter',
      kind: 'shelter',
      coordinates: { lat: 27.04, lng: 88.26 },
      capacity: 180,
      currentOccupancy: 164,
      blanketsAvailable: 50,
      foodPacketsAvailable: 60,
      activeVolunteers: 5,
    };
    const shelterB: ShelterEntity = {
      shelterId: 'sh-darj-02',
      districtId: 'darjeeling',
      name: 'Ghoom Camp',
      kind: 'shelter',
      coordinates: { lat: 27.01, lng: 88.24 },
      capacity: 100,
      currentOccupancy: 70,
      blanketsAvailable: 40,
      foodPacketsAvailable: 50,
      activeVolunteers: 4,
    };
    const pendingPlan: PlanRecord = {
      planId: 'plan-901',
      triggerHazardId: 'hz-101',
      districtId: 'darjeeling',
      districtName: 'Darjeeling',
      status: 'AWAITING_APPROVAL',
      prioritySummary: 'Dispatch supplies',
      estimatedPeopleAtRisk: 1450,
      allocations: [
        {
          fromDepotId: 'dp-sil-01',
          fromDepotName: 'Siliguri Central Depot',
          toDistrictId: 'darjeeling',
          toShelterId: 'sh-darj-01',
          toShelterName: 'Town Hall Shelter',
          blankets: 80,
          foodPackets: 120,
          volunteersAssigned: 4,
          rationale: 'Buffer stock',
        },
        {
          fromDepotId: 'dp-sil-01',
          fromDepotName: 'Siliguri Central Depot',
          toDistrictId: 'darjeeling',
          toShelterId: 'sh-darj-02',
          toShelterName: 'Ghoom Camp',
          blankets: 140,
          foodPackets: 180,
          volunteersAssigned: 6,
          rationale: 'Emergency surge',
        },
      ],
      actionSteps: [],
      agentTrace: [],
      createdAt: '2026-12-12T17:16:00Z',
      snsDispatched: false,
    };

    const sheltersById = new Map<string, ShelterEntity>([
      ['dp-sil-01', depot],
      ['sh-darj-01', shelterA],
      ['sh-darj-02', shelterB],
    ]);

    const mockDocClient = {
      async send(cmd: unknown) {
        sentCommands.push(cmd);
        if (cmd instanceof GetCommand) {
          const table = cmd.input.TableName ?? '';
          if (table.endsWith('_plans')) {
            return { Item: { ...pendingPlan } };
          }
          if (table.endsWith('_shelters')) {
            const id = cmd.input.Key?.shelterId as string;
            return { Item: sheltersById.get(id) };
          }
        }
        if (cmd instanceof TransactWriteCommand) {
          return {};
        }
        throw new Error(`Unexpected command: ${String(cmd)}`);
      },
    };

    const repo = new DynamoRepository({
      tablePrefix: 'test_winterops',
      autoCreateTables: false,
      docClient: mockDocClient,
    });

    const result = await repo.approvePlanAndTransferStock(
      'plan-901',
      'Cmdr. S. Mukherjee',
      '2026-12-12T17:20:00Z'
    );

    assert.equal(result.ok, true);
    const txCmd = sentCommands.find((c): c is TransactWriteCommand => c instanceof TransactWriteCommand);
    assert.ok(txCmd, 'Expected TransactWriteCommand');

    const txItems = txCmd.input.TransactItems ?? [];
    // 3 unique shelters (dp-sil-01 aggregated once, sh-darj-01, sh-darj-02) + 1 plan update
    assert.equal(txItems.length, 4);

    const depotUpdate = txItems.find((i) => i.Update?.Key?.shelterId === 'dp-sil-01')?.Update;
    assert.ok(depotUpdate);
    assert.equal(depotUpdate.ExpressionAttributeValues?.[':b'], 500 - 220);
    assert.equal(depotUpdate.ExpressionAttributeValues?.[':f'], 600 - 300);
    assert.equal(depotUpdate.ExpressionAttributeValues?.[':v'], 20 - 10);
  });

  it('clamps stock adjustments safely and rejects non-pending plans with CONFLICT', async () => {
    const shelter: ShelterEntity = {
      shelterId: 'sh-1',
      districtId: 'darjeeling',
      name: 'Shelter One',
      kind: 'shelter',
      coordinates: { lat: 27, lng: 88 },
      capacity: 100,
      currentOccupancy: 90,
      blanketsAvailable: 10,
      foodPacketsAvailable: 15,
      activeVolunteers: 3,
    };

    const mockDocClient = {
      async send(cmd: unknown) {
        if (cmd instanceof GetCommand) {
          if (cmd.input.TableName?.endsWith('_shelters')) {
            return { Item: shelter };
          }
          if (cmd.input.TableName?.endsWith('_plans')) {
            return {
              Item: {
                planId: 'plan-done',
                status: 'APPROVED',
              },
            };
          }
        }
        if (cmd instanceof UpdateCommand) {
          return {
            Attributes: {
              ...shelter,
              blanketsAvailable: cmd.input.ExpressionAttributeValues?.[':b'],
              foodPacketsAvailable: cmd.input.ExpressionAttributeValues?.[':f'],
              currentOccupancy: cmd.input.ExpressionAttributeValues?.[':o'],
              activeVolunteers: cmd.input.ExpressionAttributeValues?.[':v'],
            },
          };
        }
        if (cmd instanceof PutCommand) {
          return {};
        }
        return {};
      },
    };

    const repo = new DynamoRepository({
      tablePrefix: 'test_winterops',
      autoCreateTables: false,
      docClient: mockDocClient,
    });

    const adjusted = await repo.adjustShelterStock({
      shelterId: 'sh-1',
      blanketsDelta: -50,
      foodDelta: -100,
      occupancyDelta: 50,
      volunteersDelta: -10,
    });

    assert.ok(adjusted);
    assert.equal(adjusted.blanketsAvailable, 0);
    assert.equal(adjusted.foodPacketsAvailable, 0);
    assert.equal(adjusted.currentOccupancy, 100);
    assert.equal(adjusted.activeVolunteers, 0);

    const rejectRes = await repo.rejectPlan('plan-done', 'Already approved');
    assert.equal(rejectRes.ok, false);
    if (!rejectRes.ok) {
      assert.equal(rejectRes.reason, 'CONFLICT');
      assert.equal(rejectRes.currentStatus, 'APPROVED');
    }
  });
});
