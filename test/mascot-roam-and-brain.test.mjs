// Ch30 Full-Window Text-Platforming & Semantic Mascot Brain Unit Tests
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import {
  BEHAVIOR_JSON_SCHEMA,
  VALID_POSES,
  createMascotBrainService,
  detectProtocol,
  extractJsonFromLlmText,
  normalizeLlmPlan,
  redactTextSnippet,
} from '../src/daemon/mascot-brain-service.mjs';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');
const cdp = require(path.join(ROOT, 'cdp.js'));
const terrainMod = require(path.join(ROOT, 'vendor/mascot-roam/mascot-terrain-scanner.js'));
const stackMod = require(path.join(ROOT, 'vendor/mascot-roam/mascot-roam-stack.js'));
const physicsMod = require(path.join(ROOT, 'vendor/mascot-roam/mascot-roam-physics.js'));
const brainMod = require(path.join(ROOT, 'vendor/mascot-roam/mascot-brain-director.js'));
const eventsMod = require(path.join(ROOT, 'vendor/mascot-roam/mascot-roam-events.js'));
const actsMod = require(path.join(ROOT, 'vendor/mascot-roam/mascot-roam-acts.js'));
const viewClipMod = require(path.join(ROOT, 'vendor/mascot-roam/mascot-roam-view-clip.js'));
const panesMod = require(path.join(ROOT, 'vendor/mascot-roam/mascot-roam-panes.js'));
const mediaMod = require(path.join(ROOT, 'vendor/mascot-roam/mascot-roam-media.js'));
const stylesMod = require(path.join(ROOT, 'vendor/mascot-roam/mascot-roam-styles.js'));
const clientFactory = require(path.join(ROOT, 'vendor/mascot-roam/mascot-roam-client.js'));

test('Ch30 mascotRoam channel compiles within budget when enabled and returns 0 B when disabled', () => {
  const ch = cdp.findChannel('mascotRoam');
  assert.ok(ch, 'mascotRoam channel must be registered in CHANNEL_REGISTRY');

  const onCfg = { ...cdp.DEFAULT_CONFIG, mascot: 'quad', mascotRoam: 'on' };
  assert.equal(ch.shouldEnable(onCfg), true);
  const expr = ch.build(onCfg, { noDiskCache: true });
  assert.ok(expr.length > 0 && Buffer.byteLength(expr, 'utf8') <= ch.budgetBytes);

  for (const offCfg of [
    { ...cdp.DEFAULT_CONFIG, mascot: 'quad', mascotRoam: 'off' },
    { ...cdp.DEFAULT_CONFIG, mascot: 'off', mascotRoam: 'on' },
    { ...cdp.DEFAULT_CONFIG, mascot: 'quad', mascotRoam: 'on', hiddenDockTabs: 'mascot', features: { mascot: false } },
  ]) {
    assert.equal(ch.shouldEnable(offCfg), false);
    assert.equal(ch.build(offCfg, { noDiskCache: true }), '');
  }
});

test('Dynamic typography-aware scaling adapts continuously to fontSize / lineHeight', () => {
  const smallCode = terrainMod.computeScaleForLedge({ kind: 'code', fontSize: 12, lineHeight: 18 });
  const bodyLine = terrainMod.computeScaleForLedge({ kind: 'textLine', fontSize: 14, lineHeight: 22 });
  const largeBody = terrainMod.computeScaleForLedge({ kind: 'textLine', fontSize: 18, lineHeight: 28 });
  const heading = terrainMod.computeScaleForLedge({ kind: 'heading', fontSize: 28, lineHeight: 36 });
  const composer = terrainMod.computeScaleForLedge({ kind: 'composer', fontSize: 14, lineHeight: 30 });

  assert.ok(smallCode >= terrainMod.MIN_SCALE && smallCode < bodyLine, `smallCode=${smallCode} < bodyLine=${bodyLine}`);
  assert.ok(bodyLine < largeBody, `bodyLine=${bodyLine} < largeBody=${largeBody}`);
  assert.ok(largeBody <= heading && heading <= terrainMod.MAX_SCALE, `heading=${heading}`);
  assert.equal(composer, 1);
});

test('Velocity-aware scroll wakes sleeping pet mid-scroll and smoothly glides on fast scroll', () => {
  const ledge = {
    id: 'ln-0',
    kind: 'textLine',
    role: 'assistant',
    inViewport: true,
    x1: 120,
    x2: 520,
    y: 260,
    lineHeight: 22,
    scale: 0.67,
    anchorEl: null,
  };
  const terrain = {
    winW: 1200,
    winH: 800,
    vpRect: { left: 80, top: 60, right: 900, bottom: 640, width: 820, height: 580 },
    composerLedge: { id: 'composer-roof', kind: 'composer', inViewport: false, x1: 140, x2: 860, y: 680, scale: 1 },
    floorLedge: { id: 'window-floor', kind: 'floor', inViewport: false, x1: 16, x2: 1184, y: 796, scale: 1 },
    textLedges: [ledge],
    ledges: [ledge],
    walls: [{ id: 'wall-left', side: 'left', x: 0, y1: 44, y2: 778 }],
  };

  const pet = physicsMod.createPetEntity('roam-cat', 'cat', 300, 260, { ledge, now: 1000 });
  pet.state = physicsMod.STATES.SLEEP_ON_LINE;
  pet.pose = 'sleep';

  // 1) Gentle upward text push wakes the sleeping pet mid-scroll
  physicsMod.handleViewportScroll([pet], terrain, () => ({ x1: 120, x2: 520, y: 248, connected: true }), 12, 80, 1100);
  assert.equal(pet.state, physicsMod.STATES.WAKE_ON_SCROLL);
  assert.equal(pet.pose, 'yawn');
  assert.equal(pet.y, 248);

  // 2) Rapid scroll transitions an awake pet near top into gentle FALL_GLIDE (no robotic snap)
  pet.state = physicsMod.STATES.IDLE;
  physicsMod.handleViewportScroll([pet], terrain, () => ({ x1: 120, x2: 520, y: 68, connected: true }), 180, 620, 1250);
  assert.equal(pet.state, physicsMod.STATES.FALL_GLIDE);
  assert.equal(pet.sym, 'sweat');

  // 3) Wall climb attaches cleanly to side edge
  const climbed = physicsMod.startWallClimb(pet, terrain.walls[0], 300, 1400);
  assert.equal(climbed, true);
  assert.equal(pet.state, physicsMod.STATES.CLIMB_WALL);
  assert.equal(pet.x, 14);
});

test('Strict glyph bounds prevent floating past text end and navigateToLedge hops max 1-2 lines per step', () => {
  const textLedges = [
    { id: 'ln-0', kind: 'textLine', role: 'assistant', inViewport: true, x1: 120, x2: 340, y: 120, lineHeight: 24, scale: 0.7 },
    { id: 'ln-1', kind: 'textLine', role: 'assistant', inViewport: true, x1: 120, x2: 360, y: 168, lineHeight: 24, scale: 0.7 },
    { id: 'ln-2', kind: 'textLine', role: 'assistant', inViewport: true, x1: 120, x2: 320, y: 216, lineHeight: 24, scale: 0.7 },
    { id: 'ln-3', kind: 'textLine', role: 'assistant', inViewport: true, x1: 120, x2: 380, y: 264, lineHeight: 24, scale: 0.7 },
    { id: 'ln-4', kind: 'textLine', role: 'assistant', inViewport: true, x1: 120, x2: 350, y: 312, lineHeight: 24, scale: 0.7 },
  ];
  const terrain = { winW: 1200, winH: 800, textLedges, ledges: textLedges, walls: [] };

  // 1) Never float outside rendered glyphs [x1, x2] even if given an out-of-bounds target X
  const pet = physicsMod.createPetEntity('roam-whale', 'whale', 200, 312, { ledge: textLedges[4], now: 1000 });
  physicsMod.landPetOnLedge(pet, textLedges[4], 520, 1050);
  assert.ok(pet.x >= textLedges[4].x1 && pet.x <= textLedges[4].x2, `pet.x=${pet.x} must stay inside [${textLedges[4].x1}, ${textLedges[4].x2}]`);
  const restX = physicsMod.pickRestX(textLedges[4], 999, 0.7);
  assert.ok(restX >= textLedges[4].x1 && restX <= textLedges[4].x2, `restX=${restX} must stay inside rendered text`);

  // 2) Navigating from y=312 to y=120 (192px / ~8 lines) must break into stepping-stone hops of <= MAX_SINGLE_HOP_DY
  const ok = physicsMod.navigateToLedge(pet, textLedges[0], 220, 1100, { terrain });
  assert.equal(ok, true);
  assert.ok(pet.jump, 'first hop should start immediately');
  assert.ok(Math.abs(pet.jump.y1 - pet.jump.y0) <= physicsMod.MAX_SINGLE_HOP_DY, `first hop dy=${Math.abs(pet.jump.y1 - pet.jump.y0)} must be <= ${physicsMod.MAX_SINGLE_HOP_DY}`);
  assert.ok(pet.routeQueue.length >= 2, `multi-line climb should queue intermediate steps, got ${pet.routeQueue.length}`);
});

test('Non-overlap stacking (max 2, passing allowed), composer keep-out, and zero-lag compositor scroll coords', () => {
  const narrowLedge = { id: 'ln-narrow', kind: 'textLine', role: 'assistant', inViewport: true, x1: 200, x2: 244, y: 300, lineHeight: 22, scale: 0.7 };
  const vpEl = { scrollLeft: 0, scrollTop: 500 };
  const terrain = {
    winW: 1200,
    winH: 800,
    viewportEl: vpEl,
    vpRect: { left: 100, top: 40, right: 900, bottom: 760, width: 800, height: 720 },
    composerRect: { left: 300, top: 760, right: 900, bottom: 860 },
    composerLedge: { id: 'composer-roof', kind: 'composer', inViewport: false, x1: 312, x2: 888, y: 759, scale: 1 },
    textLedges: [narrowLedge],
    ledges: [narrowLedge],
    walls: [],
  };

  // 1) Two stationary pets on same narrow spot stack cleanly (B on top of A's head, ZERO body overlap)
  const a = physicsMod.createPetEntity('roam-dragon', 'dragon', 222, 300, { ledge: narrowLedge, now: 1000 });
  const b = physicsMod.createPetEntity('roam-whale', 'whale', 222, 300, { ledge: narrowLedge, now: 1000 });
  a.inViewport = b.inViewport = true;
  a.scale = a.targetScale = b.scale = b.targetScale = 0.7;
  stackMod.syncPetScrollCoords(a, terrain);
  stackMod.syncPetScrollCoords(b, terrain);
  stackMod.resolvePetOverlapAndStacking([a, b], terrain, physicsMod, 1100);
  assert.equal(b.stackedOn, a.id, 'second stationary pet at exact same spot should stack cleanly on head');
  assert.ok(b.y < a.y - 12, `stacked rider y=${b.y} must sit cleanly above holder y=${a.y}`);

  // 2) Walking pet passing by is transiently allowed (NOT forcibly stacked while WALK_LEDGE)
  const walker = physicsMod.createPetEntity('roam-cat', 'cat', 222, 300, { ledge: narrowLedge, now: 1000 });
  walker.state = physicsMod.STATES.WALK_LEDGE;
  stackMod.resolvePetOverlapAndStacking([a, walker], terrain, physicsMod, 1150);
  assert.equal(walker.stackedOn, null, 'passing walker should not be forcibly stacked');

  // 3) Hard composer keep-out zone forbids pets from entering inside typing input box
  const intruder = physicsMod.createPetEntity('roam-clawd', 'clawd', 520, 815, { now: 1000 });
  intruder.state = physicsMod.STATES.FALL_GLIDE;
  stackMod.enforceComposerKeepOut(intruder, terrain, physicsMod, 1200);
  assert.ok(intruder.y <= terrain.composerRect.top - 1, `pet y=${intruder.y} must stay at/above composer roof ${terrain.composerRect.top - 1}`);

  // 4) Compositor scroll coords remain invariant during rapid scroll (0ms GPU lock)
  const savedScrollY = a.scrollY;
  vpEl.scrollTop = 620;
  stackMod.screenFromScrollCoords(a, terrain);
  assert.equal(a.scrollY, savedScrollY, 'scrollY stays invariant in scroll-content coordinates');
  assert.equal(a.y, 180, 'screen Y updates via pure arithmetic with zero layout reflow');
});

test('Tier 1 local semantic engine and 4-pet personality director output pure body language plans', () => {
  const ledges = [
    { id: 'ln-0', kind: 'textLine', role: 'user', textSnippet: '这里一直报错 TypeError 卡住了', x1: 100, x2: 420, y: 200, scale: 0.7 },
    { id: 'ln-1', kind: 'code', role: 'code', textSnippet: 'TypeError: cannot read properties of undefined', x1: 100, x2: 560, y: 260, scale: 0.6 },
  ];

  const bugPlan = brainMod.analyzeLocalContext(
    [{ role: 'user', text: '这里一直报错 TypeError 卡住了，怎么修呀' }],
    ledges,
    { petKinds: ['clawd', 'cat', 'dragon', 'whale'], hour: 15 }
  );
  assert.equal(bugPlan.mood, 'frustrated');
  assert.equal(bugPlan.scene, 'inspect_bug');
  assert.ok(bugPlan.actors.some((a) => a.pet === 'clawd'), 'clawd inspector should respond to errors');
  assert.equal(bugPlan.targetLineIndex, 1);

  const winPlan = brainMod.analyzeLocalContext(
    [{ role: 'user', text: '太棒了！所有测试都通过搞定啦！' }],
    [{ id: 'ln-0', kind: 'textLine', role: 'user', textSnippet: '太棒了！所有测试都通过搞定啦！', x1: 100, x2: 400, y: 200, scale: 0.7 }],
    { petKinds: ['clawd', 'cat', 'dragon', 'whale'], hour: 15 }
  );
  assert.equal(winPlan.mood, 'excited');
  assert.equal(winPlan.scene, 'celebrate');
  assert.ok(winPlan.actors.length >= 2, 'high excitement should trigger multi-pet ensemble');
  assert.ok(winPlan.actors.some((a) => a.pet === 'dragon' && a.pose === 'cheerSticks'));

  // Strict validator strips unknown poses/speech fields and clamps indices
  const validated = brainMod.validateBehaviorPlan(
    {
      mood: 'invalid_mood',
      scene: 'celebrate',
      intensity: 99,
      targetLineIndex: 999,
      speechBubble: 'should be stripped',
      actors: [{ pet: 'cat', move: 'bad_move', pose: 'bad_pose', sym: 'bad_sym' }],
    },
    ['cat'],
    ledges
  );
  assert.equal(validated.mood, 'neutral');
  assert.equal(validated.intensity, 1);
  assert.equal(validated.targetLineIndex, 1);
  assert.equal('speechBubble' in validated, false);
  assert.ok(brainMod.VALID_POSES.has(validated.actors[0].pose));
});

test('Daemon mascot-brain-service supports Ollama native Schema + think:false, OpenAI-compat MLX/Cloud, and security redlines', async () => {
  assert.equal(detectProtocol('http://127.0.0.1:11434').protocol, 'ollama');
  assert.equal(detectProtocol('http://127.0.0.1:1234/v1').protocol, 'openai-compat');
  assert.equal(detectProtocol('https://api.example.com/v1').protocol, 'openai-compat');

  const redacted = redactTextSnippet('Authorization: Bearer secret_token_1234567890abcdef and api_key=mySuperSecretKey123');
  assert.ok(!redacted.includes('secret_token_1234567890abcdef'));
  assert.ok(!redacted.includes('mySuperSecretKey123'));

  const parsedThinking = extractJsonFromLlmText('<think>hmm</think>\n```json\n{"mood":"curious","scene":"read_together","intensity":0.7,"targetLineIndex":0,"actors":[{"pet":"cat","move":"hop_to_line","pose":"tilt","sym":"q"}]}\n```');
  assert.equal(parsedThinking.mood, 'curious');

  // Mock Ollama /api/chat + /api/tags
  const calls = [];
  const mockFetch = async (url, init) => {
    calls.push({ url, body: init?.body ? JSON.parse(init.body) : null });
    if (url.endsWith('/api/tags')) {
      return { ok: true, json: async () => ({ models: [{ name: 'qwen3:4b' }, { name: 'qwen3:1.7b' }] }) };
    }
    return {
      ok: true,
      json: async () => ({
        message: {
          content: JSON.stringify({
            mood: 'excited',
            scene: 'celebrate',
            intensity: 0.9,
            targetLineIndex: 0,
            actors: [{ pet: 'dragon', move: 'gather_line', pose: 'dragonFlame', sym: 'spark' }],
          }),
        },
      }),
    };
  };

  const svc = createMascotBrainService({ fetchImpl: mockFetch });
  const probed = await svc.probeModels({ endpoint: 'http://127.0.0.1:11434' });
  assert.equal(probed.ok, true);
  assert.deepEqual(probed.models, ['qwen3:4b', 'qwen3:1.7b']);

  const res = await svc.analyze({
    trigger: 'user-send',
    turns: [{ role: 'user', text: '搞定啦！' }],
    lines: [{ i: 0, role: 'user', kind: 'textLine', text: '搞定啦！' }],
    petKinds: ['clawd', 'cat', 'dragon', 'whale'],
    endpoint: 'http://127.0.0.1:11434',
    model: 'qwen3:4b',
  });
  assert.equal(res.ok, true);
  assert.equal(res.provider, 'ollama');
  assert.equal(res.plan.mood, 'excited');
  assert.equal(res.plan.actors[0].pet, 'dragon');
  const chatReq = calls.find((c) => c.url.endsWith('/api/chat'));
  assert.equal(chatReq.body.think, false);
  assert.equal(chatReq.body.keep_alive, '5m');
  assert.deepEqual(chatReq.body.format, BEHAVIOR_JSON_SCHEMA);

  // Remote non-loopback plaintext HTTP must be blocked
  const blocked = await svc.analyze({ endpoint: 'http://example.com/v1', model: 'gpt-4o-mini' });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.error, 'insecure_http_blocked');

  const norm = normalizeLlmPlan({ mood: 'tired', scene: 'comfort', intensity: 0.7, targetLineIndex: 0, actors: [{ pet: 'whale', move: 'nuzzle_line', pose: 'nightSip', sym: 'tilde' }] }, ['whale'], 1);
  assert.equal(norm.actors[0].pose, 'nightSip');
});

test('Native host event bridge restores turn-complete celebrations, streaming poses, slash theaters, and typing reactions', () => {
  const now = Date.now();
  const pets = [
    physicsMod.createPetEntity('roam-clawd', 'clawd', 200, 300, { now }),
    physicsMod.createPetEntity('roam-cat', 'cat', 300, 300, { now }),
    physicsMod.createPetEntity('roam-dragon', 'dragon', 400, 300, { now }),
    physicsMod.createPetEntity('roam-whale', 'whale', 500, 300, { now }),
  ];
  const bonds = [];
  const bridge = eventsMod.createHostEventBridge({
    getPets: () => pets,
    getCfg: () => ({ motionLevel: 'ultra' }),
    getTick: () => 42,
    isReducedMotion: () => false,
    recordBond: (id, kind) => bonds.push({ id, kind }),
    scheduleSemantic: () => {},
  });

  // 1) Streaming state drives working camp pet into 'write' pose and resets cleanly when idle
  bridge.onHostState({ streaming: true, hasError: false, camp: 'gemini' });
  bridge.syncStreamingIdlePoses(now);
  assert.equal(pets[1].pose, 'write', 'gemini camp worker (cat) should display write pose while streaming');
  bridge.onHostState({ streaming: false, hasError: false, camp: 'gemini' });
  bridge.syncStreamingIdlePoses(now);
  assert.equal(pets[1].pose, 'idle', 'write pose must clear back to idle once streaming stops');

  // 2) Turn completion triggers all-pet signature celebration + in-place celebration hop
  assert.equal(bridge.onHostEvent('complete', { durationMs: 4200 }), true);
  assert.equal(pets[0].pose, 'salute');
  assert.equal(pets[0].sym, 'heart');
  assert.equal(pets[1].pose, 'happy');
  assert.equal(pets[1].sym, 'spark');
  assert.equal(pets[2].pose, 'dragonFlame');
  assert.equal(pets[2].sym, 'spark');
  assert.equal(pets[3].pose, 'whaleSpout');
  assert.equal(pets[3].sym, 'spark');
  assert.ok(pets.every((p) => Boolean(p.hop)), 'every pet should perform an in-place celebration hop');
  const midHop = eventsMod.evalInPlaceHop(pets[0], pets[0].hop.startAt + pets[0].hop.dur * 0.5);
  assert.ok(midHop.offsetY < -8, `expected negative upward hop offset, got ${midHop.offsetY}`);
  assert.ok(bonds.some((b) => b.id === 'task_complete'));

  // 3) Error streamDone sets worry + sweat across all pets
  assert.equal(bridge.onHostEvent('streamDone', { error: true }), true);
  assert.ok(pets.every((p) => p.pose === 'worry' && p.sym === 'sweat'));

  // 4) Send salute & slash-cmd micro-theaters
  assert.equal(bridge.onHostEvent('send', {}), true);
  assert.equal(pets[1].pose, 'salute');
  assert.equal(pets[1].sym, 'spark');
  assert.equal(bridge.onHostEvent('slash-cmd', { cmd: '/boost' }), true);
  assert.equal(pets[1].pose, 'slashBoost');
  assert.equal(bridge.onHostEvent('code-copied', {}), true);
  assert.equal(pets[1].sym, 'note');

  // 5) Typing reactions (? -> tilt+q, ! -> wow+bang, normal -> write)
  bridge.onUserType('is this working?');
  assert.equal(pets[1].pose, 'tilt');
  assert.equal(pets[1].sym, 'q');
  bridge.onUserType('awesome!');
  assert.equal(pets[1].pose, 'wow');
  assert.equal(pets[1].sym, 'bang');

  // 6) ui-runtime.js forwards notifyMascot, setState, and onUserType to __agPrismMascotRoam
  const uiSrc = fs.readFileSync(path.join(ROOT, 'ui-runtime.js'), 'utf8');
  assert.ok(uiSrc.includes('__agPrismMascotRoam?.onHostEvent?.'), 'ui-runtime.js must forward notifyMascot to roam');
  assert.ok(uiSrc.includes('__agPrismMascotRoam?.onHostState?.'), 'ui-runtime.js must forward setState to roam');
  assert.ok(uiSrc.includes('__agPrismMascotRoam?.onUserType'), 'ui-runtime.js must forward onUserType to roam');

  bridge.dispose();
});

test('View context transitions dock cleanly on narrow Overview pills, hide on Settings, and reset on chat switch', () => {
  const now = 50000;
  const makeEl = () => {
    const attrs = new Map();
    return {
      style: {},
      setAttribute: (k, v) => attrs.set(k, String(v)),
      removeAttribute: (k) => attrs.delete(k),
      getAttribute: (k) => attrs.get(k) ?? null,
    };
  };
  const stageEl = makeEl();
  const scrollLayerEl = makeEl();
  const pets = [
    physicsMod.createPetEntity('roam-clawd', 'clawd', 300, 220, { now }),
    physicsMod.createPetEntity('roam-cat', 'cat', 420, 310, { now }),
    physicsMod.createPetEntity('roam-dragon', 'dragon', 510, 410, { now }),
    physicsMod.createPetEntity('roam-whale', 'whale', 620, 500, { now }),
  ];

  // 1) Overview narrow pill (图一): 4 pets stack 2x2 cleanly inside [610, 810] and stay strictly above pill top
  const narrowPill = { id: 'composer-roof', kind: 'composer', inViewport: false, x1: 610, x2: 810, y: 815, scale: 1 };
  const overviewTerrain = { viewMode: 'composer-only', composerLedge: narrowPill, composerRect: { left: 600, top: 816, right: 820, bottom: 890 }, textLedges: [], ledges: [narrowPill] };
  const chatCtx = { mode: 'chat', convKey: 'chat:/c/aaa:1', composerWidth: 960 };
  const overviewCtx = { mode: 'composer-only', convKey: 'composer-only:/c/aaa:2', composerWidth: 220 };
  const tr1 = viewClipMod.applyViewTransition(chatCtx, overviewCtx, pets, overviewTerrain, physicsMod, stageEl, scrollLayerEl, now);
  assert.equal(tr1.hidden, false);
  assert.equal(tr1.changed, true);
  assert.equal(stageEl.getAttribute('data-view-hidden'), null);
  assert.ok(pets.every((p) => p.viewDocked === true && p.inViewport === false));
  assert.ok(pets.every((p) => p.x >= 610 && p.x <= 810 && p.y <= 815), 'all pets must sit strictly on top of narrow overview pill');
  assert.equal(pets.filter((p) => Boolean(p.stackedOn)).length, 2, '4 pets on narrow 200px pill should stack neatly 2x2');

  // 2) Switching from narrow Overview pill -> Automations / Plugins / Powertools page (no viewport, no composer):
  // Pets stay 100% VISIBLE (NEVER hidden!), and switching between in-app pages keeps positions & applies natural gravity!
  const pageFloor = { id: 'window-floor', kind: 'floor', paneId: 'chat', inViewport: false, x1: 16, x2: 1454, y: 916, scale: 1 };
  const autoLine = { id: 'auto-1', kind: 'textLine', paneId: 'chat', inViewport: true, x1: 420, x2: 880, y: 320, scale: 0.8 };
  const sbItem = { id: 'sb-item', kind: 'sidebar', paneId: 'sidebar', inViewport: true, x1: 20, x2: 240, y: 260, scale: 0.78 };
  const fullComp = { id: 'composer-roof', kind: 'composer', paneId: 'chat', inViewport: false, x1: 400, x2: 1200, y: 800, scale: 1 };
  const newChatCtx = { mode: 'chat', convKey: 'chat:/c/bbb:3', composerWidth: 820 };
  const tr3 = viewClipMod.applyViewTransition(overviewCtx, newChatCtx, pets, { viewMode: 'chat', composerLedge: fullComp, textLedges: [], ledges: [fullComp] }, physicsMod, stageEl, scrollLayerEl, now + 500);
  assert.equal(tr3.hidden, false);
  assert.equal(stageEl.getAttribute('data-view-hidden'), null);
  assert.ok(pets.every((p) => p.viewDocked === false && p.stackedOn === null && p.y === 800));

  // 3) Chat -> Automations -> Plugins -> Chat (the 3 top-left tabs: 自动化 / 插件 / Powertools):
  // ZERO hiding and ZERO forced reset! Sidebar pet stays still, chat pet over matching text stays, composer pet falls gently to floor!
  pets[0].ledge = sbItem; pets[0].paneId = 'sidebar'; pets[0].x = 120; pets[0].y = 260; pets[0].inViewport = true; pets[0].state = physicsMod.STATES.IDLE;
  pets[1].ledge = fullComp; pets[1].paneId = 'chat'; pets[1].x = 1140; pets[1].y = 800; pets[1].inViewport = false; pets[1].state = physicsMod.STATES.IDLE;
  pets[2].ledge = { id: 'ch-ln', kind: 'textLine', paneId: 'chat', inViewport: true, x1: 420, x2: 880, y: 320, scale: 0.8 };
  pets[2].paneId = 'chat'; pets[2].x = 560; pets[2].y = 320; pets[2].inViewport = true; pets[2].state = physicsMod.STATES.IDLE;
  const autoCtx = { mode: 'page', convKey: 'page:/automations:10', composerWidth: 0 };
  const autoTerrain = { viewMode: 'page', panes: [{ id: 'sidebar' }, { id: 'chat' }], composerLedge: null, floorLedge: pageFloor, textLedges: [sbItem, autoLine], ledges: [pageFloor, sbItem, autoLine] };
  const trAuto = viewClipMod.applyViewTransition(newChatCtx, autoCtx, pets, autoTerrain, physicsMod, stageEl, scrollLayerEl, now + 1000);
  assert.equal(trAuto.hidden, false, 'Automations/Plugins/Powertools page must NEVER hide pets');
  assert.equal(stageEl.getAttribute('data-view-hidden'), null);
  assert.equal(pets[0].x, 120, 'sidebar pet stays still when switching to Automations');
  assert.equal(pets[0].state, physicsMod.STATES.IDLE);
  assert.equal(pets[1].state, physicsMod.STATES.FALL_GLIDE, 'composer pet falls smoothly from exact (1140, 800) when composer disappears on Automations page');
  assert.equal(pets[1].x, 1140);
  assert.equal(pets[2].ledge.id, 'auto-1', 'chat pet re-anchors onto Automations page text at matching height');
  // Returning from Automations back to Chat -> ZERO forced reset onto composer!
  pets[1].state = physicsMod.STATES.IDLE; pets[1].ledge = pageFloor; pets[1].y = 916;
  const trBack = viewClipMod.applyViewTransition(autoCtx, newChatCtx, pets, { viewMode: 'chat', panes: [{ id: 'sidebar' }, { id: 'chat' }], composerLedge: fullComp, floorLedge: pageFloor, textLedges: [sbItem, autoLine], ledges: [fullComp, pageFloor, sbItem, autoLine] }, physicsMod, stageEl, scrollLayerEl, now + 1200);
  assert.equal(trBack.hidden, false);
  assert.equal(pets[0].x, 120, 'sidebar pet does NOT reset when returning from Automations to Chat');
  assert.equal(pets[2].y, 320, 'page pet stays at exact height when returning to Chat instead of teleport-resetting to composer');

  // 4) Switching conversations (chat -> chat): ZERO forced reset!
  // Sidebar pets stay 100% still, composer pets stay put, supported chat pets re-anchor, unsupported chat pets fall vertically!
  const sbLedge = { id: 'sb-item', kind: 'textLine', paneId: 'sidebar', inViewport: true, x1: 20, x2: 240, y: 260, scale: 0.8 };
  const oldChatLine1 = { id: 'old-1', kind: 'textLine', paneId: 'chat', inViewport: true, x1: 420, x2: 880, y: 320, scale: 0.8 };
  const oldChatLine2 = { id: 'old-2', kind: 'textLine', paneId: 'chat', inViewport: true, x1: 420, x2: 880, y: 480, scale: 0.8 };
  const newChatLine1 = { id: 'new-1', kind: 'textLine', paneId: 'chat', inViewport: true, x1: 420, x2: 880, y: 322, scale: 0.8 };
  pets[0].ledge = sbLedge; pets[0].paneId = 'sidebar'; pets[0].x = 120; pets[0].y = 260; pets[0].inViewport = true; pets[0].state = physicsMod.STATES.IDLE;
  pets[1].ledge = fullComp; pets[1].paneId = 'chat'; pets[1].x = 1140; pets[1].y = 800; pets[1].inViewport = false; pets[1].state = physicsMod.STATES.IDLE;
  pets[2].ledge = oldChatLine1; pets[2].paneId = 'chat'; pets[2].x = 560; pets[2].y = 320; pets[2].inViewport = true; pets[2].state = physicsMod.STATES.IDLE;
  pets[3].ledge = oldChatLine2; pets[3].paneId = 'chat'; pets[3].x = 760; pets[3].y = 480; pets[3].inViewport = true; pets[3].state = physicsMod.STATES.IDLE;
  const switchedCtx = { mode: 'chat', convKey: 'chat:/c/ccc:4', composerWidth: 820 };
  const switchedTerrain = { viewMode: 'chat', composerLedge: fullComp, textLedges: [sbLedge, newChatLine1], ledges: [fullComp, sbLedge, newChatLine1] };
  const tr4 = viewClipMod.applyViewTransition(newChatCtx, switchedCtx, pets, switchedTerrain, physicsMod, stageEl, scrollLayerEl, now + 1500);
  assert.equal(tr4.hidden, false);
  assert.equal(tr4.changed, true);
  assert.equal(pets[0].x, 120, 'sidebar pet must NOT move when switching chat conversation');
  assert.equal(pets[0].y, 260);
  assert.equal(pets[0].state, physicsMod.STATES.IDLE);
  assert.equal(pets[1].x, 1140, 'composer pet must NOT reset position when switching chat conversation');
  assert.equal(pets[1].y, 800);
  assert.equal(pets[2].state, physicsMod.STATES.IDLE, 'chat pet with new text directly under feet stays put');
  assert.equal(pets[2].ledge.id, 'new-1');
  assert.equal(pets[3].state, physicsMod.STATES.FALL_GLIDE, 'chat pet with empty space under feet after switch enters pure gravity fall');
  assert.equal(pets[3].x, 760, 'falling pet starts from exact original x (no teleport)');
  assert.equal(pets[3].y, 480, 'falling pet starts from exact original y (no teleport)');
  assert.equal(pets[3].vx, 0, 'pure vertical gravity fall');
});

