import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { getRepository, type IncidentRecord } from '../db/repository.js';
import type { UrgentNeed } from '../schemas/winterops.js';

export interface ChatbotWeatherContext {
  temperatureC: number;
  feelsLikeC: number;
  windSpeedKmh: number;
  humidityPct: number;
  visibilityMeters: number;
  condition: string;
}

export interface ChatbotReplyResult {
  reply: string;
  escalated: boolean;
  escalationReason?: string;
  escalatedIncident?: IncidentRecord;
  provider: 'gemini' | 'grok' | 'deterministic';
}

const CRITICAL_KEYWORDS = [
  'stranded',
  'trapped',
  'freezing',
  'hypothermia',
  'frostbite',
  'medical',
  'emergency',
  'unconscious',
  'snowbound',
  'no shelter',
  'no blanket',
  'no blankets',
  'no food',
  'urgent',
  'critical',
  'injured',
  'sick',
  'collapse',
  'stuck',
  'help me',
  'need help',
];

function inferUrgentNeeds(text: string): UrgentNeed[] {
  const lower = text.toLowerCase();
  const needs = new Set<UrgentNeed>();
  if (/medical|sick|hypothermia|frostbite|injured|unconscious|doctor|ambulance/.test(lower)) {
    needs.add('medical');
  }
  if (/shelter|homeless|trapped|stranded|stuck|cold|freezing|roof|camp/.test(lower)) {
    needs.add('shelter');
  }
  if (/blanket|warm|freezing|shiver/.test(lower)) {
    needs.add('blankets');
  }
  if (/food|hungry|ration|meal|water/.test(lower)) {
    needs.add('food');
  }
  if (needs.size === 0) {
    needs.add('shelter');
    needs.add('blankets');
  }
  return Array.from(needs);
}

export function detectCriticalIssue(
  message: string,
  weather: ChatbotWeatherContext
): { isCritical: boolean; reason?: string; urgentNeeds: UrgentNeed[] } {
  const lower = message.toLowerCase();
  const matchedKeyword = CRITICAL_KEYWORDS.find((kw) => lower.includes(kw));

  if (matchedKeyword) {
    return {
      isCritical: true,
      reason: `Critical citizen distress signal detected ("${matchedKeyword}") at ${weather.temperatureC}°C`,
      urgentNeeds: inferUrgentNeeds(message),
    };
  }

  // Also escalate if severe weather + distress/need phrasing
  const severeWeather = weather.temperatureC <= 2 || weather.visibilityMeters <= 200;
  const distressPhrase = /outside|street|open|cold|night|children|elderly|elder/.test(lower);
  if (severeWeather && distressPhrase) {
    return {
      isCritical: true,
      reason: `Severe weather exposure risk (${weather.temperatureC}°C, visibility ${weather.visibilityMeters}m)`,
      urgentNeeds: inferUrgentNeeds(message),
    };
  }

  return { isCritical: false, urgentNeeds: [] };
}

async function generateLlmChatReply(
  userMessage: string,
  locationName: string,
  weather: ChatbotWeatherContext,
  activeAlertsCount: number,
  escalated: boolean
): Promise<{ reply: string; provider: 'gemini' | 'grok' } | null> {
  const providerMode = process.env.LLM_PROVIDER ?? env.LLM_PROVIDER;
  if (providerMode === 'deterministic') return null;

  const systemContext =
    `You are the WinterOps Citizen Assistant for ${locationName}, India.\n` +
    `Live Weather at user's location: ${weather.temperatureC}°C (feels like ${weather.feelsLikeC}°C), ` +
    `Condition: ${weather.condition}, Wind: ${weather.windSpeedKmh} km/h, ` +
    `Humidity: ${weather.humidityPct}%, Visibility: ${weather.visibilityMeters}m.\n` +
    `Active hazard alerts nearby: ${activeAlertsCount}.\n` +
    (escalated
      ? `IMPORTANT: A critical issue was detected and an automated emergency ticket has ALREADY been escalated to the WinterOps Admin team. Reassure the user that help/admin review is alerted.\n`
      : '') +
    `Answer the user's query concisely (2-4 sentences) using the live weather data above.`;

  if ((providerMode === 'auto' || providerMode === 'gemini') && env.GEMINI_API_KEY) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(7000),
          body: JSON.stringify({
            contents: [{ parts: [{ text: `${systemContext}\n\nUser: ${userMessage}` }] }],
          }),
        }
      );
      if (res.ok) {
        const data = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        if (text) return { reply: text, provider: 'gemini' };
      }
    } catch {
      // Fallback
    }
  }

  if ((providerMode === 'auto' || providerMode === 'grok') && env.GROK_API_KEY) {
    try {
      const res = await fetch('https://api.x.ai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.GROK_API_KEY}`,
        },
        signal: AbortSignal.timeout(7000),
        body: JSON.stringify({
          model: env.GROK_MODEL,
          messages: [
            { role: 'system', content: systemContext },
            { role: 'user', content: userMessage },
          ],
          temperature: 0.3,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const text = data.choices?.[0]?.message?.content?.trim();
        if (text) return { reply: text, provider: 'grok' };
      }
    } catch {
      // Fallback
    }
  }

  return null;
}

