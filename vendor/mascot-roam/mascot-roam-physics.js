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
  const stMod = () => getMod('__agPrismMascotRoamStyles');
  const syncScroll = (pet, l, t) => {
    const sh = l?.paneScrollEl || t?.viewportEl, sr = l?.paneScrollRect || t?.vpRect;
    if (pet.inViewport && sr && sh) { pet.scrollX = pet.x - sr.left + (Number(sh.scrollLeft) || 0); pet.scrollY = pet.y - sr.top + (Number(sh.scrollTop) || 0); }
  };

  const S = Object.freeze({
    IDLE: 'IDLE', WALK_LEDGE: 'WALK_LEDGE', JUMP_ARC: 'JUMP_ARC', FALL_GLIDE: 'FALL_GLIDE',
    CLIMB_WALL: 'CLIMB_WALL', SLEEP_ON_LINE: 'SLEEP_ON_LINE', WAKE_ON_SCROLL: 'WAKE_ON_SCROLL',
    DRAG: 'DRAG', TOSS_BALLISTIC: 'TOSS_BALLISTIC', RECALL_COMPOSER: 'RECALL_COMPOSER', SQUEEZE_DIVIDER: 'SQUEEZE_DIVIDER', WEDGE_GAP: 'WEDGE_GAP',
  });
  const ACTIVITY_PRESETS = Object.freeze({
    calm: { roamIntervalMs: [18000, 34000], sleepAfterMs: 14000, climbChance: 0.08, textHopChance: 0.56 },
    balanced: { roamIntervalMs: [11000, 22000], sleepAfterMs: 18000, climbChance: 0.1, textHopChance: 0.64 },
    lively: { roamIntervalMs: [5500, 11000], sleepAfterMs: 26000, climbChance: 0.18, textHopChance: 0.72 },
  });
  const MAX_DY = 66, MAX_DX = 135, COMP_DY = 230;
  function ledgeBoundsX(l, sc = 1) {
    if (!l) return { lo: 16, hi: 200 };
    const sp = max(0, l.x2 - l.x1), pad = min(14 * clamp(sc, 0.55, 1.1), sp * 0.34), lo = l.x1 + pad;
    return { lo, hi: max(lo, l.x2 - pad) };
  }
  const cOnL = (l, x, sc = 1) => { const { lo, hi } = ledgeBoundsX(l, sc); return clamp(x, lo, hi); };
  const hGap = (x, l) => (x >= l.x1 && x <= l.x2 ? 0 : x < l.x1 ? l.x1 - x : x - l.x2);
  const rndR = (lo, hi) => lo + random() * max(0, hi - lo);

  function createPetEntity(id, kind, x, y, opts = {}) {
    const now = Number(opts.now) || Date.now();
    return {
      id, kind, state: S.IDLE, x, y, vx: 0, vy: 0, rot: 0, mirror: false, scale: 1, targetScale: 1,
      ledge: opts.ledge || null, wall: null, stackedOn: null, stackUntil: 0, climbDir: -1, climbUntil: 0,
      inViewport: false, scrollX: x, scrollY: y, pose: 'idle', sym: null, symUntil: 0, poseUntil: 0,
      jump: null, routeQueue: [], routePauseUntil: 0, walkTargetX: x, offscreenAt: 0, offscreenGraceMs: 2400,
      wakeScrollSpeed: 0, wakeUntil: 0, stateChangedAt: now, lastActivityAt: now, nextDecisionAt: now + rndR(1800, 5200),
      dragMoved: false, dragOffsetX: 0, dragOffsetY: 0, sqW: 0, sqH: 0, sqUntil: 0, recalled: false,
    };
  }

  function pickRestX(l, px = null, sc = 1, maxDx = MAX_DX) {
    if (!l) return 200;
    const { lo, hi } = ledgeBoundsX(l, sc), rz = Array.isArray(l.restZones) ? l.restZones : null;
    if (Number.isFinite(px)) {
      const lim = Number.isFinite(maxDx) && maxDx > 0 ? maxDx : MAX_DX, mn = max(lo, px - lim), mx = min(hi, px + lim);
      if (rz?.length) {
        let best = null, bd = 64;
        for (const z of rz) { const d = abs(z.x - px); if (z.x >= mn && z.x <= mx && d < bd) { best = z.x; bd = d; } }
        if (best !== null) return clamp(best, lo, hi);
      }
      return clamp(clamp(px, lo, hi) + rndR(-20, 20), mn <= mx ? mn : lo, mn <= mx ? mx : hi);
    }
    if (rz?.length) {
      const pool = rz.filter((z) => z.x >= lo - 1 && z.x <= hi + 1);
      if (pool.length) return clamp(pool[Math.floor(random() * pool.length)].x, lo, hi);
    }
    return rndR(lo, hi);
  }

  function jumpTo(pet, tl, tx0, now, opts = {}) {
    if (!pet || !tl) return false;
    const tsc = Number.isFinite(tl.scale) ? tl.scale : 1, tx = Number.isFinite(tx0) ? cOnL(tl, tx0, tsc) : pickRestX(tl, pet.x, tsc);
    const ty = tl.y, dx = tx - pet.x;
    if (!opts.recall && !opts.allowWide && abs(dx) > MAX_DX + 10) return false;
    const dy = ty - pet.y, dist = Math.hypot(dx, dy), m = Boolean(opts.mantle), rot0 = m ? (pet.rot || 0) : 0;
    const ch = Number.isFinite(opts.chargeMs) ? opts.chargeMs : (pet.ledge?.kind === 'composer' && dy <= -115 && !opts.recall ? 280 : 0);
    const dur = m ? clamp(opts.durationMs || 185, 140, 260) : clamp(opts.durationMs || round(240 + dist * 0.72), 230, 560);
    const apex = m ? clamp(opts.minApex || 7, 4, 12) : clamp(max(opts.minApex || (ch ? 34 : 0), abs(dy) * 0.34 + dist * 0.1 + 14), 14, 110);
    Object.assign(pet, {
      state: opts.recall ? S.RECALL_COMPOSER : S.JUMP_ARC, ledge: null, wall: null, stackedOn: null, stackUntil: 0, inViewport: false, offscreenAt: 0,
      mirror: dx < -4, rot: rot0, targetScale: tsc, sqW: 1, sqH: -1, sqUntil: now + 90,
      pose: ch ? 'idle' : (m ? 'walk' : 'spinHop'), poseUntil: now + ch + dur, stateChangedAt: now, lastActivityAt: now,
      jump: { startAt: now, chargeMs: ch, launched: !ch, dur, x0: pet.x, y0: pet.y, x1: tx, y1: ty, apex, targetLedge: tl, mantle: m, rot0, onLandPose: opts.onLandPose || null, onLandSym: opts.onLandSym || null, onLandDur: opts.onLandDur || 2400, recall: Boolean(opts.recall), wallKick: opts.wallKick || null },
    });
    if (ch) { pet.sym = 'spark'; pet.symUntil = now + ch + 140; }
    return true;
  }

  const paneCompLedge = (t, pId) => stMod().paneComp(t, pId);

  function finishComposerWallClimb(pet, t, now, opts = {}) {
    const c = opts.targetLedge || pet?.wall?.targetLedge || t?.composerLedge;
    if (!pet || !c) return false;
    const hr = t?.habitatRect, ownsH = stMod().ownsHab(hr, c.x1, c.x2);
    const rec = Boolean(opts.recall), fr = Boolean(opts.fromRight), isC = Boolean(pet.wall?.compClimb), hasC = Boolean(fr && ownsH);
    const rdy = opts.isDownSlide ? pet.y >= c.y - (hasC ? 24 : 18) : (isC ? pet.y <= c.y + 10 : pet.y <= c.y - (hasC ? 18 : 12));
    if (!rdy) return false;
    const sm = hasC ? getMod('__agPrismMascotRoamStack') : null, m = isC && !hasC;
    const lx = hasC ? (sm?.avoidHabitatX ? sm.avoidHabitatX(c.x2 - 28, c, t, pet.scale) : c.x2 - 28) : (fr ? c.x2 - (m ? 18 : 22) : c.x1 + (m ? 18 : 26));
    if (!isC && abs(pet.x - lx) > MAX_DX + 35) return false;
    if (rec) { pet.recallWallPlan = null; pet.recallGapTries = 0; }
    const dur = m ? 185 : (hasC ? 300 : 240), minApex = m ? 7 : (hasC ? max(42, round((pet.y - hr.top) + 22)) : 18);
    pet.popUpUntil = now + dur + 35;
    jumpTo(pet, c, lx, now, { durationMs: dur, minApex, mantle: m, recall: rec, allowWide: true, onLandPose: !rec && hasC ? 'happy' : null, onLandSym: hasC ? 'spark' : null, onLandDur: 700 });
    if (!m) { pet.sym = 'spark'; pet.symUntil = now + 760; }
    if (rec) pet.recallReactUntil = now + dur + 35;
    return true;
  }

  function navigateToLedge(pet, tl, tx0, now, opts = {}) {
    if (!pet || !tl) return false;
    pet.routeQueue = []; pet.routePauseUntil = 0;
    const curPane = pet.ledge?.paneId || pet.paneId || 'chat';
    const tgtPane = tl.paneId || (tl.kind === 'composer' ? 'chat' : curPane);
    if (!opts.recall && curPane !== tgtPane) return false;
    const tx = cOnL(tl, tx0, tl.scale || 1), dyT = tl.y - pet.y;
    const fromComp = pet.ledge?.kind === 'composer' && tl.inViewport;
    const dxOk = abs(tx - pet.x) <= MAX_DX;
    if ((abs(dyT) <= MAX_DY && dxOk) || (fromComp && abs(dyT) <= COMP_DY && dxOk)) return jumpTo(pet, tl, tx, now, opts);

    // Bounded BFS shortest-hop pathfinder (max depth 6): handles staggered/zigzag text layouts without greedy dead-ends
    const dir = dyT < 0 ? -1 : 1, minY = min(pet.y, tl.y) - 16, maxY = max(pet.y, tl.y) + 16;
    const rawLedges = opts.terrain?.textLedges || [], pool = [];
    for (let i = 0; i < rawLedges.length; i++) {
      const l = rawLedges[i];
      if (l && l !== pet.ledge && l !== tl && (l.paneId || 'chat') === curPane && l.y >= minY && l.y <= maxY) pool.push(l);
    }
    const visited = new Uint8Array(pool.length);
    const queue = [{ ledge: pet.ledge, x: pet.x, y: pet.y, depth: 0, parent: null }];
    let head = 0, goalNode = null, bestPartial = null, bestScore = Infinity;
    while (head < queue.length) {
      const cur = queue[head++];
      const finalDyLim = cur.depth === 0 && fromComp ? COMP_DY : MAX_DY + 20;
      if (abs(tl.y - cur.y) <= finalDyLim && hGap(cur.x, tl) <= MAX_DX) {
        const fx = cOnL(tl, clamp(tx, cur.x - MAX_DX, cur.x + MAX_DX), tl.scale || 1);
        if (abs(fx - cur.x) <= MAX_DX + 2) {
          goalNode = { ledge: tl, x: fx, parent: cur, onLandPose: opts.onLandPose, onLandSym: opts.onLandSym, onLandDur: opts.onLandDur, recall: opts.recall };
          break;
        }
      }
      if (cur.depth > 0) {
        const score = abs(tl.y - cur.y) + hGap(cur.x, tl) * 0.35;
        if (score < bestScore) { bestScore = score; bestPartial = cur; }
      }
      if (cur.depth >= 6) continue;
      const dyLim = cur.depth === 0 && fromComp ? COMP_DY : MAX_DY;
      for (let i = 0; i < pool.length; i++) {
        if (visited[i]) continue;
        const cand = pool[i], ds = (cand.y - cur.y) * dir;
        if (ds < 14 || ds > dyLim || (tl.y - cand.y) * dir < -8 || hGap(cur.x, cand) > MAX_DX) continue;
        const sc = cand.scale || 1;
        const sx = cOnL(cand, clamp(tx, cur.x - MAX_DX, cur.x + MAX_DX), sc);
        if (abs(sx - cur.x) > MAX_DX + 2) continue;
        visited[i] = 1;
        queue.push({ ledge: cand, x: sx, y: cand.y, depth: cur.depth + 1, parent: cur });
      }
    }
    const steps = [];
    for (let node = goalNode || bestPartial; node && node.parent; node = node.parent) {
      steps.push({ ledge: node.ledge, x: node.x, onLandPose: node.onLandPose, onLandSym: node.onLandSym, onLandDur: node.onLandDur, recall: node.recall });
    }
    steps.reverse();
    if (!steps.length) {
      if (opts.recall) { pet.recalled = true; fall(pet, now, { vx: clamp((tl.x1 + tl.x2) * 0.5 - pet.x, -90, 90), vy: 36, pose: 'balance' }); return true; }
      if (pet.ledge && abs(tx - pet.x) > MAX_DX) {
        const wx = cOnL(pet.ledge, tx, pet.scale);
        if (abs(wx - pet.x) >= 16) { Object.assign(pet, { state: S.WALK_LEDGE, walkTargetX: wx, mirror: wx < pet.x, pose: 'walk', stateChangedAt: now }); return true; }
      }
      return false;
    }
    const last = steps[steps.length - 1];
    if (!last.onLandPose && opts.onLandPose) Object.assign(last, { onLandPose: opts.onLandPose, onLandSym: opts.onLandSym, onLandDur: opts.onLandDur });
    const first = steps.shift();
    pet.routeQueue = steps;
    return jumpTo(pet, first.ledge, first.x, now, { onLandPose: first.onLandPose, onLandSym: first.onLandSym, onLandDur: first.onLandDur, recall: first.recall });
  }

  function startWallClimb(pet, w, sy, now, opts = {}) {
    if (!pet || !w) return false;
    const cy = clamp(Number.isFinite(sy) ? sy : pet.y, w.y1 + 24, w.y2 - 24), until = now + rndR(2400, 5600);
    Object.assign(pet, { state: S.CLIMB_WALL, ledge: null, wall: w, stackedOn: null, stackUntil: 0, inViewport: false, offscreenAt: 0, x: w.side === 'left' ? w.x + 14 : w.x - 14, y: cy, targetScale: 0.88, climbDir: opts.dir || (cy > (w.y1 + w.y2) * 0.5 ? -1 : 1), climbUntil: until, mirror: w.side === 'right', rot: w.side === 'left' ? 78 : -78, pose: 'walk', poseUntil: until, stateChangedAt: now, lastActivityAt: now });
    return true;
  }

  function fall(pet, now, opts = {}) {
    if (!pet) return;
    const prev = opts.ignoreLedge !== undefined ? opts.ignoreLedge : pet.ledge;
    Object.assign(pet, { dropIgnoreLedge: prev || null, dropIgnoreY: prev ? prev.y : -9999, state: S.FALL_GLIDE, ledge: null, wall: null, stackedOn: null, stackUntil: 0, inViewport: false, offscreenAt: 0, vx: Number.isFinite(opts.vx) ? opts.vx : rndR(-26, 26), vy: Number.isFinite(opts.vy) ? opts.vy : 28, pose: opts.pose || 'balance', poseUntil: now + 2000, stateChangedAt: now, lastActivityAt: now });
    if (opts.sym) { pet.sym = opts.sym; pet.symUntil = now + 1500; }
  }

  function land(pet, l, x, now, opts = {}) {
    const sc = Number.isFinite(l.scale) ? l.scale : 1, sm = getMod('__agPrismMascotRoamStack'), pm = getMod('__agPrismMascotRoamPanes');
    let lx = cOnL(l, x, sc);
    if (l.kind === 'composer' && sm?.avoidHabitatX) lx = sm.avoidHabitatX(lx, l, opts.terrain, sc);
    Object.assign(pet, {
      ledge: l, wall: null, jump: null, dropIgnoreLedge: null, dropIgnoreY: -9999, vx: 0, vy: 0, rot: 0, x: lx, y: l.y,
      paneId: l.kind === 'floor' && pm?.paneIdAtX && opts.terrain?.panes?.length ? pm.paneIdAtX(opts.terrain.panes, lx) : (l.paneId || 'chat'),
      inViewport: Boolean(l.inViewport), stackedOn: null, stackUntil: 0, targetScale: sc, state: S.IDLE, offscreenAt: 0,
      sqW: 1, sqH: -1, sqUntil: now + 120, stateChangedAt: now, lastActivityAt: now, pose: opts.pose || 'idle', poseUntil: opts.pose ? now + (opts.dur || 2400) : 0,
    });
    syncScroll(pet, l, opts.terrain);
    if (pet.recoilSettle) { pet.recoilSettle = 0; pet.recoilBounces = 0; pet.jellyPop = { startAt: now, dur: 380, axis: 'h', dir: -1, strength: 0.32, mode: 'recoil', cycles: 2.8 }; }
    if (opts.sym) { pet.sym = opts.sym; pet.symUntil = now + (opts.dur || 2000); }
    if (opts.recall) pet.recalled = true;
    if (Array.isArray(pet.routeQueue) && pet.routeQueue.length > 0) pet.routePauseUntil = now + round(rndR(240, 420));
  }

  function hopDown(pet, t, now, opts = {}) {
    if (!pet || !t) return false;
    const pId = pet.ledge?.paneId || pet.paneId || 'chat', vp = (t.panes || []).find((p) => p?.id === pId)?.scrollRect || (pId === 'chat' ? t.vpRect : null);
    let best = null, bSc = Infinity;
    for (const l of (t.textLedges || [])) {
      if (!l || l === pet.ledge || l === opts.ignore || (l.paneId || 'chat') !== pId || (l.inViewport && vp && (l.y < vp.top + 14 || l.y > vp.bottom - 8))) continue;
      const ds = l.y - pet.y, hg = hGap(pet.x, l);
      if (ds < 16 || ds > 165 || hg > MAX_DX) continue;
      const sc = abs(58 - ds) + hg * 0.45;
      if (sc < bSc) { bSc = sc; best = l; }
    }
    const c = paneCompLedge(t, pId);
    if (!best && c && c !== pet.ledge && c.y - pet.y >= 12 && c.y - pet.y <= 145 && hGap(pet.x, c) <= MAX_DX) best = c;
    if (!best) return false;
    const rec = Boolean(opts.recall ?? pet.recalled), tx = rec && Number.isFinite(pet.recallTargetX) ? cOnL(best, pet.x + clamp(pet.recallTargetX - pet.x, -125, 125), best.scale || 1) : pickRestX(best, pet.x, best.scale || 1, MAX_DX);
    if (!jumpTo(pet, best, tx, now, { durationMs: rec ? 270 : 300, recall: rec })) return false;
    if (rec) pet.recallReactUntil = now + 335;
    return true;
  }

  function handleViewportScroll(pets, t, resAnc, dy, vel, now, pId = 'chat') {
    if (!Array.isArray(pets) || !t) return;
    const pn = (t.panes || []).find((p) => p.id === pId), vp = pn?.scrollRect || t.vpRect, vpEl = pn?.scrollEl || t.viewportEl;
    if (!vp) return;
    if (abs(dy || 0) > 0.05) {
      const seen = new Set();
      for (const arr of [t.ledges, t.textLedges]) for (const l of (arr || [])) if (l?.inViewport && !l.nestedScrollEl && (l.paneId || 'chat') === pId && !seen.has(l)) { seen.add(l); l.y -= dy; }
    }
    const spd = abs(vel || 0), fast = spd >= 220;
    for (const pet of pets) {
      if (!pet?.ledge?.inViewport || (pet.paneId || pet.ledge.paneId || 'chat') !== pId) continue;
      if (pet.state === S.DRAG || pet.state === S.JUMP_ARC || pet.state === S.RECALL_COMPOSER || pet.state === S.TOSS_BALLISTIC || pet.state === S.SQUEEZE_DIVIDER) continue;
      if (vpEl && Number.isFinite(pet.scrollY)) pet.y = pet.scrollY - (Number(vpEl.scrollTop) || 0) + vp.top;
      else { const r = typeof resAnc === 'function' ? resAnc(pet.ledge) : null; pet.y = r?.connected ? r.y : pet.y - dy; }
      const ab = pet.y < vp.top + 12, farA = pet.y < vp.top - 10, bel = pet.y > vp.bottom - 6;
      if (pet.state === S.SLEEP_ON_LINE && (abs(dy) >= 4 || spd >= 24)) {
        Object.assign(pet, { state: S.WAKE_ON_SCROLL, wakeScrollSpeed: spd, wakeUntil: now + (fast ? 320 : 620), pose: fast ? 'wow' : 'yawn', poseUntil: now + (fast ? 320 : 620), sym: fast ? 'bang' : 'q', symUntil: now + 1100, stateChangedAt: now, lastActivityAt: now });
        continue;
      }
      if ((fast && (ab || bel)) || (pet.recalled && !pet.recallSaluted && (ab || bel))) {
        pet.y = clamp(pet.y, vp.top + 18, vp.bottom - 18);
        if (ab && hopDown(pet, t, now, { recall: pet.recalled })) continue;
        fall(pet, now, { vx: rndR(-38, 38), vy: dy > 0 || pet.recalled ? 24 : -16, pose: pet.recalled ? 'balance' : 'wow', sym: pet.recalled ? null : 'sweat' }); continue;
      }
      if (farA || bel) { if (!pet.offscreenAt) { pet.offscreenAt = now; pet.offscreenGraceMs = rndR(1600, 3200); } }
      else {
        pet.offscreenAt = 0;
        if (!pet.recalled && ab && pet.state !== S.WAKE_ON_SCROLL && random() < 0.22 && !hopDown(pet, t, now, { recall: false })) {
          const low = pickLower(t, vp.top + 56, vp.bottom - 24, pet.x, pet.ledge?.paneId || pet.paneId || 'chat');
          if (low) jumpTo(pet, low, pickRestX(low, pet.x, low.scale || 1, MAX_DX), now);
        }
      }
    }
  }

  function pickLower(t, minY, maxY, refX = null, pId = 'chat') {
    const cs = (t?.textLedges || []).filter((l) => (l.paneId || 'chat') === pId && l.y >= minY && l.y <= maxY && (!Number.isFinite(refX) || hGap(refX, l) <= MAX_DX));
    if (cs.length) return cs[Math.floor(random() * min(4, cs.length))];
    const c = paneCompLedge(t, pId);
    return c && (!Number.isFinite(refX) || hGap(refX, c) <= MAX_DX) ? c : null;
  }

  function findDrop(t, x, y, prefT = true) {
    let best = null, bs = Infinity;
    for (const l of (t?.ledges || [])) {
      if (!l || x < l.x1 - 14 || x > l.x2 + 14 || l.y - y < -24) continue;
      const sc = abs(l.y - y) + (l.kind === 'floor' ? 60 : prefT && l.kind !== 'composer' ? 0 : 18);
      if (sc < bs) { bs = sc; best = l; }
    }
    return best || t?.composerLedge || t?.floorLedge || null;
  }

  const nearWall = (t, x, y, d = 26) => (t?.walls || []).find((w) => abs(x - w.x) <= d && y >= w.y1 && y <= w.y2) || null;
  const wallOcc = (w, y, t) => Boolean(w && stMod().inRect(w.x, y, stMod().setRect(t), 18, 10));
  const liveWall = (w, y, t) => {
    if (!w || wallOcc(w, y, t)) return null;
    if (w.compClimb || !Array.isArray(t?.walls) || !t.walls.length) return w;
    const m = t.walls.find((lw) => lw && lw.side === w.side && abs(lw.x - w.x) <= 8 && y >= lw.y1 - 8 && y <= lw.y2 + 8);
    return m || ((t.inSettingsModal || String(w.id || '').startsWith('wall-div-')) ? null : w);
  };

  function chooseAct(pet, all, t, actKey, now) {
    if (!t || pet.recalled) return;
    const pr = ACTIVITY_PRESETS[actKey] || ACTIVITY_PRESETS.balanced;
    const em = getMod('__agPrismMascotRoamEvents'), am = getMod('__agPrismMascotRoamActs'), mm = getMod('__agPrismMascotRoamMedia');
    if (mm?.tryAutonomousImageAction?.(pet, t, { STATES: S, startJumpToLedge: jumpTo }, am, now)) return;
    const den = em?.measureLocalDensity ? em.measureLocalDensity(pet.x, pet.y, pet, all, t) : { textDensity: 2, petCrowd: 0 };
    const quiet = den.textDensity <= 2 && den.petCrowd === 0, sb = am?.getSleepBias ? am.getSleepBias(pet, now) : { waitMul: 1, probBonus: 0 };
    const sWait = (quiet ? pr.sleepAfterMs * 0.72 : pr.sleepAfterMs) * sb.waitMul;
    const rawSp = min(0.82, (quiet ? 0.60 : (den.textDensity >= 5 || den.petCrowd >= 2) ? 0.22 : 0.42) + sb.probBonus);
    if (pet.state === S.IDLE && pet.ledge && now - pet.lastActivityAt > sWait && random() < (pet.ledge.kind === 'composer' ? rawSp * 0.65 : rawSp)) {
      Object.assign(pet, { state: S.SLEEP_ON_LINE, pose: 'sleep', poseUntil: 0, sym: null, symUntil: 0, stateChangedAt: now, nextDecisionAt: now + rndR(quiet ? 12000 : 9000, quiet ? 22000 : 18000) });
      return;
    }
    const sched = () => { pet.nextDecisionAt = now + rndR(pr.roamIntervalMs[0], pr.roamIntervalMs[1]); };
    if (am?.trySignatureIdleAct?.(pet, all, t, now, { activity: actKey })) { sched(); return; }
    const taken = (l, cx) => all.some((o) => o !== pet && o.ledge && abs(o.y - l.y) < 18 && abs(o.x - cx) < 34);
    const occYs = all.filter((o) => o !== pet && o.ledge).map((o) => o.y), sleepy = now - pet.lastActivityAt > pr.sleepAfterMs * 0.62, roll = random();
    if (pet.ledge && roll < 0.44 && pet.ledge.x2 - pet.ledge.x1 > 56) {
      const cx = em?.pickStrollTargetX ? em.pickStrollTargetX(pet, pet.ledge, all, t, ledgeBoundsX) : (() => { const { lo, hi } = ledgeBoundsX(pet.ledge, pet.scale); const st = rndR(24, min(72, hi - lo)); return clamp(pet.x + (random() < 0.5 ? -st : st), lo, hi); })();
      if (abs(cx - pet.x) >= 16 && !taken(pet.ledge, cx)) { Object.assign(pet, { state: S.WALK_LEDGE, walkTargetX: cx, mirror: cx < pet.x, pose: 'walk', poseUntil: 0, stateChangedAt: now }); sched(); return; }
    }
    if (roll < 0.44 + pr.climbChance && t.walls.length) {
      const nw = t.walls.filter((w) => abs(w.x - pet.x) <= 120);
      if (nw.length) {
        const w = nw[Math.floor(random() * nw.length)], jx = w.side === 'left' ? w.x + 14 : w.x - 14;
        jumpTo(pet, { id: w.id, kind: 'wall', inViewport: false, x1: jx - 4, x2: jx + 4, y: clamp(pet.y + rndR(-42, 42), w.y1 + 32, w.y2 - 32), scale: 0.88, _attachWall: w }, jx, now);
        sched(); return;
      }
    }
    const pm = getMod('__agPrismMascotRoamPanes');
    if (pm?.tryCrossPaneSqueeze?.(pet, t, { pickRestX, landPetOnLedge: land, startGentleFall: fall, startJumpToLedge: jumpTo, ledgeBoundsX, STATES: S }, now)) { sched(); return; }
    const curP = pet.ledge?.kind === 'floor' ? (pm?.paneIdAtX?.(t.panes, pet.x) || pet.paneId || 'chat') : (pet.ledge?.paneId || pet.paneId || 'chat');
    if (t.textLedges.length && random() < pr.textHopChance) {
      const maxDy = pet.ledge?.kind === 'composer' ? COMP_DY : MAX_DY;
      const nb = t.textLedges.filter((l) => l !== pet.ledge && (l.paneId || 'chat') === curP && abs(l.y - pet.y) <= maxDy && abs(l.y - pet.y) >= 10 && hGap(pet.x, l) <= MAX_DX);
      const free = nb.filter((l) => !occYs.some((oy) => abs(oy - l.y) < 32)), pool = free.length ? free : nb;
      if (pool.length) {
        const pk = em?.pickWeightedNearbyLedge ? em.pickWeightedNearbyLedge(pet, all, t, pool, sleepy, MAX_DX, ledgeBoundsX) : (() => { const ch = pool[Math.floor(random() * pool.length)]; return { ledge: ch, destX: pickRestX(ch, pet.x, ch.scale || 1, MAX_DX) }; })();
        if (pk?.ledge && abs(pk.destX - pet.x) <= MAX_DX + 2 && !taken(pk.ledge, pk.destX)) { jumpTo(pet, pk.ledge, pk.destX, now); sched(); return; }
      }
    }
    const pc = paneCompLedge(t, curP);
    if (pc && pet.ledge !== pc && abs(pc.y - pet.y) <= 200 && hGap(pet.x, pc) <= MAX_DX) jumpTo(pet, pc, pickRestX(pc, pet.x, 1, MAX_DX), now);
    sched();
  }

  function dropWithRiders(pet, all, now) {
    pet.routeQueue = [];
    fall(pet, now, { vx: 0, vy: 26, pose: 'balance' });
    for (const r of (all || [])) if (r && r.stackedOn === pet.id) { r.stackedOn = null; r.stackUntil = 0; if (r.state !== S.DRAG) fall(r, now, { vx: rndR(-26, 26), vy: 22, pose: 'balance' }); }
  }

  function findLiveSupportLedge(pet, t, paneOv) {
    const list = t?.ledges, pl = pet?.ledge;
    if (!pl || !Array.isArray(list)) return null;
    if (pl.kind === 'floor') return t.floorLedge || null;
    const pP = paneOv || pl.paneId || pet.paneId || 'chat';
    if (pl.kind === 'composer') {
      const ok = (l) => l?.kind === 'composer' && (l.paneId || 'chat') === pP && pet.x >= l.x1 - 6 && pet.x <= l.x2 + 6 && abs(l.y - pet.y) <= 18;
      return list.find(ok) || (ok(t.composerLedge) ? t.composerLedge : null);
    }
    let best = null, bd = 12;
    for (const l of list) {
      if (!l || l.kind === 'floor' || (l.paneId || 'chat') !== pP || pet.x < l.x1 - 4 || pet.x > l.x2 + 4) continue;
      const d = abs(l.y - pet.y);
      if (d <= bd && (!best || (pl.anchorEl && l.anchorEl === pl.anchorEl) || l.id === pl.id || d < bd)) { best = l; bd = d; }
    }
    return best;
  }

  const isGrd = (st) => st === S.IDLE || st === S.SLEEP_ON_LINE || st === S.WALK_LEDGE;
  const dropNow = (p, now) => fall(p, now, { vx: 0, vy: 28, pose: 'balance' });

  function reconcilePetsWithTerrain(pets, t, now, resAnc) {
    if (!Array.isArray(pets) || !t) return;
    for (const pet of pets) {
      if (!pet || pet.stackedOn || pet.imagePhoto || pet.imageSwim || pet.offscreenAt) continue;
      if (pet.state === S.CLIMB_WALL) {
        const lw = liveWall(pet.wall, pet.y, t);
        if (!lw) dropNow(pet, now);
        else pet.wall = lw;
        continue;
      }
      if (!isGrd(pet.state)) continue;
      const live = findLiveSupportLedge(pet, t);
      if (live) {
        if (live.anchorEl && typeof resAnc === 'function' && !resAnc(live, true)?.connected) { dropWithRiders(pet, pets, now); continue; }
        pet.ledge = live; pet.y = live.y; pet.inViewport = Boolean(live.inViewport); pet.x = cOnL(live, pet.x, pet.scale); syncScroll(pet, live, t); continue;
      }
      if (pet.ledge?.anchorEl && typeof resAnc === 'function') {
        const res = resAnc(pet.ledge, true), lVp = pet.ledge.inViewport ? (pet.ledge.paneScrollRect || t.vpRect) : null;
        const occ = pet.ledge.paneId !== 'settings' && pet.ledge.id !== 'settings-roof' && stMod().setCov(pet.x, res?.y ?? pet.y, t);
        if (!occ && res?.connected && res.x2 - res.x1 >= 18 && pet.x >= res.x1 - 4 && pet.x <= res.x2 + 4 && (!lVp || (res.y >= lVp.top - 10 && res.y <= lVp.bottom + 10))) {
          pet.y = pet.ledge.y = res.y; pet.ledge.x1 = res.x1; pet.ledge.x2 = res.x2; syncScroll(pet, pet.ledge, t); continue;
        }
      }
      dropWithRiders(pet, pets, now);
    }
  }

  function verifyGroundedSupport(pet, t, resAnc, all, now, chkAnc) {
    const drop = () => { dropWithRiders(pet, all, now); return false; };
    if (pet.stackedOn) {
      const h = Array.isArray(all) ? all.find((p) => p?.id === pet.stackedOn) : null;
      if (!h || !h.ledge || h.stackedOn || (h.state !== S.IDLE && h.state !== S.SLEEP_ON_LINE)) { pet.stackedOn = null; pet.stackUntil = 0; return drop(); }
      return true;
    }
    if (pet.imagePhoto || pet.imageSwim) return true;
    if (!pet.ledge) return drop();
    const pr = pet.ledge.paneScrollRect || t?.vpRect;
    if (pet.ledge.inViewport && (!pr || pr.width < 80 || pr.height < 60)) return drop();
    if (pet.ledge.anchorEl) {
      if (!chkAnc) return true;
      const res = resAnc(pet.ledge);
      if (!res?.connected || res.x2 - res.x1 < 18 || (!pet.ledge.inViewport && res.y - pet.y > 14)) return drop();
      pet.y = pet.ledge.y = res.y; pet.ledge.x1 = res.x1; pet.ledge.x2 = res.x2;
      const lp = Array.isArray(t?.panes) ? t.panes.find((pn) => pn?.id === (pet.ledge.paneId || 'chat')) : null;
      if ((lp?.rect && (pet.x < lp.rect.left - 4 || pet.x > lp.rect.right + 4)) || pet.x < res.x1 - 4 || pet.x > res.x2 + 4) return drop();
      pet.x = cOnL(pet.ledge, pet.x, pet.scale); syncScroll(pet, pet.ledge, t);
      return true;
    }
    if (pet.ledge.kind === 'floor') return ((t && t.floorLedge === null) || (t?.winH && abs(pet.y - (t.winH - 4)) > 6)) ? drop() : true;
    if (Array.isArray(t?.ledges)) {
      const live = findLiveSupportLedge(pet, t);
      if (!live) return drop();
      pet.ledge = live; pet.y = live.y;
    }
    return true;
  }

  function stepJumpArc(pet, t, resAnc, now, chkAnc) {
    const j = pet.jump;
    if (!j) { pet.state = S.IDLE; return; }
    if (chkAnc && j.targetLedge?.anchorEl) {
      const res = resAnc(j.targetLedge), jvp = j.targetLedge.inViewport ? (j.targetLedge.paneScrollRect || t?.vpRect) : null;
      if (!res?.connected || (j.recall && j.targetLedge.inViewport && (res.y < j.y0 - 6 || (jvp && (res.y < jvp.top + 8 || res.y > jvp.bottom + 8))))) {
        pet.jump = null; pet.routeQueue = [];
        if (j.recall && hopDown(pet, t, now, { recall: true, ignore: j.targetLedge })) return;
        fall(pet, now, { vx: j.recall ? clamp((j.x1 - pet.x) * 0.35, -70, 70) : 0, vy: 36, pose: 'balance', ignoreLedge: j.targetLedge });
        return;
      }
      j.y1 = j.targetLedge.y = res.y; j.targetLedge.x1 = res.x1; j.targetLedge.x2 = res.x2;
      j.x1 = cOnL(j.targetLedge, j.x1, j.targetLedge.scale || 1);
    }
    const el = now - j.startAt;
    if (j.chargeMs > 0 && el < j.chargeMs) {
      const cp = clamp(el / j.chargeMs, 0, 1);
      pet.x = j.x0 + sin(cp * PI * 6) * 1.4; pet.y = j.y0; pet.jellySx = 1 + 0.30 * cp; pet.jellySy = 1 - 0.34 * cp; pet.rot = 0; return;
    }
    if (!j.launched) { j.launched = true; pet.jellySx = pet.jellySy = 1; pet.sqW = -1; pet.sqH = 1; pet.sqUntil = now + 110; pet.pose = 'spinHop'; }
    const p = clamp((el - (j.chargeMs || 0)) / j.dur, 0, 1), ease = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
    pet.x = j.x0 + (j.x1 - j.x0) * ease;
    pet.y = j.y0 + (j.y1 - j.y0) * ease - sin(p * PI) * j.apex;
    pet.rot = j.mantle ? j.rot0 * (1 - ease) : (j.x1 >= j.x0 ? 1 : -1) * sin(p * PI) * 10;
    if (p < 1) return;
    if (j.wallKick) {
      const wk = j.wallKick, hr = t?.habitatRect, nh = wk.side === 'right' && stMod().ownsHab(hr, wk.targetLedge.x1, wk.targetLedge.x2);
      const kA = nh ? max(54, round((pet.y - wk.targetLedge.y) + 28)) : max(24, round((pet.y - wk.targetLedge.y) * 0.5 + 14));
      pet.jellyPop = { startAt: now, dur: 280, axis: 'v', dir: wk.side === 'left' ? -1 : 1, strength: 1 };
      pet.sym = 'spark'; pet.symUntil = now + 760; pet.popUpUntil = now + 340;
      jumpTo(pet, wk.targetLedge, wk.landX, now, { durationMs: nh ? 320 : 250, minApex: kA, recall: j.recall, allowWide: true, onLandPose: 'happy', onLandSym: 'spark', onLandDur: 720 });
      return;
    }
    if (j.targetLedge?._attachWall) {
      const lw = liveWall(j.targetLedge._attachWall, j.y1, t);
      if (lw) startWallClimb(pet, lw, j.y1, now, pet.recallWallPlan?.dir ? { dir: pet.recallWallPlan.dir } : undefined);
      else dropNow(pet, now);
    } else land(pet, j.targetLedge, j.x1, now, { pose: j.onLandPose, sym: j.onLandSym, dur: j.onLandDur, recall: j.recall, terrain: t });
  }

  function stepBallistic(pet, dt, t, resAnc, now) {
    const isG = pet.state === S.FALL_GLIDE, prevY = pet.y;
    pet.vy = min(isG ? (pet.recalled ? 245 : 145) : 780, pet.vy + (isG ? (pet.recalled ? 440 : 260) : 980) * dt);
    pet.vx *= Math.pow(isG ? 0.92 : 0.985, dt * 60);
    pet.x += pet.vx * dt; pet.y += pet.vy * dt;
    pet.rot = isG ? sin(now / 150) * 8 : clamp(pet.vx * 0.04, -22, 22);
    if (!t) return;
    const am = getMod('__agPrismMascotRoamActs'), em = getMod('__agPrismMascotRoamEvents'), sm = getMod('__agPrismMascotRoamStack'), hitVy = pet.vy;
    const sc = clamp(Number(pet.scale) || 1, 0.55, 1.15), padX = max(16, round(20 * sc)), topW = round(28 * sc) + 2;
    const wallBoing = (axis, dir, spd, norm) => {
      if (spd >= 480) am?.triggerImpactDizzy?.(pet, spd, now);
      if (!isG && spd >= 55) {
        const f = clamp(spd / norm, 0, 1);
        Object.assign(pet, { pose: 'wow', poseUntil: now + 680, sym: 'bang', symUntil: now + 700, jellyPop: { startAt: now, dur: round(320 + f * 180), axis, dir, strength: clamp(0.38 + f * 0.55, 0.38, 0.95), mode: 'recoil', cycles: 2.8 } });
      }
    };
    if (pet.x < padX || pet.x > t.winW - padX) {
      const hL = pet.x < padX, hVx = abs(pet.vx);
      pet.x = hL ? padX : t.winW - padX;
      pet.vx = (hL ? 1 : -1) * (isG ? hVx * 0.55 : max(75, hVx * 0.62));
      wallBoing('v', hL ? 1 : -1, hVx, 560);
    }
    if (pet.vy < 0 && pet.y < topW && sm?.hasTopWallAt?.(pet.x, t)) {
      const hVy = abs(pet.vy);
      pet.y = topW; pet.vy = isG ? hVy * 0.45 : max(70, hVy * 0.58);
      wallBoing('h', 1, hVy, 620);
    }
    const floorBounce = (sy, force) => {
      if (force && !isG && hitVy >= 480) am?.triggerImpactDizzy?.(pet, hitVy, now);
      if (force && !isG && !(pet.recoilBounces > 0) && hitVy >= 165) { pet.recoilBounces = hitVy >= 380 ? 2 : 1; pet.recoilStrength = clamp(hitVy / 520, 0.32, 0.92); }
      return pet.recoilBounces > 0 && em?.handleRecoilBounce?.(pet, sy, now);
    };
    if (pet.vy > 0) {
      if (pet.inImageFrameId) {
        const imgF = getMod('__agPrismMascotRoamMedia')?.findImageFrameById?.(t, pet.inImageFrameId)?.floorLedge;
        if (imgF && pet.x >= imgF.x1 - 6 && pet.x <= imgF.x2 + 6 && prevY <= imgF.y + 4 && pet.y >= imgF.y - 2) { land(pet, imgF, pet.x, now, { terrain: t }); return; }
      }
      for (const l of t.ledges) {
        if (!l || l === pet.dropIgnoreLedge || (pet.dropIgnoreLedge && abs(l.y - pet.dropIgnoreY) <= 4 && prevY <= pet.dropIgnoreY + 6) || prevY > l.y + 4 || pet.y < l.y - 2) continue;
        if (l.kind !== 'composer' && (pet.x < l.x1 - 18 || pet.x > l.x2 + 18)) continue;
        if (l.anchorEl) { const lr = resAnc(l); if (!lr?.connected) continue; l.x1 = lr.x1; l.x2 = lr.x2; l.y = lr.y; }
        if (pet.x < l.x1 - 4 || pet.x > l.x2 + 4 || prevY > l.y + 2 || pet.y < l.y - 1) continue;
        if (floorBounce(l.y, l.kind === 'floor')) return;
        land(pet, l, pet.x, now, { terrain: t });
        if (!isG) am?.triggerImpactDizzy?.(pet, hitVy, now);
        return;
      }
    }
    if (pet.y >= t.winH - 4) {
      if (floorBounce(t.winH - 4, true)) return;
      const hitC = (t.ledges || []).find((l) => l?.kind === 'composer' && pet.x >= l.x1 - 8 && pet.x <= l.x2 + 8)
        || (t.composerLedge && pet.x >= t.composerLedge.x1 - 8 && pet.x <= t.composerLedge.x2 + 8 ? t.composerLedge : null);
      land(pet, hitC || t.floorLedge || t.composerLedge, hitC ? cOnL(hitC, pet.x, pet.scale) : clamp(pet.x, padX, t.winW - padX), now, { terrain: t });
    }
  }

  function stepPet(pet, dtSec, t, resAnc, all, opts = {}) {
    const now = Number(opts.now) || Date.now(), dt = clamp(dtSec, 0.0005, 0.06), actKey = opts.activity || 'balanced', chkAnc = opts.checkAnchor !== false;
    pet.scale += (pet.targetScale - pet.scale) * (1 - Math.exp(-10 * dt));
    if (abs(pet.targetScale - pet.scale) < 0.005) pet.scale = pet.targetScale;
    if (pet.sqUntil && now >= pet.sqUntil) { pet.sqW = pet.sqH = pet.sqUntil = 0; }
    if (pet.symUntil && now >= pet.symUntil) { pet.sym = null; pet.symUntil = 0; }
    if (pet.poseUntil && now >= pet.poseUntil && pet.state === S.IDLE) { pet.pose = 'idle'; pet.poseUntil = pet.rot = 0; }

    if (isGrd(pet.state) && !verifyGroundedSupport(pet, t, resAnc, all, now, chkAnc)) return;
    if (pet.offscreenAt && !pet.recalled && now - pet.offscreenAt >= pet.offscreenGraceMs) {
      pet.offscreenAt = 0;
      const vp = t?.vpRect;
      if (vp) { pet.x = clamp(pet.x, vp.left + 32, vp.right - 32); pet.y = vp.top + 14; }
      fall(pet, now, { vx: rndR(-24, 24), vy: 22, pose: 'balance' }); return;
    }

    if (pet.state === S.DRAG) { if (!(pet.dragPress?.pen > 0.22)) pet.pose = 'dangle'; return; }
    if (pet.state === S.SQUEEZE_DIVIDER) { const pm = getMod('__agPrismMascotRoamPanes'); if (pm?.stepDividerSqueeze) pm.stepDividerSqueeze(pet, now, { STATES: S, landPetOnLedge: land, startGentleFall: fall }, t); else pet.state = S.IDLE; return; }
    if (pet.state === S.WEDGE_GAP) { const sm = getMod('__agPrismMascotRoamStack'); if (sm?.stepGapWedge) sm.stepGapWedge(pet, now, { STATES: S, ledgeBoundsX, startJumpToLedge: jumpTo }, t); else pet.state = S.IDLE; return; }
    if (pet.state === S.WAKE_ON_SCROLL) {
      if (now >= pet.wakeUntil) {
        if (hopDown(pet, t, now, { recall: pet.recalled })) return;
        const vp = pet.ledge?.paneScrollRect || t?.vpRect;
        if (pet.wakeScrollSpeed >= 180 && (!vp || pet.y < vp.top + 24 || pet.y > vp.bottom - 20)) { fall(pet, now, { vx: rndR(-30, 30), vy: 24, pose: 'balance', sym: 'sweat' }); return; }
        pet.state = S.IDLE; pet.pose = 'idle';
      }
      return;
    }
    if (pet.state === S.JUMP_ARC || pet.state === S.RECALL_COMPOSER) { stepJumpArc(pet, t, resAnc, now, chkAnc); return; }
    if (pet.state === S.FALL_GLIDE || pet.state === S.TOSS_BALLISTIC) { stepBallistic(pet, dt, t, resAnc, now); return; }
    if (pet.state === S.CLIMB_WALL) {
      const w = liveWall(pet.wall, pet.y, t);
      if (!w) { dropNow(pet, now); return; }
      pet.wall = w;
      pet.y += pet.climbDir * (pet.recalled ? (pet.climbDir > 0 ? 180 : 145) : 42) * dt; pet.pose = 'walk';
      if (pet.y <= w.y1 + 24) { pet.y = w.y1 + 24; pet.climbDir = 1; }
      if (pet.y >= w.y2 - 24) { pet.y = w.y2 - 24; pet.climbDir = -1; }
      if (w.compClimb && !pet.recalled && finishComposerWallClimb(pet, t, now, { fromRight: w.fromRight })) return;
      if (now >= pet.climbUntil) {
        const tgt = pickLower(t, max(60, pet.y - 120), min(t.winH - 40, pet.y + 180), pet.x, pet.paneId || 'chat');
        if (tgt && jumpTo(pet, tgt, pickRestX(tgt, pet.x, tgt.scale || 1, MAX_DX), now)) return;
        fall(pet, now);
      }
      return;
    }
    if (pet.state === S.WALK_LEDGE) {
      const l = pet.ledge;
      if (!l) { pet.state = S.IDLE; return; }
      const rec = Boolean(pet.recalled && Number.isFinite(pet.recallTargetX)), spd = (rec ? 285 : 36) * clamp(pet.scale, rec ? 0.85 : 0.65, 1.08);
      const tx = cOnL(l, pet.walkTargetX, pet.scale), dx = tx - pet.x;
      if (abs(dx) <= spd * dt + 2) { pet.x = tx; pet.state = S.IDLE; pet.pose = 'idle'; pet.stateChangedAt = now; }
      else { const d = dx > 0 ? 1 : -1; pet.x = cOnL(l, pet.x + d * spd * dt, pet.scale); pet.mirror = d < 0; pet.pose = 'walk'; }
      syncScroll(pet, pet.ledge, t);
      return;
    }
    if (pet.state === S.IDLE && Array.isArray(pet.routeQueue) && pet.routeQueue.length > 0 && now >= pet.routePauseUntil) {
      const ns = pet.routeQueue.shift(), cp = pet.ledge?.paneId || pet.paneId || 'chat', np = ns?.ledge?.paneId || 'chat';
      if (ns?.ledge && (ns.recall || (cp === np && abs(ns.x - pet.x) <= MAX_DX + 10))) {
        jumpTo(pet, ns.ledge, ns.x, now, { onLandPose: ns.onLandPose, onLandSym: ns.onLandSym, onLandDur: ns.onLandDur, recall: ns.recall });
        return;
      }
      pet.routeQueue = [];
    }
    if (!pet.recalled && !pet.crossPlan && !pet.viewDocked && !opts.paused && now >= pet.nextDecisionAt) {
      if (pet.state === S.SLEEP_ON_LINE) {
        const sw = pet.kind === 'whale' && random() < 0.45;
        Object.assign(pet, { state: S.IDLE, pose: sw ? 'whaleSpout' : 'yawn', poseUntil: now + (sw ? 1600 : 1100), sym: sw ? 'spark' : 'tilde', symUntil: now + (sw ? 1500 : 900), lastActivityAt: now, nextDecisionAt: now + rndR(3500, 7500) });
      } else if (pet.state === S.IDLE && (!pet.poseUntil || now >= pet.poseUntil) && !(pet.sulkUntil > now) && !(pet.dizzyUntil > now) && !pet.deepThink) {
        chooseAct(pet, all, t, actKey, now);
      }
    }
  }

  function releaseDrag(pet, vx, vy, t, now) {
    if (!pet) return;
    if (Math.hypot(vx, vy) < 220) {
      const drop = findDrop(t, pet.x, pet.y, true);
      if (drop && drop.kind !== 'floor' && abs(drop.y - pet.y) <= 3 && pet.x >= drop.x1 - 4 && pet.x <= drop.x2 + 4) { land(pet, drop, pet.x, now, { terrain: t }); return; }
      const nw = nearWall(t, pet.x, pet.y, 14);
      if (nw && (nw.id === 'wall-left' || nw.id === 'wall-right')) { startWallClimb(pet, nw, pet.y, now); return; }
      fall(pet, now, { vx: vx * 0.25, vy: 24, pose: 'balance' }); return;
    }
    Object.assign(pet, { state: S.TOSS_BALLISTIC, ledge: null, wall: null, inViewport: false, vx: clamp(vx, -560, 560), vy: clamp(vy, -620, 420), pose: 'dangle', sym: 'bang', symUntil: now + 900, stateChangedAt: now, lastActivityAt: now });
  }

  return {
    STATES: S, ACTIVITY_PRESETS, MAX_SINGLE_HOP_DY: MAX_DY, MAX_SINGLE_HOP_DX: MAX_DX, ledgeBoundsX, clampOnLedge: cOnL, liveWall,
    createPetEntity, pickRestX, startJumpToLedge: jumpTo, finishComposerWallClimb, navigateToLedge, startWallClimb, startGentleFall: fall,
    landPetOnLedge: land, handleViewportScroll, dropWithRiders, findLiveSupportLedge, reconcilePetsWithTerrain, stepPet, releaseDrag,
  };
});