test('Ancestor clip-chain clips pets below sticky/nested headers, syncs pixel-level fade masks, and auto-evacuates', () => {
  const now = 80000;
  // Parse vertical mask gradients while ignoring horizontal shimmer masks
  const vertMask = viewClipMod.parseVerticalMaskFade('linear-gradient(to bottom, transparent 0%, black 24px, black calc(100% - 38px), transparent 100%)', 200);
  assert.equal(vertMask.fadeTopPx, 24);
  assert.equal(vertMask.fadeBottomPx, 38);
  const horizMask = viewClipMod.parseVerticalMaskFade('linear-gradient(90deg, transparent 0%, black 50%, transparent 100%)', 200);
  assert.equal(horizMask.fadeTopPx, 0);
  assert.equal(horizMask.fadeBottomPx, 0);

  // Nested scrollable detailed-process container (top=260 directly under stationary steps header, bottom=420, overflowing!)
  const nestedBox = {
    isConnected: true,
    className: 'overflow-y-auto bleed-contain',
    scrollHeight: 360,
    clientHeight: 160,
    scrollTop: 80,
    getBoundingClientRect: () => ({ left: 320, top: 260, right: 1100, bottom: 420, width: 780, height: 160 }),
  };
  const mockWin = {
    getComputedStyle: (el) => el === nestedBox
      ? { overflowY: 'auto', overflowX: 'hidden', opacity: '1', maskImage: 'none', webkitMaskImage: 'none' }
      : { opacity: '1', maskImage: 'none', webkitMaskImage: 'none' },
  };
  const terrain = {
    vpRect: { left: 280, top: 40, right: 1400, bottom: 800, width: 1120, height: 760 },
    stickyOccluders: [],
    composerLedge: { id: 'composer-roof', kind: 'composer', inViewport: false, x1: 400, x2: 1100, y: 800, scale: 1 },
    textLedges: [
      { id: 'ln-clear', kind: 'textLine', inViewport: true, x1: 350, x2: 880, y: 470, scale: 0.72, nestedScrollEl: null },
    ],
  };
  const nestedLedge = {
    id: 'ln-nested',
    kind: 'textLine',
    inViewport: true,
    x1: 340,
    x2: 860,
    y: 410,
    scale: 0.8,
    anchorEl: { isConnected: true },
    clipAncestors: [{ el: nestedBox, clipsY: true, clipsX: false, scrollableY: true, hasMask: false, isBleedBox: true }],
    nestedScrollEl: nestedBox,
  };

  const clip = viewClipMod.computeEffectiveClipInfo(nestedLedge, terrain, mockWin);
  assert.equal(clip.top, 260);
  assert.equal(clip.bottom, 420);
  assert.ok(clip.fadeTopPx >= 30, 'scrolled nested box must expose top fade band');
  assert.ok(clip.fadeBottomPx >= 40, 'overflowing nested box must expose bottom fade band (图二)');

  // 1) 图二: Dragon standing near bottom fade edge (y=410, bottom=420) gets smooth feet-fade mask where feet < head
  const dragon = physicsMod.createPetEntity('roam-dragon', 'dragon', 500, 410, { ledge: nestedLedge, now });
  dragon.scale = 0.8;
  dragon.inViewport = true;
  const fadeFx = viewClipMod.computePetClipAndFade(dragon, clip, 0);
  assert.ok(fadeFx.maskImage.includes('linear-gradient(to bottom'), 'pet in fade zone must receive vertical pixel mask');
  assert.ok(fadeFx.footAlpha < 0.3, `expected faded footAlpha near bottom edge, got ${fadeFx.footAlpha}`);

  // 2) 问题三: Detailed log scrolls UP so pet approaches/crosses clip.top=260 (under stationary "总流程" header!)
  dragon.y = 266; // feet 6px below header bottom, head extends 24px above header bottom -> must be hard-clipped!
  const topClipFx = viewClipMod.computePetClipAndFade(dragon, clip, 0);
  assert.ok(topClipFx.clipPath.startsWith('inset('), `expected hard top clipPath below sticky header, got ${topClipFx.clipPath}`);
  assert.equal(topClipFx.nearTopClip, true);

  // First check arms evacuation timer; 160ms later pet gracefully hops away from covered line!
  assert.equal(viewClipMod.maybeEvacuateClippedPet(dragon, topClipFx, terrain, physicsMod, now), false);
  assert.equal(viewClipMod.maybeEvacuateClippedPet(dragon, topClipFx, terrain, physicsMod, now + 160), true);
  assert.equal(dragon.state, physicsMod.STATES.JUMP_ARC, 'pet pushed under sticky header must hop away cleanly');

  // 3) Regression (step-plan non-overflowing wrapper bug): an overflow-y:auto wrapper with sh===ch && st===0
  // sitting 8px above [data-testid="step-plan"] MUST NOT clip the pet's head or trigger immediate evacuation drop!
  const stepPlanWrap = {
    isConnected: true,
    scrollHeight: 680,
    clientHeight: 680,
    scrollTop: 0,
    getBoundingClientRect: () => ({ left: 404, top: 136, right: 1354, bottom: 816, width: 950, height: 680 }),
  };
  const spWin = {
    getComputedStyle: (el) => el === stepPlanWrap
      ? { overflowY: 'auto', overflowX: 'auto', opacity: '1', maskImage: 'none', webkitMaskImage: 'none' }
      : { opacity: '1', maskImage: 'none', webkitMaskImage: 'none' },
  };
  const stepPlanLedge = {
    id: 'blk-step-plan', kind: 'bubble', inViewport: true,
    x1: 410, x2: 1342, y: 144, scale: 0.68,
    anchorEl: { isConnected: true },
    clipAncestors: [{ el: stepPlanWrap, clipsY: true, clipsX: true, scrollableY: true, hasMask: false, isBleedBox: true }],
    nestedScrollEl: null,
  };
  const spClip = viewClipMod.computeEffectiveClipInfo(stepPlanLedge, terrain, spWin);
  assert.equal(spClip.top, 40, 'non-overflowing step-plan wrapper must NOT clamp clip.top to 136');
  const spClawd = physicsMod.createPetEntity('roam-clawd', 'clawd', 840, 144, { ledge: stepPlanLedge, now });
  spClawd.scale = 0.68; spClawd.inViewport = true;
  const spFx = viewClipMod.computePetClipAndFade(spClawd, spClip, 0);
  assert.equal(spFx.clipPath, '', 'pet standing on step-plan top border must have ZERO top clip mask');
  assert.equal(spFx.maskImage, '', 'pet standing on step-plan top border must have ZERO false fade mask');
  assert.equal(spFx.nearTopClip, false);
  assert.equal(viewClipMod.maybeEvacuateClippedPet(spClawd, spFx, terrain, physicsMod, now + 500), false, 'pet standing on step-plan must NEVER be falsely evacuated/dropped');
});

test('createMascotRoamClient boots cleanly without TDZ errors and exposes host-event & debug APIs', () => {
  const mkNode = (tag) => {
    const attrs = new Map();
    const children = [];
    return {
      tagName: tag.toUpperCase(),
      className: '',
      style: {},
      children,
      parentElement: null,
      setAttribute: (k, v) => attrs.set(k, String(v)),
      getAttribute: (k) => attrs.get(k) ?? null,
      removeAttribute: (k) => attrs.delete(k),
      appendChild(c) { c.parentElement = this; children.push(c); return c; },
      remove() { this.parentElement = null; },
      addEventListener() {},
      removeEventListener() {},
      getBoundingClientRect: () => ({ left: 0, top: 0, right: 1200, bottom: 800, width: 1200, height: 800 }),
    };
  };
  const body = mkNode('body');
  const docEl = mkNode('html');
  const mockDoc = {
    documentElement: docEl,
    body,
    head: mkNode('head'),
    hidden: false,
    createElement: mkNode,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {},
    removeEventListener() {},
  };
  const mockWin = {
    innerWidth: 1200,
    innerHeight: 800,
    devicePixelRatio: 1,
    location: { pathname: '/c/test-boot' },
    document: mockDoc,
    getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1' }),
    addEventListener() {},
    removeEventListener() {},
    __agPrismMascotRoamStyles: stylesMod,
    __agPrismMascotRoamViewClip: viewClipMod,
    __agPrismMascotRoamPanes: panesMod,
    __agPrismMascotTerrain: terrainMod,
    __agPrismMascotRoamStack: stackMod,
    __agPrismMascotRoamPhysics: physicsMod,
    __agPrismMascotBrainDirector: brainMod,
    __agPrismMascotRoamEvents: eventsMod,
    __agPrismMascotRoamActs: actsMod,
  };
  const inst = clientFactory({ window: mockWin, document: mockDoc, mascot: 'quad', mascotRoam: 'on' });
  assert.ok(inst && typeof inst.onHostEvent === 'function' && typeof inst.onHostState === 'function');
  const st = inst.getDebugState();
  assert.equal(st.destroyed, false);
  assert.equal(st.pets.length, 4);
  inst.destroy();
  assert.equal(inst.getDebugState().destroyed, true);

  // Ask-question / grill-me takeover card must NEVER disable pet clicking/dragging,
  // and findActiveComposer lifts the roof to the takeover card top rim.
  assert.equal(stylesMod.ROAM_CSS.includes('data-ag-cs-takeover-open'), false, 'ROAM_CSS must keep pets clickable during ask_question takeover cards');
  const fakeTk = {
    hidden: false,
    isConnected: true,
    closest: () => null,
    getBoundingClientRect: () => ({ left: 400, top: 560, right: 1100, bottom: 860, width: 700, height: 300 }),
  };
  const tkDoc = {
    querySelectorAll: (sel) => (sel.includes('interaction-takeover-card') ? [fakeTk] : []),
  };
  const active = viewClipMod.findActiveComposer(tkDoc, mockWin, null);
  assert.equal(active?.isTakeover, true);
  assert.equal(active?.rect?.top, 560);
});

