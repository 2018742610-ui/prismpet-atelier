// Ch30 AI-Persona Choreography, 3px Pixel Overlays, Dual-Pet Social Scenes & Pointer Combos
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root && typeof root === 'object') root.__agPrismMascotRoamActs = api;
  if (typeof window !== 'undefined' && window && window !== root) window.__agPrismMascotRoamActs = api;
})(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  const { abs, cos, floor, hypot, max, min, random, round, sin, PI } = Math;

  // Authentic internet-community personality profiles for the 4 AI mascots (Claude / GPT / Gemini / DeepSeek)
  const AI_PERSONAS = Object.freeze({
    clawd: Object.freeze({
      ai: 'Claude',
      archetype: 'gentle-craftsman',
      feedPool: ['feedCoffee', 'feedCoffee', 'feedDonut', 'eat'],
      sulkMs: 12000,
      socialChance: 0.24,
      cliffChance: 0.14,
      cursorSens: 0.35,
      actCooldownMs: 17000,
    }),
    dragon: Object.freeze({
      ai: 'GPT',
      archetype: 'golden-retriever-hype',
      feedPool: ['feedDonut', 'feedDonut', 'feedCoffee', 'eat'],
      sulkMs: 9000,
      socialChance: 0.62,
      cliffChance: 0.18,
      cursorSens: 0.48,
      actCooldownMs: 15000,
    }),
    cat: Object.freeze({
      ai: 'Gemini',
      archetype: 'curious-sensitive-cat',
      feedPool: ['eatFish', 'eatFish', 'feedDonut', 'eat'],
      sulkMs: 12000,
      socialChance: 0.38,
      cliffChance: 0.36,
      cursorSens: 0.82,
      actCooldownMs: 15500,
    }),
    whale: Object.freeze({
      ai: 'DeepSeek',
      archetype: 'deep-thinker-chill-poet',
      feedPool: ['eat', 'eat', 'eatFish', 'feedCoffee'],
      sulkMs: 12000,
      socialChance: 0.20,
      cliffChance: 0.12,
      cursorSens: 0.28,
      actCooldownMs: 17500,
    }),
  });

  const getPersona = (kind) => AI_PERSONAS[kind] || AI_PERSONAS.clawd;

  function isLateNight(now = Date.now()) {
    const h = new Date(now).getHours();
    return h >= 22 || h < 5;
  }

  function getSleepBias(pet, now = Date.now()) {
    const night = isLateNight(now);
    const k = pet?.kind;
    if (night) {
      if (k === 'whale' || k === 'cat') return { waitMul: 0.70, probBonus: 0.16 };
      return { waitMul: 0.82, probBonus: 0.08 };
    }
    if (k === 'whale') return { waitMul: 0.88, probBonus: 0.08 };
    return { waitMul: 1, probBonus: 0 };
  }

  function triggerIdeaBulb(pet, now, durMs = 1200) {
    if (!pet) return;
    pet.ideaStartAt = now;
    pet.ideaUntil = now + max(500, Number(durMs) || 1200);
  }

  function clearSulk(pet) {
    if (!pet) return false;
    const was = Boolean(pet.sulkUntil && pet.sulkUntil > 0);
    pet.sulkUntil = 0;
    pet.pokeCount = 0;
    return was;
  }

  /**
   * Restrained, character-authentic signature idle actions + text cliff peek + candle relight + late-night coffee.
   */
  function trySignatureIdleAct(pet, allPets, terrain, now, opts = {}) {
    if (!pet || pet.state !== 'IDLE' || pet.recalled || pet.viewDocked) return false;
    if ((pet.sulkUntil || 0) > now || (pet.dizzyUntil || 0) > now || pet.deepThink) return false;
    const persona = getPersona(pet.kind);
    const cd = persona.actCooldownMs * (opts.activity === 'lively' ? 0.72 : opts.activity === 'calm' ? 1.35 : 1);
    if (now - (pet.lastActAt || 0) < cd) return false;

    const tickIdx = Number(opts.tickIdx) || 0;
    const night = isLateNight(now);

    // 1) Roaming-exclusive "Text Cliff Peek": near the edge of a text line, gently lean forward & peek down
    const l = pet.ledge;
    if (l && l.inViewport && l.kind !== 'composer' && l.kind !== 'floor' && (l.x2 - l.x1) >= 48) {
      const nearL = pet.x - l.x1 <= 24;
      const nearR = l.x2 - pet.x <= 24;
      if ((nearL || nearR) && random() < persona.cliffChance) {
        pet.mirror = nearL;
        pet.pose = 'peek';
        pet.poseStartTick = tickIdx;
        pet.poseUntil = now + 1750;
        pet.sym = 'q';
        pet.symUntil = now + 1450;
        pet.rot = nearL ? -10 : 10;
        pet.cliffPeekUntil = now + 1750;
        pet.lastActAt = now;
        pet.lastActivityAt = now;
        return true;
      }
    }

    // 2) GPT Dragon candle-relight easter egg when standing near the composer habitat candle/lamp
    const hr = terrain?.habitatRect;
    if (pet.kind === 'dragon' && l?.kind === 'composer' && hr && abs(pet.x - hr.left) <= 98 && random() < 0.52) {
      pet.mirror = hr.left + hr.width * 0.5 < pet.x;
      pet.pose = 'dragonFlame';
      pet.poseStartTick = tickIdx;
      pet.poseUntil = now + 2100;
      pet.sym = 'fireSpark0';
      pet.symUntil = now + 2000;
      pet.lastActAt = now;
      pet.lastActivityAt = now;
      return true;
    }

    // Restrained baseline trigger probability so pets stay calm and non-distracting
    const triggerChance = opts.activity === 'lively' ? 0.42 : opts.activity === 'calm' ? 0.16 : 0.26;
    if (random() > triggerChance) return false;

    // 3) Per-AI authentic signature daily choreography
    if (pet.kind === 'clawd') {
      // Claude: gentle, restrained craftsman — late-night pour-over coffee, quill notes, heartfelt letter, mug polish
      if (night && random() < 0.56) {
        pet.pose = 'nightSip'; pet.sym = 'tilde'; pet.poseUntil = now + 3200;
      } else {
        const pool = [
          { pose: 'write', sym: 'note', dur: 2800 },
          { pose: 'letter', sym: 'heart', dur: 2900 },
          { pose: 'polish', sym: 'spark', dur: 2600 },
          { pose: 'nightSip', sym: 'tilde', dur: 2800 },
        ];
        const act = pool[floor(random() * pool.length)];
        pet.pose = act.pose; pet.sym = act.sym; pet.poseUntil = now + act.dur;
      }
    } else if (pet.kind === 'dragon') {
      // GPT: golden-retriever social hype & cheerleader
      const pool = [
        { pose: 'cheerSticks', sym: 'spark', dur: 2400 },
        { pose: 'spinHop', sym: 'spark', dur: 1450 },
        { pose: 'polish', sym: 'spark', dur: 2400 },
        { pose: 'dragonFlame', sym: 'fireSpark0', dur: 2000 },
      ];
      const act = pool[floor(random() * pool.length)];
      pet.pose = act.pose; pet.sym = act.sym; pet.poseUntil = now + act.dur;
    } else if (pet.kind === 'cat') {
      // Gemini: curious, playful, slightly high-strung multimodal kitty
      const pool = [
        { pose: 'chaseDot', sym: 'spark', dur: 2600 },
        { pose: 'catStretch', sym: 'tilde', dur: 2600 },
        { pose: 'groom', sym: null, dur: 2400 },
        { pose: 'peek', sym: 'q', dur: 1950 },
      ];
      const act = pool[floor(random() * pool.length)];
      pet.pose = act.pose; pet.sym = act.sym; pet.poseUntil = now + act.dur;
    } else if (pet.kind === 'whale') {
      // DeepSeek: signature 3-stage "Deep Thinking" (dots -> lightbulb -> triumphant spout!), fish snack, spout
      if (random() < 0.46) {
        pet.deepThink = { stage: 1, nextAt: now + 2200 };
        pet.pose = 'tilt';
        pet.poseStartTick = tickIdx;
        pet.poseUntil = now + 5200;
        pet.sym = 'q';
        pet.symUntil = now + 2100;
        pet.lastActAt = now;
        pet.lastActivityAt = now;
        return true;
      }
      const pool = [
        { pose: 'eatFish', sym: 'heart', dur: 2800 },
        { pose: 'whaleSpout', sym: 'spark', dur: 2100 },
      ];
      const act = pool[floor(random() * pool.length)];
      pet.pose = act.pose; pet.sym = act.sym; pet.poseUntil = now + act.dur;
    } else {
      return false;
    }

    pet.poseStartTick = tickIdx;
    pet.symUntil = pet.sym ? pet.poseUntil : 0;
    pet.lastActAt = now;
    pet.lastActivityAt = now;
    return true;
  }

  /**
   * Advances DeepSeek deep-think chain, sulk cooldown, dizzy wobble, cliff-peek lean, and subtle idle twitches.
   */
  function stepSpecialStates(pet, now, tickIdx = 0) {
    if (!pet) return;

    // 1) DeepSeek 3-stage "Deep Thinking" sequence: ponder -> idea bulb! -> whaleSpout!
    if (pet.deepThink) {
      if (pet.state !== 'IDLE' || pet.recalled || (pet.sulkUntil || 0) > now || (pet.dizzyUntil || 0) > now) {
        pet.deepThink = null;
      } else if (now >= pet.deepThink.nextAt) {
        if (pet.deepThink.stage === 1) {
          pet.deepThink.stage = 2;
          pet.deepThink.nextAt = now + 1050;
          triggerIdeaBulb(pet, now, 1100);
          pet.pose = 'wow';
          pet.poseStartTick = tickIdx;
          pet.poseUntil = now + 1100;
          pet.sym = null;
          pet.symUntil = 0;
          pet.sqW = -1; pet.sqH = 1; pet.sqUntil = now + 120;
        } else if (pet.deepThink.stage === 2) {
          pet.deepThink.stage = 3;
          pet.deepThink.nextAt = now + 1850;
          pet.pose = 'whaleSpout';
          pet.poseStartTick = tickIdx;
          pet.poseUntil = now + 1850;
          pet.sym = 'spark';
          pet.symUntil = now + 1750;
        } else {
          pet.deepThink = null;
        }
      }
    }

    // 2) Dizzy wobble (orbiting gold stars)
    if (pet.dizzyUntil) {
      if (now >= pet.dizzyUntil) {
        pet.dizzyUntil = 0;
        if (pet.state === 'IDLE') {
          pet.rot = 0;
          pet.pose = 'idle';
          pet.poseUntil = 0;
          pet.sqW = 1; pet.sqH = -1; pet.sqUntil = now + 120;
        }
      } else if (pet.state !== 'DRAG') {
        pet.pose = 'worry';
        pet.poseUntil = pet.dizzyUntil;
        pet.rot = sin(now * 0.017) * 8;
      }
    }

    // 3) Sulk hold (self-heals after persona.sulkMs, or instantly forgiven via pet/feed!)
    if (pet.sulkUntil) {
      if (now >= pet.sulkUntil) {
        pet.sulkUntil = 0;
        pet.pokeCount = 0;
        if (pet.state === 'IDLE') { pet.pose = 'idle'; pet.poseUntil = 0; pet.sym = null; pet.symUntil = 0; }
      } else if (pet.state === 'IDLE') {
        pet.pose = pet.kind === 'dragon' ? 'worry' : 'sulk';
        pet.poseUntil = pet.sulkUntil;
        pet.sym = (pet.kind === 'cat' || pet.kind === 'dragon') ? 'sweat' : 'vein';
        pet.symUntil = pet.sulkUntil;
      }
    }

    // 4) Cliff-peek reset
    if (pet.cliffPeekUntil && now >= pet.cliffPeekUntil) {
      pet.cliffPeekUntil = 0;
      if (pet.state === 'IDLE' && !pet.dizzyUntil) pet.rot = 0;
    }

    // 5) Micro idle ear twitch / tail puff / claw snap
    if (pet.state === 'IDLE' && pet.pose === 'idle' && (!pet.poseUntil || now >= pet.poseUntil)) {
      const m = (tickIdx + (pet.id ? pet.id.length * 7 : 0)) % 41;
      pet.earTwitch = m === 0 ? 'L' : m === 19 ? 'R' : null;
      pet.clawSnap = m === 11 ? 'R' : null;
    } else {
      pet.earTwitch = null;
      pet.clawSnap = null;
    }
  }

  /**
   * Poke combo (1 -> 2-3 blush jiggle -> 4+ character-specific sulk) + sleeping bubble-pop wake!
   */
  function handlePoke(pet, now, tickIdx = 0) {
    if (!pet) return { level: 0, bondId: 'poke' };
    pet.deepThink = null;
    pet.cliffPeekUntil = 0;
    pet.rot = 0;

    // Poking a sleeping pet pops the snot bubble with a startled jolt!
    if (pet.state === 'SLEEP_ON_LINE') {
      pet.state = 'IDLE';
      pet.bubblePopUntil = now + 380;
      pet.pose = 'wow';
      pet.poseStartTick = tickIdx;
      pet.poseUntil = now + 1050;
      pet.sym = 'bang';
      pet.symUntil = now + 950;
      pet.sqW = 2; pet.sqH = -2; pet.sqUntil = now + 150;
      pet.pokeCount = 1;
      pet.lastPokeAt = now;
      pet.lastActivityAt = now;
      return { wokeSleep: true, level: 1, bondId: 'poke' };
    }

    const prevAt = pet.lastPokeAt || 0;
    const count = now - prevAt <= 4200 ? (pet.pokeCount || 0) + 1 : 1;
    pet.pokeCount = count;
    pet.lastPokeAt = now;
    pet.lastActivityAt = now;
    pet.poseStartTick = tickIdx;

    if (count === 1) {
      if (pet.kind === 'cat') { pet.pose = 'wow'; pet.sym = 'bang'; }
      else if (pet.kind === 'whale') { pet.pose = 'tilt'; pet.sym = 'q'; }
      else if (pet.kind === 'clawd') { pet.pose = 'salute'; pet.sym = 'spark'; }
      else { pet.pose = 'happy'; pet.sym = 'spark'; }
      pet.poseUntil = now + 950;
      pet.symUntil = now + 950;
      pet.sqW = 2; pet.sqH = -2; pet.sqUntil = now + 140;
      return { level: 1, bondId: 'poke' };
    }

    if (count <= 3) {
      pet.blushUntil = now + 2200;
      if (pet.kind === 'cat') {
        pet.pose = 'worry'; pet.sym = 'sweat'; // Gemini high-sensitivity fluster
      } else {
        pet.pose = 'jiggle'; pet.sym = pet.kind === 'dragon' ? 'heart' : 'tilde';
      }
      pet.poseUntil = now + 1150;
      pet.symUntil = now + 1150;
      pet.sqW = 2; pet.sqH = -1; pet.sqUntil = now + 150;
      return { level: count, bondId: 'poke' };
    }

    // 4+ pokes -> character-authentic sulk (self-heals after persona.sulkMs or instant forgive on pet/feed)
    const persona = getPersona(pet.kind);
    pet.mirror = !pet.mirror;
    pet.sulkUntil = now + persona.sulkMs;
    pet.pose = pet.kind === 'dragon' ? 'worry' : 'sulk';
    pet.poseUntil = pet.sulkUntil;
    pet.sym = (pet.kind === 'cat' || pet.kind === 'dragon') ? 'sweat' : 'vein';
    pet.symUntil = pet.sulkUntil;
    pet.sqW = -1; pet.sqH = 1; pet.sqUntil = now + 140;
    return { level: count, sulked: true, bondId: 'poke' };
  }

  /**
   * Long-press gentle pet: pink blush cheeks + heart + instant sulk forgiveness!
   */
  function handlePetHold(pet, now, tickIdx = 0) {
    if (!pet) return { forgiven: false };
    const forgiven = clearSulk(pet);
    pet.deepThink = null;
    pet.dizzyUntil = 0;
    pet.rot = 0;
    if (pet.state === 'SLEEP_ON_LINE') pet.state = 'IDLE';
    pet.pose = 'pet';
    pet.poseStartTick = tickIdx;
    pet.poseUntil = now + 1500;
    pet.sym = 'heart';
    pet.symUntil = now + 1500;
    pet.blushUntil = now + 2500;
    pet.lastActivityAt = now;
    return { forgiven };
  }

  /**
   * Right-click character-flavored random feast + nearby pet spectator reaction!
   */
  function handleRandomFeed(pet, allPets, terrain, physics, now, tickIdx = 0) {
    if (!pet) return { dish: 'feedDonut', spectators: 0 };
    const forgiven = clearSulk(pet);
    pet.deepThink = null;
    pet.dizzyUntil = 0;
    pet.rot = 0;
    if (pet.state === 'SLEEP_ON_LINE') pet.state = 'IDLE';

    const pool = getPersona(pet.kind).feedPool;
    const dish = pool[floor(random() * pool.length)] || 'feedDonut';
    pet.pose = dish;
    pet.poseStartTick = tickIdx;
    pet.poseUntil = now + 2600;
    pet.sym = 'heart';
    pet.symUntil = now + 2600;
    pet.blushUntil = now + 2400;
    pet.lastFedAt = now;
    pet.lastActivityAt = now;

    // Nearby calm pet peeks enviously at the snack (GPT Dragon even trots closer on same ledge!)
    let spectators = 0;
    const myPane = pet.ledge?.paneId || pet.paneId || 'chat';
    if (Array.isArray(allPets)) {
      const cands = allPets
        .filter((o) => o && o !== pet && o.state === 'IDLE' && !o.recalled && !(o.sulkUntil > now) && !(o.dizzyUntil > now) && (o.ledge?.paneId || o.paneId || 'chat') === myPane)
        .map((o) => ({ o, d: hypot(o.x - pet.x, o.y - pet.y) }))
        .filter((x) => x.d <= 200)
        .sort((a, b) => (a.o.kind === 'dragon' ? -40 : 0) + a.d - ((b.o.kind === 'dragon' ? -40 : 0) + b.d));

      if (cands.length) {
        const watcher = cands[0].o;
        watcher.mirror = pet.x < watcher.x;
        watcher.pose = 'gaze';
        watcher.poseStartTick = tickIdx;
        watcher.poseUntil = now + 2100;
        watcher.sym = watcher.kind === 'dragon' ? 'spark' : 'q';
        watcher.symUntil = now + 1950;
        watcher.lastActivityAt = now;
        spectators = 1;
        // Same ledge & comfortable distance -> trot a few steps closer to watch!
        if (watcher.ledge && pet.ledge && watcher.ledge === pet.ledge && abs(pet.x - watcher.x) > 64 && abs(pet.x - watcher.x) <= 135 && physics?.clampOnLedge) {
          if (watcher.kind === 'dragon' || random() < 0.55) {
            const stopX = physics.clampOnLedge(watcher.ledge, pet.x + (watcher.x < pet.x ? -48 : 48), watcher.scale || 1);
            if (abs(stopX - watcher.x) >= 16) {
              watcher.state = physics.STATES.WALK_LEDGE;
              watcher.walkTargetX = stopX;
              watcher.mirror = stopX < watcher.x;
              watcher.pose = 'walk';
              watcher.stateChangedAt = now;
            }
          }
        }
      }
    }
    const bondId = dish === 'feedCoffee' ? 'feed_coffee' : dish === 'eatFish' ? 'feed_fish' : 'feed_donut';
    return { dish, forgiven, spectators, bondId };
  }

  /**
   * Drag shake detector: rapid left-right shaking triggers orbiting 3px gold dizzy stars!
   */
  function trackDragShake(pet, vx, now) {
    if (!pet) return false;
    const dir = vx > 175 ? 1 : vx < -175 ? -1 : 0;
    if (!dir) return false;
    if (!pet.shakeState || now - pet.shakeState.lastFlipAt > 650) {
      pet.shakeState = { lastDir: dir, flips: 0, lastFlipAt: now };
      return false;
    }
    if (dir !== pet.shakeState.lastDir) {
      pet.shakeState.lastDir = dir;
      pet.shakeState.flips += 1;
      pet.shakeState.lastFlipAt = now;
      if (pet.shakeState.flips >= 3) {
        pet.shakeState.flips = 0;
        pet.dizzyUntil = now + 1650;
        pet.pose = 'worry';
        pet.sym = null;
        pet.symUntil = 0;
        return true;
      }
    }
    return false;
  }

  function triggerImpactDizzy(pet, impactSpeed, now) {
    if (!pet || impactSpeed < 420) return false;
    pet.dizzyUntil = max(pet.dizzyUntil || 0, now + 1450);
    pet.pose = 'worry';
    pet.poseUntil = pet.dizzyUntil;
    pet.sym = null;
    pet.symUntil = 0;
    return true;
  }

  /**
   * Dual-pet social micro-scenes: encounter greetings (GPT leads!) & stacking micro-expressions.
   */
  function stepSocialMicroScenes(pets, terrain, physics, now, tickIdx = 0) {
    if (!Array.isArray(pets) || pets.length < 2) return 0;
    let triggered = 0;

    // 1) Stacking expressions: bottom holder briefly sweats under load, top rider waves happily!
    for (let i = 0; i < pets.length; i++) {
      const rider = pets[i];
      if (!rider || !rider.stackedOn) continue;
      const holder = pets.find((p) => p.id === rider.stackedOn);
      if (!holder) continue;
      if (now - (rider.lastStackEmoteAt || 0) >= 3400) {
        rider.lastStackEmoteAt = now;
        if (holder.state === 'IDLE' && !(holder.sulkUntil > now) && !(holder.dizzyUntil > now)) {
          holder.pose = 'worry'; holder.poseStartTick = tickIdx; holder.poseUntil = now + 1150;
          holder.sym = 'sweat'; holder.symUntil = now + 1150;
        }
        if (rider.state === 'IDLE' && !(rider.sulkUntil > now) && !(rider.dizzyUntil > now)) {
          rider.pose = rider.kind === 'whale' ? 'sleep' : 'wave';
          rider.poseStartTick = tickIdx;
          rider.poseUntil = now + 1250;
          rider.sym = rider.kind === 'whale' ? 'z1' : 'note';
          rider.symUntil = now + 1250;
        }
        triggered++;
      }
    }

    // 2) Same-ledge encounter greeting (restrained 22s cooldown per pet)
    for (let i = 0; i < pets.length; i++) {
      const a = pets[i];
      if (!a || a.state !== 'IDLE' || a.recalled || a.stackedOn || (a.sulkUntil || 0) > now || (a.dizzyUntil || 0) > now || a.deepThink) continue;
      if (a.poseUntil > now || now - (a.lastGreetAt || 0) < 22000) continue;
      for (let j = i + 1; j < pets.length; j++) {
        const b = pets[j];
        if (!b || b.state !== 'IDLE' || b.recalled || b.stackedOn || (b.sulkUntil || 0) > now || (b.dizzyUntil || 0) > now || b.deepThink) continue;
        if (b.poseUntil > now || now - (b.lastGreetAt || 0) < 22000) continue;
        if (abs(a.y - b.y) > 14) continue;
        const dx = abs(a.x - b.x);
        if (dx < 34 || dx > 90) continue;
        const pSocial = max(getPersona(a.kind).socialChance, getPersona(b.kind).socialChance);
        if (random() > pSocial * 0.45) { a.lastGreetAt = now - 16000; continue; }

        a.mirror = b.x < a.x;
        b.mirror = a.x < b.x;
        a.pose = a.kind === 'dragon' ? 'chatGreet' : 'wave';
        b.pose = b.kind === 'dragon' ? 'chatGreet' : 'wave';
        a.poseStartTick = b.poseStartTick = tickIdx;
        a.poseUntil = b.poseUntil = now + 1750;
        a.sym = 'heart'; b.sym = 'note';
        a.symUntil = b.symUntil = now + 1700;
        a.blushUntil = b.blushUntil = now + 1500;
        a.lastGreetAt = b.lastGreetAt = now;
        a.lastActivityAt = b.lastActivityAt = now;
        triggered++;
        break;
      }
    }
    return triggered;
  }

  /**
   * Subtle cursor curiosity: nearby stationary cursor triggers eye tracking + gentle curious head tilt (Gemini Cat most attentive!).
   */
  function stepCursorCuriosity(pets, cursor, now, tickIdx = 0) {
    if (!Array.isArray(pets) || !cursor || !Number.isFinite(cursor.x)) return;
    const idleMs = now - (cursor.movedAt || 0);
    const active = idleMs >= 380 && idleMs <= 9000;
    for (let i = 0; i < pets.length; i++) {
      const p = pets[i];
      if (!p) continue;
      if (!active || p.state !== 'IDLE' || p.recalled || (p.sulkUntil || 0) > now || (p.dizzyUntil || 0) > now || p.deepThink || (p.poseUntil && p.poseUntil > now && p.pose !== 'tilt')) {
        p.eyeScan = 0;
        continue;
      }
      const dx = cursor.x - p.x;
      const dy = cursor.y - (p.y - 14 * (p.scale || 1));
      const dist = hypot(dx, dy);
      if (dist >= 44 && dist <= 122) {
        const wantMirror = dx < -12;
        p.eyeScan = p.mirror ? (dx < -10 ? 1 : dx > 10 ? -1 : 0) : (dx < -10 ? -1 : dx > 10 ? 1 : 0);
        if (now - (p.lastCursorTiltAt || 0) >= 13000) {
          p.lastCursorTiltAt = now;
          const sens = getPersona(p.kind).cursorSens;
          if (random() < sens * 0.45) {
            p.mirror = wantMirror;
            p.eyeScan = 0;
            p.pose = 'tilt';
            p.poseStartTick = tickIdx;
            p.poseUntil = now + 1350;
            if (p.kind === 'cat') { p.sym = 'q'; p.symUntil = now + 1200; }
          }
        }
      } else {
        p.eyeScan = 0;
      }
    }
  }

  function hasActiveOverlay(pet, now) {
    if (!pet) return false;
    return Boolean(
      pet.state === 'SLEEP_ON_LINE' ||
      (pet.blushUntil || 0) > now ||
      (pet.bubblePopUntil || 0) > now ||
      (pet.dizzyUntil || 0) > now ||
      (pet.ideaUntil || 0) > now ||
      (pet.deepThink && pet.deepThink.stage === 1)
    );
  }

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
    const px = 3;
    const gx = (c) => (8 + c) * px;
    const gy = (r) => (16 + r) * px;
    const loafShift = (pet.pose === 'loaf' || pet.pose === 'catStretch') ? 3 : 0;

    // 1) Pink pixel cheeks (blush) — symmetric on both cheeks
    if ((pet.blushUntil || 0) > now) {
      const fade = min(1, (pet.blushUntil - now) / 400);
      ctx.save();
      ctx.globalAlpha = 0.88 * fade;
      const by = gy(4) + loafShift;
      ctx.fillStyle = '#ff8fb1';
      ctx.fillRect(gx(3), by, 6, 3);
      ctx.fillRect(gx(11), by, 6, 3);
      ctx.fillStyle = '#ffc4d6';
      ctx.fillRect(gx(3), by, 3, 3);
      ctx.fillRect(gx(11), by, 3, 3);
      ctx.restore();
    }

    // 2) Dynamic breathing sleep snot bubble + gently rising Z
    if (pet.state === 'SLEEP_ON_LINE') {
      const phase = (now % 2400) / 2400; // 0..1 smooth breath cycle
      const swell = 0.5 - 0.5 * cos(phase * PI * 2); // 0 -> 1 -> 0
      const bx = pet.mirror ? gx(2) : gx(13);
      const by = gy(4) + loafShift;
      ctx.save();
      if (swell < 0.35) {
        // Small 3x3 pixel bubble
        ctx.fillStyle = 'rgba(130, 212, 255, 0.78)';
        ctx.fillRect(bx, by, 6, 6);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(bx, by, 3, 3);
      } else if (swell < 0.72) {
        // Medium rounded pixel bubble
        ctx.fillStyle = 'rgba(122, 206, 255, 0.76)';
        ctx.fillRect(bx - 3, by - 3, 9, 9);
        ctx.fillStyle = 'rgba(196, 236, 255, 0.9)';
        ctx.fillRect(bx, by - 3, 3, 3);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(bx - 3, by - 3, 3, 3);
      } else {
        // Big puffed pixel bubble
        const ox = pet.mirror ? bx - 6 : bx - 3;
        ctx.fillStyle = 'rgba(104, 198, 255, 0.72)';
        ctx.fillRect(ox, by - 6, 12, 12);
        ctx.fillStyle = 'rgba(190, 235, 255, 0.85)';
        ctx.fillRect(ox + 3, by - 3, 6, 6);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(ox + 3, by - 6, 3, 3);
      }
      // Alternating rising pixel Z above head
      const zt = (now % 1800) / 1800;
      const zx = pet.mirror ? gx(1) - round(zt * 4) : gx(13) + round(zt * 4);
      const zy = gy(-2) - round(zt * 12);
      ctx.globalAlpha = max(0, 1 - abs(zt * 2 - 1) * 0.85);
      ctx.fillStyle = '#c8dcff';
      ctx.fillRect(zx, zy, 9, 3);
      ctx.fillRect(zx + 3, zy + 3, 3, 3);
      ctx.fillRect(zx, zy + 6, 9, 3);
      ctx.restore();
    }

    // 3) Popped bubble burst droplets when poked awake from sleep!
    if ((pet.bubblePopUntil || 0) > now) {
      const t = 1 - (pet.bubblePopUntil - now) / 380;
      const bx = pet.mirror ? gx(2) : gx(13);
      const by = gy(3);
      const dirs = [[-1, -1.2], [1.1, -1], [-1.3, 0.4], [1.2, 0.6], [0, -1.5]];
      ctx.save();
      ctx.globalAlpha = max(0, 1 - t);
      for (let i = 0; i < dirs.length; i++) {
        const dx = round(dirs[i][0] * (4 + t * 14));
        const dy = round(dirs[i][1] * (4 + t * 14));
        ctx.fillStyle = i % 2 === 0 ? '#8ad6ff' : '#ffffff';
        ctx.fillRect(bx + dx, by + dy, 3, 3);
      }
      ctx.restore();
    }

    // 4) Orbiting 3px gold dizzy stars above head
    if ((pet.dizzyUntil || 0) > now) {
      const ang0 = (now / 155) % (PI * 2);
      const cx = 48, cy = 34;
      ctx.save();
      for (let i = 0; i < 3; i++) {
        const a = ang0 + (i * PI * 2) / 3;
        const sx = round(cx + cos(a) * 16);
        const sy = round(cy + sin(a) * 5);
        const front = sin(a) >= 0;
        ctx.globalAlpha = front ? 1 : 0.55;
        ctx.fillStyle = i === 0 ? '#fff3a8' : '#ffd24d';
        ctx.fillRect(sx - 1, sy - 1, 3, 3);
        if (front) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(sx - 1, sy - 4, 3, 3);
        }
      }
      ctx.restore();
    }

    // 5) Flashing 3px idea lightbulb (bulbOff -> glowing golden bulbOn + rays!)
    if ((pet.ideaUntil || 0) > now) {
      const elapsed = now - (pet.ideaStartAt || (pet.ideaUntil - 1200));
      const lit = elapsed >= 180;
      const cx = 45, cy = 18;
      ctx.save();
      ctx.globalAlpha = min(1, (pet.ideaUntil - now) / 260);
      // Bulb glass
      ctx.fillStyle = lit ? '#ffe45e' : '#8a8e99';
      ctx.fillRect(cx, cy, 9, 9);
      ctx.fillStyle = lit ? '#ffffff' : '#b8bcc8';
      ctx.fillRect(cx + 3, cy + 3, 3, 3);
      // Screw base
      ctx.fillStyle = '#c9a66b';
      ctx.fillRect(cx + 3, cy + 9, 3, 3);
      // Twinkling rays when lit
      if (lit && floor(now / 120) % 2 === 0) {
        ctx.fillStyle = '#fff199';
        ctx.fillRect(cx + 3, cy - 6, 3, 3);
        ctx.fillRect(cx - 6, cy + 3, 3, 3);
        ctx.fillRect(cx + 12, cy + 3, 3, 3);
        ctx.fillRect(cx - 3, cy - 3, 3, 3);
        ctx.fillRect(cx + 9, cy - 3, 3, 3);
      }
      ctx.restore();
    }

    // 6) DeepSeek pulsing 3px deep-thinking dots (... thinking chain!)
    if (pet.deepThink && pet.deepThink.stage === 1) {
      const activeIdx = floor(now / 260) % 3;
      const baseX = 39, baseY = 27;
      ctx.save();
      for (let i = 0; i < 3; i++) {
        const up = i === activeIdx ? -3 : 0;
        ctx.fillStyle = i === activeIdx ? '#86b5ff' : 'rgba(134, 181, 255, 0.55)';
        ctx.fillRect(baseX + i * 6, baseY + up, 3, 3);
      }
      ctx.restore();
    }
  }

  return {
    AI_PERSONAS,
    getPersona,
    isLateNight,
    getSleepBias,
    triggerIdeaBulb,
    clearSulk,
    trySignatureIdleAct,
    stepSpecialStates,
    handlePoke,
    handlePetHold,
    handleRandomFeed,
    trackDragShake,
    triggerImpactDizzy,
    stepSocialMicroScenes,
    stepCursorCuriosity,
    hasActiveOverlay,
    drawCustomOverlays,
  };
});
