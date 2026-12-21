// Ch30 (mascotRoam 全窗口文字平台跳跃与语义感知桌宠) 独立通道编译器：关闭态严格 0 编译 / 0 注入 / 0 常驻内存
'use strict';

const path = require('path');
const { serializeJsonForEval } = require('../utils/fs-safe.cjs');
const { DEFAULT_CONFIG, reconcileConfigAliases } = require('../config/schema.cjs');
const { readCompiledChannelAssets, unwrapConfigAndOpts, minifyFiles } = require('./channel-assets.cjs');
const { minifySingleSource } = require('../compiler/js-string-pool.cjs');
const { CHANNEL_MAIN_FRAME_HOST_GUARD } = require('./host-guard.cjs');
const { tagChannelExpressionHash } = require('./channel-spec.cjs');

const DEFAULT_ROOT_DIR = path.resolve(__dirname, '..', '..');
const STANDALONE_MEM_CACHE = new Map();
const MAX_STANDALONE_CACHE_ENTRIES = 16;

const MASCOT_ROAM_FILES = Object.freeze([
  'vendor/mascot-roam/mascot-roam-styles.js',
  'vendor/mascot-roam/mascot-roam-view-clip.js',
  'vendor/mascot-roam/mascot-roam-panes.js',
  'vendor/mascot-roam/mascot-roam-media.js',
  'vendor/mascot-roam/mascot-terrain-scanner.js',
  'vendor/mascot-roam/mascot-roam-stack.js',
  'vendor/mascot-roam/mascot-roam-physics.js',
  'vendor/mascot-roam/mascot-brain-director.js',
  'vendor/mascot-roam/mascot-roam-events.js',
  'vendor/mascot-roam/mascot-roam-acts.js',
  'vendor/mascot-roam/mascot-roam-client.js',
]);

const MASCOT_ROAM_CONFIG_KEYS = Object.freeze([
  'mascot',
  'mascotRoam',
  'mascotRoamActivity',
  'mascotBrain',
  'mascotBrainEndpoint',
  'mascotBrainModel',
  'mascotRoamShortcut',
  'motionLevel',
  'performanceMode',
  'ignoreReducedMotion',
  'language',
  'lang',
  'features',
]);

const MASCOT_ROAM_CLEANUP_SNIPPET = `
      try { ((typeof window !== 'undefined' && window.__agPrismMascotRoamPending) || globalThis.__agPrismMascotRoamPending)?.(); } catch {}
      try { ((typeof window !== 'undefined' && window.__agPrismMascotRoam) || globalThis.__agPrismMascotRoam)?.destroy?.(); } catch {}
      try { document.getElementById?.('ag-prism-mascot-roam-css')?.remove?.(); } catch {}
      try { document.querySelectorAll?.('[data-ag-prism-mascot-roam-owned="1"], .ag-roam-stage, .ag-roam-scroll-layer')?.forEach?.((n) => n.remove?.()); } catch {}
      try { document.querySelectorAll?.('[data-ag-roam-scroll-host="1"]')?.forEach?.((n) => n.removeAttribute?.('data-ag-roam-scroll-host')); } catch {}
      try {
        const de = document.documentElement;
        if (de) {
          de.removeAttribute?.('data-ag-prism-mascot-roam');
          de.removeAttribute?.('data-ag-roam-active');
        }
      } catch {}
      for (const k of [
        '__agPrismMascotRoam',
        '__agPrismMascotRoamFactory',
        '__agPrismMascotRoamPending',
        '__agPrismMascotRoamResolve',
        '__agPrismMascotRoamStyles',
        '__agPrismMascotRoamViewClip',
        '__agPrismMascotRoamPanes',
        '__agPrismMascotRoamMedia',
        '__agPrismMascotTerrain',
        '__agPrismMascotRoamStack',
        '__agPrismMascotRoamPhysics',
        '__agPrismMascotBrainDirector',
        '__agPrismMascotRoamEvents',
        '__agPrismMascotRoamActs',
      ]) {
        try { if (typeof window !== 'undefined') delete window[k]; } catch {}
        try { delete globalThis[k]; } catch {}
      }`;

const MASCOT_ROAM_REMOVE_EXPRESSION = `(() => {${MASCOT_ROAM_CLEANUP_SNIPPET}
  return { ok: true, status: 'off' };
})()`;

function isMascotRoamEnabledCfg(cfg) {
  if (!cfg || typeof cfg !== 'object') return true;
  if (cfg.features && cfg.features.mascot === false) return false;
  if (cfg.mascot === 'off' || cfg.mascot === false) return false;
  return cfg.mascotRoam !== 'off' && cfg.mascotRoam !== false;
}