test('3-column pane engine detects sidebar|chat|aux dividers, keeps chat active with side overview, and animates jelly-squeeze crossings', () => {
  const now = 90000;
  const mkBox = (l, t, w, h, extras = {}) => ({
    hidden: false,
    isConnected: true,
    children: extras.children || [],
    getBoundingClientRect: () => ({ left: l, top: t, right: l + w, bottom: t + h, width: w, height: h }),
    querySelector: extras.querySelector || (() => null),
    querySelectorAll: extras.querySelectorAll || (() => []),
    closest: () => null,
    ...extras,
  });
  const mockWin = {
    innerWidth: 1470,
    innerHeight: 920,
    getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1', overflowY: 'auto' }),
  };
  const sbPane = mkBox(0, 0, 278, 920);
  const chatVp = mkBox(279, 40, 380, 740);
  const chatPane = mkBox(279, 0, 380, 920, { querySelector: () => chatVp });
  const auxOverview = mkBox(660, 40, 810, 880);
  const auxPane = mkBox(660, 0, 810, 920);
  const sbSplit = mkBox(0, 0, 1470, 920, { children: [sbPane, mkBox(278, 0, 1, 920), mkBox(279, 0, 1191, 920)] });
  const auxSplit = mkBox(279, 0, 1191, 920, { children: [chatPane, mkBox(659, 0, 1, 920), auxPane] });
  const mockDoc = {
    querySelector: (sel) => {
      if (sel.includes('sidebar-split')) return sbSplit;
      if (sel.includes('aux-pane-split')) return auxSplit;
      if (sel.includes('conversation-view')) return chatPane;
      return null;
    },
    querySelectorAll: (sel) => (sel.includes('overview-panel') ? [auxOverview] : []),
  };

  // 1) Side-by-side overview in right aux pane must NOT hijack chat view as fullscreen overview!
  assert.equal(viewClipMod.findVisibleOverviewPanel(mockDoc, mockWin), null, 'side overview in right aux pane must keep chat mode active');

  // 2) Detect all 3 columns and both vertical dividers
  const { panes, dividers } = panesMod.detectPanesAndDividers(mockDoc, mockWin);
  assert.deepEqual(panes.map((p) => p.id), ['sidebar', 'chat', 'aux']);
  assert.equal(dividers.length, 2);
  assert.equal(dividers[0].id, 'div-sb-chat');
  assert.equal(dividers[1].id, 'div-chat-aux');
  assert.ok(Math.abs(dividers[1].x - 659.5) < 2);

  // 3) 3-stage Pixar Jelly-Squish crossing across div-chat-aux into right aux text ledge!
  const auxLedge = { id: 'aux-ln-0', kind: 'textLine', paneId: 'aux', inViewport: true, x1: 720, x2: 960, y: 310, scale: 0.78 };
  const pet = physicsMod.createPetEntity('roam-cat', 'cat', 610, 320, { now });
  pet.paneId = 'chat';
  assert.equal(panesMod.startDividerSqueeze(pet, dividers[1], auxLedge, 750, now, { dur: 600 }), true);
  assert.equal(pet.state, 'SQUEEZE_DIVIDER');

  // Mid-phase 2 (t = 0.47): extreme jelly ribbon compression (skinny width, tall height)
  panesMod.stepDividerSqueeze(pet, now + 282, physicsMod, { panes, dividers });
  assert.ok(pet.jellySx < 0.45, `expected strong horizontal jelly compression (<0.45), got ${pet.jellySx}`);
  assert.ok(pet.jellySy > 1.32, `expected vertical jelly elongation (>1.32), got ${pet.jellySy}`);

  // Phase 3 peak pop-out (t = 0.71): elastic "boing!" overshoot with spark
  panesMod.stepDividerSqueeze(pet, now + 426, physicsMod, { panes, dividers });
  assert.equal(pet.sym, 'spark');
  assert.equal(pet.pose, 'happy');
  assert.ok(pet.jellySx > 1.15, `expected elastic overshoot pop-out (>1.15), got ${pet.jellySx}`);
  assert.ok(pet.jellySy < 0.88, `expected vertical squash on pop-out (<0.88), got ${pet.jellySy}`);

  // Complete (t = 1.0): cleanly landed on right aux pane ledge with reset deformation
  panesMod.stepDividerSqueeze(pet, now + 620, physicsMod, { panes, dividers });
  assert.equal(pet.state, physicsMod.STATES.IDLE);
  assert.equal(pet.paneId, 'aux');
  assert.equal(pet.jellySx, 1);
  assert.equal(pet.jellySy, 1);

  // 4) Manual drag proximity squish & cross-divider elastic pop
  pet.state = physicsMod.STATES.DRAG;
  pet.x = 656;
  assert.equal(panesMod.evalDragDividerJelly(pet, 645, dividers, now + 700), false);
  assert.ok(pet.jellySx < 0.6 && pet.jellySy > 1.25, 'dragging near divider must squish like jelly');
  pet.x = 665;
  assert.equal(panesMod.evalDragDividerJelly(pet, 656, dividers, now + 716), true);
  assert.ok(pet.jellyPop && pet.sym === 'spark', 'crossing divider while dragging triggers elastic boing pop');

  // 5) Closing right aux pane keeps pet at its screen x, fires divider-sweep jelly, and falls straight down under gravity!
  pet.state = physicsMod.STATES.IDLE;
  pet.ledge = auxLedge;
  pet.paneId = 'aux';
  pet.x = 760;
  pet.y = 310;
  pet.jellyPop = null;
  const chatLedge = { id: 'ln-0', kind: 'textLine', paneId: 'chat', inViewport: true, x1: 360, x2: 920, y: 520, scale: 0.75 };
  const narrowedPanes = panes.filter((p) => p.id !== 'aux');
  const changed = panesMod.handlePaneLayoutChange(panes, narrowedPanes, [dividers[0]], [pet], { panes: narrowedPanes, dividers: [dividers[0]], textLedges: [chatLedge], ledges: [chatLedge], winW: 1470 }, physicsMod, now + 900);
  assert.equal(changed, true);
  assert.equal(pet.x, 760, 'closing aux pane must keep pet at its original screen x (no artificial sideways yank)');
  assert.ok(pet.jellyPop && pet.sym === 'spark', 'moving divider sweeping across x=760 must trigger in-place jelly effect');
  assert.equal(pet.state, physicsMod.STATES.FALL_GLIDE, 'pet with empty space underneath must fall straight down under gravity');
  assert.equal(pet.vx, 0, 'pure vertical gravity fall stays in place horizontally');
  assert.equal(pet.paneId, 'chat');

  // 6) Regression: sidebar pet scrollX/scrollY in stepPet MUST use sidebar's own scrollRect & scrollTop (NOT chat's!)
  const sbScrollEl = { scrollLeft: 0, scrollTop: 582 };
  const chatScrollEl = { scrollLeft: 0, scrollTop: 2735 };
  const sbRowEl = { isConnected: true, getBoundingClientRect: () => ({ left: 38, top: 715, right: 230, bottom: 735, width: 192, height: 20 }) };
  const sbLedge = {
    id: 'sidebar-ln-3', kind: 'sidebar', paneId: 'sidebar', inViewport: true,
    paneScrollEl: sbScrollEl,
    paneScrollRect: { left: 0, top: 201, right: 278, bottom: 858, width: 278, height: 657 },
    x1: 38, x2: 230, y: 715, scale: 0.78, anchorEl: sbRowEl, offsetXInAnchor: 0, offsetYInAnchor: 0, spanWidth: 192,
  };
  const sbPet = physicsMod.createPetEntity('roam-clawd', 'clawd', 180, 715, { ledge: sbLedge, now });
  sbPet.paneId = 'sidebar';
  sbPet.inViewport = true;
  sbPet.scale = 0.78;
  physicsMod.stepPet(sbPet, 0.016, {
    viewportEl: chatScrollEl,
    vpRect: { left: 279, top: 40, right: 1470, bottom: 804, width: 1191, height: 764 },
    ledges: [sbLedge], textLedges: [sbLedge], walls: [], dividers: [],
  }, terrainMod.resolveAnchorPosition, [sbPet], { now: now + 1000, paused: true });
  assert.equal(sbPet.scrollX, 180, 'sidebar pet scrollX must use sidebar left=0, NOT chat left=279');
  assert.equal(sbPet.scrollY, 715 - 201 + 582, 'sidebar pet scrollY must use sidebar top=201 + scrollTop=582, NOT chat scrollTop=2735');

  // 7) Regression: opening right aux pane keeps Whale at x=1240, fires divider-sweep jelly, falls inside aux onto bottom floor at x=1240!
  const narrowedCompEl = { isConnected: true, getBoundingClientRect: () => ({ left: 290, top: 800, right: 650, bottom: 890, width: 360, height: 90 }) };
  const oldCompLedge = { id: 'composer-roof', kind: 'composer', paneId: 'chat', inViewport: false, x1: 400, x2: 1340, y: 799, scale: 1, anchorEl: narrowedCompEl, offsetXInAnchor: 12, offsetYInAnchor: -1, spanWidth: 940 };
  const liveCompPos = terrainMod.resolveAnchorPosition(oldCompLedge);
  assert.ok(liveCompPos.x2 <= 650, `narrowed composer x2 must shrink live to <=650, got ${liveCompPos.x2}`);
  const floorLedge = { id: 'window-floor', kind: 'floor', paneId: 'chat', inViewport: false, x1: 16, x2: 1454, y: 916, scale: 1 };
  const whale = physicsMod.createPetEntity('roam-whale', 'whale', 1240, 799, { ledge: oldCompLedge, now });
  whale.paneId = 'chat';
  whale.jellyPop = null;
  const openTerrain = { panes, dividers, composerLedge: { ...oldCompLedge, x1: 302, x2: 638 }, floorLedge, textLedges: [], ledges: [{ ...oldCompLedge, x1: 302, x2: 638 }, floorLedge], winW: 1470, winH: 920 };
  const movedOnOpen = panesMod.handlePaneLayoutChange(narrowedPanes, panes, dividers, [whale], openTerrain, physicsMod, now + 1200);
  assert.equal(movedOnOpen, true);
  assert.equal(whale.x, 1240, 'opening aux pane must keep Whale at original screen x=1240');
  assert.equal(whale.paneId, 'aux', 'Whale is now physically inside the right aux pane');
  assert.ok(whale.jellyPop && whale.sym === 'spark', 'divider sweeping from 1470->660 across x=1240 must fire jelly effect');
  assert.equal(whale.state, physicsMod.STATES.FALL_GLIDE, 'Whale with empty aux space below must fall straight down under gravity');
  // Simulate Whale falling to bottom of right aux pane -> must land on aux floor at x=1240 (NOT teleport onto chat composer!)
  for (let k = 0; k < 40 && whale.state === physicsMod.STATES.FALL_GLIDE; k++) {
    physicsMod.stepPet(whale, 0.05, openTerrain, terrainMod.resolveAnchorPosition, [whale], { now: now + 1250 + k * 50 });
  }
  assert.equal(whale.state, physicsMod.STATES.IDLE);
  assert.equal(whale.ledge.kind, 'floor', 'Whale in right aux pane must land on aux bottom floor, not chat composer');
  assert.ok(Math.abs(whale.x - 1240) < 2, `Whale must land straight down at x=1240, got ${whale.x}`);

  // 8) Universal boundary jelly: bottom-edge WALK, high-speed TOSS_BALLISTIC fling, and task-progress / bubble borders
  const stepBox = { hidden: false, closest: () => null, getBoundingClientRect: () => ({ left: 406, top: 526, right: 1346, bottom: 632, width: 940, height: 106 }) };
  const bubbleBox = { hidden: false, closest: () => null, getBoundingClientRect: () => ({ left: 596, top: 315, right: 1364, bottom: 459, width: 768, height: 144 }) };
  const boundsDoc = { querySelectorAll: () => [stepBox, bubbleBox] };
  const boundaries = panesMod.collectBoundaries(boundsDoc, mockWin, dividers);
  assert.ok(boundaries.length >= 10, 'must include dividers + 4 edges each for task-progress box and user bubble');

  // Bottom floor WALK_LEDGE crossing divider at y = 916
  const walker = physicsMod.createPetEntity('roam-cat', 'cat', 280, 916, { now });
  walker.state = physicsMod.STATES.WALK_LEDGE;
  assert.equal(panesMod.evalUniversalBoundaryJelly(walker, 276, 916, boundaries, now + 1500), true, 'walking at bottom edge across divider must trigger jelly');
  const walkSq = panesMod.evalJellyPop(walker, now + 1540);
  assert.ok(walkSq.sx < 0.65 && walkSq.sy > 1.2, 'vertical boundary jellyPop starts with crisp squish');

  // High-speed TOSS_BALLISTIC fling crossing task-progress box left edge (x = 406, y = 570)
  const flung = physicsMod.createPetEntity('roam-dragon', 'dragon', 416, 570, { now });
  flung.state = physicsMod.STATES.TOSS_BALLISTIC;
  flung.vx = 520;
  assert.equal(panesMod.evalUniversalBoundaryJelly(flung, 396, 570, boundaries, now + 1600), true, 'flinging pet across step-plan border must trigger jelly');
  assert.ok(flung.vx < 520, 'ballistic fling gets subtle elastic cushion through membrane');
  const flungRebound = panesMod.evalJellyPop(flung, now + 1705);
  assert.ok(flungRebound.sx > 1.12, `expected elastic rebound (>1.12), got ${flungRebound.sx}`);

  // Vertical crossing through user bubble top edge (y = 315, x = 800) triggers horizontal pancake squish
  const jumper = physicsMod.createPetEntity('roam-clawd', 'clawd', 800, 322, { now });
  jumper.state = physicsMod.STATES.JUMP_ARC;
  assert.equal(panesMod.evalUniversalBoundaryJelly(jumper, 800, 308, boundaries, now + 1800), true, 'crossing user bubble top border must trigger horizontal jelly');
  const hSq = panesMod.evalJellyPop(jumper, now + 1840);
  assert.ok(hSq.sx > 1.15 && hSq.sy < 0.75, 'horizontal border crossing pancakes wide & flat');

  // 9) Regression: full-width transparent worked-for-collapsible ("用时 30秒") must NEVER produce a wide invisible ledge!
  const spanEl = {
    tagName: 'SPAN',
    getBoundingClientRect: () => ({ left: 404, top: 200, right: 472, bottom: 218, width: 68, height: 18 }),
    closest: (sel) => (sel === 'button' ? workedBtn : null),
  };
  const workedBtn = {
    tagName: 'BUTTON',
    textContent: '用时 30秒',
    matches: (sel) => sel.includes('worked-for-collapsible'),
    closest: (sel) => (sel === 'button' ? workedBtn : null),
    getBoundingClientRect: () => ({ left: 398, top: 196, right: 1350, bottom: 224, width: 952, height: 28 }),
    querySelectorAll: () => [],
  };
  const textNode = { nodeValue: '用时 30秒', parentElement: spanEl };
  let walked = false;
  const fakeVp = {
    hidden: false,
    isConnected: true,
    getBoundingClientRect: () => ({ left: 280, top: 40, right: 1400, bottom: 800, width: 1120, height: 760 }),
    querySelectorAll: (sel) => (sel.includes('agent-response') ? [workedBtn] : []),
  };
  const fakeDoc = {
    querySelector: () => null,
    querySelectorAll: (sel) => (sel.includes('autoscroll-viewport') ? [fakeVp] : []),
    createRange: () => ({
      selectNodeContents() {},
      getClientRects: () => [{ left: 404, top: 200, right: 472, bottom: 218, width: 68, height: 18 }],
    }),
    createTreeWalker: () => ({
      nextNode: () => { if (!walked) { walked = true; return textNode; } return null; },
    }),
  };
  const fakeWin = {
    innerWidth: 1470,
    innerHeight: 920,
    getComputedStyle: (el) => el === workedBtn
      ? { display: 'flex', visibility: 'visible', opacity: '1', borderTopWidth: '0px', borderTopColor: 'rgba(0, 0, 0, 0)', backgroundColor: 'rgba(0, 0, 0, 0)' }
      : { display: 'block', visibility: 'visible', opacity: '1', fontSize: '14px', lineHeight: '20px' },
  };
  const scanned = terrainMod.scanTerrain(fakeDoc, fakeWin);
  assert.equal(scanned.textLedges.length, 1);
  assert.ok(scanned.textLedges[0].x2 <= 480, `worked-for-collapsible ledge must match visible glyph width (~472), not full 952px invisible button (got ${scanned.textLedges[0].x2})`);

  // 10) Regression: releasing drag at ANY low height (e.g. 12px or 25px above text line) MUST enter FALL_GLIDE instead of snapping!
  const lineLedge = { id: 'ln-low', kind: 'textLine', paneId: 'chat', inViewport: true, x1: 400, x2: 700, y: 300, scale: 0.75 };
  const dropTerrain = { winW: 1200, winH: 800, ledges: [lineLedge], textLedges: [lineLedge], walls: [], dividers: [] };
  const lowDropPet = physicsMod.createPetEntity('roam-cat', 'cat', 520, 286, { now }); // 14px above line (smaller than pet height!)
  lowDropPet.state = physicsMod.STATES.DRAG;
  physicsMod.releaseDrag(lowDropPet, 0, 0, dropTerrain, now + 2000);
  assert.equal(lowDropPet.state, physicsMod.STATES.FALL_GLIDE, 'releasing 14px above text line must fall smoothly instead of teleport-snapping');
  assert.equal(lowDropPet.y, 286, 'must start falling from exact release y without instant snap');
  for (let s = 0; s < 30 && lowDropPet.state === physicsMod.STATES.FALL_GLIDE; s++) {
    physicsMod.stepPet(lowDropPet, 0.03, dropTerrain, () => ({ connected: true, x1: 400, x2: 700, y: 300 }), [lowDropPet], { now: now + 2030 + s * 30 });
  }
  assert.equal(lowDropPet.state, physicsMod.STATES.IDLE, 'after falling 14px pet must land cleanly on the text line');
  assert.equal(lowDropPet.y, 300);

  // 11) Option C Solid Elastic Composer Barrier + Wide-Gap Bounce + Narrow-Gap Comedy Wedge!
  const wideChatTerrain = {
    winW: 1470, winH: 920,
    panes: [{ id: 'chat', rect: { left: 280, top: 0, right: 1470, bottom: 920 } }],
    composerRect: { left: 390, top: 800, right: 1350, bottom: 900 }, // 110px wide left/right gaps
    composerLedge: { id: 'composer-roof', kind: 'composer', paneId: 'chat', inViewport: false, x1: 402, x2: 1338, y: 799, scale: 1 },
  };
  // 11a) Manual DRAG barrier blocks cursor from entering typing box & squishes pet elastically on outer wall
  const dragPet = physicsMod.createPetEntity('roam-clawd', 'clawd', 360, 845, { now });
  dragPet.state = physicsMod.STATES.DRAG;
  const blockedSide = stackMod.clampDragOutsideComposer(dragPet, 396, 845, wideChatTerrain, now + 2100);
  assert.equal(blockedSide.blocked, true);
  assert.equal(blockedSide.side, 'left');
  assert.ok(blockedSide.x <= 390 - 14, 'drag must be kept strictly outside left composer wall');
  assert.ok(dragPet.jellySx < 0.9 && dragPet.jellySy > 1.05, 'cheek squishes against composer glass wall');

  // 11b) Wide gap (110px >= 48px): flinging into composer side wall bonks & bounces back into gap (NO teleport to roof!)
  const wideToss = physicsMod.createPetEntity('roam-whale', 'whale', 384, 850, { now });
  wideToss.state = physicsMod.STATES.TOSS_BALLISTIC;
  wideToss.vx = 360;
  assert.equal(stackMod.enforceComposerKeepOut(wideToss, wideChatTerrain, physicsMod, now + 2200, 360, 850), true);
  assert.equal(wideToss.state, physicsMod.STATES.FALL_GLIDE);
  assert.ok(wideToss.vx < -60, `wide-gap impact must bounce left into gap, got vx=${wideToss.vx}`);
  assert.ok(wideToss.x < 390, 'bounced pet stays outside composer left wall');
  assert.equal(wideToss.sym, 'bang');

  // 11c) Narrow gap (16px < 48px in 3-col mode): Option C comedy wedge -> wiggles with sweat -> "boing!" pops onto composer roof!
  const narrowChatTerrain = {
    winW: 1470, winH: 920,
    panes: [{ id: 'chat', rect: { left: 280, top: 0, right: 660, bottom: 920 } }],
    composerRect: { left: 296, top: 800, right: 644, bottom: 900 }, // 16px narrow side gaps!
    composerLedge: { id: 'composer-roof', kind: 'composer', paneId: 'chat', inViewport: false, x1: 306, x2: 634, y: 799, scale: 1 },
  };
  const wedgePet = physicsMod.createPetEntity('roam-dragon', 'dragon', 292, 855, { now });
  wedgePet.state = physicsMod.STATES.TOSS_BALLISTIC;
  wedgePet.vx = 320;
  assert.equal(stackMod.enforceComposerKeepOut(wedgePet, narrowChatTerrain, physicsMod, now + 2300, 270, 855), true);
  assert.equal(wedgePet.state, physicsMod.STATES.WEDGE_GAP, 'narrow 16px gap must trigger Option C comedy wedge');
  // Mid-wedge (250ms): squished skinny, sweating & wiggling!
  stackMod.stepGapWedge(wedgePet, now + 2550, physicsMod, narrowChatTerrain);
  assert.ok(wedgePet.jellySx < 0.6 && wedgePet.jellySy > 1.2, 'wedged pet must be squished skinny in the tight crack');
  assert.equal(wedgePet.pose, 'worry');
  assert.equal(wedgePet.sym, 'sweat');
  // End of wedge (560ms): "boing!" pops out onto composer roof!
  stackMod.stepGapWedge(wedgePet, now + 2860, physicsMod, narrowChatTerrain);
  assert.equal(wedgePet.state, physicsMod.STATES.JUMP_ARC, 'after struggling 540ms pet must pop out onto composer roof');
  assert.ok(wedgePet.jellyPop && wedgePet.sym === 'spark', 'pop-out fires elastic jellyPop + spark');

  // 12) Solid rounded-rectangle face-locked drag + oblique rounded-corner squish + directional spring recoil!
  const roundedTerrain = {
    ...wideChatTerrain,
    composerRect: { left: 390, top: 800, right: 1350, bottom: 900, radius: 12 },
  };
  const topPressPet = physicsMod.createPetEntity('roam-clawd', 'clawd', 620, 770, { now });
  topPressPet.state = physicsMod.STATES.DRAG;
  // Press down onto top edge (y=800), then push mouse ALL the way below composer bottom (y=960) and slide horizontally!
  const p1 = stackMod.clampDragOutsideComposer(topPressPet, 620, 825, roundedTerrain, now + 3000);
  topPressPet.x = p1.x; topPressPet.y = p1.y;
  assert.equal(p1.blocked, true);
  assert.equal(p1.side, 'top');
  assert.equal(p1.y, 800);
  const p2 = stackMod.clampDragOutsideComposer(topPressPet, 780, 960, roundedTerrain, now + 3020);
  topPressPet.x = p2.x; topPressPet.y = p2.y;
  assert.equal(p2.blocked, true, 'dragging mouse past composer bottom MUST stay locked on top face (zero teleport!)');
  assert.equal(p2.side, 'top');
  assert.equal(p2.x, 780, 'horizontal cursor movement slides pet smoothly along top surface');
  assert.equal(p2.y, 800, 'pet stays pinned on top edge even when cursor is below composer');
  assert.ok(topPressPet.jellySx > 1.3 && topPressPet.jellySy < 0.65, 'deep downward press squishes pet flat on top');

  // Release while deeply squished -> damped jelly-spring recoil + upward bounce hop!
  const sprangTop = stackMod.releaseCompressedDrag(topPressPet, roundedTerrain, physicsMod, now + 3040);
  assert.equal(sprangTop, true, 'releasing compressed pet must trigger spring recoil');
  assert.equal(topPressPet.state, physicsMod.STATES.TOSS_BALLISTIC);
  assert.ok(topPressPet.vy <= -220, `releasing compressed pet on top must spring upward, got vy=${topPressPet.vy}`);
  assert.equal(topPressPet.jellyPop?.mode, 'recoil');
  assert.ok(topPressPet.recoilBounces >= 2 && topPressPet.recoilBounces <= 3, `deep full squish must schedule 2-3 restrained multi-bounces (got ${topPressPet.recoilBounces})`);
  const recoilStart = panesMod.evalJellyPop(topPressPet, now + 3040);
  const firstPeakT = 1 / (topPressPet.jellyPop.cycles || 4);
  const recoilStretch = panesMod.evalJellyPop(topPressPet, now + 3040 + Math.round(topPressPet.jellyPop.dur * firstPeakT));
  assert.ok(recoilStart.sx < 0.78 && recoilStretch.sx > 1.08, `oblique recoil normal axis must spring from squished (${recoilStart.sx.toFixed(2)}) to stretch (${recoilStretch.sx.toFixed(2)})`);
  // Simulate physical multi-bounce landings on composer roof -> bounces multiple diminishing times then settles with pudding wobble!
  const multiTerrain = { ...roundedTerrain, ledges: [roundedTerrain.composerLedge] };
  let bouncePeaks = 0, prevVySign = -1;
  for (let s = 0; s < 140 && topPressPet.state === physicsMod.STATES.TOSS_BALLISTIC; s++) {
    const tStep = now + 3060 + s * 20;
    physicsMod.stepPet(topPressPet, 0.02, multiTerrain, () => ({ connected: true, x1: 402, x2: 1338, y: 799 }), [topPressPet], { now: tStep });
    if (prevVySign > 0 && topPressPet.vy < 0) bouncePeaks += 1;
    prevVySign = topPressPet.vy >= 0 ? 1 : -1;
  }
  assert.ok(bouncePeaks >= 3, `deep squish release must physically bounce >= 3 times on roof (got ${bouncePeaks})`);
  assert.equal(topPressPet.state, physicsMod.STATES.IDLE, 'pet must cleanly settle after multi-bounces');
  assert.equal(topPressPet.jellyPop?.mode, 'recoil', 'final touchdown triggers settling pudding jiggle');

  // Light press -> fewer bounces (1 extra bounce) proportional to press force!
  const lightPet = physicsMod.createPetEntity('roam-clawd', 'clawd', 620, 770, { now });
  lightPet.state = physicsMod.STATES.DRAG;
  const lp = stackMod.clampDragOutsideComposer(lightPet, 620, 806, roundedTerrain, now + 3050);
  lightPet.x = lp.x; lightPet.y = lp.y;
  assert.equal(stackMod.releaseCompressedDrag(lightPet, roundedTerrain, physicsMod, now + 3060), true);
  assert.equal(lightPet.recoilBounces, 1, 'light press schedules only 1 subtle extra bounce');

  // Symmetric left-wall lock: pressing into left wall and dragging mouse all the way across past right edge MUST NOT teleport!
  const sidePressPet = physicsMod.createPetEntity('roam-cat', 'cat', 350, 845, { now });
  sidePressPet.state = physicsMod.STATES.DRAG;
  const s1 = stackMod.clampDragOutsideComposer(sidePressPet, 420, 845, roundedTerrain, now + 3100);
  sidePressPet.x = s1.x; sidePressPet.y = s1.y;
  assert.equal(s1.side, 'left');
  const s2 = stackMod.clampDragOutsideComposer(sidePressPet, 1420, 875, roundedTerrain, now + 3120);
  sidePressPet.x = s2.x; sidePressPet.y = s2.y;
  assert.equal(s2.blocked, true, 'dragging mouse all the way past right edge MUST stay locked on left wall');
  assert.equal(s2.side, 'left');
  assert.equal(s2.x, 376, 'x remains pinned on left wall');
  assert.equal(s2.y, 875, 'vertical cursor movement slides pet along left wall');
  // Release while pressed on left wall in wide gap -> springs outward to the left!
  const sprangLeft = stackMod.releaseCompressedDrag(sidePressPet, roundedTerrain, physicsMod, now + 3140);
  assert.equal(sprangLeft, true);
  assert.ok(sidePressPet.vx <= -150 && sidePressPet.vy < -75, `left-wall release must spring left & up, got vx=${sidePressPet.vx} vy=${sidePressPet.vy}`);
  assert.equal(sidePressPet.jellyPop?.mode, 'recoil');

  // 13) Exact Rounded-Corner SDF: NO phantom float in empty corner cutout + 45° diagonal inward compression & recoil!
  // coreL = 390+12=402, coreT = 800+12=812, rPet = 14, rEff = 26 -> (380, 804) has bodyCenter (380, 790), dist to (402,812) = 31.1 > 26 (empty cutout!)
  const cutoutPet = physicsMod.createPetEntity('roam-cat', 'cat', 360, 804, { now });
  cutoutPet.state = physicsMod.STATES.DRAG;
  const inCutout = stackMod.clampDragOutsideComposer(cutoutPet, 380, 804, roundedTerrain, now + 3180);
  assert.equal(inCutout.blocked, false, 'empty rounded-corner cutout must NOT falsely block or float the pet');

  // Slide from left wall up into top-left rounded corner (cy = 794, 18px above coreT=812 -> ~44° diagonal inward squish!)
  const curvePet = physicsMod.createPetEntity('roam-cat', 'cat', 350, 845, { now });
  curvePet.state = physicsMod.STATES.DRAG;
  const k1 = stackMod.clampDragOutsideComposer(curvePet, 420, 845, roundedTerrain, now + 3200);
  curvePet.x = k1.x; curvePet.y = k1.y;
  const k2 = stackMod.clampDragOutsideComposer(curvePet, 412, 808, roundedTerrain, now + 3220); // cy = 794 -> sinA = -18/26 = -0.692, cosA = -0.722!
  curvePet.x = k2.x; curvePet.y = k2.y;
  assert.equal(k2.blocked, true);
  assert.ok(k2.nx < -0.55 && k2.ny < -0.55, `rounded top-left corner must compress obliquely inward (~45°), got n=(${k2.nx?.toFixed(2)}, ${k2.ny?.toFixed(2)})`);
  assert.ok(k2.x > 376 && k2.x < 395, `pet body must hug the inward curve (x=${k2.x.toFixed(1)}), not stay floating on flat left wall x=376`);
  const tfStr = stackMod.buildActorTransform(curvePet, k2.x - 48, k2.y - 78, { sx: 1, sy: 1, skew: 0 }, { sqW: 0, sqH: 0 });
  assert.ok(tfStr.includes('translate(0px,-14px) rotate(') && tfStr.includes('translate(0px,14px)'), `oblique transform must squish around body center along corner normal: ${tfStr}`);
  // Release on 45° rounded corner -> launches diagonally up-left along the exact outward normal!
  const sprangCorner = stackMod.releaseCompressedDrag(curvePet, roundedTerrain, physicsMod, now + 3240);
  assert.equal(sprangCorner, true);
  assert.ok(curvePet.vx < -90 && curvePet.vy < -90, `45° corner release must launch diagonally up-left, got vx=${curvePet.vx} vy=${curvePet.vy}`);
  assert.ok(Number.isFinite(curvePet.jellyPop?.angle), 'corner release must carry exact oblique angle for recoil oscillation');

  // Rounding corner cleanly: pulling mouse above top edge unlocks smoothly at top-left tangent without teleporting
  const cornerPet = physicsMod.createPetEntity('roam-whale', 'whale', 350, 845, { now });
  cornerPet.state = physicsMod.STATES.DRAG;
  const c1 = stackMod.clampDragOutsideComposer(cornerPet, 450, 845, roundedTerrain, now + 3260);
  cornerPet.x = c1.x; cornerPet.y = c1.y;
  assert.equal(c1.side, 'left');
  const c2 = stackMod.clampDragOutsideComposer(cornerPet, 450, 770, roundedTerrain, now + 3280);
  assert.equal(c2.blocked, false);
  assert.equal(c2.cornerSlip, true, 'crossing above top edge rounds the top-left corner smoothly');
  assert.equal(c2.x, 402);
  assert.equal(c2.y, 800);

  // 14) Habitat Prop (.ag-v2-habitat-prop) solid obstacle + hurdle jump-over + click-to-recall toggle!
  const habTerrain = {
    ...roundedTerrain,
    habitatRect: { left: 900, top: 778, right: 924, bottom: 808, width: 24, height: 30 },
  };
  // 14a) Walking into prop with target on far side -> automatically hurdle-jumps cleanly OVER it!
  const walkPet = physicsMod.createPetEntity('roam-clawd', 'clawd', 892, 799, { now });
  walkPet.ledge = habTerrain.composerLedge;
  walkPet.state = physicsMod.STATES.WALK_LEDGE;
  walkPet.walkTargetX = 980;
  assert.equal(stackMod.enforceHabitatObstacle(walkPet, habTerrain, physicsMod, now + 3400, 882, 799), true);
  assert.equal(walkPet.state, physicsMod.STATES.JUMP_ARC, 'walking into habitat prop must hurdle-jump over it');
  assert.ok(walkPet.jump.apex >= 36, `hurdle jump apex must clear prop flame height (got ${walkPet.jump.apex})`);
  assert.ok(walkPet.jump.x1 >= 924 + 14, `must land cleanly past right side of prop (got ${walkPet.jump.x1})`);

  // 14b) Falling straight onto top of habitat prop -> bounces off to side instead of standing on it!
  const fallOntoHab = physicsMod.createPetEntity('roam-cat', 'cat', 912, 784, { now });
  fallOntoHab.state = physicsMod.STATES.FALL_GLIDE;
  fallOntoHab.vy = 110;
  assert.equal(stackMod.enforceHabitatObstacle(fallOntoHab, habTerrain, physicsMod, now + 3420, 912, 774), true);
  assert.equal(fallOntoHab.state, physicsMod.STATES.TOSS_BALLISTIC);
  assert.ok(fallOntoHab.x <= 900 - 14 || fallOntoHab.x >= 924 + 14, 'falling onto prop must deflect outside its hitbox');
  assert.equal(fallOntoHab.sym, 'bang');

  // 14c) Dragging pet into habitat prop -> smoothly blocked outside its solid capsule (side & top!)
  const dragHabPet = physicsMod.createPetEntity('roam-dragon', 'dragon', 860, 804, { now });
  dragHabPet.state = physicsMod.STATES.DRAG;
  const habBlocked = stackMod.clampDragOutsideComposer(dragHabPet, 912, 804, habTerrain, now + 3440);
  assert.equal(habBlocked.habitatBlocked, true, 'dragging pet onto habitat prop must be physically blocked');
  assert.ok(habBlocked.x <= 900 - 14, `pet dragged into candle side must stay strictly outside left edge, got x=${habBlocked.x.toFixed(1)}`);
  const habOverTop = stackMod.clampDragOutsideComposer(dragHabPet, 912, 788, habTerrain, now + 3450);
  assert.equal(habOverTop.habitatBlocked, true);
  assert.ok(habOverTop.y <= 778, `pet dragged over candle tip must clear above top, got y=${habOverTop.y.toFixed(1)}`);

  // 14d) Clicking .ag-v2-habitat-prop invokes toggleRecall & syncs recalled attribute/tooltip
  const stylesMod = require('../vendor/mascot-roam/mascot-roam-styles.js');
  assert.ok(stylesMod.ROAM_CSS.includes('.ag-roam-scroll-layer{position:absolute;left:0;top:0;width:0;height:0;z-index:999;'), 'scroll-layer must outrank z-index:10/20/30+ sidebar section headers inside isolated scroll host');
  assert.ok(stylesMod.ROAM_CSS.includes('html[data-ag-roam-active="1"] .ag-v2-habitat-prop{pointer-events:auto!important;cursor:pointer!important'));
  let toggledCount = 0;
  const listeners = new Map();
  const fakeHabAttrs = new Map();
  const fakeHabEl = {
    closest: (s) => (s.includes('.ag-v2-habitat-prop') ? fakeHabEl : null),
    setAttribute: (k, v) => fakeHabAttrs.set(k, v),
    removeAttribute: (k) => fakeHabAttrs.delete(k),
  };
  const fakeClickDoc = {
    querySelector: (s) => (s === '.ag-v2-habitat-prop' ? fakeHabEl : null),
    addEventListener: (t, fn) => listeners.set(t, fn),
    removeEventListener: (t) => listeners.delete(t),
  };
  const unbindHab = stylesMod.bindHabitatToggle(fakeClickDoc, () => { toggledCount += 1; }, () => false);
  listeners.get('click')({ target: fakeHabEl, preventDefault() {}, stopPropagation() {} });
  assert.equal(toggledCount, 1, 'clicking .ag-v2-habitat-prop must fire recall/release toggle');
  stylesMod.syncHabitatToggleUi(fakeClickDoc, true, true);
  assert.equal(fakeHabAttrs.get('data-ag-roam-recalled'), '1');
  stylesMod.syncHabitatToggleUi(fakeClickDoc, null);
  assert.equal(fakeHabAttrs.has('data-ag-roam-recalled'), false);
  unbindHab();

  // 15) Cozy right-side compact recall huddle + self-propelled active homing (walk/step-hop, NO magnetic suction!)
  const recallTerrain = {
    winW: 1470, winH: 920,
    panes: [
      { id: 'sidebar', rect: { left: 0, top: 0, right: 278, bottom: 920 } },
      { id: 'chat', rect: { left: 280, top: 0, right: 1470, bottom: 920 } },
    ],
    dividers: [{ id: 'div-sb-chat', x: 279, y1: 0, y2: 920, leftPane: 'sidebar', rightPane: 'chat' }],
    composerRect: { left: 404, top: 804, right: 1364, bottom: 903, radius: 10 },
    habitatRect: { left: 1311, top: 782, right: 1335, bottom: 812, width: 24, height: 30 },
    composerLedge: { id: 'composer-roof', kind: 'composer', paneId: 'chat', inViewport: false, x1: 416, x2: 1352, y: 803, scale: 1 },
    textLedges: [
      { id: 'sb-1', kind: 'textLine', paneId: 'sidebar', inViewport: true, x1: 20, x2: 248, y: 460, scale: 0.8 },
      { id: 'ch-mid', kind: 'textLine', paneId: 'chat', inViewport: true, x1: 420, x2: 920, y: 610, scale: 0.8 },
      { id: 'ch-low', kind: 'textLine', paneId: 'chat', inViewport: true, x1: 420, x2: 960, y: 710, scale: 0.8 },
    ],
  };
  const rPetA = physicsMod.createPetEntity('roam-clawd', 'clawd', 470, 803, { ledge: recallTerrain.composerLedge, now });
  const rPetB = physicsMod.createPetEntity('roam-cat', 'cat', 620, 610, { ledge: recallTerrain.textLedges[1], now });
  const rPetC = physicsMod.createPetEntity('roam-dragon', 'dragon', 90, 460, { ledge: recallTerrain.textLedges[0], now });
  rPetC.paneId = 'sidebar';
  const rPetD = physicsMod.createPetEntity('roam-whale', 'whale', 1220, 803, { ledge: recallTerrain.composerLedge, now });

  const cozyMap = eventsMod.planCozyRecallTargets([rPetA, rPetB, rPetC, rPetD], recallTerrain.composerLedge, recallTerrain, stackMod);
  const xs = [...cozyMap.values()].sort((a, b) => a - b);
  assert.ok(xs[3] <= 1311 - 14, `rightmost huddle slot must stay clear left of candle (got ${xs[3]})`);
  assert.ok(xs[3] - xs[0] <= 155, `all 4 pets must huddle compactly on right side (span=${xs[3] - xs[0]}px)`);
  assert.ok(xs[0] >= 1100, `entire huddle must gather on right side of composer (leftmost=${xs[0]})`);
  assert.equal(cozyMap.get('roam-whale'), xs[3], 'rightmost pet gets rightmost slot without path crossing');

  eventsMod.startActiveRecall([rPetA, rPetB, rPetC, rPetD], recallTerrain, physicsMod, panesMod, stackMod, now + 4000);
  assert.equal(rPetA.sym, 'bang', 'pets visibly perk up before heading home');
  // After staggered reaction pause, rPetA (already on composer) MUST trot on foot (WALK_LEDGE), NOT jump/suck across!
  eventsMod.stepRecallHoming(rPetA, recallTerrain, physicsMod, panesMod, stackMod, now + 4600);
  assert.equal(rPetA.state, physicsMod.STATES.WALK_LEDGE, 'pet on composer must actively walk to cozy right huddle');
  // rPetB (200px above composer) MUST hop down step-by-step onto intermediate chat line ch-low first!
  eventsMod.stepRecallHoming(rPetB, recallTerrain, physicsMod, panesMod, stackMod, now + 4600);
  assert.equal(rPetB.state, physicsMod.STATES.RECALL_COMPOSER);
  assert.equal(rPetB.jump.targetLedge.id, 'ch-low', 'chat pet climbs down stepping-stone text lines instead of giant suction leap');
  // rPetC (left sidebar, far from divider) MUST walk toward divider along its sidebar line first!
  eventsMod.stepRecallHoming(rPetC, recallTerrain, physicsMod, panesMod, stackMod, now + 4600);
  assert.equal(rPetC.state, physicsMod.STATES.WALK_LEDGE, 'sidebar pet actively trots toward divider before squeezing through');
  assert.ok(rPetC.walkTargetX > 200, `sidebar pet must walk right toward divider x=279 (got ${rPetC.walkTargetX})`);

  // 16) Smart 2-tier z-index: default z:38 stays strictly BELOW Model Selector (z:50), Quota Popovers & Prism Dock (z:9990),
  // while elevating to z:10005 ONLY during active conversation-row drags so dragged cards never cover pets!
  assert.ok(stylesMod.ROAM_CSS.includes('.ag-roam-stage{position:fixed;inset:0;z-index:24;'), 'default stage z-index must stay below composer popovers (25), Model Selector (50) & Prism Dock (9990)');
  // Non-modal floating Radix popovers (e.g. token speed / 会话统计) must NOT hide pets, while true aria-modal dialogs still hide pets!
  const tokenStatsPopover = {
    hidden: false,
    matches: () => false,
    getAttribute: (k) => (k === 'role' ? 'dialog' : null),
    hasAttribute: (k) => k === 'data-side',
    closest: (s) => (s.includes('data-radix-popper-content-wrapper') ? {} : null),
    getBoundingClientRect: () => ({ left: 560, top: 360, right: 860, bottom: 790, width: 300, height: 430 }),
  };
  const modalDialog = {
    hidden: false,
    matches: () => false,
    getAttribute: (k) => (k === 'aria-modal' ? 'true' : k === 'role' ? 'dialog' : null),
    hasAttribute: () => false,
    closest: () => null,
    getBoundingClientRect: () => ({ left: 420, top: 200, right: 980, bottom: 680, width: 560, height: 480 }),
  };
  const mkDlgDoc = (el) => ({ body: { children: [] }, querySelectorAll: (s) => (s.includes('[role="dialog"]') ? [el] : []) });
  const dlgWin = { innerWidth: 1470, innerHeight: 920, getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1' }) };
  assert.equal(terrainMod.isMainWorkspaceOccluded(mkDlgDoc(tokenStatsPopover), dlgWin), false, 'token speed / session stats Radix popover must NOT hide pets');
  assert.equal(terrainMod.isMainWorkspaceOccluded(mkDlgDoc(modalDialog), dlgWin), true, 'true aria-modal dialog must still hide pets');

  // Shadow DOM composer popovers (#ag-prism-pulse-bar #context-card / #speed-card trapped in .agy-sheet z:0)
  // punch an exact polygon(evenodd, ...) cutout in .ag-roam-stage so the popup ALWAYS renders strictly ON TOP of pets!
  const closedCard = { hidden: true, getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }) };
  const openCard = { hidden: false, getBoundingClientRect: () => ({ left: 680, top: 530, right: 1116, bottom: 790, width: 436, height: 260 }) };
  const mkPulseDoc = (card) => ({
    querySelectorAll: (s) => (s.includes('#ag-prism-pulse-bar') ? [{ shadowRoot: { querySelectorAll: () => [card] } }] : []),
  });
  assert.equal(stylesMod.computeStagePopoverCutout(mkPulseDoc(closedCard)), '', 'closed pulse card produces no cutout');
  const cut = stylesMod.computeStagePopoverCutout(mkPulseDoc(openCard));
  assert.ok(cut.startsWith('polygon(evenodd, 0px 0px, 100% 0px, 100% 100%, 0px 100%'), `open pulse card punches exact evenodd cutout (${cut})`);
  assert.ok(cut.includes('687px 529px') && cut.includes('1117px 783px'), 'cutout matches open context-card rounded bounds');
  assert.ok(stylesMod.ROAM_CSS.includes('.ag-roam-stage[data-ui-drag="1"]{z-index:10005}'), 'stage must elevate above .ag-pp-drag-ghost (9997) while dragging conversation rows');
  const transparentDragShield = {
    hidden: false, classList: { contains: () => false }, id: '', getAttribute: () => null,
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 1470, bottom: 920, width: 1470, height: 920 }),
    querySelector: () => null,
  };
  const realImageLightbox = {
    hidden: false, classList: { contains: () => false }, id: '', getAttribute: () => null,
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 1470, bottom: 920, width: 1470, height: 920 }),
    querySelector: () => null,
  };
  const mkOccDoc = (child) => ({ body: { children: [child] }, querySelectorAll: () => [] });
  const occWin = {
    innerWidth: 1470, innerHeight: 920,
    getComputedStyle: (el) => el === transparentDragShield
      ? { position: 'fixed', display: 'block', visibility: 'visible', opacity: '1', pointerEvents: 'auto', backgroundColor: 'rgba(0, 0, 0, 0)', backdropFilter: 'none' }
      : { position: 'fixed', display: 'block', visibility: 'visible', opacity: '1', pointerEvents: 'auto', backgroundColor: 'rgba(0, 0, 0, 0.78)', backdropFilter: 'blur(8px)' },
  };
  assert.equal(terrainMod.isMainWorkspaceOccluded(mkOccDoc(transparentDragShield), occWin), false, 'transparent DnD overlay must NOT hide pets');
  assert.equal(terrainMod.isMainWorkspaceOccluded(mkOccDoc(realImageLightbox), occWin), true, 'real darkened/blurred image lightbox must still hide pets');

  // Workspace drag tracker elevates sidebar pets to top stage during conversation-row drag and restores on release
  const dLs = new Map(), wLs = new Map();
  const fakeDragDoc = { addEventListener: (t, f) => dLs.set(t, f), removeEventListener: (t) => dLs.delete(t), querySelector: () => null };
  const fakeDragWin = { addEventListener: (t, f) => wLs.set(t, f), removeEventListener: (t) => wLs.delete(t) };
  const tracker = stylesMod.createWorkspaceDragTracker(fakeDragDoc, fakeDragWin);
  const rowTarget = { closest: (s) => (s.includes('conversation-row-sidebar') ? rowTarget : null) };
  assert.equal(tracker.isActive(), false);
  dLs.get('pointerdown')({ button: 0, target: rowTarget, clientX: 80, clientY: 260 });
  wLs.get('pointermove')({ clientX: 80, clientY: 280 });
  assert.equal(tracker.isActive(), true, 'dragging conversation row activates top-layer elevation');
  wLs.get('pointerup')({});
  assert.equal(tracker.isActive(), false, 'releasing conversation row restores 120Hz scroll layer');
  tracker.dispose();

  // 17) Strict horizontal hop cap (<= MAX_SINGLE_HOP_DX) + no-left-magnet pickRestX + organic quiet-spot weighting
  assert.ok(physicsMod.MAX_SINGLE_HOP_DX <= 140, `MAX_SINGLE_HOP_DX must stay compact (got ${physicsMod.MAX_SINGLE_HOP_DX})`);
  const wideLine = {
    id: 'wide-1', kind: 'textLine', paneId: 'chat', inViewport: true, x1: 420, x2: 1280, y: 500, scale: 0.8,
    restZones: [{ x: 434, kind: 'lineStart', priority: 1 }, { x: 1266, kind: 'lineTail', priority: 1 }, { x: 850, kind: 'lineMid', priority: 2 }],
  };
  for (let i = 0; i < 12; i++) {
    const rx = physicsMod.pickRestX(wideLine, 760, 0.8);
    assert.ok(Math.abs(rx - 760) <= physicsMod.MAX_SINGLE_HOP_DX, `pickRestX must stay near preferredX=760 without leftward yank (got ${rx})`);
  }
  // Organic quiet-spot weighting: dense left stack vs sparse right user bubble -> sleepy pet favors quiet right bubble naturally (still non-deterministic!)
  const denseLines = [
    { id: 'dl-1', kind: 'textLine', paneId: 'chat', x1: 420, x2: 650, y: 460, scale: 0.8 },
    { id: 'dl-2', kind: 'textLine', paneId: 'chat', x1: 420, x2: 650, y: 482, scale: 0.8 },
    { id: 'dl-3', kind: 'textLine', paneId: 'chat', x1: 420, x2: 650, y: 504, scale: 0.8 },
    { id: 'dl-4', kind: 'textLine', paneId: 'chat', x1: 420, x2: 650, y: 526, scale: 0.8 },
    { id: 'dl-5', kind: 'textLine', paneId: 'chat', x1: 420, x2: 650, y: 548, scale: 0.8 },
  ];
  const quietBubble = { id: 'qb-r', kind: 'bubble', role: 'user', paneId: 'chat', x1: 700, x2: 960, y: 510, scale: 1 };
  const balTerrain = { winW: 1470, winH: 920, textLedges: [...denseLines, quietBubble], ledges: [...denseLines, quietBubble] };
  const testPet = physicsMod.createPetEntity('roam-cat', 'cat', 640, 500, { now });
  const leftCrowders = [
    physicsMod.createPetEntity('roam-clawd', 'clawd', 520, 500, { now }),
    physicsMod.createPetEntity('roam-dragon', 'dragon', 560, 482, { now }),
  ];
  let quietHits = 0;
  const trials = 400;
  for (let i = 0; i < trials; i++) {
    const picked = eventsMod.pickWeightedNearbyLedge(testPet, [testPet, ...leftCrowders], balTerrain, [denseLines[2], quietBubble], true, physicsMod.MAX_SINGLE_HOP_DX, physicsMod.ledgeBoundsX);
    assert.ok(picked && Math.abs(picked.destX - testPet.x) <= physicsMod.MAX_SINGLE_HOP_DX + 1, `hop destX must respect MAX_SINGLE_HOP_DX (dx=${Math.abs(picked.destX - testPet.x)})`);
    if (picked.ledge === quietBubble) quietHits += 1;
  }
  assert.ok(quietHits > trials * 0.57 && quietHits < trials, `sleepy pet should naturally prefer quiet sparse bubble without being rigid (got ${quietHits}/${trials})`);

  // 18) Gap-trapped recall escape: bonks twice adorably -> "Aha!" (?) -> trots to side divider -> climbs UP wall -> leaps onto composer roof -> reaches right huddle!
  const gapFloorLedge = { id: 'window-floor', kind: 'floor', paneId: 'chat', inViewport: false, x1: 16, x2: 1454, y: 916, scale: 1 };
  const gapTerrain = {
    ...recallTerrain,
    floorLedge: gapFloorLedge,
    ledges: [recallTerrain.composerLedge, gapFloorLedge],
    textLedges: [],
  };
  const trappedPet = physicsMod.createPetEntity('roam-clawd', 'clawd', 340, 916, { ledge: gapFloorLedge, now });
  trappedPet.paneId = 'chat';
  eventsMod.startActiveRecall([trappedPet], gapTerrain, physicsMod, panesMod, stackMod, now + 5000);
  let sawBonks = 0, sawLightbulb = false, sawWallClimb = false, landedComposer = false;
  for (let step = 0; step < 600; step++) {
    const tSim = now + 5020 + step * 25;
    const prevX = trappedPet.x, prevY = trappedPet.y;
    physicsMod.stepPet(trappedPet, 0.025, gapTerrain, () => null, [trappedPet], { now: tSim });
    eventsMod.stepRecallHoming(trappedPet, gapTerrain, physicsMod, panesMod, stackMod, tSim);
    if (stackMod.enforceComposerKeepOut(trappedPet, gapTerrain, physicsMod, tSim, prevX, prevY)) sawBonks += 1;
    if (trappedPet.recallWallPlan && trappedPet.sym === 'q') sawLightbulb = true;
    if (trappedPet.state === physicsMod.STATES.CLIMB_WALL) sawWallClimb = true;
    if (trappedPet.ledge?.kind === 'composer') landedComposer = true;
    if (trappedPet.recallSaluted) break;
  }
  assert.ok(sawBonks >= 2, `trapped pet should adorably bonk twice before figuring out wall climb (got ${sawBonks})`);
  assert.equal(sawLightbulb, true, 'pet flashes lightbulb ? when discovering the divider wall');
  assert.equal(sawWallClimb, true, 'pet must climb UP the vertical sidebar divider wall to clear composer height');
  assert.equal(landedComposer, true, 'pet leaps cleanly from divider wall onto composer roof');
  assert.equal(trappedPet.recallSaluted, true, 'pet finishes by trotting into right-side huddle and saluting!');
  assert.ok(trappedPet.x >= 1250 && trappedPet.x <= 1311 - 14, `final huddled x=${trappedPet.x} right beside candle`);

  // 19) Anti-long-jump & anti-cross-pane-teleport guard (exact regression for Crab -> bottom-left "设置" Settings jump!)
  const settingsLedge = { id: 'sb-settings', kind: 'textLine', paneId: 'sidebar', inViewport: true, x1: 28, x2: 74, y: 885, scale: 0.78, textSnippet: '设置' };
  const farLeftChatLine = { id: 'chat-far-left', kind: 'textLine', paneId: 'chat', inViewport: true, x1: 420, x2: 720, y: 725, scale: 0.8, textSnippet: 'Done!' };
  const crabCompLedge = { id: 'composer-roof', kind: 'composer', paneId: 'chat', inViewport: false, x1: 420, x2: 1220, y: 803, scale: 1 };
  const jumpGuardTerrain = {
    winW: 1470, winH: 920,
    vpRect: { left: 260, top: 44, right: 1450, bottom: 790, width: 1190, height: 746 },
    composerLedge: crabCompLedge,
    textLedges: [farLeftChatLine, settingsLedge], // "设置" sits at textLedges[length - 1] just like live DOM!
    ledges: [crabCompLedge, farLeftChatLine, settingsLedge],
    walls: [{ id: 'w-left', side: 'left', x: 260, y1: 44, y2: 916 }],
  };
  const crab = physicsMod.createPetEntity('roam-clawd', 'clawd', 1147, 803, { ledge: crabCompLedge, now });
  crab.paneId = 'chat';
  // a) Direct navigateToLedge / startJumpToLedge from chat composer right -> sidebar "设置" MUST be rejected!
  assert.equal(physicsMod.navigateToLedge(crab, settingsLedge, 50, now + 10, { terrain: jumpGuardTerrain }), false, 'cross-pane direct jump to sidebar 设置 must be blocked');
  assert.equal(crab.jump, null, 'crab must not launch jump arc to sidebar 设置');
  assert.equal(physicsMod.startJumpToLedge(crab, settingsLedge, 50, now + 10), false, 'startJumpToLedge hard horizontal cap blocks 1097px leap');
  // b) Same-pane target 650px to the left -> walks across composer roof first instead of flying 650px horizontally!
  const walkFirst = physicsMod.navigateToLedge(crab, farLeftChatLine, 480, now + 20, { terrain: jumpGuardTerrain });
  assert.equal(walkFirst, true, 'far horizontal same-pane target should initiate walk-first along composer');
  assert.equal(crab.state, physicsMod.STATES.WALK_LEDGE, 'crab trots horizontally along composer instead of leaping > MAX_SINGLE_HOP_DX');
  assert.equal(crab.jump, null);
  // c) Semantic brain executeBehaviorPlan with "设置" at textLedges[last] MUST filter to chat pane & never jump > MAX_SINGLE_HOP_DX!
  crab.state = physicsMod.STATES.IDLE; crab.x = 1147; crab.y = 803; crab.ledge = crabCompLedge;
  const plan = { source: 'tier1-local', mood: 'excited', scene: 'celebrate', intensity: 0.85, targetLineIndex: 1, actors: [{ pet: 'clawd', move: 'hop_to_line', pose: 'salute', sym: 'spark' }] };
  brainMod.executeBehaviorPlan(plan, [crab], jumpGuardTerrain, physicsMod, now + 30);
  assert.equal(crab.jump, null, 'brain plan must never launch wide horizontal jump across screen');
  assert.ok(crab.state === physicsMod.STATES.WALK_LEDGE || crab.state === physicsMod.STATES.IDLE, 'crab walks closer or emotes in place');
  // d) CLIMB_WALL kick-off on right wall MUST fall gently instead of flying 1000px left to a distant text line!
  const wallPet = physicsMod.createPetEntity('roam-dragon', 'dragon', 1420, 420, { now });
  wallPet.state = physicsMod.STATES.CLIMB_WALL;
  wallPet.wall = { id: 'w-r', side: 'right', x: 1434, y1: 44, y2: 916 };
  wallPet.climbUntil = now + 50;
  physicsMod.stepPet(wallPet, 0.02, jumpGuardTerrain, () => null, [wallPet], { now: now + 60 });
  assert.equal(wallPet.jump, null, 'wall kick-off with no nearby ledge within MAX_SINGLE_HOP_DX must not superman-jump');
  assert.equal(wallPet.state, physicsMod.STATES.FALL_GLIDE, 'wall kick-off glides down cleanly instead');
});