export async function handleUserChat(params: {
  userName: string;
  districtId: string;
  locationName: string;
  lat: number;
  lng: number;
  message: string;
  weather: ChatbotWeatherContext;
  activeAlertsCount: number;
}): Promise<ChatbotReplyResult> {
  const { userName, districtId, locationName, lat, lng, message, weather, activeAlertsCount } =
    params;

  const detection = detectCriticalIssue(message, weather);
  let escalatedIncident: IncidentRecord | undefined;

  if (detection.isCritical) {
    const repo = getRepository();
    const reportId = `inc-bot-${crypto.randomUUID().slice(0, 6)}`;
    escalatedIncident = await repo.createIncident({
      reportId,
      districtId,
      coordinates: { lat, lng },
      reportedBy: 'citizen',
      reporterName: `${userName} (Chatbot Escalation)`,
      locationNote: `[AUTO-ESCALATED BY CHATBOT] ${locationName}: ${message}`,
      peopleAffected: 1,
      urgentNeeds: detection.urgentNeeds,
      status: 'open',
      createdAt: new Date().toISOString(),
    });
  }

  const llmRes = await generateLlmChatReply(
    message,
    locationName,
    weather,
    activeAlertsCount,
    detection.isCritical
  );

  if (llmRes) {
    return {
      reply: llmRes.reply,
      escalated: detection.isCritical,
      escalationReason: detection.reason,
      escalatedIncident,
      provider: llmRes.provider,
    };
  }

  // Deterministic weather-aware fallback response
  const lower = message.toLowerCase();
  let reply: string;

  if (detection.isCritical && escalatedIncident) {
    reply =
      `CRITICAL ALERT ESCALATED (${escalatedIncident.reportId}): I have automatically notified the WinterOps Admin Command about your situation in ${locationName} ` +
      `(current weather: ${weather.temperatureC}°C, ${weather.condition}, visibility ${weather.visibilityMeters}m). ` +
      `Requested support: ${detection.urgentNeeds.join(', ')}. Please stay indoors or move to the nearest night shelter if safe.`;
  } else if (/weather|temp|cold|fog|wind|forecast|rain|snow/.test(lower)) {
    reply =
      `Live weather in ${locationName}: ${weather.temperatureC}°C (feels like ${weather.feelsLikeC}°C), ` +
      `${weather.condition}, wind ${weather.windSpeedKmh} km/h, humidity ${weather.humidityPct}%, ` +
      `visibility ${weather.visibilityMeters}m. ` +
      (weather.temperatureC <= 4
        ? 'Cold-wave advisory is active—wear layered woollens and avoid prolonged outdoor exposure.'
        : 'Conditions are currently manageable; check active alerts below for updates.');
  } else if (/alert|warning|danger|safe|news/.test(lower)) {
    reply =
      `In ${locationName}, there are currently ${activeAlertsCount} active hazard alert(s). ` +
      `Current temperature is ${weather.temperatureC}°C with ${weather.visibilityMeters}m visibility. ` +
      `If you or anyone nearby is stranded or needs urgent blankets, food, shelter, or medical aid, describe the emergency here and I will escalate it directly to the Admin.`;
  } else {
    reply =
      `WinterOps Assistant (${locationName} • ${weather.temperatureC}°C, ${weather.condition}): ` +
      `Ask me about your local weather, active cold-wave alerts, or nearby relief updates. ` +
      `If you have an urgent emergency (stranded, freezing, medical need, or no shelter), tell me and I will automatically raise an alert to the Admin.`;
  }

  return {
    reply,
    escalated: detection.isCritical,
    escalationReason: detection.reason,
    escalatedIncident,
    provider: 'deterministic',
  };
}
