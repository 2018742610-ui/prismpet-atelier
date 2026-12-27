// Ch30 AI-Persona Choreography, 3px Pixel Overlays, Dual-Pet Social Scenes & Pointer Combos
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root && typeof root === 'object') root.__agPrismMascotRoamActs = api;
  if (typeof window !== 'undefined' && window && window !== root) window.__agPrismMascotRoamActs = api;
})(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  const { abs, cos, floor, hypot, max, min, random, round, sin, PI } = Math;

  const mkP = (ai, archetype, feedPool, sulkMs, socialChance, cliffChance, cursorSens, actCooldownMs) => Object.freeze({ ai, archetype, feedPool, sulkMs, socialChance, cliffChance, cursorSens, actCooldownMs });
  const AI_PERSONAS = Object.freeze({
    clawd: mkP('Claude', 'gentle-craftsman', ['feedCoffee', 'feedCoffee', 'feedDonut', 'eat'], 12000, 0.24, 0.14, 0.35, 17000),
    dragon: mkP('GPT', 'golden-retriever-hype', ['feedDonut', 'feedDonut', 'feedCoffee', 'eat'], 9000, 0.62, 0.18, 0.48, 15000),
    cat: mkP('Gemini', 'curious-sensitive-cat', ['eatFish', 'eatFish', 'feedDonut', 'eat'], 12000, 0.38, 0.36, 0.82, 15500),
    whale: mkP('DeepSeek', 'deep-thinker-chill-poet', ['eat', 'eat', 'eatFish', 'feedCoffee'], 12000, 0.20, 0.12, 0.28, 17500),
  });
  const getPersona = (k) => AI_PERSONAS[k] || AI_PERSONAS.clawd;
  const isLateNight = (now = Date.now()) => { const h = new Date(now).getHours(); return h >= 22 || h < 5; };
  const busy = (p, now) => (p.sulkUntil || 0) > now || (p.dizzyUntil || 0) > now;
  const setAct = (p, pose, sym, dur, now, tick, symDur = dur) => {
    p.pose = pose; p.poseStartTick = tick; p.poseUntil = now + dur;
    p.sym = sym; p.symUntil = sym ? now + symDur : 0; p.lastActivityAt = now;
  };
  const pick = (a) => a[floor(random() * a.length)];

  function getSleepBias(pet, now = Date.now()) {
    const k = pet?.kind;
    if (isLateNight(now)) return k === 'whale' || k === 'cat' ? { waitMul: 0.70, probBonus: 0.16 } : { waitMul: 0.82, probBonus: 0.08 };
    return k === 'whale' ? { waitMul: 0.88, probBonus: 0.08 } : { waitMul: 1, probBonus: 0 };
  }

  function triggerIdeaBulb(pet, now, durMs = 1200) {
    if (!pet) return;
    pet.ideaStartAt = now; pet.ideaUntil = now + max(500, Number(durMs) || 1200);
  }

  function clearSulk(pet) {
    if (!pet) return false;
    const w = Boolean(pet.sulkUntil > 0);
    pet.sulkUntil = pet.pokeCount = 0;
    return w;
  }

  const IDLE_POOLS = {
    clawd: [['write', 'note', 2800], ['letter', 'heart', 2900], ['polish', 'spark', 2600], ['nightSip', 'tilde', 2800]],
    dragon: [['cheerSticks', 'spark', 2400], ['spinHop', 'spark', 1450], ['polish', 'spark', 2400], ['dragonFlame', 'fireSpark0', 2000]],
    cat: [['chaseDot', 'spark', 2600], ['catStretch', 'tilde', 2600], ['groom', null, 2400], ['peek', 'q', 1950]],
    whale: [['eatFish', 'heart', 2800], ['whaleSpout', 'spark', 2100]],
  };

  function trySignatureIdleAct(pet, _all, terrain, now, opts = {}) {
    if (!pet || pet.state !== 'IDLE' || pet.recalled || pet.viewDocked || busy(pet, now) || pet.deepThink) return false;
    const per = getPersona(pet.kind), cd = per.actCooldownMs * (opts.activity === 'lively' ? 0.72 : opts.activity === 'calm' ? 1.35 : 1);
    if (now - (pet.lastActAt || 0) < cd) return false;
    const tick = Number(opts.tickIdx) || 0, l = pet.ledge;
    if (l?.inViewport && l.kind !== 'composer' && l.kind !== 'floor' && l.x2 - l.x1 >= 48) {
      const nL = pet.x - l.x1 <= 24, nR = l.x2 - pet.x <= 24;
      if ((nL || nR) && random() < per.cliffChance) {
        pet.mirror = nL; pet.rot = nL ? -10 : 10; pet.cliffPeekUntil = now + 1750; pet.lastActAt = now;
        setAct(pet, 'peek', 'q', 1750, now, tick, 1450); return true;
      }
    }
    const hr = terrain?.habitatRect;
    if (pet.kind === 'dragon' && l?.kind === 'composer' && hr && abs(pet.x - hr.left) <= 98 && random() < 0.52) {
      pet.mirror = hr.left + hr.width * 0.5 < pet.x; pet.lastActAt = now;
      setAct(pet, 'dragonFlame', 'fireSpark0', 2100, now, tick, 2000); return true;
    }
    if (random() > (opts.activity === 'lively' ? 0.42 : opts.activity === 'calm' ? 0.16 : 0.26)) return false;
    const pool = IDLE_POOLS[pet.kind];
    if (!pool) return false;
    if (pet.kind === 'clawd' && isLateNight(now) && random() < 0.56) setAct(pet, 'nightSip', 'tilde', 3200, now, tick);
    else if (pet.kind === 'whale' && random() < 0.46) { pet.deepThink = { stage: 1, nextAt: now + 2200 }; setAct(pet, 'tilt', 'q', 5200, now, tick, 2100); }
    else { const [po, sy, du] = pick(pool); setAct(pet, po, sy, du, now, tick); }
    pet.lastActAt = now; return true;
  }

  function stepSpecialStates(pet, now, tick = 0) {
    if (!pet) return;
    if (pet.deepThink) {
      if (pet.state !== 'IDLE' || pet.recalled || busy(pet, now)) pet.deepThink = null;
      else if (now >= pet.deepThink.nextAt) {
        if (pet.deepThink.stage === 1) {
          pet.deepThink.stage = 2; pet.deepThink.nextAt = now + 1050; triggerIdeaBulb(pet, now, 1100);
          setAct(pet, 'wow', null, 1100, now, tick); pet.sqW = -1; pet.sqH = 1; pet.sqUntil = now + 120;
        } else if (pet.deepThink.stage === 2) {
          pet.deepThink.stage = 3; pet.deepThink.nextAt = now + 1850; setAct(pet, 'whaleSpout', 'spark', 1850, now, tick, 1750);
        } else pet.deepThink = null;
      }
    }
    if (pet.dizzyUntil) {
      if (now >= pet.dizzyUntil) { pet.dizzyUntil = 0; if (pet.state === 'IDLE') Object.assign(pet, { rot: 0, pose: 'idle', poseUntil: 0, sqW: 1, sqH: -1, sqUntil: now + 120 }); }
      else if (pet.state !== 'DRAG') { pet.pose = 'worry'; pet.poseUntil = pet.dizzyUntil; pet.rot = sin(now * 0.017) * 8; }
    }
    if (pet.sulkUntil) {
      if (now >= pet.sulkUntil) { pet.sulkUntil = pet.pokeCount = 0; if (pet.state === 'IDLE') Object.assign(pet, { pose: 'idle', poseUntil: 0, sym: null, symUntil: 0 }); }
      else if (pet.state === 'IDLE') { pet.pose = pet.kind === 'dragon' ? 'worry' : 'sulk'; pet.poseUntil = pet.symUntil = pet.sulkUntil; pet.sym = (pet.kind === 'cat' || pet.kind === 'dragon') ? 'sweat' : 'vein'; }
    }
    if (pet.cliffPeekUntil && now >= pet.cliffPeekUntil) { pet.cliffPeekUntil = 0; if (pet.state === 'IDLE' && !pet.dizzyUntil) pet.rot = 0; }
    if (pet.state === 'IDLE' && pet.pose === 'idle' && (!pet.poseUntil || now >= pet.poseUntil)) {
      const m = (tick + (pet.id ? pet.id.length * 7 : 0)) % 41;
      pet.earTwitch = m === 0 ? 'L' : m === 19 ? 'R' : null; pet.clawSnap = m === 11 ? 'R' : null;
    } else pet.earTwitch = pet.clawSnap = null;
  }

  function handlePoke(pet, now, tick = 0) {
    if (!pet) return { level: 0, bondId: 'poke' };
    pet.deepThink = null; pet.cliffPeekUntil = pet.rot = 0;
    if (pet.state === 'SLEEP_ON_LINE') {
      pet.state = 'IDLE'; pet.bubblePopUntil = now + 380; pet.sqW = 2; pet.sqH = -2; pet.sqUntil = now + 150;
      pet.pokeCount = 1; pet.lastPokeAt = now; setAct(pet, 'wow', 'bang', 1050, now, tick, 950);
      return { wokeSleep: true, level: 1, bondId: 'poke' };
    }
    const c = now - (pet.lastPokeAt || 0) <= 4200 ? (pet.pokeCount || 0) + 1 : 1;
    pet.pokeCount = c; pet.lastPokeAt = now;
    if (c === 1) {
      const [po, sy] = pet.kind === 'cat' ? ['wow', 'bang'] : pet.kind === 'whale' ? ['tilt', 'q'] : pet.kind === 'clawd' ? ['salute', 'spark'] : ['happy', 'spark'];
      setAct(pet, po, sy, 950, now, tick); pet.sqW = 2; pet.sqH = -2; pet.sqUntil = now + 140; return { level: 1, bondId: 'poke' };
    }
    if (c <= 3) {
      pet.blushUntil = now + 2200;
      setAct(pet, pet.kind === 'cat' ? 'worry' : 'jiggle', pet.kind === 'cat' ? 'sweat' : pet.kind === 'dragon' ? 'heart' : 'tilde', 1150, now, tick);
      pet.sqW = 2; pet.sqH = -1; pet.sqUntil = now + 150; return { level: c, bondId: 'poke' };
    }
    const ms = getPersona(pet.kind).sulkMs;
    pet.mirror = !pet.mirror; pet.sulkUntil = now + ms;
    setAct(pet, pet.kind === 'dragon' ? 'worry' : 'sulk', (pet.kind === 'cat' || pet.kind === 'dragon') ? 'sweat' : 'vein', ms, now, tick);
    pet.sqW = -1; pet.sqH = 1; pet.sqUntil = now + 140; return { level: c, sulked: true, bondId: 'poke' };
  }

  function handlePetHold(pet, now, tick = 0) {
    if (!pet) return { forgiven: false };
    const forgiven = clearSulk(pet);
    pet.deepThink = null; pet.dizzyUntil = pet.rot = 0;
    if (pet.state === 'SLEEP_ON_LINE') pet.state = 'IDLE';
    pet.blushUntil = now + 2500; setAct(pet, 'pet', 'heart', 1500, now, tick);
    return { forgiven };
  }

  function handleRandomFeed(pet, all, _t, phy, now, tick = 0) {
    if (!pet) return { dish: 'feedDonut', spectators: 0 };
    const forgiven = clearSulk(pet), dish = pick(getPersona(pet.kind).feedPool) || 'feedDonut';
    pet.deepThink = null; pet.dizzyUntil = pet.rot = 0;
    if (pet.state === 'SLEEP_ON_LINE') pet.state = 'IDLE';
    pet.blushUntil = now + 2400; pet.lastFedAt = now; setAct(pet, dish, 'heart', 2600, now, tick);
    let spectators = 0;
    const mp = pet.ledge?.paneId || pet.paneId || 'chat';
    if (Array.isArray(all)) {
      const cs = all.filter((o) => o && o !== pet && o.state === 'IDLE' && !o.recalled && !busy(o, now) && (o.ledge?.paneId || o.paneId || 'chat') === mp)
        .map((o) => ({ o, d: hypot(o.x - pet.x, o.y - pet.y) })).filter((x) => x.d <= 200)
        .sort((a, b) => (a.o.kind === 'dragon' ? -40 : 0) + a.d - ((b.o.kind === 'dragon' ? -40 : 0) + b.d));
      if (cs.length) {
        const w = cs[0].o;
        w.mirror = pet.x < w.x; setAct(w, 'gaze', w.kind === 'dragon' ? 'spark' : 'q', 2100, now, tick, 1950); spectators = 1;
        if (w.ledge && pet.ledge && w.ledge === pet.ledge && abs(pet.x - w.x) > 64 && abs(pet.x - w.x) <= 135 && phy?.clampOnLedge && (w.kind === 'dragon' || random() < 0.55)) {
          const sx = phy.clampOnLedge(w.ledge, pet.x + (w.x < pet.x ? -48 : 48), w.scale || 1);
          if (abs(sx - w.x) >= 16) Object.assign(w, { state: phy.STATES.WALK_LEDGE, walkTargetX: sx, mirror: sx < w.x, pose: 'walk', stateChangedAt: now });
        }
      }
    }
    return { dish, forgiven, spectators, bondId: dish === 'feedCoffee' ? 'feed_coffee' : dish === 'eatFish' ? 'feed_fish' : 'feed_donut' };
  }

  function trackDragShake(pet, vx, now) {
    if (!pet) return false;
    const d = vx > 175 ? 1 : vx < -175 ? -1 : 0;
    if (!d) return false;
    if (!pet.shakeState || now - pet.shakeState.lastFlipAt > 650) { pet.shakeState = { lastDir: d, flips: 0, lastFlipAt: now }; return false; }
    if (d !== pet.shakeState.lastDir) {
      pet.shakeState.lastDir = d; pet.shakeState.flips++; pet.shakeState.lastFlipAt = now;
      if (pet.shakeState.flips >= 3) { pet.shakeState.flips = 0; pet.dizzyUntil = now + 1650; pet.pose = 'worry'; pet.sym = null; pet.symUntil = 0; return true; }
    }
    return false;
  }

  function triggerImpactDizzy(pet, spd, now) {
    if (!pet || spd < 420) return false;
    pet.dizzyUntil = max(pet.dizzyUntil || 0, now + 1450); pet.pose = 'worry'; pet.poseUntil = pet.dizzyUntil; pet.sym = null; pet.symUntil = 0; return true;
  }

  function stepSocialMicroScenes(pets, _t, _p, now, tick = 0) {
    if (!Array.isArray(pets) || pets.length < 2) return 0;
    let n = 0;
    for (const r of pets) {
      if (!r?.stackedOn || now - (r.lastStackEmoteAt || 0) < 3400) continue;
      const h = pets.find((p) => p.id === r.stackedOn);
      if (!h) continue;
      r.lastStackEmoteAt = now;
      if (h.state === 'IDLE' && !busy(h, now)) setAct(h, 'worry', 'sweat', 1150, now, tick);
      if (r.state === 'IDLE' && !busy(r, now)) setAct(r, r.kind === 'whale' ? 'sleep' : 'wave', r.kind === 'whale' ? 'z1' : 'note', 1250, now, tick);
      n++;
    }
    const okG = (p) => p && p.state === 'IDLE' && !p.recalled && !p.stackedOn && !busy(p, now) && !p.deepThink && !(p.poseUntil > now) && now - (p.lastGreetAt || 0) >= 22000;
    for (let i = 0; i < pets.length; i++) {
      const a = pets[i];
      if (!okG(a)) continue;
      for (let j = i + 1; j < pets.length; j++) {
        const b = pets[j];
        if (!okG(b) || abs(a.y - b.y) > 14 || abs(a.x - b.x) < 34 || abs(a.x - b.x) > 90) continue;
        if (random() > max(getPersona(a.kind).socialChance, getPersona(b.kind).socialChance) * 0.45) { a.lastGreetAt = now - 16000; continue; }
        a.mirror = b.x < a.x; b.mirror = a.x < b.x;
        setAct(a, a.kind === 'dragon' ? 'chatGreet' : 'wave', 'heart', 1750, now, tick, 1700);
        setAct(b, b.kind === 'dragon' ? 'chatGreet' : 'wave', 'note', 1750, now, tick, 1700);
        a.blushUntil = b.blushUntil = now + 1500; a.lastGreetAt = b.lastGreetAt = now; n++; break;
      }
    }
    return n;
  }

  function stepCursorCuriosity(pets, cur, now, tick = 0) {
    if (!Array.isArray(pets) || !cur || !Number.isFinite(cur.x)) return;
    const act = now - (cur.movedAt || 0) >= 380 && now - (cur.movedAt || 0) <= 9000;
    for (const p of pets) {
      if (!p) continue;
      if (!act || p.state !== 'IDLE' || p.recalled || busy(p, now) || p.deepThink || (p.poseUntil > now && p.pose !== 'tilt')) { p.eyeScan = 0; continue; }
      const dx = cur.x - p.x, d = hypot(dx, cur.y - (p.y - 14 * (p.scale || 1)));
      if (d >= 44 && d <= 122) {
        p.eyeScan = p.mirror ? (dx < -10 ? 1 : dx > 10 ? -1 : 0) : (dx < -10 ? -1 : dx > 10 ? 1 : 0);
        if (now - (p.lastCursorTiltAt || 0) >= 13000) {
          p.lastCursorTiltAt = now;
          if (random() < getPersona(p.kind).cursorSens * 0.45) {
            p.mirror = dx < -12; p.eyeScan = 0;
            setAct(p, 'tilt', p.kind === 'cat' ? 'q' : null, 1350, now, tick, 1200);
          }
        }
      } else p.eyeScan = 0;
    }
  }

  const hasActiveOverlay = (p, now) => Boolean(p && (p.state === 'SLEEP_ON_LINE' || (p.blushUntil || 0) > now || (p.bubblePopUntil || 0) > now || (p.dizzyUntil || 0) > now || (p.ideaUntil || 0) > now || p.deepThink?.stage === 1));

  /**
   * Custom 3px pixel-art overlays painted cleanly onto the 96x84 canvas:
   * - Pink pixel blush cheeks
   * - Animated breathing translucent-blue sleep snot bubble + pop burst droplets
   * - Orbiting 3px gold dizzy stars
   * - Flashing 3px idea lightbulb (dim -> bright golden glow + rays)
   * - DeepSeek pulsing 3px thinking dots
   */
  function drawCustomOverlays(ctx, pet, now) {
    if (!ctx || !pet) return;
    const gx = (c) => (8 + c) * 3, gy = (r) => (16 + r) * 3, loaf = (pet.pose === 'loaf' || pet.pose === 'catStretch') ? 3 : 0;
    const rc = (c, x, y, w = 3, h = 3) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };

    if ((pet.blushUntil || 0) > now) {
      const by = gy(4) + loaf;
      ctx.save(); ctx.globalAlpha = 0.88 * min(1, (pet.blushUntil - now) / 400);
      rc('#ff8fb1', gx(3), by, 6, 3); rc('#ff8fb1', gx(11), by, 6, 3);
      rc('#ffc4d6', gx(3), by); rc('#ffc4d6', gx(11), by);
      ctx.restore();
    }
    if (pet.state === 'SLEEP_ON_LINE') {
      const swell = 0.5 - 0.5 * cos(((now % 2400) / 2400) * PI * 2), bx = pet.mirror ? gx(2) : gx(13), by = gy(4) + loaf;
      ctx.save();
      if (swell < 0.35) { rc('rgba(130,212,255,.78)', bx, by, 6, 6); rc('#fff', bx, by); }
      else if (swell < 0.72) { rc('rgba(122,206,255,.76)', bx - 3, by - 3, 9, 9); rc('rgba(196,236,255,.9)', bx, by - 3); rc('#fff', bx - 3, by - 3); }
      else { const ox = pet.mirror ? bx - 6 : bx - 3; rc('rgba(104,198,255,.72)', ox, by - 6, 12, 12); rc('rgba(190,235,255,.85)', ox + 3, by - 3, 6, 6); rc('#fff', ox + 3, by - 6); }
      const zt = (now % 1800) / 1800, zx = pet.mirror ? gx(1) - round(zt * 4) : gx(13) + round(zt * 4), zy = gy(-2) - round(zt * 12);
      ctx.globalAlpha = max(0, 1 - abs(zt * 2 - 1) * 0.85);
      rc('#c8dcff', zx, zy, 9, 3); rc('#c8dcff', zx + 3, zy + 3); rc('#c8dcff', zx, zy + 6, 9, 3);
      ctx.restore();
    }
    if ((pet.bubblePopUntil || 0) > now) {
      const t = 1 - (pet.bubblePopUntil - now) / 380, bx = pet.mirror ? gx(2) : gx(13), by = gy(3), sp = 4 + t * 14;
      const dirs = [[-1, -1.2], [1.1, -1], [-1.3, 0.4], [1.2, 0.6], [0, -1.5]];
      ctx.save(); ctx.globalAlpha = max(0, 1 - t);
      for (let i = 0; i < dirs.length; i++) rc(i % 2 === 0 ? '#8ad6ff' : '#fff', bx + round(dirs[i][0] * sp), by + round(dirs[i][1] * sp));
      ctx.restore();
    }
    if ((pet.dizzyUntil || 0) > now) {
      const ang0 = (now / 155) % (PI * 2);
      ctx.save();
      for (let i = 0; i < 3; i++) {
        const a = ang0 + (i * PI * 2) / 3, sx = round(48 + cos(a) * 16), sy = round(34 + sin(a) * 5), fr = sin(a) >= 0;
        ctx.globalAlpha = fr ? 1 : 0.55;
        rc(i === 0 ? '#fff3a8' : '#ffd24d', sx - 1, sy - 1);
        if (fr) rc('#fff', sx - 1, sy - 4);
      }
      ctx.restore();
    }
    if ((pet.ideaUntil || 0) > now) {
      const lit = now - (pet.ideaStartAt || (pet.ideaUntil - 1200)) >= 180, cx = 45, cy = 18;
      ctx.save(); ctx.globalAlpha = min(1, (pet.ideaUntil - now) / 260);
      rc(lit ? '#ffe45e' : '#8a8e99', cx, cy, 9, 9);
      rc(lit ? '#fff' : '#b8bcc8', cx + 3, cy + 3);
      rc('#c9a66b', cx + 3, cy + 9);
      if (lit && floor(now / 120) % 2 === 0) { for (const [dx, dy] of [[3, -6], [-6, 3], [12, 3], [-3, -3], [9, -3]]) rc('#fff199', cx + dx, cy + dy); }
      ctx.restore();
    }
    if (pet.deepThink?.stage === 1) {
      const ai = floor(now / 260) % 3;
      ctx.save();
      for (let i = 0; i < 3; i++) rc(i === ai ? '#86b5ff' : 'rgba(134,181,255,.55)', 39 + i * 6, 27 + (i === ai ? -3 : 0));
      ctx.restore();
    }
  }

  return { AI_PERSONAS, isLateNight, getSleepBias, triggerIdeaBulb, trySignatureIdleAct, stepSpecialStates, handlePoke, handlePetHold, handleRandomFeed, trackDragShake, triggerImpactDizzy, stepSocialMicroScenes, stepCursorCuriosity, hasActiveOverlay, drawCustomOverlays };
});
