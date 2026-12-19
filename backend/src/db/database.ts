import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { env } from '../config/env.js';
import type { IncidentStatus, SeverityLevel } from '../schemas/winterops.js';
import type { AllocationItem } from '../services/allocationSolver.js';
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
import { DynamoRepository } from './dynamoRepository.js';
import { setRepository } from './repository.js';

function mapDistrictRow(row: Record<string, unknown>): DistrictRecord {
  return {
    districtId: row.district_id as string,
    name: row.name as string,
    state: row.state as string,
    coordinates: { lat: row.lat as number, lng: row.lng as number },
    population: row.population as number,
    vulnerablePopulation: row.vulnerable_population as number,
    normalMinTempC: row.normal_min_temp_c as number,
    currentWeather: JSON.parse(row.current_weather_json as string) as CurrentWeatherData,
    hourlyForecast: JSON.parse(row.hourly_forecast_json as string) as HourlyForecastItem[],
    riskLevel: row.risk_level as SeverityLevel,
  };
}

function mapShelterRow(row: Record<string, unknown>): ShelterEntity {
  return {
    shelterId: row.shelter_id as string,
    districtId: row.district_id as string,
    name: row.name as string,
    kind: row.kind as 'shelter' | 'depot',
    coordinates: { lat: row.lat as number, lng: row.lng as number },
    capacity: row.capacity as number,
    currentOccupancy: row.current_occupancy as number,
    blanketsAvailable: row.blankets_available as number,
    foodPacketsAvailable: row.food_packets_available as number,
    activeVolunteers: row.active_volunteers as number,
  };
}

function mapHazardRow(row: Record<string, unknown>): HazardRecord {
  return {
    id: row.id as string,
    districtId: row.district_id as string,
    districtName: row.district_name as string,
    hazardType: row.hazard_type as string,
    severity: row.severity as string,
    temperatureC: row.temperature_c as number,
    windSpeedKmh: row.wind_speed_kmh as number,
    visibilityMeters: row.visibility_meters as number,
    summary: row.summary as string,
    detectedAt: row.detected_at as string,
  };
}

function mapIncidentRow(row: Record<string, unknown>): IncidentRecord {
  return {
    reportId: row.report_id as string,
    districtId: row.district_id as string,
    coordinates: { lat: row.lat as number, lng: row.lng as number },
    reportedBy: row.reported_by as string,
    reporterName: row.reporter_name as string,
    locationNote: row.location_note as string,
    peopleAffected: row.people_affected as number,
    urgentNeeds: JSON.parse(row.urgent_needs_json as string) as string[],
    status: row.status as string,
    createdAt: row.created_at as string,
  };
}

function mapPlanRow(row: Record<string, unknown>): PlanRecord {
  return {
    planId: row.plan_id as string,
    triggerHazardId: row.trigger_hazard_id as string,
    districtId: row.district_id as string,
    districtName: row.district_name as string,
    status: row.status as string,
    prioritySummary: row.priority_summary as string,
    estimatedPeopleAtRisk: row.estimated_people_at_risk as number,
    allocations: JSON.parse(row.allocations_json as string) as AllocationItem[],
    actionSteps: JSON.parse(row.action_steps_json as string),
    agentTrace: JSON.parse(row.agent_trace_json as string),
    createdAt: row.created_at as string,
    approvedBy: (row.approved_by as string | null) ?? undefined,
    approvedAt: (row.approved_at as string | null) ?? undefined,
    rejectionReason: (row.rejection_reason as string | null) ?? undefined,
    snsDispatched: Boolean(row.sns_dispatched),
    supervisorReport: row.supervisor_report_json
      ? JSON.parse(row.supervisor_report_json as string)
      : undefined,
  };
}

export class SqliteRepository implements WinterOpsRepository {
  readonly providerLabel = 'sqlite (node:sqlite)';
  private db: DatabaseSync | null = null;

  private getDb(): DatabaseSync {
    if (!this.db) {
      throw new Error('SqliteRepository has not been initialized. Call init() first.');
    }
    return this.db;
  }