test('AI-Persona choreography (Claude/GPT/Gemini/DeepSeek), 3px overlays, poke combos, social scenes & cursor curiosity', () => {
  const now = 200000;
  // 1) Authentic 4-AI identity mapping
  assert.equal(actsMod.AI_PERSONAS.clawd.ai, 'Claude');
  assert.equal(actsMod.AI_PERSONAS.dragon.ai, 'GPT');
  assert.equal(actsMod.AI_PERSONAS.cat.ai, 'Gemini');
  assert.equal(actsMod.AI_PERSONAS.whale.ai, 'DeepSeek');

  const compLedge = { id: 'comp', kind: 'composer', paneId: 'chat', inViewport: false, x1: 420, x2: 1220, y: 800, scale: 1 };
  const textLedge = { id: 'ln-1', kind: 'textLine', paneId: 'chat', inViewport: true, x1: 420, x2: 760, y: 500, scale: 0.8 };
  const terrain = {
    winW: 1470, winH: 920,
    composerLedge: compLedge,
    habitatRect: { left: 1180, right: 1204, top: 770, bottom: 800, width: 24, height: 30 },
    textLedges: [textLedge],
    ledges: [compLedge, textLedge],
  };

  // 2) Sleeping bubble-pop wake on sudden poke!
  const whale = physicsMod.createPetEntity('roam-whale', 'whale', 600, 500, { ledge: textLedge, now });
  whale.state = physicsMod.STATES.SLEEP_ON_LINE;
  const wakeRes = actsMod.handlePoke(whale, now + 100, 10);
  assert.equal(wakeRes.wokeSleep, true, 'poking sleeping pet wakes it with bubble pop');
  assert.equal(whale.state, physicsMod.STATES.IDLE);
  assert.ok(whale.bubblePopUntil > now + 100, 'bubblePopUntil must animate burst droplets');
  assert.equal(whale.pose, 'wow');
  assert.equal(whale.sym, 'bang');

  // 3) Poke combo: 1 -> 2-3 blush -> 4+ character-specific sulk, forgiven immediately on pet-hold or feed!
  const cat = physicsMod.createPetEntity('roam-cat', 'cat', 520, 500, { ledge: textLedge, now });
  const p1 = actsMod.handlePoke(cat, now + 200, 1);
  assert.equal(p1.level, 1);
  assert.equal(cat.pose, 'wow', 'Gemini cat startles easily on first poke');
  const p2 = actsMod.handlePoke(cat, now + 500, 2);
  assert.equal(p2.level, 2);
  assert.ok(cat.blushUntil > now + 500, '2nd poke shows pink pixel blush');
  actsMod.handlePoke(cat, now + 800, 3);
  const p4 = actsMod.handlePoke(cat, now + 1100, 4);
  assert.equal(p4.sulked, true, '4th poke triggers sulk');
  assert.equal(cat.pose, 'sulk');
  assert.equal(cat.sym, 'sweat', 'Gemini cat sulks with anxious sweat');
  assert.ok(cat.sulkUntil > now + 11000, 'sulk lasts ~12s unless comforted');
  // Comforting with pet-hold forgives immediately!
  const petRes = actsMod.handlePetHold(cat, now + 1500, 5);
  assert.equal(petRes.forgiven, true, 'petting forgives sulking immediately');
  assert.equal(cat.sulkUntil, 0);
  assert.ok(cat.blushUntil > now + 1500);
  // Self-heal check after cooldown
  const clawd = physicsMod.createPetEntity('roam-clawd', 'clawd', 800, 800, { ledge: compLedge, now });
  for (let k = 0; k < 4; k++) actsMod.handlePoke(clawd, now + 2000 + k * 200, k);
  assert.equal(clawd.pose, 'sulk');
  assert.equal(clawd.sym, 'vein', 'Claude crab sulks with restrained vein');
  actsMod.stepSpecialStates(clawd, clawd.sulkUntil + 10, 50);
  assert.equal(clawd.sulkUntil, 0, 'sulk self-heals cleanly after cooldown');

  // 4) Right-click character-flavored feed + nearby GPT Dragon spectator trotting over!
  const dragon = physicsMod.createPetEntity('roam-dragon', 'dragon', 910, 800, { ledge: compLedge, now });
  const feedRes = actsMod.handleRandomFeed(clawd, [clawd, dragon], terrain, physicsMod, now + 5000, 20);
  assert.ok(actsMod.AI_PERSONAS.clawd.feedPool.includes(feedRes.dish), `Claude feed dish=${feedRes.dish} must come from Claude pool`);
  assert.equal(feedRes.spectators, 1, 'nearby GPT Dragon watches feeding');
  assert.equal(dragon.state, physicsMod.STATES.WALK_LEDGE, 'GPT Dragon enthusiastically trots closer on same ledge to watch');

  // 5) Rapid drag shake & hard landing trigger orbiting dizzy stars
  assert.equal(actsMod.trackDragShake(cat, 260, now + 6000), false);
  assert.equal(actsMod.trackDragShake(cat, -260, now + 6120), false);
  assert.equal(actsMod.trackDragShake(cat, 260, now + 6240), false);
  assert.equal(actsMod.trackDragShake(cat, -260, now + 6360), true, '3 rapid direction flips trigger dizzy stars');
  assert.ok(cat.dizzyUntil > now + 6360);
  actsMod.stepSpecialStates(cat, now + 6500, 30);
  assert.equal(cat.pose, 'worry');
  assert.equal(actsMod.triggerImpactDizzy(whale, 520, now + 7000), true, 'hard landing vy>=420 triggers dizzy stars');

  // 6) DeepSeek 3-stage Deep Thinking chain: stage 1 dots -> stage 2 idea lightbulb -> stage 3 whaleSpout!
  whale.dizzyUntil = 0; whale.state = physicsMod.STATES.IDLE;
  whale.deepThink = { stage: 1, nextAt: now + 8000 };
  actsMod.stepSpecialStates(whale, now + 8010, 40);
  assert.equal(whale.deepThink.stage, 2);
  assert.ok(whale.ideaUntil > now + 8010, 'DeepSeek stage 2 flashes idea lightbulb');
  actsMod.stepSpecialStates(whale, whale.deepThink.nextAt + 10, 45);
  assert.equal(whale.deepThink.stage, 3);
  assert.equal(whale.pose, 'whaleSpout', 'DeepSeek stage 3 erupts in triumphant whaleSpout');

  // 7) Dual-pet encounter greeting & stacking micro-expressions
  const a = physicsMod.createPetEntity('roam-dragon', 'dragon', 500, 800, { ledge: compLedge, now });
  const b = physicsMod.createPetEntity('roam-clawd', 'clawd', 560, 800, { ledge: compLedge, now });
  let greeted = 0;
  for (let i = 0; i < 40 && !greeted; i++) {
    a.lastGreetAt = 0; b.lastGreetAt = 0; a.poseUntil = 0; b.poseUntil = 0;
    greeted = actsMod.stepSocialMicroScenes([a, b], terrain, physicsMod, now + 30000 + i * 100, 60);
  }
  assert.equal(greeted, 1, 'nearby GPT Dragon and Claude Crab greet each other');
  assert.equal(a.pose, 'chatGreet');
  const holder = physicsMod.createPetEntity('roam-clawd', 'clawd', 700, 800, { ledge: compLedge, now });
  const rider = physicsMod.createPetEntity('roam-cat', 'cat', 700, 770, { ledge: compLedge, now });
  rider.stackedOn = holder.id;
  actsMod.stepSocialMicroScenes([holder, rider], terrain, physicsMod, now + 40000, 70);
  assert.equal(holder.sym, 'sweat', 'stacked holder shows effort sweat');
  assert.equal(rider.pose, 'wave', 'stacked rider waves playfully');

  // 8) Cursor curiosity: nearby stationary cursor tracks eyeScan & tilts head
  const curiousCat = physicsMod.createPetEntity('roam-cat', 'cat', 600, 500, { ledge: textLedge, now });
  actsMod.stepCursorCuriosity([curiousCat], { x: 675, y: 490, movedAt: now + 50000 }, now + 50600, 80);
  assert.ok(curiousCat.eyeScan === 1 || curiousCat.pose === 'tilt', 'nearby cursor triggers eyeScan tracking or curious head tilt');

  // 9) Custom 3px pixel overlays paint cleanly onto canvas without throwing
  let rectsPainted = 0;
  const mockCtx = { save() {}, restore() {}, fillRect() { rectsPainted++; }, fillStyle: '', globalAlpha: 1 };
  const overlayPet = physicsMod.createPetEntity('roam-whale', 'whale', 600, 500, { ledge: textLedge, now });
  overlayPet.state = physicsMod.STATES.SLEEP_ON_LINE;
  overlayPet.blushUntil = now + 90000;
  overlayPet.bubblePopUntil = now + 90000;
  overlayPet.dizzyUntil = now + 90000;
  overlayPet.ideaStartAt = now + 59000;
  overlayPet.ideaUntil = now + 90000;
  overlayPet.deepThink = { stage: 1, nextAt: now + 90000 };
  assert.equal(actsMod.hasActiveOverlay(overlayPet, now + 60000), true);
  actsMod.drawCustomOverlays(mockCtx, overlayPet, now + 60000);
  assert.ok(rectsPainted >= 20, `expected crisp 3px pixel overlay rects painted, got ${rectsPainted}`);

  // 10) Late-night sleep bias & 22:00 detection
  const lateNightTs = new Date('2026-12-21T23:30:00+08:00').getTime();
  assert.equal(actsMod.isLateNight(lateNightTs), true);
  assert.ok(actsMod.getSleepBias(whale, lateNightTs).probBonus > 0.1);

  // 11) New Chat Home Screen regression: findActiveComposer MUST prefer inner .surface-composer-card (y=840)
  // over outer [data-testid="agent-input-box"] wrapper (y=798 containing [本机][不关联项目] toolbar) so pets never float in mid-air!
  const innerCard = {
    hidden: false, isConnected: true, closest: () => null,
    getBoundingClientRect: () => ({ left: 400, top: 840, right: 1280, bottom: 904, width: 880, height: 64 }),
  };
  const outerBox = {
    hidden: false, isConnected: true, closest: () => null,
    querySelector: (s) => (s === '.surface-composer-card' ? innerCard : null),
    getBoundingClientRect: () => ({ left: 400, top: 798, right: 1280, bottom: 904, width: 880, height: 106 }),
  };
  const homeDoc = {
    querySelectorAll: (sel) => {
      if (sel === '[data-testid="agent-input-box"] .surface-composer-card') return [innerCard];
      if (sel === '.surface-composer-card') return [innerCard];
      if (sel === '[data-testid="agent-input-box"]') return [outerBox];
      if (sel.includes('agent-input-box') && sel.includes('surface-composer-card')) return [outerBox, innerCard]; // DOM parent-first order!
      return [];
    },
    querySelector: (sel) => {
      if (sel === '[data-testid="agent-input-box"] .surface-composer-card' || sel === '.surface-composer-card') return innerCard;
      if (sel === '[data-testid="agent-input-box"]') return outerBox;
      return null;
    },
  };
  const homeWin = { innerWidth: 1470, innerHeight: 920, getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1', borderTopLeftRadius: '12px' }) };
  const activeComp = viewClipMod.findActiveComposer(homeDoc, homeWin, null);
  assert.equal(activeComp?.el, innerCard, 'findActiveComposer must pick inner .surface-composer-card, never outer agent-input-box wrapper');
  assert.equal(activeComp?.rect?.top, 840, 'composer roof must sit pixel-flush at y=840 instead of floating 42px above at y=798');

  // 12) Redesigned PrismPet Atelier Dock Mascot Tab: 4-AI squad cards, remote pet/feed, collapsible brain & quick guide!
  const dockTabMod = require(path.join(ROOT, 'vendor/prism-dock/dock-tab-mascot.js'));
  const mkNode = (tag) => {
    const attrs = new Map(), ls = new Map(), children = [];
    const n = {
      tagName: String(tag || 'div').toUpperCase(), className: '', textContent: '', value: '', hidden: false, disabled: false, style: {}, children, parentNode: null,
      classList: { _s: new Set(), add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); }, toggle(c, f) { if (f === undefined) { if (this._s.has(c)) this._s.delete(c); else this._s.add(c); } else if (f) this._s.add(c); else this._s.delete(c); }, contains(c) { return this._s.has(c); } },
      setAttribute(k, v) { attrs.set(k, String(v)); }, getAttribute(k) { return attrs.get(k) ?? null; }, removeAttribute(k) { attrs.delete(k); },
      addEventListener(t, f) { ls.set(t, f); }, removeEventListener(t) { ls.delete(t); },
      appendChild(c) { if (c) { c.parentNode = n; children.push(c); } return c; },
      click() { ls.get('click')?.({ stopPropagation() {}, preventDefault() {} }); },
      querySelector(sel) {
        const m = sel.match(/^\[([^=\]]+)="([^"]+)"\]$/);
        const dfs = (x) => {
          for (const c of x.children || []) {
            if (m && c.getAttribute?.(m[1]) === m[2]) return c;
            const f = dfs(c); if (f) return f;
          }
          return null;
        };
        return dfs(n);
      },
    };
    return n;
  };
  const uiKit = {
    clr(el) { el.children.length = 0; },
    mk(_x, tag, props = {}, kids = []) {
      const el = mkNode(tag);
      for (const [k, v] of Object.entries(props || {})) {
        if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = v;
        else if (k === 'style') Object.assign(el.style, v);
        else if (k === 'on') for (const [ev, fn] of Object.entries(v)) el.addEventListener(ev, fn);
        else if (k === 'value' || k === 'hidden' || k === 'disabled') el[k] = v;
        else el.setAttribute(k, v);
      }
      for (const c of kids || []) el.appendChild(c);
      return el;
    },
    section(_x, o) {
      const s = mkNode('section');
      for (const [k, v] of Object.entries(o.attrs || {})) s.setAttribute(k, v);
      for (const c of o.children || []) s.appendChild(c);
      return s;
    },
  };
  const patches = [], remoteActs = [];
  const hostEl = mkNode('div');
  const dockCtx = {
    lang: 'zh-CN', uiKit,
    state: { config: { language: 'zh-CN', mascot: 'quad', mascotRoam: 'on', mascotBrain: 'auto' } },
    win: { __agPrismMascotRoam: { getStatus: () => ({ status: 'roaming', petCount: 4 }), interactPet: (k, a) => { remoteActs.push(`${k}:${a}`); return true; } } },
    patchConfig: (p) => { patches.push(p); Object.assign(dockCtx.state.config, p); },
    t: (k) => k, toast: () => {},
  };
  dockTabMod.render(hostEl, dockCtx);
  assert.ok(hostEl.querySelector('[data-testid="prism-mascot-card-clawd"]'), 'Claude card renders');
  assert.ok(hostEl.querySelector('[data-testid="prism-mascot-card-cat"]'), 'Gemini card renders');
  assert.ok(hostEl.querySelector('[data-testid="prism-mascot-card-dragon"]'), 'GPT card renders');
  assert.ok(hostEl.querySelector('[data-testid="prism-mascot-card-whale"]'), 'DeepSeek card renders');
  // Remote feed button calls interactPet('whale', 'feed') cleanly!
  hostEl.querySelector('[data-testid="prism-mascot-feed-whale"]').click();
  assert.deepEqual(remoteActs, ['whale:feed']);
  // Quick guide toggles open/closed
  const guideBody = hostEl.querySelector('[data-testid="prism-mascot-guide-body"]');
  assert.equal(guideBody.hidden, true);
  hostEl.querySelector('[data-testid="prism-mascot-guide-toggle"]').click();
  assert.equal(guideBody.hidden, false);
  // Collapsible LLM box hides when switched to local mode
  const llmBox = hostEl.querySelector('[data-testid="prism-mascot-brain-llm-box"]');
  assert.equal(llmBox.hidden, false);
  hostEl.querySelector('[data-seg-val="local"]').click();
  assert.equal(llmBox.hidden, true);

  // 13) Visually-hidden .sr-only accessibility headings (<h5 class="sr-only">用户消息</h5>, 1x1px clip:rect(0,0,0,0)) MUST NEVER produce phantom ledges!
  const srHeading = {
    tagName: 'H5', className: 'sr-only select-none m-0',
    closest: (s) => (s.includes('.sr-only') ? srHeading : null),
    getBoundingClientRect: () => ({ left: 404, top: 317, right: 405, bottom: 318, width: 1, height: 1 }),
  };
  const clipZeroHeading = {
    tagName: 'H6', className: 'visually-hidden',
    closest: () => null,
    getBoundingClientRect: () => ({ left: 404, top: 482, right: 405, bottom: 483, width: 1, height: 1 }),
  };
  const srTextNodes = [
    { nodeValue: '用户消息', parentElement: srHeading },
    { nodeValue: '正在执行', parentElement: clipZeroHeading },
  ];
  let wIdx = 0;
  const fakeMsg = { getAttribute: () => 'user-message', querySelectorAll: () => [] };
  const fakeVp = {
    hidden: false, isConnected: true,
    querySelectorAll: (s) => (s.includes('user-message') ? [fakeMsg] : []),
    getBoundingClientRect: () => ({ left: 380, top: 40, right: 1380, bottom: 760, width: 1000, height: 720 }),
  };
  const fakeSrDoc = {
    querySelectorAll: (s) => (s.includes('autoscroll-viewport') ? [fakeVp] : []),
    querySelector: () => null,
    createRange: () => ({ selectNodeContents() {}, getClientRects: () => [{ left: 404, top: 317, right: 460, bottom: 339, width: 56, height: 22 }] }),
    createTreeWalker: () => ({ nextNode: () => (wIdx < srTextNodes.length ? srTextNodes[wIdx++] : null) }),
  };
  const fakeSrWin = {
    innerWidth: 1470, innerHeight: 920,
    getComputedStyle: (el) => el === clipZeroHeading
      ? { display: 'block', visibility: 'visible', opacity: '1', clip: 'rect(0px, 0px, 0px, 0px)', fontSize: '14px', lineHeight: '22px' }
      : { display: 'block', visibility: 'visible', opacity: '1', fontSize: '14px', lineHeight: '22px' },
  };
  const srLedges = terrainMod.scanTerrain(fakeSrDoc, fakeSrWin).textLedges;
  assert.equal(srLedges.length, 0, `sr-only / 1x1 visually-hidden headings must produce 0 ledges (got ${srLedges.length})`);

  // 13b) Regression: inline <code> text line inside full-width <li> (or <pre> text line) MUST NOT stretch x2 to anchorEl.right in resolveAnchorPosition!
  const fakeLi = { isConnected: true, tagName: 'LI', getBoundingClientRect: () => ({ left: 428, top: 549, right: 1356, bottom: 597, width: 928, height: 48 }) };
  const inlineCodeLine = { id: 'ln-code', kind: 'code', isBlockBox: false, x1: 428, x2: 1022.9, y: 576.2, spanWidth: 594.9, offsetXInAnchor: 0, offsetYInAnchor: 27.2, anchorEl: fakeLi };
  const resolvedLine = terrainMod.resolveAnchorPosition(inlineCodeLine);
  assert.equal(resolvedLine.x2, 1022.9, `inline code text line must keep exact glyph x2=1022.9, never stretch to li.right=1356 (got ${resolvedLine.x2})`);
  const blockCodeBox = { id: 'blk-pre', kind: 'code', isBlockBox: true, x1: 432, x2: 1352, y: 549, spanWidth: 920, offsetXInAnchor: 4, offsetYInAnchor: 0, anchorEl: fakeLi };
  assert.equal(terrainMod.resolveAnchorPosition(blockCodeBox).x2, 1352, 'real block <pre> top border still tracks live container width');

  // 14) Recall physics regression (exact video fix):
  // a) Recalled pet falling MUST land physically on solid text lines (zero ghosting through text!)
  // b) Recalled pet on right user bubble walks left toward reply text first instead of diving 600px!
  // c) Sidebar pet high up with no chat line across divider descends inside sidebar instead of 600px diagonal flight!
  const userBub = { id: 'ub', kind: 'bubble', paneId: 'chat', inViewport: true, x1: 1020, x2: 1260, y: 200, scale: 1 };
  const reply1 = { id: 'r1', kind: 'textLine', paneId: 'chat', inViewport: true, x1: 420, x2: 840, y: 265, scale: 0.8 };
  const reply2 = { id: 'r2', kind: 'textLine', paneId: 'chat', inViewport: true, x1: 420, x2: 1240, y: 340, scale: 0.8 };
  const recComp = { id: 'comp', kind: 'composer', paneId: 'chat', inViewport: false, x1: 420, x2: 1280, y: 800, scale: 1 };
  const sbTop = { id: 'sb1', kind: 'textLine', paneId: 'sidebar', inViewport: true, x1: 20, x2: 240, y: 180, scale: 0.8 };
  const sbMid = { id: 'sb2', kind: 'textLine', paneId: 'sidebar', inViewport: true, x1: 20, x2: 240, y: 240, scale: 0.8 };
  const recT = {
    winW: 1470, winH: 920,
    panes: [{ id: 'sidebar', rect: { left: 0, top: 0, right: 279, bottom: 920 } }, { id: 'chat', rect: { left: 280, top: 0, right: 1470, bottom: 920 } }],
    dividers: [{ id: 'div-sc', leftPane: 'sidebar', rightPane: 'chat', x: 279, y1: 44, y2: 916 }],
    composerLedge: recComp,
    textLedges: [sbTop, userBub, sbMid, reply1, reply2],
    ledges: [recComp, sbTop, userBub, sbMid, reply1, reply2],
  };
  const crabTop = physicsMod.createPetEntity('roam-clawd', 'clawd', 1180, 200, { ledge: userBub, now });
  crabTop.recalled = true; crabTop.recallTargetX = 1200; crabTop.recallReactUntil = 0;
  eventsMod.stepRecallHoming(crabTop, recT, physicsMod, panesMod, stackMod, now + 100);
  assert.equal(crabTop.state, physicsMod.STATES.WALK_LEDGE, 'recalled crab on right bubble walks left toward reply text first');
  assert.ok(crabTop.walkTargetX < 1100, `expected leftward walk toward reply text, got ${crabTop.walkTargetX}`);
  // Falling while recalled MUST land on solid reply2 (y=340), NOT ghost through to y=800!
  crabTop.state = physicsMod.STATES.FALL_GLIDE; crabTop.ledge = null; crabTop.x = 1100; crabTop.y = 335; crabTop.vx = 0; crabTop.vy = 120;
  physicsMod.stepPet(crabTop, 0.05, recT, () => null, [crabTop], { now: now + 200 });
  assert.equal(crabTop.ledge, reply2, 'recalled falling pet must land on solid text line reply2 without ghosting through');
  // Sidebar pet at y=180 (no chat line at y=180 near divider) hops down to sbMid (y=240) instead of diagonally flying to comp (y=800)!
  const sbPet = physicsMod.createPetEntity('roam-cat', 'cat', 228, 180, { ledge: sbTop, now });
  sbPet.paneId = 'sidebar'; sbPet.recalled = true; sbPet.recallTargetX = 1150; sbPet.recallReactUntil = 0;
  eventsMod.stepRecallHoming(sbPet, recT, physicsMod, panesMod, stackMod, now + 300);
  assert.notEqual(sbPet.state, 'SQUEEZE_DIVIDER', 'high sidebar pet must NOT diagonally squeeze 620px down to composer');
  assert.equal(sbPet.jump?.targetLedge, sbMid, 'high sidebar pet hops down 1-2 sidebar lines first');

  // 15) Brisk recall + isolated "just now" empty-air descent (Plan 1 kitty leap-off + Plan 2 wall pole-slide, random mix, NEVER stuck!)
  const justNowLedge = { id: 'just-now', kind: 'textLine', paneId: 'chat', inViewport: true, x1: 720, x2: 790, y: 360, scale: 0.8 };
  const airT = {
    winW: 1470, winH: 920,
    panes: [{ id: 'sidebar', rect: { left: 0, top: 0, right: 279, bottom: 920 } }, { id: 'chat', rect: { left: 280, top: 0, right: 1470, bottom: 920 } }],
    dividers: [{ id: 'div-sc', leftPane: 'sidebar', rightPane: 'chat', x: 279, y1: 44, y2: 916 }],
    composerLedge: recComp,
    textLedges: [justNowLedge],
    ledges: [recComp, justNowLedge],
  };
  // 15a) Plan 1: Far from walls on isolated "just now" -> kitty leap-off (vy = -95) + dropIgnoreLedge prevents self-catch -> lands cleanly on composer with soft jelly settle!
  const stuckPet = physicsMod.createPetEntity('roam-clawd', 'clawd', 755, 360, { ledge: justNowLedge, now });
  stuckPet.recalled = true; stuckPet.recallTargetX = 1180; stuckPet.recallReactUntil = 0;
  eventsMod.stepRecallHoming(stuckPet, airT, physicsMod, panesMod, stackMod, now + 400);
  assert.equal(stuckPet.state, physicsMod.STATES.FALL_GLIDE, 'isolated just-now pet leaps off into brisk recall drop');
  assert.ok(stuckPet.vy < 0, `kitty leap-off must start with small upward hop (got vy=${stuckPet.vy})`);
  assert.equal(stuckPet.dropIgnoreLedge, justNowLedge, 'must record dropIgnoreLedge so it never re-catches just-now on frame 1');
  assert.equal(stuckPet.recoilSettle, 1, 'schedules soft jelly settle on touchdown');
  for (let s = 0; s < 140 && stuckPet.state === physicsMod.STATES.FALL_GLIDE; s++) {
    physicsMod.stepPet(stuckPet, 0.02, airT, () => null, [stuckPet], { now: now + 420 + s * 20 });
  }
  assert.equal(stuckPet.ledge, recComp, 'isolated just-now pet MUST fall cleanly past just-now and land on composer (never stuck!)');
  assert.equal(stuckPet.jellyPop?.mode, 'recoil', 'touchdown plays soft jelly settle');

  // 15b) Plan 2: Near left chat divider (x=360, dist=80px <= 210) -> can trigger wall pole-slide (dir: 1) & leap cleanly onto composer!
  const origRand = Math.random;
  try {
    Math.random = () => 0.1; // Force Plan 2 branch (< 0.48)
    const wallEdgeLedge = { id: 'edge-line', kind: 'textLine', paneId: 'chat', inViewport: true, x1: 310, x2: 460, y: 360, scale: 0.8 };
    const slideT = { ...airT, textLedges: [wallEdgeLedge], ledges: [recComp, wallEdgeLedge] };
    const slidePet = physicsMod.createPetEntity('roam-cat', 'cat', 360, 360, { ledge: wallEdgeLedge, now });
    slidePet.recalled = true; slidePet.recallTargetX = 1140; slidePet.recallReactUntil = 0;
    eventsMod.stepRecallHoming(slidePet, slideT, physicsMod, panesMod, stackMod, now + 600);
    assert.equal(slidePet.recallWallPlan?.dir, 1, 'near-wall pet can trigger Plan 2 downward pole-slide');
    assert.equal(slidePet.state, physicsMod.STATES.RECALL_COMPOSER, 'hops onto nearest side divider/wall to start pole-slide');
    // Finish wall-attach hop -> enters CLIMB_WALL sliding DOWN (climbDir = +1) at brisk 215 px/s!
    physicsMod.stepPet(slidePet, 0.02, slideT, () => null, [slidePet], { now: now + 900 });
    assert.equal(slidePet.state, physicsMod.STATES.CLIMB_WALL);
    assert.equal(slidePet.climbDir, 1, 'pole-slide immediately slides downward (dir: +1)');
    const yBefore = slidePet.y;
    for (let s = 0; s < 120 && slidePet.state === physicsMod.STATES.CLIMB_WALL; s++) {
      const tStep = now + 920 + s * 20;
      physicsMod.stepPet(slidePet, 0.02, slideT, () => null, [slidePet], { now: tStep });
      eventsMod.stepRecallHoming(slidePet, slideT, physicsMod, panesMod, stackMod, tStep);
    }
    assert.ok(slidePet.y > yBefore + 250, 'brisk pole-slide descends along wall');
    assert.equal(slidePet.state, physicsMod.STATES.RECALL_COMPOSER, 'leaps cleanly onto composer once near comp.y - 54');
    assert.equal(slidePet.jump?.targetLedge, recComp);
  } finally {
    Math.random = origRand;
  }

  // 15c) Recall walk speed is brisker than normal strolling (285 vs 36 px/s) & DeepSeek whale uses smooth water-bob without sit-up breath!
  const briskPet = physicsMod.createPetEntity('roam-whale', 'whale', 600, 800, { ledge: recComp, now });
  briskPet.recalled = true; briskPet.recallTargetX = 1000; briskPet.state = physicsMod.STATES.WALK_LEDGE; briskPet.walkTargetX = 1000;
  physicsMod.stepPet(briskPet, 0.05, airT, () => null, [briskPet], { now: now + 1200 });
  assert.ok(briskPet.x >= 611, `brisk recall walk must move >= 11px in 50ms (~285 px/s, moved ${(briskPet.x - 600).toFixed(1)}px)`);

  // 15d) Anti-ping-pong regression: recalled pet on short left-side line (x:404..530) with unreachable far-right bubble below (x:750..1350)
  // and left wall at x=298 MUST NOT pace left<->right forever; must cleanly attach to wall (Plan 2) or leap off (Plan 1) and descend!
  const shortLeft = { id: 'files-row', kind: 'textLine', paneId: 'chat', inViewport: true, x1: 404, x2: 530, y: 188, scale: 0.8 };
  const farRightBub = { id: 'far-bub', kind: 'bubble', paneId: 'chat', inViewport: true, x1: 750, x2: 1350, y: 260, scale: 1 };
  const pingT = {
    winW: 1470, winH: 920,
    vpRect: { left: 298, top: 44, right: 1470, bottom: 800, width: 1172, height: 756 },
    panes: [{ id: 'sidebar', rect: { left: 0, top: 0, right: 297, bottom: 920 } }, { id: 'chat', rect: { left: 298, top: 0, right: 1470, bottom: 920 } }],
    dividers: [{ id: 'div-sc', leftPane: 'sidebar', rightPane: 'chat', x: 297.5, y1: 44, y2: 916 }],
    composerLedge: recComp,
    textLedges: [shortLeft, farRightBub],
    ledges: [recComp, shortLeft, farRightBub],
  };
  try {
    Math.random = () => 0.1; // Force Plan 2 near left wall
    const dr = physicsMod.createPetEntity('roam-dragon', 'dragon', 495, 188, { ledge: shortLeft, now });
    dr.recalled = true; dr.recallTargetX = 1180; dr.recallReactUntil = 0;
    let walkedLeft = false, attachedWall = false;
    for (let s = 0; s < 160; s++) {
      const tStep = now + 1500 + s * 20;
      physicsMod.stepPet(dr, 0.02, pingT, () => null, [dr], { now: tStep });
      eventsMod.stepRecallHoming(dr, pingT, physicsMod, panesMod, stackMod, tStep);
      if (dr.state === physicsMod.STATES.WALK_LEDGE && dr.walkTargetX < 430) walkedLeft = true;
      if (dr.state === physicsMod.STATES.CLIMB_WALL) { attachedWall = true; break; }
    }
    assert.equal(walkedLeft, true, 'dragon walks briskly to left edge toward divider wall');
    assert.equal(attachedWall, true, 'dragon immediately attaches to wall and pole-slides down without ping-ponging back right!');
  } finally {
    Math.random = origRand;
  }

  // 15e) Composer charged first-leap (relaxed 230px gap + 280ms crouch anticipation):
  // Pet on composer (y=803) can reach bottom chat text 185px above (y=618) with visible crouch-charge squish, then spring up!
  const bottomChatLine = { id: 'bot-ln', kind: 'textLine', paneId: 'chat', inViewport: true, x1: 420, x2: 1180, y: 618, scale: 0.78 };
  const gapT = {
    winW: 1470, winH: 920,
    vpRect: { left: 298, top: 44, right: 1470, bottom: 800, width: 1172, height: 756 },
    composerLedge: { id: 'comp', kind: 'composer', paneId: 'chat', inViewport: false, x1: 404, x2: 1364, y: 803, scale: 1 },
    textLedges: [bottomChatLine], ledges: [bottomChatLine],
  };
  const jumper = physicsMod.createPetEntity('roam-cat', 'cat', 760, 803, { ledge: gapT.composerLedge, now });
  const okLaunch = physicsMod.navigateToLedge(jumper, bottomChatLine, 760, now + 2000, { terrain: gapT });
  assert.equal(okLaunch, true, 'composer pet can reach bottom chat line 185px above (<= 230px relaxed gap)');
  assert.equal(jumper.jump?.chargeMs, 280, 'tall first leap (>115px) arms 280ms crouch charge-up');
  assert.equal(jumper.jump?.launched, false);
  // Halfway through charge-up -> crouched flat on composer & boundary jelly does NOT erase crouch!
  physicsMod.stepPet(jumper, 0.02, gapT, () => null, [jumper], { now: now + 2160 });
  panesMod.evalUniversalBoundaryJelly(jumper, 760, 803, [{ id: 'b', axis: 'h', y: 700, x1: 400, x2: 1200 }], now + 2160);
  assert.equal(jumper.y, 803, 'feet stay planted on composer during crouch charge-up');
  assert.ok(jumper.jellySx > 1.14 && jumper.jellySy < 0.84, `pet crouches wide/low while charging (${jumper.jellySx.toFixed(2)}x${jumper.jellySy.toFixed(2)})`);
  // Past chargeMs -> uncoils and launches upward!
  physicsMod.stepPet(jumper, 0.02, gapT, () => null, [jumper], { now: now + 2400 });
  assert.equal(jumper.jump?.launched, true);
  assert.ok(jumper.y < 780, `pet launches upward off composer after charge-up (y=${jumper.y.toFixed(1)})`);
  // Completes landing cleanly on bottomChatLine
  physicsMod.stepPet(jumper, 0.02, gapT, () => null, [jumper], { now: now + 2950 });
  assert.equal(jumper.ledge, bottomChatLine);

  // 15f) Wide-screen bidirectional cross-pane squeeze (divX=297.5, centered chat x1=408 -> 124.5px gap!):
  // Chat pet at leftmost edge (x=422) can jelly-squeeze into sidebar, AND sidebar pet can squeeze back into chat!
  const wideSbLedge = { id: 'wsb', kind: 'sidebar', paneId: 'sidebar', inViewport: true, x1: 20, x2: 291, y: 420, scale: 0.78 };
  const wideChatLedge = { id: 'wch', kind: 'textLine', paneId: 'chat', inViewport: true, x1: 408, x2: 1180, y: 420, scale: 0.78 };
  const wideCrossT = {
    winW: 1470, winH: 920,
    panes: [{ id: 'sidebar', rect: { left: 0, top: 0, right: 297, bottom: 920 } }, { id: 'chat', rect: { left: 298, top: 0, right: 1470, bottom: 920 } }],
    dividers: [{ id: 'div-sc', leftPane: 'sidebar', rightPane: 'chat', x: 297.5, y1: 44, y2: 916 }],
    textLedges: [wideSbLedge, wideChatLedge],
  };
  try {
    Math.random = () => 0.1;
    const goSbPet = physicsMod.createPetEntity('roam-cat', 'cat', 422, 420, { ledge: wideChatLedge, now });
    assert.equal(panesMod.tryCrossPaneSqueeze(goSbPet, wideCrossT, physicsMod, now + 3000), true, 'chat pet at wide-screen left edge (124.5px from divider) can jelly-squeeze into sidebar');
    assert.equal(goSbPet.state, 'SQUEEZE_DIVIDER');
    const backChatPet = physicsMod.createPetEntity('roam-cat', 'cat', 274, 420, { ledge: wideSbLedge, now });
    backChatPet.paneId = 'sidebar';
    assert.equal(panesMod.tryCrossPaneSqueeze(backChatPet, wideCrossT, physicsMod, now + 3100), true, 'sidebar pet can jelly-squeeze back into centered chat (111px margin)');
    assert.equal(backChatPet.state, 'SQUEEZE_DIVIDER');
    // Pet far on the right side of chat (x=960) MUST still be blocked from cross-screen squeeze!
    const farChatPet = physicsMod.createPetEntity('roam-clawd', 'clawd', 960, 420, { ledge: wideChatLedge, now });
    assert.equal(panesMod.tryCrossPaneSqueeze(farChatPet, wideCrossT, physicsMod, now + 3200), false, 'far-right chat pet must NOT cross-screen squeeze into sidebar');
  } finally {
    Math.random = origRand;
  }
  const clientSrc = fs.readFileSync(path.join(ROOT, 'vendor', 'mascot-roam', 'mascot-roam-client.js'), 'utf8');
  const stylesSrc = fs.readFileSync(path.join(ROOT, 'vendor', 'mascot-roam', 'mascot-roam-styles.js'), 'utf8');
  assert.ok(stylesSrc.includes("pet.kind !== 'whale' && tickIdx % 20 >= 10"), 'original 1s/1s breath preserved for non-whale pets while suppressing whale sit-up squash');
  assert.ok(clientSrc.includes('whaleBob') && clientSrc.includes('2000'), 'DeepSeek whale uses smooth 2s oceanic float bob');
  assert.ok(clientSrc.includes('ag-prism:roam-state-changed') && clientSrc.includes('llmBackoffUntil'), 'client broadcasts live roam state changes and backs off offline Tier 2 probes');
});

