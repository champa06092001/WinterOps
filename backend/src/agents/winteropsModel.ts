import {
  type BaseModelConfig,
  type Message,
  Model,
  type ModelStreamEvent,
  type StreamOptions,
} from '@strands-agents/sdk';
import { BedrockModel } from '@strands-agents/sdk/models/bedrock';
import { env } from '../config/env.js';
import { generatePlanBriefing } from '../services/llmService.js';

export interface WinterOpsModelConfig extends BaseModelConfig {
  districtId: string;
  districtName: string;
}

interface ParsedToolResults {
  weather?: {
    districtId: string;
    districtName: string;
    simulatedTemp: number;
    simulatedWind: number;
    simulatedVisibility: number;
  };
  impact?: {
    estimatedPeopleAtRisk: number;
    openIncidentPeople: number;
    newsUrgencyBoost: number;
    matchingHeadlinesCount: number;
    topHeadline: string | null;
  };
  resource?: {
    totalBlankets: number;
    totalFood: number;
    totalVolunteers: number;
    depotName: string;
  };
}

function extractToolResults(messages: Message[]): ParsedToolResults {
  const toolNameById = new Map<string, string>();
  const results: ParsedToolResults = {};

  for (const msg of messages) {
    for (const block of msg.content) {
      if (block.type === 'toolUseBlock') {
        toolNameById.set(block.toolUseId, block.name);
      } else if (block.type === 'toolResultBlock' && block.status === 'success') {
        const toolName = toolNameById.get(block.toolUseId);
        if (!toolName) continue;

        let parsed: Record<string, unknown> | undefined;
        for (const item of block.content) {
          if (item.type === 'jsonBlock') {
            parsed = item.json as Record<string, unknown>;
            break;
          }
          if (item.type === 'textBlock') {
            try {
              parsed = JSON.parse(item.text) as Record<string, unknown>;
              break;
            } catch {
              // Ignore non-JSON text blocks
            }
          }
        }
        if (!parsed) continue;

        if (toolName === 'weather_monitoring_agent') {
          results.weather = parsed as ParsedToolResults['weather'];
        } else if (toolName === 'impact_assessment_agent') {
          results.impact = parsed as ParsedToolResults['impact'];
        } else if (toolName === 'resource_allocation_agent') {
          results.resource = parsed as ParsedToolResults['resource'];
        }
      }
    }
  }

  return results;
}

/**
 * Custom Strands `Model` implementation that orchestrates the 3 WinterOps tools
 * through the Strands Agent loop and synthesizes the commander briefing using
 * Gemini -> Grok -> Deterministic fallback.
 */
export class WinterOpsStrandsModel extends Model<WinterOpsModelConfig> {
  private config: WinterOpsModelConfig;
  lastProvider: 'gemini' | 'grok' | 'deterministic' = 'deterministic';

  constructor(config: WinterOpsModelConfig) {
    super();
    this.config = { ...config };
  }

  getConfig(): WinterOpsModelConfig {
    return { ...this.config };
  }

  updateConfig(modelConfig: WinterOpsModelConfig): void {
    this.config = { ...this.config, ...modelConfig };
  }

