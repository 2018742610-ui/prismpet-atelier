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
    const delayMs = max(0, Number(opts.delayMs) || 0);
    const dur = max(240, Number(opts.dur) || 440);
    const amp = max(6, min(24, Number(opts.amp) || 14));
    const bounces = max(1, min(2, Number(opts.bounces) || 1));
    pet.hop = { startAt: now + delayMs, dur, amp, bounces };
  }

  function evalInPlaceHop(pet, now) {
    const h = pet?.hop;
    if (!h) return { offsetY: 0, sqW: 0, sqH: 0 };
    const elapsed = now - h.startAt;
    if (elapsed < 0) return { offsetY: 0, sqW: 0, sqH: 0 };
    const totalDur = h.dur * h.bounces;
    if (elapsed >= totalDur) {
      pet.hop = null;
      return { offsetY: 0, sqW: 0, sqH: 0 };
    }
    const localT = (elapsed % h.dur) / h.dur;
    const bounceIdx = Math.floor(elapsed / h.dur);
    const ampScale = bounceIdx === 0 ? 1 : 0.72;
    if (localT < 0.14 || localT > 0.86) return { offsetY: 0, sqW: 2, sqH: -1 };
    const airT = (localT - 0.14) / 0.72;
    return { offsetY: -sin(airT * PI) * h.amp * ampScale, sqW: airT < 0.25 ? -1 : 0, sqH: airT < 0.25 ? 1 : 0 };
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
    const getPets = ctx.getPets;
    const getCfg = ctx.getCfg;
    const getTick = ctx.getTick;
    const isReducedMotion = ctx.isReducedMotion || (() => false);
    const recordBond = ctx.recordBond || (() => {});
    const scheduleSemantic = ctx.scheduleSemantic || (() => {});

    let hostState = { streaming: false, hasError: false, camp: 'gemini' };
    let lastCompleteAt = 0;
    let streamStartedAt = 0;
    let streamEndTimer = 0;
    let semanticDelayTimer = 0;
    let lastEvent = { name: '', at: 0 };

    function triggerTurnCelebration(kind, now) {
      const pets = getPets();
      if (!pets.length) return false;
      if (now - lastCompleteAt < 700) return false;
      lastCompleteAt = now;
      clearTimeout(streamEndTimer);
      streamEndTimer = 0;

      const tick = getTick();
      const rm = isReducedMotion();
      const isLong = kind === 'aura-complete';
      const dur = isLong ? 2400 : 1850;
      const amp = isLong ? 17 : 13;
      const bounces = isLong ? 2 : 1;

      const actsMod = (typeof window !== 'undefined' && window.__agPrismMascotRoamActs) || globalThis.__agPrismMascotRoamActs;
      for (let i = 0; i < pets.length; i++) {
        const p = pets[i];
        if (p.state === 'DRAG') continue;
        let pose = isLong ? 'cheerSticks' : 'happy';
        let sym = i % 2 === 0 ? 'heart' : 'spark';
        if (p.kind === 'dragon') {
          pose = isLong ? 'cheerSticks' : 'dragonFlame';
          sym = 'spark';
        } else if (p.kind === 'whale') {
          pose = 'whaleSpout';
          sym = 'spark';
          actsMod?.triggerIdeaBulb?.(p, now, 950);
        } else if (p.kind === 'cat') {
          pose = isLong ? 'cheerSticks' : 'happy';
          sym = 'spark';
        } else if (p.kind === 'clawd') {
          pose = isLong ? 'cheerSticks' : 'salute';
          sym = 'heart';
        }
        applyPoseClip(p, pose, dur, now, tick, { sym, symDur: dur, rot: 0 });
        if (!rm) {
          startInPlaceHop(p, now, { delayMs: i * 70, dur: isLong ? 420 : 400, amp, bounces });
        }
      }

      recordBond(isLong ? 'aura-complete' : 'task_complete', pets.length > 2 ? 'multi' : pets[0].kind);

      // Run semantic brain reaction AFTER the celebration finishes so it never overwrites the turn-complete show
      clearTimeout(semanticDelayTimer);
      semanticDelayTimer = setTimeout(() => {
        semanticDelayTimer = 0;
        scheduleSemantic('assistant-complete');
      }, dur + 180);
      return true;
    }

    function runSlashTheater(rawCmd, now) {
      const cmd = String(rawCmd || '').replace(/^\/+/, '').trim().toLowerCase();
      const norm = cmd === 'swarm' ? 'teamwork' : cmd;
      const pets = getPets();
      if (!norm || !pets.length) return false;
      const tick = getTick();
      const rm = isReducedMotion();
      const workers = resolveWorkers(pets, hostState.camp);
      const workerSet = new Set(workers);
      const partners = pets.filter((p) => !workerSet.has(p));

      const map = {
        plan: { w: 'slashPlan', p: 'tilt', pSym: 'q', dur: 2600 },
        goal: { w: 'slashGoal', p: 'salute', pSym: 'spark', dur: 2600 },
        boost: { w: 'slashBoost', p: 'wow', pSym: 'spark', dur: 2600, hop: true },
        teamwork: { w: 'slashTeam', p: 'salute', pSym: 'spark', dur: 2800, hop: true },
        browser: { w: 'slashBrowser', p: 'wow', pSym: 'spark', dur: 2600 },
        compact: { w: 'slashCompact', p: 'slashCompact', pSym: 'spark', dur: 2600 },
        schedule: { w: 'slashSchedule', p: 'lookNod', pSym: 'note', dur: 2600 },
        'grill-me': { w: 'slashGrill', p: 'lookNod', pSym: 'q', dur: 2600 },
        learn: { w: 'slashLearnBulb', p: 'slashLearnBook', pSym: 'spark', dur: 2600 },
      };
      const spec = map[norm];
      if (!spec) return false;

      for (const w of workers) {
        if (w.state === 'DRAG') continue;
        const wPose = norm === 'learn' && (w.kind === 'cat' || w.kind === 'dragon') ? 'slashLearnBook' : spec.w;
        applyPoseClip(w, wPose, spec.dur, now, tick, { sym: 'spark' });
        if (spec.hop && !rm) startInPlaceHop(w, now, { dur: 420, amp: 15 });
      }
      for (const p of partners) {
        if (p.state === 'DRAG') continue;
        const pPose = norm === 'learn' && (p.kind === 'cat' || p.kind === 'dragon') ? 'slashLearnBook' : spec.p;
        applyPoseClip(p, pPose, spec.dur - 200, now, tick, { sym: spec.pSym });
      }
      recordBond('slash:' + norm, workers[0]?.kind || 'multi');
      return true;
    }

    function onHostEvent(eventName, payload = {}) {
      const name = String(eventName || '');
      const now = Date.now();
      const pets = getPets();
      if (!name || !pets.length) return false;
      lastEvent = { name, at: now };
      const tick = getTick();
      const rm = isReducedMotion();
      const workers = resolveWorkers(pets, hostState.camp);
      const workerSet = new Set(workers);
      const partners = pets.filter((p) => !workerSet.has(p));

      if (name === 'aura-complete') {
        return triggerTurnCelebration('aura-complete', now);
      }
      if (name === 'complete') {
        const dur = Number(payload?.durationMs) || 0;
        return triggerTurnCelebration(dur >= 15000 ? 'aura-complete' : 'complete', now);
      }
      if (name === 'streamDone') {
        if (payload?.error) {
          lastCompleteAt = now;
          clearTimeout(streamEndTimer);
          streamEndTimer = 0;
          for (const p of pets) {
            if (p.state === 'DRAG') continue;
            applyPoseClip(p, 'worry', 2000, now, tick, { sym: 'sweat', sqW: 2, sqH: -1 });
          }
          return true;
        }
        const dur = Number(payload?.durationMs) || 0;
        return triggerTurnCelebration(dur >= 15000 ? 'aura-complete' : 'complete', now);
      }
      if (name === 'slash-cmd') {
        if (runSlashTheater(payload?.cmd, now)) return true;
        return onHostEvent('send', payload);
      }
      if (name === 'send') {
        for (const w of workers) {
          if (w.state === 'DRAG') continue;
          applyPoseClip(w, 'salute', 1100, now, tick, { sym: 'spark' });
          if (!rm) startInPlaceHop(w, now, { dur: 320, amp: 9 });
        }
        for (const p of partners) {
          if (p.state === 'DRAG') continue;
          applyPoseClip(p, 'lookNod', 1100, now, tick);
        }
        return true;
      }
      if (name === 'files-changed') {
        for (const w of workers) {
          if (w.state === 'DRAG') continue;
          applyPoseClip(w, 'salute', 950, now, tick, { sym: 'spark' });
        }
        return true;
      }
      if (name === 'code-copied') {
        for (const w of workers) {
          if (w.state === 'DRAG') continue;
          applyPoseClip(w, w.pose || 'idle', 900, now, tick, { sym: 'note', sqW: 1, sqH: -1, sqDur: 180 });
        }
        return true;
      }
      if (name === 'effort-tier') {
        const tier = String(payload?.tier || '').toLowerCase();
        if (tier !== 'high' && tier !== 'xhigh') return false;
        for (const w of workers) {
          if (w.state === 'DRAG') continue;
          applyPoseClip(w, 'slashBoost', 2200, now, tick, { sym: 'spark' });
          if (!rm) startInPlaceHop(w, now, { dur: 380, amp: 13 });
        }
        return true;
      }
      if (name === 'vial-high') {
        const leftmost = pets.reduce((best, cur) => (cur.x < best.x ? cur : best), pets[0]);
        if (leftmost && leftmost.state !== 'DRAG') {
          applyPoseClip(leftmost, 'worry', 2200, now, tick, { sym: 'sweat' });
        }
        return true;
      }
      if (name === 'model-shift' || name === 'orchestrator' || name === 'vial-opened') {
        if (name === 'orchestrator' && !payload?.on) return false;
        const targets = name === 'model-shift' ? workers : pets;
        for (const p of targets) {
          if (p.state === 'DRAG') continue;
          applyPoseClip(p, 'gaze', 900, now, tick, { sym: 'spark' });
        }
        return true;
      }
      if (name === 'ripple') {
        const rx = Number(payload?.x);
        if (!Number.isFinite(rx)) return false;
        for (const p of pets) {
          if (p.state !== 'IDLE' || (p.poseUntil && now < p.poseUntil)) continue;
          p.mirror = rx < p.x;
          applyPoseClip(p, 'gaze', 650, now, tick);
        }
        return true;
      }
      return false;
    }

    function onHostState(nextState = {}) {
      if (!nextState || typeof nextState !== 'object') return;
      const now = Date.now();
      const prevStreaming = hostState.streaming;
      const nextStreaming = nextState.streaming !== undefined ? Boolean(nextState.streaming) : prevStreaming;
      const nextError = nextState.hasError !== undefined ? Boolean(nextState.hasError) : hostState.hasError;
      const nextCamp = nextState.camp ? String(nextState.camp) : hostState.camp;

      hostState = { streaming: nextStreaming, hasError: nextError, camp: nextCamp };

      if (nextStreaming && !prevStreaming) {
        streamStartedAt = now;
        clearTimeout(streamEndTimer);
        streamEndTimer = 0;
        // Wake sleeping pets gently when AI begins working
        for (const p of getPets()) {
          if (p.state === 'SLEEP_ON_LINE') {
            p.state = 'IDLE';
            p.pose = 'idle';
            p.sym = null;
            p.symUntil = 0;
          }
        }
      } else if (!nextStreaming && prevStreaming) {
        const dur = streamStartedAt > 0 ? now - streamStartedAt : 0;
        streamStartedAt = 0;
        clearTimeout(streamEndTimer);
        // Wait 180ms so native aura-complete/complete/streamDone takes priority if it arrives;
        // otherwise trigger celebration reliably on streaming stop!
        streamEndTimer = setTimeout(() => {
          streamEndTimer = 0;
          const endNow = Date.now();
          if (endNow - lastCompleteAt < 700) return;
          if (hostState.hasError) {
            onHostEvent('streamDone', { error: true, durationMs: dur });
          } else {
            triggerTurnCelebration(dur >= 15000 ? 'aura-complete' : 'complete', endNow);
          }
        }, 180);
      }
    }

    function onStreamAttrChange(isStreamingNow) {
      onHostState({ streaming: Boolean(isStreamingNow) });
    }

    function onUserType(text = '') {
      const pets = getPets();
      if (!pets.length) return;
      const now = Date.now(), tick = getTick(), s = typeof text === 'string' ? text : '';
      const tail = (s.length > 16 ? s.slice(-16) : s).trimEnd().slice(-4), isQ = /[?？]$/.test(tail), isB = /[!！]$/.test(tail);
      for (const w of resolveWorkers(pets, hostState.camp)) {
        if (w.state !== 'IDLE' && w.state !== 'SLEEP_ON_LINE') continue;
        if (isQ) applyPoseClip(w, 'tilt', 780, now, tick, { sym: 'q', rot: -9 });
        else if (isB) applyPoseClip(w, 'wow', 750, now, tick, { sym: 'bang', rot: 0 });
        else if (!w.poseUntil || now >= w.poseUntil || w.pose === 'write') applyPoseClip(w, 'write', 1200, now, tick, { sqW: 1, sqH: -1, sqDur: 120, rot: 0 });
      }
    }

    function syncStreamingIdlePoses(now) {
      const pets = getPets();
      if (!pets.length) return;
      if (!hostState.streaming && !hostState.hasError) {
        for (const p of pets) if (p.state === 'IDLE' && (!p.poseUntil || now >= p.poseUntil) && (p.pose === 'write' || p.pose === 'angry')) p.pose = 'idle';
        return;
      }
      const ws = new Set(resolveWorkers(pets, hostState.camp));
      for (const p of pets) {
        if (p.state !== 'IDLE' || (p.poseUntil && now < p.poseUntil) || !ws.has(p)) continue;
        p.pose = hostState.hasError ? 'angry' : 'write';
      }
    }

    function dispose() { clearTimeout(streamEndTimer); clearTimeout(semanticDelayTimer); streamEndTimer = semanticDelayTimer = 0; }
    return { onHostEvent, onHostState, onStreamAttrChange, onUserType, syncStreamingIdlePoses, getHostState: () => ({ ...hostState, lastEvent: { ...lastEvent }, lastCompleteAt }), dispose };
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
      Object.assign(p, { recalled: true, recallTargetX: tx, recallSaluted: false, recallGapTries: 0, recallWallPlan: null, crossPlan: null, recallReactUntil: now + 90 + i * 85, routeQueue: [], stackedOn: null, stackUntil: 0, mirror: tx < p.x, pose: 'wow', poseUntil: now + 520, sym: 'bang', symUntil: now + 560, sqW: -1, sqH: 1, sqUntil: now + 110 });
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
    if (pet.state === S.WALK_LEDGE) {
      if (pet.ledge?.kind === 'composer' || (!terrain.composerLedge && pet.ledge?.kind === 'floor')) pet.walkTargetX = physics.clampOnLedge(pet.ledge, tx, pet.scale);
      return false;
    }

    // 0) Actively climbing UP (floor-gap escape) OR sliding DOWN a side wall/divider (pole-slide recall)!
    if (pet.state === S.CLIMB_WALL) {
      const plan = pet.recallWallPlan;
      const isDownSlide = plan?.dir === 1;
      pet.climbDir = isDownSlide ? 1 : -1;
      pet.climbUntil = now + 4000;
      const fromRight = plan ? plan.side === 'right' : (pet.wall?.compClimb ? Boolean(pet.wall.fromRight) : (pet.wall?.side === 'right' || pet.x > comp.x2));
      return Boolean(physics.finishComposerWallClimb?.(pet, terrain, now, { recall: true, fromRight, isDownSlide }));
    }
    if (now < (pet.recallReactUntil || 0)) return false;

    // 1) Already on composer roof (or window floor on composer-less pages like Automations/Plugins/Powertools) -> trot into cozy right-side huddle & salute!
    if (pet.ledge?.kind === 'composer' || (!terrain.composerLedge && pet.ledge?.kind === 'floor')) {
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
        const compGap = comp.x1 > div.x ? comp.x1 - div.x : comp.x2 < div.x ? div.x - comp.x2 : 0;
        const chatLines = (terrain.textLedges || []).filter((l) => (l.paneId || 'chat') === 'chat');
        let entry = null, bestScore = Infinity;
        for (let i = 0; i < chatLines.length; i++) {
          const l = chatLines[i], dy = l.y - pet.y;
          if (dy < -42 || dy > 86) continue;
          const gd = l.x1 > div.x ? l.x1 - div.x : l.x2 < div.x ? div.x - l.x2 : 0;
          if (gd > 135) continue;
          const sc = abs(dy) + gd * 0.4;
          if (sc < bestScore) { bestScore = sc; entry = l; }
        }
        const destLedge = (compGap <= 135 && abs(comp.y - pet.y) <= 95) ? comp : entry;
        if (!destLedge) {
          const sb = (terrain.textLedges || []).filter((l) => l && l !== pet.ledge && (l.paneId || 'chat') === curPane && l.y - pet.y >= 16 && l.y - pet.y <= 84);
          if (sb.length) {
            const nxt = sb[sb.length - 1], { lo: sLo, hi: sHi } = physics.ledgeBoundsX(nxt, nxt.scale || 1);
            physics.startJumpToLedge(pet, nxt, clamp(div.x > pet.x ? sHi : sLo, sLo, sHi), now, { durationMs: 265, recall: true });
            pet.recallReactUntil = now + 330;
            return true;
          }
          physics.startGentleFall(pet, now, { vx: 0, vy: -70, pose: 'balance', ignoreLedge: pet.ledge });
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

    const chatLines = (terrain.textLedges || []).filter((l) => l && l !== pet.ledge && (l.paneId || 'chat') === 'chat');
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

  /**
   * Elastic multi-bounce jelly impact handler: each landing after a compressed release bounces
   * again with diminishing height & a fresh pudding-like squash-stretch oscillation!
   */
  function handleRecoilBounce(pet, surfaceY, now) {
    if (!pet || !(pet.recoilBounces > 0)) return false;
    const impactVy = abs(pet.vy || 0);
    const rem = pet.recoilBounces - 1;
    pet.recoilBounces = rem;
    const baseStr = clamp(Number(pet.recoilStrength) || 0.5, 0.2, 1);
    const nextVy = -clamp(round(impactVy * 0.48), 64 + rem * 14, 210);
    pet.y = surfaceY - 1;
    pet.vy = nextVy;
    pet.vx = (pet.vx || 0) * 0.65;
    pet.state = 'TOSS_BALLISTIC';
    const bStr = clamp(0.28 + baseStr * 0.36 * ((rem + 1) / 3), 0.28, 0.70);
    pet.jellyPop = {
      startAt: now,
      dur: round(360 + rem * 80 + baseStr * 130),
      axis: 'h',
      dir: -1,
      strength: bStr,
      mode: 'recoil',
      cycles: +(2.4 + rem * 0.5 + baseStr * 1.0).toFixed(2),
    };
    pet.recoilSettle = rem === 0 ? 1 : 0;
    pet.pose = rem > 0 ? 'happy' : 'wow';
    pet.poseUntil = now + 720;
    if (rem >= 1) { pet.sym = 'spark'; pet.symUntil = now + 620; }
    pet.stateChangedAt = now;
    return true;
  }

  /**
   * Measures local text density & nearby pet crowding around (x, y) so pets organically spread out
   * and occasionally seek quieter, sparser ledges (or right-side spots) to curl up and nap.
   */
  function measureLocalDensity(x, y, pet, allPets, terrain) {
    let textDensity = 0, petCrowd = 0, leftCrowd = 0, rightCrowd = 0;
    const ledges = terrain?.textLedges || [];
    for (let i = 0; i < ledges.length; i++) {
      const l = ledges[i];
      if (l && abs(l.y - y) <= 68 && l.x1 <= x + 85 && l.x2 >= x - 85) textDensity += 1;
    }
    const list = Array.isArray(allPets) ? allPets : [];
    for (let i = 0; i < list.length; i++) {
      const o = list[i];
      if (!o || o === pet) continue;
      const dx = o.x - x;
      if (abs(dx) <= 170 && abs(o.y - y) <= 130) petCrowd += 1;
      if (dx < -24) leftCrowd += 1;
      else if (dx > 24) rightCrowd += 1;
    }
    return { textDensity, petCrowd, leftCrowd, rightCrowd };
  }

  function pickStrollTargetX(pet, ledge, allPets, terrain, ledgeBoundsX) {
    const { lo, hi } = ledgeBoundsX(ledge, pet.scale);
    const step = 26 + Math.random() * max(0, min(88, hi - lo) - 26);
    const cur = measureLocalDensity(pet.x, pet.y, pet, allPets, terrain);
    const leftDen = measureLocalDensity(max(lo, pet.x - 75), pet.y, pet, allPets, terrain).textDensity;
    const rightDen = measureLocalDensity(min(hi, pet.x + 75), pet.y, pet, allPets, terrain).textDensity;
    let rightProb = 0.5;
    if (cur.leftCrowd > cur.rightCrowd) rightProb += 0.14;
    else if (cur.rightCrowd > cur.leftCrowd) rightProb -= 0.14;
    if (leftDen > rightDen + 1) rightProb += 0.12;
    else if (rightDen > leftDen + 1) rightProb -= 0.10;
    rightProb = clamp(rightProb, 0.30, 0.70);
    const dir = Math.random() < rightProb ? 1 : -1;
    const cand = clamp(pet.x + dir * step, lo, hi);
    return abs(cand - pet.x) >= 16 ? cand : clamp(pet.x - dir * step, lo, hi);
  }

  function pickWeightedNearbyLedge(pet, allPets, terrain, pool, sleepy, maxDx, ledgeBoundsX) {
    if (!Array.isArray(pool) || !pool.length) return null;
    const cur = measureLocalDensity(pet.x, pet.y, pet, allPets, terrain);
    const driftBias = cur.leftCrowd > cur.rightCrowd ? 1 : cur.rightCrowd > cur.leftCrowd ? -1 : 0;
    const scored = [];
    let totalW = 0;
    for (let i = 0; i < pool.length; i++) {
      const l = pool[i];
      const { lo, hi } = ledgeBoundsX(l, l.scale || 1);
      const minX = max(lo, pet.x - maxDx), maxX = min(hi, pet.x + maxDx);
      if (minX > maxX) continue;
      // Gently drift toward quieter/less-crowded side while strictly staying within <= maxDx!
      const rawBias = (driftBias * 26) + (sleepy && driftBias >= 0 ? 22 : 0) + (Math.random() - 0.5) * 44;
      const destX = clamp(pet.x + rawBias, minX, maxX);
      const d = measureLocalDensity(destX, l.y, pet, allPets, terrain);
      let w = 1 / (1 + d.textDensity * (sleepy ? 0.44 : 0.16) + d.petCrowd * 0.92);
      if (sleepy && (l.kind === 'bubble' || l.role === 'user' || d.textDensity <= 2)) w *= 1.38;
      if (driftBias !== 0 && (destX - pet.x) * driftBias > 12) w *= 1.22;
      totalW += w;
      scored.push({ ledge: l, destX, w });
    }
    if (!scored.length) return null;
    let pick = Math.random() * totalW;
    for (let i = 0; i < scored.length; i++) {
      pick -= scored[i].w;
      if (pick <= 0) return scored[i];
    }
    return scored[scored.length - 1];
  }

  return { CAMP_TO_KIND, resolveWorkers, startInPlaceHop, evalInPlaceHop, createHostEventBridge, planCozyRecallTargets, startActiveRecall, stepRecallHoming, handleRecoilBounce, measureLocalDensity, pickStrollTargetX, pickWeightedNearbyLedge };
});
