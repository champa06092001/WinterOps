import crypto from 'node:crypto';
import { type NextFunction, type Request, type Response, Router } from 'express';
import { getRepository } from '../db/repository.js';
import { seedIfEmpty } from '../db/seed.js';
import {
  AddDistrictSchema,
  ApprovePlanSchema,
  AuthLoginSchema,
  CleanupPlansSchema,
  IncidentCreateSchema,
  IncidentStatusUpdateSchema,
  RejectPlanSchema,
  SimulatePipelineSchema,
  StatePipelineSchema,
  StockAdjustSchema,
  UserChatSchema,
} from '../schemas/winterops.js';
import { attachAuthUser, requireRole } from '../middleware/rbac.js';
import {
  authenticateStaffLogin,
  resolveUserLocation,
  signAuthToken,
} from '../services/authService.js';
import { calculateOptimalAllocation } from '../services/allocationSolver.js';
import { fetchDistrictWinterNews, fetchStateWinterNews } from '../services/currentsService.js';
import {
  ensureStateHydrated,
  listAllIndiaStates,
  lookupAndAddDistrictToState,
  refreshStateWeatherFromOpenMeteo,
} from '../services/indiaStateService.js';
import { dispatchPlanAlerts } from '../services/notificationService.js';
import { runColdWavePipeline, runStateWinterPipeline } from '../services/pipelineService.js';
import { findBestReliefRoute } from '../services/routingService.js';
import { handleUserChat } from '../services/userChatbotService.js';
import {
  evaluateHazardThresholds,
  fetchOpenMeteoWeather,
  refreshAllDistrictsFromOpenMeteo,
} from '../services/weatherService.js';

export const apiRouter = Router();
apiRouter.use(attachAuthUser);

apiRouter.post(
  '/auth/login',
  asyncHandler(async (req, res) => {
    const parsed = AuthLoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid login payload', details: parsed.error.flatten() });
      return;
    }

    const data = parsed.data;
    if (data.role === 'admin' || data.role === 'volunteer') {
      const user = authenticateStaffLogin(data.role, data.username, data.password);
      if (!user) {
        res.status(401).json({ error: 'Invalid username or password for this role.' });
        return;
      }
      const token = signAuthToken({
        userId: user.userId,
        role: user.role,
        name: user.name,
      });
      res.json({ token, user });
      return;
    }

    if (!data.locationName && (data.lat === undefined || data.lng === undefined)) {
      res.status(400).json({ error: 'Please provide your location name or GPS coordinates.' });
      return;
    }

    const loc = await resolveUserLocation({
      locationName: data.locationName,
      lat: data.lat,
      lng: data.lng,
    });
    const now = Math.floor(Date.now() / 1000);
    const userPayload = {
      userId: `usr-citizen-${crypto.randomUUID().slice(0, 8)}`,
      role: 'user' as const,
      name: data.name,
      phone: data.phone,
      email: data.email,
      locationName: loc.locationName,
      stateName: loc.stateName,
      districtId: loc.districtId,
      lat: loc.lat,
      lng: loc.lng,
    };
    const token = signAuthToken(userPayload);
    res.json({
      token,
      user: { ...userPayload, iat: now, exp: now + 86400 },
    });
  })
);

apiRouter.get('/auth/me', (req, res) => {
  if (!req.authUser) {
    res.status(401).json({ error: 'Not authenticated' });
    return;
  }
  res.json({ user: req.authUser });
});

/** Wraps async Express 4 route handlers so rejected promises forward to Express error handling. */
function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void>
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    void fn(req, res, next).catch(next);
  };
}

apiRouter.get(
  '/health',
  asyncHandler(async (_req, res) => {
    const repo = getRepository();
    const districtCount = await repo.countDistricts();
    res.json({
      status: 'ok',
      service: 'winterops-backend',
      database: repo.providerLabel,
      districtsMonitored: districtCount,
      timestamp: new Date().toISOString(),
    });
  })
);