function pickMascotRoamCfg(cfg) {
  const act = cfg.mascotRoamActivity;
  const brain = cfg.mascotBrain;
  return {
    mascot: String(cfg.mascot || 'crab'),
    mascotRoam: cfg.mascotRoam === 'off' || cfg.mascotRoam === false ? 'off' : 'on',
    mascotRoamActivity: act === 'calm' || act === 'lively' ? act : 'balanced',
    mascotBrain: brain === 'local' || brain === 'off' ? brain : 'auto',
    mascotBrainEndpoint: String(cfg.mascotBrainEndpoint || 'http://127.0.0.1:11434').slice(0, 200),
    mascotBrainModel: String(cfg.mascotBrainModel || 'qwen3:4b').slice(0, 120),
    mascotRoamShortcut: String(cfg.mascotRoamShortcut || 'Alt+Shift+M').slice(0, 40),
    motionLevel: String(cfg.motionLevel || 'ultra'),
    performanceMode: String(cfg.performanceMode || 'balanced'),
    ignoreReducedMotion: Boolean(cfg.ignoreReducedMotion),
    language: String(cfg.language || cfg.lang || 'auto'),
  };
}

let cachedWrapper = '';
function getMinifiedWrapper() {
  if (cachedWrapper) return cachedWrapper;
  const tpl = `(() => {
  try {
${CHANNEL_MAIN_FRAME_HOST_GUARD}
    const isChannelOn = (c) => {
      if (!c) return true;
      if (c.features && c.features.mascot === false) return false;
      if (c.mascot === 'off' || c.mascot === false) return false;
      return c.mascotRoam !== 'off' && c.mascotRoam !== false;
    };
    const cleanupChannel = () => {${MASCOT_ROAM_CLEANUP_SNIPPET}};
    const getLiveCfg = () => {
      try {
        const api = (typeof window !== 'undefined' && (window.__agPrism || window.__agClaudeStyle)) || globalThis.__agPrism || globalThis.__agClaudeStyle;
        const st = api?.getState?.();
        return st && st.cfg && typeof st.cfg === 'object' ? st.cfg : null;
      } catch { return null; }
    };
    const bootCfg = __BC__;
    const targetHash = __TH__;
    const GKEY = '__agPrismMascotRoam';
    const FKEY = '__agPrismMascotRoamFactory';
    const PKEY = '__agPrismMascotRoamPending';
    const mountOrReuse = () => {
      if (needDomMarkerOnReady && !hasDomMarker() && (isPlainHttpLocalhost || !/\\bantigravity\\b/i.test(String(document.title || '')))) {
        return { ok: false, status: 'skipped-non-host' };
      }
      const liveCfg = getLiveCfg();
      const effectiveCfg = liveCfg ? Object.assign({}, bootCfg, liveCfg) : bootCfg;
      if (liveCfg && !isChannelOn(effectiveCfg)) {
        cleanupChannel();
        return { ok: true, status: 'off', skippedByLiveCfg: true };
      }
      const resolvedLang = effectiveCfg.language || effectiveCfg.lang || 'auto';
      const syncOpts = Object.assign({}, effectiveCfg, { enabled: true, lang: resolvedLang, language: resolvedLang });
      const existing = (typeof window !== 'undefined' && window[GKEY]) || globalThis[GKEY];
      if (existing && !existing.getDebugState?.()?.destroyed && existing.getStatus?.()?.status !== 'destroyed' && existing.__prismCodeHash === targetHash) {
        try { existing.sync?.(syncOpts); } catch { return { ok: false, status: 'reuse-sync-failed', codeHash: targetHash }; }
        return { ok: true, reused: true, codeHash: targetHash };
      }
      cleanupChannel();
      __RAW_BODY__;
      let mounted = (typeof window !== 'undefined' && window[GKEY]) || globalThis[GKEY];
      const factory = (typeof window !== 'undefined' && window[FKEY]) || globalThis[FKEY];
      if (!mounted && typeof factory === 'function') {
        const rootWin = typeof window !== 'undefined' ? window : globalThis;
        mounted = factory(Object.assign({}, syncOpts, { window: rootWin, document, root: rootWin, doc: document, win: rootWin, config: syncOpts, syncOpts }));
      }
      if (!mounted || typeof mounted !== 'object') {
        cleanupChannel();
        return { ok: false, status: 'mount-failed', codeHash: targetHash };
      }
      mounted.__prismCodeHash = targetHash;
      try { if (typeof window !== 'undefined') window[GKEY] = mounted; } catch {}
      try { globalThis[GKEY] = mounted; } catch {}
      mounted.sync?.(syncOpts);
      return { ok: true, status: 'mounted', codeHash: targetHash };
    };
    if ((needDomMarkerOnReady || !document.documentElement) && typeof document.addEventListener === 'function') {
      let cancelled = false;
      const cancelPending = () => {
        cancelled = true;
        try { document.removeEventListener?.('DOMContentLoaded', onReady); } catch {}
        try { if (typeof window !== 'undefined' && window[PKEY] === cancelPending) delete window[PKEY]; } catch {}
        try { if (globalThis[PKEY] === cancelPending) delete globalThis[PKEY]; } catch {}
      };
      const onReady = () => { if (cancelled) return; cancelPending(); try { mountOrReuse(); } catch {} };
      try { ((typeof window !== 'undefined' && window[PKEY]) || globalThis[PKEY])?.(); } catch {}
      try { if (typeof window !== 'undefined') window[PKEY] = cancelPending; } catch {}
      try { globalThis[PKEY] = cancelPending; } catch {}
      document.addEventListener('DOMContentLoaded', onReady, { once: true });
      return { ok: true, status: 'deferred', codeHash: targetHash };
    }
    return mountOrReuse();
  } catch (err) {
    return __ERR_BND__(err);
  }
})()`;
  cachedWrapper = minifySingleSource(tpl, { allowMemberProps: false })
    .replace(/__ERR_BND__\(([^)]+)\)/, (_, v) => `{ ok: false, status: 'error', channel: 'mascotRoam', error: String(${v} && ${v}.message || ${v}).slice(0, 300), stack: String(${v} && ${v}.stack || '').slice(0, 600) }`);
  return cachedWrapper;
}