test('In-chat image borders, 4-edge jelly crossing, photo-op sticker drop, ambient tint, edge peek & 4-AI gallery acts', () => {
  const now = 3_000_000;
  // 1) Scanning visible chat images: accepts content img (280x180) & 64x64 thumbnail, skips 32x32 avatar & composer img
  const mkImg = (rect, extra = {}) => ({
    tagName: 'IMG', complete: true, naturalWidth: rect.width, alt: extra.alt || '', className: extra.cls || '',
    hidden: false, isConnected: true,
    closest: (sel) => (extra.inComposer && sel.includes('agent-input-box') ? {} : null),
    getBoundingClientRect: () => rect,
  });
  const mainImg = mkImg({ left: 460, top: 240, right: 740, bottom: 420, width: 280, height: 180 });
  const thumbImg = mkImg({ left: 780, top: 260, right: 844, bottom: 324, width: 64, height: 64 });
  const tinyAvatar = mkImg({ left: 410, top: 240, right: 442, bottom: 272, width: 32, height: 32 }, { alt: 'avatar' });
  const compImg = mkImg({ left: 500, top: 820, right: 580, bottom: 890, width: 80, height: 70 }, { inComposer: true });
  const vpRect = { left: 320, top: 50, right: 1360, bottom: 780, width: 1040, height: 730 };
  const fakeVp = { querySelectorAll: (s) => (s.includes('img') ? [mainImg, thumbImg, tinyAvatar, compImg] : []), scrollLeft: 0, scrollTop: 0 };
  const fakeDoc = { createElement: () => null };
  const fakeWin = { getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1' }) };
  const panes = [{ id: 'chat', el: fakeVp, rect: vpRect, scrollEl: fakeVp, scrollRect: vpRect }];

  const scan = mediaMod.collectImageFrames(fakeDoc, fakeWin, panes, fakeVp, vpRect, null, [], terrainMod.computeScaleForLedge);
  assert.equal(scan.frames.length, 2, 'must accept 280x180 + 64x64 content images and filter 32x32 avatar + composer attachment');
  assert.equal(scan.topLedges.length, 2);
  assert.equal(scan.topLedges[0].kind, 'imageTop');
  assert.equal(scan.topLedges[0].y, 240);
  assert.equal(scan.frames[0].floorLedge.kind, 'imageFloor');
  assert.equal(scan.frames[0].floorLedge.y, 418);
  assert.equal(scan.boundaries.length, 8, 'each image registers all 4 edges (v/v/h/h) as jelly-squeeze boundaries');

  // 2) Feature 1A: Crossing an image border triggers jellyPop + pixel water ripple droplets!
  const crossPet = physicsMod.createPetEntity('roam-cat', 'cat', 560, 250, { now });
  const crossed = panesMod.evalUniversalBoundaryJelly(crossPet, 560, 232, scan.boundaries, now + 50);
  assert.equal(crossed, true, 'crossing image top border triggers universal jelly boundary');
  assert.equal(crossPet.jellyPop?.axis, 'h');
  assert.ok(crossPet.imgRippleUntil > now + 50, 'crossing image border triggers water-ripple droplets');

  const mediaTerrain = {
    winW: 1440, winH: 900, panes, boundaries: scan.boundaries, imageFrames: scan.frames,
    textLedges: [...scan.topLedges],
    ledges: [...scan.topLedges, { id: 'comp', kind: 'composer', paneId: 'chat', x1: 420, x2: 1260, y: 800, scale: 1 }],
    composerLedge: { id: 'comp', kind: 'composer', paneId: 'chat', x1: 420, x2: 1260, y: 800, scale: 1 },
  };

  // 3) Feature 2C (2B + 2A): Dropping pet ON top border does NOT sticker-freeze; dropping INSIDE triggers 3.6s Photo-Op Freeze + flash, then drops onto imageFloor!
  const topDropPet = physicsMod.createPetEntity('roam-clawd', 'clawd', 580, 240, { now });
  assert.equal(mediaMod.tryHandleImageDrop(topDropPet, mediaTerrain, 0, 0, now + 100), false, 'dropping on top border keeps normal top-border landing');

  const photoPet = physicsMod.createPetEntity('roam-dragon', 'dragon', 600, 330, { now });
  assert.equal(mediaMod.tryHandleImageDrop(photoPet, mediaTerrain, 10, 10, now + 120), true, 'dropping inside image triggers sticker photo-op freeze');
  assert.ok(photoPet.imagePhoto && photoPet.imagePhoto.until === now + 120 + 3600);
  assert.ok(photoPet.photoFlashUntil > now + 120, 'photo-op triggers 3px camera flash');
  assert.equal(photoPet.pose, 'cheerSticks', 'GPT dragon strikes cheerSticks photo pose');
  // Advance past photo-op freeze -> gently drops onto imageFloor!
  mediaMod.stepPetMedia(photoPet, 0.02, mediaTerrain, physicsMod, null, now + 4000);
  assert.equal(photoPet.imagePhoto, null);
  assert.equal(photoPet.state, physicsMod.STATES.FALL_GLIDE);
  for (let s = 0; s < 80 && photoPet.state === physicsMod.STATES.FALL_GLIDE; s++) {
    physicsMod.stepPet(photoPet, 0.02, mediaTerrain, () => null, [photoPet], { now: now + 4020 + s * 20 });
  }
  assert.equal(photoPet.ledge, scan.frames[0].floorLedge, 'pet gently settles onto image internal bottom floor after photo freeze');

  // 4) Feature 3③: DeepSeek whale enters aquarium swim inside image with rising bubbles!
  const whalePet = physicsMod.createPetEntity('roam-whale', 'whale', 560, 340, { now });
  assert.equal(mediaMod.tryHandleImageDrop(whalePet, mediaTerrain, 0, 0, now + 200), true);
  mediaMod.stepPetMedia(whalePet, 0.02, mediaTerrain, physicsMod, null, now + 4100);
  assert.ok(whalePet.imageSwim, 'DeepSeek whale smoothly enters aquarium swim inside image');
  const wx0 = whalePet.x;
  mediaMod.stepPetMedia(whalePet, 0.05, mediaTerrain, physicsMod, null, now + 4200);
  assert.notEqual(whalePet.x, wx0, 'swimming whale glides horizontally across image');
  assert.ok(whalePet.swimBubblesUntil > now + 4200, 'swimming whale emits 3px pixel bubbles');

  // 5) Feature 3①: Ambient image color sampling (dark -> luminous rim + brightness; bright -> soft shadow; fallback safe)
  let drawnRgb = [20, 24, 38];
  const colorDoc = {
    createElement: () => ({
      width: 16, height: 16,
      getContext: () => ({
        clearRect() {},
        drawImage(el) { if (el?._rgb) drawnRgb = el._rgb; },
        getImageData: () => {
          const arr = new Uint8ClampedArray(16 * 16 * 4);
          for (let i = 0; i < arr.length; i += 4) { arr[i] = drawnRgb[0]; arr[i + 1] = drawnRgb[1]; arr[i + 2] = drawnRgb[2]; arr[i + 3] = 255; }
          return { data: arr };
        },
      }),
    }),
  };
  const darkFrame = { ...scan.frames[0], el: { ...mainImg, _rgb: [20, 24, 38] } };
  const brightFrame = { ...scan.frames[0], el: { ...mainImg, _rgb: [238, 232, 220] } };
  const darkAmb = mediaMod.sampleImageAmbient(darkFrame, scan.frames[0], 560, 320, colorDoc);
  const brightAmb = mediaMod.sampleImageAmbient(brightFrame, scan.frames[0], 560, 320, colorDoc);
  assert.ok(darkAmb.filter.includes('brightness(1.08)'), `dark image area applies luminous rim (${darkAmb.filter})`);
  assert.ok(brightAmb.filter.includes('drop-shadow(0 1px 3px'), `bright image area applies soft shadow (${brightAmb.filter})`);

  // 6) Feature 3②: Edge Peek-a-Boo visual clip + pose preservation after WALK_LEDGE + cursor startle!
  const peekPet = physicsMod.createPetEntity('roam-cat', 'cat', 480, 418, { ledge: scan.frames[0].floorLedge, now });
  peekPet.inImageFrameId = scan.frames[0].id;
  peekPet.imagePeek = { frameId: scan.frames[0].id, side: 'left', startAt: now, until: now + 5000 };
  peekPet.pose = 'idle'; // Simulate WALK_LEDGE finishing and resetting pose to idle
  mediaMod.stepPetMedia(peekPet, 0.02, mediaTerrain, physicsMod, null, now + 100);
  assert.equal(peekPet.pose, 'peek', 'edge peek preserves peek pose after walking to image border');
  const fakeNode = { canvas: { style: { filter: '', opacity: '', clipPath: '' } } };
  mediaMod.applyPetMediaVisuals(peekPet, fakeNode, mediaTerrain, colorDoc);
  assert.equal(fakeNode.canvas.style.opacity, '0.82');
  assert.ok(fakeNode.canvas.style.clipPath.includes('inset(0px 0px 0px 26%)'), 'left edge peek clips body slightly behind frame edge');
  // Move cursor close to peeking cat -> startled jump out!
  mediaMod.stepPetMedia(peekPet, 0.02, mediaTerrain, physicsMod, { x: 495, y: 404, movedAt: now + 500 }, now + 520);
  assert.equal(peekPet.imagePeek, null, 'cursor startle cancels edge peek');
  assert.equal(peekPet.state, physicsMod.STATES.JUMP_ARC, 'startled pet hops out into open image');
  assert.equal(peekPet.sym, 'bang');

  // 7) Audit regressions:
  // 7a) Top-border +-8px magnet snap lands cleanly on imageTop instead of dropping into photo-op mode
  const snapPet = physicsMod.createPetEntity('roam-clawd', 'clawd', 580, 245, { now });
  assert.equal(mediaMod.tryHandleImageDrop(snapPet, mediaTerrain, 0, 0, now + 600, physicsMod), true);
  assert.equal(snapPet.ledge, scan.frames[0].topLedge, 'dropping within +8px of image top snaps cleanly onto imageTop border');
  assert.equal(snapPet.imagePhoto, null);
  // 7b) resolveMediaClipLedge exposes live clip ledge during imagePhoto & imageSwim so pets clip under sticky headers
  assert.equal(mediaMod.resolveMediaClipLedge(whalePet, mediaTerrain), scan.frames[0].topLedge, 'swimming whale resolves clip ledge for sticky/viewport header clipping');
  // 7c) View switch (dockPetsOnComposer) cleanly clears imagePhoto / imageSwim / imagePeek!
  viewClipMod.dockPetsOnComposer([whalePet], mediaTerrain, physicsMod, now + 700, { composerOnly: false });
  assert.equal(whalePet.imageSwim, null);
  assert.equal(whalePet.inImageFrameId, null);
});

test('Top-right overview popover and Settings modal keep pets visible while real fullscreen lightboxes still occlude', () => {
  const win = {
    innerWidth: 1470,
    innerHeight: 919,
    location: { pathname: '/c/conv-1' },
    getComputedStyle: (el) => el._cs || { display: 'flex', visibility: 'visible', opacity: '1', position: 'fixed', pointerEvents: 'auto', backgroundColor: 'rgba(0,0,0,0.3)', backdropFilter: 'none' },
  };
  const overviewOverlay = {
    hidden: false, isConnected: true,
    matches: (s) => s.includes('overview-panel-host-overlay'),
    closest: () => null,
    getAttribute: (k) => (k === 'aria-modal' ? 'true' : k === 'role' ? 'dialog' : k === 'data-testid' ? 'overview-panel-host-overlay' : null),
    hasAttribute: () => false,
    getBoundingClientRect: () => ({ left: 1138, top: 52, right: 1458, bottom: 488, width: 320, height: 436 }),
  };
  const ovDoc = {
    body: { children: [] },
    querySelector: () => null,
    querySelectorAll: (s) => (s.includes('[role="dialog"]') ? [overviewOverlay] : []),
  };
  assert.equal(terrainMod.isMainWorkspaceOccluded(ovDoc, win), false, 'top-right overview-panel-host-overlay must NOT hide pets');

  const settingsDialog = {
    hidden: false, isConnected: true,
    classList: { contains: (c) => c === 'settings-modal-container' },
    matches: (s) => s.includes('settings-modal-container') || s.includes('[role="dialog"]'),
    closest: (s) => (s.includes('settings-modal-backdrop') ? settingsBackdrop : s.includes('[role="dialog"]') ? settingsDialog : null),
    getAttribute: (k) => (k === 'role' ? 'dialog' : null),
    hasAttribute: () => false,
    getBoundingClientRect: () => ({ left: 223, top: 92, right: 1247, bottom: 827, width: 1024, height: 735 }),
  };
  const settingsBackdrop = {
    hidden: false, isConnected: true,
    classList: { contains: (c) => c === 'settings-modal-backdrop' },
    getAttribute: () => null,
    querySelector: () => settingsDialog,
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 1470, bottom: 919, width: 1470, height: 919 }),
  };
  const modalBackdrop = {
    hidden: false, isConnected: true,
    classList: { contains: () => false },
    getAttribute: (k) => (k === 'data-testid' ? 'modal-backdrop' : null),
    querySelector: () => null,
    getBoundingClientRect: () => ({ left: 0, top: 0, right: 1470, bottom: 919, width: 1470, height: 919 }),
  };
  const settingsDoc = {
    body: { children: [modalBackdrop, settingsBackdrop] },
    querySelector: (s) => (s.includes('settings-modal-container') ? settingsDialog : null),
    querySelectorAll: (s) => (s.includes('[role="dialog"]') ? [settingsDialog] : s.includes('.fixed.inset-0') ? [modalBackdrop, settingsBackdrop] : []),
  };
  assert.equal(terrainMod.isMainWorkspaceOccluded(settingsDoc, win), false, 'Settings modal + modal-backdrop must NOT hide pets');
  const setCtx = viewClipMod.detectViewContext(settingsDoc, win, null);
  assert.equal(setCtx.mode, 'page');
  assert.equal(setCtx.inSettingsModal, true, 'detectViewContext flags inSettingsModal for z-index elevation');
  assert.ok(stylesMod.ROAM_CSS.includes('.ag-roam-stage[data-over-modal="1"]{z-index:5020}'), 'ROAM_CSS elevates stage to z:5020 above z:5000 Settings modal and below z:9990 Prism Dock');

  // Without settingsDialog, modal-backdrop (e.g., fullscreen image lightbox scrim) MUST still occlude pets!
  const lightboxOnlyDoc = {
    body: { children: [modalBackdrop] },
    querySelector: () => null,
    querySelectorAll: (s) => (s.includes('.fixed.inset-0') ? [modalBackdrop] : []),
  };
  assert.equal(terrainMod.isMainWorkspaceOccluded(lightboxOnlyDoc, win), true, 'non-settings modal-backdrop (e.g. image lightbox) still hides pets');
});

test('Universal ground-support invariant prevents mid-air floating on aux-pane slide, disconnected non-viewport ledges, and stale falls', () => {
  const now = 240000;
  // 1) Sleeping whale on right edge of composer (x=1282, y=803, inViewport=false):
  //    a) If composer anchorEl disconnects (!connected), pet MUST detach & fall instead of floating forever!
  const deadComp = { id: 'composer-roof', kind: 'composer', paneId: 'chat', inViewport: false, x1: 416, x2: 1352, y: 803, scale: 1, anchorEl: { isConnected: false } };
  const whale1 = physicsMod.createPetEntity('roam-whale', 'whale', 1282, 803, { ledge: deadComp, now });
  whale1.state = physicsMod.STATES.SLEEP_ON_LINE;
  whale1.pose = 'sleep';
  const baseTerrain = { winW: 1470, winH: 919, panes: [{ id: 'chat', rect: { left: 298, right: 868 } }, { id: 'aux', rect: { left: 869, right: 1470 } }], ledges: [deadComp], walls: [] };
  physicsMod.stepPet(whale1, 0.016, baseTerrain, terrainMod.resolveAnchorPosition, [whale1], { now: now + 16 });
  assert.equal(whale1.state, physicsMod.STATES.FALL_GLIDE, 'disconnected non-viewport composer ledge MUST drop sleeping pet immediately');
  assert.equal(whale1.x, 1282, 'pet keeps its exact screen x instead of teleporting sideways');

  //    b) During smooth 360ms CSS aux-pane transition (shrinking composer only 12px/frame!),
  //       sleeping pet must NOT get dragged sideways with composer — once x > res.x2 + 4 it drops cleanly!
  let liveRight = 1288;
  const liveCompEl = { isConnected: true, getBoundingClientRect: () => ({ left: 416, top: 804, right: liveRight, bottom: 900, width: liveRight - 416, height: 96 }) };
  const liveComp = { id: 'composer-roof', kind: 'composer', paneId: 'chat', inViewport: false, x1: 428, x2: 1276, y: 803, offsetXInAnchor: 12, offsetYInAnchor: -1, scale: 1, anchorEl: liveCompEl };
  const whale2 = physicsMod.createPetEntity('roam-whale', 'whale', 1272, 803, { ledge: liveComp, now });
  whale2.state = physicsMod.STATES.SLEEP_ON_LINE;
  liveRight = 1274; // shrinks only 14px -> x2 = 1262, whale2.x = 1272 > 1262 + 4!
  physicsMod.stepPet(whale2, 0.016, { winW: 1470, winH: 919, panes: [{ id: 'chat', rect: { left: 298, right: 1290 } }], ledges: [liveComp], walls: [] }, terrainMod.resolveAnchorPosition, [whale2], { now: now + 32 });
  assert.equal(whale2.state, physicsMod.STATES.FALL_GLIDE, 'small smooth CSS transition shrink drops pet immediately instead of yanking it sideways');
  assert.equal(whale2.x, 1272);

  // 2) Falling pet crossing a stale composer-roof in terrain.ledges (whose live DOM already shrank to right=852)
  //    MUST live-validate via resolveAnchorPosition and fall straight past it to floor!
  const staleCompEl = { isConnected: true, getBoundingClientRect: () => ({ left: 314, top: 804, right: 852, bottom: 900, width: 538, height: 96 }) };
  const staleComp = { id: 'composer-roof', kind: 'composer', paneId: 'chat', inViewport: false, x1: 416, x2: 1352, y: 803, offsetXInAnchor: 12, offsetYInAnchor: -1, scale: 1, anchorEl: staleCompEl };
  const whale3 = physicsMod.createPetEntity('roam-whale', 'whale', 1282, 801, { now });
  whale3.state = physicsMod.STATES.FALL_GLIDE;
  whale3.vy = 120;
  physicsMod.stepPet(whale3, 0.03, { winW: 1470, winH: 919, panes: [], ledges: [staleComp], walls: [] }, terrainMod.resolveAnchorPosition, [whale3], { now: now + 48 });
  assert.equal(whale3.state, physicsMod.STATES.FALL_GLIDE, 'falling pet must NOT land on stale pre-shrink composer ledge at x=1282');
});

test('Windows compatibility: OS-aware shortcut formatting, 0-AV Antigravity.exe daemon probe, and installer registry guards', () => {
  // 1) Cross-platform shortcut label formatting (macOS -> Option, Windows/Linux -> Alt, respects custom cfg)
  assert.equal(stylesMod.formatShortcutLabel('Alt+Shift+M', { platform: 'MacIntel' }), 'Option+Shift+M');
  assert.equal(stylesMod.formatShortcutLabel('Alt+Shift+M', { platform: 'Win32' }), 'Alt+Shift+M');
  assert.equal(stylesMod.formatShortcutLabel('Option+Shift+K', { platform: 'Win32' }), 'Alt+Shift+K');
  assert.equal(stylesMod.formatShortcutLabel('Alt+Shift+K', { userAgent: 'Mozilla/5.0 (Macintosh)' }), 'Option+Shift+K');

  // 2) Zero-AV Windows Antigravity.exe sidecar daemon signature (tasklist /V headless + same-boot lock token)
  const probeMod = require(path.join(ROOT, 'src', 'platform', 'process-probe.cjs'));
  const bootMs = Date.now() - 3600 * 1000;
  assert.equal(
    probeMod.matchesExpectedDaemonSignature('Antigravity.exe', '', {
      platform: 'win32', matchedLockPid: true, lockHasToken: true, lockStartedAt: Date.now() - 5000, bootMs, windowTitle: 'N/A',
    }),
    true,
    'headless Antigravity.exe sidecar with current-boot .daemon.pid token must be stoppable on Windows'
  );
  assert.equal(
    probeMod.matchesExpectedDaemonSignature('Antigravity.exe', '', {
      platform: 'win32', matchedLockPid: true, lockHasToken: true, lockStartedAt: Date.now() - 5000, bootMs, windowTitle: '暂缺',
    }),
    true,
    'Chinese Windows headless Antigravity.exe sidecar ("暂缺") must also be stoppable'
  );
  assert.equal(
    probeMod.matchesExpectedDaemonSignature('Antigravity.exe', '', {
      platform: 'win32', matchedLockPid: true, lockHasToken: true, lockStartedAt: Date.now() - 5000, bootMs, windowTitle: 'My Project - Antigravity',
    }),
    false,
    'Antigravity main GUI window with non-headless title must NEVER be stopped'
  );
  assert.equal(
    probeMod.matchesExpectedDaemonSignature('Antigravity.exe', '', {
      platform: 'win32', matchedLockPid: true, lockHasToken: true, lockStartedAt: bootMs - 60000, bootMs, windowTitle: 'N/A',
    }),
    false,
    'stale pre-reboot .daemon.pid lock must NEVER match a reused PID'
  );

  // 3) CLI --skip-host-registry flag & sidecar.json args
  const installer = require(path.join(ROOT, 'tools', 'install-plugin.cjs'));
  const parsed = installer.parseCliArgs(['node', 'install-plugin.cjs', '--install', '--skip-host-registry']);
  assert.equal(parsed.skipHostRegistry, true);
  assert.equal(parsed.action, 'install');
  const sidecarJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'sidecars', 'daemon', 'sidecar.json'), 'utf8'));
  assert.deepEqual(sidecarJson.args, ['main.mjs']);

  // 4) New Chat Home Studio card (.ag-cs-home-panel / .ag-cs-home-stat) registers all 4 jelly boundaries
  const homePanel = {
    hidden: false,
    closest: () => null,
    getBoundingClientRect: () => ({ left: 420, top: 140, right: 1080, bottom: 680, width: 660, height: 540 }),
  };
  const homeDoc = {
    querySelectorAll: (sel) => (sel.includes('.ag-cs-home-panel') ? [homePanel] : []),
  };
  const bounds = panesMod.collectBoundaries(homeDoc, { innerHeight: 919 }, []);
  assert.equal(bounds.length, 4, 'Home Studio card registers left/right/top/bottom jelly boundaries');
  const dragon = physicsMod.createPetEntity('roam-dragon', 'dragon', 1072, 340, { now: 50000 });
  dragon.state = physicsMod.STATES.DRAG;
  const crossed = panesMod.evalUniversalBoundaryJelly(dragon, 1088, 340, bounds, 50016);
  assert.equal(crossed, true, 'crossing Home Studio card right border triggers jelly-squeeze effect');
  assert.ok(dragon.jellyPop && dragon.jellyPop.axis === 'v', 'jellyPop springs horizontally across card border');
});