  async *stream(
    messages: Message[],
    _options?: StreamOptions
  ): AsyncIterable<ModelStreamEvent> {
    const parsed = extractToolResults(messages);

    yield { type: 'modelMessageStartEvent', role: 'assistant' };

    // Turn 1: Execute Weather Monitoring + Impact Assessment tools in parallel
    if (!parsed.weather || !parsed.impact) {
      if (!parsed.weather) {
        yield {
          type: 'modelContentBlockStartEvent',
          start: {
            type: 'toolUseStart',
            name: 'weather_monitoring_agent',
            toolUseId: 'call-weather-1',
          },
        };
        yield {
          type: 'modelContentBlockDeltaEvent',
          delta: {
            type: 'toolUseInputDelta',
            input: JSON.stringify({ districtId: this.config.districtId }),
          },
        };
        yield { type: 'modelContentBlockStopEvent' };
      }

      if (!parsed.impact) {
        yield {
          type: 'modelContentBlockStartEvent',
          start: {
            type: 'toolUseStart',
            name: 'impact_assessment_agent',
            toolUseId: 'call-impact-1',
          },
        };
        yield {
          type: 'modelContentBlockDeltaEvent',
          delta: {
            type: 'toolUseInputDelta',
            input: JSON.stringify({ districtId: this.config.districtId }),
          },
        };
        yield { type: 'modelContentBlockStopEvent' };
      }

      yield { type: 'modelMessageStopEvent', stopReason: 'toolUse' };
      return;
    }

    // Turn 2: Execute deterministic Resource Allocation Solver tool using Turn 1 outputs
    if (!parsed.resource) {
      yield {
        type: 'modelContentBlockStartEvent',
        start: {
          type: 'toolUseStart',
          name: 'resource_allocation_agent',
          toolUseId: 'call-resource-1',
        },
      };
      yield {
        type: 'modelContentBlockDeltaEvent',
        delta: {
          type: 'toolUseInputDelta',
          input: JSON.stringify({
            districtId: this.config.districtId,
            temperatureC: parsed.weather.simulatedTemp,
            windSpeedKmh: parsed.weather.simulatedWind,
            visibilityMeters: parsed.weather.simulatedVisibility,
            openIncidentPeople: parsed.impact.openIncidentPeople,
            newsUrgencyBoost: parsed.impact.newsUrgencyBoost,
            matchingHeadlinesCount: parsed.impact.matchingHeadlinesCount,
            topHeadline: parsed.impact.topHeadline ?? undefined,
          }),
        },
      };
      yield { type: 'modelContentBlockStopEvent' };
      yield { type: 'modelMessageStopEvent', stopReason: 'toolUse' };
      return;
    }

    // Turn 3: Synthesize executive commander briefing using tool outputs
    const briefing = await generatePlanBriefing({
      districtName: this.config.districtName,
      temperatureC: parsed.weather.simulatedTemp,
      windSpeedKmh: parsed.weather.simulatedWind,
      visibilityMeters: parsed.weather.simulatedVisibility,
      estimatedPeopleAtRisk: parsed.impact.estimatedPeopleAtRisk,
      allocations: [
        {
          fromDepotId: 'depot',
          fromDepotName: parsed.resource.depotName,
          toDistrictId: this.config.districtId,
          toShelterId: 'shelter',
          toShelterName: 'District Shelters',
          blankets: parsed.resource.totalBlankets,
          foodPackets: parsed.resource.totalFood,
          volunteersAssigned: parsed.resource.totalVolunteers,
          rationale: '',
        },
      ],
      newsHeadlinesCount: parsed.impact.matchingHeadlinesCount,
      topHeadline: parsed.impact.topHeadline ?? undefined,
    });

    this.lastProvider = briefing.provider;

    yield { type: 'modelContentBlockStartEvent' };
    yield {
      type: 'modelContentBlockDeltaEvent',
      delta: { type: 'textDelta', text: briefing.summary },
    };
    yield { type: 'modelContentBlockStopEvent' };
    yield { type: 'modelMessageStopEvent', stopReason: 'endTurn' };
  }
}

export function shouldUseBedrockModel(): boolean {
  const provider = process.env.LLM_PROVIDER ?? env.LLM_PROVIDER;
  if (provider === 'bedrock') return true;
  if (provider === 'auto' && Boolean(process.env.AWS_BEARER_TOKEN_BEDROCK ?? env.AWS_BEARER_TOKEN_BEDROCK)) {
    return true;
  }
  return false;
}

export function createBedrockStrandsModel(): BedrockModel {
  return new BedrockModel({
    modelId: process.env.BEDROCK_MODEL_ID ?? env.BEDROCK_MODEL_ID,
    region: process.env.AWS_REGION ?? env.AWS_REGION,
    temperature: 0.2,
    maxTokens: 300,
  });
}

export interface WinterOpsStateModelConfig extends BaseModelConfig {
  stateId: string;
  stateName: string;
  simulateColdWave: boolean;
}

function extractStateToolResults(messages: Message[]) {
  const toolNameById = new Map<string, string>();
  const results: {
    weather?: {
      coldestDistrict: string;
      coldestTempC: number;
      districtsScanned: number;
      hazardsTriggered: number;
    };
    impact?: {
      estimatedPeopleAtRisk: number;
      matchingHeadlinesCount: number;
      topHeadline: string | null;
    };
    resource?: {
      totalBlankets: number;
      totalFood: number;
      totalVolunteers: number;
      depotName: string;
      allocationsCount: number;
    };
  } = {};

  for (const msg of messages) {
    for (const block of msg.content) {
      if (block.type === 'toolUseBlock') {
        toolNameById.set(block.toolUseId, block.name);
      } else if (block.type === 'toolResultBlock' && block.status === 'success') {
        const toolName = toolNameById.get(block.toolUseId);
        if (!toolName) continue;
        let parsed: Record<string, unknown> | undefined;
        for (const item of block.content) {
          if (item.type === 'jsonBlock') {
            parsed = item.json as Record<string, unknown>;
            break;
          }
          if (item.type === 'textBlock') {
            try {
              parsed = JSON.parse(item.text) as Record<string, unknown>;
              break;
            } catch {
              // ignore
            }
          }
        }
        if (!parsed) continue;
        if (toolName === 'state_weather_monitoring_agent') results.weather = parsed as never;
        else if (toolName === 'state_impact_assessment_agent') results.impact = parsed as never;
        else if (toolName === 'state_resource_allocation_agent') results.resource = parsed as never;
      }
    }
  }
  return results;
}

