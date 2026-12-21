// Ch30 2D Text Platformer, Shimeji Wall Climbing & Natural Velocity-Aware Scroll Physics
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root && typeof root === 'object') root.__agPrismMascotRoamPhysics = api;
  if (typeof window !== 'undefined' && window && window !== root) window.__agPrismMascotRoamPhysics = api;
})(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  const { max, min, abs, round, random, sin, PI } = Math;
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

  const STATES = Object.freeze({
    IDLE: 'IDLE', WALK_LEDGE: 'WALK_LEDGE', JUMP_ARC: 'JUMP_ARC', FALL_GLIDE: 'FALL_GLIDE',
    CLIMB_WALL: 'CLIMB_WALL', SLEEP_ON_LINE: 'SLEEP_ON_LINE', WAKE_ON_SCROLL: 'WAKE_ON_SCROLL',
    DRAG: 'DRAG', TOSS_BALLISTIC: 'TOSS_BALLISTIC', RECALL_COMPOSER: 'RECALL_COMPOSER', SQUEEZE_DIVIDER: 'SQUEEZE_DIVIDER', WEDGE_GAP: 'WEDGE_GAP',
  });
  const ACTIVITY_PRESETS = Object.freeze({
    calm: { roamIntervalMs: [18000, 34000], sleepAfterMs: 14000, climbChance: 0.08, textHopChance: 0.56 },
    balanced: { roamIntervalMs: [11000, 22000], sleepAfterMs: 18000, climbChance: 0.1, textHopChance: 0.64 },
    lively: { roamIntervalMs: [5500, 11000], sleepAfterMs: 26000, climbChance: 0.18, textHopChance: 0.72 },
  });
  const MAX_SINGLE_HOP_DY = 66, MAX_SINGLE_HOP_DX = 135, COMPOSER_LAUNCH_DY = 230;
  function ledgeBoundsX(ledge, scale = 1) {
    if (!ledge) return { lo: 16, hi: 200 };
    const span = max(0, ledge.x2 - ledge.x1), pad = min(14 * clamp(scale, 0.55, 1.1), span * 0.34);
    const lo = ledge.x1 + pad;
    return { lo, hi: max(lo, ledge.x2 - pad) };
  }
  const clampOnLedge = (ledge, x, scale = 1) => { const { lo, hi } = ledgeBoundsX(ledge, scale); return clamp(x, lo, hi); };
  const horizGapToLedge = (x, ledge) => (x >= ledge.x1 && x <= ledge.x2 ? 0 : x < ledge.x1 ? ledge.x1 - x : x - ledge.x2);
  const randRange = (lo, hi) => lo + random() * max(0, hi - lo);

  function createPetEntity(id, kind, startX, startY, opts = {}) {
    const now = Number(opts.now) || Date.now();
    return {
      id,
      kind,
      state: STATES.IDLE,
      x: startX,
      y: startY,
      vx: 0,
      vy: 0,
      rot: 0,
      mirror: false,
      scale: 1,
      targetScale: 1,
      ledge: opts.ledge || null,
      wall: null,
      stackedOn: null,
      stackUntil: 0,
      climbDir: -1,
      climbUntil: 0,
      inViewport: false,
      scrollX: startX,
      scrollY: startY,
      pose: 'idle',
      sym: null,
      symUntil: 0,
      poseUntil: 0,
      // Jump arc data & multi-step route queue (max 1-2 lines per hop)
      jump: null,
      routeQueue: [],
      routePauseUntil: 0,
      // Walk target on current ledge
      walkTargetX: startX,
      // Scroll & offscreen grace state
      offscreenAt: 0,
      offscreenGraceMs: 2400,
      wakeScrollSpeed: 0,
      wakeUntil: 0,
      // Idle & scheduling
      stateChangedAt: now,
      lastActivityAt: now,
      nextDecisionAt: now + randRange(1800, 5200),
      // Drag & toss
      dragMoved: false,
      dragOffsetX: 0,
      dragOffsetY: 0,
      // Visual squash
      sqW: 0,
      sqH: 0,
      sqUntil: 0,
      recalled: false,
    };
  }

  function pickRestX(ledge, preferredX = null, scale = 1, maxDx = MAX_SINGLE_HOP_DX) {
    if (!ledge) return 200;
    const { lo, hi } = ledgeBoundsX(ledge, scale);
    if (Number.isFinite(preferredX)) {
      const lim = Number.isFinite(maxDx) && maxDx > 0 ? maxDx : MAX_SINGLE_HOP_DX;
      const base = clamp(preferredX, lo, hi);
      const minX = max(lo, preferredX - lim), maxX = min(hi, preferredX + lim);
      if (Array.isArray(ledge.restZones) && ledge.restZones.length) {
        let best = null, bestD = 64;
        for (let i = 0; i < ledge.restZones.length; i++) {
          const zx = ledge.restZones[i].x;
          if (zx < minX || zx > maxX) continue;
          const d = abs(zx - preferredX);
          if (d < bestD) { best = zx; bestD = d; }
        }
        if (best !== null) return clamp(best, lo, hi);
      }
      return clamp(base + randRange(-20, 20), minX <= maxX ? minX : lo, minX <= maxX ? maxX : hi);
    }
    if (Array.isArray(ledge.restZones) && ledge.restZones.length) {
      const pool = ledge.restZones.filter((z) => z.x >= lo - 1 && z.x <= hi + 1);
      if (pool.length) return clamp(pool[Math.floor(random() * pool.length)].x, lo, hi);
    }
    return randRange(lo, hi);
  }

  function startJumpToLedge(pet, targetLedge, targetX, now, opts = {}) {
    if (!pet || !targetLedge) return false;
    const targetScale = Number.isFinite(targetLedge.scale) ? targetLedge.scale : 1;
    const tx = Number.isFinite(targetX) ? clampOnLedge(targetLedge, targetX, targetScale) : pickRestX(targetLedge, pet.x, targetScale);
    const ty = targetLedge.y;
    const dx = tx - pet.x;
    if (!opts.recall && !opts.allowWide && abs(dx) > MAX_SINGLE_HOP_DX + 10) return false;
    const dy = ty - pet.y;
    const dist = Math.hypot(dx, dy);
    const chargeMs = Number.isFinite(opts.chargeMs) ? opts.chargeMs : (pet.ledge?.kind === 'composer' && dy <= -115 && !opts.recall ? 280 : 0);
    const dur = clamp(opts.durationMs || round(240 + dist * 0.72), 230, 560);
    const apex = clamp(max(opts.minApex || (chargeMs ? 34 : 0), abs(dy) * 0.34 + dist * 0.1 + 14), 14, 110);
    pet.state = opts.recall ? STATES.RECALL_COMPOSER : STATES.JUMP_ARC;
    pet.ledge = null; pet.wall = null; pet.stackedOn = null; pet.stackUntil = 0; pet.inViewport = false; pet.offscreenAt = 0;
    pet.mirror = dx < -4; pet.rot = 0; pet.targetScale = targetScale;
    pet.sqW = 1; pet.sqH = -1; pet.sqUntil = now + 90;
    pet.jump = {
      startAt: now, chargeMs, launched: !chargeMs, dur, x0: pet.x, y0: pet.y, x1: tx, y1: ty, apex, targetLedge,
      onLandPose: opts.onLandPose || null, onLandSym: opts.onLandSym || null, onLandDur: opts.onLandDur || 2400, recall: Boolean(opts.recall),
    };
    pet.pose = chargeMs ? 'idle' : 'spinHop'; pet.poseUntil = now + chargeMs + dur;
    if (chargeMs) { pet.sym = 'spark'; pet.symUntil = now + chargeMs + 140; }
    pet.stateChangedAt = pet.lastActivityAt = now;
    return true;
  }

  /**
   * Builds a stepping-stone route where EVERY hop crosses at most 1-2 lines (<= MAX_SINGLE_HOP_DY).
   * If target is far away, pet climbs/descends naturally line-by-line rather than teleporting across the page.
   */
  function navigateToLedge(pet, targetLedge, targetX, now, opts = {}) {
    if (!pet || !targetLedge) return false;
    pet.routeQueue = [];
    pet.routePauseUntil = 0;
    const curPane = pet.ledge?.paneId || pet.paneId || 'chat';
    const targetPane = targetLedge.paneId || (targetLedge.kind === 'composer' ? 'chat' : curPane);
    if (!opts.recall && curPane !== targetPane) return false;
    const clampedTx = clampOnLedge(targetLedge, targetX, targetLedge.scale || 1);
    const dyTotal = targetLedge.y - pet.y;
    const isFromComposerUp = pet.ledge && pet.ledge.kind === 'composer' && targetLedge.inViewport;

    // Directly reachable within 1-2 lines & cozy horizontal span (or charged first leap off composer onto bottom-most visible line)
    const dxOk = abs(clampedTx - pet.x) <= MAX_SINGLE_HOP_DX;
    if ((abs(dyTotal) <= MAX_SINGLE_HOP_DY && dxOk) || (isFromComposerUp && abs(dyTotal) <= COMPOSER_LAUNCH_DY && dxOk)) {
      return startJumpToLedge(pet, targetLedge, clampedTx, now, opts);
    }

    const pool = (opts.terrain && Array.isArray(opts.terrain.textLedges) ? opts.terrain.textLedges : []).filter((l) => l && l !== pet.ledge && (l.paneId || 'chat') === curPane);
    const steps = [];
    let curY = pet.y, curX = pet.x;
    const dir = dyTotal < 0 ? -1 : 1; // -1 = climbing up, +1 = hopping down

    for (let s = 0; s < 4; s++) {
      if (abs(targetLedge.y - curY) <= MAX_SINGLE_HOP_DY) break;
      const stepLimit = s === 0 && isFromComposerUp ? COMPOSER_LAUNCH_DY : MAX_SINGLE_HOP_DY;
      let best = null, bestScore = Infinity;
      for (let i = 0; i < pool.length; i++) {
        const cand = pool[i];
        const dStep = (cand.y - curY) * dir;
        if (dStep < 14 || dStep > stepLimit || (targetLedge.y - cand.y) * dir < -8) continue;
        const hGap = horizGapToLedge(curX, cand);
        if (hGap > MAX_SINGLE_HOP_DX) continue;
        const score = abs(stepLimit * 0.85 - dStep) + hGap * 0.4;
        if (score < bestScore) { bestScore = score; best = cand; }
      }
      if (!best) break;
      const stepX = clampOnLedge(best, clamp(pickRestX(best, curX, best.scale || 1, MAX_SINGLE_HOP_DX), curX - MAX_SINGLE_HOP_DX, curX + MAX_SINGLE_HOP_DX), best.scale || 1);
      if (abs(stepX - curX) > MAX_SINGLE_HOP_DX + 2) break;
      steps.push({ ledge: best, x: stepX });
      curY = best.y; curX = stepX;
    }

    const finalMaxDy = steps.length === 0 && isFromComposerUp ? COMPOSER_LAUNCH_DY : MAX_SINGLE_HOP_DY + 20;
    if (abs(targetLedge.y - curY) <= finalMaxDy && horizGapToLedge(curX, targetLedge) <= MAX_SINGLE_HOP_DX) {
      const fx = clampOnLedge(targetLedge, clamp(clampedTx, curX - MAX_SINGLE_HOP_DX, curX + MAX_SINGLE_HOP_DX), targetLedge.scale || 1);
      if (abs(fx - curX) <= MAX_SINGLE_HOP_DX + 2) {
        steps.push({ ledge: targetLedge, x: fx, onLandPose: opts.onLandPose, onLandSym: opts.onLandSym, onLandDur: opts.onLandDur, recall: opts.recall });
      }
    }
    if (!steps.length) {
      if (opts.recall) {
        pet.recalled = true;
        startGentleFall(pet, now, { vx: clamp((targetLedge.x1 + targetLedge.x2) * 0.5 - pet.x, -90, 90), vy: 36, pose: 'balance' });
        return true;
      }
      if (pet.ledge && abs(clampedTx - pet.x) > MAX_SINGLE_HOP_DX) {
        const walkX = clampOnLedge(pet.ledge, clampedTx, pet.scale);
        if (abs(walkX - pet.x) >= 16) {
          pet.state = STATES.WALK_LEDGE; pet.walkTargetX = walkX; pet.mirror = walkX < pet.x; pet.pose = 'walk'; pet.stateChangedAt = now;
          return true;
        }
      }
      return false;
    }
    if (!steps[steps.length - 1].onLandPose && opts.onLandPose) {
      const last = steps[steps.length - 1];
      last.onLandPose = opts.onLandPose; last.onLandSym = opts.onLandSym; last.onLandDur = opts.onLandDur;
    }

    const first = steps.shift();
    pet.routeQueue = steps;
    return startJumpToLedge(pet, first.ledge, first.x, now, {
      onLandPose: first.onLandPose, onLandSym: first.onLandSym, onLandDur: first.onLandDur, recall: first.recall,
    });
  }

  function startWallClimb(pet, wall, startY, now, opts = {}) {
    if (!pet || !wall) return false;
    const clampedY = clamp(Number.isFinite(startY) ? startY : pet.y, wall.y1 + 24, wall.y2 - 24);
    pet.state = STATES.CLIMB_WALL;
    pet.ledge = null;
    pet.wall = wall;
    pet.stackedOn = null;
    pet.stackUntil = 0;
    pet.inViewport = false;
    pet.offscreenAt = 0;
    pet.x = wall.side === 'left' ? wall.x + 14 : wall.x - 14;
    pet.y = clampedY;
    pet.targetScale = 0.88;
    pet.climbDir = opts.dir || (clampedY > (wall.y1 + wall.y2) * 0.5 ? -1 : 1);
    pet.climbUntil = now + randRange(2400, 5600);
    pet.mirror = wall.side === 'right';
    pet.rot = wall.side === 'left' ? 78 : -78;
    pet.pose = 'walk';
    pet.poseUntil = pet.climbUntil;
    pet.stateChangedAt = now;
    pet.lastActivityAt = now;
    return true;
  }

  function startGentleFall(pet, now, opts = {}) {
    if (!pet) return;
    const prevLedge = opts.ignoreLedge !== undefined ? opts.ignoreLedge : pet.ledge;
    pet.dropIgnoreLedge = prevLedge || null;
    pet.dropIgnoreY = prevLedge ? prevLedge.y : -9999;
    pet.state = STATES.FALL_GLIDE; pet.ledge = null; pet.wall = null; pet.stackedOn = null; pet.stackUntil = 0; pet.inViewport = false; pet.offscreenAt = 0;
    pet.vx = Number.isFinite(opts.vx) ? opts.vx : randRange(-26, 26);
    pet.vy = Number.isFinite(opts.vy) ? opts.vy : 28;
    pet.pose = opts.pose || 'balance'; pet.poseUntil = now + 2000;
    if (opts.sym) { pet.sym = opts.sym; pet.symUntil = now + 1500; }
    pet.stateChangedAt = now; pet.lastActivityAt = now;
  }

  function landPetOnLedge(pet, ledge, x, now, opts = {}) {
    pet.ledge = ledge; pet.wall = null; pet.jump = null; pet.dropIgnoreLedge = null; pet.dropIgnoreY = -9999;
    pet.vx = 0; pet.vy = 0; pet.rot = 0;
    const scale = Number.isFinite(ledge.scale) ? ledge.scale : 1;
    // STRICTLY keep pet feet inside actual rendered text/box bounds [x1 + pad, x2 - pad] & off solid habitat prop
    const stackMod = (typeof window !== 'undefined' && window.__agPrismMascotRoamStack) || globalThis.__agPrismMascotRoamStack;
    pet.x = clampOnLedge(ledge, x, scale);
    if (ledge.kind === 'composer' && stackMod?.avoidHabitatX) pet.x = stackMod.avoidHabitatX(pet.x, ledge, opts.terrain, scale);
    pet.y = ledge.y;
    const panesMod = (typeof window !== 'undefined' && window.__agPrismMascotRoamPanes) || globalThis.__agPrismMascotRoamPanes;
    pet.paneId = ledge.kind === 'floor' && panesMod?.paneIdAtX && opts.terrain?.panes?.length
      ? panesMod.paneIdAtX(opts.terrain.panes, pet.x)
      : (ledge.paneId || 'chat');
    pet.inViewport = Boolean(ledge.inViewport);
    pet.stackedOn = null; pet.stackUntil = 0;
    const sh = ledge.paneScrollEl || opts.terrain?.viewportEl;
    const sr = ledge.paneScrollRect || opts.terrain?.vpRect;
    if (pet.inViewport && sr && sh) {
      pet.scrollX = pet.x - sr.left + (Number(sh.scrollLeft) || 0);
      pet.scrollY = pet.y - sr.top + (Number(sh.scrollTop) || 0);
    }
    pet.targetScale = scale;
    pet.state = STATES.IDLE;
    pet.offscreenAt = 0;
    pet.sqW = 1; pet.sqH = -1; pet.sqUntil = now + 120;
    if (pet.recoilSettle) { pet.recoilSettle = 0; pet.recoilBounces = 0; pet.jellyPop = { startAt: now, dur: 380, axis: 'h', dir: -1, strength: 0.32, mode: 'recoil', cycles: 2.8 }; }
    pet.stateChangedAt = now;
    pet.lastActivityAt = now;
    if (opts.pose) {
      pet.pose = opts.pose;
      pet.poseUntil = now + (opts.dur || 2400);
    } else {
      pet.pose = 'idle';
      pet.poseUntil = 0;
    }
    if (opts.sym) {
      pet.sym = opts.sym;
      pet.symUntil = now + (opts.dur || 2000);
    }
    if (opts.recall) pet.recalled = true;
    if (Array.isArray(pet.routeQueue) && pet.routeQueue.length > 0) {
      pet.routePauseUntil = now + round(randRange(240, 420));
    }
  }

  /**
   * Zero-reflow velocity-aware scroll reaction for compositor-locked pets riding chat text lines.
   * Uses pure arithmetic from scrollTop (0 getBoundingClientRect() during scroll) so Chromium's GPU
   * compositor keeps pets 100% locked to text at native 120Hz.
   */
  function handleViewportScroll(pets, terrain, resolveAnchorPosition, deltaY, scrollVelPxPerSec, now, paneId = 'chat') {
    if (!Array.isArray(pets) || !terrain) return;
    const pane = Array.isArray(terrain.panes) ? terrain.panes.find((pn) => pn.id === paneId) : null;
    const vp = pane?.scrollRect || terrain.vpRect;
    const vpEl = pane?.scrollEl || terrain.viewportEl;
    if (!vp) return;
    const speed = abs(scrollVelPxPerSec || 0);
    const isFast = speed >= 220;

    for (let i = 0; i < pets.length; i++) {
      const pet = pets[i];
      if (!pet || !pet.ledge || !pet.ledge.inViewport) continue;
      if ((pet.paneId || pet.ledge.paneId || 'chat') !== paneId) continue;
      if (pet.state === STATES.DRAG || pet.state === STATES.JUMP_ARC || pet.state === STATES.TOSS_BALLISTIC || pet.state === STATES.SQUEEZE_DIVIDER) continue;

      if (vpEl && Number.isFinite(pet.scrollY)) {
        pet.y = pet.scrollY - (Number(vpEl.scrollTop) || 0) + vp.top;
      } else {
        const resolved = typeof resolveAnchorPosition === 'function' ? resolveAnchorPosition(pet.ledge) : null;
        pet.y = resolved && resolved.connected ? resolved.y : pet.y - deltaY;
      }

      const aboveTop = pet.y < vp.top + 12;
      const farAbove = pet.y < vp.top - 10;
      const belowBottom = pet.y > vp.bottom - 6;

      if (pet.state === STATES.SLEEP_ON_LINE && (abs(deltaY) >= 4 || speed >= 24)) {
        pet.state = STATES.WAKE_ON_SCROLL;
        pet.wakeScrollSpeed = speed;
        pet.wakeUntil = now + (isFast ? 320 : 620);
        pet.pose = isFast ? 'wow' : 'yawn';
        pet.poseUntil = pet.wakeUntil;
        pet.sym = isFast ? 'bang' : 'q';
        pet.symUntil = now + 1100;
        pet.stateChangedAt = pet.lastActivityAt = now;
        continue;
      }

      // Only detach into gentle glide when fast scroll actually pushes the pet to/past the viewport edge
      if (isFast && (aboveTop || belowBottom)) {
        pet.y = clamp(pet.y, vp.top + 18, vp.bottom - 18);
        startGentleFall(pet, now, { vx: randRange(-38, 38), vy: deltaY > 0 ? 18 : -16, pose: 'wow', sym: 'sweat' });
        continue;
      }

      if (farAbove || belowBottom) {
        if (!pet.offscreenAt) { pet.offscreenAt = now; pet.offscreenGraceMs = randRange(1600, 3200); }
      } else {
        pet.offscreenAt = 0;
        if (aboveTop && pet.state !== STATES.WAKE_ON_SCROLL && random() < 0.22) {
          const lower = pickLowerVisibleLedge(terrain, vp.top + 56, vp.bottom - 24, pet.x, pet.ledge?.paneId || pet.paneId || 'chat');
          if (lower) startJumpToLedge(pet, lower, pickRestX(lower, pet.x, lower.scale || 1, MAX_SINGLE_HOP_DX), now);
        }
      }
    }
  }

  function pickLowerVisibleLedge(terrain, minY, maxY, refX = null, paneId = 'chat') {
    if (!terrain || !Array.isArray(terrain.textLedges)) return null;
    const cands = terrain.textLedges.filter((l) => (l.paneId || 'chat') === paneId && l.y >= minY && l.y <= maxY && (!Number.isFinite(refX) || horizGapToLedge(refX, l) <= MAX_SINGLE_HOP_DX));
    if (cands.length) return cands[Math.floor(random() * min(4, cands.length))];
    const comp = terrain.composerLedge;
    if (paneId === 'chat' && comp && (!Number.isFinite(refX) || horizGapToLedge(refX, comp) <= MAX_SINGLE_HOP_DX)) return comp;
    return null;
  }

  function findDropTarget(terrain, x, y, preferText = true) {
    if (!terrain || !Array.isArray(terrain.ledges)) return null;
    let best = null, bestScore = Infinity;
    for (let i = 0; i < terrain.ledges.length; i++) {
      const l = terrain.ledges[i];
      if (!l || x < l.x1 - 14 || x > l.x2 + 14) continue;
      const dy = l.y - y;
      if (dy < -24) continue;
      const bias = l.kind === 'floor' ? 60 : preferText && l.kind !== 'composer' ? 0 : 18;
      const score = abs(dy) + bias;
      if (score < bestScore) { bestScore = score; best = l; }
    }
    return best || terrain.composerLedge || terrain.floorLedge || null;
  }

  function findNearWall(terrain, x, y, maxDist = 26) {
    if (!terrain || !Array.isArray(terrain.walls)) return null;
    for (let i = 0; i < terrain.walls.length; i++) {
      const w = terrain.walls[i];
      if (abs(x - w.x) <= maxDist && y >= w.y1 && y <= w.y2) return w;
    }
    return null;
  }

  function chooseAutonomousAction(pet, allPets, terrain, activityKey, now) {
    if (!terrain || pet.recalled) return;
    const preset = ACTIVITY_PRESETS[activityKey] || ACTIVITY_PRESETS.balanced;

    // Sleep on current line if quiet for a while (slightly more eager in sparse quiet spots, less eager in crowded clusters)
    const evMod = (typeof window !== 'undefined' && window.__agPrismMascotRoamEvents) || globalThis.__agPrismMascotRoamEvents;
    const actsMod = (typeof window !== 'undefined' && window.__agPrismMascotRoamActs) || globalThis.__agPrismMascotRoamActs;
    const mediaMod = (typeof window !== 'undefined' && window.__agPrismMascotRoamMedia) || globalThis.__agPrismMascotRoamMedia;
    if (mediaMod?.tryAutonomousImageAction?.(pet, terrain, { STATES, startJumpToLedge }, actsMod, now)) return;
    const density = evMod?.measureLocalDensity ? evMod.measureLocalDensity(pet.x, pet.y, pet, allPets, terrain) : { textDensity: 2, petCrowd: 0 };
    const quietSpot = density.textDensity <= 2 && density.petCrowd === 0;
    const sb = actsMod?.getSleepBias ? actsMod.getSleepBias(pet, now) : { waitMul: 1, probBonus: 0 };
    const sleepWait = (quietSpot ? preset.sleepAfterMs * 0.72 : preset.sleepAfterMs) * sb.waitMul;
    const rawSleepProb = min(0.82, (quietSpot ? 0.60 : (density.textDensity >= 5 || density.petCrowd >= 2) ? 0.22 : 0.42) + sb.probBonus);
    const sleepProb = pet.ledge?.kind === 'composer' ? rawSleepProb * 0.65 : rawSleepProb;
    if (pet.state === STATES.IDLE && pet.ledge && now - pet.lastActivityAt > sleepWait && random() < sleepProb) {
      pet.state = STATES.SLEEP_ON_LINE; pet.pose = 'sleep'; pet.poseUntil = 0; pet.sym = null; pet.symUntil = 0; pet.stateChangedAt = now;
      pet.nextDecisionAt = now + randRange(quietSpot ? 12000 : 9000, quietSpot ? 22000 : 18000);
      return;
    }
    if (actsMod?.trySignatureIdleAct?.(pet, allPets, terrain, now, { activity: activityKey })) {
      pet.nextDecisionAt = now + randRange(preset.roamIntervalMs[0], preset.roamIntervalMs[1]); return;
    }

    const isSpotTaken = (l, cx) => allPets.some((o) => o !== pet && o.ledge && abs(o.y - l.y) < 18 && abs(o.x - cx) < 34);
    const occupiedYs = allPets.filter((o) => o !== pet && o.ledge).map((o) => o.y);
    const isCrowded = (l) => occupiedYs.some((oy) => abs(oy - l.y) < 32);
    const sleepy = now - pet.lastActivityAt > preset.sleepAfterMs * 0.62;

    const roll = random();
    // 1) Cozy short stroll strictly along current ledge (subtly biased away from crowded left zones)
    if (pet.ledge && roll < 0.44 && pet.ledge.x2 - pet.ledge.x1 > 56) {
      const candX = evMod?.pickStrollTargetX
        ? evMod.pickStrollTargetX(pet, pet.ledge, allPets, terrain, ledgeBoundsX)
        : (() => { const { lo, hi } = ledgeBoundsX(pet.ledge, pet.scale); const step = randRange(24, min(72, hi - lo)); return clamp(pet.x + (random() < 0.5 ? -step : step), lo, hi); })();
      if (abs(candX - pet.x) >= 16 && !isSpotTaken(pet.ledge, candX)) {
        pet.state = STATES.WALK_LEDGE; pet.walkTargetX = candX; pet.mirror = candX < pet.x;
        pet.pose = 'walk'; pet.poseUntil = 0; pet.stateChangedAt = now;
        pet.nextDecisionAt = now + randRange(preset.roamIntervalMs[0], preset.roamIntervalMs[1]);
        return;
      }
    }

    // 2) Shimeji wall climb ONLY when already close to a window edge or sidebar sash (<= 120px)
    if (roll < 0.44 + preset.climbChance && terrain.walls.length) {
      const nearWalls = terrain.walls.filter((w) => abs(w.x - pet.x) <= 120);
      if (nearWalls.length) {
        const wall = nearWalls[Math.floor(random() * nearWalls.length)];
        const jumpX = wall.side === 'left' ? wall.x + 14 : wall.x - 14;
        const jumpY = clamp(pet.y + randRange(-42, 42), wall.y1 + 32, wall.y2 - 32);
        const pseudoLedge = { id: wall.id, kind: 'wall', inViewport: false, x1: jumpX - 4, x2: jumpX + 4, y: jumpY, scale: 0.88, _attachWall: wall };
        startJumpToLedge(pet, pseudoLedge, jumpX, now);
        pet.nextDecisionAt = now + randRange(preset.roamIntervalMs[0], preset.roamIntervalMs[1]);
        return;
      }
    }

    // 2.5) Cross-pane jelly-squeeze exploration (1C adaptive across narrow/medium/wide screens)
    const panesMod = (typeof window !== 'undefined' && window.__agPrismMascotRoamPanes) || globalThis.__agPrismMascotRoamPanes;
    if (panesMod?.tryCrossPaneSqueeze?.(pet, terrain, { pickRestX, landPetOnLedge, startGentleFall, startJumpToLedge, ledgeBoundsX, STATES }, now)) { pet.nextDecisionAt = now + randRange(preset.roamIntervalMs[0], preset.roamIntervalMs[1]); return; }

    // 3) Hop STRICTLY 1-2 lines vertically & <= MAX_SINGLE_HOP_DX horizontally (composer first-leap allows charged 230px launch!)
    if (terrain.textLedges.length && random() < preset.textHopChance) {
      const curPane = pet.ledge?.kind === 'floor' ? (panesMod?.paneIdAtX?.(terrain.panes, pet.x) || pet.paneId || 'chat') : (pet.ledge?.paneId || pet.paneId || 'chat');
      const maxDy = pet.ledge && pet.ledge.kind === 'composer' ? COMPOSER_LAUNCH_DY : MAX_SINGLE_HOP_DY;
      const nearby = terrain.textLedges.filter((l) => l !== pet.ledge && (l.paneId || 'chat') === curPane && abs(l.y - pet.y) <= maxDy && abs(l.y - pet.y) >= 10 && horizGapToLedge(pet.x, l) <= MAX_SINGLE_HOP_DX);
      const free = nearby.filter((l) => !isCrowded(l));
      const pool = free.length ? free : nearby;
      if (pool.length) {
        const pick = evMod?.pickWeightedNearbyLedge
          ? evMod.pickWeightedNearbyLedge(pet, allPets, terrain, pool, sleepy, MAX_SINGLE_HOP_DX, ledgeBoundsX)
          : (() => { const chosen = pool[Math.floor(random() * pool.length)]; return { ledge: chosen, destX: pickRestX(chosen, pet.x, chosen.scale || 1, MAX_SINGLE_HOP_DX) }; })();
        if (pick?.ledge && abs(pick.destX - pet.x) <= MAX_SINGLE_HOP_DX + 2 && !isSpotTaken(pick.ledge, pick.destX)) {
          startJumpToLedge(pet, pick.ledge, pick.destX, now);
          pet.nextDecisionAt = now + randRange(preset.roamIntervalMs[0], preset.roamIntervalMs[1]);
          return;
        }
      }
    }

    // 4) If near bottom of chat, calmly hop down to composer within MAX_SINGLE_HOP_DX
    if (terrain.composerLedge && pet.ledge !== terrain.composerLedge && abs(terrain.composerLedge.y - pet.y) <= 200 && horizGapToLedge(pet.x, terrain.composerLedge) <= MAX_SINGLE_HOP_DX) {
      startJumpToLedge(pet, terrain.composerLedge, pickRestX(terrain.composerLedge, pet.x, 1, MAX_SINGLE_HOP_DX), now);
    }
    pet.nextDecisionAt = now + randRange(preset.roamIntervalMs[0], preset.roamIntervalMs[1]);
  }

  function stepPet(pet, dtSec, terrain, resolveAnchorPosition, allPets, opts = {}) {
    const now = Number(opts.now) || Date.now();
    const dt = clamp(dtSec, 0.004, 0.06);
    const activityKey = opts.activity || 'balanced';

    // Smooth dynamic typography-aware scale interpolation
    pet.scale += (pet.targetScale - pet.scale) * min(1, dt * 10);
    if (abs(pet.targetScale - pet.scale) < 0.005) pet.scale = pet.targetScale;

    if (pet.sqUntil && now >= pet.sqUntil) { pet.sqW = 0; pet.sqH = 0; pet.sqUntil = 0; }
    if (pet.symUntil && now >= pet.symUntil) { pet.sym = null; pet.symUntil = 0; }
    if (pet.poseUntil && now >= pet.poseUntil && pet.state === STATES.IDLE) { pet.pose = 'idle'; pet.poseUntil = 0; pet.rot = 0; }

    // Universal ground-support invariant: IDLE / SLEEP_ON_LINE / WALK_LEDGE pets MUST stand on live solid ground!
    if ((pet.state === STATES.IDLE || pet.state === STATES.SLEEP_ON_LINE || pet.state === STATES.WALK_LEDGE) && !pet.stackedOn && !pet.imagePhoto && !pet.imageSwim) {
      if (!pet.ledge) { pet.routeQueue = []; startGentleFall(pet, now, { vx: 0, vy: 26, pose: 'balance' }); return; }
      const paneRect = pet.ledge.paneScrollRect || terrain?.vpRect;
      if (pet.ledge.inViewport && (!paneRect || paneRect.width < 80 || paneRect.height < 60)) {
        pet.routeQueue = []; startGentleFall(pet, now, { vx: 0, vy: 26, pose: 'balance' }); return;
      }
      if (pet.ledge.anchorEl) {
        const res = resolveAnchorPosition(pet.ledge);
        if (!res || !res.connected) { pet.routeQueue = []; startGentleFall(pet, now, { vx: 0, vy: 26, pose: 'balance' }); return; }
        pet.y = res.y; pet.ledge.y = res.y; pet.ledge.x1 = res.x1; pet.ledge.x2 = res.x2;
        const lPane = Array.isArray(terrain?.panes) ? terrain.panes.find((pn) => pn && pn.id === (pet.ledge.paneId || 'chat')) : null;
        const outsidePane = Boolean(lPane?.rect && (pet.x < lPane.rect.left - 4 || pet.x > lPane.rect.right + 4));
        const outsideLedge = pet.x < res.x1 - 4 || pet.x > res.x2 + 4;
        if (outsidePane || (outsideLedge && (pet.state === STATES.IDLE || pet.state === STATES.SLEEP_ON_LINE))) {
          pet.routeQueue = []; startGentleFall(pet, now, { vx: 0, vy: 26, pose: 'balance' }); return;
        }
        pet.x = clampOnLedge(pet.ledge, pet.x, pet.scale);
        const sh = pet.ledge.paneScrollEl || terrain?.viewportEl;
        const sr = pet.ledge.paneScrollRect || terrain?.vpRect;
        if (pet.inViewport && sr && sh) {
          pet.scrollX = pet.x - sr.left + (Number(sh.scrollLeft) || 0);
          pet.scrollY = pet.y - sr.top + (Number(sh.scrollTop) || 0);
        }
      } else if (pet.ledge.kind === 'floor' && terrain?.winH && abs(pet.y - (terrain.winH - 4)) > 6) {
        pet.routeQueue = []; startGentleFall(pet, now, { vx: 0, vy: 26, pose: 'balance' }); return;
      }
    }

    // Organic offscreen re-entry after brief grace period
    if (pet.offscreenAt && now - pet.offscreenAt >= pet.offscreenGraceMs) {
      pet.offscreenAt = 0;
      const vp = terrain?.vpRect;
      if (vp) {
        pet.x = clamp(pet.x, vp.left + 32, vp.right - 32);
        pet.y = vp.top + 14;
      }
      startGentleFall(pet, now, { vx: randRange(-24, 24), vy: 22, pose: 'balance' });
      return;
    }

    if (pet.state === STATES.DRAG) { pet.pose = 'dangle'; return; }
    if (pet.state === STATES.SQUEEZE_DIVIDER) {
      const panesMod = (typeof window !== 'undefined' && window.__agPrismMascotRoamPanes) || globalThis.__agPrismMascotRoamPanes;
      if (panesMod?.stepDividerSqueeze) panesMod.stepDividerSqueeze(pet, now, { STATES, landPetOnLedge, startGentleFall }, terrain);
      else pet.state = STATES.IDLE;
      return;
    }
    if (pet.state === STATES.WEDGE_GAP) {
      const stackMod = (typeof window !== 'undefined' && window.__agPrismMascotRoamStack) || globalThis.__agPrismMascotRoamStack;
      if (stackMod?.stepGapWedge) stackMod.stepGapWedge(pet, now, { STATES, ledgeBoundsX, startJumpToLedge }, terrain);
      else pet.state = STATES.IDLE;
      return;
    }

    if (pet.state === STATES.WAKE_ON_SCROLL) {
      if (now >= pet.wakeUntil) {
        if (pet.wakeScrollSpeed >= 180) {
          startGentleFall(pet, now, { vx: randRange(-30, 30), vy: 24, pose: 'balance', sym: 'sweat' });
        } else {
          const vp = terrain?.vpRect, curP = pet.ledge?.paneId || pet.paneId || 'chat';
          const lower = vp ? pickLowerVisibleLedge(terrain, vp.top + 48, vp.bottom - 20, pet.x, curP) : null;
          if (lower && lower !== pet.ledge) {
            startJumpToLedge(pet, lower, pickRestX(lower, pet.x, lower.scale || 1, MAX_SINGLE_HOP_DX), now);
          } else {
            pet.state = STATES.IDLE;
            pet.pose = 'idle';
          }
        }
      }
      return;
    }

    if (pet.state === STATES.JUMP_ARC || pet.state === STATES.RECALL_COMPOSER) {
      const j = pet.jump;
      if (!j) { pet.state = STATES.IDLE; return; }
      // Keep moving/shrinking anchored target fresh (both viewport text and non-viewport composer/cards)
      if (j.targetLedge && j.targetLedge.anchorEl) {
        const res = resolveAnchorPosition(j.targetLedge);
        if (!res || !res.connected) { pet.jump = null; pet.routeQueue = []; startGentleFall(pet, now, { vx: 0, vy: 26, pose: 'balance' }); return; }
        j.y1 = res.y; j.targetLedge.y = res.y; j.targetLedge.x1 = res.x1; j.targetLedge.x2 = res.x2;
        j.x1 = clampOnLedge(j.targetLedge, j.x1, j.targetLedge.scale || 1);
      }
      const elapsed = now - j.startAt;
      if (j.chargeMs > 0 && elapsed < j.chargeMs) {
        const cp = clamp(elapsed / j.chargeMs, 0, 1);
        pet.x = j.x0 + sin(cp * PI * 6) * 1.4; pet.y = j.y0;
        pet.jellySx = 1 + 0.30 * cp; pet.jellySy = 1 - 0.34 * cp; pet.rot = 0;
        return;
      }
      if (!j.launched) { j.launched = true; pet.jellySx = 1; pet.jellySy = 1; pet.sqW = -1; pet.sqH = 1; pet.sqUntil = now + 110; pet.pose = 'spinHop'; }
      const t = clamp((elapsed - (j.chargeMs || 0)) / j.dur, 0, 1);
      const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      pet.x = j.x0 + (j.x1 - j.x0) * ease;
      const baseY = j.y0 + (j.y1 - j.y0) * ease;
      pet.y = baseY - sin(t * PI) * j.apex;
      pet.rot = (j.x1 >= j.x0 ? 1 : -1) * sin(t * PI) * 10;
      if (t >= 1) {
        if (j.targetLedge && j.targetLedge._attachWall) {
          startWallClimb(pet, j.targetLedge._attachWall, j.y1, now, pet.recallWallPlan?.dir ? { dir: pet.recallWallPlan.dir } : undefined);
        } else {
          landPetOnLedge(pet, j.targetLedge, j.x1, now, {
            pose: j.onLandPose,
            sym: j.onLandSym,
            dur: j.onLandDur,
            recall: j.recall,
            terrain,
          });
        }
      }
      return;
    }

    if (pet.state === STATES.FALL_GLIDE || pet.state === STATES.TOSS_BALLISTIC) {
      const isGlide = pet.state === STATES.FALL_GLIDE;
      const gravity = isGlide ? (pet.recalled ? 440 : 260) : 980;
      const maxVy = isGlide ? (pet.recalled ? 245 : 145) : 780;
      pet.vy = min(maxVy, pet.vy + gravity * dt);
      pet.vx *= isGlide ? Math.pow(0.92, dt * 60) : Math.pow(0.985, dt * 60);
      const prevY = pet.y;
      pet.x += pet.vx * dt;
      pet.y += pet.vy * dt;
      pet.rot = isGlide ? sin(now / 150) * 8 : clamp(pet.vx * 0.04, -22, 22);

      // Bounce off window horizontal edges or cling to wall when falling gently
      if (terrain) {
        const actsMod = (typeof window !== 'undefined' && window.__agPrismMascotRoamActs) || globalThis.__agPrismMascotRoamActs;
        if (pet.x < 16) { if (abs(pet.vx) >= 480) actsMod?.triggerImpactDizzy?.(pet, abs(pet.vx), now); pet.x = 16; pet.vx = abs(pet.vx) * 0.55; }
        else if (pet.x > terrain.winW - 16) { if (abs(pet.vx) >= 480) actsMod?.triggerImpactDizzy?.(pet, abs(pet.vx), now); pet.x = terrain.winW - 16; pet.vx = -abs(pet.vx) * 0.55; }

        const evMod = (typeof window !== 'undefined' && window.__agPrismMascotRoamEvents) || globalThis.__agPrismMascotRoamEvents;
        const hitVy = pet.vy;
        if (pet.vy > 0) {
          if (pet.inImageFrameId) {
            const mMod = (typeof window !== 'undefined' && window.__agPrismMascotRoamMedia) || globalThis.__agPrismMascotRoamMedia;
            const imgF = mMod?.findImageFrameById?.(terrain, pet.inImageFrameId)?.floorLedge;
            if (imgF && pet.x >= imgF.x1 - 6 && pet.x <= imgF.x2 + 6 && prevY <= imgF.y + 4 && pet.y >= imgF.y - 2) {
              landPetOnLedge(pet, imgF, pet.x, now, { terrain }); return;
            }
          }
          for (let i = 0; i < terrain.ledges.length; i++) {
            const l = terrain.ledges[i];
            if (!l || l === pet.dropIgnoreLedge || (pet.dropIgnoreLedge && abs(l.y - pet.dropIgnoreY) <= 4 && prevY <= pet.dropIgnoreY + 6)) continue;
            if (prevY <= l.y + 4 && pet.y >= l.y - 2) {
              if (l.anchorEl) {
                const lr = resolveAnchorPosition(l);
                if (!lr || !lr.connected) continue;
                l.x1 = lr.x1; l.x2 = lr.x2; l.y = lr.y;
              }
              if (pet.x < l.x1 - 4 || pet.x > l.x2 + 4 || prevY > l.y + 2 || pet.y < l.y - 1) continue;
              if (pet.recoilBounces > 0 && evMod?.handleRecoilBounce?.(pet, l.y, now)) return;
              landPetOnLedge(pet, l, pet.x, now, { terrain });
              if (!isGlide) actsMod?.triggerImpactDizzy?.(pet, hitVy, now);
              return;
            }
          }
        }
        if (pet.y >= terrain.winH - 4) {
          if (pet.recoilBounces > 0 && evMod?.handleRecoilBounce?.(pet, terrain.winH - 4, now)) return;
          const comp = terrain.composerLedge;
          const overComp = Boolean(comp && pet.x >= comp.x1 - 8 && pet.x <= comp.x2 + 8);
          const fallback = overComp ? comp : (terrain.floorLedge || comp);
          const fx = overComp ? clampOnLedge(comp, pet.x, pet.scale) : clamp(pet.x, 18, terrain.winW - 18);
          landPetOnLedge(pet, fallback, fx, now, { terrain });
          if (!isGlide) actsMod?.triggerImpactDizzy?.(pet, hitVy, now);
        }
      }
      return;
    }

    if (pet.state === STATES.CLIMB_WALL) {
      const wall = pet.wall;
      if (!wall) { startGentleFall(pet, now); return; }
      const climbSpeed = pet.recalled ? (pet.climbDir > 0 ? 180 : 145) : 42;
      pet.y += pet.climbDir * climbSpeed * dt;
      pet.pose = 'walk';
      if (pet.y <= wall.y1 + 24) { pet.y = wall.y1 + 24; pet.climbDir = 1; }
      if (pet.y >= wall.y2 - 24) { pet.y = wall.y2 - 24; pet.climbDir = -1; }
      if (now >= pet.climbUntil) {
        const target = pickLowerVisibleLedge(terrain, max(60, pet.y - 120), min(terrain.winH - 40, pet.y + 180), pet.x, pet.paneId || 'chat');
        if (target && startJumpToLedge(pet, target, pickRestX(target, pet.x, target.scale || 1, MAX_SINGLE_HOP_DX), now)) return;
        startGentleFall(pet, now);
      }
      return;
    }

    if (pet.state === STATES.WALK_LEDGE) {
      const ledge = pet.ledge;
      if (!ledge) { pet.state = STATES.IDLE; return; }
      const isRecWalk = Boolean(pet.recalled && Number.isFinite(pet.recallTargetX));
      const speed = (isRecWalk ? 285 : 36) * clamp(pet.scale, isRecWalk ? 0.85 : 0.65, 1.08);
      const clampedTarget = clampOnLedge(ledge, pet.walkTargetX, pet.scale);
      const dx = clampedTarget - pet.x;
      if (abs(dx) <= speed * dt + 2) {
        pet.x = clampedTarget;
        pet.state = STATES.IDLE;
        pet.pose = 'idle';
        pet.stateChangedAt = now;
      } else {
        const dir = dx > 0 ? 1 : -1;
        pet.x = clampOnLedge(ledge, pet.x + dir * speed * dt, pet.scale);
        pet.mirror = dir < 0;
        pet.pose = 'walk';
      }
      if (pet.inViewport) {
        const sh = pet.ledge?.paneScrollEl || terrain?.viewportEl;
        const sr = pet.ledge?.paneScrollRect || terrain?.vpRect;
        if (sh && sr) { pet.scrollX = pet.x - sr.left + (Number(sh.scrollLeft) || 0); pet.scrollY = pet.y - sr.top + (Number(sh.scrollTop) || 0); }
      }
      return;
    }

    // Advance multi-step route queue one 1-2 line hop at a time (re-validating pane & horizontal cap)
    if (pet.state === STATES.IDLE && Array.isArray(pet.routeQueue) && pet.routeQueue.length > 0 && now >= pet.routePauseUntil) {
      const nextStep = pet.routeQueue.shift();
      const curP = pet.ledge?.paneId || pet.paneId || 'chat', np = nextStep?.ledge?.paneId || 'chat';
      if (nextStep && nextStep.ledge && (nextStep.recall || (curP === np && abs(nextStep.x - pet.x) <= MAX_SINGLE_HOP_DX + 10))) {
        startJumpToLedge(pet, nextStep.ledge, nextStep.x, now, {
          onLandPose: nextStep.onLandPose, onLandSym: nextStep.onLandSym, onLandDur: nextStep.onLandDur, recall: nextStep.recall,
        });
        return;
      }
      pet.routeQueue = [];
    }

    // Autonomous decision tick for IDLE / SLEEP_ON_LINE
    if (!pet.recalled && !pet.crossPlan && !pet.viewDocked && !opts.paused && now >= pet.nextDecisionAt) {
      if (pet.state === STATES.SLEEP_ON_LINE) {
        pet.state = STATES.IDLE;
        const spoutWake = pet.kind === 'whale' && random() < 0.45;
        pet.pose = spoutWake ? 'whaleSpout' : 'yawn'; pet.poseUntil = now + (spoutWake ? 1600 : 1100);
        pet.sym = spoutWake ? 'spark' : 'tilde'; pet.symUntil = now + (spoutWake ? 1500 : 900);
        pet.lastActivityAt = now;
        pet.nextDecisionAt = now + randRange(3500, 7500);
      } else if (pet.state === STATES.IDLE && (!pet.poseUntil || now >= pet.poseUntil) && !(pet.sulkUntil > now) && !(pet.dizzyUntil > now) && !pet.deepThink) {
        chooseAutonomousAction(pet, allPets, terrain, activityKey, now);
      }
    }
  }

  function releaseDrag(pet, vx, vy, terrain, now) {
    if (!pet) return;
    const speed = Math.hypot(vx, vy);
    if (speed < 220) {
      const drop = findDropTarget(terrain, pet.x, pet.y, true);
      // Only seat immediately when feet are already touching the surface (<= 3px);
      // releasing at ANY height above a ledge or edge always plays a real gravity fall!
      if (drop && drop.kind !== 'floor' && abs(drop.y - pet.y) <= 3 && pet.x >= drop.x1 - 4 && pet.x <= drop.x2 + 4) {
        landPetOnLedge(pet, drop, pet.x, now, { terrain });
        return;
      }
      const nearWall = findNearWall(terrain, pet.x, pet.y, 14);
      if (nearWall && (nearWall.id === 'wall-left' || nearWall.id === 'wall-right')) {
        startWallClimb(pet, nearWall, pet.y, now);
        return;
      }
      startGentleFall(pet, now, { vx: vx * 0.25, vy: 24, pose: 'balance' });
      return;
    }
    pet.state = STATES.TOSS_BALLISTIC;
    pet.ledge = null;
    pet.wall = null;
    pet.inViewport = false;
    pet.vx = clamp(vx, -560, 560);
    pet.vy = clamp(vy, -620, 420);
    pet.pose = 'dangle';
    pet.sym = 'bang';
    pet.symUntil = now + 900;
    pet.stateChangedAt = now;
    pet.lastActivityAt = now;
  }

  return {
    STATES,
    ACTIVITY_PRESETS,
    MAX_SINGLE_HOP_DY,
    MAX_SINGLE_HOP_DX,
    ledgeBoundsX,
    clampOnLedge,
    createPetEntity,
    pickRestX,
    startJumpToLedge,
    navigateToLedge,
    startWallClimb,
    startGentleFall,
    landPetOnLedge,
    handleViewportScroll,
    findDropTarget,
    findNearWall,
    stepPet,
    releaseDrag,
  };
});