test('Adaptive 1C cross-pane roaming & 2B floor-corridor recall on wide Windows screens (0 long air teleports)', () => {
  const now = 320000;
  // Simulate Windows 1920px wide screen: sidebar [0..298], chat [298..1920], centered chat text/composer at [620..1580] (gap = 322px!)
  const sbLine1 = { id: 'sb-1', kind: 'sidebar', paneId: 'sidebar', x1: 30, x2: 260, y: 760, scale: 0.78 };
  const sbLine2 = { id: 'sb-2', kind: 'sidebar', paneId: 'sidebar', x1: 30, x2: 260, y: 820, scale: 0.78 };
  const chatLine = { id: 'ch-1', kind: 'textLine', paneId: 'chat', x1: 620, x2: 1480, y: 720, scale: 0.8 };
  const compLedge = { id: 'composer-roof', kind: 'composer', paneId: 'chat', x1: 620, x2: 1580, y: 803, scale: 1 };
  const floorLedge = { id: 'window-floor', kind: 'floor', paneId: 'chat', x1: 16, x2: 1904, y: 915, scale: 1 };
  const div = { id: 'div-sb-chat', x: 298, y1: 0, y2: 919, leftPane: 'sidebar', rightPane: 'chat' };
  const wideTerrain = {
    winW: 1920, winH: 919,
    panes: [
      { id: 'sidebar', rect: { left: 0, top: 0, right: 298, bottom: 919, width: 298, height: 919 } },
      { id: 'chat', rect: { left: 298, top: 0, right: 1920, bottom: 919, width: 1622, height: 919 } },
    ],
    dividers: [div],
    composerRect: { left: 610, top: 804, right: 1590, bottom: 902, radius: 12 },
    composerLedge: compLedge,
    floorLedge,
    textLedges: [sbLine1, sbLine2, chatLine],
    ledges: [compLedge, floorLedge, sbLine1, sbLine2, chatLine],
    walls: [],
  };

  // 1) Hard redline in startDividerSqueeze: non-slingshot target 350px away auto-converts to glide-drop (<=30px emerge!)
  const guardPet = physicsMod.createPetEntity('roam-cat', 'cat', 260, 760, { ledge: sbLine1, now });
  panesMod.startDividerSqueeze(guardPet, div, compLedge, 640, now, { recall: true });
  assert.equal(guardPet.squeeze.glide, true, '350px non-slingshot squeeze must auto-convert to glide-drop instead of air-teleport');
  assert.ok(Math.abs(guardPet.squeeze.targetX - guardPet.squeeze.emergeX) <= 30, 'glide emergence stays strictly near divider');

  // 2) Strategy 2B recall from sidebar at composer height on 322px-gap Windows screen:
  //    MUST descend inside sidebar -> floor -> floor-level squeeze across divider -> walk floor -> charged high-arc hop onto composer!
  const recPet = physicsMod.createPetEntity('roam-clawd', 'clawd', 240, 760, { ledge: sbLine1, now });
  recPet.recalled = true; recPet.recallTargetX = 1480; recPet.paneId = 'sidebar';
  eventsMod.stepRecallHoming(recPet, wideTerrain, physicsMod, panesMod, stackMod, now + 50);
  assert.equal(recPet.state, physicsMod.STATES.RECALL_COMPOSER, '2B recall descends inside sidebar instead of air-leaping 322px across gap');
  assert.equal(recPet.jump.targetLedge, sbLine2);

  // Place pet on bottom floor inside sidebar -> walks to divider -> squeezes at floor level (0px air gap!)
  physicsMod.landPetOnLedge(recPet, floorLedge, 282, now + 400, { terrain: wideTerrain });
  recPet.recalled = true; recPet.recallTargetX = 1480; recPet.recallReactUntil = 0;
  eventsMod.stepRecallHoming(recPet, wideTerrain, physicsMod, panesMod, stackMod, now + 420);
  assert.equal(recPet.state, 'SQUEEZE_DIVIDER', '2B recall squeezes across divider right along bottom floor');
  assert.equal(recPet.squeeze.targetLedge, floorLedge);
  assert.ok(recPet.squeeze.targetX <= div.x + 48, 'floor squeeze lands right past divider without teleporting');

  // After landing on chat floor at x=322 -> walks across 322px margin to composer launchX -> charged high-arc hop onto composer!
  physicsMod.landPetOnLedge(recPet, floorLedge, 322, now + 900, { terrain: wideTerrain });
  recPet.recalled = true; recPet.recallTargetX = 1480; recPet.recallReactUntil = 0;
  eventsMod.stepRecallHoming(recPet, wideTerrain, physicsMod, panesMod, stackMod, now + 920);
  assert.equal(recPet.state, physicsMod.STATES.WALK_LEDGE, 'trots across wide blank margin along bottom floor toward composer');
  assert.ok(recPet.walkTargetX >= 580 && recPet.walkTargetX <= 590);
  recPet.x = 584; recPet.state = physicsMod.STATES.IDLE;
  eventsMod.stepRecallHoming(recPet, wideTerrain, physicsMod, panesMod, stackMod, now + 1500);
  assert.equal(recPet.state, physicsMod.STATES.RECALL_COMPOSER, 'performs charged high-arc hop onto composer roof');
  assert.equal(recPet.jump.targetLedge, compLedge);
  assert.ok(recPet.jump.chargeMs >= 200 && recPet.jump.apex >= 88, 'high-arc hop cleanly clears composer corner');

  // 3) Strategy 1C autonomous roaming: pet at left side of wide-margin chat (x=650, gap=322px) STILL initiates crossPlan!
  const origRandom = Math.random;
  try {
    Math.random = () => 0.1; // ensures wantCross triggers
    const roamPet = physicsMod.createPetEntity('roam-whale', 'whale', 650, 720, { ledge: chatLine, now });
    const started = panesMod.tryCrossPaneSqueeze(roamPet, wideTerrain, physicsMod, now + 1600);
    assert.equal(started, true, 'wide-screen chat pet retains crossing willingness via relative margin threshold');
    assert.equal(roamPet.crossPlan?.targetPane, 'sidebar');
    assert.equal(roamPet.crossPlan?.mode, 'floor', 'wide-screen chat->sidebar uses 1A floor corridor plan');

    // 1B high-air squeeze-glide from sidebar -> chat when mode='glide'
    Math.random = () => 0.75; // wantCross(0.50) false? test stepCrossPanePlan directly for 1B glide
    const glidePet = physicsMod.createPetEntity('roam-dragon', 'dragon', 248, 760, { ledge: sbLine1, now });
    glidePet.paneId = 'sidebar';
    glidePet.crossPlan = { targetPane: 'chat', divId: div.id, divX: div.x, mode: 'glide', startedAt: now, until: now + 15000 };
    assert.equal(stylesMod.stepCrossPanePlan(glidePet, wideTerrain, physicsMod, panesMod, stackMod, now + 1700), true);
    assert.equal(glidePet.state, 'SQUEEZE_DIVIDER');
    assert.equal(glidePet.squeeze.glide, true, '1B high-air squeeze-glide pops out near divider and glides to floor');
    panesMod.stepDividerSqueeze(glidePet, now + 2300, physicsMod, wideTerrain);
    assert.equal(glidePet.state, physicsMod.STATES.FALL_GLIDE, 'after 1B squeeze-out, pet glides down gently to bottom floor');
  } finally {
    Math.random = origRandom;
  }

  // 4) Medium-distance (180px gap) slingshot crossing scales duration proportionally!
  const medChat = { id: 'ch-med', kind: 'textLine', paneId: 'chat', x1: 478, x2: 1100, y: 760, scale: 0.8 };
  const medTerrain = { ...wideTerrain, textLedges: [sbLine1, medChat], ledges: [compLedge, floorLedge, sbLine1, medChat] };
  const medPet = physicsMod.createPetEntity('roam-cat', 'cat', 250, 760, { ledge: sbLine1, now });
  medPet.paneId = 'sidebar';
  const origR2 = Math.random;
  try {
    Math.random = () => 0.1;
    assert.equal(panesMod.tryCrossPaneSqueeze(medPet, medTerrain, physicsMod, now + 2500), true);
    assert.equal(medPet.state, 'SQUEEZE_DIVIDER');
    assert.equal(medPet.squeeze.slingshot, true, '180px medium gap triggers slingshot jelly squeeze');
    assert.ok(medPet.squeeze.dur >= 640, `slingshot duration scales with distance (${medPet.squeeze.dur}ms)`);
  } finally {
    Math.random = origR2;
  }

  // 5) Option C: Returning from composer-less page (or composer re-appearing over floor pets) launches staggered popcorn bounce instead of 1-frame teleport!
  const fPet1 = physicsMod.createPetEntity('roam-dragon', 'dragon', 920, 915, { ledge: floorLedge, now });
  const fPet2 = physicsMod.createPetEntity('roam-cat', 'cat', 980, 915, { ledge: floorLedge, now });
  viewClipMod.handleConversationSwitch([fPet1, fPet2], wideTerrain, physicsMod, now + 3000);
  assert.equal(fPet1.state, physicsMod.STATES.JUMP_ARC, 'floor pet inside re-appeared composer launches upward popcorn bounce');
  assert.equal(fPet2.state, physicsMod.STATES.JUMP_ARC);
  assert.equal(fPet1.jump.targetLedge, compLedge);
  assert.ok(fPet2.jump.chargeMs > fPet1.jump.chargeMs, `popcorn bounce staggers pets (${fPet1.jump.chargeMs}ms vs ${fPet2.jump.chargeMs}ms)`);
  assert.equal(fPet1.recoilSettle, 1, 'landing triggers soft jelly settle');
  // Active upward popcorn jump must NOT be cancelled by enforceComposerKeepOut mid-flight!
  assert.equal(stackMod.enforceComposerKeepOut(fPet1, wideTerrain, physicsMod, now + 3100, 920, 880), false);
  // Direct fallback in enforceComposerKeepOut also launches popcorn bounce instead of teleporting y=roofY!
  const fPet3 = physicsMod.createPetEntity('roam-clawd', 'clawd', 1040, 915, { ledge: floorLedge, now });
  assert.equal(stackMod.enforceComposerKeepOut(fPet3, wideTerrain, physicsMod, now + 3200, 1040, 915), true);
  assert.equal(fPet3.state, physicsMod.STATES.JUMP_ARC, 'enforceComposerKeepOut fallback bounces pet out smoothly instead of teleporting');

  // 6) Partial Settings overlap on composer: covered pets fall smoothly to bottom floor, exposed right-side pet stays standing,
  //    and closing Settings triggers staggered Option A popcorn bounce back onto composer roof!
  const trimmedComp = { id: 'composer-roof', kind: 'composer', paneId: 'chat', x1: 1251, x2: 1352, y: 803, scale: 1 };
  const settingsOpenTerrain = { ...wideTerrain, composerLedge: trimmedComp, composerRect: null, textLedges: [], ledges: [trimmedComp, floorLedge] };
  const coveredPet = physicsMod.createPetEntity('roam-clawd', 'clawd', 980, 803, { ledge: compLedge, now });
  const exposedPet = physicsMod.createPetEntity('roam-whale', 'whale', 1295, 803, { ledge: compLedge, now });
  viewClipMod.handleConversationSwitch([coveredPet, exposedPet], settingsOpenTerrain, physicsMod, now + 3400);
  assert.equal(coveredPet.state, physicsMod.STATES.FALL_GLIDE, 'pet on Settings-covered composer section falls smoothly downward');
  assert.equal(coveredPet.x, 980, 'covered pet keeps its exact screen x instead of snapping sideways');
  assert.equal(exposedPet.state, physicsMod.STATES.IDLE, 'pet on uncovered right composer section stays standing');
  assert.equal(exposedPet.ledge, trimmedComp);
});

test('Point 3 height-adaptive 3-tier composer ascent (right-side candle wall-kick, medium-tall wall-kick, tall wall-climb, 1-bonk anti-loop)', () => {
  const now = 600000;
  const makeTerrain = (compTop, withCandle = true) => {
    const winW = 1600, winH = 920;
    const cr = { left: 560, right: 1260, top: compTop, bottom: winH - 4, width: 700, height: winH - 4 - compTop };
    const compLedge = { id: 'composer-roof', kind: 'composer', paneId: 'chat', inViewport: false, x1: cr.left, x2: cr.right, y: compTop - 1, scale: 1 };
    const floorLedge = { id: 'window-floor', kind: 'floor', paneId: 'chat', inViewport: false, x1: 16, x2: winW - 16, y: winH - 4, scale: 1 };
    const habitatRect = withCandle ? { left: cr.right - 38, right: cr.right - 10, top: compTop - 24, bottom: compTop + 2, width: 28, height: 26 } : null;
    return {
      winW, winH, composerRect: cr, composerLedge: compLedge, floorLedge, habitatRect,
      panes: [
        { id: 'sidebar', rect: { left: 0, right: 260, top: 0, bottom: winH } },
        { id: 'chat', rect: { left: 260, right: winW, top: 0, bottom: winH } },
      ],
      dividers: [{ id: 'div-sb-chat', x: 260, leftPane: 'sidebar', rightPane: 'chat', y1: 0, y2: winH }],
      textLedges: [], ledges: [compLedge, floorLedge], walls: [],
    };
  };

  const simRecall = (terrain, startX, preTries = 0) => {
    const pet = physicsMod.createPetEntity('roam-whale', 'whale', startX, terrain.floorLedge.y, { ledge: terrain.floorLedge, now });
    pet.paneId = 'chat';
    eventsMod.startActiveRecall([pet], terrain, physicsMod, panesMod, stackMod, now + 100);
    if (preTries > 0) pet.recallGapTries = preTries;
    let sawWallKick = false, sawCompClimb = false, sawIdeaBulb = false, sawMantle = false, minClimbY = Infinity, takeoffY = null, mantleApex = 0, bonks = 0;
    for (let i = 0; i < 650; i++) {
      const tSim = now + 120 + i * 20;
      const px = pet.x, py = pet.y, wasClimbing = pet.state === physicsMod.STATES.CLIMB_WALL;
      physicsMod.stepPet(pet, 0.02, terrain, () => null, [pet], { now: tSim });
      eventsMod.stepRecallHoming(pet, terrain, physicsMod, panesMod, stackMod, tSim);
      if (stackMod.enforceComposerKeepOut(pet, terrain, physicsMod, tSim, px, py)) bonks += 1;
      if (pet.jump?.wallKick) sawWallKick = true;
      if (pet.state === physicsMod.STATES.CLIMB_WALL && pet.wall?.compClimb) {
        sawCompClimb = true;
        minClimbY = Math.min(minClimbY, pet.y);
      }
      if (wasClimbing && pet.jump && takeoffY === null) takeoffY = pet.jump.y0;
      if (pet.jump?.mantle) { sawMantle = true; mantleApex = Math.max(mantleApex, pet.jump.apex); }
      if (pet.recallWallPlan && pet.sym === 'q') sawIdeaBulb = true;
      if (pet.recallSaluted) break;
    }
    return { pet, sawWallKick, sawCompClimb, sawIdeaBulb, sawMantle, minClimbY, takeoffY, mantleApex, bonks };
  };

  // 1) Right side with Habitat Candle on standard-height Windows composer (H=112px, wide gap):
  //    Parkour Wall-Kick clears right corner & candle cleanly with ZERO infinite bounce loop!
  const tRightCandle = makeTerrain(805, true);
  const r1 = simRecall(tRightCandle, 1380);
  assert.equal(r1.sawWallKick, true, 'right side w/ candle must trigger Parkour Wall-Kick instead of bonking infinitely');
  assert.equal(r1.pet.ledge?.kind, 'composer', 'must land cleanly on composer roof');
  assert.equal(r1.pet.recallSaluted, true, 'must complete right-side huddle and salute');
  assert.equal(r1.bonks, 0, `wall-kick must clear composer corner & candle cleanly with 0 bonks (got ${r1.bonks})`);

  // 2) Medium-tall composer (H=150px, left side): triggers Parkour Wall-Kick and lands cleanly!
  const tMedTall = makeTerrain(767, true);
  const r2 = simRecall(tMedTall, 420);
  assert.equal(r2.sawWallKick, true, 'medium-tall composer (H=150px) must trigger Parkour Wall-Kick');
  assert.equal(r2.pet.ledge?.kind, 'composer');
  assert.equal(r2.pet.recallSaluted, true);
  assert.equal(r2.bonks, 0, `left-side medium-tall wall-kick must have 0 bonks (got ${r2.bonks})`);

  // 3) Very tall multi-line composer (H=230px, right side w/ candle):
  //    Climbs composer's OWN outer right wall WITHOUT floating above comp.y, then hurdles cleanly over candle!
  const tVeryTall = makeTerrain(687, true);
  const r3 = simRecall(tVeryTall, 1380);
  assert.equal(r3.sawIdeaBulb, true, 'tall composer (H=230px) triggers lightbulb moment');
  assert.equal(r3.sawCompClimb, true, 'tall composer climbs composer own outer right wall (compClimb)');
  assert.ok(r3.minClimbY >= tVeryTall.composerLedge.y, `right climb must never float above composer top edge (minClimbY=${r3.minClimbY}, compY=${tVeryTall.composerLedge.y})`);
  assert.ok(r3.takeoffY >= tVeryTall.composerLedge.y, `right candle hurdle launches while feet are still on side wall (takeoffY=${r3.takeoffY})`);
  assert.equal(r3.sawMantle, false, 'right side w/ candle hurdles over candle instead of mantling into it');
  assert.equal(r3.pet.ledge?.kind, 'composer');
  assert.equal(r3.pet.recallSaluted, true);

  // 3b) Very tall multi-line composer (H=230px, LEFT side — NO candle):
  //     Smoothly corner-mantles right at top-left edge (no air-floating & no needless high jump)!
  const r3L = simRecall(tVeryTall, 420);
  assert.equal(r3L.sawCompClimb, true, 'left tall composer climbs composer own outer left wall');
  assert.ok(r3L.minClimbY >= tVeryTall.composerLedge.y, `left climb must never float above composer top edge (minClimbY=${r3L.minClimbY})`);
  assert.ok(r3L.takeoffY >= tVeryTall.composerLedge.y && r3L.takeoffY <= tVeryTall.composerLedge.y + 12, `left mantle starts right at corner (takeoffY=${r3L.takeoffY})`);
  assert.equal(r3L.sawMantle, true, 'left side with no candle must smoothly corner-mantle without hopping high');
  assert.ok(r3L.mantleApex <= 10, `corner mantle hugs corner with tiny apex (got ${r3L.mantleApex}px)`);
  assert.equal(r3L.bonks, 0);
  assert.equal(r3L.pet.ledge?.kind, 'composer');
  assert.equal(r3L.pet.recallSaluted, true);

  // 4) 1-Bonk Anti-Loop safety belt on wide gap: after 1 failed jump (recallGapTries=1), immediately switches to composer wall climb!
  const r4 = simRecall(tRightCandle, 1380, 1);
  assert.equal(r4.sawIdeaBulb, true, 'wide-gap 1-bonk anti-loop flashes lightbulb');
  assert.equal(r4.sawCompClimb, true, 'wide-gap 1-bonk anti-loop switches immediately to composer outer wall climb');
  assert.equal(r4.pet.ledge?.kind, 'composer');
  assert.equal(r4.pet.recallSaluted, true);
});

