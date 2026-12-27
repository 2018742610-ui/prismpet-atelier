// Ch30 Four-Pet Personality Director, Tier 1 Local Semantic Engine & Tier 2 Async LLM Bridge (0 text bubbles)
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root && typeof root === 'object') root.__agPrismMascotBrainDirector = api;
  if (typeof window !== 'undefined' && window && window !== root) window.__agPrismMascotBrainDirector = api;
})(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  const VALID_MOODS = new Set(['frustrated', 'excited', 'curious', 'focused', 'tired', 'relieved', 'neutral']);
  const VALID_SCENES = new Set(['inspect_bug', 'comfort', 'celebrate', 'read_together', 'startled', 'chill']);
  const VALID_MOVES = new Set(['hop_to_line', 'nuzzle_line', 'inspect_code', 'patrol_line', 'climb_away', 'gather_line', 'back_off']);
  const VALID_POSES = new Set([
    'idle', 'happy', 'wow', 'worry', 'sulk', 'angry', 'tilt', 'cheerSticks',
    'readAlong', 'write', 'slashPlan', 'slashLearnBook', 'slashLearnBulb',
    'nightSip', 'dragonFlame', 'whaleSpout', 'sleep', 'yawn', 'chatGreet',
    'salute', 'spinHop', 'wave', 'pet', 'loaf', 'groom',
    'chaseDot', 'catStretch', 'peek', 'polish', 'eatFish', 'letter', 'eat', 'feedCoffee', 'feedDonut',
  ]);
  const VALID_SYMS = new Set(['heart', 'spark', 'bang', 'q', 'sweat', 'vein', 'note', 'tilde', 'z1', 'fireSpark0']);

  const mkRx = (m) => Object.fromEntries(Object.entries(m).map(([k, [move, pose, sym]]) => [k, { move, pose, sym }]));
  const PET_PROFILES = Object.freeze({
    cat: Object.freeze({
      role: 'curious-sensitive',
      affinities: { comfort: 3, curious: 4, frustrated: 3, tired: 3, excited: 2, focused: 1, chill: 2 },
      reactions: mkRx({ frustrated: ['nuzzle_line', 'worry', 'sweat'], excited: ['hop_to_line', 'chaseDot', 'spark'], curious: ['hop_to_line', 'peek', 'q'], focused: ['patrol_line', 'tilt', 'q'], tired: ['nuzzle_line', 'catStretch', 'tilde'], relieved: ['hop_to_line', 'groom', 'heart'], neutral: ['hop_to_line', 'peek', 'note'] }),
    }),
    clawd: Object.freeze({
      role: 'gentle-craftsman',
      affinities: { inspect_bug: 4, comfort: 3, frustrated: 3, focused: 4, curious: 2, excited: 2, tired: 2, chill: 2 },
      reactions: mkRx({ frustrated: ['inspect_code', 'write', 'sweat'], excited: ['hop_to_line', 'letter', 'heart'], curious: ['inspect_code', 'readAlong', 'q'], focused: ['inspect_code', 'write', 'note'], tired: ['nuzzle_line', 'nightSip', 'tilde'], relieved: ['hop_to_line', 'polish', 'spark'], neutral: ['hop_to_line', 'readAlong', 'note'] }),
    }),
    dragon: Object.freeze({
      role: 'golden-hype',
      affinities: { celebrate: 4, excited: 4, comfort: 3, startled: 2, frustrated: 2, focused: 2, curious: 2, chill: 1 },
      reactions: mkRx({ frustrated: ['nuzzle_line', 'chatGreet', 'heart'], excited: ['gather_line', 'cheerSticks', 'spark'], curious: ['hop_to_line', 'wow', 'spark'], focused: ['hop_to_line', 'slashPlan', 'spark'], tired: ['nuzzle_line', 'chatGreet', 'heart'], relieved: ['gather_line', 'dragonFlame', 'fireSpark0'], neutral: ['patrol_line', 'wave', 'note'] }),
    }),
    whale: Object.freeze({
      role: 'deep-thinker',
      affinities: { chill: 4, focused: 4, inspect_bug: 3, relieved: 3, tired: 3, excited: 2, curious: 3, frustrated: 1 },
      reactions: mkRx({ frustrated: ['inspect_code', 'slashLearnBulb', 'q'], excited: ['gather_line', 'whaleSpout', 'spark'], curious: ['patrol_line', 'tilt', 'q'], focused: ['patrol_line', 'slashLearnBulb', 'note'], tired: ['hop_to_line', 'sleep', 'z1'], relieved: ['hop_to_line', 'whaleSpout', 'heart'], neutral: ['patrol_line', 'eatFish', 'tilde'] }),
    }),
  });

  const RE_ERROR = /(?:报错|崩溃|失败|不行|卡住|救命|出错|不对|异常|崩溃了|烦死|头大|bug|error|exception|typeerror|referenceerror|syntaxerror|failed|crash|broken|stuck|panic|stack trace|cannot read|undefined is not)/i;
  const RE_EXCITED = /(?:成功|太棒|厉害|牛|搞定|完美|通过|开心|太好了|赞|绝了|谢谢|感谢|哈哈|awesome|great|amazing|perfect|fixed|solved|passed|works|yay|thanks|thank you|🎉|🚀|✅|👏|❤️)/i;
  const RE_CURIOUS = /(?:[?？]$|为什么|怎么|如何|能不能|是否|哪个|啥意思|可以吗|分析一下|what\b|how\b|why\b|could we|can you|explain)/i;
  const RE_TIRED = /(?:好累|好困|熬夜|睡觉|休息|扛不住|太晚了|下班|tired|sleepy|exhausted|late night|need sleep)/i;
  const RE_RELIEVED = /(?:终于|总算|还好|松口气|原来如此|明白了|懂了|finally|phew|got it|makes sense|relieved)/i;

  function pickTargetLedgeIndex(ls, role, re) {
    if (!Array.isArray(ls) || !ls.length) return -1;
    if (re) for (let i = ls.length - 1; i >= 0; i--) if (re.test(String(ls[i].textSnippet || ''))) return i;
    if (role) for (let i = ls.length - 1; i >= 0; i--) if (ls[i].role === role) return i;
    return ls.length - 1;
  }

  function analyzeLocalContext(turns = [], ledges = [], opts = {}) {
    const rec = Array.isArray(turns) ? turns.slice(-3) : [], lat = rec[rec.length - 1] || null;
    const txt = String(lat?.text || '').trim(), comb = rec.map((t) => String(t?.text || '')).join('\n');
    const kinds = Array.isArray(opts.petKinds) && opts.petKinds.length ? opts.petKinds : ['clawd', 'cat'];
    const hr = Number.isFinite(opts.hour) ? opts.hour : new Date().getHours();
    const hasCode = Array.isArray(ledges) && ledges.some((l) => l.role === 'code' || l.kind === 'code');
    let mood = 'neutral', scene = 'read_together', intensity = 0.45, targetLineIndex = -1;
    const set = (m, s, k, r, re) => { mood = m; scene = s; intensity = k; targetLineIndex = pickTargetLedgeIndex(ledges, r, re); };
    if (RE_ERROR.test(txt)) set('frustrated', 'inspect_bug', 0.85, hasCode ? 'code' : lat?.role, RE_ERROR);
    else if (RE_EXCITED.test(txt)) set('excited', 'celebrate', 0.88, lat?.role || 'user', RE_EXCITED);
    else if (RE_RELIEVED.test(txt)) set('relieved', 'chill', 0.72, lat?.role || 'user', RE_RELIEVED);
    else if (RE_TIRED.test(txt) || ((hr >= 23 || hr < 5) && txt.length > 0 && txt.length < 160 && !RE_CURIOUS.test(txt))) set('tired', 'comfort', 0.7, 'user', RE_TIRED);
    else if (RE_CURIOUS.test(txt)) set('curious', 'read_together', 0.65, lat?.role || 'user', RE_CURIOUS);
    else if (hasCode || /```|function\s+|const\s+|class\s+|import\s+/i.test(comb)) set('focused', 'read_together', 0.6, 'code', null);
    else if (txt) set('neutral', 'read_together', 0.45, lat?.role || 'user', null);
    const ranked = kinds.map((k) => { const p = PET_PROFILES[k] || PET_PROFILES.clawd; return { k, p, s: (p.affinities[scene] || 0) + (p.affinities[mood] || 0) + Math.random() * 0.6 }; }).sort((a, b) => b.s - a.s);
    const cnt = intensity >= 0.82 ? Math.min(3, ranked.length) : intensity >= 0.65 ? Math.min(2, ranked.length) : 1;
    const actors = ranked.slice(0, cnt).map(({ k, p }) => { const r = p.reactions[mood] || p.reactions.neutral; return { pet: k, move: r.move, pose: r.pose, sym: r.sym }; });
    return { source: 'tier1-local', mood, scene, intensity, targetLineIndex, actors };
  }

  function validateBehaviorPlan(raw, avail = [], ledges = []) {
    if (!raw || typeof raw !== 'object') return null;
    const mood = VALID_MOODS.has(raw.mood) ? raw.mood : 'neutral', scene = VALID_SCENES.has(raw.scene) ? raw.scene : 'read_together';
    const ri = Number(raw.intensity), intensity = Number.isFinite(ri) ? Math.max(0.1, Math.min(1, ri)) : 0.6;
    const mx = Array.isArray(ledges) ? ledges.length - 1 : -1, rx = Number(raw.targetLineIndex);
    const targetLineIndex = Number.isInteger(rx) && rx >= 0 && rx <= mx ? rx : mx;
    const ks = new Set(Array.isArray(avail) && avail.length ? avail : ['clawd', 'cat', 'dragon', 'whale']), seen = new Set(), actors = [];
    for (const a of (Array.isArray(raw.actors) ? raw.actors : [])) {
      if (actors.length >= 3 || !a || typeof a !== 'object') continue;
      let pet = String(a.pet || '').trim().toLowerCase();
      if (pet === 'crab') pet = 'clawd';
      if (!ks.has(pet) || seen.has(pet)) continue;
      seen.add(pet);
      const fb = (PET_PROFILES[pet] || PET_PROFILES.clawd).reactions[mood] || PET_PROFILES.clawd.reactions.neutral;
      actors.push({ pet, move: VALID_MOVES.has(a.move) ? a.move : fb.move, pose: VALID_POSES.has(a.pose) ? a.pose : fb.pose, sym: a.sym === null ? null : VALID_SYMS.has(a.sym) ? a.sym : fb.sym });
    }
    if (!actors.length && ks.size > 0) {
      const f = Array.from(ks)[0], fb = (PET_PROFILES[f] || PET_PROFILES.clawd).reactions[mood] || PET_PROFILES.clawd.reactions.neutral;
      actors.push({ pet: f, move: fb.move, pose: fb.pose, sym: fb.sym });
    }
    return { source: String(raw.source || 'tier2-llm'), mood, scene, intensity, targetLineIndex, actors };
  }

  function extractRecentTurns(doc, maxT = 4) {
    if (!doc || typeof doc.querySelectorAll !== 'function') return [];
    const ns = Array.from(doc.querySelectorAll('[data-testid="user-message"], [data-testid="agent-response"], [data-testid="planner-response-text"]')), out = [];
    for (let i = Math.max(0, ns.length - maxT * 2); i < ns.length; i++) {
      const el = ns[i], raw = String(el.textContent || '').replace(/\s+/g, ' ').trim();
      if (!raw) continue;
      out.push({ role: el.getAttribute?.('data-testid') === 'user-message' ? 'user' : 'assistant', text: raw.length > 360 ? `${raw.slice(0, 180)} ... ${raw.slice(-160)}` : raw });
    }
    return out.slice(-maxT);
  }

  function compactLineCatalog(ls, maxL = 16) {
    if (!Array.isArray(ls) || !ls.length) return [];
    const sl = ls.slice(-maxL), off = ls.length - sl.length;
    return sl.map((l, i) => ({ i: off + i, role: l.role || 'assistant', kind: l.kind || 'textLine', text: String(l.textSnippet || '').slice(0, 90) }));
  }

  function executeBehaviorPlan(plan, pets, terrain, physics, now) {
    if (!plan || !Array.isArray(pets) || !pets.length || !terrain || !physics) return 0;
    const ledges = (terrain.textLedges || []).filter((l) => l && (l.paneId || 'chat') === 'chat'), maxDx = Number(physics.MAX_SINGLE_HOP_DX) || 135;
    const targetLedge = (plan.targetLineIndex >= 0 && ledges[plan.targetLineIndex]) || ledges[ledges.length - 1] || terrain.composerLedge || terrain.floorLedge;
    if (!targetLedge) return 0;
    const setAct = (p, d, t) => Object.assign(p, { pose: d.pose, poseUntil: now + t, sym: d.sym, symUntil: now + t, lastActivityAt: now });
    let acted = 0;
    const actors = plan.actors || [];
    for (let i = 0; i < actors.length; i++) {
      const dir = actors[i], pet = pets.find((p) => p.kind === dir.pet && !p.recalled && p.state !== physics.STATES.DRAG);
      if (!pet) continue;
      const durMs = plan.intensity >= 0.8 ? 3400 : 2500;
      if ((pet.ledge?.paneId || pet.paneId || 'chat') !== 'chat') { setAct(pet, dir, durMs); acted++; continue; }
      let destLedge = targetLedge;
      if (dir.move === 'inspect_code') { const cl = [...ledges].reverse().find((l) => l.kind === 'code' || l.role === 'code'); if (cl) destLedge = cl; }
      else if (dir.move === 'climb_away' && terrain.walls?.length) {
        const w = terrain.walls.reduce((b, c) => (Math.abs(c.x - pet.x) < Math.abs(b.x - pet.x) ? c : b), terrain.walls[0]);
        const jx = w.side === 'left' ? w.x + 14 : w.x - 14, jy = Math.max(w.y1 + 36, Math.min(w.y2 - 36, targetLedge.y - 30));
        if (Math.abs(jx - pet.x) <= maxDx) { physics.startJumpToLedge(pet, { id: w.id, kind: 'wall', inViewport: false, x1: jx - 4, x2: jx + 4, y: jy, scale: 0.88, _attachWall: w }, jx, now); pet.sym = dir.sym; pet.symUntil = now + 2200; acted++; continue; }
      }
      const sc = destLedge.scale || 1, b = physics.ledgeBoundsX ? physics.ledgeBoundsX(destLedge, sc) : { lo: destLedge.x1 + 10, hi: Math.max(destLedge.x1 + 10, destLedge.x2 - 10) };
      let dx = physics.pickRestX(destLedge, pet.x, sc, maxDx);
      if (dir.move === 'nuzzle_line') dx = b.hi;
      else if (dir.move === 'back_off') dx = b.lo;
      else if (i > 0) dx = Math.max(b.lo, Math.min(b.hi, dx + (i % 2 === 1 ? -1 : 1) * (32 + i * 14)));
      if (pet.ledge === destLedge && Math.abs(pet.x - dx) < 36) setAct(pet, dir, durMs);
      else if (physics.navigateToLedge) { if (!physics.navigateToLedge(pet, destLedge, dx, now, { terrain, onLandPose: dir.pose, onLandSym: dir.sym, onLandDur: durMs })) setAct(pet, dir, durMs); }
      else if (Math.abs(dx - pet.x) <= maxDx) physics.startJumpToLedge(pet, destLedge, dx, now, { onLandPose: dir.pose, onLandSym: dir.sym, onLandDur: durMs });
      else setAct(pet, dir, durMs);
      acted++;
    }
    return acted;
  }

  function createBrainRpcBridge(win) {
    const w = win || (typeof window !== 'undefined' ? window : globalThis), pending = new Map();
    let nextId = 1;
    const resolveFn = (id, payload) => { const e = pending.get(id); if (!e) return; pending.delete(id); clearTimeout(e.timer); e.resolve(payload); };
    try { w.__agPrismMascotRoamResolve = resolveFn; } catch {}
    try { globalThis.__agPrismMascotRoamResolve = resolveFn; } catch {}
    return {
      call(action, data = {}, timeoutMs = 8500) {
        const rpcFn = w?.__agPrismMascotRoamRpc || globalThis.__agPrismMascotRoamRpc;
        if (typeof rpcFn !== 'function') return Promise.resolve({ ok: false, error: 'rpc_unavailable' });
        const reqId = nextId++;
        return new Promise((resolve) => {
          const timer = setTimeout(() => { pending.delete(reqId); resolve({ ok: false, error: 'timeout' }); }, timeoutMs);
          pending.set(reqId, { resolve, timer });
          try { rpcFn(JSON.stringify({ reqId, action, ...data })); } catch (err) { pending.delete(reqId); clearTimeout(timer); resolve({ ok: false, error: String(err?.message || err || 'rpc_send_failed') }); }
        });
      },
      dispose() {
        for (const [, e] of pending) { clearTimeout(e.timer); e.resolve({ ok: false, error: 'disposed' }); }
        pending.clear();
        try { if (w.__agPrismMascotRoamResolve === resolveFn) delete w.__agPrismMascotRoamResolve; } catch {}
        try { if (globalThis.__agPrismMascotRoamResolve === resolveFn) delete globalThis.__agPrismMascotRoamResolve; } catch {}
      },
    };
  }

  return { VALID_POSES, analyzeLocalContext, validateBehaviorPlan, extractRecentTurns, compactLineCatalog, executeBehaviorPlan, createBrainRpcBridge };
});
