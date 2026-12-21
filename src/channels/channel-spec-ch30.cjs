// Ch30 (mascotRoam) 独立通道静态规格定义（保持 channel-specs.cjs 严格 <= 40 KB）
'use strict';

const { defineSpec } = require('./channel-spec.cjs');
const { stdProbe } = require('./channel-specs-assets.cjs');

const MASCOT_ROAM_SPEC = defineSpec({
  id: 'mascotRoam',
  channelNumber: 30,
  order: 300,
  tier: 'addon',
  topLevelPack: true,
  label: 'Full-Window Text Roaming & Semantic Mascot Brain',
  configKeys: [
    'mascot', 'mascotRoam', 'mascotRoamActivity', 'mascotBrain',
    'mascotBrainEndpoint', 'mascotBrainModel', 'mascotRoamShortcut',
    'motionLevel', 'performanceMode', 'language',
  ],
  files: [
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
  ],
  mountGlobal: '__agPrismMascotRoam',
  bindingConst: 'MASCOT_ROAM_BINDING',
  respectSkippedByLiveCfg: true,
  tracksSkippedNonHost: true,
  budgetBytes: 184 * 1024,
  probeLines: stdProbe(
    'hasMascotRoam',
    'mascotRoamCodeHash',
    '__agPrismMascotRoam',
    "!$g.getDebugState?.()?.destroyed && $g.getStatus?.()?.status !== 'destroyed'"
  ),
  fieldOverrides: {
    skippedField: 'mascotRoamSkipped',
    bindingAddedField: 'mascotRoamBindingAdded',
    cdpShouldFn: 'shouldEnableMascotRoam',
    cdpBuildFn: 'buildMascotRoamChannel',
    cdpRemoveConst: 'MASCOT_ROAM_REMOVE_EXPRESSION',
  },
  defaultShouldEnable: (cfg) =>
    cfg?.features?.mascot !== false &&
    cfg?.mascot !== 'off' &&
    cfg?.mascot !== false &&
    cfg?.mascotRoam !== 'off' &&
    cfg?.mascotRoam !== false,
  cfgSig: (cfg) =>
    cfg?.features?.mascot === false ||
    cfg?.mascot === 'off' ||
    cfg?.mascot === false ||
    cfg?.mascotRoam === 'off' ||
    cfg?.mascotRoam === false
      ? 'off'
      : `on:${String(cfg?.mascot || 'crab')}:${String(cfg?.mascotRoamActivity || 'balanced')}:${String(cfg?.mascotBrain || 'auto')}:${String(cfg?.mascotBrainModel || 'qwen3:4b')}:${String(cfg?.mascotRoamShortcut || 'Alt+Shift+M')}`,
});

module.exports = { MASCOT_ROAM_SPEC };
