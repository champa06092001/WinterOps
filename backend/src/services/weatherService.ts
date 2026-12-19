import { getRepository } from '../db/repository.js';
import type { SeverityLevel } from '../schemas/winterops.js';

export interface HourlyWeatherPoint {
  time: string;
  temperatureC: number;
  visibilityMeters: number;
  humidityPct: number;
}

export interface WeatherSnapshot {
  temperatureC: number;
  feelsLikeC: number;
  windSpeedKmh: number;
  humidityPct: number;
  visibilityMeters: number;
  condition: string;
  updatedAt: string;
  hourlyForecast: HourlyWeatherPoint[];
  source: 'open-meteo' | 'cached';
}

export interface ThresholdEvaluation {
  riskLevel: SeverityLevel;
  hazardTriggered: boolean;
  hazardType: 'cold_wave' | 'dense_fog' | 'winter_storm' | null;
  summary: string;
}

/**
 * Evaluates meteorological thresholds deterministically:
 * - Cold wave: temp <= 4°C OR drop >= 5°C below normalMinTempC
 * - Dense fog: visibility <= 200m
 */
export function evaluateHazardThresholds(
  temperatureC: number,
  windSpeedKmh: number,
  visibilityMeters: number,
  normalMinTempC: number
): ThresholdEvaluation {
  const dropFromNormal = normalMinTempC - temperatureC;
  const isColdWave = temperatureC <= 4 || dropFromNormal >= 5;
  const isDenseFog = visibilityMeters <= 200;

  if (temperatureC <= 2 || (isColdWave && isDenseFog)) {
    return {
      riskLevel: 'critical',
      hazardTriggered: true,
      hazardType: 'cold_wave',
      summary: `CRITICAL: Temp ${temperatureC}°C (${dropFromNormal.toFixed(1)}°C below normal), wind ${windSpeedKmh} km/h, visibility ${visibilityMeters}m.`,
    };
  }
  if (isColdWave) {
    return {
      riskLevel: 'high',
      hazardTriggered: true,
      hazardType: 'cold_wave',
      summary: `HIGH: Cold wave threshold breached at ${temperatureC}°C (${dropFromNormal.toFixed(1)}°C below normal).`,
    };
  }
  if (isDenseFog) {
    return {
      riskLevel: 'medium',
      hazardTriggered: true,
      hazardType: 'dense_fog',
      summary: `MEDIUM: Dense fog corridor with ${visibilityMeters}m surface visibility.`,
    };
  }
  return {
    riskLevel: 'low',
    hazardTriggered: false,
    hazardType: null,
    summary: `Normal winter conditions (${temperatureC}°C, visibility ${visibilityMeters}m).`,
  };
}

function describeCondition(tempC: number, visM: number, windKmh: number): string {
  if (tempC <= 2 && visM <= 200) return 'Severe Cold Wave & Freezing Fog';
  if (tempC <= 4) return 'Cold Wave Advisory';
  if (visM <= 200) return 'Dense Fog Corridor';
  if (windKmh >= 25 && tempC <= 8) return 'Windy Winter Chill';
  return 'Cool Winter Conditions';
}

export async function fetchOpenMeteoWeather(
  lat: number,
  lon: number
): Promise<WeatherSnapshot | null> {
  try {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      `&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,visibility` +
      `&hourly=temperature_2m,relative_humidity_2m,visibility&forecast_days=1&timezone=auto`;

    const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return null;

    const data = (await res.json()) as {
      current?: {
        temperature_2m?: number;
        apparent_temperature?: number;
        relative_humidity_2m?: number;
        wind_speed_10m?: number;
        visibility?: number;
      };
      hourly?: {
        time?: string[];
        temperature_2m?: number[];
        relative_humidity_2m?: number[];
        visibility?: number[];
      };
    };

    if (!data.current) return null;

    const temperatureC = Number((data.current.temperature_2m ?? 10).toFixed(1));
    const feelsLikeC = Number((data.current.apparent_temperature ?? temperatureC).toFixed(1));
    const humidityPct = Math.round(data.current.relative_humidity_2m ?? 70);
    const windSpeedKmh = Math.round(data.current.wind_speed_10m ?? 10);
    const visibilityMeters = Math.round(data.current.visibility ?? 1000);

    const hourlyForecast: HourlyWeatherPoint[] = [];
    const times = data.hourly?.time ?? [];
    for (let i = 0; i < times.length; i += 3) {
      if (hourlyForecast.length >= 8) break;
      hourlyForecast.push({
        time: times[i].slice(11, 16),
        temperatureC: Number((data.hourly?.temperature_2m?.[i] ?? temperatureC).toFixed(1)),
        visibilityMeters: Math.round(data.hourly?.visibility?.[i] ?? visibilityMeters),
        humidityPct: Math.round(data.hourly?.relative_humidity_2m?.[i] ?? humidityPct),
      });
    }

    return {
      temperatureC,
      feelsLikeC,
      windSpeedKmh,
      humidityPct,
      visibilityMeters,
      condition: describeCondition(temperatureC, visibilityMeters, windSpeedKmh),
      updatedAt: new Date().toISOString(),
      hourlyForecast,
      source: 'open-meteo',
    };
  } catch {
    return null;
  }
}

export async function refreshAllDistrictsFromOpenMeteo(): Promise<number> {
  const repo = getRepository();
  const districts = await repo.listDistricts();

  let updated = 0;
  for (const district of districts) {
    const live = await fetchOpenMeteoWeather(district.coordinates.lat, district.coordinates.lng);
    if (!live) continue;

    const evalResult = evaluateHazardThresholds(
      live.temperatureC,
      live.windSpeedKmh,
      live.visibilityMeters,
      district.normalMinTempC
    );

    await repo.updateDistrictWeather(
      district.districtId,
      {
        temperatureC: live.temperatureC,
        feelsLikeC: live.feelsLikeC,
        windSpeedKmh: live.windSpeedKmh,
        humidityPct: live.humidityPct,
        visibilityMeters: live.visibilityMeters,
        condition: live.condition,
        updatedAt: live.updatedAt,
      },
      live.hourlyForecast,
      evalResult.riskLevel
    );
    updated++;
  }
  return updated;
}