apiRouter.get(
  '/states',
  asyncHandler(async (_req, res) => {
    const states = await listAllIndiaStates();
    res.json(states);
  })
);

apiRouter.post(
  '/states/:stateId/activate',
  asyncHandler(async (req, res) => {
    const stateId = String(req.params.stateId);
    const refreshWeather = req.query.refreshWeather !== 'false';
    try {
      const { state, districts } = refreshWeather
        ? await refreshStateWeatherFromOpenMeteo(stateId)
        : await ensureStateHydrated(stateId);
      const [allShelters, newsSignal] = await Promise.all([
        getRepository().listShelters(),
        fetchStateWinterNews(
          state.name,
          districts.map((d) => d.name.split(' (')[0])
        ),
      ]);
      const districtIds = new Set(districts.map((d) => d.districtId));
      const shelters = allShelters.filter((s) => districtIds.has(s.districtId));

      res.json({
        state: {
          stateId: state.stateId,
          name: state.name,
          kind: state.kind,
          region: state.region,
          capital: state.capital,
          center: state.center,
          defaultZoom: state.defaultZoom,
        },
        districts,
        shelters,
        newsSignal,
      });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'State activation failed' });
    }
  })
);

apiRouter.get(
  '/states/:stateId/districts',
  asyncHandler(async (req, res) => {
    const stateId = String(req.params.stateId);
    try {
      const { districts } = await ensureStateHydrated(stateId);
      res.json(districts);
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'State not found' });
    }
  })
);

apiRouter.post(
  '/states/:stateId/weather/refresh',
  asyncHandler(async (req, res) => {
    const stateId = String(req.params.stateId);
    try {
      const result = await refreshStateWeatherFromOpenMeteo(stateId);
      res.json({
        stateId: result.state.stateId,
        stateName: result.state.name,
        refreshedDistricts: result.refreshedCount,
        districts: result.districts,
      });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'State refresh failed' });
    }
  })
);

apiRouter.post(
  '/states/:stateId/districts/add',
  asyncHandler(async (req, res) => {
    const parsed = AddDistrictSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'District name is required', details: parsed.error.flatten() });
      return;
    }
    const stateId = String(req.params.stateId);
    try {
      const added = await lookupAndAddDistrictToState(stateId, parsed.data.name);
      res.status(201).json(added);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Could not add district' });
    }
  })
);

apiRouter.post(
  '/states/:stateId/pipeline',
  requireRole(['admin', 'volunteer']),
  asyncHandler(async (req, res) => {
    const parsed = StatePipelineSchema.safeParse(req.body ?? {});
    const simulateColdWave = parsed.success ? parsed.data.simulateColdWave : false;
    const stateId = String(req.params.stateId);
    try {
      const result = await runStateWinterPipeline(stateId, simulateColdWave);
      res.status(201).json(result);
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'State pipeline failed' });
    }
  })
);

apiRouter.get(
  '/districts',
  asyncHandler(async (_req, res) => {
    const districts = await getRepository().listDistricts();
    res.json(districts);
  })
);

apiRouter.get(
  '/weather',
  asyncHandler(async (req, res) => {
    const districtParam = typeof req.query.district === 'string' ? req.query.district : undefined;
    const latParam = typeof req.query.lat === 'string' ? Number(req.query.lat) : undefined;
    const lonParam = typeof req.query.lon === 'string' ? Number(req.query.lon) : undefined;

    if (districtParam) {
      const district = await getRepository().getDistrictById(districtParam);
      if (!district) {
        res.status(404).json({ error: 'District not found' });
        return;
      }

      const live = await fetchOpenMeteoWeather(district.coordinates.lat, district.coordinates.lng);
      if (live) {
        const evaluation = evaluateHazardThresholds(
          live.temperatureC,
          live.windSpeedKmh,
          live.visibilityMeters,
          district.normalMinTempC
        );
        res.json({
          districtId: district.districtId,
          name: district.name,
          ...live,
          evaluation,
        });
        return;
      }

      res.json({
        districtId: district.districtId,
        name: district.name,
        ...district.currentWeather,
        hourlyForecast: district.hourlyForecast,
        source: 'cached',
      });
      return;
    }

    if (
      latParam !== undefined &&
      lonParam !== undefined &&
      !Number.isNaN(latParam) &&
      !Number.isNaN(lonParam)
    ) {
      const live = await fetchOpenMeteoWeather(latParam, lonParam);
      if (!live) {
        res.status(502).json({ error: 'Failed to reach Open-Meteo API' });
        return;
      }
      res.json(live);
      return;
    }

    const updated = await refreshAllDistrictsFromOpenMeteo();
    res.json({ refreshedDistricts: updated });
  })
);