test('Real-time ground-support engine: Settings Wide->Narrow immediate drop, stacked rider cascade, vertical drop & text-reflow reconciliation', () => {
  const now = 700000;

  // 1) Exact screenshot scenario: Wide chat + Settings open -> exposed right composer segment has cat + stacked dragon;
  //    switching Wide -> Narrow shrinks compEl behind settingsEl -> BOTH drop on the VERY FIRST 16ms frame (even if rider steps first)!
  let compBox = { left: 420, right: 1360, top: 804, bottom: 900, width: 940, height: 96 };
  const setBox = { left: 380, right: 1240, top: 140, bottom: 840, width: 860, height: 700 };
  const compEl = { isConnected: true, hidden: false, getBoundingClientRect: () => compBox };
  const settingsEl = { isConnected: true, hidden: false, getBoundingClientRect: () => setBox };
  const exposedComp = {
    id: 'composer-roof', kind: 'composer', paneId: 'chat', inViewport: false,
    x1: 1244, x2: 1348, y: 803, scale: 1, anchorEl: compEl, clipOccluderEl: settingsEl,
  };
  const floorLedge = { id: 'window-floor', kind: 'floor', paneId: 'chat', inViewport: false, x1: 16, x2: 1454, y: 916, scale: 1 };
  const tSettings = { winW: 1470, winH: 920, inSettingsModal: true, composerLedge: exposedComp, floorLedge, ledges: [exposedComp, floorLedge], textLedges: [], panes: [], walls: [] };

  const cat = physicsMod.createPetEntity('roam-cat', 'cat', 1290, 803, { ledge: exposedComp, now });
  const dragon = physicsMod.createPetEntity('roam-dragon', 'dragon', 1290, 778, { ledge: exposedComp, now });
  dragon.stackedOn = cat.id;
  const both = [dragon, cat]; // Deliberately put stacked rider BEFORE holder!

  // While still Wide, both stay steadily supported on exposed right segment!
  assert.equal(terrainMod.resolveAnchorPosition(exposedComp).connected, true);
  physicsMod.stepPet(dragon, 0.016, tSettings, terrainMod.resolveAnchorPosition, both, { now: now + 16, paused: true });
  physicsMod.stepPet(cat, 0.016, tSettings, terrainMod.resolveAnchorPosition, both, { now: now + 16, paused: true });
  assert.equal(cat.state, physicsMod.STATES.IDLE, 'cat stays standing on exposed right composer segment in Wide mode');
  assert.equal(dragon.stackedOn, cat.id, 'dragon stays stacked on cat while Wide');

  // User clicks "窄" (Narrow) inside Settings -> composer shrinks behind Settings modal!
  compBox = { left: 540, right: 1060, top: 804, bottom: 900, width: 520, height: 96 };
  assert.equal(terrainMod.resolveAnchorPosition(exposedComp).connected, false, 'occluder-aware resolveAnchorPosition immediately detects composer fully covered');
  physicsMod.stepPet(dragon, 0.016, tSettings, terrainMod.resolveAnchorPosition, both, { now: now + 32, paused: true });
  physicsMod.stepPet(cat, 0.016, tSettings, terrainMod.resolveAnchorPosition, both, { now: now + 32, paused: true });
  assert.equal(cat.state, physicsMod.STATES.FALL_GLIDE, 'cat drops immediately on the very first 16ms frame after Wide->Narrow');
  assert.equal(dragon.stackedOn, null, 'stacked dragon immediately dismounts on the exact same frame');
  assert.equal(dragon.state, physicsMod.STATES.FALL_GLIDE, 'stacked dragon cascades immediately into gravity fall (0 floating)');

  // 2) Vertical ground drop (multi-line composer cleared from top=680 down to top=804): pet falls naturally instead of teleporting!
  let tallBox = { left: 420, right: 1100, top: 680, bottom: 900, width: 680, height: 220 };
  const tallEl = { isConnected: true, hidden: false, getBoundingClientRect: () => tallBox };
  const tallComp = { id: 'composer-roof', kind: 'composer', paneId: 'chat', inViewport: false, x1: 432, x2: 1088, y: 679, scale: 1, anchorEl: tallEl };
  const crab = physicsMod.createPetEntity('roam-clawd', 'clawd', 700, 679, { ledge: tallComp, now });
  tallBox = { left: 420, right: 1100, top: 804, bottom: 900, width: 680, height: 96 };
  physicsMod.stepPet(crab, 0.016, { winW: 1470, winH: 920, ledges: [tallComp, floorLedge], floorLedge, panes: [] }, terrainMod.resolveAnchorPosition, [crab], { now: now + 48, paused: true });
  assert.equal(crab.state, physicsMod.STATES.FALL_GLIDE, 'composer suddenly shrinking downward drops pet under gravity instead of snapping');

  // 3) Unified terrain reconciliation when chat text line wraps/shortens past pet.x: drops holder + stacked rider!
  const wideLine = { id: 'ln-w', kind: 'textLine', paneId: 'chat', inViewport: true, x1: 420, x2: 920, y: 420, scale: 0.8 };
  const narrowLine = { id: 'ln-n', kind: 'textLine', paneId: 'chat', inViewport: true, x1: 540, x2: 780, y: 420, scale: 0.8 };
  const whale = physicsMod.createPetEntity('roam-whale', 'whale', 860, 420, { ledge: wideLine, now });
  const rider = physicsMod.createPetEntity('roam-cat', 'cat', 860, 395, { ledge: wideLine, now });
  rider.stackedOn = whale.id;
  physicsMod.reconcilePetsWithTerrain([whale, rider], { winW: 1470, winH: 920, textLedges: [narrowLine], ledges: [narrowLine, floorLedge], floorLedge }, now + 64, terrainMod.resolveAnchorPosition);
  assert.equal(whale.state, physicsMod.STATES.FALL_GLIDE, 'reconciler drops pet when wrapped text line no longer covers pet.x');
  assert.equal(rider.state, physicsMod.STATES.FALL_GLIDE, 'reconciler cascades fall to stacked rider too');

  // 4) Null-anchor ghost ledge never floats: missing from terrain.ledges -> immediate gravity fall!
  const ghost = { id: 'ghost-comp', kind: 'composer', paneId: 'chat', inViewport: false, x1: 1244, x2: 1348, y: 803, scale: 1, anchorEl: null };
  const gPet = physicsMod.createPetEntity('roam-cat', 'cat', 1290, 803, { ledge: ghost, now });
  physicsMod.stepPet(gPet, 0.016, { winW: 1470, winH: 920, composerLedge: null, floorLedge, ledges: [floorLedge], panes: [] }, terrainMod.resolveAnchorPosition, [gPet], { now: now + 80, paused: true });
  assert.equal(gPet.state, physicsMod.STATES.FALL_GLIDE, 'non-floor null-anchor ghost ledge absent from live terrain immediately drops pet');

  // 5) resolvePetOverlapAndStacking cascades fall if holder loses ledge!
  const hFall = physicsMod.createPetEntity('roam-whale', 'whale', 600, 600, { now });
  hFall.state = physicsMod.STATES.FALL_GLIDE; hFall.ledge = null;
  const rOrphan = physicsMod.createPetEntity('roam-dragon', 'dragon', 600, 575, { ledge: wideLine, now });
  rOrphan.stackedOn = hFall.id;
  stackMod.resolvePetOverlapAndStacking([hFall, rOrphan], { floorLedge, ledges: [floorLedge] }, physicsMod, now + 96);
  assert.equal(rOrphan.stackedOn, null);
  assert.equal(rOrphan.state, physicsMod.STATES.FALL_GLIDE, 'stack resolver drops orphaned rider when holder falls');

  // 6) Settings open in center leaving BOTH far-left AND far-right uncovered:
  //    - Underlying chat/sidebar panes MUST retain their real widths (NOT shrunk to Settings box!).
  //    - BOTH left & right uncovered composer segments stay solid; ONLY covered middle pets drop!
  const fullCompBox = { left: 140, right: 1380, top: 804, bottom: 900, width: 1240, height: 96 };
  const centerSetBox = { left: 260, right: 1200, top: 92, bottom: 827, width: 940, height: 735 };
  const fullCompEl = { isConnected: true, hidden: false, getBoundingClientRect: () => fullCompBox };
  const centerSetEl = { isConnected: true, hidden: false, getBoundingClientRect: () => centerSetBox };
  const leftCompSeg = { id: 'composer-roof-left', kind: 'composer', paneId: 'chat', inViewport: false, x1: 152, x2: 256, y: 803, scale: 1, anchorEl: fullCompEl, clipOccluderEl: centerSetEl, clipSide: 'left' };
  const rightCompSeg = { id: 'composer-roof-right', kind: 'composer', paneId: 'chat', inViewport: false, x1: 1204, x2: 1368, y: 803, scale: 1, anchorEl: fullCompEl, clipOccluderEl: centerSetEl, clipSide: 'right' };
  const realChatPane = { id: 'chat', rect: { left: 120, top: 0, right: 1470, bottom: 920 } };
  const bothSidesTerrain = {
    winW: 1470, winH: 920, inSettingsModal: true,
    panes: [realChatPane, { id: 'settings', rect: centerSetBox }],
    composerLedge: rightCompSeg, floorLedge, ledges: [leftCompSeg, rightCompSeg, floorLedge], textLedges: [], walls: [],
  };
  const pLeft = physicsMod.createPetEntity('roam-clawd', 'clawd', 200, 803, { ledge: { id: 'composer-roof', kind: 'composer', paneId: 'chat', x1: 152, x2: 1368, y: 803, scale: 1 }, now });
  const pMid = physicsMod.createPetEntity('roam-cat', 'cat', 700, 803, { ledge: { id: 'composer-roof', kind: 'composer', paneId: 'chat', x1: 152, x2: 1368, y: 803, scale: 1 }, now });
  const pRight = physicsMod.createPetEntity('roam-whale', 'whale', 1290, 803, { ledge: { id: 'composer-roof', kind: 'composer', paneId: 'chat', x1: 152, x2: 1368, y: 803, scale: 1 }, now });
  viewClipMod.handleConversationSwitch([pLeft, pMid, pRight], bothSidesTerrain, physicsMod, now + 120);
  assert.equal(pLeft.state, physicsMod.STATES.IDLE, 'uncovered far-left pet stays standing on composer-roof-left');
  assert.equal(pLeft.ledge, leftCompSeg);
  assert.equal(pRight.state, physicsMod.STATES.IDLE, 'uncovered far-right pet stays standing on composer-roof-right');
  assert.equal(pRight.ledge, rightCompSeg);
  assert.equal(pMid.state, physicsMod.STATES.FALL_GLIDE, 'only covered middle pet drops smoothly');
  // Next live 16ms physics frame MUST keep BOTH uncovered pets standing (NOT dropped by panes[chat].rect == Settings)!
  physicsMod.stepPet(pLeft, 0.016, bothSidesTerrain, terrainMod.resolveAnchorPosition, [pLeft, pRight], { now: now + 136, paused: true });
  physicsMod.stepPet(pRight, 0.016, bothSidesTerrain, terrainMod.resolveAnchorPosition, [pLeft, pRight], { now: now + 136, paused: true });
  assert.equal(pLeft.state, physicsMod.STATES.IDLE, 'left uncovered pet stays grounded on live frame');
  assert.equal(pRight.state, physicsMod.STATES.IDLE, 'right uncovered pet stays grounded on live frame');

  // 7) Regression: cross-pane hop OFF composer top-left corner must clear composer in 1 hop (ZERO repeated corner bouncing!)
  const cpWide = { left: 420, right: 1180, top: 804, bottom: 900, width: 760, height: 96, radius: 12 };
  const cpLedge = { id: 'composer-roof', kind: 'composer', paneId: 'chat', inViewport: false, x1: 432, x2: 1168, y: 803, scale: 1 };
  const hopDiv = { id: 'div-sb-chat', x: 260, y1: 0, y2: 920, leftPane: 'sidebar', rightPane: 'chat' };
  const hopTerrain = {
    winW: 1470, winH: 920, composerRect: cpWide, composerLedge: cpLedge, floorLedge,
    panes: [{ id: 'sidebar', rect: { left: 0, right: 260, top: 0, bottom: 920 } }, { id: 'chat', rect: { left: 260, right: 1470, top: 0, bottom: 920 } }],
    dividers: [hopDiv], textLedges: [], ledges: [cpLedge, floorLedge], walls: [],
  };
  const catHop = physicsMod.createPetEntity('roam-cat', 'cat', 446, 803, { ledge: cpLedge, now });
  catHop.crossPlan = { targetPane: 'sidebar', divId: hopDiv.id, divX: hopDiv.x, mode: 'floor', startedAt: now, until: now + 15000 };
  let compLandings = 0, hitFloor = false, reachedSidebar = false;
  for (let s = 0; s < 350; s++) {
    const tSim = now + 16 + s * 16;
    const px = catHop.x, py = catHop.y, wasOnComp = catHop.ledge === cpLedge;
    physicsMod.stepPet(catHop, 0.016, hopTerrain, () => null, [catHop], { now: tSim, paused: true });
    stylesMod.stepCrossPanePlan(catHop, hopTerrain, physicsMod, panesMod, stackMod, tSim);
    stackMod.enforceComposerKeepOut(catHop, hopTerrain, physicsMod, tSim, px, py);
    if (!wasOnComp && catHop.ledge === cpLedge) compLandings += 1;
    if (catHop.ledge === floorLedge) hitFloor = true;
    if (catHop.paneId === 'sidebar') { reachedSidebar = true; break; }
  }
  assert.equal(compLandings, 0, `pet hopping off composer corner must NEVER bounce back onto composer roof (got ${compLandings})`);
  assert.equal(hitFloor, true, 'pet glides cleanly off composer corner onto bottom floor');
  assert.equal(reachedSidebar, true, 'pet completes floor-corridor jelly crossing into sidebar');

  // Narrow-gap composer (<48px from divider) squeezes straight across divider instead of wedging!
  const narrowTerrain = { ...hopTerrain, composerRect: { ...cpWide, left: 280 }, composerLedge: { ...cpLedge, x1: 292 } };
  const catNarrow = physicsMod.createPetEntity('roam-cat', 'cat', 306, 803, { ledge: narrowTerrain.composerLedge, now });
  catNarrow.crossPlan = { targetPane: 'sidebar', divId: hopDiv.id, divX: hopDiv.x, mode: 'floor', startedAt: now, until: now + 15000 };
  assert.equal(stylesMod.stepCrossPanePlan(catNarrow, narrowTerrain, physicsMod, panesMod, stackMod, now + 50), true);
  assert.equal(catNarrow.state, 'SQUEEZE_DIVIDER', 'narrow-gap composer (<48px) squeezes straight across divider instead of bouncing');

  // 8) Regression: scrolling DOWN during recall must NEVER make pets jump UPWARDS or randomly drop on gentle scroll!
  const scVp = { left: 260, top: 60, right: 1180, bottom: 760, width: 920, height: 700 };
  const lineAbove = { id: 'sc-a', kind: 'textLine', paneId: 'chat', inViewport: true, x1: 420, x2: 880, y: 300, scale: 0.72, anchorEl: { isConnected: true } };
  const lineCurr = { id: 'sc-b', kind: 'textLine', paneId: 'chat', inViewport: true, x1: 420, x2: 880, y: 360, scale: 0.72, anchorEl: { isConnected: true } };
  const lineBelow = { id: 'sc-c', kind: 'textLine', paneId: 'chat', inViewport: true, x1: 420, x2: 880, y: 420, scale: 0.72, anchorEl: { isConnected: true } };
  const scTerrain = {
    winW: 1470, winH: 920, vpRect: scVp, composerLedge: cpLedge, floorLedge,
    panes: [{ id: 'chat', rect: { left: 260, top: 0, right: 1470, bottom: 920 }, scrollRect: scVp }],
    dividers: [], textLedges: [lineAbove, lineCurr, lineBelow], ledges: [cpLedge, floorLedge, lineAbove, lineCurr, lineBelow], walls: [],
  };
  const scPet = physicsMod.createPetEntity('roam-clawd', 'clawd', 640, 360, { ledge: lineCurr, now });
  scPet.recalled = true; scPet.recallTargetX = 1100; scPet.recallReactUntil = 0;
  // User scrolls down by 120px (text moves UP by 120px): ledges shift synchronously, pet stays grounded (NO false drop!), and next recall hop goes DOWN to lineBelow (y=300), NEVER UP to lineAbove (y=180)!
  physicsMod.handleViewportScroll([scPet], scTerrain, null, 120, 420, now + 100, 'chat');
  assert.equal(lineAbove.y, 180, 'inViewport ledges shift synchronously with scrollTop');
  assert.equal(lineBelow.y, 300, 'lineBelow shifts synchronously to y=300');
  assert.equal(scPet.state, physicsMod.STATES.IDLE, 'gentle scroll during recall keeps pet grounded instead of forcing a drop');
  assert.equal(scPet.y, 240);
  eventsMod.stepRecallHoming(scPet, scTerrain, physicsMod, panesMod, stackMod, now + 110);
  assert.equal(scPet.state, physicsMod.STATES.RECALL_COMPOSER, 'recalled pet continues normal downward stepping-stone hop');
  assert.equal(scPet.jump?.targetLedge, lineBelow, 'recalled pet hops DOWN to lineBelow (y=300), NEVER UP to lineAbove (y=180)');
  assert.ok(scPet.jump.y1 > scPet.jump.y0, `recall hop must go strictly downward (${scPet.jump.y0} -> ${scPet.jump.y1})`);

  // Scrolling UP (+45px downward text shift) while walking on an inViewport line must NOT falsely drop the pet!
  const walkPet = physicsMod.createPetEntity('roam-cat', 'cat', 640, 240, { ledge: lineCurr, now });
  walkPet.state = physicsMod.STATES.WALK_LEDGE; walkPet.walkTargetX = 720;
  physicsMod.stepPet(walkPet, 0.016, scTerrain, () => ({ x1: 420, x2: 880, y: 285, connected: true }), [walkPet], { now: now + 130, paused: true });
  assert.equal(walkPet.state, physicsMod.STATES.WALK_LEDGE, 'walking pet rides downward-scrolling inViewport text without dropping');
  assert.equal(walkPet.y, 285);

  // Mid-air recall jump whose stepping-stone target scrolls UP above takeoff:
  // a) If another visible text line exists below -> retargets & HOPS DOWN onto that text line instead of falling!
  const lineFresh = { id: 'sc-d', kind: 'textLine', paneId: 'chat', inViewport: true, x1: 420, x2: 880, y: 390, scale: 0.72, anchorEl: { isConnected: true } };
  const scTerrainWithBelow = { ...scTerrain, textLedges: [lineAbove, lineCurr, lineBelow, lineFresh], ledges: [cpLedge, floorLedge, lineAbove, lineCurr, lineBelow, lineFresh] };
  const midPetHop = physicsMod.createPetEntity('roam-dragon', 'dragon', 640, 320, { ledge: lineCurr, now });
  midPetHop.recalled = true; midPetHop.recallTargetX = 1100;
  physicsMod.startJumpToLedge(midPetHop, lineBelow, 680, now + 200, { durationMs: 270, recall: true });
  physicsMod.stepPet(midPetHop, 0.016, scTerrainWithBelow, () => ({ x1: 420, x2: 880, y: 210, connected: true }), [midPetHop], { now: now + 216, paused: true });
  assert.equal(midPetHop.state, physicsMod.STATES.RECALL_COMPOSER, 'mid-air recall jump retargets to lower visible text line instead of falling');
  assert.equal(midPetHop.jump?.targetLedge, lineFresh, 'retargets cleanly onto fresh lower text line (y=390)');

  // b) Fast scroll pushing pet to top edge while text exists below -> hops down onto lower text line instead of FALL_GLIDE!
  const topFastPet = physicsMod.createPetEntity('roam-whale', 'whale', 640, 140, { ledge: lineAbove, now });
  topFastPet.recalled = true; topFastPet.recallTargetX = 1100;
  const fastTextBelow = { id: 'sc-e', kind: 'textLine', paneId: 'chat', inViewport: true, x1: 420, x2: 880, y: 240, scale: 0.72 };
  const fastTerrain = { ...scTerrain, textLedges: [lineAbove, fastTextBelow], ledges: [cpLedge, floorLedge, lineAbove, fastTextBelow] };
  physicsMod.handleViewportScroll([topFastPet], fastTerrain, null, 100, 950, now + 250, 'chat');
  assert.equal(topFastPet.state, physicsMod.STATES.RECALL_COMPOSER, 'fast scroll to top edge hops down onto visible text below instead of falling');
  assert.equal(topFastPet.jump?.targetLedge, fastTextBelow);

  // c) Only when truly NO text exists below -> falls back cleanly to downward FALL_GLIDE!
  const midPet = physicsMod.createPetEntity('roam-dragon', 'dragon', 640, 320, { ledge: lineCurr, now });
  midPet.recalled = true; midPet.recallTargetX = 1100;
  physicsMod.startJumpToLedge(midPet, lineBelow, 680, now + 300, { durationMs: 270, recall: true });
  physicsMod.stepPet(midPet, 0.016, scTerrain, () => ({ x1: 420, x2: 880, y: 210, connected: true }), [midPet], { now: now + 316, paused: true });
  assert.equal(midPet.state, physicsMod.STATES.FALL_GLIDE, 'falls back to downward FALL_GLIDE only when no lower text exists');
  assert.ok(midPet.vy > 0, `aborted recall jump glides downward (vy=${midPet.vy})`);

  // 9) Global multi-composer solid physics: side-conversation ('aux') composer gets FULL primary composer properties!
  const mainCompR = { left: 300, right: 860, top: 804, bottom: 904, width: 560, height: 100, radius: 12 };
  const auxCompR = { left: 900, right: 1450, top: 804, bottom: 904, width: 550, height: 100, radius: 12 };
  const mainCompL = { id: 'composer-roof', kind: 'composer', paneId: 'chat', inViewport: false, x1: 312, x2: 848, y: 803, scale: 1 };
  const auxCompL = { id: 'composer-aux-1', kind: 'composer', paneId: 'aux', inViewport: false, x1: 912, x2: 1438, y: 803, scale: 1 };
  const dualDiv = { id: 'div-chat-aux', x: 880, y1: 0, y2: 920, leftPane: 'chat', rightPane: 'aux' };
  const dualCompTerrain = {
    winW: 1470, winH: 920,
    panes: [{ id: 'chat', rect: { left: 260, top: 0, right: 880, bottom: 920 } }, { id: 'aux', rect: { left: 880, top: 0, right: 1470, bottom: 920 } }],
    dividers: [dualDiv],
    composerRect: mainCompR, composerLedge: mainCompL,
    habitatRect: { left: 816, top: 774, right: 842, bottom: 804, width: 26, height: 30 },
    composerBoxes: [
      { id: 'composer-roof', paneId: 'chat', isPrimary: true, rect: mainCompR, ledge: mainCompL },
      { id: 'composer-aux-1', paneId: 'aux', isPrimary: false, rect: auxCompR, ledge: auxCompL },
    ],
    floorLedge, textLedges: [], ledges: [mainCompL, auxCompL, floorLedge], walls: [],
  };

  // 9a) Falling whale in aux pane lands solidly ON TOP of side-chat composer roof (NEVER falls through onto toolbar!)
  const auxWhale = physicsMod.createPetEntity('roam-whale', 'whale', 1180, 795, { now });
  auxWhale.paneId = 'aux'; auxWhale.state = physicsMod.STATES.FALL_GLIDE; auxWhale.vy = 120;
  auxWhale.y = 815;
  assert.equal(stackMod.enforceComposerKeepOut(auxWhale, dualCompTerrain, physicsMod, now + 400, 1180, 795), true);
  assert.equal(auxWhale.ledge, auxCompL, 'pet falling in aux pane lands on side-chat composer roof instead of toolbar');
  assert.equal(auxWhale.y, 803);
  assert.equal(physicsMod.findLiveSupportLedge(auxWhale, dualCompTerrain), auxCompL, 'findLiveSupportLedge supports aux composer ledge');

  // 9b) Manual drag into side-chat composer squishes solidly & springs back with recoil!
  const dragAux = physicsMod.createPetEntity('roam-cat', 'cat', 1180, 760, { now });
  dragAux.state = physicsMod.STATES.DRAG;
  const clAux = stackMod.clampDragOutsideComposer(dragAux, 1180, 845, dualCompTerrain, now + 450);
  assert.equal(clAux.blocked, true, 'dragging into side-chat composer is blocked solidly');
  assert.equal(dragAux.dragPress?.boxId, 'composer-aux-1');
  assert.equal(stackMod.releaseCompressedDrag(dragAux, dualCompTerrain, physicsMod, now + 470), true, 'releasing squished pet on side-chat composer triggers elastic rebound');
  assert.ok(dragAux.vy < -60, 'rebound springs upward off side-chat composer');

  // 9c) Recall from side-chat composer returns HOME to primary chat composer (does NOT salute inside aux!)
  auxWhale.recalled = true; auxWhale.recallTargetX = 780; auxWhale.recallSaluted = false; auxWhale.recallReactUntil = 0;
  eventsMod.stepRecallHoming(auxWhale, dualCompTerrain, physicsMod, panesMod, stackMod, now + 500);
  assert.equal(auxWhale.recallSaluted, false, 'recalled pet on aux composer must NOT salute in side chat');
  assert.notEqual(auxWhale.state, physicsMod.STATES.IDLE, 'recalled pet on aux composer walks/crosses back toward primary chat composer');

  // 9d) Global DOM discovery: side-question-tab-composer AND unnamed rounded bottom composer card are auto-detected!
  const mkBox = (r, extra = {}) => ({
    hidden: false, isConnected: true, tagName: 'DIV',
    getBoundingClientRect: () => ({ ...r, width: r.right - r.left, height: r.bottom - r.top }),
    closest: () => null, contains: (o) => o === extra.child, querySelector: () => null, querySelectorAll: () => [],
    ...extra,
  });
  const mainCardEl = mkBox({ left: 300, right: 860, top: 804, bottom: 904 });
  const sideTabEl = mkBox({ left: 900, right: 1450, top: 804, bottom: 904 });
  const unnamedEd = mkBox({ left: 920, right: 1380, top: 820, bottom: 850 });
  const unnamedCard = mkBox({ left: 900, right: 1450, top: 804, bottom: 904 }, { child: unnamedEd });
  unnamedEd.parentElement = unnamedCard;
  const mockWinGlob = {
    innerWidth: 1470, innerHeight: 920,
    getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1', borderTopLeftRadius: '14px', borderTopWidth: '1px', borderTopColor: 'rgb(80,80,80)', backgroundColor: 'rgb(24,24,24)' }),
  };
  const sideTabDoc = {
    querySelectorAll: (sel) => {
      if (sel.includes('surface-composer-card')) return [mainCardEl];
      if (sel.includes('side-question-tab-composer')) return [sideTabEl];
      return [];
    },
  };
  const foundSide = viewClipMod.findAllVisibleComposers(sideTabDoc, mockWinGlob, null);
  assert.equal(foundSide.length, 2, 'findAllVisibleComposers detects both main card and side-question-tab-composer');
  const unnamedDoc = {
    querySelectorAll: (sel) => {
      if (sel.includes('surface-composer-card')) return [mainCardEl];
      if (sel.includes('[contenteditable="true"]')) return [unnamedEd];
      return [];
    },
  };
  const foundFallback = viewClipMod.findAllVisibleComposers(unnamedDoc, mockWinGlob, null);
  assert.equal(foundFallback.length, 2, 'structural bottom-composer fallback detects unnamed rounded composer card in side conversation');

  // 10) Zero forced recall teleports: pets ONLY finish recall by physically running/sliding/hopping home!
  // 10a) Climbing a wall high above composer when recalled slides DOWN instead of teleporting diagonally onto composer
  const highWallPet = physicsMod.createPetEntity('roam-clawd', 'clawd', 274, 180, { now });
  highWallPet.state = physicsMod.STATES.CLIMB_WALL;
  highWallPet.wall = { id: 'wall-div', side: 'left', x: 260, y1: 40, y2: 916 };
  highWallPet.recalled = true; highWallPet.recallTargetX = 760; highWallPet.recallSaluted = false;
  eventsMod.stepRecallHoming(highWallPet, dualCompTerrain, physicsMod, panesMod, stackMod, now + 600);
  assert.equal(highWallPet.state, physicsMod.STATES.CLIMB_WALL, 'wall-climbing pet above composer must NOT teleport onto composer');
  assert.equal(highWallPet.climbDir, 1, 'wall-climbing pet above composer slides DOWN smoothly');

  // 10b) Sliding down a distant wall (>150px from composer) must NOT teleport sideways; it reaches bottom floor and walks!
  const wideWallTerrain = {
    ...dualCompTerrain,
    composerRect: { left: 540, right: 1020, top: 804, bottom: 904, width: 480, height: 100 },
    composerLedge: { id: 'composer-roof', kind: 'composer', paneId: 'chat', inViewport: false, x1: 552, x2: 1008, y: 803, scale: 1 },
  };
  const farSlidePet = physicsMod.createPetEntity('roam-cat', 'cat', 274, 800, { now });
  farSlidePet.state = physicsMod.STATES.CLIMB_WALL;
  farSlidePet.wall = { id: 'recall-slide-left', side: 'left', x: 260, y1: 40, y2: 916 };
  farSlidePet.recalled = true; farSlidePet.recallTargetX = 960; farSlidePet.recallWallPlan = { stage: 'slide_wall', side: 'left', wallX: 260, dir: 1 };
  eventsMod.stepRecallHoming(farSlidePet, wideWallTerrain, physicsMod, panesMod, stackMod, now + 650);
  assert.equal(farSlidePet.state, physicsMod.STATES.CLIMB_WALL, 'sliding down a wall 280px from composer must NOT teleport sideways onto composer');
  farSlidePet.y = 890;
  eventsMod.stepRecallHoming(farSlidePet, wideWallTerrain, physicsMod, panesMod, stackMod, now + 700);
  assert.equal(farSlidePet.state, physicsMod.STATES.FALL_GLIDE, 'at bottom of distant wall pet steps onto window-floor to walk over');

  // 10c) Recalled pet in aux pane far from divider (>135px) must NOT squeeze-teleport across 400px!
  const farAuxLedge = { id: 'aux-far', kind: 'textLine', paneId: 'aux', inViewport: false, x1: 1280, x2: 1420, y: 780, scale: 0.8 };
  const farAuxPet = physicsMod.createPetEntity('roam-dragon', 'dragon', 1292, 780, { ledge: farAuxLedge, now });
  farAuxPet.paneId = 'aux'; farAuxPet.recalled = true; farAuxPet.recallTargetX = 760; farAuxPet.recallSaluted = false; farAuxPet.recallReactUntil = 0;
  eventsMod.stepRecallHoming(farAuxPet, dualCompTerrain, physicsMod, panesMod, stackMod, now + 750);
  assert.notEqual(farAuxPet.state, 'SQUEEZE_DIVIDER', 'recalled pet 412px from divider must NOT teleport-squeeze across aux pane');

  // 10d) Recalled pet scrolled offscreen must NEVER trigger the offscreenGraceMs forced teleport!
  const offPet = physicsMod.createPetEntity('roam-whale', 'whale', 640, 360, { ledge: lineCurr, now });
  offPet.recalled = true; offPet.offscreenAt = now; offPet.offscreenGraceMs = 1500;
  physicsMod.stepPet(offPet, 0.016, scTerrain, () => ({ x1: 420, x2: 880, y: 360, connected: true }), [offPet], { now: now + 5000, paused: true });
  assert.equal(offPet.y, 360, 'recalled pet never force-teleports via offscreenGraceMs timeout');
});

test('Bug fixes: Settings modal drops divider wall-climbers & collapsed/shrunken/hidden text never creates phantom mid-air ledges', () => {
  const now = 950000;
  // 1) Bug 1: Settings modal overlapping sidebar/chat divider clips wall & immediately drops climbing / attaching pets
  const setBox = { left: 223, top: 92, right: 1247, bottom: 827, width: 1024, height: 735 };
  const divWall = { id: 'wall-div-sb-chat', side: 'left', x: 278.5, y1: 0, y2: 920 };
  const setTerrain = {
    winW: 1470, winH: 920, inSettingsModal: true, settingsRect: setBox,
    walls: [
      { id: 'wall-left', side: 'left', x: 0, y1: 44, y2: 898 },
      { id: 'wall-right', side: 'right', x: 1470, y1: 44, y2: 898 },
      { id: 'wall-div-sb-chat-top', side: 'left', x: 278.5, y1: 0, y2: 82 },
      { id: 'wall-div-sb-chat-bot', side: 'left', x: 278.5, y1: 837, y2: 920 },
    ],
    ledges: [{ id: 'window-floor', kind: 'floor', paneId: 'chat', inViewport: false, x1: 16, x2: 1454, y: 916, scale: 1 }],
    textLedges: [], panes: [], dividers: [{ id: 'div-sb-chat', x: 278.5, leftPane: 'sidebar', rightPane: 'chat' }],
  };
  const claude = physicsMod.createPetEntity('roam-clawd', 'clawd', 292.5, 520, { now });
  physicsMod.startWallClimb(claude, divWall, 520, now);
  assert.equal(claude.state, physicsMod.STATES.CLIMB_WALL);
  physicsMod.stepPet(claude, 0.016, setTerrain, terrainMod.resolveAnchorPosition, [claude], { now: now + 16, paused: true });
  assert.equal(claude.state, physicsMod.STATES.FALL_GLIDE, 'pet climbing divider occluded by Settings modal must detach and fall immediately');

  // Reconciler also drops occluded wall-climber
  const claude2 = physicsMod.createPetEntity('roam-clawd', 'clawd', 292.5, 520, { now });
  physicsMod.startWallClimb(claude2, divWall, 520, now);
  physicsMod.reconcilePetsWithTerrain([claude2], setTerrain, now + 32, terrainMod.resolveAnchorPosition);
  assert.equal(claude2.state, physicsMod.STATES.FALL_GLIDE, 'reconcilePetsWithTerrain drops divider wall-climber occluded by Settings');

  // Mid-jump landing on occluded _attachWall falls cleanly instead of attaching inside Settings
  const jumper = physicsMod.createPetEntity('roam-cat', 'cat', 310, 520, { now });
  physicsMod.startJumpToLedge(jumper, { id: 'wall-div-sb-chat', kind: 'wall', x1: 288, x2: 296, y: 520, scale: 0.88, _attachWall: divWall }, 292.5, now, { durationMs: 200 });
  physicsMod.stepPet(jumper, 0.016, setTerrain, terrainMod.resolveAnchorPosition, [jumper], { now: now + 260, paused: true });
  assert.equal(jumper.state, physicsMod.STATES.FALL_GLIDE, 'jumping onto occluded divider wall falls cleanly instead of climbing inside Settings');

  // 2) Bug 2a: Collapsed overflow:hidden (height=0) accordion hides inner text even when Range rect is at y=560
  const collapsedAcc = {
    isConnected: true, hidden: false, tagName: 'DIV', className: 'overflow-hidden',
    scrollHeight: 220, clientHeight: 0, scrollTop: 0, parentElement: null,
    getBoundingClientRect: () => ({ left: 400, top: 480, right: 1100, bottom: 480, width: 700, height: 0 }),
  };
  const innerSpan = {
    isConnected: true, hidden: false, tagName: 'SPAN', textContent: 'collapsed tool output line',
    parentElement: collapsedAcc,
    getBoundingClientRect: () => ({ left: 410, top: 560, right: 860, bottom: 582, width: 450, height: 22 }),
  };
  const vpBox = { left: 280, top: 40, right: 1400, bottom: 800, width: 1120, height: 760 };
  const clipWin = {
    getComputedStyle: (el) => {
      if (el === collapsedAcc) return { display: 'block', visibility: 'visible', opacity: '1', overflowY: 'hidden', overflowX: 'hidden' };
      return { display: 'block', visibility: 'visible', opacity: '1', color: 'rgb(220,220,220)' };
    },
  };
  const prevWin = globalThis.window;
  globalThis.window = { ...clipWin, __agPrismMascotRoamStyles: stylesMod, __agPrismMascotRoamViewClip: viewClipMod };
  try {
    const cd = viewClipMod.collectClipAncestors(innerSpan, { tagName: 'MAIN' }, clipWin);
    assert.equal(cd.ancestors.length, 1, 'height:0 overflow:hidden collapsible MUST be recorded in clipAncestors');
    const phantomLedge = {
      id: 'ln-phantom', kind: 'textLine', paneId: 'chat', inViewport: true,
      paneScrollRect: vpBox, x1: 410, x2: 860, y: 560, spanWidth: 450,
      offsetXInAnchor: 0, offsetYInAnchor: 0, anchorEl: innerSpan, clipAncestors: cd.ancestors,
    };
    const ci = viewClipMod.computeEffectiveClipInfo(phantomLedge, { vpRect: vpBox, stickyOccluders: [] }, clipWin);
    assert.equal(ci.collapsed, true, 'height:0 overflow:hidden ancestor MUST collapse effective clip info');
    assert.equal(terrainMod.resolveAnchorPosition(phantomLedge, true).connected, false, 'live ancestor check rejects text inside dynamically collapsed overflow:hidden box');

    // 2b) Bug 2b: Shrunken anchorEl (offsetYInAnchor now below r.bottom) & emptied textContent immediately drop pet!
    let paraRect = { left: 400, top: 440, right: 980, bottom: 620, width: 580, height: 180 };
    const shrinkEl = { isConnected: true, hidden: false, tagName: 'P', textContent: 'streaming paragraph line', parentElement: null, getBoundingClientRect: () => paraRect };
    const lineLedge = { id: 'ln-shrink', kind: 'textLine', paneId: 'chat', inViewport: true, x1: 400, x2: 800, y: 580, spanWidth: 400, offsetXInAnchor: 0, offsetYInAnchor: 140, anchorEl: shrinkEl };
    assert.equal(terrainMod.resolveAnchorPosition(lineLedge).connected, true);
    paraRect = { left: 400, top: 440, right: 980, bottom: 470, width: 580, height: 30 }; // shrank upward!
    assert.equal(terrainMod.resolveAnchorPosition(lineLedge).connected, false, 'shrunken anchorEl whose bottom moved above line y MUST disconnect immediately');

    paraRect = { left: 400, top: 440, right: 980, bottom: 620, width: 580, height: 180 };
    shrinkEl.textContent = '   ';
    assert.equal(terrainMod.resolveAnchorPosition(lineLedge).connected, false, 'emptied text element MUST disconnect immediately');
  } finally {
    globalThis.window = prevWin;
  }

  // 3) Arbitrary high-refresh-rate (280Hz / 480Hz / 1000Hz) frame-rate invariance & sub-frame anchor throttle
  const lWalk = { id: 'ln-hr', kind: 'textLine', paneId: 'chat', inViewport: false, x1: 100, x2: 600, y: 400, scale: 1 };
  const p60 = physicsMod.createPetEntity('p60', 'cat', 150, 400, { ledge: lWalk, now });
  const p280 = physicsMod.createPetEntity('p280', 'cat', 150, 400, { ledge: lWalk, now });
  const p480 = physicsMod.createPetEntity('p480', 'cat', 150, 400, { ledge: lWalk, now });
  for (const p of [p60, p280, p480]) { p.state = physicsMod.STATES.WALK_LEDGE; p.walkTargetX = 500; p.targetScale = 0.72; }
  const walkT = { winW: 1200, winH: 800, ledges: [lWalk], textLedges: [lWalk], walls: [] };
  for (let i = 0; i < 60; i++) physicsMod.stepPet(p60, 1 / 60, walkT, () => null, [p60], { now: now + (i + 1) * (1000 / 60), paused: true });
  for (let i = 0; i < 280; i++) physicsMod.stepPet(p280, 1 / 280, walkT, () => null, [p280], { now: now + (i + 1) * (1000 / 280), paused: true });
  for (let i = 0; i < 480; i++) physicsMod.stepPet(p480, 1 / 480, walkT, () => null, [p480], { now: now + (i + 1) * (1000 / 480), paused: true });
  assert.ok(Math.abs(p280.x - p60.x) < 0.8 && Math.abs(p480.x - p60.x) < 0.8, `1s walk distance must match across 60/280/480Hz: 60=${p60.x.toFixed(2)}, 280=${p280.x.toFixed(2)}, 480=${p480.x.toFixed(2)}`);
  assert.ok(Math.abs(p280.scale - p60.scale) < 0.002 && Math.abs(p480.scale - p60.scale) < 0.002, 'exponential scale lerp must be strictly frame-rate invariant across 60/280/480Hz');
  let ancCalls = 0;
  const subPet = physicsMod.createPetEntity('sub', 'clawd', 200, 400, { ledge: { ...lWalk, anchorEl: { isConnected: true } }, now });
  physicsMod.stepPet(subPet, 1 / 280, walkT, () => { ancCalls++; return { x1: 100, x2: 600, y: 400, connected: true }; }, [subPet], { now: now + 3.57, paused: true, checkAnchor: false });
  assert.equal(ancCalls, 0, 'intermediate high-Hz sub-frames skip redundant getBoundingClientRect when checkAnchor=false');
  const tf = stackMod.buildActorTransform(p280, 123.456, 456.789, { sx: 1, sy: 1, skew: 0 }, { sqW: 0, sqH: 0 });
  assert.ok(tf.includes('translate3d(123.46px,456.79px,0)'), `high-Hz transform must keep 0.01px precision, got ${tf}`);

  // 4) Fullscreen blurred image lightbox keeps pets live & moving behind backdrop-filter (non-interactive, never hidden/frozen)
  assert.equal(stylesMod.ROAM_CSS.includes('[data-occluded="1"],[data-view-hidden="1"]){opacity:0'), false, 'occluded lightbox must NOT hide pets with opacity:0');
  assert.ok(stylesMod.ROAM_CSS.includes('.ag-roam-stage[data-occluded="1"]{z-index:24!important}'), 'occluded stage stays at z:24 strictly below lightbox backdrop-filter blur');
  assert.ok(stylesMod.ROAM_CSS.includes('[data-occluded="1"],[data-view-hidden="1"]) .ag-roam-hit'), 'occluded background pets remain non-clickable');
  const clientSrc = fs.readFileSync(path.join(ROOT, 'vendor/mascot-roam/mascot-roam-client.js'), 'utf8');
  assert.equal(clientSrc.includes('if (occluded || viewHidden) return'), false, 'renderLoop must keep running while blurred lightbox is open');
});

