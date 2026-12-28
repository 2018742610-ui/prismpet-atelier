// Ch30 Mascot Semantic Brain Daemon Service (pluggable Ollama native + OpenAI-compat MLX/LM Studio/Cloud)
import { performance } from 'node:perf_hooks';
import { sanitizeSecretText } from '../../sidecars/daemon/redact.mjs';
import { isExplicitLoopbackHost, verifyOutboundUrlSafety } from '../security/net-guard.mjs';
import { createLlmProfilesService } from './llm-profiles-service.mjs';

const DEFAULT_OLLAMA_ENDPOINT = 'http://127.0.0.1:11434';
const DEFAULT_MODEL = 'qwen3:4b';
const DEFAULT_TIMEOUT_MS = 7500;
const MAX_TURNS = 4;
const MAX_LINES = 16;

export const VALID_MOODS = Object.freeze(['frustrated', 'excited', 'curious', 'focused', 'tired', 'relieved', 'neutral']);
export const VALID_SCENES = Object.freeze(['inspect_bug', 'comfort', 'celebrate', 'read_together', 'startled', 'chill']);
export const VALID_MOVES = Object.freeze(['hop_to_line', 'nuzzle_line', 'inspect_code', 'patrol_line', 'climb_away', 'gather_line', 'back_off']);
export const VALID_POSES = Object.freeze([
  'idle', 'happy', 'wow', 'worry', 'sulk', 'angry', 'tilt', 'cheerSticks',
  'readAlong', 'write', 'slashPlan', 'slashLearnBook', 'slashLearnBulb',
  'nightSip', 'dragonFlame', 'whaleSpout', 'sleep', 'yawn', 'chatGreet',
  'salute', 'spinHop', 'wave', 'pet', 'loaf', 'groom',
  'chaseDot', 'catStretch', 'peek', 'polish', 'eatFish', 'letter', 'eat', 'feedCoffee', 'feedDonut',
]);
export const VALID_SYMS = Object.freeze(['heart', 'spark', 'bang', 'q', 'sweat', 'vein', 'note', 'tilde', 'z1', 'fireSpark0']);

const VALID_MOOD_SET = new Set(VALID_MOODS);
const VALID_SCENE_SET = new Set(VALID_SCENES);
const VALID_MOVE_SET = new Set(VALID_MOVES);
const VALID_POSE_SET = new Set(VALID_POSES);
const VALID_SYM_SET = new Set(VALID_SYMS);

export const BEHAVIOR_JSON_SCHEMA = Object.freeze({
  type: 'object',
  properties: {
    mood: { type: 'string', enum: VALID_MOODS },
    scene: { type: 'string', enum: VALID_SCENES },
    intensity: { type: 'number' },
    targetLineIndex: { type: 'integer' },
    actors: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          pet: { type: 'string', enum: ['clawd', 'cat', 'dragon', 'whale'] },
          move: { type: 'string', enum: VALID_MOVES },
          pose: { type: 'string', enum: VALID_POSES },
          sym: { type: 'string', enum: VALID_SYMS },
        },
        required: ['pet', 'move', 'pose', 'sym'],
      },
    },
  },
  required: ['mood', 'scene', 'intensity', 'targetLineIndex', 'actors'],
});

const SYSTEM_PROMPT = [
  'You direct tiny pixel desktop pets roaming on chat text lines.',
  'Understand the user emotion, intent, and context from the recent turns and numbered visible lines [0..N].',
  'Return STRICT JSON only (no text speech bubbles, pure body language & symbols).',
  'Personalities: cat=empathy/curiosity/comfort, clawd=code/debug/errors, dragon=hype/celebration/drama, whale=chill/calm/late-night.',
  'Pick 1-2 pets (up to 3 only for big excitement or severe bugs), pick targetLineIndex matching the most relevant line, and output valid enum values.',
].join(' ');

const KV_SECRET_RE = /\b(api[_-]?key|secret|token|password)\s*[:=]\s*["']?([^\s"']{6,})["']?/gi;