apiRouter.get(
  '/news',
  asyncHandler(async (req, res) => {
    const stateParam = typeof req.query.state === 'string' ? req.query.state : undefined;
    if (stateParam) {
      const { state, districts } = await ensureStateHydrated(stateParam);
      const signal = await fetchStateWinterNews(
        state.name,
        districts.map((d) => d.name.split(' (')[0])
      );
      res.json(signal);
      return;
    }
    const districtParam = typeof req.query.district === 'string' ? req.query.district : 'Darjeeling';
    const signal = await fetchDistrictWinterNews(districtParam);
    res.json(signal);
  })
);

apiRouter.get(
  '/resources/recommend',
  asyncHandler(async (req, res) => {
    const repo = getRepository();
    const districtId = typeof req.query.district === 'string' ? req.query.district : 'darjeeling';
    const district = await repo.getDistrictById(districtId);

    if (!district) {
      res.status(404).json({ error: 'District not found' });
      return;
    }

    const [liveWeather, newsSignal, allFacilities, sameStateDistricts, openIncidentPeople] =
      await Promise.all([
        fetchOpenMeteoWeather(district.coordinates.lat, district.coordinates.lng),
        fetchDistrictWinterNews(district.name),
        repo.listShelters(),
        repo.listDistrictsByState(district.state),
        repo.getOpenIncidentPeopleSum(districtId),
      ]);

    const sameStateIds = new Set(sameStateDistricts.map((d) => d.districtId));
    const hasInStateDepot = allFacilities.some(
      (f) => f.kind === 'depot' && sameStateIds.has(f.districtId) && f.blanketsAvailable > 0
    );
    const facilities = hasInStateDepot
      ? allFacilities.filter((f) => sameStateIds.has(f.districtId))
      : allFacilities;

    const weather = liveWeather ?? { ...district.currentWeather, source: 'cached' as const };

    const allocations = calculateOptimalAllocation(
      districtId,
      facilities,
      openIncidentPeople,
      {
        temperatureC: weather.temperatureC,
        windSpeedKmh: weather.windSpeedKmh,
        visibilityMeters: weather.visibilityMeters,
        normalMinTempC: district.normalMinTempC,
      },
      {
        newsUrgencyBoost: newsSignal.newsUrgencyBoost,
        matchingHeadlinesCount: newsSignal.matchingHeadlinesCount,
        topHeadline: newsSignal.topHeadline,
      }
    );

    res.json({
      districtId,
      districtName: district.name,
      weather,
      newsSignal,
      allocations,
    });
  })
);

apiRouter.get(
  '/hazards',
  asyncHandler(async (_req, res) => {
    const hazards = await getRepository().listHazards();
    res.json(hazards);
  })
);

apiRouter.get(
  '/resources',
  asyncHandler(async (_req, res) => {
    const shelters = await getRepository().listShelters();
    res.json(shelters);
  })
);

apiRouter.patch(
  '/resources',
  requireRole(['admin', 'volunteer']),
  asyncHandler(async (req, res) => {
    const parsed = StockAdjustSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid stock adjustment payload', details: parsed.error.flatten() });
      return;
    }

    const updated = await getRepository().adjustShelterStock(parsed.data);
    if (!updated) {
      res.status(404).json({ error: 'Facility not found' });
      return;
    }

    res.json(updated);
  })
);