test('Core algorithmic & zero-allocation upgrades: BFS pathfinding, O(V) clip-tree memoization, hot-path singletons & 34-pose daemon parity', () => {
  const now = 1_200_000;

  // 1) Bounded BFS shortest-hop navigateToLedge: avoids greedy dead-end and solves staggered zigzag layouts!
  const startL = { id: 'z0', kind: 'textLine', paneId: 'chat', inViewport: true, x1: 80, x2: 200, y: 460, scale: 0.85 };
  const deadEndL = { id: 'z-dead', kind: 'textLine', paneId: 'chat', inViewport: true, x1: 90, x2: 190, y: 405, scale: 0.85 };
  const step1L = { id: 'z1', kind: 'textLine', paneId: 'chat', inViewport: true, x1: 220, x2: 370, y: 405, scale: 0.85 };
  const step2L = { id: 'z2', kind: 'textLine', paneId: 'chat', inViewport: true, x1: 380, x2: 510, y: 350, scale: 0.85 };
  const goalL = { id: 'z-goal', kind: 'textLine', paneId: 'chat', inViewport: true, x1: 515, x2: 680, y: 295, scale: 0.85 };
  const bfsTerrain = { winW: 1200, winH: 800, textLedges: [deadEndL, step1L, step2L, goalL], ledges: [startL, deadEndL, step1L, step2L, goalL], walls: [] };
  const bfsPet = physicsMod.createPetEntity('bfs-cat', 'cat', 140, 460, { ledge: startL, now });
  const routed = physicsMod.navigateToLedge(bfsPet, goalL, 600, now, { terrain: bfsTerrain, onLandPose: 'happy', onLandSym: 'spark' });
  assert.equal(routed, true, 'BFS navigateToLedge must find valid 3-hop zigzag path around dead-end line');
  assert.equal(bfsPet.jump?.targetLedge, step1L, 'first hop picks stepping stone z1 instead of dead-end directly above');
  assert.equal(bfsPet.routeQueue.length, 2, 'remaining routeQueue holds [z2, z-goal]');
  assert.equal(bfsPet.routeQueue[0].ledge, step2L);
  assert.equal(bfsPet.routeQueue[1].ledge, goalL);
  assert.equal(bfsPet.routeQueue[1].onLandPose, 'happy');

  // 2) O(V) tree-memoized collectClipAncestors: evaluates shared ancestor chain ONCE across 20 sibling nodes
  const vpEl = { tagName: 'DIV', id: 'vp' };
  const chain = [vpEl];
  for (let d = 1; d <= 8; d++) {
    const isClip = d === 4;
    chain.push({
      tagName: 'DIV', id: `anc-${d}`, className: '', parentElement: chain[d - 1],
      scrollHeight: isClip ? 500 : 100, clientHeight: 100,
      getBoundingClientRect: () => ({ left: 100, top: 100, right: 900, bottom: 500, width: 800, height: 400 }),
    });
  }
  let csCalls = 0;
  const memoWin = {
    getComputedStyle: (el) => {
      csCalls++;
      return el.id === 'anc-4'
        ? { display: 'block', visibility: 'visible', opacity: '1', overflowY: 'auto', overflowX: 'visible' }
        : { display: 'block', visibility: 'visible', opacity: '1', overflowY: 'visible', overflowX: 'visible' };
    },
  };
  const ancCache = new Map();
  const prevWin = globalThis.window;
  globalThis.window = { ...memoWin, __agPrismMascotRoamStyles: stylesMod, __agPrismMascotRoamViewClip: viewClipMod };
  try {
    for (let i = 0; i < 20; i++) {
      const leaf = { tagName: 'SPAN', parentElement: chain[8] };
      const res = viewClipMod.collectClipAncestors(leaf, vpEl, memoWin, ancCache);
      assert.equal(res.ancestors.length, 1);
      assert.equal(res.nestedScrollEl, chain[4]);
      assert.equal(res.collapsed, false);
    }
    assert.equal(csCalls, 8, `O(V) memoized scan must inspect each of the 8 shared ancestors only once (got ${csCalls} calls)`);
  } finally {
    globalThis.window = prevWin;
  }

  // 3) GC-free singletons, stationary fast-path & zero-alloc streaming idle sync
  const idlePet = physicsMod.createPetEntity('gc-clawd', 'clawd', 300, 500, { now });
  assert.equal(eventsMod.evalInPlaceHop(idlePet, now), eventsMod.ZERO_HOP, 'idle evalInPlaceHop returns frozen ZERO_HOP singleton');
  assert.equal(panesMod.evalJellyPop(idlePet, now), panesMod.UNIT_POP, 'idle evalJellyPop returns frozen UNIT_POP singleton');
  let boundaryReads = 0;
  const spyBoundary = { id: 'spy', get axis() { boundaryReads++; return 'v'; }, x: 300, y1: 0, y2: 800, strength: 1 };
  idlePet.jellySx = 0.8; idlePet.jellySy = 1.2; idlePet.jellySkew = 4;
  assert.equal(panesMod.evalUniversalBoundaryJelly(idlePet, 300, 500, [spyBoundary], now), false);
  assert.equal(boundaryReads, 0, 'stationary idle pet must short-circuit without touching boundary list');
  assert.equal(idlePet.jellySx, 1); assert.equal(idlePet.jellySy, 1); assert.equal(idlePet.jellySkew, 0);
  // Sub-pixel 480Hz walk (0.08px) across boundary STILL triggers jelly crossing!
  idlePet.x = 300.04;
  assert.equal(panesMod.evalUniversalBoundaryJelly(idlePet, 299.96, 500, [{ id: 'subpx', axis: 'v', x: 300, y1: 0, y2: 800, strength: 1 }], now + 2), true);

  const streamPets = [
    physicsMod.createPetEntity('s-clawd', 'clawd', 200, 500, { now }),
    physicsMod.createPetEntity('s-cat', 'cat', 260, 500, { now }),
  ];
  const bridge = eventsMod.createHostEventBridge({ getPets: () => streamPets, getTick: () => 1 });
  bridge.onHostState({ streaming: true, camp: 'claude' });
  bridge.syncStreamingIdlePoses(now + 10);
  assert.equal(streamPets[0].pose, 'write');
  assert.equal(streamPets[1].pose, 'idle');
  bridge.onHostState({ streaming: false, hasError: true, camp: 'claude' });
  bridge.syncStreamingIdlePoses(now + 20);
  assert.equal(streamPets[0].pose, 'angry');
  bridge.dispose();

  // 4) Daemon VALID_POSES parity with frontend director (all 34 poses supported end-to-end)
  for (const pose of brainMod.VALID_POSES) {
    assert.ok(VALID_POSES.includes(pose), `daemon VALID_POSES must include director pose "${pose}"`);
  }
  const norm = normalizeLlmPlan({
    mood: 'excited', scene: 'celebrate', intensity: 0.9, targetLineIndex: 0,
    actors: [{ pet: 'cat', move: 'hop_to_line', pose: 'chaseDot', sym: 'spark' }, { pet: 'clawd', move: 'nuzzle_line', pose: 'feedCoffee', sym: 'heart' }],
  }, ['cat', 'clawd'], 2);
  assert.equal(norm.actors[0].pose, 'chaseDot');
  assert.equal(norm.actors[1].pose, 'feedCoffee');
});

test('Settings modal only affects covered region: uncovered sidebar/right-clipped/stacked/climbing/media pets stay untouched', () => {
  const now = 980000;
  const setBox = { left: 260, top: 92, right: 1200, bottom: 827, width: 940, height: 735 };
  const setEl = { isConnected: true, hidden: false, getBoundingClientRect: () => setBox };
  const floorLedge = { id: 'window-floor', kind: 'floor', paneId: 'chat', inViewport: false, x1: 16, x2: 1454, y: 916, scale: 1 };

  // 1) Right-side clipped textLine keeps unclipped spanWidth so resolveAnchorPosition stays connected on live frames!
  const wideLineEl = { isConnected: true, hidden: false, textContent: 'Long wide response spanning across settings modal to right margin', getBoundingClientRect: () => ({ left: 180, top: 400, right: 1400, bottom: 422, width: 1220, height: 22 }) };
  const rightSeg = {
    id: 'ln-wide-right', kind: 'textLine', paneId: 'chat', inViewport: true,
    x1: 1204, x2: 1400, y: 400, scale: 0.85, anchorEl: wideLineEl,
    offsetXInAnchor: 0, offsetYInAnchor: 0, spanWidth: 1220,
    clipOccluderEl: setEl, clipSide: 'right',
    paneScrollRect: { left: 240, top: 40, right: 1440, bottom: 880, width: 1200, height: 840 },
  };
  const rPos = terrainMod.resolveAnchorPosition(rightSeg);
  assert.equal(rPos.connected, true, 'right clipped text segment must remain connected in resolveAnchorPosition');
  assert.equal(rPos.x1, 1204);
  assert.equal(rPos.x2, 1400);

  // 2) Full Settings modal open transition: ONLY covered pets fall; all uncovered pets keep exact state!
  const sbAnchorEl = { isConnected: true, hidden: false, textContent: 'Uncovered sidebar item', getBoundingClientRect: () => ({ left: 24, top: 300, right: 200, bottom: 320, width: 176, height: 20 }) };
  const sbLedgeMissingFromScan = { id: 'sb-extra-99', kind: 'sidebar', paneId: 'sidebar', inViewport: true, x1: 24, x2: 200, y: 300, scale: 0.78, anchorEl: sbAnchorEl, offsetXInAnchor: 0, offsetYInAnchor: 0, spanWidth: 176 };
  const coveredChatLedge = { id: 'ln-cov', kind: 'textLine', paneId: 'chat', inViewport: true, x1: 420, x2: 880, y: 420, scale: 0.85 };
  const wallLeft = { id: 'wall-left', side: 'left', x: 0, y1: 44, y2: 898 };
  const divWall = { id: 'wall-div-sb-chat', side: 'left', x: 278.5, y1: 0, y2: 920 };
  const imgUncovEl = { isConnected: true, hidden: false, getBoundingClientRect: () => ({ left: 1230, top: 200, right: 1430, bottom: 360, width: 200, height: 160 }) };
  const imgUncovFrame = { id: 'img-aux-0', el: imgUncovEl, paneId: 'aux', left: 1230, top: 200, right: 1430, bottom: 360, width: 200, height: 160, floorLedge: { id: 'img-aux-0-floor', kind: 'imageFloor', paneId: 'aux', inViewport: false, x1: 1242, x2: 1418, y: 358, scale: 0.86, anchorEl: imgUncovEl, imageFrameId: 'img-aux-0' } };

  const setTerrain = {
    winW: 1470, winH: 920, inSettingsModal: true, settingsRect: setBox,
    vpRect: { left: 240, top: 40, right: 1440, bottom: 880, width: 1200, height: 840 },
    panes: [
      { id: 'sidebar', rect: { left: 0, top: 0, right: 240, bottom: 920 } },
      { id: 'chat', rect: { left: 240, top: 0, right: 1470, bottom: 920 } },
      { id: 'settings', rect: setBox },
    ],
    walls: [wallLeft, { id: 'wall-right', side: 'right', x: 1470, y1: 44, y2: 898 }, { id: 'wall-div-sb-chat-top', side: 'left', x: 278.5, y1: 0, y2: 82 }],
    imageFrames: [imgUncovFrame],
    ledges: [rightSeg, floorLedge],
    textLedges: [rightSeg],
    floorLedge,
  };

  const pSbHolder = physicsMod.createPetEntity('p-sb', 'clawd', 110, 300, { ledge: sbLedgeMissingFromScan, now });
  pSbHolder.paneId = 'sidebar'; pSbHolder.inViewport = true;
  const pSbRider = physicsMod.createPetEntity('p-rider', 'cat', 110, 275, { ledge: sbLedgeMissingFromScan, now });
  pSbRider.paneId = 'sidebar'; pSbRider.inViewport = true; pSbRider.stackedOn = pSbHolder.id;
  const pRightLine = physicsMod.createPetEntity('p-right', 'dragon', 1290, 400, { ledge: { id: 'ln-wide', kind: 'textLine', paneId: 'chat', inViewport: true, x1: 180, x2: 1400, y: 400, scale: 0.85, anchorEl: wideLineEl }, now });
  pRightLine.inViewport = true;
  const pWallUncov = physicsMod.createPetEntity('p-wall-l', 'whale', 14, 420, { now });
  physicsMod.startWallClimb(pWallUncov, wallLeft, 420, now);
  const pWallCov = physicsMod.createPetEntity('p-wall-cov', 'clawd', 292.5, 420, { now });
  physicsMod.startWallClimb(pWallCov, divWall, 420, now);
  const pSwimUncov = physicsMod.createPetEntity('p-swim-ok', 'whale', 1320, 290, { now });
  pSwimUncov.imageSwim = { frameId: 'img-aux-0', anchorEl: imgUncovEl, offX: 90, baseOffY: 90, dir: 1, startAt: now, until: now + 9000 };
  const pSwimCov = physicsMod.createPetEntity('p-swim-cov', 'whale', 600, 320, { now });
  pSwimCov.imageSwim = { frameId: 'img-chat-0', offX: 90, baseOffY: 90, dir: 1, startAt: now, until: now + 9000 };
  const pCovChat = physicsMod.createPetEntity('p-cov', 'cat', 600, 420, { ledge: coveredChatLedge, now });
  const pCovRider = physicsMod.createPetEntity('p-cov-r', 'dragon', 600, 395, { ledge: coveredChatLedge, now });
  pCovRider.stackedOn = pCovChat.id;

  // Put riders BEFORE holders to ensure ordering never causes false drops
  const allPets = [pSbRider, pCovRider, pSbHolder, pRightLine, pWallUncov, pWallCov, pSwimUncov, pSwimCov, pCovChat];
  viewClipMod.handleConversationSwitch(allPets, setTerrain, physicsMod, now + 50, { prevSettings: false });

  assert.equal(pSbHolder.state, physicsMod.STATES.IDLE, 'uncovered sidebar pet beyond scan cap stays grounded via anchorEl');
  assert.equal(pSbRider.stackedOn, pSbHolder.id, 'uncovered stacked rider stays stacked when Settings opens');
  assert.equal(pSbRider.state, physicsMod.STATES.IDLE);
  assert.equal(pRightLine.state, physicsMod.STATES.IDLE, 'uncovered right-side text pet rebinds to rightSeg');
  assert.equal(pRightLine.ledge, rightSeg);
  assert.equal(pWallUncov.state, physicsMod.STATES.CLIMB_WALL, 'uncovered wall-left climber keeps climbing');
  assert.equal(pWallCov.state, physicsMod.STATES.FALL_GLIDE, 'covered divider climber detaches and falls');
  assert.ok(pSwimUncov.imageSwim, 'uncovered image swimmer keeps swimming undisturbed');
  assert.equal(pSwimCov.imageSwim, null, 'covered image swimmer clears media state and falls');
  assert.equal(pSwimCov.state, physicsMod.STATES.FALL_GLIDE);
  assert.equal(pCovChat.state, physicsMod.STATES.FALL_GLIDE, 'covered chat pet falls cleanly');
  assert.equal(pCovRider.state, physicsMod.STATES.FALL_GLIDE, 'rider on covered holder cascades into fall');

  // Next live frame keeps rightSeg pet grounded!
  physicsMod.stepPet(pRightLine, 0.016, setTerrain, terrainMod.resolveAnchorPosition, allPets, { now: now + 66, paused: true });
  assert.equal(pRightLine.state, physicsMod.STATES.IDLE, 'right-clipped text pet stays grounded on subsequent live frames');

  // 3) Layout shift while Settings is open (e.g., modal resize/tab switch) preserves uncovered & settings pets
  const setTextLedge = { id: 'settings-ln-0', kind: 'textLine', paneId: 'settings', inViewport: false, x1: 320, x2: 680, y: 260, scale: 0.85 };
  const pOnSet = physicsMod.createPetEntity('p-onset', 'clawd', 450, 260, { ledge: setTextLedge, now });
  pOnSet.paneId = 'settings';
  const setTerrain2 = { ...setTerrain, ledges: [rightSeg, setTextLedge, floorLedge], textLedges: [rightSeg, setTextLedge] };
  panesMod.handlePaneLayoutChange(setTerrain.panes, setTerrain2.panes, [], [pSbRider, pSbHolder, pRightLine, pWallUncov, pSwimUncov, pOnSet], setTerrain2, physicsMod, now + 90);
  assert.equal(pSbHolder.state, physicsMod.STATES.IDLE, 'handlePaneLayoutChange keeps uncovered sidebar pet');
  assert.equal(pSbRider.stackedOn, pSbHolder.id, 'handlePaneLayoutChange preserves uncovered stacked rider');
  assert.equal(pWallUncov.state, physicsMod.STATES.CLIMB_WALL, 'handlePaneLayoutChange preserves uncovered wall climber');
  assert.ok(pSwimUncov.imageSwim, 'handlePaneLayoutChange preserves uncovered image swimmer');
  assert.equal(pOnSet.paneId, 'settings', 'handlePaneLayoutChange does not clobber settings paneId');
  assert.equal(pOnSet.state, physicsMod.STATES.IDLE, 'pet standing on Settings text stays grounded during Settings resize');

  // 4) Outer modal aria-hidden="true" on #root does NOT ignore visible text inside workspace pane,
  //    while inner decorative [aria-hidden="true"] IS still ignored!
  const rootAriaHidden = { hidden: false, getAttribute: (a) => (a === 'aria-hidden' ? 'true' : null) };
  const innerAriaHidden = { hidden: false, getAttribute: (a) => (a === 'aria-hidden' ? 'true' : null) };
  const paneScope = { contains: (node) => node === innerAriaHidden };
  const visibleLeaf = { closest: (sel) => (sel.includes('aria-hidden') ? rootAriaHidden : null) };
  const decorLeaf = { closest: (sel) => (sel.includes('aria-hidden') ? innerAriaHidden : null) };
  assert.equal(stylesMod.isIg(visibleLeaf, paneScope, '[aria-hidden="true"],[hidden],input'), false, 'outer #root[aria-hidden="true"] must not blank visible pane text');
  assert.equal(stylesMod.isIg(decorLeaf, paneScope, '[aria-hidden="true"],[hidden],input'), true, 'inner [aria-hidden="true"] decorative node must still be ignored');
});

test('Recall from distant wall-left / wall-right / clipped wall never deadlocks at comp.y-12 or winH-46 and physically runs home', () => {
  const now = 995000;
  const winW = 1470, winH = 920;
  const compRect = { left: 400, right: 1350, top: 804, bottom: 902, width: 950, height: 98, radius: 14 };
  const compLedge = { id: 'composer-roof', kind: 'composer', paneId: 'chat', inViewport: false, x1: 412, x2: 1338, y: 803, scale: 1 };
  const floorLedge = { id: 'window-floor', kind: 'floor', paneId: 'chat', inViewport: false, x1: 16, x2: winW - 16, y: winH - 4, scale: 1 };
  const wallLeft = { id: 'wall-left', side: 'left', x: 0, y1: 44, y2: winH - 22 };
  const div = { id: 'div-sb-chat', x: 260, y1: 0, y2: winH, leftPane: 'sidebar', rightPane: 'chat' };
  const terrain = {
    winW, winH,
    panes: [
      { id: 'sidebar', rect: { left: 0, top: 0, right: 260, bottom: winH } },
      { id: 'chat', rect: { left: 260, top: 0, right: winW, bottom: winH } },
    ],
    dividers: [div],
    composerRect: compRect,
    composerLedge: compLedge,
    composerBoxes: [{ id: 'composer-roof', paneId: 'chat', isPrimary: true, rect: compRect, ledge: compLedge }],
    habitatRect: { left: 1296, top: 774, right: 1322, bottom: 804, width: 26, height: 30 },
    floorLedge,
    textLedges: [],
    ledges: [compLedge, floorLedge],
    walls: [wallLeft, { id: 'wall-right', side: 'right', x: winW, y1: 44, y2: winH - 22 }],
  };

  for (const startY of [480, 791, 850]) {
    const whale = physicsMod.createPetEntity('roam-whale', 'whale', 14, startY, { now });
    physicsMod.startWallClimb(whale, wallLeft, startY, now);
    whale.paneId = 'sidebar';
    eventsMod.startActiveRecall([whale], terrain, physicsMod, panesMod, stackMod, now + 50);

    let detached = false, crossedDivider = false;
    for (let i = 0; i < 700; i++) {
      const tSim = now + 70 + i * 20;
      const px = whale.x, py = whale.y;
      physicsMod.stepPet(whale, 0.02, terrain, () => null, [whale], { now: tSim });
      eventsMod.stepRecallHoming(whale, terrain, physicsMod, panesMod, stackMod, tSim);
      stackMod.enforceComposerKeepOut(whale, terrain, physicsMod, tSim, px, py);
      if (whale.state !== physicsMod.STATES.CLIMB_WALL && whale.x < 100) detached = true;
      if (whale.state === 'SQUEEZE_DIVIDER') crossedDivider = true;
      if (whale.recallSaluted) break;
    }
    assert.equal(detached, true, `whale starting at wall-left y=${startY} must detach cleanly at wall bottom`);
    assert.equal(crossedDivider, true, `whale starting at wall-left y=${startY} must jelly-squeeze across sidebar/chat divider`);
    assert.equal(whale.ledge?.kind, 'composer', `whale starting at wall-left y=${startY} must land on primary composer roof`);
    assert.equal(whale.recallSaluted, true, `whale starting at wall-left y=${startY} must finish recall huddle & salute`);
  }

  // Clipped upper wall segment (e.g., Settings modal split wall with y2=420) also detaches at its actual bottom (y2-26)
  const shortWall = { id: 'wall-div-sb-chat-top', side: 'left', x: 260, y1: 0, y2: 420 };
  const shortTerrain = { ...terrain, walls: [shortWall] };
  const crab = physicsMod.createPetEntity('roam-clawd', 'clawd', 274, 340, { now });
  physicsMod.startWallClimb(crab, shortWall, 340, now);
  crab.recalled = true; crab.recallTargetX = 1260; crab.recallSaluted = false;
  for (let i = 0; i < 60; i++) {
    const tSim = now + 20 + i * 20;
    physicsMod.stepPet(crab, 0.02, shortTerrain, () => null, [crab], { now: tSim });
    eventsMod.stepRecallHoming(crab, shortTerrain, physicsMod, panesMod, stackMod, tSim);
    if (crab.state === physicsMod.STATES.FALL_GLIDE) break;
  }
  assert.equal(crab.state, physicsMod.STATES.FALL_GLIDE, 'recalled climber on a clipped short wall detaches cleanly at w.y2-26 instead of stalling');
});

test('Window edge squish/recoil on left/right/bottom + dynamic segmented top boundary (sidebar & aux bounded, full chat column open)', () => {
  const now = 1010000;
  const winW = 1470, winH = 920;
  const floorLedge = { id: 'window-floor', kind: 'floor', paneId: 'chat', inViewport: false, x1: 16, x2: winW - 16, y: winH - 4, scale: 1 };
  const makeT = (panes) => ({ winW, winH, panes, composerBoxes: [], composerRect: null, composerLedge: null, floorLedge, ledges: [floorLedge], textLedges: [], walls: [] });

  const t3 = makeT([
    { id: 'sidebar', rect: { left: 0, top: 0, right: 260, bottom: winH } },
    { id: 'chat', rect: { left: 260, top: 0, right: 1020, bottom: winH } },
    { id: 'aux', rect: { left: 1020, top: 0, right: winW, bottom: winH } },
  ]);

  // 1) Left / Right / Bottom window edges: drag squish + spring recoil (even without a composer & even on maximized screen at clientX=0/winW!)
  const pL = physicsMod.createPetEntity('w-l', 'clawd', 60, 400, { now });
  pL.state = physicsMod.STATES.DRAG;
  const rL0 = stackMod.clampDragOutsideComposer(pL, 0, 400, t3, now + 5);
  assert.equal(rL0.blocked, true); assert.equal(rL0.isWall, true); assert.equal(rL0.side, 'left'); assert.equal(rL0.x, 22);
  assert.ok(pL.jellySx < 0.78 && pL.jellySy > 1.18 && pL.pose === 'wow', 'maximized left edge (clientX=0) visibly squishes without clipping face');
  const rL = stackMod.clampDragOutsideComposer(pL, -24, 400, t3, now + 10);
  assert.equal(rL.x, 22);
  assert.equal(stackMod.releaseCompressedDrag(pL, t3, physicsMod, now + 20), true);
  assert.equal(pL.state, physicsMod.STATES.TOSS_BALLISTIC);
  assert.ok(pL.vx > 180 && pL.vy < -90 && pL.jellyPop?.mode === 'recoil', 'left edge release springs right & up with recoil');

  const pR = physicsMod.createPetEntity('w-r', 'cat', 1420, 400, { now });
  pR.state = physicsMod.STATES.DRAG;
  const rR = stackMod.clampDragOutsideComposer(pR, winW, 400, t3, now + 30);
  assert.equal(rR.blocked, true); assert.equal(rR.side, 'right'); assert.equal(rR.x, winW - 22);
  assert.ok(pR.jellySx < 0.78 && pR.jellySy > 1.18 && pR.pose === 'wow', 'maximized right edge (clientX=winW) visibly squishes without clipping face');
  assert.equal(stackMod.releaseCompressedDrag(pR, t3, physicsMod, now + 40), true);
  assert.ok(pR.vx < -180 && pR.vy < -90 && pR.jellyPop?.mode === 'recoil', 'right edge release springs left & up');

  const pB = physicsMod.createPetEntity('w-b', 'dragon', 640, 880, { now });
  pB.state = physicsMod.STATES.DRAG;
  const rB = stackMod.clampDragOutsideComposer(pB, 640, winH + 36, t3, now + 50);
  assert.equal(rB.blocked, true); assert.equal(rB.side, 'bottom'); assert.equal(rB.y, winH - 4);
  assert.ok(pB.jellySy < 0.75 && pB.jellySx > 1.18, 'bottom edge squishes flat horizontally');
  assert.equal(stackMod.releaseCompressedDrag(pB, t3, physicsMod, now + 60), true);
  assert.ok(pB.vy < -160 && pB.jellyPop?.mode === 'recoil' && pB.recoilBounces >= 2, 'bottom edge release springs upward with multi-bounce');

  // Corner oblique squish (bottom-left corner -> 45° diagonal recoil!)
  const pC = physicsMod.createPetEntity('w-c', 'whale', 40, 890, { now });
  pC.state = physicsMod.STATES.DRAG;
  const rC = stackMod.clampDragOutsideComposer(pC, -20, winH + 30, t3, now + 70);
  assert.equal(rC.blocked, true); assert.ok(rC.nx > 0.5 && rC.ny < -0.5, 'bottom-left corner produces diagonal inward normal');
  assert.equal(stackMod.releaseCompressedDrag(pC, t3, physicsMod, now + 80), true);
  assert.ok(pC.vx > 90 && pC.vy < -90, 'bottom-left corner release launches diagonally up-right');

  // 2) Segmented top boundary: sidebar top & aux top have squish/recoil; full chat column top is OPEN!
  const pSbTop = physicsMod.createPetEntity('w-sbt', 'clawd', 120, 60, { now });
  pSbTop.state = physicsMod.STATES.DRAG;
  const rSbTop = stackMod.clampDragOutsideComposer(pSbTop, 120, -10, t3, now + 90);
  assert.equal(rSbTop.blocked, true); assert.equal(rSbTop.side, 'top'); assert.equal(rSbTop.y, 30);
  assert.equal(stackMod.releaseCompressedDrag(pSbTop, t3, physicsMod, now + 100), true);
  assert.ok(pSbTop.vy > 140 && pSbTop.jellyPop?.mode === 'recoil', 'sidebar top release springs downward');

  const pAuxTop = physicsMod.createPetEntity('w-auxt', 'cat', 1200, 60, { now });
  pAuxTop.state = physicsMod.STATES.DRAG;
  const rAuxTop = stackMod.clampDragOutsideComposer(pAuxTop, 1200, -10, t3, now + 110);
  assert.equal(rAuxTop.blocked, true); assert.equal(rAuxTop.side, 'top'); assert.equal(rAuxTop.y, 30);
  assert.equal(stackMod.releaseCompressedDrag(pAuxTop, t3, physicsMod, now + 120), true);
  assert.ok(pAuxTop.vy > 140 && pAuxTop.jellyPop?.mode === 'recoil', 'aux pane top release springs downward');

  // Sliding horizontally from sidebar top into main chat top immediately clears top boundary!
  const pChatTop = physicsMod.createPetEntity('w-cht', 'dragon', 120, 30, { now });
  pChatTop.state = physicsMod.STATES.DRAG;
  assert.equal(stackMod.clampDragOutsideComposer(pChatTop, 120, 0, t3, now + 130).blocked, true);
  const rOpen = stackMod.clampDragOutsideComposer(pChatTop, 500, 0, t3, now + 140);
  assert.equal(rOpen.blocked, false, 'main chat column top has NO boundary');
  assert.equal(rOpen.y, 0);
  assert.equal(pChatTop.dragPress, null, 'sliding into chat top clears prior wall press immediately');

  // 3) Dynamic chat column resize sync: widening sidebar / closing aux / collapsing sidebar updates top wall live!
  const tWidenedSb = makeT([
    { id: 'sidebar', rect: { left: 0, top: 0, right: 380, bottom: winH } },
    { id: 'chat', rect: { left: 380, top: 0, right: winW, bottom: winH } },
  ]);
  assert.equal(stackMod.hasTopWallAt(320, t3), false, 'x=320 is open when sidebar ends at 260');
  assert.equal(stackMod.hasTopWallAt(320, tWidenedSb), true, 'x=320 immediately gets top boundary when sidebar widens to 380');
  assert.equal(stackMod.hasTopWallAt(1200, t3), true, 'x=1200 has top boundary while aux is open');
  assert.equal(stackMod.hasTopWallAt(1200, tWidenedSb), false, 'x=1200 immediately opens when aux closes and chat expands');
  const tChatOnly = makeT([{ id: 'chat', rect: { left: 0, top: 0, right: winW, bottom: winH } }]);
  assert.equal(stackMod.hasTopWallAt(120, tChatOnly), false, 'collapsing sidebar opens entire top edge for full-width chat');

  // 4) Ballistic toss bounce on left/right/bottom & sidebar/aux top, while main chat top stays open!
  const tossL = physicsMod.createPetEntity('t-l', 'clawd', 20, 300, { now });
  tossL.state = physicsMod.STATES.TOSS_BALLISTIC; tossL.vx = -320; tossL.vy = 0;
  physicsMod.stepPet(tossL, 0.04, t3, () => null, [tossL], { now: now + 200 });
  assert.ok(tossL.vx > 70 && tossL.jellyPop?.mode === 'recoil', 'tossing into left window edge triggers recoil jelly bounce');

  const tossSbTop = physicsMod.createPetEntity('t-sbt', 'cat', 120, 36, { now });
  tossSbTop.state = physicsMod.STATES.TOSS_BALLISTIC; tossSbTop.vx = 0; tossSbTop.vy = -360;
  physicsMod.stepPet(tossSbTop, 0.04, t3, () => null, [tossSbTop], { now: now + 220 });
  assert.ok(tossSbTop.y === 30 && tossSbTop.vy > 70 && tossSbTop.jellyPop?.mode === 'recoil', 'tossing into sidebar top bounces back with recoil');

  const tossChatTop = physicsMod.createPetEntity('t-cht', 'dragon', 600, 36, { now });
  tossChatTop.state = physicsMod.STATES.TOSS_BALLISTIC; tossChatTop.vx = 0; tossChatTop.vy = -360;
  physicsMod.stepPet(tossChatTop, 0.04, t3, () => null, [tossChatTop], { now: now + 240 });
  assert.ok(tossChatTop.y < 30 && tossChatTop.vy < 0 && !tossChatTop.jellyPop, 'tossing into main chat top passes freely with zero bounce');

  const tossBot = physicsMod.createPetEntity('t-bot', 'whale', 600, winH - 12, { now });
  tossBot.state = physicsMod.STATES.TOSS_BALLISTIC; tossBot.vx = 20; tossBot.vy = 420;
  physicsMod.stepPet(tossBot, 0.04, t3, () => null, [tossBot], { now: now + 260 });
  assert.equal(tossBot.state, physicsMod.STATES.TOSS_BALLISTIC, 'high-speed toss onto bottom edge rebounds with recoil instead of dead-stopping');
  assert.ok(tossBot.vy < -60 && tossBot.jellyPop?.mode === 'recoil');

  // Gentle FALL_GLIDE onto floor still lands calmly without unwanted bouncing
  const gentleBot = physicsMod.createPetEntity('g-bot', 'whale', 600, winH - 8, { now });
  gentleBot.state = physicsMod.STATES.FALL_GLIDE; gentleBot.vx = 0; gentleBot.vy = 140;
  physicsMod.stepPet(gentleBot, 0.04, t3, () => null, [gentleBot], { now: now + 280 });
  assert.equal(gentleBot.state, physicsMod.STATES.IDLE, 'normal gentle fall onto floor still lands calmly');
});
