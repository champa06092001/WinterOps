import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const EnvSchema = z.object({
  PORT: z.coerce.number().int().positive().default(5000),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  DB_PROVIDER: z.enum(['sqlite', 'dynamodb']).default('sqlite'),
  DB_PATH: z.string().default('./data/winterops.db'),
  AWS_REGION: z.string().default('ap-south-1'),
  AWS_ACCESS_KEY_ID: z.string().optional(),
  AWS_SECRET_ACCESS_KEY: z.string().optional(),
  DYNAMODB_ENDPOINT: z.string().optional(),
  DYNAMODB_TABLE_PREFIX: z.string().default('winterops'),
  DYNAMODB_AUTO_CREATE_TABLES: z
    .string()
    .optional()
    .transform((v) => v !== 'false'),
  ENABLE_WEATHER_CRON: z
    .string()
    .optional()
    .transform((v) => v !== 'false'),
  LLM_PROVIDER: z
    .enum(['auto', 'bedrock', 'gemini', 'grok', 'deterministic'])
    .default('auto'),
  BEDROCK_MODEL_ID: z.string().default('us.anthropic.claude-3-5-sonnet-20241022-v2:0'),
  AWS_BEARER_TOKEN_BEDROCK: z.string().optional(),
  GEMINI_API_KEY: z.string().optional(),
  GROK_API_KEY: z.string().optional(),
  GROK_MODEL: z.string().default('grok-3-mini'),
  CURRENTS_API_KEY: z.string().optional(),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  ALERT_EMAIL_TO: z.string().optional(),
  TELEGRAM_BOT_TOKEN: z.string().optional(),
  TELEGRAM_CHAT_ID: z.string().optional(),
  AUTH_SECRET: z.string().default('winterops-rbac-dev-secret-2026'),
  ENFORCE_AUTH: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
});

export const env = EnvSchema.parse(process.env);