apiRouter.get(
  '/incidents',
  asyncHandler(async (_req, res) => {
    const incidents = await getRepository().listIncidents();
    res.json(incidents);
  })
);

apiRouter.post(
  '/incidents',
  requireRole(['admin', 'volunteer', 'user']),
  asyncHandler(async (req, res) => {
    const parsed = IncidentCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid incident payload', details: parsed.error.flatten() });
      return;
    }

    const repo = getRepository();
    const data = parsed.data;
    const district = await repo.getDistrictById(data.districtId);

    if (!district) {
      res.status(404).json({ error: 'District not found' });
      return;
    }

    const reportId = `inc-${crypto.randomUUID().slice(0, 6)}`;
    const jitterLat = (Math.random() - 0.5) * 0.03;
    const jitterLng = (Math.random() - 0.5) * 0.03;
    const lat = Number((district.coordinates.lat + jitterLat).toFixed(4));
    const lng = Number((district.coordinates.lng + jitterLng).toFixed(4));

    const created = await repo.createIncident({
      reportId,
      districtId: data.districtId,
      coordinates: { lat, lng },
      reportedBy: data.reportedBy,
      reporterName: data.reporterName,
      locationNote: data.locationNote,
      peopleAffected: data.peopleAffected,
      urgentNeeds: data.urgentNeeds,
      status: 'open',
      createdAt: new Date().toISOString(),
    });

    res.status(201).json(created);
  })
);

apiRouter.patch(
  '/incidents/:id',
  requireRole(['admin', 'volunteer']),
  asyncHandler(async (req, res) => {
    const parsed = IncidentStatusUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid status', details: parsed.error.flatten() });
      return;
    }

    const incidentId = String(req.params.id);
    const updated = await getRepository().updateIncidentStatus(incidentId, parsed.data.status);
    if (!updated) {
      res.status(404).json({ error: 'Incident not found' });
      return;
    }

    res.json(updated);
  })
);

apiRouter.get(
  '/plans',
  asyncHandler(async (_req, res) => {
    const plans = await getRepository().listPlans();
    res.json(plans);
  })
);

apiRouter.post(
  '/pipeline/simulate',
  requireRole(['admin', 'volunteer']),
  asyncHandler(async (req, res) => {
    const parsed = SimulatePipelineSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'districtId is required', details: parsed.error.flatten() });
      return;
    }

    try {
      const result = await runColdWavePipeline(parsed.data.districtId);
      res.status(201).json(result);
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Simulation failed' });
    }
  })
);

apiRouter.post(
  '/plans/:id/approve',
  requireRole(['admin']),
  asyncHandler(async (req, res) => {
    const parsed = ApprovePlanSchema.safeParse(req.body ?? {});
    const approverName = parsed.success ? parsed.data.approverName : 'Cmdr. S. Mukherjee';
    const recipientEmail = parsed.success ? parsed.data.recipientEmail : undefined;

    const planId = String(req.params.id);
    const now = new Date().toISOString();
    const mutation = await getRepository().approvePlanAndTransferStock(
      planId,
      approverName,
      now
    );

    if (!mutation.ok) {
      if (mutation.reason === 'NOT_FOUND') {
        res.status(404).json({ error: 'Plan not found' });
        return;
      }
      res.status(409).json({ error: `Plan is already ${mutation.currentStatus}` });
      return;
    }

    const alertResult = await dispatchPlanAlerts(
      planId,
      mutation.plan.districtName,
      mutation.plan.prioritySummary,
      approverName,
      recipientEmail,
      { districtId: mutation.plan.districtId }
    );

    res.json({
      plan: mutation.plan,
      alerts: alertResult,
    });
  })
);

