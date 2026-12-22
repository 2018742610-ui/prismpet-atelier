// Ch30 Native Antigravity Host-Event Bridge (restores turn-complete celebrations, streaming poses, slash theaters & typing reactions)
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root && typeof root === 'object') root.__agPrismMascotRoamEvents = api;
  if (typeof window !== 'undefined' && window && window !== root) window.__agPrismMascotRoamEvents = api;
})(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  const { abs, floor, max, min, round, sin, PI } = Math;
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

  const CAMP_TO_KIND = Object.freeze({ claude: 'clawd', gemini: 'cat', gpt: 'dragon', openai: 'dragon', deepseek: 'whale', antigravity: 'cat' });

  function resolveWorkers(pets, camp) {
    if (!Array.isArray(pets) || !pets.length) return [];
    const wantKind = CAMP_TO_KIND[String(camp || 'gemini').toLowerCase()] || 'cat';
    const matched = pets.filter((p) => p.kind === wantKind);
    return matched.length ? matched : [pets[0]];
  }

  function startInPlaceHop(pet, now, opts = {}) {
    if (!pet) return;
    pet.hop = { startAt: now + max(0, Number(opts.delayMs) || 0), dur: max(240, Number(opts.dur) || 440), amp: clamp(Number(opts.amp) || 14, 6, 24), bounces: clamp(Number(opts.bounces) || 1, 1, 2) };
  }

  function evalInPlaceHop(pet, now) {
    const h = pet?.hop, z = { offsetY: 0, sqW: 0, sqH: 0 };
    if (!h) return z;
    const el = now - h.startAt;
    if (el < 0) return z;
    if (el >= h.dur * h.bounces) { pet.hop = null; return z; }
    const lt = (el % h.dur) / h.dur, sc = floor(el / h.dur) === 0 ? 1 : 0.72;
    if (lt < 0.14 || lt > 0.86) return { offsetY: 0, sqW: 2, sqH: -1 };
    const at = (lt - 0.14) / 0.72;
    return { offsetY: -sin(at * PI) * h.amp * sc, sqW: at < 0.25 ? -1 : 0, sqH: at < 0.25 ? 1 : 0 };
  }

  function applyPoseClip(pet, pose, durMs, now, tickIdx, opts = {}) {
    if (!pet) return;
    if (pet.state === 'SLEEP_ON_LINE') pet.state = 'IDLE';
    pet.pose = pose; pet.poseUntil = now + durMs; pet.poseStartTick = tickIdx; pet.lastActivityAt = now;
    if (opts.sym !== undefined) { pet.sym = opts.sym; pet.symUntil = opts.sym ? now + (opts.symDur || durMs) : 0; }
    if (Number.isFinite(opts.rot)) pet.rot = opts.rot;
    if (opts.sqW || opts.sqH) { pet.sqW = opts.sqW || 0; pet.sqH = opts.sqH || 0; pet.sqUntil = now + (opts.sqDur || 160); }
    if (pet.nextDecisionAt < now + durMs + 1400) pet.nextDecisionAt = now + durMs + 1400;
  }

  function createHostEventBridge(ctx) {
    const { getPets, getTick } = ctx, isRM = ctx.isReducedMotion || (() => false), recBond = ctx.recordBond || (() => {}), schSem = ctx.scheduleSemantic || (() => {});
    let hs = { streaming: false, hasError: false, camp: 'gemini' }, lastAt = 0, stAt = 0, stTmr = 0, semTmr = 0, lastEv = { name: '', at: 0 };

    function celeb(kind, now) {
      const pets = getPets();
      if (!pets.length || now - lastAt < 700) return false;
      lastAt = now; clearTimeout(stTmr); stTmr = 0;
      const tick = getTick(), rm = isRM(), lg = kind === 'aura-complete', dur = lg ? 2400 : 1850;
      const am = (typeof window !== 'undefined' && window.__agPrismMascotRoamActs) || globalThis.__agPrismMascotRoamActs;
      for (let i = 0; i < pets.length; i++) {
        const p = pets[i], k = p.kind;
        if (p.state === 'DRAG') continue;
        const pose = k === 'whale' ? 'whaleSpout' : lg ? 'cheerSticks' : k === 'dragon' ? 'dragonFlame' : k === 'clawd' ? 'salute' : 'happy';
        const sym = k === 'clawd' ? 'heart' : (k === 'dragon' || k === 'whale' || k === 'cat') ? 'spark' : (i % 2 === 0 ? 'heart' : 'spark');
        if (k === 'whale') am?.triggerIdeaBulb?.(p, now, 950);
        applyPoseClip(p, pose, dur, now, tick, { sym, symDur: dur, rot: 0 });
        if (!rm) startInPlaceHop(p, now, { delayMs: i * 70, dur: lg ? 420 : 400, amp: lg ? 17 : 13, bounces: lg ? 2 : 1 });
      }
      recBond(lg ? 'aura-complete' : 'task_complete', pets.length > 2 ? 'multi' : pets[0].kind);
      clearTimeout(semTmr);
      semTmr = setTimeout(() => { semTmr = 0; schSem('assistant-complete'); }, dur + 180);
      return true;
    }

    function runSlash(raw, now) {
      const nm = String(raw || '').replace(/^\/+/, '').trim().toLowerCase().replace(/^swarm$/, 'teamwork'), pets = getPets();
      if (!nm || !pets.length) return false;
      const tick = getTick(), rm = isRM(), wks = resolveWorkers(pets, hs.camp), ws = new Set(wks), pts = pets.filter((p) => !ws.has(p));
      const sp = { plan: { w: 'slashPlan', p: 'tilt', pSym: 'q', dur: 2600 }, goal: { w: 'slashGoal', p: 'salute', pSym: 'spark', dur: 2600 }, boost: { w: 'slashBoost', p: 'wow', pSym: 'spark', dur: 2600, hop: 1 }, teamwork: { w: 'slashTeam', p: 'salute', pSym: 'spark', dur: 2800, hop: 1 }, browser: { w: 'slashBrowser', p: 'wow', pSym: 'spark', dur: 2600 }, compact: { w: 'slashCompact', p: 'slashCompact', pSym: 'spark', dur: 2600 }, schedule: { w: 'slashSchedule', p: 'lookNod', pSym: 'note', dur: 2600 }, 'grill-me': { w: 'slashGrill', p: 'lookNod', pSym: 'q', dur: 2600 }, learn: { w: 'slashLearnBulb', p: 'slashLearnBook', pSym: 'spark', dur: 2600 } }[nm];
      if (!sp) return false;
      const lp = (el, b) => (nm === 'learn' && (el.kind === 'cat' || el.kind === 'dragon') ? 'slashLearnBook' : b);
      for (const w of wks) if (w.state !== 'DRAG') { applyPoseClip(w, lp(w, sp.w), sp.dur, now, tick, { sym: 'spark' }); if (sp.hop && !rm) startInPlaceHop(w, now, { dur: 420, amp: 15 }); }
      for (const p of pts) if (p.state !== 'DRAG') applyPoseClip(p, lp(p, sp.p), sp.dur - 200, now, tick, { sym: sp.pSym });
      recBond('slash:' + nm, wks[0]?.kind || 'multi');
      return true;
    }

    function onHostEvent(evName, pl = {}) {
      const nm = String(evName || ''), now = Date.now(), pets = getPets();
      if (!nm || !pets.length) return false;
      lastEv = { name: nm, at: now };
      const tick = getTick(), rm = isRM(), wks = resolveWorkers(pets, hs.camp), ws = new Set(wks), pts = pets.filter((p) => !ws.has(p));
      const act = (list, fn) => { for (const p of list) if (p.state !== 'DRAG') fn(p); return true; };
      if (nm === 'aura-complete') return celeb('aura-complete', now);
      if (nm === 'complete' || nm === 'streamDone') {
        if (nm === 'streamDone' && pl?.error) { lastAt = now; clearTimeout(stTmr); stTmr = 0; return act(pets, (p) => applyPoseClip(p, 'worry', 2000, now, tick, { sym: 'sweat', sqW: 2, sqH: -1 })); }
        return celeb((Number(pl?.durationMs) || 0) >= 15000 ? 'aura-complete' : 'complete', now);
      }
      if (nm === 'slash-cmd') return runSlash(pl?.cmd, now) || onHostEvent('send', pl);
      if (nm === 'send') {
        act(wks, (w) => { applyPoseClip(w, 'salute', 1100, now, tick, { sym: 'spark' }); if (!rm) startInPlaceHop(w, now, { dur: 320, amp: 9 }); });
        return act(pts, (p) => applyPoseClip(p, 'lookNod', 1100, now, tick));
      }
      if (nm === 'files-changed') return act(wks, (w) => applyPoseClip(w, 'salute', 950, now, tick, { sym: 'spark' }));
      if (nm === 'code-copied') return act(wks, (w) => applyPoseClip(w, w.pose || 'idle', 900, now, tick, { sym: 'note', sqW: 1, sqH: -1, sqDur: 180 }));
      if (nm === 'effort-tier') {
        const tr = String(pl?.tier || '').toLowerCase();
        return (tr === 'high' || tr === 'xhigh') && act(wks, (w) => { applyPoseClip(w, 'slashBoost', 2200, now, tick, { sym: 'spark' }); if (!rm) startInPlaceHop(w, now, { dur: 380, amp: 13 }); });
      }
      if (nm === 'vial-high') {
        const lm = pets.reduce((b, c) => (c.x < b.x ? c : b), pets[0]);
        if (lm && lm.state !== 'DRAG') applyPoseClip(lm, 'worry', 2200, now, tick, { sym: 'sweat' });
        return true;
      }
      if (nm === 'model-shift' || nm === 'orchestrator' || nm === 'vial-opened') return (nm !== 'orchestrator' || Boolean(pl?.on)) && act(nm === 'model-shift' ? wks : pets, (p) => applyPoseClip(p, 'gaze', 900, now, tick, { sym: 'spark' }));
      if (nm === 'ripple') {
        const rx = Number(pl?.x);
        if (!Number.isFinite(rx)) return false;
        for (const p of pets) if (p.state === 'IDLE' && (!p.poseUntil || now >= p.poseUntil)) { p.mirror = rx < p.x; applyPoseClip(p, 'gaze', 650, now, tick); }
        return true;
      }
      return false;
    }

    function onHostState(ns = {}) {
      if (!ns || typeof ns !== 'object') return;
      const now = Date.now(), pSt = hs.streaming, nSt = ns.streaming !== undefined ? Boolean(ns.streaming) : pSt;
      hs = { streaming: nSt, hasError: ns.hasError !== undefined ? Boolean(ns.hasError) : hs.hasError, camp: ns.camp ? String(ns.camp) : hs.camp };
      if (nSt && !pSt) {
        stAt = now; clearTimeout(stTmr); stTmr = 0;
        for (const p of getPets()) if (p.state === 'SLEEP_ON_LINE') Object.assign(p, { state: 'IDLE', pose: 'idle', sym: null, symUntil: 0 });
      } else if (!nSt && pSt) {
        const dur = stAt > 0 ? now - stAt : 0;
        stAt = 0; clearTimeout(stTmr);
        stTmr = setTimeout(() => {
          stTmr = 0; const en = Date.now();
          if (en - lastAt < 700) return;
          if (hs.hasError) onHostEvent('streamDone', { error: true, durationMs: dur });
          else celeb(dur >= 15000 ? 'aura-complete' : 'complete', en);
        }, 180);
      }
    }

    const onStreamAttrChange = (s) => onHostState({ streaming: Boolean(s) });
    function onUserType(text = '') {
      const pets = getPets();
      if (!pets.length) return;
      const now = Date.now(), tick = getTick(), s = typeof text === 'string' ? text : '';
      const tail = (s.length > 16 ? s.slice(-16) : s).trimEnd().slice(-4), isQ = /[?？]$/.test(tail), isB = /[!！]$/.test(tail);
      for (const w of resolveWorkers(pets, hs.camp)) {
        if (w.state !== 'IDLE' && w.state !== 'SLEEP_ON_LINE') continue;
        if (isQ) applyPoseClip(w, 'tilt', 780, now, tick, { sym: 'q', rot: -9 });
        else if (isB) applyPoseClip(w, 'wow', 750, now, tick, { sym: 'bang', rot: 0 });
        else if (!w.poseUntil || now >= w.poseUntil || w.pose === 'write') applyPoseClip(w, 'write', 1200, now, tick, { sqW: 1, sqH: -1, sqDur: 120, rot: 0 });
      }
    }
    function syncStreamingIdlePoses(now) {
      const pets = getPets();
      if (!pets.length) return;
      if (!hs.streaming && !hs.hasError) {
        for (const p of pets) if (p.state === 'IDLE' && (!p.poseUntil || now >= p.poseUntil) && (p.pose === 'write' || p.pose === 'angry')) p.pose = 'idle';
        return;
      }
      const ws = new Set(resolveWorkers(pets, hs.camp));
      for (const p of pets) if (p.state === 'IDLE' && (!p.poseUntil || now >= p.poseUntil) && ws.has(p)) p.pose = hs.hasError ? 'angry' : 'write';
    }
    const dispose = () => { clearTimeout(stTmr); clearTimeout(semTmr); stTmr = semTmr = 0; };
    return { onHostEvent, onHostState, onStreamAttrChange, onUserType, syncStreamingIdlePoses, getHostState: () => ({ ...hs, lastEvent: { ...lastEv }, lastCompleteAt: lastAt }), dispose };
  }

  function planCozyRecallTargets(pets, comp, terrain, stackMod) {
    const out = new Map();
    if (!Array.isArray(pets) || !pets.length || !comp) return out;
    const sc = clamp(Number(comp.scale) || 1, 0.72, 1), pad = round(14 * sc), lo = comp.x1 + pad, rawHi = comp.x2 - pad;
    const re = terrain?.habitatRect ? max(lo, min(rawHi, terrain.habitatRect.left - round(18 * sc))) : max(lo, rawHi - 8);
    const n = pets.length, gap = n > 1 ? min(round(48 * sc), max(24, floor(max(0, re - lo) / (n - 1)))) : 48;
    const ord = pets.slice().sort((a, b) => (b.x || 0) - (a.x || 0));
    for (let i = 0; i < n; i++) {
      const rx = clamp(re - i * gap, lo, re);
      out.set(ord[i].id, stackMod?.avoidHabitatX ? stackMod.avoidHabitatX(rx, comp, terrain, sc) : rx);
    }
    return out;
  }

  function startActiveRecall(pets, terrain, physics, panesMod, stackMod, now) {
    const comp = terrain?.composerLedge || terrain?.floorLedge;
    if (!Array.isArray(pets) || !pets.length || !comp || !physics) return false;
    const S = physics.STATES, targets = planCozyRecallTargets(pets, comp, terrain, stackMod);
    const ord = pets.slice().sort((a, b) => (b.x || 0) - (a.x || 0));
    for (let i = 0; i < ord.length; i++) {
      const p = ord[i], tx = targets.get(p.id) ?? comp.x2 - 36;
      Object.assign(p, { recalled: true, recallTargetX: tx, recallSaluted: false, recallGapTries: 0, recallWallPlan: null, crossPlan: null, offscreenAt: 0, recallReactUntil: now + 90 + i * 85, routeQueue: [], stackedOn: null, stackUntil: 0, mirror: tx < p.x, pose: 'wow', poseUntil: now + 520, sym: 'bang', symUntil: now + 560, sqW: -1, sqH: 1, sqUntil: now + 110 });
      if (p.state === S.SLEEP_ON_LINE || p.state === S.WALK_LEDGE || p.state === S.WAKE_ON_SCROLL) { p.state = S.IDLE; p.stateChangedAt = now; }
    }
    return true;
  }

  function stepRecallHoming(pet, terrain, physics, panesMod, stackMod, now) {
    if (!pet || !pet.recalled || pet.recallSaluted || !Number.isFinite(pet.recallTargetX) || !physics) return false;
    const S = physics.STATES;
    if (pet.state === S.DRAG || pet.state === S.JUMP_ARC || pet.state === S.RECALL_COMPOSER ||
        pet.state === S.FALL_GLIDE || pet.state === S.TOSS_BALLISTIC ||
        pet.state === S.SQUEEZE_DIVIDER || pet.state === S.WEDGE_GAP) return false;
    const comp = terrain?.composerLedge || terrain?.floorLedge;
    if (!comp) return false;
    const tx = stackMod?.avoidHabitatX ? stackMod.avoidHabitatX(pet.recallTargetX, comp, terrain, pet.scale) : pet.recallTargetX;
    const onHomeComp = Boolean(pet.ledge?.kind === 'composer' && (pet.ledge.paneId || 'chat') === (comp.paneId || 'chat'));
    if (pet.state === S.WALK_LEDGE) {
      if (onHomeComp || (!terrain.composerLedge && pet.ledge?.kind === 'floor')) pet.walkTargetX = physics.clampOnLedge(pet.ledge, tx, pet.scale);
      return false;
    }

    if (pet.state === S.CLIMB_WALL) {
      const plan = pet.recallWallPlan, isDown = plan ? plan.dir === 1 : (!pet.wall?.compClimb && pet.y < comp.y - 12);
      pet.climbDir = isDown ? 1 : -1; pet.climbUntil = now + 4000;
      const fromRight = plan ? plan.side === 'right' : (pet.wall?.compClimb ? Boolean(pet.wall.fromRight) : (pet.wall?.side === 'right' || pet.x > comp.x2));
      if (physics.finishComposerWallClimb?.(pet, terrain, now, { recall: true, fromRight, isDownSlide: isDown })) return true;
      if (isDown && pet.y >= (terrain.winH || 900) - 34) {
        pet.recallWallPlan = null;
        physics.startGentleFall(pet, now, { vx: pet.x < comp.x1 ? 45 : pet.x > comp.x2 ? -45 : 0, vy: 28, pose: 'balance' });
        return true;
      }
      return false;
    }
    if (now < (pet.recallReactUntil || 0)) return false;

    // 1) Already on primary composer roof (or window floor on composer-less pages) -> trot into cozy right-side huddle & salute!
    if (onHomeComp || (!terrain.composerLedge && pet.ledge?.kind === 'floor')) {
      pet.recallGapTries = 0; pet.recallWallPlan = null;
      if (abs(tx - pet.x) <= 10) {
        pet.recallSaluted = true;
        pet.pose = 'salute'; pet.poseUntil = now + 1200;
        pet.sym = 'spark'; pet.symUntil = now + 1100;
        pet.mirror = false;
        return true;
      }
      pet.state = S.WALK_LEDGE;
      pet.walkTargetX = physics.clampOnLedge(pet.ledge, tx, pet.scale);
      pet.mirror = tx < pet.x;
      pet.pose = 'walk';
      pet.stateChangedAt = now;
      return true;
    }

    // 2) Strategy 2B: In left sidebar or right aux pane -> if chat text/composer is within <=135px across divider,
    // jelly-cross at matching height; on wide screens (>135px blank margin), descend cleanly to bottom floor,
    // squeeze across divider at floor level (0px air gap!), then trot across floor to composer!
    const inVp = (l, r) => !l.inViewport || !r || (l.y >= r.top + 8 && l.y <= r.bottom - 6);
    const curPane = pet.ledge?.kind === 'floor'
      ? (panesMod?.paneIdAtX?.(terrain.panes, pet.x) || pet.paneId || 'chat')
      : (pet.ledge?.paneId || pet.paneId || panesMod?.paneIdAtX?.(terrain.panes, pet.x) || 'chat');
    if (curPane !== 'chat' && panesMod) {
      const div = panesMod.findDividerBetween?.(terrain.dividers, curPane, 'chat');
      if (div) {
        const go = (x) => { pet.state = S.WALK_LEDGE; pet.walkTargetX = x; pet.mirror = x < pet.x; pet.pose = 'walk'; pet.stateChangedAt = now; return true; };
        if (pet.ledge?.kind === 'floor') {
          const dir = div.rightPane === 'chat' ? 1 : -1, wx = div.x - dir * 16;
          if (abs(pet.x - wx) > 12) return go(wx);
          panesMod.startDividerSqueeze(pet, div, terrain.floorLedge, div.x + dir * 24, now, { recall: true, dur: 340, otherPane: 'chat' });
          pet.recallReactUntil = now + 375;
          return true;
        }
        if (pet.ledge) {
          const { lo, hi } = physics.ledgeBoundsX(pet.ledge, pet.scale), nx = div.x > pet.x ? hi : lo;
          if (abs(div.x - pet.x) > 42 && abs(nx - pet.x) > 14) return go(nx);
        }
        const nearDiv = abs(div.x - pet.x) <= 135;
        const compGap = comp.x1 > div.x ? comp.x1 - div.x : comp.x2 < div.x ? div.x - comp.x2 : 0;
        const chatLines = nearDiv ? (terrain.textLedges || []).filter((l) => (l.paneId || 'chat') === 'chat' && inVp(l, terrain.vpRect)) : [];
        let entry = null, bestScore = Infinity;
        for (let i = 0; i < chatLines.length; i++) {
          const l = chatLines[i], dy = l.y - pet.y;
          if (dy < -42 || dy > 86) continue;
          const gd = l.x1 > div.x ? l.x1 - div.x : l.x2 < div.x ? div.x - l.x2 : 0;
          if (gd > 135) continue;
          const sc = abs(dy) + gd * 0.4;
          if (sc < bestScore) { bestScore = sc; entry = l; }
        }
        const destLedge = nearDiv ? ((compGap <= 135 && abs(comp.y - pet.y) <= 95) ? comp : entry) : null;
        if (!destLedge) {
          const sp = (terrain.panes || []).find((pn) => pn?.id === curPane)?.scrollRect;
          const sb = (terrain.textLedges || []).filter((l) => l && l !== pet.ledge && (l.paneId || 'chat') === curPane && inVp(l, sp) && l.y - pet.y >= 16 && l.y - pet.y <= 84);
          if (sb.length) {
            const nxt = sb[sb.length - 1], { lo: sLo, hi: sHi } = physics.ledgeBoundsX(nxt, nxt.scale || 1);
            physics.startJumpToLedge(pet, nxt, clamp(div.x > pet.x ? sHi : sLo, sLo, sHi), now, { durationMs: 265, recall: true });
            pet.recallReactUntil = now + 330;
            return true;
          }
          const offVx = pet.ledge?.kind === 'composer' ? (div.x >= pet.x ? 140 : -140) : 0;
          physics.startGentleFall(pet, now, { vx: offVx, vy: offVx ? -95 : -70, pose: 'balance', ignoreLedge: pet.ledge });
          pet.recallReactUntil = now + 250;
          return true;
        }
        const { lo: dLo, hi: dHi } = physics.ledgeBoundsX(destLedge, destLedge.scale || 1);
        const rawX = destLedge === comp ? clamp(div.x > (comp.x1 + comp.x2) * 0.5 ? dHi - 16 : dLo + 16, dLo, dHi) : clamp(div.x, dLo, dHi);
        const entryX = destLedge === comp && stackMod?.avoidHabitatX ? stackMod.avoidHabitatX(rawX, comp, terrain, destLedge.scale || 1) : rawX;
        panesMod.startDividerSqueeze(pet, div, destLedge, entryX, now, { recall: true, dur: 340, otherPane: 'chat' });
        pet.recallReactUntil = now + 375;
        return true;
      }
    }

    // 3) On bottom floor beside composer -> Point 3 smart 3-tier composer ascent (regular hop / wall-kick / side-wall climb)
    if (pet.ledge?.kind === 'floor') {
      const stMod = (typeof window !== 'undefined' && window.__agPrismMascotRoamStyles) || globalThis.__agPrismMascotRoamStyles;
      if (stMod?.stepFloorComposerAscent?.(pet, terrain, physics, stackMod, now, { recall: true })) return true;
    }

    const chatLines = (terrain.textLedges || []).filter((l) => l && l !== pet.ledge && (l.paneId || 'chat') === 'chat' && inVp(l, terrain.vpRect));
    if (comp.y - pet.y <= 95 && pet.x >= comp.x1 - 125 && pet.x <= comp.x2 + 125) {
      const sx = physics.clampOnLedge(comp, pet.x + clamp(tx - pet.x, -125, 125), pet.scale);
      physics.startJumpToLedge(pet, comp, stackMod?.avoidHabitatX ? stackMod.avoidHabitatX(sx, comp, terrain, pet.scale) : sx, now, { durationMs: 285, recall: true });
      pet.recallReactUntil = now + 350; return true;
    }
    let nextL = null, bestSc = Infinity, anyB = null, anyBDy = Infinity;
    for (let i = 0; i < chatLines.length; i++) {
      const l = chatLines[i], ds = l.y - pet.y;
      if (ds < 16 || ds > 104) continue;
      if (ds < anyBDy) { anyBDy = ds; anyB = l; }
      const hg = pet.x < l.x1 ? l.x1 - pet.x : pet.x > l.x2 ? pet.x - l.x2 : 0;
      if (hg > 125) continue;
      const sc = abs(58 - ds) + hg * 0.45;
      if (sc < bestSc) { bestSc = sc; nextL = l; }
    }
    if (nextL) {
      const { lo, hi } = physics.ledgeBoundsX(nextL, nextL.scale || 1);
      physics.startJumpToLedge(pet, nextL, clamp(pet.x + clamp(tx - pet.x, -125, 125), lo, hi), now, { durationMs: 270, recall: true });
      pet.recallReactUntil = now + 335; return true;
    }
    const walkTo = (x) => { pet.state = S.WALK_LEDGE; pet.walkTargetX = x; pet.mirror = x < pet.x; pet.pose = 'walk'; pet.stateChangedAt = now; return true; };
    if (!pet.recallWallPlan && anyB && pet.ledge) {
      const { lo, hi } = physics.ledgeBoundsX(pet.ledge, pet.scale), te = clamp((anyB.x1 + anyB.x2) * 0.5, lo, hi);
      const eg = te < anyB.x1 ? anyB.x1 - te : te > anyB.x2 ? te - anyB.x2 : 0;
      if (eg <= 210 && abs(te - pet.x) >= 18) return walkTo(te);
    }
    const cp = (terrain.panes || []).find((pn) => pn?.id === 'chat');
    const lw = cp?.rect ? cp.rect.left : 0, rw = cp?.rect ? cp.rect.right : (terrain.winW || 1200);
    const dL = abs(pet.x - lw), dR = abs(rw - pet.x), side = dL <= dR ? 'left' : 'right', wx = side === 'left' ? lw : rw, nd = min(dL, dR);
    if (nd <= 210 && comp.y - pet.y > 105 && (pet.recallWallPlan?.dir === 1 || Math.random() < 0.48)) {
      const sw = { id: `recall-slide-${side}`, side, x: wx, y1: 40, y2: (terrain.winH || 900) - 4 }, jx = side === 'left' ? wx + 14 : wx - 14;
      if (nd > 125 && pet.ledge) {
        const { lo, hi } = physics.ledgeBoundsX(pet.ledge, pet.scale), ex = side === 'left' ? lo : hi;
        if (abs(jx - ex) <= 135 && abs(ex - pet.x) >= 16) { pet.recallWallPlan = { stage: 'slide_wall', side, wallX: wx, dir: 1 }; return walkTo(ex); }
      }
      if (abs(jx - pet.x) <= 135) {
        pet.recallWallPlan = { stage: 'slide_wall', side, wallX: wx, dir: 1 };
        physics.startJumpToLedge(pet, { id: sw.id, kind: 'wall', inViewport: false, x1: jx - 4, x2: jx + 4, y: pet.y + 8, scale: 0.88, _attachWall: sw }, jx, now, { durationMs: 275, recall: true });
        pet.sym = 'spark'; pet.symUntil = now + 700; pet.recallReactUntil = now + 330; return true;
      }
    }
    pet.recallWallPlan = null; pet.recoilSettle = 1;
    const dvx = anyB ? clamp(((anyB.x1 + anyB.x2) * 0.5 - pet.x) * 0.25, -55, 55) : clamp((tx - pet.x) * 0.16, -42, 42);
    physics.startGentleFall(pet, now, { vx: dvx, vy: -95, pose: 'balance', ignoreLedge: pet.ledge });
    pet.recallReactUntil = now + 220; return true;
  }

  function handleRecoilBounce(pet, sy, now) {
    if (!pet || !(pet.recoilBounces > 0)) return false;
    const rem = --pet.recoilBounces, bs = clamp(Number(pet.recoilStrength) || 0.5, 0.2, 1);
    Object.assign(pet, {
      y: sy - 1, vy: -clamp(round(abs(pet.vy || 0) * 0.48), 64 + rem * 14, 210), vx: (pet.vx || 0) * 0.65,
      state: 'TOSS_BALLISTIC', recoilSettle: rem === 0 ? 1 : 0, pose: rem > 0 ? 'happy' : 'wow', poseUntil: now + 720, stateChangedAt: now,
      jellyPop: { startAt: now, dur: round(360 + rem * 80 + bs * 130), axis: 'h', dir: -1, strength: clamp(0.28 + bs * 0.36 * ((rem + 1) / 3), 0.28, 0.70), mode: 'recoil', cycles: +(2.4 + rem * 0.5 + bs).toFixed(2) },
    });
    if (rem >= 1) { pet.sym = 'spark'; pet.symUntil = now + 620; }
    return true;
  }

  function measureLocalDensity(x, y, pet, all, t) {
    let textDensity = 0, petCrowd = 0, leftCrowd = 0, rightCrowd = 0;
    for (const l of (t?.textLedges || [])) if (l && abs(l.y - y) <= 68 && l.x1 <= x + 85 && l.x2 >= x - 85) textDensity++;
    for (const o of (Array.isArray(all) ? all : [])) {
      if (!o || o === pet) continue;
      const dx = o.x - x;
      if (abs(dx) <= 170 && abs(o.y - y) <= 130) petCrowd++;
      if (dx < -24) leftCrowd++; else if (dx > 24) rightCrowd++;
    }
    return { textDensity, petCrowd, leftCrowd, rightCrowd };
  }

  function pickStrollTargetX(pet, l, all, t, lbX) {
    const { lo, hi } = lbX(l, pet.scale), st = 26 + Math.random() * max(0, min(88, hi - lo) - 26);
    const cur = measureLocalDensity(pet.x, pet.y, pet, all, t), lD = measureLocalDensity(max(lo, pet.x - 75), pet.y, pet, all, t).textDensity, rD = measureLocalDensity(min(hi, pet.x + 75), pet.y, pet, all, t).textDensity;
    let rp = 0.5 + (cur.leftCrowd > cur.rightCrowd ? 0.14 : cur.rightCrowd > cur.leftCrowd ? -0.14 : 0) + (lD > rD + 1 ? 0.12 : rD > lD + 1 ? -0.10 : 0);
    const dir = Math.random() < clamp(rp, 0.30, 0.70) ? 1 : -1, c = clamp(pet.x + dir * st, lo, hi);
    return abs(c - pet.x) >= 16 ? c : clamp(pet.x - dir * st, lo, hi);
  }

  function pickWeightedNearbyLedge(pet, all, t, pool, sleepy, maxDx, lbX) {
    if (!Array.isArray(pool) || !pool.length) return null;
    const cur = measureLocalDensity(pet.x, pet.y, pet, all, t), db = cur.leftCrowd > cur.rightCrowd ? 1 : cur.rightCrowd > cur.leftCrowd ? -1 : 0, sc = [];
    let tw = 0;
    for (const l of pool) {
      const { lo, hi } = lbX(l, l.scale || 1), mn = max(lo, pet.x - maxDx), mx = min(hi, pet.x + maxDx);
      if (mn > mx) continue;
      const dx = clamp(pet.x + db * 26 + (sleepy && db >= 0 ? 22 : 0) + (Math.random() - 0.5) * 44, mn, mx), d = measureLocalDensity(dx, l.y, pet, all, t);
      let w = 1 / (1 + d.textDensity * (sleepy ? 0.44 : 0.16) + d.petCrowd * 0.92);
      if (sleepy && (l.kind === 'bubble' || l.role === 'user' || d.textDensity <= 2)) w *= 1.38;
      if (db !== 0 && (dx - pet.x) * db > 12) w *= 1.22;
      tw += w; sc.push({ ledge: l, destX: dx, w });
    }
    if (!sc.length) return null;
    let pk = Math.random() * tw;
    for (const s of sc) { pk -= s.w; if (pk <= 0) return s; }
    return sc[sc.length - 1];
  }

  return { CAMP_TO_KIND, evalInPlaceHop, createHostEventBridge, planCozyRecallTargets, startActiveRecall, stepRecallHoming, handleRecoilBounce, measureLocalDensity, pickStrollTargetX, pickWeightedNearbyLedge };
});
