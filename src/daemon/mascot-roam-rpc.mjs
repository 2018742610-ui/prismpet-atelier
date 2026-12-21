// Ch30 Mascot Roam CDP Binding RPC Handler (__agPrismMascotRoamRpc)
import path from 'node:path';
import {
  MASCOT_ROAM_ALLOWED_ACTIONS,
  MASCOT_ROAM_MAX_PAYLOAD_BYTES,
} from './constants.mjs';
import { formatJsonArgForEval, serializeJsonForEval } from './fs-atomic.mjs';
import { createMascotBrainService } from './mascot-brain-service.mjs';

const isPlainObject = (v) => Boolean(v && typeof v === 'object' && !Array.isArray(v));
const BRAIN_SVC_BY_KEY = new Map();

export function getMascotBrainService(configDir = '') {
  const key = String(configDir || 'default');
  let svc = BRAIN_SVC_BY_KEY.get(key);
  if (!svc) {
    svc = createMascotBrainService({ configDir });
    BRAIN_SVC_BY_KEY.set(key, svc);
  }
  return svc;
}

export async function executeMascotBrainAction(action, payload = {}, opts = {}) {
  const act = String(action || '').trim();
  if (!MASCOT_ROAM_ALLOWED_ACTIONS.has(act)) {
    return { ok: false, error: `unknown_action:${act || 'empty'}` };
  }
  const svc = opts.service || getMascotBrainService(opts.configDir || '');
  if (act === 'probe-models') {
    return svc.probeModels({ endpoint: payload.endpoint });
  }
  if (act === 'test-connection') {
    return svc.testConnection({ endpoint: payload.endpoint, model: payload.model });
  }
  return svc.analyze({
    trigger: payload.trigger,
    turns: payload.turns,
    lines: payload.lines,
    petKinds: payload.petKinds,
    endpoint: payload.endpoint,
    model: payload.model,
  });
}

export async function handleMascotRoamRpcBinding(
  rpc,
  entry,
  payload,
  executionContextId,
  { isTrustedHostContext, sendFireAndForgetEval } = {}
) {
  if (typeof isTrustedHostContext !== 'function' || typeof sendFireAndForgetEval !== 'function') return;

  const initialCtx =
    typeof executionContextId === 'number' ? entry?.contextFrames?.get?.(executionContextId) : undefined;
  const expectedDocGen = typeof entry?.sidebarDocument === 'number' ? entry.sidebarDocument : null;
  const checkCtx = () =>
    isTrustedHostContext(entry, executionContextId, expectedDocGen, {
      expectedContext: initialCtx,
      requireTrackedFrames: true,
    });
  if (!checkCtx()) return;

  if (
    typeof payload !== 'string' ||
    payload.length > MASCOT_ROAM_MAX_PAYLOAD_BYTES ||
    Buffer.byteLength(payload, 'utf8') > MASCOT_ROAM_MAX_PAYLOAD_BYTES
  ) {
    return;
  }

  let parsed;
  try { parsed = JSON.parse(payload); } catch { return; }
  if (!isPlainObject(parsed)) return;

  const rawReqId = parsed.reqId !== undefined ? parsed.reqId : parsed.id;
  const reqId = Number.isSafeInteger(rawReqId) && rawReqId >= 0 ? rawReqId : null;
  if (reqId === null) return;

  const sendResolve = async (res, raw = false) => {
    const safeId = Number(reqId) | 0;
    const rExpr = raw ? serializeJsonForEval(res) : formatJsonArgForEval(res);
    const expr = `window.__agPrismMascotRoamResolve?.(${safeId}, ${rExpr})`;
    await sendFireAndForgetEval(entry.session, expr, executionContextId);
  };

  const cdp = typeof rpc?.getCdp === 'function' ? rpc.getCdp() : null;
  const readableCfg = typeof cdp?.readConfig === 'function' ? cdp.readConfig() : null;
  const configDir = typeof cdp?.CONFIG_PATH === 'string' && cdp.CONFIG_PATH.trim()
    ? path.dirname(path.resolve(cdp.CONFIG_PATH))
    : '';

  const enabled = typeof cdp?.shouldEnableMascotRoam === 'function'
    ? cdp.shouldEnableMascotRoam(readableCfg)
    : !readableCfg || (readableCfg.mascotRoam !== 'off' && readableCfg.mascot !== 'off');
  if (!enabled && parsed.action === 'analyze') {
    const offRes = { ok: false, error: 'mascot_roam_disabled' };
    if (checkCtx()) await sendResolve(offRes, true);
    return offRes;
  }

  const result = await executeMascotBrainAction(parsed.action, {
    ...parsed,
    endpoint: parsed.endpoint || readableCfg?.mascotBrainEndpoint,
    model: parsed.model || readableCfg?.mascotBrainModel,
  }, { configDir });

  if (checkCtx()) await sendResolve(result, false);
  return result;
}

export async function handleMascotRoamDockAction(act, payload, ctx, baseDir, configDir, readCurrentConfig, evalInHostContext) {
  const curCfg = readCurrentConfig(ctx, baseDir);
  if (act === 'mascot-brain-probe') {
    return executeMascotBrainAction('probe-models', { endpoint: payload.endpoint || curCfg.mascotBrainEndpoint }, { configDir });
  }
  if (act === 'mascot-brain-test') {
    return executeMascotBrainAction('test-connection', {
      endpoint: payload.endpoint || curCfg.mascotBrainEndpoint,
      model: payload.model || curCfg.mascotBrainModel,
    }, { configDir });
  }
  const res = await evalInHostContext(
    ctx,
    '(() => { const m = window.__agPrismMascotRoam; if (!m) return { ok: false, reason: "not_mounted" }; m.toggleRecall(); return { ok: true, status: m.getStatus?.() }; })()',
    2000
  );
  return isPlainObject(res) ? res : { ok: false, reason: 'not_mounted' };
}