function createCh30MascotRoamBuilders({ rootDir = DEFAULT_ROOT_DIR, readConfig = null, bundleCache = null } = {}) {
  const resolveCfg = (rawConfig) => {
    if (rawConfig && typeof rawConfig === 'object') return reconcileConfigAliases(rawConfig);
    if (typeof readConfig === 'function') return reconcileConfigAliases(readConfig());
    return reconcileConfigAliases(DEFAULT_CONFIG);
  };

  function shouldEnableMascotRoam(config = null) {
    return isMascotRoamEnabledCfg(resolveCfg(config));
  }

  function buildMascotRoamChannel(config = null, opts = null) {
    const { resolvedCfg, resolvedOpts } = unwrapConfigAndOpts(config, opts, MASCOT_ROAM_CONFIG_KEYS);
    const cfg = resolveCfg(resolvedCfg);
    if (!isMascotRoamEnabledCfg(cfg)) return '';
    const { minRuntime, codeHash } = readCompiledChannelAssets({
      standalone: STANDALONE_MEM_CACHE,
      limit: MAX_STANDALONE_CACHE_ENTRIES,
      channelName: 'mascotRoam',
      relFiles: MASCOT_ROAM_FILES,
      baseRootDir: rootDir,
      bundleCache,
      opts: resolvedOpts,
      compile: (sources) => getMinifiedWrapper().replace('__RAW_BODY__', () => minifyFiles(sources)),
    });
    if (!minRuntime || !codeHash) return '';
    const bootCfgJson = serializeJsonForEval(pickMascotRoamCfg(cfg));
    const hashJson = serializeJsonForEval(codeHash);
    return tagChannelExpressionHash(
      minRuntime.replace('__BC__', () => bootCfgJson).replace('__TH__', () => hashJson),
      codeHash
    );
  }

  function clearMascotRoamMemCache() {
    for (const k of STANDALONE_MEM_CACHE.keys()) {
      if (k.startsWith('mascotRoam:')) STANDALONE_MEM_CACHE.delete(k);
    }
    try { bundleCache?.setChannelMemCache?.('mascotRoam', null); } catch {}
  }

  return {
    shouldEnableMascotRoam,
    buildMascotRoamChannel,
    clearMascotRoamMemCache,
    MASCOT_ROAM_REMOVE_EXPRESSION,
  };
}

const standalone = createCh30MascotRoamBuilders();

module.exports = {
  MASCOT_ROAM_FILES,
  createCh30MascotRoamBuilders,
  shouldEnableMascotRoam: standalone.shouldEnableMascotRoam,
  buildMascotRoamChannel: standalone.buildMascotRoamChannel,
  clearMascotRoamMemCache: standalone.clearMascotRoamMemCache,
  MASCOT_ROAM_REMOVE_EXPRESSION,
};