  private runTransaction<T>(fn: () => T): T {
    const conn = this.getDb();
    conn.exec('BEGIN');
    try {
      const result = fn();
      conn.exec('COMMIT');
      return result;
    } catch (err) {
      conn.exec('ROLLBACK');
      throw err;
    }
  }

  async init(): Promise<void> {
    if (!this.db) {
      const configuredPath = process.env.DB_PATH ?? env.DB_PATH;
      const resolvedDbPath = path.resolve(process.cwd(), configuredPath);
      fs.mkdirSync(path.dirname(resolvedDbPath), { recursive: true });
      this.db = new DatabaseSync(resolvedDbPath);
      this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
    }

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS districts (
        district_id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        state TEXT NOT NULL,
        lat REAL NOT NULL,
        lng REAL NOT NULL,
        population INTEGER NOT NULL,
        vulnerable_population INTEGER NOT NULL,
        normal_min_temp_c REAL NOT NULL,
        current_weather_json TEXT NOT NULL,
        hourly_forecast_json TEXT NOT NULL,
        risk_level TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS shelters (
        shelter_id TEXT PRIMARY KEY,
        district_id TEXT NOT NULL,
        name TEXT NOT NULL,
        kind TEXT NOT NULL CHECK(kind IN ('shelter', 'depot')),
        lat REAL NOT NULL,
        lng REAL NOT NULL,
        capacity INTEGER NOT NULL,
        current_occupancy INTEGER NOT NULL,
        blankets_available INTEGER NOT NULL,
        food_packets_available INTEGER NOT NULL,
        active_volunteers INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS hazards (
        id TEXT PRIMARY KEY,
        district_id TEXT NOT NULL,
        district_name TEXT NOT NULL,
        hazard_type TEXT NOT NULL,
        severity TEXT NOT NULL,
        temperature_c REAL NOT NULL,
        wind_speed_kmh REAL NOT NULL,
        visibility_meters INTEGER NOT NULL,
        summary TEXT NOT NULL,
        detected_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS incidents (
        report_id TEXT PRIMARY KEY,
        district_id TEXT NOT NULL,
        lat REAL NOT NULL,
        lng REAL NOT NULL,
        reported_by TEXT NOT NULL,
        reporter_name TEXT NOT NULL,
        location_note TEXT NOT NULL,
        people_affected INTEGER NOT NULL,
        urgent_needs_json TEXT NOT NULL,
        status TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS plans (
        plan_id TEXT PRIMARY KEY,
        trigger_hazard_id TEXT NOT NULL,
        district_id TEXT NOT NULL,
        district_name TEXT NOT NULL,
        status TEXT NOT NULL,
        priority_summary TEXT NOT NULL,
        estimated_people_at_risk INTEGER NOT NULL,
        allocations_json TEXT NOT NULL,
        action_steps_json TEXT NOT NULL,
        agent_trace_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        approved_by TEXT,
        approved_at TEXT,
        rejection_reason TEXT,
        sns_dispatched INTEGER DEFAULT 0,
        supervisor_report_json TEXT
      );

      CREATE TABLE IF NOT EXISTS alert_logs (
        alert_id TEXT PRIMARY KEY,
        plan_id TEXT NOT NULL,
        channel TEXT NOT NULL,
        recipient TEXT NOT NULL,
        message TEXT NOT NULL,
        status TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
    `);

    const planCols = this.db.prepare('PRAGMA table_info(plans)').all() as Array<{ name: string }>;
    if (!planCols.some((c) => c.name === 'supervisor_report_json')) {
      this.db.exec('ALTER TABLE plans ADD COLUMN supervisor_report_json TEXT');
    }
  }

  async close(): Promise<void> {
    if (this.db) {
      this.db.close();
      this.db = null;
    }
  }

  async countDistricts(): Promise<number> {
    const row = this.getDb().prepare('SELECT COUNT(*) as c FROM districts').get() as { c: number };
    return row.c;
  }

  async listDistricts(): Promise<DistrictRecord[]> {
    const rows = this.getDb()
      .prepare('SELECT * FROM districts ORDER BY name ASC')
      .all() as Record<string, unknown>[];
    return rows.map(mapDistrictRow);
  }

  async listDistrictsByState(stateName: string): Promise<DistrictRecord[]> {
    const rows = this.getDb()
      .prepare('SELECT * FROM districts WHERE LOWER(state) = LOWER(?) ORDER BY name ASC')
      .all(stateName) as Record<string, unknown>[];
    return rows.map(mapDistrictRow);
  }

  async getDistrictById(districtId: string): Promise<DistrictRecord | null> {
    const row = this.getDb()
      .prepare('SELECT * FROM districts WHERE district_id = ?')
      .get(districtId) as Record<string, unknown> | undefined;
    return row ? mapDistrictRow(row) : null;
  }

  async upsertDistrict(district: DistrictRecord): Promise<void> {
    this.getDb()
      .prepare(
        `INSERT INTO districts (district_id, name, state, lat, lng, population, vulnerable_population, normal_min_temp_c, current_weather_json, hourly_forecast_json, risk_level)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(district_id) DO UPDATE SET
           name = excluded.name,
           state = excluded.state,
           lat = excluded.lat,
           lng = excluded.lng,
           population = excluded.population,
           vulnerable_population = excluded.vulnerable_population,
           normal_min_temp_c = excluded.normal_min_temp_c,
           current_weather_json = excluded.current_weather_json,
           hourly_forecast_json = excluded.hourly_forecast_json,
           risk_level = excluded.risk_level`
      )
      .run(
        district.districtId,
        district.name,
        district.state,
        district.coordinates.lat,
        district.coordinates.lng,
        district.population,
        district.vulnerablePopulation,
        district.normalMinTempC,
        JSON.stringify(district.currentWeather),
        JSON.stringify(district.hourlyForecast),
        district.riskLevel
      );
  }

  async updateDistrictWeather(
    districtId: string,
    currentWeather: CurrentWeatherData,
    hourlyForecast: HourlyForecastItem[],
    riskLevel: SeverityLevel | string
  ): Promise<void> {
    this.getDb()
      .prepare(
        `UPDATE districts
         SET current_weather_json = ?, hourly_forecast_json = ?, risk_level = ?
         WHERE district_id = ?`
      )
      .run(
        JSON.stringify(currentWeather),
        JSON.stringify(hourlyForecast),
        riskLevel,
        districtId
      );
  }

  async listShelters(): Promise<ShelterEntity[]> {
    const rows = this.getDb()
      .prepare('SELECT * FROM shelters ORDER BY kind ASC, name ASC')
      .all() as Record<string, unknown>[];
    return rows.map(mapShelterRow);
  }

  async upsertShelter(shelter: ShelterEntity): Promise<void> {
    this.getDb()
      .prepare(
        `INSERT INTO shelters (shelter_id, district_id, name, kind, lat, lng, capacity, current_occupancy, blankets_available, food_packets_available, active_volunteers)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(shelter_id) DO NOTHING`
      )
      .run(
        shelter.shelterId,
        shelter.districtId,
        shelter.name,
        shelter.kind,
        shelter.coordinates.lat,
        shelter.coordinates.lng,
        shelter.capacity,
        shelter.currentOccupancy,
        shelter.blanketsAvailable,
        shelter.foodPacketsAvailable,
        shelter.activeVolunteers
      );
  }

  async adjustShelterStock(input: StockAdjustInput): Promise<ShelterEntity | null> {
    const conn = this.getDb();
    const existing = conn
      .prepare('SELECT * FROM shelters WHERE shelter_id = ?')
      .get(input.shelterId) as Record<string, unknown> | undefined;

    if (!existing) return null;

    const nextBlankets = Math.max(0, (existing.blankets_available as number) + input.blanketsDelta);
    const nextFood = Math.max(0, (existing.food_packets_available as number) + input.foodDelta);
    const capacity = existing.capacity as number;
    const nextOccupancy = Math.min(
      capacity,
      Math.max(0, (existing.current_occupancy as number) + input.occupancyDelta)
    );
    const nextVolunteers = Math.max(0, (existing.active_volunteers as number) + input.volunteersDelta);

    conn
      .prepare(
        `UPDATE shelters
         SET blankets_available = ?, food_packets_available = ?, current_occupancy = ?, active_volunteers = ?
         WHERE shelter_id = ?`
      )
      .run(nextBlankets, nextFood, nextOccupancy, nextVolunteers, input.shelterId);

    const updated = conn
      .prepare('SELECT * FROM shelters WHERE shelter_id = ?')
      .get(input.shelterId) as Record<string, unknown>;
    return mapShelterRow(updated);
  }

  async listHazards(): Promise<HazardRecord[]> {
    const rows = this.getDb()
      .prepare('SELECT * FROM hazards ORDER BY detected_at DESC')
      .all() as Record<string, unknown>[];
    return rows.map(mapHazardRow);
  }

  async listIncidents(): Promise<IncidentRecord[]> {
    const rows = this.getDb()
      .prepare('SELECT * FROM incidents ORDER BY created_at DESC')
      .all() as Record<string, unknown>[];
    return rows.map(mapIncidentRow);
  }

  async getOpenIncidentPeopleSum(districtId: string): Promise<number> {
    const row = this.getDb()
      .prepare(
        `SELECT COALESCE(SUM(people_affected), 0) as total
         FROM incidents WHERE district_id = ? AND status != 'resolved'`
      )
      .get(districtId) as { total: number };
    return row.total ?? 0;
  }

  async createIncident(incident: IncidentRecord): Promise<IncidentRecord> {
    this.getDb()
      .prepare(
        `INSERT INTO incidents (report_id, district_id, lat, lng, reported_by, reporter_name, location_note, people_affected, urgent_needs_json, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        incident.reportId,
        incident.districtId,
        incident.coordinates.lat,
        incident.coordinates.lng,
        incident.reportedBy,
        incident.reporterName,
        incident.locationNote,
        incident.peopleAffected,
        JSON.stringify(incident.urgentNeeds),
        incident.status,
        incident.createdAt
      );

    const created = this.getDb()
      .prepare('SELECT * FROM incidents WHERE report_id = ?')
      .get(incident.reportId) as Record<string, unknown>;
    return mapIncidentRow(created);
  }

  async updateIncidentStatus(
    reportId: string,
    status: IncidentStatus
  ): Promise<IncidentRecord | null> {
    const conn = this.getDb();
    const existing = conn
      .prepare('SELECT * FROM incidents WHERE report_id = ?')
      .get(reportId) as Record<string, unknown> | undefined;
    if (!existing) return null;

    conn.prepare('UPDATE incidents SET status = ? WHERE report_id = ?').run(status, reportId);
    const updated = conn
      .prepare('SELECT * FROM incidents WHERE report_id = ?')
      .get(reportId) as Record<string, unknown>;
    return mapIncidentRow(updated);
  }

  async listPlans(): Promise<PlanRecord[]> {
    const rows = this.getDb()
      .prepare('SELECT * FROM plans ORDER BY created_at DESC')
      .all() as Record<string, unknown>[];
    return rows.map(mapPlanRow);
  }

  async getPlanById(planId: string): Promise<PlanRecord | null> {
    const row = this.getDb()
      .prepare('SELECT * FROM plans WHERE plan_id = ?')
      .get(planId) as Record<string, unknown> | undefined;
    return row ? mapPlanRow(row) : null;
  }

  async getLatestSupervisedPlan(): Promise<PlanRecord | null> {
    const row = this.getDb()
      .prepare(
        'SELECT * FROM plans WHERE supervisor_report_json IS NOT NULL ORDER BY created_at DESC LIMIT 1'
      )
      .get() as Record<string, unknown> | undefined;
    return row ? mapPlanRow(row) : null;
  }

  private deletePlansAndOrphanHazards(
    planRows: Array<{ plan_id: string; trigger_hazard_id: string }>
  ): PlanCleanupResult {
    if (planRows.length === 0) {
      return { deletedPlans: 0, deletedHazards: 0 };
    }

    const conn = this.getDb();
    const deletePlanStmt = conn.prepare('DELETE FROM plans WHERE plan_id = ?');
    const countPlanRefStmt = conn.prepare(
      'SELECT COUNT(*) as c FROM plans WHERE trigger_hazard_id = ?'
    );
    const deleteHazardStmt = conn.prepare('DELETE FROM hazards WHERE id = ?');

    const candidateHazardIds = new Set<string>();
    for (const row of planRows) {
      deletePlanStmt.run(row.plan_id);
      if (row.trigger_hazard_id) {
        candidateHazardIds.add(row.trigger_hazard_id);
      }
    }

    let deletedHazards = 0;
    for (const hazardId of candidateHazardIds) {
      const ref = countPlanRefStmt.get(hazardId) as { c: number };
      if (ref.c === 0) {
        const res = deleteHazardStmt.run(hazardId);
        deletedHazards += Number(res.changes ?? 0);
      }
    }

    return { deletedPlans: planRows.length, deletedHazards };
  }

  async saveSimulationResult(input: SaveSimulationInput): Promise<void> {
    const conn = this.getDb();
    this.runTransaction(() => {
      // Replace any previous unapproved simulation for the same district so repeated clicks don't pile up
      const stalePending = conn
        .prepare(
          `SELECT plan_id, trigger_hazard_id FROM plans WHERE district_id = ? AND status = 'AWAITING_APPROVAL'`
        )
        .all(input.districtId) as Array<{ plan_id: string; trigger_hazard_id: string }>;
      this.deletePlansAndOrphanHazards(stalePending);

      conn
        .prepare(
          `UPDATE districts SET current_weather_json = ?, risk_level = ? WHERE district_id = ?`
        )
        .run(JSON.stringify(input.currentWeather), input.riskLevel, input.districtId);

      conn
        .prepare(
          `INSERT INTO hazards (id, district_id, district_name, hazard_type, severity, temperature_c, wind_speed_kmh, visibility_meters, summary, detected_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          input.hazard.id,
          input.hazard.districtId,
          input.hazard.districtName,
          input.hazard.hazardType,
          input.hazard.severity,
          input.hazard.temperatureC,
          input.hazard.windSpeedKmh,
          input.hazard.visibilityMeters,
          input.hazard.summary,
          input.hazard.detectedAt
        );

      conn
        .prepare(
          `INSERT INTO plans (plan_id, trigger_hazard_id, district_id, district_name, status, priority_summary, estimated_people_at_risk, allocations_json, action_steps_json, agent_trace_json, created_at, supervisor_report_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          input.plan.planId,
          input.plan.triggerHazardId,
          input.plan.districtId,
          input.plan.districtName,
          input.plan.status,
          input.plan.prioritySummary,
          input.plan.estimatedPeopleAtRisk,
          JSON.stringify(input.plan.allocations),
          JSON.stringify(input.plan.actionSteps),
          JSON.stringify(input.plan.agentTrace),
          input.plan.createdAt,
          input.plan.supervisorReport ? JSON.stringify(input.plan.supervisorReport) : null
        );
    });
  }

  async saveStateSimulationResult(input: SaveStateSimulationInput): Promise<void> {
    const conn = this.getDb();
    this.runTransaction(() => {
      // Replace any previous unapproved plans for this state's districts so repeated clicks don't pile up
      const stateDistrictIds = input.districtUpdates.map((d) => d.districtId);
      if (stateDistrictIds.length > 0) {
        const placeholders = stateDistrictIds.map(() => '?').join(', ');
        const stalePending = conn
          .prepare(
            `SELECT plan_id, trigger_hazard_id FROM plans
             WHERE status = 'AWAITING_APPROVAL' AND district_id IN (${placeholders})`
          )
          .all(...stateDistrictIds) as Array<{ plan_id: string; trigger_hazard_id: string }>;
        this.deletePlansAndOrphanHazards(stalePending);
      }

      const updateDistrict = conn.prepare(
        `UPDATE districts SET current_weather_json = ?, risk_level = ? WHERE district_id = ?`
      );
      const updateDistrictWithForecast = conn.prepare(
        `UPDATE districts SET current_weather_json = ?, hourly_forecast_json = ?, risk_level = ? WHERE district_id = ?`
      );

      for (const d of input.districtUpdates) {
        if (d.hourlyForecast) {
          updateDistrictWithForecast.run(
            JSON.stringify(d.currentWeather),
            JSON.stringify(d.hourlyForecast),
            d.riskLevel,
            d.districtId
          );
        } else {
          updateDistrict.run(JSON.stringify(d.currentWeather), d.riskLevel, d.districtId);
        }
      }

      const insertHazard = conn.prepare(
        `INSERT INTO hazards (id, district_id, district_name, hazard_type, severity, temperature_c, wind_speed_kmh, visibility_meters, summary, detected_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const h of input.hazards) {
        insertHazard.run(
          h.id,
          h.districtId,
          h.districtName,
          h.hazardType,
          h.severity,
          h.temperatureC,
          h.windSpeedKmh,
          h.visibilityMeters,
          h.summary,
          h.detectedAt
        );
      }

      conn
        .prepare(
          `INSERT INTO plans (plan_id, trigger_hazard_id, district_id, district_name, status, priority_summary, estimated_people_at_risk, allocations_json, action_steps_json, agent_trace_json, created_at, supervisor_report_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          input.plan.planId,
          input.plan.triggerHazardId,
          input.plan.districtId,
          input.plan.districtName,
          input.plan.status,
          input.plan.prioritySummary,
          input.plan.estimatedPeopleAtRisk,
          JSON.stringify(input.plan.allocations),
          JSON.stringify(input.plan.actionSteps),
          JSON.stringify(input.plan.agentTrace),
          input.plan.createdAt,
          input.plan.supervisorReport ? JSON.stringify(input.plan.supervisorReport) : null
        );
    });
  }

  async approvePlanAndTransferStock(
    planId: string,
    approverName: string,
    approvedAt: string
  ): Promise<PlanMutationResult> {
    const conn = this.getDb();
    const planRow = conn
      .prepare('SELECT * FROM plans WHERE plan_id = ?')
      .get(planId) as Record<string, unknown> | undefined;

    if (!planRow) {
      return { ok: false, reason: 'NOT_FOUND' };
    }
    if (planRow.status !== 'AWAITING_APPROVAL') {
      return { ok: false, reason: 'CONFLICT', currentStatus: planRow.status as string };
    }

    const allocations = JSON.parse(planRow.allocations_json as string) as AllocationItem[];

    this.runTransaction(() => {
      for (const alloc of allocations) {
        conn
          .prepare(
            `UPDATE shelters
             SET blankets_available = MAX(0, blankets_available - ?),
                 food_packets_available = MAX(0, food_packets_available - ?),
                 active_volunteers = MAX(0, active_volunteers - ?)
             WHERE shelter_id = ?`
          )
          .run(alloc.blankets, alloc.foodPackets, alloc.volunteersAssigned, alloc.fromDepotId);

        conn
          .prepare(
            `UPDATE shelters
             SET blankets_available = blankets_available + ?,
                 food_packets_available = food_packets_available + ?,
                 active_volunteers = active_volunteers + ?
             WHERE shelter_id = ?`
          )
          .run(alloc.blankets, alloc.foodPackets, alloc.volunteersAssigned, alloc.toShelterId);
      }

      conn
        .prepare(
          `UPDATE plans
           SET status = 'APPROVED', approved_by = ?, approved_at = ?, sns_dispatched = 1
           WHERE plan_id = ?`
        )
        .run(approverName, approvedAt, planId);
    });

    const updated = conn
      .prepare('SELECT * FROM plans WHERE plan_id = ?')
      .get(planId) as Record<string, unknown>;
    return { ok: true, plan: mapPlanRow(updated) };
  }

  async rejectPlan(planId: string, reason: string): Promise<PlanMutationResult> {
    const conn = this.getDb();
    const planRow = conn
      .prepare('SELECT * FROM plans WHERE plan_id = ?')
      .get(planId) as Record<string, unknown> | undefined;

    if (!planRow) {
      return { ok: false, reason: 'NOT_FOUND' };
    }
    if (planRow.status !== 'AWAITING_APPROVAL') {
      return { ok: false, reason: 'CONFLICT', currentStatus: planRow.status as string };
    }

    conn
      .prepare(`UPDATE plans SET status = 'REJECTED', rejection_reason = ? WHERE plan_id = ?`)
      .run(reason, planId);

    const updated = conn
      .prepare('SELECT * FROM plans WHERE plan_id = ?')
      .get(planId) as Record<string, unknown>;
    return { ok: true, plan: mapPlanRow(updated) };
  }

  async deletePlan(planId: string): Promise<boolean> {
    const conn = this.getDb();
    return this.runTransaction(() => {
      const row = conn
        .prepare('SELECT plan_id, trigger_hazard_id FROM plans WHERE plan_id = ?')
        .get(planId) as { plan_id: string; trigger_hazard_id: string } | undefined;
      if (!row) return false;
      this.deletePlansAndOrphanHazards([row]);
      return true;
    });
  }

  async cleanupPlans(
    scope: PlanCleanupScope,
    districtIds?: string[]
  ): Promise<PlanCleanupResult> {
    const conn = this.getDb();
    return this.runTransaction(() => {
      const conditions: string[] = [];
      const params: string[] = [];

      if (scope === 'rejected') {
        conditions.push(`status = 'REJECTED'`);
      } else if (scope === 'completed') {
        conditions.push(`status IN ('REJECTED', 'APPROVED', 'EXECUTED')`);
      }

      if (districtIds && districtIds.length > 0) {
        const placeholders = districtIds.map(() => '?').join(', ');
        conditions.push(`district_id IN (${placeholders})`);
        params.push(...districtIds);
      }

      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const rows = conn
        .prepare(`SELECT plan_id, trigger_hazard_id FROM plans ${whereClause}`)
        .all(...params) as Array<{ plan_id: string; trigger_hazard_id: string }>;

      const result = this.deletePlansAndOrphanHazards(rows);

      if (scope === 'all') {
        const hazardWhere =
          districtIds && districtIds.length > 0
            ? `WHERE district_id IN (${districtIds.map(() => '?').join(', ')}) AND id NOT IN (SELECT trigger_hazard_id FROM plans)`
            : `WHERE id NOT IN (SELECT trigger_hazard_id FROM plans)`;
        const hazardRes = conn
          .prepare(`DELETE FROM hazards ${hazardWhere}`)
          .run(...(districtIds && districtIds.length > 0 ? districtIds : []));
        result.deletedHazards += Number(hazardRes.changes ?? 0);
      }

      return result;
    });
  }

  async insertAlertLog(log: AlertLogRecord): Promise<void> {
    this.getDb()
      .prepare(
        `INSERT INTO alert_logs (alert_id, plan_id, channel, recipient, message, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        log.alert_id,
        log.plan_id,
        log.channel,
        log.recipient,
        log.message,
        log.status,
        log.created_at
      );
  }

  async listAlertLogs(limit = 50): Promise<AlertLogRecord[]> {
    return this.getDb()
      .prepare('SELECT * FROM alert_logs ORDER BY created_at DESC LIMIT ?')
      .all(limit) as unknown as AlertLogRecord[];
  }

  async seedData(payload: SeedDataPayload, forceReset: boolean): Promise<void> {
    const count = await this.countDistricts();
    if (!forceReset && count > 0) return;

    const conn = this.getDb();
    this.runTransaction(() => {
      if (forceReset) {
        conn.exec(
          'DELETE FROM alert_logs; DELETE FROM plans; DELETE FROM incidents; DELETE FROM hazards; DELETE FROM shelters; DELETE FROM districts;'
        );
      }

      const insertDistrict = conn.prepare(`
        INSERT INTO districts (district_id, name, state, lat, lng, population, vulnerable_population, normal_min_temp_c, current_weather_json, hourly_forecast_json, risk_level)
        VALUES (@districtId, @name, @state, @lat, @lng, @population, @vulnerablePopulation, @normalMinTempC, @currentWeatherJson, @hourlyForecastJson, @riskLevel)
      `);
      for (const d of payload.districts) {
        insertDistrict.run({
          districtId: d.districtId,
          name: d.name,
          state: d.state,
          lat: d.lat,
          lng: d.lng,
          population: d.population,
          vulnerablePopulation: d.vulnerablePopulation,
          normalMinTempC: d.normalMinTempC,
          currentWeatherJson: JSON.stringify(d.currentWeather),
          hourlyForecastJson: JSON.stringify(d.hourlyForecast),
          riskLevel: d.riskLevel,
        });
      }

      const insertShelter = conn.prepare(`
        INSERT INTO shelters (shelter_id, district_id, name, kind, lat, lng, capacity, current_occupancy, blankets_available, food_packets_available, active_volunteers)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const s of payload.shelters) {
        insertShelter.run(
          s.shelterId,
          s.districtId,
          s.name,
          s.kind,
          s.lat,
          s.lng,
          s.capacity,
          s.currentOccupancy,
          s.blanketsAvailable,
          s.foodPacketsAvailable,
          s.activeVolunteers
        );
      }

      const insertHazard = conn.prepare(`
        INSERT INTO hazards (id, district_id, district_name, hazard_type, severity, temperature_c, wind_speed_kmh, visibility_meters, summary, detected_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const h of payload.hazards) {
        insertHazard.run(
          h.id,
          h.districtId,
          h.districtName,
          h.hazardType,
          h.severity,
          h.temperatureC,
          h.windSpeedKmh,
          h.visibilityMeters,
          h.summary,
          h.detectedAt
        );
      }

      const insertIncident = conn.prepare(`
        INSERT INTO incidents (report_id, district_id, lat, lng, reported_by, reporter_name, location_note, people_affected, urgent_needs_json, status, created_at)
        VALUES (@reportId, @districtId, @lat, @lng, @reportedBy, @reporterName, @locationNote, @peopleAffected, @urgentNeedsJson, @status, @createdAt)
      `);
      for (const inc of payload.incidents) {
        insertIncident.run({
          reportId: inc.reportId,
          districtId: inc.districtId,
          lat: inc.lat,
          lng: inc.lng,
          reportedBy: inc.reportedBy,
          reporterName: inc.reporterName,
          locationNote: inc.locationNote,
          peopleAffected: inc.peopleAffected,
          urgentNeedsJson: JSON.stringify(inc.urgentNeeds),
          status: inc.status,
          createdAt: inc.createdAt,
        });
      }

      const insertPlan = conn.prepare(`
        INSERT INTO plans (plan_id, trigger_hazard_id, district_id, district_name, status, priority_summary, estimated_people_at_risk, allocations_json, action_steps_json, agent_trace_json, created_at, approved_by, approved_at, rejection_reason, sns_dispatched)
        VALUES (@planId, @triggerHazardId, @districtId, @districtName, @status, @prioritySummary, @estimatedPeopleAtRisk, @allocationsJson, @actionStepsJson, @agentTraceJson, @createdAt, @approvedBy, @approvedAt, @rejectionReason, @snsDispatched)
      `);
      for (const p of payload.plans) {
        insertPlan.run({
          planId: p.planId,
          triggerHazardId: p.triggerHazardId,
          districtId: p.districtId,
          districtName: p.districtName,
          status: p.status,
          prioritySummary: p.prioritySummary,
          estimatedPeopleAtRisk: p.estimatedPeopleAtRisk,
          allocationsJson: JSON.stringify(p.allocations),
          actionStepsJson: JSON.stringify(p.actionSteps),
          agentTraceJson: JSON.stringify(p.agentTrace),
          createdAt: p.createdAt,
          approvedBy: p.approvedBy,
          approvedAt: p.approvedAt,
          rejectionReason: p.rejectionReason,
          snsDispatched: p.snsDispatched,
        });
      }
    });
  }
}

export async function initDatabase(): Promise<WinterOpsRepository> {
  const provider = process.env.DB_PROVIDER ?? env.DB_PROVIDER;
  const repo: WinterOpsRepository =
    provider === 'dynamodb' ? new DynamoRepository() : new SqliteRepository();
  await repo.init();
  setRepository(repo);
  return repo;
}
