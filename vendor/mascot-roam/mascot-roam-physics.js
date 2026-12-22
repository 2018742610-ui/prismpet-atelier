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
  const getMod = (k) => (typeof window !== 'undefined' && window[k]) || globalThis[k];
  const syncScroll = (pet, l, t) => {
    const sh = l?.paneScrollEl || t?.viewportEl, sr = l?.paneScrollRect || t?.vpRect;
    if (pet.inViewport && sr && sh) { pet.scrollX = pet.x - sr.left + (Number(sh.scrollLeft) || 0); pet.scrollY = pet.y - sr.top + (Number(sh.scrollTop) || 0); }
  };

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
      id, kind, state: STATES.IDLE, x: startX, y: startY, vx: 0, vy: 0, rot: 0, mirror: false,
      scale: 1, targetScale: 1, ledge: opts.ledge || null, wall: null, stackedOn: null, stackUntil: 0,
      climbDir: -1, climbUntil: 0, inViewport: false, scrollX: startX, scrollY: startY,
      pose: 'idle', sym: null, symUntil: 0, poseUntil: 0, jump: null, routeQueue: [], routePauseUntil: 0,
      walkTargetX: startX, offscreenAt: 0, offscreenGraceMs: 2400, wakeScrollSpeed: 0, wakeUntil: 0,
      stateChangedAt: now, lastActivityAt: now, nextDecisionAt: now + randRange(1800, 5200),
      dragMoved: false, dragOffsetX: 0, dragOffsetY: 0, sqW: 0, sqH: 0, sqUntil: 0, recalled: false,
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
    const ty = targetLedge.y, dx = tx - pet.x;
    if (!opts.recall && !opts.allowWide && abs(dx) > MAX_SINGLE_HOP_DX + 10) return false;
    const dy = ty - pet.y, dist = Math.hypot(dx, dy), mantle = Boolean(opts.mantle), rot0 = mantle ? (pet.rot || 0) : 0;
    const chargeMs = Number.isFinite(opts.chargeMs) ? opts.chargeMs : (pet.ledge?.kind === 'composer' && dy <= -115 && !opts.recall ? 280 : 0);
    const dur = mantle ? clamp(opts.durationMs || 185, 140, 260) : clamp(opts.durationMs || round(240 + dist * 0.72), 230, 560);
    const apex = mantle ? clamp(opts.minApex || 7, 4, 12) : clamp(max(opts.minApex || (chargeMs ? 34 : 0), abs(dy) * 0.34 + dist * 0.1 + 14), 14, 110);
    pet.state = opts.recall ? STATES.RECALL_COMPOSER : STATES.JUMP_ARC;
    pet.ledge = null; pet.wall = null; pet.stackedOn = null; pet.stackUntil = 0; pet.inViewport = false; pet.offscreenAt = 0;
    pet.mirror = dx < -4; pet.rot = rot0; pet.targetScale = targetScale;
    pet.sqW = 1; pet.sqH = -1; pet.sqUntil = now + 90;
    pet.jump = {
      startAt: now, chargeMs, launched: !chargeMs, dur, x0: pet.x, y0: pet.y, x1: tx, y1: ty, apex, targetLedge, mantle, rot0,
      onLandPose: opts.onLandPose || null, onLandSym: opts.onLandSym || null, onLandDur: opts.onLandDur || 2400, recall: Boolean(opts.recall), wallKick: opts.wallKick || null,
    };
    pet.pose = chargeMs ? 'idle' : (mantle ? 'walk' : 'spinHop'); pet.poseUntil = now + chargeMs + dur;
    if (chargeMs) { pet.sym = 'spark'; pet.symUntil = now + chargeMs + 140; }
    pet.stateChangedAt = pet.lastActivityAt = now;
    return true;
  }

  function finishComposerWallClimb(pet, terrain, now, opts = {}) {
    const c = terrain?.composerLedge;
    if (!pet || !c) return false;
    const rec = Boolean(opts.recall), fromRight = Boolean(opts.fromRight), isComp = Boolean(pet.wall?.compClimb), hasCandle = Boolean(fromRight && terrain.habitatRect);
    const ready = opts.isDownSlide ? pet.y >= c.y - (hasCandle ? 24 : 18) : (isComp ? pet.y <= c.y + 10 : pet.y <= c.y - (hasCandle ? 18 : 12));
    if (!ready) return false;
    if (rec) { pet.recallWallPlan = null; pet.recallGapTries = 0; }
    const sm = hasCandle ? getMod('__agPrismMascotRoamStack') : null;
    const mantle = isComp && !hasCandle;
    const lx = hasCandle ? (sm?.avoidHabitatX ? sm.avoidHabitatX(c.x2 - 28, c, terrain, pet.scale) : c.x2 - 28)
      : (fromRight ? c.x2 - (mantle ? 18 : 22) : c.x1 + (mantle ? 18 : 26));
    const dur = mantle ? 185 : (hasCandle ? 300 : 240);
    const minApex = mantle ? 7 : (hasCandle ? max(42, round((pet.y - terrain.habitatRect.top) + 22)) : 18);
    pet.popUpUntil = now + dur + 35;
    startJumpToLedge(pet, c, lx, now, { durationMs: dur, minApex, mantle, recall: rec, allowWide: true, onLandPose: !rec && hasCandle ? 'happy' : null, onLandSym: hasCandle ? 'spark' : null, onLandDur: 700 });
    if (!mantle) { pet.sym = 'spark'; pet.symUntil = now + 760; }
    if (rec) pet.recallReactUntil = now + dur + 35;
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
    const steps = [], dir = dyTotal < 0 ? -1 : 1;
    let curY = pet.y, curX = pet.x;
    for (let s = 0; s < 4; s++) {
      if (abs(targetLedge.y - curY) <= MAX_SINGLE_HOP_DY) break;
      const lim = s === 0 && isFromComposerUp ? COMPOSER_LAUNCH_DY : MAX_SINGLE_HOP_DY;
      let best = null, bestS = Infinity;
      for (let i = 0; i < pool.length; i++) {
        const c = pool[i], ds = (c.y - curY) * dir;
        if (ds < 14 || ds > lim || (targetLedge.y - c.y) * dir < -8) continue;
        const hg = horizGapToLedge(curX, c);
        if (hg > MAX_SINGLE_HOP_DX) continue;
        const sc = abs(lim * 0.85 - ds) + hg * 0.4;
        if (sc < bestS) { bestS = sc; best = c; }
      }
      if (!best) break;
      const sx = clampOnLedge(best, clamp(pickRestX(best, curX, best.scale || 1, MAX_SINGLE_HOP_DX), curX - MAX_SINGLE_HOP_DX, curX + MAX_SINGLE_HOP_DX), best.scale || 1);
      if (abs(sx - curX) > MAX_SINGLE_HOP_DX + 2) break;
      steps.push({ ledge: best, x: sx }); curY = best.y; curX = sx;
    }
    const fDy = steps.length === 0 && isFromComposerUp ? COMPOSER_LAUNCH_DY : MAX_SINGLE_HOP_DY + 20;
    if (abs(targetLedge.y - curY) <= fDy && horizGapToLedge(curX, targetLedge) <= MAX_SINGLE_HOP_DX) {
      const fx = clampOnLedge(targetLedge, clamp(clampedTx, curX - MAX_SINGLE_HOP_DX, curX + MAX_SINGLE_HOP_DX), targetLedge.scale || 1);
      if (abs(fx - curX) <= MAX_SINGLE_HOP_DX + 2) steps.push({ ledge: targetLedge, x: fx, onLandPose: opts.onLandPose, onLandSym: opts.onLandSym, onLandDur: opts.onLandDur, recall: opts.recall });
    }
    if (!steps.length) {
      if (opts.recall) { pet.recalled = true; startGentleFall(pet, now, { vx: clamp((targetLedge.x1 + targetLedge.x2) * 0.5 - pet.x, -90, 90), vy: 36, pose: 'balance' }); return true; }
      if (pet.ledge && abs(clampedTx - pet.x) > MAX_SINGLE_HOP_DX) {
        const wx = clampOnLedge(pet.ledge, clampedTx, pet.scale);
        if (abs(wx - pet.x) >= 16) { pet.state = STATES.WALK_LEDGE; pet.walkTargetX = wx; pet.mirror = wx < pet.x; pet.pose = 'walk'; pet.stateChangedAt = now; return true; }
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
    const cy = clamp(Number.isFinite(startY) ? startY : pet.y, wall.y1 + 24, wall.y2 - 24);
    pet.state = STATES.CLIMB_WALL; pet.ledge = null; pet.wall = wall; pet.stackedOn = null; pet.stackUntil = 0; pet.inViewport = false; pet.offscreenAt = 0;
    pet.x = wall.side === 'left' ? wall.x + 14 : wall.x - 14; pet.y = cy; pet.targetScale = 0.88;
    pet.climbDir = opts.dir || (cy > (wall.y1 + wall.y2) * 0.5 ? -1 : 1);
    pet.climbUntil = now + randRange(2400, 5600);
    pet.mirror = wall.side === 'right'; pet.rot = wall.side === 'left' ? 78 : -78;
    pet.pose = 'walk'; pet.poseUntil = pet.climbUntil; pet.stateChangedAt = pet.lastActivityAt = now;
    return true;
  }

  function startGentleFall(pet, now, opts = {}) {
    if (!pet) return;
    const prev = opts.ignoreLedge !== undefined ? opts.ignoreLedge : pet.ledge;
    pet.dropIgnoreLedge = prev || null; pet.dropIgnoreY = prev ? prev.y : -9999;
    pet.state = STATES.FALL_GLIDE; pet.ledge = null; pet.wall = null; pet.stackedOn = null; pet.stackUntil = 0; pet.inViewport = false; pet.offscreenAt = 0;
    pet.vx = Number.isFinite(opts.vx) ? opts.vx : randRange(-26, 26); pet.vy = Number.isFinite(opts.vy) ? opts.vy : 28;
    pet.pose = opts.pose || 'balance'; pet.poseUntil = now + 2000;
    if (opts.sym) { pet.sym = opts.sym; pet.symUntil = now + 1500; }
    pet.stateChangedAt = pet.lastActivityAt = now;
  }

  function landPetOnLedge(pet, ledge, x, now, opts = {}) {
    pet.ledge = ledge; pet.wall = null; pet.jump = null; pet.dropIgnoreLedge = null; pet.dropIgnoreY = -9999;
    pet.vx = 0; pet.vy = 0; pet.rot = 0;
    const sc = Number.isFinite(ledge.scale) ? ledge.scale : 1;
    const sm = getMod('__agPrismMascotRoamStack'), pm = getMod('__agPrismMascotRoamPanes');
    pet.x = clampOnLedge(ledge, x, sc);
    if (ledge.kind === 'composer' && sm?.avoidHabitatX) pet.x = sm.avoidHabitatX(pet.x, ledge, opts.terrain, sc);
    pet.y = ledge.y;
    pet.paneId = ledge.kind === 'floor' && pm?.paneIdAtX && opts.terrain?.panes?.length ? pm.paneIdAtX(opts.terrain.panes, pet.x) : (ledge.paneId || 'chat');
    pet.inViewport = Boolean(ledge.inViewport); pet.stackedOn = null; pet.stackUntil = 0;
    syncScroll(pet, ledge, opts.terrain);
    pet.targetScale = sc; pet.state = STATES.IDLE; pet.offscreenAt = 0;
    pet.sqW = 1; pet.sqH = -1; pet.sqUntil = now + 120;
    if (pet.recoilSettle) { pet.recoilSettle = 0; pet.recoilBounces = 0; pet.jellyPop = { startAt: now, dur: 380, axis: 'h', dir: -1, strength: 0.32, mode: 'recoil', cycles: 2.8 }; }
    pet.stateChangedAt = pet.lastActivityAt = now;
    pet.pose = opts.pose || 'idle'; pet.poseUntil = opts.pose ? now + (opts.dur || 2400) : 0;
    if (opts.sym) { pet.sym = opts.sym; pet.symUntil = now + (opts.dur || 2000); }
    if (opts.recall) pet.recalled = true;
    if (Array.isArray(pet.routeQueue) && pet.routeQueue.length > 0) pet.routePauseUntil = now + round(randRange(240, 420));
  }

  /**
   * Zero-reflow velocity-aware scroll reaction for compositor-locked pets riding chat text lines.
   * Uses pure arithmetic from scrollTop (0 getBoundingClientRect() during scroll) so Chromium's GPU
   * compositor keeps pets 100% locked to text at native 120Hz.
   */
  function handleViewportScroll(pets, terrain, resolveAnchor, deltaY, scrollVel, now, paneId = 'chat') {
    if (!Array.isArray(pets) || !terrain) return;
    const pane = Array.isArray(terrain.panes) ? terrain.panes.find((pn) => pn.id === paneId) : null;
    const vp = pane?.scrollRect || terrain.vpRect, vpEl = pane?.scrollEl || terrain.viewportEl;
    if (!vp) return;
    const speed = abs(scrollVel || 0), isFast = speed >= 220;
    for (let i = 0; i < pets.length; i++) {
      const pet = pets[i];
      if (!pet?.ledge?.inViewport || (pet.paneId || pet.ledge.paneId || 'chat') !== paneId) continue;
      if (pet.state === STATES.DRAG || pet.state === STATES.JUMP_ARC || pet.state === STATES.TOSS_BALLISTIC || pet.state === STATES.SQUEEZE_DIVIDER) continue;
      if (vpEl && Number.isFinite(pet.scrollY)) pet.y = pet.scrollY - (Number(vpEl.scrollTop) || 0) + vp.top;
      else { const r = typeof resolveAnchor === 'function' ? resolveAnchor(pet.ledge) : null; pet.y = r?.connected ? r.y : pet.y - deltaY; }
      const aboveTop = pet.y < vp.top + 12, farAbove = pet.y < vp.top - 10, belowBottom = pet.y > vp.bottom - 6;
      if (pet.state === STATES.SLEEP_ON_LINE && (abs(deltaY) >= 4 || speed >= 24)) {
        pet.state = STATES.WAKE_ON_SCROLL; pet.wakeScrollSpeed = speed; pet.wakeUntil = now + (isFast ? 320 : 620);
        pet.pose = isFast ? 'wow' : 'yawn'; pet.poseUntil = pet.wakeUntil; pet.sym = isFast ? 'bang' : 'q'; pet.symUntil = now + 1100;
        pet.stateChangedAt = pet.lastActivityAt = now; continue;
      }
      if (isFast && (aboveTop || belowBottom)) {
        pet.y = clamp(pet.y, vp.top + 18, vp.bottom - 18);
        startGentleFall(pet, now, { vx: randRange(-38, 38), vy: deltaY > 0 ? 18 : -16, pose: 'wow', sym: 'sweat' }); continue;
      }
      if (farAbove || belowBottom) { if (!pet.offscreenAt) { pet.offscreenAt = now; pet.offscreenGraceMs = randRange(1600, 3200); } }
      else {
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
    const evMod = getMod('__agPrismMascotRoamEvents'), actsMod = getMod('__agPrismMascotRoamActs'), mediaMod = getMod('__agPrismMascotRoamMedia');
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
    const sched = () => { pet.nextDecisionAt = now + randRange(preset.roamIntervalMs[0], preset.roamIntervalMs[1]); };
    if (actsMod?.trySignatureIdleAct?.(pet, allPets, terrain, now, { activity: activityKey })) { sched(); return; }

    const isSpotTaken = (l, cx) => allPets.some((o) => o !== pet && o.ledge && abs(o.y - l.y) < 18 && abs(o.x - cx) < 34);
    const occupiedYs = allPets.filter((o) => o !== pet && o.ledge).map((o) => o.y);
    const isCrowded = (l) => occupiedYs.some((oy) => abs(oy - l.y) < 32);
    const sleepy = now - pet.lastActivityAt > preset.sleepAfterMs * 0.62, roll = random();
    if (pet.ledge && roll < 0.44 && pet.ledge.x2 - pet.ledge.x1 > 56) {
      const candX = evMod?.pickStrollTargetX
        ? evMod.pickStrollTargetX(pet, pet.ledge, allPets, terrain, ledgeBoundsX)
        : (() => { const { lo, hi } = ledgeBoundsX(pet.ledge, pet.scale); const step = randRange(24, min(72, hi - lo)); return clamp(pet.x + (random() < 0.5 ? -step : step), lo, hi); })();
      if (abs(candX - pet.x) >= 16 && !isSpotTaken(pet.ledge, candX)) {
        pet.state = STATES.WALK_LEDGE; pet.walkTargetX = candX; pet.mirror = candX < pet.x; pet.pose = 'walk'; pet.poseUntil = 0; pet.stateChangedAt = now;
        sched(); return;
      }
    }
    if (roll < 0.44 + preset.climbChance && terrain.walls.length) {
      const nearWalls = terrain.walls.filter((w) => abs(w.x - pet.x) <= 120);
      if (nearWalls.length) {
        const w = nearWalls[Math.floor(random() * nearWalls.length)], jx = w.side === 'left' ? w.x + 14 : w.x - 14;
        const jy = clamp(pet.y + randRange(-42, 42), w.y1 + 32, w.y2 - 32);
        startJumpToLedge(pet, { id: w.id, kind: 'wall', inViewport: false, x1: jx - 4, x2: jx + 4, y: jy, scale: 0.88, _attachWall: w }, jx, now);
        sched(); return;
      }
    }
    const pm = getMod('__agPrismMascotRoamPanes');
    if (pm?.tryCrossPaneSqueeze?.(pet, terrain, { pickRestX, landPetOnLedge, startGentleFall, startJumpToLedge, ledgeBoundsX, STATES }, now)) { sched(); return; }
    if (terrain.textLedges.length && random() < preset.textHopChance) {
      const curP = pet.ledge?.kind === 'floor' ? (pm?.paneIdAtX?.(terrain.panes, pet.x) || pet.paneId || 'chat') : (pet.ledge?.paneId || pet.paneId || 'chat');
      const maxDy = pet.ledge?.kind === 'composer' ? COMPOSER_LAUNCH_DY : MAX_SINGLE_HOP_DY;
      const nearby = terrain.textLedges.filter((l) => l !== pet.ledge && (l.paneId || 'chat') === curP && abs(l.y - pet.y) <= maxDy && abs(l.y - pet.y) >= 10 && horizGapToLedge(pet.x, l) <= MAX_SINGLE_HOP_DX);
      const free = nearby.filter((l) => !isCrowded(l)), pool = free.length ? free : nearby;
      if (pool.length) {
        const pick = evMod?.pickWeightedNearbyLedge
          ? evMod.pickWeightedNearbyLedge(pet, allPets, terrain, pool, sleepy, MAX_SINGLE_HOP_DX, ledgeBoundsX)
          : (() => { const ch = pool[Math.floor(random() * pool.length)]; return { ledge: ch, destX: pickRestX(ch, pet.x, ch.scale || 1, MAX_SINGLE_HOP_DX) }; })();
        if (pick?.ledge && abs(pick.destX - pet.x) <= MAX_SINGLE_HOP_DX + 2 && !isSpotTaken(pick.ledge, pick.destX)) {
          startJumpToLedge(pet, pick.ledge, pick.destX, now); sched(); return;
        }
      }
    }
    if (terrain.composerLedge && pet.ledge !== terrain.composerLedge && abs(terrain.composerLedge.y - pet.y) <= 200 && horizGapToLedge(pet.x, terrain.composerLedge) <= MAX_SINGLE_HOP_DX) {
      startJumpToLedge(pet, terrain.composerLedge, pickRestX(terrain.composerLedge, pet.x, 1, MAX_SINGLE_HOP_DX), now);
    }
    sched();
  }

  function dropWithRiders(pet, allPets, now) {
    pet.routeQueue = [];
    startGentleFall(pet, now, { vx: 0, vy: 26, pose: 'balance' });
    if (!Array.isArray(allPets)) return;
    for (let i = 0; i < allPets.length; i++) {
      const r = allPets[i];
      if (r && r.stackedOn === pet.id) { r.stackedOn = null; r.stackUntil = 0; if (r.state !== STATES.DRAG) startGentleFall(r, now, { vx: randRange(-26, 26), vy: 22, pose: 'balance' }); }
    }
  }

  function findLiveSupportLedge(pet, terrain, paneOverride) {
    const list = terrain?.ledges, pl = pet?.ledge;
    if (!pl || !Array.isArray(list)) return null;
    if (pl.kind === 'floor') return terrain.floorLedge || null;
    const pPane = paneOverride || pl.paneId || pet.paneId || 'chat';
    if (pl.kind === 'composer') {
      if (pPane !== 'chat') return null;
      const m = list.find((l) => l && l.kind === 'composer' && pet.x >= l.x1 - 6 && pet.x <= l.x2 + 6 && abs(l.y - pet.y) <= 18);
      return m || (terrain.composerLedge && pet.x >= terrain.composerLedge.x1 - 6 && pet.x <= terrain.composerLedge.x2 + 6 && abs(terrain.composerLedge.y - pet.y) <= 18 ? terrain.composerLedge : null);
    }
    let best = null, bestD = 12;
    for (let i = 0; i < list.length; i++) {
      const l = list[i];
      if (!l || l.kind === 'floor' || (l.paneId || 'chat') !== pPane || pet.x < l.x1 - 4 || pet.x > l.x2 + 4) continue;
      const d = abs(l.y - pet.y);
      if (d <= bestD && (!best || (pl.anchorEl && l.anchorEl === pl.anchorEl) || l.id === pl.id || d < bestD)) { best = l; bestD = d; }
    }
    return best;
  }

  function reconcilePetsWithTerrain(pets, terrain, now, resolveAnchor) {
    if (!Array.isArray(pets) || !terrain) return;
    for (let i = 0; i < pets.length; i++) {
      const pet = pets[i];
      if (!pet || pet.stackedOn || pet.imagePhoto || pet.imageSwim || pet.offscreenAt) continue;
      if (pet.state !== STATES.IDLE && pet.state !== STATES.SLEEP_ON_LINE && pet.state !== STATES.WALK_LEDGE) continue;
      const live = findLiveSupportLedge(pet, terrain);
      if (live) { pet.ledge = live; pet.y = live.y; pet.inViewport = Boolean(live.inViewport); pet.x = clampOnLedge(live, pet.x, pet.scale); syncScroll(pet, live, terrain); continue; }
      if (pet.ledge?.kind === 'textLine' && pet.ledge.anchorEl && terrain.textLedges?.length >= 40 && typeof resolveAnchor === 'function') {
        const res = resolveAnchor(pet.ledge);
        if (res?.connected && res.x2 - res.x1 >= 18 && pet.x >= res.x1 - 4 && pet.x <= res.x2 + 4 && abs(res.y - pet.y) <= 12) continue;
      }
      dropWithRiders(pet, pets, now);
    }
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

    const dropOff = () => dropWithRiders(pet, allPets, now);
    const isGrounded = pet.state === STATES.IDLE || pet.state === STATES.SLEEP_ON_LINE || pet.state === STATES.WALK_LEDGE;
    if (isGrounded && pet.stackedOn) {
      const h = Array.isArray(allPets) ? allPets.find((p) => p && p.id === pet.stackedOn) : null;
      if (!h || !h.ledge || h.stackedOn || (h.state !== STATES.IDLE && h.state !== STATES.SLEEP_ON_LINE)) {
        pet.stackedOn = null; pet.stackUntil = 0; dropOff(); return;
      }
    } else if (isGrounded && !pet.imagePhoto && !pet.imageSwim) {
      if (!pet.ledge) { dropOff(); return; }
      const pr = pet.ledge.paneScrollRect || terrain?.vpRect;
      if (pet.ledge.inViewport && (!pr || pr.width < 80 || pr.height < 60)) { dropOff(); return; }
      if (pet.ledge.anchorEl) {
        const res = resolveAnchorPosition(pet.ledge);
        if (!res?.connected || res.x2 - res.x1 < 18 || res.y - pet.y > 14) { dropOff(); return; }
        pet.y = pet.ledge.y = res.y; pet.ledge.x1 = res.x1; pet.ledge.x2 = res.x2;
        const lp = Array.isArray(terrain?.panes) ? terrain.panes.find((pn) => pn?.id === (pet.ledge.paneId || 'chat')) : null;
        if ((lp?.rect && (pet.x < lp.rect.left - 4 || pet.x > lp.rect.right + 4)) || pet.x < res.x1 - 4 || pet.x > res.x2 + 4) { dropOff(); return; }
        pet.x = clampOnLedge(pet.ledge, pet.x, pet.scale);
        syncScroll(pet, pet.ledge, terrain);
      } else if (pet.ledge.kind === 'floor') {
        if ((terrain && terrain.floorLedge === null) || (terrain?.winH && abs(pet.y - (terrain.winH - 4)) > 6)) { dropOff(); return; }
      } else if (Array.isArray(terrain?.ledges)) {
        const live = findLiveSupportLedge(pet, terrain);
        if (!live) { dropOff(); return; }
        pet.ledge = live; pet.y = live.y;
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
      const pm = getMod('__agPrismMascotRoamPanes');
      if (pm?.stepDividerSqueeze) pm.stepDividerSqueeze(pet, now, { STATES, landPetOnLedge, startGentleFall }, terrain);
      else pet.state = STATES.IDLE;
      return;
    }
    if (pet.state === STATES.WEDGE_GAP) {
      const sm = getMod('__agPrismMascotRoamStack');
      if (sm?.stepGapWedge) sm.stepGapWedge(pet, now, { STATES, ledgeBoundsX, startJumpToLedge }, terrain);
      else pet.state = STATES.IDLE;
      return;
    }

    if (pet.state === STATES.WAKE_ON_SCROLL) {
      if (now >= pet.wakeUntil) {
        if (pet.wakeScrollSpeed >= 180) startGentleFall(pet, now, { vx: randRange(-30, 30), vy: 24, pose: 'balance', sym: 'sweat' });
        else {
          const vp = terrain?.vpRect, low = vp ? pickLowerVisibleLedge(terrain, vp.top + 48, vp.bottom - 20, pet.x, pet.ledge?.paneId || pet.paneId || 'chat') : null;
          if (low && low !== pet.ledge) startJumpToLedge(pet, low, pickRestX(low, pet.x, low.scale || 1, MAX_SINGLE_HOP_DX), now);
          else { pet.state = STATES.IDLE; pet.pose = 'idle'; }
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
      pet.rot = j.mantle ? j.rot0 * (1 - ease) : (j.x1 >= j.x0 ? 1 : -1) * sin(t * PI) * 10;
      if (t >= 1) {
        if (j.wallKick) {
          const wk = j.wallKick, needHurdle = wk.side === 'right' && terrain?.habitatRect;
          const kApex = needHurdle ? max(54, round((pet.y - wk.targetLedge.y) + 28)) : max(24, round((pet.y - wk.targetLedge.y) * 0.5 + 14));
          pet.jellyPop = { startAt: now, dur: 280, axis: 'v', dir: wk.side === 'left' ? -1 : 1, strength: 1 };
          pet.sym = 'spark'; pet.symUntil = now + 760; pet.popUpUntil = now + 340;
          startJumpToLedge(pet, wk.targetLedge, wk.landX, now, { durationMs: needHurdle ? 320 : 250, minApex: kApex, recall: j.recall, allowWide: true, onLandPose: 'happy', onLandSym: 'spark', onLandDur: 720 });
          return;
        }
        if (j.targetLedge && j.targetLedge._attachWall) {
          startWallClimb(pet, j.targetLedge._attachWall, j.y1, now, pet.recallWallPlan?.dir ? { dir: pet.recallWallPlan.dir } : undefined);
        } else {
          landPetOnLedge(pet, j.targetLedge, j.x1, now, { pose: j.onLandPose, sym: j.onLandSym, dur: j.onLandDur, recall: j.recall, terrain });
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
        const actsMod = getMod('__agPrismMascotRoamActs'), evMod = getMod('__agPrismMascotRoamEvents');
        if (pet.x < 16) { if (abs(pet.vx) >= 480) actsMod?.triggerImpactDizzy?.(pet, abs(pet.vx), now); pet.x = 16; pet.vx = abs(pet.vx) * 0.55; }
        else if (pet.x > terrain.winW - 16) { if (abs(pet.vx) >= 480) actsMod?.triggerImpactDizzy?.(pet, abs(pet.vx), now); pet.x = terrain.winW - 16; pet.vx = -abs(pet.vx) * 0.55; }

        const hitVy = pet.vy;
        if (pet.vy > 0) {
          if (pet.inImageFrameId) {
            const imgF = getMod('__agPrismMascotRoamMedia')?.findImageFrameById?.(terrain, pet.inImageFrameId)?.floorLedge;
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
      const w = pet.wall;
      if (!w) { startGentleFall(pet, now); return; }
      pet.y += pet.climbDir * (pet.recalled ? (pet.climbDir > 0 ? 180 : 145) : 42) * dt;
      pet.pose = 'walk';
      if (pet.y <= w.y1 + 24) { pet.y = w.y1 + 24; pet.climbDir = 1; }
      if (pet.y >= w.y2 - 24) { pet.y = w.y2 - 24; pet.climbDir = -1; }
      if (w.compClimb && !pet.recalled && finishComposerWallClimb(pet, terrain, now, { fromRight: w.fromRight })) return;
      if (now >= pet.climbUntil) {
        const tgt = pickLowerVisibleLedge(terrain, max(60, pet.y - 120), min(terrain.winH - 40, pet.y + 180), pet.x, pet.paneId || 'chat');
        if (tgt && startJumpToLedge(pet, tgt, pickRestX(tgt, pet.x, tgt.scale || 1, MAX_SINGLE_HOP_DX), now)) return;
        startGentleFall(pet, now);
      }
      return;
    }

    if (pet.state === STATES.WALK_LEDGE) {
      const l = pet.ledge;
      if (!l) { pet.state = STATES.IDLE; return; }
      const isRec = Boolean(pet.recalled && Number.isFinite(pet.recallTargetX));
      const spd = (isRec ? 285 : 36) * clamp(pet.scale, isRec ? 0.85 : 0.65, 1.08);
      const tx = clampOnLedge(l, pet.walkTargetX, pet.scale), dx = tx - pet.x;
      if (abs(dx) <= spd * dt + 2) { pet.x = tx; pet.state = STATES.IDLE; pet.pose = 'idle'; pet.stateChangedAt = now; }
      else { const d = dx > 0 ? 1 : -1; pet.x = clampOnLedge(l, pet.x + d * spd * dt, pet.scale); pet.mirror = d < 0; pet.pose = 'walk'; }
      syncScroll(pet, pet.ledge, terrain);
      return;
    }

    if (pet.state === STATES.IDLE && Array.isArray(pet.routeQueue) && pet.routeQueue.length > 0 && now >= pet.routePauseUntil) {
      const ns = pet.routeQueue.shift(), cp = pet.ledge?.paneId || pet.paneId || 'chat', np = ns?.ledge?.paneId || 'chat';
      if (ns?.ledge && (ns.recall || (cp === np && abs(ns.x - pet.x) <= MAX_SINGLE_HOP_DX + 10))) {
        startJumpToLedge(pet, ns.ledge, ns.x, now, { onLandPose: ns.onLandPose, onLandSym: ns.onLandSym, onLandDur: ns.onLandDur, recall: ns.recall });
        return;
      }
      pet.routeQueue = [];
    }

    if (!pet.recalled && !pet.crossPlan && !pet.viewDocked && !opts.paused && now >= pet.nextDecisionAt) {
      if (pet.state === STATES.SLEEP_ON_LINE) {
        pet.state = STATES.IDLE;
        const sw = pet.kind === 'whale' && random() < 0.45;
        pet.pose = sw ? 'whaleSpout' : 'yawn'; pet.poseUntil = now + (sw ? 1600 : 1100);
        pet.sym = sw ? 'spark' : 'tilde'; pet.symUntil = now + (sw ? 1500 : 900);
        pet.lastActivityAt = now; pet.nextDecisionAt = now + randRange(3500, 7500);
      } else if (pet.state === STATES.IDLE && (!pet.poseUntil || now >= pet.poseUntil) && !(pet.sulkUntil > now) && !(pet.dizzyUntil > now) && !pet.deepThink) {
        chooseAutonomousAction(pet, allPets, terrain, activityKey, now);
      }
    }
  }

  function releaseDrag(pet, vx, vy, terrain, now) {
    if (!pet) return;
    if (Math.hypot(vx, vy) < 220) {
      const drop = findDropTarget(terrain, pet.x, pet.y, true);
      if (drop && drop.kind !== 'floor' && abs(drop.y - pet.y) <= 3 && pet.x >= drop.x1 - 4 && pet.x <= drop.x2 + 4) { landPetOnLedge(pet, drop, pet.x, now, { terrain }); return; }
      const nw = findNearWall(terrain, pet.x, pet.y, 14);
      if (nw && (nw.id === 'wall-left' || nw.id === 'wall-right')) { startWallClimb(pet, nw, pet.y, now); return; }
      startGentleFall(pet, now, { vx: vx * 0.25, vy: 24, pose: 'balance' }); return;
    }
    pet.state = STATES.TOSS_BALLISTIC; pet.ledge = null; pet.wall = null; pet.inViewport = false;
    pet.vx = clamp(vx, -560, 560); pet.vy = clamp(vy, -620, 420);
    pet.pose = 'dangle'; pet.sym = 'bang'; pet.symUntil = now + 900; pet.stateChangedAt = pet.lastActivityAt = now;
  }

  return {
    STATES, ACTIVITY_PRESETS, MAX_SINGLE_HOP_DY, MAX_SINGLE_HOP_DX, ledgeBoundsX, clampOnLedge,
    createPetEntity, pickRestX, startJumpToLedge, finishComposerWallClimb, navigateToLedge, startWallClimb, startGentleFall,
    landPetOnLedge, handleViewportScroll, findDropTarget, findNearWall, dropWithRiders, findLiveSupportLedge, reconcilePetsWithTerrain, stepPet, releaseDrag,
  };
});
