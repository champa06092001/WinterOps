import { env } from '../config/env.js';

export interface CurrentsArticle {
  id: string;
  title: string;
  description: string;
  url: string;
  published: string;
}

export interface CurrentsNewsSignal {
  districtName: string;
  matchingHeadlinesCount: number;
  newsUrgencyBoost: number; // 0 (none) to 3 (severe media-reported crisis)
  topHeadline?: string;
  articles: CurrentsArticle[];
  summary: string;
  source: 'currents-api' | 'fallback';
}

const CRISIS_KEYWORDS = [
  'cold wave',
  'coldwave',
  'freeze',
  'frost',
  'dense fog',
  'fog',
  'hypothermia',
  'shelter',
  'blanket',
  'stranded',
  'snow',
  'winter storm',
];

function scoreArticles(articles: CurrentsArticle[]): number {
  if (articles.length === 0) return 0;
  let hits = 0;
  for (const art of articles) {
    const text = `${art.title} ${art.description}`.toLowerCase();
    if (CRISIS_KEYWORDS.some((kw) => text.includes(kw))) {
      hits++;
    }
  }
  if (hits >= 4) return 3;
  if (hits >= 2) return 2;
  if (hits >= 1 || articles.length >= 2) return 1;
  return 0;
}

/**
 * Fetches live regional winter/disaster news from Currents API.
 * Falls back gracefully when CURRENTS_API_KEY is unset or the API is unreachable.
 */
export async function fetchDistrictWinterNews(districtName: string): Promise<CurrentsNewsSignal> {
  if (!env.CURRENTS_API_KEY) {
    return {
      districtName,
      matchingHeadlinesCount: 0,
      newsUrgencyBoost: 0,
      articles: [],
      summary: `Currents API key not configured; resource solver using live weather + shelter/incident telemetry only.`,
      source: 'fallback',
    };
  }

  try {
    const keywords = encodeURIComponent(`${districtName} cold wave winter fog shelter`);
    const url = `https://api.currentsapi.services/v1/search?keywords=${keywords}&language=en&country=IN&apiKey=${encodeURIComponent(env.CURRENTS_API_KEY)}`;

    const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) {
      throw new Error(`Currents API HTTP ${res.status}`);
    }

    const data = (await res.json()) as {
      status?: string;
      news?: Array<{
        id?: string;
        title?: string;
        description?: string;
        url?: string;
        published?: string;
      }>;
    };

    const articles: CurrentsArticle[] = (data.news ?? []).slice(0, 5).map((n, idx) => ({
      id: n.id ?? `news-${idx}`,
      title: n.title ?? 'Untitled report',
      description: n.description ?? '',
      url: n.url ?? '',
      published: n.published ?? new Date().toISOString(),
    }));

    const newsUrgencyBoost = scoreArticles(articles);
    const topHeadline = articles[0]?.title;

    return {
      districtName,
      matchingHeadlinesCount: articles.length,
      newsUrgencyBoost,
      topHeadline,
      articles,
      summary:
        articles.length > 0
          ? `Currents API found ${articles.length} regional winter/fog report(s) (urgency boost +${newsUrgencyBoost}): "${topHeadline}"`
          : `Currents API returned 0 active winter crisis articles for ${districtName}.`,
      source: 'currents-api',
    };
  } catch (err) {
    return {
      districtName,
      matchingHeadlinesCount: 0,
      newsUrgencyBoost: 0,
      articles: [],
      summary: `Currents API unavailable (${err instanceof Error ? err.message : 'network error'}); using weather + telemetry.`,
      source: 'fallback',
    };
  }
}

/**
 * Fetches localized winter/cold-wave news across an entire Indian state and its districts.
 */
export async function fetchStateWinterNews(
  stateName: string,
  districtNames: string[]
): Promise<CurrentsNewsSignal> {
  if (!env.CURRENTS_API_KEY) {
    return {
      districtName: stateName,
      matchingHeadlinesCount: 0,
      newsUrgencyBoost: 0,
      articles: [],
      summary: `Currents API key not configured for ${stateName}; Strands solver using live Open-Meteo weather + state depot/shelter telemetry.`,
      source: 'fallback',
    };
  }

  try {
    const topDistricts = districtNames.slice(0, 3).join(' ');
    const keywords = encodeURIComponent(`${stateName} ${topDistricts} cold wave winter fog`);
    const url = `https://api.currentsapi.services/v1/search?keywords=${keywords}&language=en&country=IN&apiKey=${encodeURIComponent(env.CURRENTS_API_KEY)}`;

    const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) {
      throw new Error(`Currents API HTTP ${res.status}`);
    }

    const data = (await res.json()) as {
      news?: Array<{
        id?: string;
        title?: string;
        description?: string;
        url?: string;
        published?: string;
      }>;
    };

    const articles: CurrentsArticle[] = (data.news ?? []).slice(0, 6).map((n, idx) => ({
      id: n.id ?? `state-news-${idx}`,
      title: n.title ?? 'Untitled report',
      description: n.description ?? '',
      url: n.url ?? '',
      published: n.published ?? new Date().toISOString(),
    }));

    const newsUrgencyBoost = scoreArticles(articles);
    const topHeadline = articles[0]?.title;

    return {
      districtName: stateName,
      matchingHeadlinesCount: articles.length,
      newsUrgencyBoost,
      topHeadline,
      articles,
      summary:
        articles.length > 0
          ? `Currents API flagged ${articles.length} localized news report(s) for ${stateName} (urgency +${newsUrgencyBoost}): "${topHeadline}"`
          : `Currents API returned 0 active winter crisis articles for ${stateName}.`,
      source: 'currents-api',
    };
  } catch (err) {
    return {
      districtName: stateName,
      matchingHeadlinesCount: 0,
      newsUrgencyBoost: 0,
      articles: [],
      summary: `Currents API unavailable for ${stateName} (${err instanceof Error ? err.message : 'network error'}); using weather + telemetry.`,
      source: 'fallback',
    };
  }
}