apiRouter.post(
  '/plans/:id/reject',
  requireRole(['admin']),
  asyncHandler(async (req, res) => {
    const parsed = RejectPlanSchema.safeParse(req.body ?? {});
    const reason = parsed.success ? parsed.data.reason : 'Manual override by duty commander';

    const planId = String(req.params.id);
    const mutation = await getRepository().rejectPlan(planId, reason);
    if (!mutation.ok) {
      if (mutation.reason === 'NOT_FOUND') {
        res.status(404).json({ error: 'Plan not found' });
        return;
      }
      res.status(409).json({ error: `Plan is already ${mutation.currentStatus}` });
      return;
    }

    res.json(mutation.plan);
  })
);

apiRouter.post(
  '/plans/cleanup',
  requireRole(['admin']),
  asyncHandler(async (req, res) => {
    const parsed = CleanupPlansSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid cleanup payload', details: parsed.error.flatten() });
      return;
    }

    const result = await getRepository().cleanupPlans(
      parsed.data.scope,
      parsed.data.districtIds
    );
    res.json({ status: 'cleaned', ...result });
  })
);

apiRouter.delete(
  '/plans/:id',
  requireRole(['admin']),
  asyncHandler(async (req, res) => {
    const planId = String(req.params.id);
    const deleted = await getRepository().deletePlan(planId);
    if (!deleted) {
      res.status(404).json({ error: 'Plan not found' });
      return;
    }

    res.json({ deleted: true, planId });
  })
);

apiRouter.get(
  '/alerts',
  asyncHandler(async (_req, res) => {
    const rows = await getRepository().listAlertLogs(50);
    res.json(rows);
  })
);

apiRouter.get(
  '/supervisor/status',
  asyncHandler(async (_req, res) => {
    const latestPlan = await getRepository().getLatestSupervisedPlan();

    res.json({
      supervisorActive: true,
      monitoredAgents: [
        'Weather Monitoring Agent',
        'Impact Assessment Agent',
        'Resource Allocation Agent',
        'Response Planning Agent',
      ],
      latestAudit:
        latestPlan && latestPlan.supervisorReport
          ? {
              planId: latestPlan.planId,
              districtName: latestPlan.districtName,
              planStatus: latestPlan.status,
              ...latestPlan.supervisorReport,
            }
          : null,
    });
  })
);

apiRouter.get(
  '/routes/optimize',
  requireRole(['admin', 'volunteer']),
  asyncHandler(async (req, res) => {
    let fromLat = Number(req.query.fromLat);
    let fromLng = Number(req.query.fromLng);
    let toLat = Number(req.query.toLat);
    let toLng = Number(req.query.toLng);
    let fromName =
      typeof req.query.fromName === 'string' && req.query.fromName.trim()
        ? req.query.fromName.trim()
        : 'Origin';
    let toName =
      typeof req.query.toName === 'string' && req.query.toName.trim()
        ? req.query.toName.trim()
        : 'Destination';

    if (
      (!Number.isFinite(fromLat) || !Number.isFinite(fromLng)) &&
      typeof req.query.fromLocation === 'string' &&
      req.query.fromLocation.trim()
    ) {
      const resolvedFrom = await resolveUserLocation({ locationName: req.query.fromLocation });
      fromLat = resolvedFrom.lat;
      fromLng = resolvedFrom.lng;
      fromName = resolvedFrom.locationName;
    }

    if (
      (!Number.isFinite(toLat) || !Number.isFinite(toLng)) &&
      typeof req.query.toLocation === 'string' &&
      req.query.toLocation.trim()
    ) {
      const resolvedTo = await resolveUserLocation({ locationName: req.query.toLocation });
      toLat = resolvedTo.lat;
      toLng = resolvedTo.lng;
      toName = resolvedTo.locationName;
    }

    if (
      !Number.isFinite(fromLat) ||
      !Number.isFinite(fromLng) ||
      !Number.isFinite(toLat) ||
      !Number.isFinite(toLng)
    ) {
      res.status(400).json({
        error: 'Valid fromLat/fromLng (or fromLocation) and toLat/toLng (or toLocation) are required',
      });
      return;
    }

    const route = await findBestReliefRoute(fromLat, fromLng, toLat, toLng);
    res.json({
      ...route,
      from: { name: fromName, lat: fromLat, lng: fromLng },
      to: { name: toName, lat: toLat, lng: toLng },
    });
  })
);