/**
 * State-level Strands `Model` orchestrating the 3 state-scoped tools across
 * all districts of the selected Indian state/UT.
 */
export class WinterOpsStateStrandsModel extends Model<WinterOpsStateModelConfig> {
  private config: WinterOpsStateModelConfig;
  lastProvider: 'gemini' | 'grok' | 'deterministic' = 'deterministic';

  constructor(config: WinterOpsStateModelConfig) {
    super();
    this.config = { ...config };
  }

  getConfig(): WinterOpsStateModelConfig {
    return { ...this.config };
  }

  updateConfig(modelConfig: WinterOpsStateModelConfig): void {
    this.config = { ...this.config, ...modelConfig };
  }

  async *stream(
    messages: Message[],
    _options?: StreamOptions
  ): AsyncIterable<ModelStreamEvent> {
    const parsed = extractStateToolResults(messages);
    yield { type: 'modelMessageStartEvent', role: 'assistant' };

    if (!parsed.weather || !parsed.impact) {
      if (!parsed.weather) {
        yield {
          type: 'modelContentBlockStartEvent',
          start: {
            type: 'toolUseStart',
            name: 'state_weather_monitoring_agent',
            toolUseId: 'call-state-weather-1',
          },
        };
        yield {
          type: 'modelContentBlockDeltaEvent',
          delta: {
            type: 'toolUseInputDelta',
            input: JSON.stringify({
              stateId: this.config.stateId,
              simulateColdWave: this.config.simulateColdWave,
            }),
          },
        };
        yield { type: 'modelContentBlockStopEvent' };
      }

      if (!parsed.impact) {
        yield {
          type: 'modelContentBlockStartEvent',
          start: {
            type: 'toolUseStart',
            name: 'state_impact_assessment_agent',
            toolUseId: 'call-state-impact-1',
          },
        };
        yield {
          type: 'modelContentBlockDeltaEvent',
          delta: {
            type: 'toolUseInputDelta',
            input: JSON.stringify({ stateName: this.config.stateName }),
          },
        };
        yield { type: 'modelContentBlockStopEvent' };
      }

      yield { type: 'modelMessageStopEvent', stopReason: 'toolUse' };
      return;
    }

    if (!parsed.resource) {
      yield {
        type: 'modelContentBlockStartEvent',
        start: {
          type: 'toolUseStart',
          name: 'state_resource_allocation_agent',
          toolUseId: 'call-state-resource-1',
        },
      };
      yield {
        type: 'modelContentBlockDeltaEvent',
        delta: {
          type: 'toolUseInputDelta',
          input: JSON.stringify({ stateId: this.config.stateId }),
        },
      };
      yield { type: 'modelContentBlockStopEvent' };
      yield { type: 'modelMessageStopEvent', stopReason: 'toolUse' };
      return;
    }

    const briefing = await generatePlanBriefing({
      districtName: `${this.config.stateName} (${parsed.weather.districtsScanned} districts, priority: ${parsed.weather.coldestDistrict})`,
      temperatureC: parsed.weather.coldestTempC,
      windSpeedKmh: 16,
      visibilityMeters: 250,
      estimatedPeopleAtRisk: parsed.impact.estimatedPeopleAtRisk,
      allocations:
        parsed.resource.allocationsCount > 0
          ? [
              {
                fromDepotId: 'state-depot',
                fromDepotName: parsed.resource.depotName,
                toDistrictId: this.config.stateId,
                toShelterId: 'state-shelters',
                toShelterName: 'State Shelters',
                blankets: parsed.resource.totalBlankets,
                foodPackets: parsed.resource.totalFood,
                volunteersAssigned: parsed.resource.totalVolunteers,
                rationale: '',
              },
            ]
          : [],
      newsHeadlinesCount: parsed.impact.matchingHeadlinesCount,
      topHeadline: parsed.impact.topHeadline ?? undefined,
    });

    this.lastProvider = briefing.provider;

    yield { type: 'modelContentBlockStartEvent' };
    yield {
      type: 'modelContentBlockDeltaEvent',
      delta: { type: 'textDelta', text: briefing.summary },
    };
    yield { type: 'modelContentBlockStopEvent' };
    yield { type: 'modelMessageStopEvent', stopReason: 'endTurn' };
  }
}
