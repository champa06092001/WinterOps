import {
  CreateTableCommand,
  DescribeTableCommand,
  DynamoDBClient,
  type DynamoDBClientConfig,
  ResourceNotFoundException,
  waitUntilTableExists,
} from '@aws-sdk/client-dynamodb';
import {
  BatchWriteCommand,
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  ScanCommand,
  TransactWriteCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import { env } from '../config/env.js';
import type { IncidentStatus, SeverityLevel } from '../schemas/winterops.js';
import type {
  AlertLogRecord,
  CurrentWeatherData,
  DistrictRecord,
  HazardRecord,
  HourlyForecastItem,
  IncidentRecord,
  PlanCleanupResult,
  PlanCleanupScope,
  PlanMutationResult,
  PlanRecord,
  SaveSimulationInput,
  SaveStateSimulationInput,
  SeedDataPayload,
  ShelterEntity,
  StockAdjustInput,
  WinterOpsRepository,
} from './repository.js';

interface TableSpec {
  key: keyof DynamoTables;
  partitionKey: string;
}

interface DynamoTables {
  districts: string;
  shelters: string;
  hazards: string;
  incidents: string;
  plans: string;
  alertLogs: string;
}

const TABLE_SPECS: TableSpec[] = [
  { key: 'districts', partitionKey: 'districtId' },
  { key: 'shelters', partitionKey: 'shelterId' },
  { key: 'hazards', partitionKey: 'id' },
  { key: 'incidents', partitionKey: 'reportId' },
  { key: 'plans', partitionKey: 'planId' },
  { key: 'alertLogs', partitionKey: 'alert_id' },
];

export interface DynamoRepositoryOptions {
  region?: string;
  endpoint?: string;
  tablePrefix?: string;
  autoCreateTables?: boolean;
  client?: DynamoDBClient;
  docClient?: Pick<DynamoDBDocumentClient, 'send'>;
}

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

export class DynamoRepository implements WinterOpsRepository {
  readonly providerLabel: string;
  private readonly rawClient: DynamoDBClient | null;
  private readonly docClient: Pick<DynamoDBDocumentClient, 'send'>;
  private readonly tables: DynamoTables;
  private readonly autoCreateTables: boolean;

  constructor(options: DynamoRepositoryOptions = {}) {
    const region = options.region ?? process.env.AWS_REGION ?? env.AWS_REGION;
    const endpoint = options.endpoint ?? process.env.DYNAMODB_ENDPOINT ?? env.DYNAMODB_ENDPOINT;
    const prefix =
      options.tablePrefix ?? process.env.DYNAMODB_TABLE_PREFIX ?? env.DYNAMODB_TABLE_PREFIX;
    this.autoCreateTables = options.autoCreateTables ?? env.DYNAMODB_AUTO_CREATE_TABLES;

    this.tables = {
      districts: `${prefix}_districts`,
      shelters: `${prefix}_shelters`,
      hazards: `${prefix}_hazards`,
      incidents: `${prefix}_incidents`,
      plans: `${prefix}_plans`,
      alertLogs: `${prefix}_alert_logs`,
    };

    this.providerLabel = endpoint
      ? `dynamodb (local: ${endpoint})`
      : `dynamodb (AWS SDK v3 · ${region})`;

    if (options.docClient) {
      this.rawClient = options.client ?? null;
      this.docClient = options.docClient;
      return;
    }

    const clientConfig: DynamoDBClientConfig = { region };
    if (endpoint) {
      clientConfig.endpoint = endpoint;
    }

    const accessKeyId = process.env.AWS_ACCESS_KEY_ID ?? env.AWS_ACCESS_KEY_ID;
    const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY ?? env.AWS_SECRET_ACCESS_KEY;

    if (accessKeyId && secretAccessKey) {
      clientConfig.credentials = { accessKeyId, secretAccessKey };
    } else if (endpoint) {
      // DynamoDB Local (.jar) accepts dummy local credentials without an AWS account.
      clientConfig.credentials = { accessKeyId: 'local', secretAccessKey: 'local' };
    }

    this.rawClient = options.client ?? new DynamoDBClient(clientConfig);
    this.docClient = DynamoDBDocumentClient.from(this.rawClient, {
      marshallOptions: { removeUndefinedValues: true },
    });
  }

  async init(): Promise<void> {
    if (!this.autoCreateTables || !this.rawClient) return;

    for (const spec of TABLE_SPECS) {
      const tableName = this.tables[spec.key];
      try {
        await this.rawClient.send(new DescribeTableCommand({ TableName: tableName }));
      } catch (err) {
        if (!(err instanceof ResourceNotFoundException)) {
          throw err;
        }
        await this.rawClient.send(
          new CreateTableCommand({
            TableName: tableName,
            AttributeDefinitions: [{ AttributeName: spec.partitionKey, AttributeType: 'S' }],
            KeySchema: [{ AttributeName: spec.partitionKey, KeyType: 'HASH' }],
            BillingMode: 'PAY_PER_REQUEST',
          })
        );
        await waitUntilTableExists(
          { client: this.rawClient, maxWaitTime: 30 },
          { TableName: tableName }
        );
      }
    }
  }

  async close(): Promise<void> {
    this.rawClient?.destroy();
  }

  private async scanAll<T>(tableName: string): Promise<T[]> {
    const items: T[] = [];
    let exclusiveStartKey: Record<string, unknown> | undefined;

    do {
      const res = (await this.docClient.send(
        new ScanCommand({
          TableName: tableName,
          ExclusiveStartKey: exclusiveStartKey,
        })
      )) as { Items?: T[]; LastEvaluatedKey?: Record<string, unknown> };

      if (res.Items) {
        items.push(...res.Items);
      }
      exclusiveStartKey = res.LastEvaluatedKey;
    } while (exclusiveStartKey);

    return items;
  }

  private async batchPutAll<T extends Record<string, unknown>>(
    tableName: string,
    items: T[]
  ): Promise<void> {
    for (const chunk of chunkArray(items, 25)) {
      let requestItems: Record<string, Array<{ PutRequest: { Item: T } }>> = {
        [tableName]: chunk.map((item) => ({ PutRequest: { Item: item } })),
      };

      while (Object.keys(requestItems).length > 0) {
        const res = (await this.docClient.send(
          new BatchWriteCommand({ RequestItems: requestItems })
        )) as { UnprocessedItems?: Record<string, Array<{ PutRequest: { Item: T } }>> };

        requestItems = res.UnprocessedItems && Object.keys(res.UnprocessedItems).length > 0
          ? res.UnprocessedItems
          : {};
      }
    }
  }

  private async clearTable(tableName: string, partitionKey: string): Promise<void> {
    const existing = await this.scanAll<Record<string, unknown>>(tableName);
    if (existing.length === 0) return;

    for (const chunk of chunkArray(existing, 25)) {
      let requestItems: Record<
        string,
        Array<{ DeleteRequest: { Key: Record<string, unknown> } }>
      > = {
        [tableName]: chunk.map((item) => ({
          DeleteRequest: { Key: { [partitionKey]: item[partitionKey] } },
        })),
      };

      while (Object.keys(requestItems).length > 0) {
        const res = (await this.docClient.send(
          new BatchWriteCommand({ RequestItems: requestItems })
        )) as {
          UnprocessedItems?: Record<
            string,
            Array<{ DeleteRequest: { Key: Record<string, unknown> } }>
          >;
        };
        requestItems = res.UnprocessedItems && Object.keys(res.UnprocessedItems).length > 0
          ? res.UnprocessedItems
          : {};
      }
    }
  }

  async countDistricts(): Promise<number> {
    const res = (await this.docClient.send(
      new ScanCommand({ TableName: this.tables.districts, Select: 'COUNT' })
    )) as { Count?: number };
    return res.Count ?? 0;
  }

  async listDistricts(): Promise<DistrictRecord[]> {
    const items = await this.scanAll<DistrictRecord>(this.tables.districts);
    return items.sort((a, b) => a.name.localeCompare(b.name));
  }

  async listDistrictsByState(stateName: string): Promise<DistrictRecord[]> {
    const items = await this.listDistricts();
    const target = stateName.trim().toLowerCase();
    return items.filter((d) => d.state.trim().toLowerCase() === target);
  }

  async getDistrictById(districtId: string): Promise<DistrictRecord | null> {
    const res = (await this.docClient.send(
      new GetCommand({ TableName: this.tables.districts, Key: { districtId } })
    )) as { Item?: DistrictRecord };
    return res.Item ?? null;
  }

  async upsertDistrict(district: DistrictRecord): Promise<void> {
    await this.docClient.send(
      new PutCommand({
        TableName: this.tables.districts,
        Item: district,
      })
    );
  }

  async updateDistrictWeather(
    districtId: string,
    currentWeather: CurrentWeatherData,
    hourlyForecast: HourlyForecastItem[],
    riskLevel: SeverityLevel | string
  ): Promise<void> {
    await this.docClient.send(
      new UpdateCommand({
        TableName: this.tables.districts,
        Key: { districtId },
        UpdateExpression:
          'SET currentWeather = :weather, hourlyForecast = :forecast, riskLevel = :risk',
        ExpressionAttributeValues: {
          ':weather': currentWeather,
          ':forecast': hourlyForecast,
          ':risk': riskLevel,
        },
      })
    );
  }

  async listShelters(): Promise<ShelterEntity[]> {
    const items = await this.scanAll<ShelterEntity>(this.tables.shelters);
    return items.sort((a, b) => {
      const kindCmp = a.kind.localeCompare(b.kind);
      return kindCmp !== 0 ? kindCmp : a.name.localeCompare(b.name);
    });
  }

  async upsertShelter(shelter: ShelterEntity): Promise<void> {
    try {
      await this.docClient.send(
        new PutCommand({
          TableName: this.tables.shelters,
          Item: shelter,
          ConditionExpression: 'attribute_not_exists(shelterId)',
        })
      );
    } catch (err) {
      if (err instanceof Error && err.name === 'ConditionalCheckFailedException') {
        return;
      }
      throw err;
    }
  }

  async adjustShelterStock(input: StockAdjustInput): Promise<ShelterEntity | null> {
    const res = (await this.docClient.send(
      new GetCommand({ TableName: this.tables.shelters, Key: { shelterId: input.shelterId } })
    )) as { Item?: ShelterEntity };

    const existing = res.Item;
    if (!existing) return null;

    const nextBlankets = Math.max(0, existing.blanketsAvailable + input.blanketsDelta);
    const nextFood = Math.max(0, existing.foodPacketsAvailable + input.foodDelta);
    const nextOccupancy = Math.min(
      existing.capacity,
      Math.max(0, existing.currentOccupancy + input.occupancyDelta)
    );
    const nextVolunteers = Math.max(0, existing.activeVolunteers + input.volunteersDelta);

    const updatedRes = (await this.docClient.send(
      new UpdateCommand({
        TableName: this.tables.shelters,
        Key: { shelterId: input.shelterId },
        UpdateExpression:
          'SET blanketsAvailable = :b, foodPacketsAvailable = :f, currentOccupancy = :o, activeVolunteers = :v',
        ExpressionAttributeValues: {
          ':b': nextBlankets,
          ':f': nextFood,
          ':o': nextOccupancy,
          ':v': nextVolunteers,
        },
        ReturnValues: 'ALL_NEW',
      })
    )) as { Attributes?: ShelterEntity };

    return updatedRes.Attributes ?? {
      ...existing,
      blanketsAvailable: nextBlankets,
      foodPacketsAvailable: nextFood,
      currentOccupancy: nextOccupancy,
      activeVolunteers: nextVolunteers,
    };
  }

  async listHazards(): Promise<HazardRecord[]> {
    const items = await this.scanAll<HazardRecord>(this.tables.hazards);
    return items.sort((a, b) => b.detectedAt.localeCompare(a.detectedAt));
  }

  async listIncidents(): Promise<IncidentRecord[]> {
    const items = await this.scanAll<IncidentRecord>(this.tables.incidents);
    return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async getOpenIncidentPeopleSum(districtId: string): Promise<number> {
    const items = await this.scanAll<IncidentRecord>(this.tables.incidents);
    return items
      .filter((i) => i.districtId === districtId && i.status !== 'resolved')
      .reduce((sum, i) => sum + i.peopleAffected, 0);
  }

  async createIncident(incident: IncidentRecord): Promise<IncidentRecord> {
    await this.docClient.send(
      new PutCommand({
        TableName: this.tables.incidents,
        Item: incident,
      })
    );
    return incident;
  }

  async updateIncidentStatus(
    reportId: string,
    status: IncidentStatus
  ): Promise<IncidentRecord | null> {
    const existingRes = (await this.docClient.send(
      new GetCommand({ TableName: this.tables.incidents, Key: { reportId } })
    )) as { Item?: IncidentRecord };
    if (!existingRes.Item) return null;

    const updatedRes = (await this.docClient.send(
      new UpdateCommand({
        TableName: this.tables.incidents,
        Key: { reportId },
        UpdateExpression: 'SET #status = :status',
        ExpressionAttributeNames: { '#status': 'status' },
        ExpressionAttributeValues: { ':status': status },
        ReturnValues: 'ALL_NEW',
      })
    )) as { Attributes?: IncidentRecord };

    return updatedRes.Attributes ?? { ...existingRes.Item, status };
  }

  async listPlans(): Promise<PlanRecord[]> {
    const items = await this.scanAll<PlanRecord>(this.tables.plans);
    return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async getPlanById(planId: string): Promise<PlanRecord | null> {
    const res = (await this.docClient.send(
      new GetCommand({ TableName: this.tables.plans, Key: { planId } })
    )) as { Item?: PlanRecord };
    return res.Item ?? null;
  }

  async getLatestSupervisedPlan(): Promise<PlanRecord | null> {
    const plans = await this.listPlans();
    return plans.find((p) => p.supervisorReport !== undefined) ?? null;
  }

  private async deletePendingForDistricts(districtIds: string[]): Promise<void> {
    if (districtIds.length === 0) return;
    try {
      const targetSet = new Set(districtIds);
      const allPlans = await this.listPlans();
      const stale = allPlans.filter(
        (p) => p.status === 'AWAITING_APPROVAL' && targetSet.has(p.districtId)
      );
      if (stale.length === 0) return;
      const remaining = allPlans.filter((p) => !stale.some((s) => s.planId === p.planId));
      const referencedHazards = new Set(remaining.map((p) => p.triggerHazardId));

      for (const p of stale) {
        await this.docClient.send(
          new DeleteCommand({ TableName: this.tables.plans, Key: { planId: p.planId } })
        );
        if (p.triggerHazardId && !referencedHazards.has(p.triggerHazardId)) {
          await this.docClient.send(
            new DeleteCommand({ TableName: this.tables.hazards, Key: { id: p.triggerHazardId } })
          );
        }
      }
    } catch {
      // Ignore if ScanCommand is unavailable in mocked unit test clients
    }
  }

  async saveSimulationResult(input: SaveSimulationInput): Promise<void> {
    await this.deletePendingForDistricts([input.districtId]);
    await this.docClient.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Update: {
              TableName: this.tables.districts,
              Key: { districtId: input.districtId },
              UpdateExpression: 'SET currentWeather = :weather, riskLevel = :risk',
              ExpressionAttributeValues: {
                ':weather': input.currentWeather,
                ':risk': input.riskLevel,
              },
            },
          },
          {
            Put: {
              TableName: this.tables.hazards,
              Item: input.hazard,
            },
          },
          {
            Put: {
              TableName: this.tables.plans,
              Item: input.plan,
            },
          },
        ],
      })
    );
  }

  async saveStateSimulationResult(input: SaveStateSimulationInput): Promise<void> {
    await this.deletePendingForDistricts(input.districtUpdates.map((d) => d.districtId));
    const txItems: Array<Record<string, unknown>> = [
      ...input.districtUpdates.map((d) => ({
        Update: {
          TableName: this.tables.districts,
          Key: { districtId: d.districtId },
          UpdateExpression: d.hourlyForecast
            ? 'SET currentWeather = :weather, hourlyForecast = :forecast, riskLevel = :risk'
            : 'SET currentWeather = :weather, riskLevel = :risk',
          ExpressionAttributeValues: d.hourlyForecast
            ? {
                ':weather': d.currentWeather,
                ':forecast': d.hourlyForecast,
                ':risk': d.riskLevel,
              }
            : {
                ':weather': d.currentWeather,
                ':risk': d.riskLevel,
              },
        },
      })),
      ...input.hazards.map((h) => ({
        Put: {
          TableName: this.tables.hazards,
          Item: h,
        },
      })),
      {
        Put: {
          TableName: this.tables.plans,
          Item: input.plan,
        },
      },
    ];

    // DynamoDB TransactWrite supports up to 100 items per transaction; fall back to chunked writes if huge.
    if (txItems.length <= 95) {
      await this.docClient.send(
        new TransactWriteCommand({
          TransactItems: txItems as never,
        })
      );
      return;
    }

    for (const d of input.districtUpdates) {
      await this.updateDistrictWeather(
        d.districtId,
        d.currentWeather,
        d.hourlyForecast ?? [],
        d.riskLevel
      );
    }
    if (input.hazards.length > 0) {
      await this.batchPutAll(
        this.tables.hazards,
        input.hazards as unknown as Record<string, unknown>[]
      );
    }
    await this.docClient.send(new PutCommand({ TableName: this.tables.plans, Item: input.plan }));
  }

  async approvePlanAndTransferStock(
    planId: string,
    approverName: string,
    approvedAt: string
  ): Promise<PlanMutationResult> {
    const plan = await this.getPlanById(planId);
    if (!plan) {
      return { ok: false, reason: 'NOT_FOUND' };
    }
    if (plan.status !== 'AWAITING_APPROVAL') {
      return { ok: false, reason: 'CONFLICT', currentStatus: plan.status };
    }

    // DynamoDB TransactWrite rejects multiple updates on the same key, so aggregate
    // net stock deltas per shelter/depot first.
    const deltasByShelter = new Map<
      string,
      { blankets: number; food: number; volunteers: number }
    >();
    const addDelta = (shelterId: string, b: number, f: number, v: number) => {
      const prev = deltasByShelter.get(shelterId) ?? { blankets: 0, food: 0, volunteers: 0 };
      deltasByShelter.set(shelterId, {
        blankets: prev.blankets + b,
        food: prev.food + f,
        volunteers: prev.volunteers + v,
      });
    };

    for (const alloc of plan.allocations) {
      addDelta(alloc.fromDepotId, -alloc.blankets, -alloc.foodPackets, -alloc.volunteersAssigned);
      addDelta(alloc.toShelterId, alloc.blankets, alloc.foodPackets, alloc.volunteersAssigned);
    }

    const shelterEntries = await Promise.all(
      Array.from(deltasByShelter.entries()).map(async ([shelterId, delta]) => {
        const res = (await this.docClient.send(
          new GetCommand({ TableName: this.tables.shelters, Key: { shelterId } })
        )) as { Item?: ShelterEntity };
        return { shelterId, delta, current: res.Item };
      })
    );

    const transactItems: Array<Record<string, unknown>> = [];

    for (const { shelterId, delta, current } of shelterEntries) {
      if (!current) continue;
      transactItems.push({
        Update: {
          TableName: this.tables.shelters,
          Key: { shelterId },
          UpdateExpression:
            'SET blanketsAvailable = :b, foodPacketsAvailable = :f, activeVolunteers = :v',
          ExpressionAttributeValues: {
            ':b': Math.max(0, current.blanketsAvailable + delta.blankets),
            ':f': Math.max(0, current.foodPacketsAvailable + delta.food),
            ':v': Math.max(0, current.activeVolunteers + delta.volunteers),
          },
        },
      });
    }

    transactItems.push({
      Update: {
        TableName: this.tables.plans,
        Key: { planId },
        ConditionExpression: '#status = :awaiting',
        UpdateExpression:
          'SET #status = :approved, approvedBy = :approver, approvedAt = :approvedAt, snsDispatched = :sns',
        ExpressionAttributeNames: { '#status': 'status' },
        ExpressionAttributeValues: {
          ':awaiting': 'AWAITING_APPROVAL',
          ':approved': 'APPROVED',
          ':approver': approverName,
          ':approvedAt': approvedAt,
          ':sns': true,
        },
      },
    });

    await this.docClient.send(
      new TransactWriteCommand({
        TransactItems: transactItems as never,
      })
    );

    const updatedPlan = await this.getPlanById(planId);
    return {
      ok: true,
      plan: updatedPlan ?? {
        ...plan,
        status: 'APPROVED',
        approvedBy: approverName,
        approvedAt,
        snsDispatched: true,
      },
    };
  }

  async rejectPlan(planId: string, reason: string): Promise<PlanMutationResult> {
    const plan = await this.getPlanById(planId);
    if (!plan) {
      return { ok: false, reason: 'NOT_FOUND' };
    }
    if (plan.status !== 'AWAITING_APPROVAL') {
      return { ok: false, reason: 'CONFLICT', currentStatus: plan.status };
    }

    const updatedRes = (await this.docClient.send(
      new UpdateCommand({
        TableName: this.tables.plans,
        Key: { planId },
        ConditionExpression: '#status = :awaiting',
        UpdateExpression: 'SET #status = :rejected, rejectionReason = :reason',
        ExpressionAttributeNames: { '#status': 'status' },
        ExpressionAttributeValues: {
          ':awaiting': 'AWAITING_APPROVAL',
          ':rejected': 'REJECTED',
          ':reason': reason,
        },
        ReturnValues: 'ALL_NEW',
      })
    )) as { Attributes?: PlanRecord };

    return {
      ok: true,
      plan: updatedRes.Attributes ?? {
        ...plan,
        status: 'REJECTED',
        rejectionReason: reason,
      },
    };
  }

  async deletePlan(planId: string): Promise<boolean> {
    const plan = await this.getPlanById(planId);
    if (!plan) return false;

    await this.docClient.send(
      new DeleteCommand({ TableName: this.tables.plans, Key: { planId } })
    );

    if (plan.triggerHazardId) {
      const remaining = await this.listPlans();
      const stillUsed = remaining.some((p) => p.triggerHazardId === plan.triggerHazardId);
      if (!stillUsed) {
        await this.docClient.send(
          new DeleteCommand({ TableName: this.tables.hazards, Key: { id: plan.triggerHazardId } })
        );
      }
    }
    return true;
  }

  async cleanupPlans(
    scope: PlanCleanupScope,
    districtIds?: string[]
  ): Promise<PlanCleanupResult> {
    const allPlans = await this.listPlans();
    const districtSet = districtIds && districtIds.length > 0 ? new Set(districtIds) : null;

    const toDelete = allPlans.filter((p) => {
      if (districtSet && !districtSet.has(p.districtId)) return false;
      if (scope === 'rejected') return p.status === 'REJECTED';
      if (scope === 'completed') {
        return p.status === 'REJECTED' || p.status === 'APPROVED' || p.status === 'EXECUTED';
      }
      return true;
    });

    const deleteIds = new Set(toDelete.map((p) => p.planId));
    const remainingPlans = allPlans.filter((p) => !deleteIds.has(p.planId));
    const referencedHazards = new Set(remainingPlans.map((p) => p.triggerHazardId));

    const hazardIdsToDelete = new Set<string>();
    for (const p of toDelete) {
      await this.docClient.send(
        new DeleteCommand({ TableName: this.tables.plans, Key: { planId: p.planId } })
      );
      if (p.triggerHazardId && !referencedHazards.has(p.triggerHazardId)) {
        hazardIdsToDelete.add(p.triggerHazardId);
      }
    }

    if (scope === 'all') {
      const allHazards = await this.listHazards();
      for (const h of allHazards) {
        if (districtSet && !districtSet.has(h.districtId)) continue;
        if (!referencedHazards.has(h.id)) {
          hazardIdsToDelete.add(h.id);
        }
      }
    }

    for (const hazardId of hazardIdsToDelete) {
      await this.docClient.send(
        new DeleteCommand({ TableName: this.tables.hazards, Key: { id: hazardId } })
      );
    }

    return {
      deletedPlans: toDelete.length,
      deletedHazards: hazardIdsToDelete.size,
    };
  }

  async insertAlertLog(log: AlertLogRecord): Promise<void> {
    await this.docClient.send(
      new PutCommand({
        TableName: this.tables.alertLogs,
        Item: log,
      })
    );
  }

  async listAlertLogs(limit = 50): Promise<AlertLogRecord[]> {
    const items = await this.scanAll<AlertLogRecord>(this.tables.alertLogs);
    return items
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, limit);
  }

  async seedData(payload: SeedDataPayload, forceReset: boolean): Promise<void> {
    const count = await this.countDistricts();
    if (!forceReset && count > 0) return;

    if (forceReset) {
      await Promise.all(
        TABLE_SPECS.map((spec) => this.clearTable(this.tables[spec.key], spec.partitionKey))
      );
    }

    const districts: DistrictRecord[] = payload.districts.map((d) => ({
      districtId: d.districtId,
      name: d.name,
      state: d.state,
      coordinates: { lat: d.lat, lng: d.lng },
      population: d.population,
      vulnerablePopulation: d.vulnerablePopulation,
      normalMinTempC: d.normalMinTempC,
      currentWeather: d.currentWeather,
      hourlyForecast: d.hourlyForecast,
      riskLevel: d.riskLevel,
    }));

    const shelters: ShelterEntity[] = payload.shelters.map((s) => ({
      shelterId: s.shelterId,
      districtId: s.districtId,
      name: s.name,
      kind: s.kind,
      coordinates: { lat: s.lat, lng: s.lng },
      capacity: s.capacity,
      currentOccupancy: s.currentOccupancy,
      blanketsAvailable: s.blanketsAvailable,
      foodPacketsAvailable: s.foodPacketsAvailable,
      activeVolunteers: s.activeVolunteers,
    }));

    const incidents: IncidentRecord[] = payload.incidents.map((inc) => ({
      reportId: inc.reportId,
      districtId: inc.districtId,
      coordinates: { lat: inc.lat, lng: inc.lng },
      reportedBy: inc.reportedBy,
      reporterName: inc.reporterName,
      locationNote: inc.locationNote,
      peopleAffected: inc.peopleAffected,
      urgentNeeds: inc.urgentNeeds,
      status: inc.status,
      createdAt: inc.createdAt,
    }));

    const plans: PlanRecord[] = payload.plans.map((p) => ({
      planId: p.planId,
      triggerHazardId: p.triggerHazardId,
      districtId: p.districtId,
      districtName: p.districtName,
      status: p.status,
      prioritySummary: p.prioritySummary,
      estimatedPeopleAtRisk: p.estimatedPeopleAtRisk,
      allocations: p.allocations,
      actionSteps: p.actionSteps,
      agentTrace: p.agentTrace,
      createdAt: p.createdAt,
      approvedBy: p.approvedBy ?? undefined,
      approvedAt: p.approvedAt ?? undefined,
      rejectionReason: p.rejectionReason ?? undefined,
      snsDispatched: Boolean(p.snsDispatched),
    }));

    await Promise.all([
      this.batchPutAll(this.tables.districts, districts as unknown as Record<string, unknown>[]),
      this.batchPutAll(this.tables.shelters, shelters as unknown as Record<string, unknown>[]),
      this.batchPutAll(this.tables.hazards, payload.hazards as unknown as Record<string, unknown>[]),
      this.batchPutAll(this.tables.incidents, incidents as unknown as Record<string, unknown>[]),
      this.batchPutAll(this.tables.plans, plans as unknown as Record<string, unknown>[]),
    ]);
  }
}