export function redactTextSnippet(raw, maxLen = 320) {
  const cleaned = sanitizeSecretText(String(raw || ''))
    .replace(KV_SECRET_RE, '$1=[REDACTED]')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen - 3)}...` : cleaned;
}

export function detectProtocol(endpoint) {
  const raw = String(endpoint || DEFAULT_OLLAMA_ENDPOINT).trim().replace(/\/+$/, '');
  try {
    const u = new URL(raw);
    const isV1 = /\/v1(?:\/|$)/i.test(u.pathname);
    if (isV1) return { protocol: 'openai-compat', baseUrl: raw };
    if (isExplicitLoopbackHost(u.hostname) && (u.port === '11434' || !u.pathname || u.pathname === '/')) {
      return { protocol: 'ollama', baseUrl: raw };
    }
    return { protocol: 'openai-compat', baseUrl: raw };
  } catch {
    return { protocol: 'ollama', baseUrl: DEFAULT_OLLAMA_ENDPOINT };
  }
}

export function extractJsonFromLlmText(rawText) {
  const s = String(rawText || '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (!s) return null;
  try { return JSON.parse(s); } catch {}
  const first = s.indexOf('{');
  const last = s.lastIndexOf('}');
  if (first >= 0 && last > first) {
    try { return JSON.parse(s.slice(first, last + 1)); } catch {}
  }
  return null;
}

export function normalizeLlmPlan(raw, petKinds = ['clawd', 'cat'], lineCount = 0) {
  if (!raw || typeof raw !== 'object') return null;
  const mood = VALID_MOOD_SET.has(raw.mood) ? raw.mood : 'neutral';
  const scene = VALID_SCENE_SET.has(raw.scene) ? raw.scene : 'read_together';
  const rawInt = Number(raw.intensity);
  const intensity = Number.isFinite(rawInt) ? Math.max(0.1, Math.min(1, rawInt)) : 0.6;
  const maxIdx = Math.max(-1, lineCount - 1);
  const rawIdx = Number(raw.targetLineIndex);
  const targetLineIndex = Number.isInteger(rawIdx) && rawIdx >= 0 && rawIdx <= maxIdx ? rawIdx : maxIdx;

  const allowedPets = new Set((Array.isArray(petKinds) && petKinds.length ? petKinds : ['clawd', 'cat']).map((p) => (p === 'crab' ? 'clawd' : p)));
  const seen = new Set();
  const actors = [];
  for (const item of Array.isArray(raw.actors) ? raw.actors : []) {
    if (!item || typeof item !== 'object' || actors.length >= 3) continue;
    const pet = item.pet === 'crab' ? 'clawd' : String(item.pet || '').toLowerCase();
    if (!allowedPets.has(pet) || seen.has(pet)) continue;
    seen.add(pet);
    actors.push({
      pet,
      move: VALID_MOVE_SET.has(item.move) ? item.move : 'hop_to_line',
      pose: VALID_POSE_SET.has(item.pose) ? item.pose : 'readAlong',
      sym: VALID_SYM_SET.has(item.sym) ? item.sym : 'note',
    });
  }
  if (!actors.length && allowedPets.size) {
    actors.push({ pet: Array.from(allowedPets)[0], move: 'hop_to_line', pose: 'readAlong', sym: 'note' });
  }
  return { mood, scene, intensity, targetLineIndex, actors };
}

function buildUserPrompt({ trigger, turns = [], lines = [], petKinds = [] }) {
  const safeTurns = (Array.isArray(turns) ? turns : []).slice(-MAX_TURNS).map((t) =>
    `${t.role === 'user' ? 'U' : 'A'}: ${redactTextSnippet(t.text, 280)}`
  );
  const safeLines = (Array.isArray(lines) ? lines : []).slice(-MAX_LINES).map((l) =>
    `[${Number(l.i) | 0}] (${l.role || 'assistant'}/${l.kind || 'textLine'}) ${redactTextSnippet(l.text, 84)}`
  );
  return [
    `Trigger: ${String(trigger || 'chat')}`,
    `Available pets: ${(Array.isArray(petKinds) && petKinds.length ? petKinds : ['clawd', 'cat']).join(', ')}`,
    'Recent turns:',
    ...(safeTurns.length ? safeTurns : ['(none)']),
    'Visible lines:',
    ...(safeLines.length ? safeLines : ['(none)']),
    'Output JSON matching schema.',
  ].join('\n');
}

async function resolveTargetConfig(rawEndpoint, rawModel, configDir, getProfilesSvc = null) {
  const ep = String(rawEndpoint || DEFAULT_OLLAMA_ENDPOINT).trim();
  const rawMod = String(rawModel || '').trim();
  const modelOverride = rawMod || DEFAULT_MODEL;

  // Support referencing a saved Prism LLM profile via "profile:<id>" (keeps API keys strictly in llm-profiles.json)
  if (ep.toLowerCase().startsWith('profile:') && configDir) {
    const profileId = ep.slice('profile:'.length).trim();
    try {
      const svc = typeof getProfilesSvc === 'function' ? getProfilesSvc() : createLlmProfilesService({ configDir });
      const rawProfiles = svc?.listProfilesRaw?.() || [];
      const found = rawProfiles.find((p) => p && p.id === profileId && p.enabled !== false) || rawProfiles.find((p) => p && p.enabled !== false);
      if (found && found.baseUrl) {
        const det = detectProtocol(found.baseUrl);
        return {
          ok: true,
          protocol: det.protocol,
          baseUrl: det.baseUrl,
          model: rawMod || found.defaultModel || found.model || DEFAULT_MODEL,
          apiKey: String(found.apiKey || ''),
          providerName: found.name || 'profile',
        };
      }
    } catch {}
    return { ok: false, error: 'profile_not_found' };
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(ep);
  } catch {
    return { ok: false, error: 'invalid_endpoint_url' };
  }
  const loopback = isExplicitLoopbackHost(parsedUrl.hostname);
  if (!loopback) {
    if (parsedUrl.protocol !== 'https:') return { ok: false, error: 'insecure_http_blocked' };
    const safe = await verifyOutboundUrlSafety(parsedUrl.href).catch(() => ({ ok: false }));
    if (safe && safe.ok === false) return { ok: false, error: safe.reason || 'ssrf_blocked' };
  }

  const det = detectProtocol(parsedUrl.href);
  return {
    ok: true,
    protocol: det.protocol,
    baseUrl: det.baseUrl,
    model: modelOverride,
    apiKey: '',
    providerName: det.protocol === 'ollama' ? 'ollama' : loopback ? 'local-openai' : 'cloud-openai',
  };
}

export function createMascotBrainService({ configDir = '', fetchImpl = null } = {}) {
  const doFetch = typeof fetchImpl === 'function' ? fetchImpl : globalThis.fetch;
  let activeController = null;
  let probeController = null;
  let profilesSvc = null;
  const getProfilesSvc = () => (profilesSvc || (configDir ? (profilesSvc = createLlmProfilesService({ configDir })) : null));

  async function probeModels({ endpoint = DEFAULT_OLLAMA_ENDPOINT } = {}) {
    const target = await resolveTargetConfig(endpoint, '', configDir, getProfilesSvc);
    if (!target.ok) return { ok: false, error: target.error, models: [] };
    if (typeof doFetch !== 'function') return { ok: false, error: 'fetch_unavailable', models: [] };

    if (probeController) { try { probeController.abort(); } catch {} }
    const ctrl = new AbortController();
    probeController = ctrl;
    const timer = setTimeout(() => ctrl.abort(), 4500);
    try {
      const url = target.protocol === 'ollama'
        ? `${target.baseUrl}/api/tags`
        : `${target.baseUrl.replace(/\/+$/, '')}/models`;
      const headers = { Accept: 'application/json' };
      if (target.apiKey) headers.Authorization = `Bearer ${target.apiKey}`;
      const res = await doFetch(url, { method: 'GET', headers, signal: ctrl.signal });
      if (!res.ok) return { ok: false, error: `http_${res.status}`, models: [], provider: target.providerName };
      const data = await res.json();
      const models = target.protocol === 'ollama'
        ? (Array.isArray(data?.models) ? data.models.map((m) => String(m?.name || '')).filter(Boolean) : [])
        : (Array.isArray(data?.data) ? data.data.map((m) => String(m?.id || '')).filter(Boolean) : []);
      return { ok: true, provider: target.providerName, protocol: target.protocol, endpoint: target.baseUrl, models };
    } catch (err) {
      return { ok: false, error: err?.name === 'AbortError' ? 'timeout' : String(err?.message || err || 'probe_failed'), models: [], provider: target.providerName };
    } finally {
      clearTimeout(timer);
      if (probeController === ctrl) probeController = null;
    }
  }

  async function analyze({
    trigger = 'chat',
    turns = [],
    lines = [],
    petKinds = ['clawd', 'cat'],
    endpoint = DEFAULT_OLLAMA_ENDPOINT,
    model = DEFAULT_MODEL,
    timeoutMs = DEFAULT_TIMEOUT_MS,
  } = {}) {
    const target = await resolveTargetConfig(endpoint, model, configDir, getProfilesSvc);
    if (!target.ok) return { ok: false, error: target.error };
    if (typeof doFetch !== 'function') return { ok: false, error: 'fetch_unavailable' };

    if (activeController) {
      try { activeController.abort(); } catch {}
    }
    const ctrl = new AbortController();
    activeController = ctrl;
    const t0 = performance.now();
    const timer = setTimeout(() => ctrl.abort(), Math.max(1500, Math.min(20000, Number(timeoutMs) || DEFAULT_TIMEOUT_MS)));

    try {
      const userPrompt = buildUserPrompt({ trigger, turns, lines, petKinds });
      const headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
      if (target.apiKey) headers.Authorization = `Bearer ${target.apiKey}`;

      let url;
      let body;
      if (target.protocol === 'ollama') {
        url = `${target.baseUrl}/api/chat`;
        body = {
          model: target.model,
          stream: false,
          think: false,
          keep_alive: '5m',
          format: BEHAVIOR_JSON_SCHEMA,
          options: { temperature: 0.35, num_predict: 180 },
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'user', content: userPrompt },
          ],
        };
      } else {
        url = /\/chat\/completions$/i.test(target.baseUrl)
          ? target.baseUrl
          : `${target.baseUrl.replace(/\/+$/, '')}/chat/completions`;
        body = {
          model: target.model,
          temperature: 0.35,
          max_tokens: 180,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'user', content: userPrompt },
          ],
        };
      }

      const res = await doFetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: ctrl.signal,
      });
      const latencyMs = Math.round(performance.now() - t0);
      if (!res.ok) {
        const errCode = target.protocol === 'ollama' && res.status === 404
          ? `model_not_installed:${target.model}`
          : `http_${res.status}`;
        return { ok: false, error: errCode, provider: target.providerName, model: target.model, latencyMs };
      }
      const data = await res.json();
      const rawContent = target.protocol === 'ollama'
        ? data?.message?.content
        : data?.choices?.[0]?.message?.content;
      const parsed = extractJsonFromLlmText(rawContent);
      const plan = normalizeLlmPlan(parsed, petKinds, Array.isArray(lines) ? lines.length : 0);
      if (!plan) {
        return { ok: false, error: 'invalid_json_plan', provider: target.providerName, model: target.model, latencyMs };
      }
      return { ok: true, plan, provider: target.providerName, model: target.model, latencyMs };
    } catch (err) {
      const latencyMs = Math.round(performance.now() - t0);
      return {
        ok: false,
        error: err?.name === 'AbortError' ? 'aborted_or_timeout' : String(err?.message || err || 'request_failed'),
        provider: target.providerName,
        model: target.model,
        latencyMs,
      };
    } finally {
      clearTimeout(timer);
      if (activeController === ctrl) activeController = null;
    }
  }

  async function testConnection({ endpoint = DEFAULT_OLLAMA_ENDPOINT, model = DEFAULT_MODEL } = {}) {
    return analyze({
      trigger: 'connection-test',
      turns: [{ role: 'user', text: '测试通过啦，太棒了！' }],
      lines: [{ i: 0, role: 'user', kind: 'textLine', text: '测试通过啦，太棒了！' }],
      petKinds: ['clawd', 'cat', 'dragon', 'whale'],
      endpoint,
      model,
      timeoutMs: 9000,
    });
  }

  function dispose() {
    for (const c of [activeController, probeController]) {
      if (c) { try { c.abort(); } catch {} }
    }
    activeController = probeController = null;
  }

  return { probeModels, analyze, testConnection, dispose };
}