apiRouter.get(
  '/user/dashboard',
  requireRole(['user', 'admin', 'volunteer']),
  asyncHandler(async (req, res) => {
    const authUser = req.authUser;
    const lat = Number(req.query.lat ?? authUser?.lat ?? 27.041);
    const lng = Number(req.query.lng ?? authUser?.lng ?? 88.2663);
    const locationName =
      (typeof req.query.locationName === 'string' && req.query.locationName.trim()) ||
      authUser?.locationName ||
      'Darjeeling';
    const districtId =
      (typeof req.query.districtId === 'string' && req.query.districtId.trim()) ||
      authUser?.districtId ||
      'darjeeling';

    const repo = getRepository();
    const [liveWeather, newsSignal, allHazards, allAlertLogs] = await Promise.all([
      fetchOpenMeteoWeather(lat, lng),
      fetchDistrictWinterNews(locationName.split(',')[0]),
      repo.listHazards(),
      repo.listAlertLogs(30),
    ]);

    const weather = liveWeather ?? {
      temperatureC: 6.5,
      feelsLikeC: 4.5,
      windSpeedKmh: 10,
      humidityPct: 74,
      visibilityMeters: 800,
      condition: 'Seasonal Winter Conditions',
      updatedAt: new Date().toISOString(),
      source: 'cached' as const,
    };

    const localHazards = allHazards.filter(
      (h) =>
        h.districtId === districtId ||
        h.districtName.toLowerCase().includes(locationName.split(',')[0].toLowerCase())
    );

    const localAlerts = allAlertLogs.filter((a) =>
      a.recipient.toLowerCase().includes(locationName.split(',')[0].toLowerCase()) ||
      a.message.toLowerCase().includes(locationName.split(',')[0].toLowerCase())
    );

    res.json({
      location: {
        locationName,
        stateName: authUser?.stateName ?? '',
        districtId,
        lat,
        lng,
      },
      weather,
      hazards: localHazards,
      alerts: localAlerts,
      newsSignal,
    });
  })
);

apiRouter.post(
  '/user/chat',
  requireRole(['user', 'admin', 'volunteer']),
  asyncHandler(async (req, res) => {
    const parsed = UserChatSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Chat message is required', details: parsed.error.flatten() });
      return;
    }

    const authUser = req.authUser;
    const lat = parsed.data.lat ?? authUser?.lat ?? 27.041;
    const lng = parsed.data.lng ?? authUser?.lng ?? 88.2663;
    const locationName = parsed.data.locationName ?? authUser?.locationName ?? 'Darjeeling';
    const districtId = authUser?.districtId ?? 'darjeeling';
    const userName = authUser?.name ?? 'Citizen';

    const [liveWeather, hazards] = await Promise.all([
      fetchOpenMeteoWeather(lat, lng),
      getRepository().listHazards(),
    ]);

    const weather = liveWeather ?? {
      temperatureC: 6.5,
      feelsLikeC: 4.5,
      windSpeedKmh: 10,
      humidityPct: 74,
      visibilityMeters: 800,
      condition: 'Seasonal Winter Conditions',
    };

    const localHazardsCount = hazards.filter((h) => h.districtId === districtId).length;
    const result = await handleUserChat({
      userName,
      districtId,
      locationName,
      lat,
      lng,
      message: parsed.data.message,
      weather,
      activeAlertsCount: localHazardsCount,
    });

    res.json({
      ...result,
      weather,
    });
  })
);

apiRouter.post(
  '/reset',
  requireRole(['admin']),
  asyncHandler(async (_req, res) => {
    await seedIfEmpty(true);
    res.json({ status: 'reset', timestamp: new Date().toISOString() });
  })
);
