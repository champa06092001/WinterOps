import { env } from '../config/env.js';
import type { AllocationItem } from './allocationSolver.js';

interface BriefingContext {
  districtName: string;
  temperatureC: number;
  windSpeedKmh: number;
  visibilityMeters: number;
  estimatedPeopleAtRisk: number;
  allocations: AllocationItem[];
  newsHeadlinesCount?: number;
  topHeadline?: string;
}

export interface BriefingResult {
  summary: string;
  provider: 'gemini' | 'grok' | 'deterministic';
}

/**
 * Generates an executive operational briefing using Gemini (primary) or Grok / xAI (backup).
 * Never computes resource quantities—uses only the deterministic solver's numbers.
 */
export async function generatePlanBriefing(ctx: BriefingContext): Promise<BriefingResult> {
  const providerMode = process.env.LLM_PROVIDER ?? env.LLM_PROVIDER;
  const totalBlankets = ctx.allocations.reduce((s, a) => s + a.blankets, 0);
  const totalFood = ctx.allocations.reduce((s, a) => s + a.foodPackets, 0);
  const totalVolunteers = ctx.allocations.reduce((s, a) => s + a.volunteersAssigned, 0);
  const depotName = ctx.allocations[0]?.fromDepotName ?? 'Regional Logistics Hub';

  const newsLine =
    ctx.newsHeadlinesCount && ctx.newsHeadlinesCount > 0
      ? ` Currents API flagged ${ctx.newsHeadlinesCount} winter news report(s) (top: "${ctx.topHeadline}").`
      : '';

  const deterministicFallback =
    ctx.allocations.length > 0
      ? `Cold-wave response for ${ctx.districtName}: dispatch ${totalBlankets} blankets, ${totalFood} meal packets, and ${totalVolunteers} volunteers from ${depotName} ahead of ${ctx.temperatureC}°C freeze.${newsLine}`
      : `Cold-wave response for ${ctx.districtName}: alert field teams and monitor shelter capacity.${newsLine}`;

  if (providerMode === 'deterministic') {
    return { summary: deterministicFallback, provider: 'deterministic' };
  }

  const prompt =
    `Write a concise 1-2 sentence emergency commander briefing for ${ctx.districtName} District.\n` +
    `Facts (do not alter numbers): Temp ${ctx.temperatureC}°C, Wind ${ctx.windSpeedKmh} km/h, ` +
    `Visibility ${ctx.visibilityMeters}m, Est. at risk ${ctx.estimatedPeopleAtRisk}, ` +
    `Dispatching ${totalBlankets} blankets, ${totalFood} meal packets, and ${totalVolunteers} volunteers from ${depotName}.${newsLine}`;

  // 1. Primary: Gemini API
  if ((providerMode === 'auto' || providerMode === 'gemini') && env.GEMINI_API_KEY) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(8000),
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
          }),
        }
      );
      if (res.ok) {
        const data = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        if (text) return { summary: text, provider: 'gemini' };
      }
    } catch {
      // Fall through to Grok backup
    }
  }

  // 2. Backup: Grok (xAI) API
  if ((providerMode === 'auto' || providerMode === 'grok') && env.GROK_API_KEY) {
    try {
      const res = await fetch('https://api.x.ai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.GROK_API_KEY}`,
        },
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({
          model: env.GROK_MODEL,
          messages: [
            {
              role: 'system',
              content: 'You are the WinterOps Response Planning Agent. Be concise and factual.',
            },
            { role: 'user', content: prompt },
          ],
          temperature: 0.2,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const text = data.choices?.[0]?.message?.content?.trim();
        if (text) return { summary: text, provider: 'grok' };
      }
    } catch {
      // Fall through to deterministic fallback
    }
  }

  return { summary: deterministicFallback, provider: 'deterministic' };
}
