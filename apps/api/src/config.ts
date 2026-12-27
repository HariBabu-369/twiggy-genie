import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const REPO_ROOT = path.resolve(__dirname, '../../..');

// Load .env from repo root if present
dotenv.config({ path: path.join(REPO_ROOT, '.env') });

function parseIntEnv(name: string, fallback: number): number {
  const val = process.env[name];
  if (!val) return fallback;
  const parsed = Number(val);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export const config = {
  port: parseIntEnv('PORT', 4000),
  nodeEnv: process.env.NODE_ENV ?? 'development',
  databasePath: path.resolve(
    REPO_ROOT,
    process.env.DATABASE_PATH ?? './data/twiggy.db'
  ),
  datasetDir: path.resolve(
    REPO_ROOT,
    process.env.DATASET_DIR ?? './1797832421911-twiggy_genie_v1/twiggy_genie_v1'
  ),
  allowedOrigins: (
    process.env.ALLOWED_ORIGINS ??
    'http://localhost:3000,http://127.0.0.1:3000,http://localhost:4000,http://127.0.0.1:4000'
  )
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
  simSpeed: parseIntEnv('SIM_SPEED', 1),
  confirmationTtlMinutes: parseIntEnv('CONFIRMATION_TTL_MINUTES', 10),
  llm: {
    provider: (process.env.LLM_PROVIDER ?? 'auto').toLowerCase(),
    geminiApiKey: process.env.GEMINI_API_KEY?.trim() || '',
    geminiModel: process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash',
    groqApiKey: process.env.GROQ_API_KEY?.trim() || '',
    groqModel: process.env.GROQ_MODEL?.trim() || 'qwen/qwen3.8-27b',
    openrouterApiKey: process.env.OPENROUTER_API_KEY?.trim() || '',
    openrouterModel: process.env.OPENROUTER_MODEL?.trim() || 'google/gemini-2.5-flash',
    openaiApiKey: process.env.OPENAI_API_KEY?.trim() || '',
    openaiModel: process.env.OPENAI_MODEL?.trim() || 'gpt-4o-mini',
  },
};

export function resolveActiveLlm(): {
  provider: 'gemini' | 'groq' | 'openrouter' | 'openai' | 'local';
  model: string;
  apiKey: string;
} {
  const pref = config.llm.provider;
  if (pref === 'local') {
    return { provider: 'local', model: 'deterministic-mcp-planner-v1', apiKey: '' };
  }
  if ((pref === 'gemini' || pref === 'auto') && config.llm.geminiApiKey) {
    return { provider: 'gemini', model: config.llm.geminiModel, apiKey: config.llm.geminiApiKey };
  }
  if ((pref === 'groq' || pref === 'auto') && config.llm.groqApiKey) {
    return { provider: 'groq', model: config.llm.groqModel, apiKey: config.llm.groqApiKey };
  }
  if ((pref === 'openrouter' || pref === 'auto') && config.llm.openrouterApiKey) {
    return {
      provider: 'openrouter',
      model: config.llm.openrouterModel,
      apiKey: config.llm.openrouterApiKey,
    };
  }
  if ((pref === 'openai' || pref === 'auto') && config.llm.openaiApiKey) {
    return { provider: 'openai', model: config.llm.openaiModel, apiKey: config.llm.openaiApiKey };
  }
  return { provider: 'local', model: 'deterministic-mcp-planner-v1', apiKey: '' };
}
