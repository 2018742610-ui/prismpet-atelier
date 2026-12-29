// Ch30 In-Chat Image Border Platforming & Interactive Gallery Engine
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root && typeof root === 'object') root.__agPrismMascotRoamMedia = api;
  if (typeof window !== 'undefined' && window && window !== root) window.__agPrismMascotRoamMedia = api;
})(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  const { abs, floor, max, min, random, round, sin, PI } = Math;
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const r1 = (v) => round(v * 10) / 10;

  const MIN_IMG_W = 56, MIN_IMG_H = 44, MAX_FRAMES = 16;
  const IGNORE_BASE = '.sr-only,[aria-hidden="true"],[hidden],[role="dialog"],[role="menu"],.ag-roam-stage,.ag-cs-crab,#ag-prism-overlay-portal';
  const sampleCache = typeof WeakMap === 'function' ? new WeakMap() : null;
  let sampleCv = null;

  const stMod = () => (typeof window !== 'undefined' && window.__agPrismMascotRoamStyles) || globalThis.__agPrismMascotRoamStyles;
  const safeRect = (el) => stMod()?.safeRect?.(el) ?? null;

  function isMediaEl(el, r, win, scopeEl) {
    if (!el || !r || r.width < MIN_IMG_W || r.height < MIN_IMG_H || el.hidden) return false;
    const tag = String(el.tagName || '').toLowerCase();
    if (tag === 'img' && (el.complete === false || (Number.isFinite(el.naturalWidth) && el.naturalWidth === 0))) return false;
    if (tag === 'canvas' && (r.width < 110 || r.height < 80)) return false;
    try {
      const sel = `${IGNORE_BASE},${stMod()?.SEL?.COMP || '.surface-composer-card,[data-testid="agent-input-box"]'}`;
      if (stMod()?.isIg ? stMod().isIg(el, scopeEl, sel) : el.closest?.(sel)) return false;
    } catch {}
    if (r.width < 72 && r.height < 72 && /avatar|icon|logo|emoji/.test(`${el.alt || ''} ${el.className || ''}`.toLowerCase())) return false;
    try {
      const cs = win?.getComputedStyle?.(el);
      if (cs && (stMod()?.isHidCs?.(cs) || (cs.opacity !== '' && cs.opacity !== undefined && Number(cs.opacity) <= 0.08))) return false;
    } catch {}
    return true;
  }

  function syncScrollXY(pet, scrollEl, scrollRect) {
    if (!scrollEl || !scrollRect) return;
    pet.scrollX = pet.x - scrollRect.left + (Number(scrollEl.scrollLeft) || 0);
    pet.scrollY = pet.y - scrollRect.top + (Number(scrollEl.scrollTop) || 0);
  }

  function collectImageFrames(doc, win, panes, viewportEl, vpRect, viewClipMod, stickyOccluders, computeScaleFn, buildRestZonesFn) {
    const frames = [], topLedges = [], boundaries = [];
    if (!doc || !Array.isArray(panes)) return { frames, topLedges, boundaries };
    const seen = new Set(), scopes = [];
    if (viewportEl && vpRect && vpRect.width >= 80 && vpRect.height >= 60) {
      scopes.push({ paneId: 'chat', rootEl: viewportEl, scrollEl: viewportEl, scrollRect: vpRect });
    }
    for (let i = 0; i < panes.length; i++) {
      const pn = panes[i];
      if (!pn || pn.id === 'sidebar' || !pn.el || (pn.id === 'chat' && viewportEl)) continue;
      scopes.push({ paneId: pn.id, rootEl: pn.scrollEl || pn.el, scrollEl: pn.scrollEl || null, scrollRect: pn.scrollRect || pn.rect });
    }

    const mkLedge = (id, kind, sc, el, r, x1, x2, y, offY, lh, fid, clipData) => ({
      id, kind, role: 'media', paneId: sc.paneId, inViewport: Boolean(sc.scrollEl),
      paneScrollEl: sc.scrollEl || null, paneScrollRect: sc.scrollEl ? sc.scrollRect : null,
      x1, x2, y, fontSize: 14, lineHeight: lh, anchorEl: el,
      clipAncestors: clipData.ancestors, nestedScrollEl: clipData.nestedScrollEl,
      offsetXInAnchor: r1(x1 - r.left), offsetYInAnchor: offY, spanWidth: r1(x2 - x1),
      imageFrameId: fid, textSnippet: kind === 'imageTop' ? '[image]' : '[image-inside]',
      restZones: typeof buildRestZonesFn === 'function' ? buildRestZonesFn(x1, x2, 'bubble') : [],
    });

    for (let si = 0; si < scopes.length && frames.length < MAX_FRAMES; si++) {
      const sc = scopes[si], sr = sc.scrollRect;
      let els = [];
      try { els = Array.from(sc.rootEl.querySelectorAll?.('img, canvas') || []); } catch {}
      const tmpT = { vpRect: sr, stickyOccluders: sc.paneId === 'chat' ? (stickyOccluders || []) : [] }, ancCache = new Map();
      for (let i = 0; i < els.length && frames.length < MAX_FRAMES; i++) {
        const el = els[i];
        if (!el || seen.has(el)) continue;
        const r = safeRect(el);
        if (!isMediaEl(el, r, win, sc.rootEl)) continue;
        if (sr && (r.bottom < sr.top + 10 || r.top > sr.bottom - 10)) continue;
        seen.add(el);

        const padX = min(6, r.width * 0.08);
        const x1 = r1(clamp(r.left + padX, sr ? sr.left + 4 : 4, (sr ? sr.right : 4000) - 20));
        const x2 = r1(clamp(r.right - padX, x1 + 24, (sr ? sr.right : 4000) - 4));
        const fid = `img-${sc.paneId}-${frames.length}`;
        const clip = sc.scrollEl && viewClipMod?.collectClipAncestors ? viewClipMod.collectClipAncestors(el, sc.scrollEl, win, ancCache) : { ancestors: [], nestedScrollEl: null };
        if (clip.collapsed) continue;
        const topLedge = mkLedge(`${fid}-top`, 'imageTop', sc, el, r, x1, x2, r1(r.top), 0, r.width >= 160 ? 28 : 23, fid, clip);
        if (sc.scrollEl && viewClipMod?.computeEffectiveClipInfo) {
          const ci = viewClipMod.computeEffectiveClipInfo(topLedge, tmpT, win);
          if (ci && (ci.collapsed || topLedge.y < ci.top + 6 || topLedge.y > ci.bottom - 10)) continue;
        }
        topLedge.scale = typeof computeScaleFn === 'function' ? computeScaleFn(topLedge) : (r.width >= 160 ? 0.9 : 0.78);

        const fx1 = r1(r.left + min(12, r.width * 0.14)), fx2 = r1(max(fx1 + 20, r.right - min(12, r.width * 0.14)));
        const floorLedge = mkLedge(`${fid}-floor`, 'imageFloor', sc, el, r, fx1, fx2, r1(r.bottom - 2), r1(r.height - 2), r.width >= 180 ? 25 : 21, fid, clip);
        floorLedge.scale = clamp(r1(r.width >= 180 ? 0.86 : 0.74), 0.66, 0.92);

        const frame = { id: fid, el, paneId: sc.paneId, scrollEl: sc.scrollEl, scrollRect: sr, left: r1(r.left), top: r1(r.top), right: r1(r.right), bottom: r1(r.bottom), width: r1(r.width), height: r1(r.height), topLedge, floorLedge };
        frames.push(frame); topLedges.push(topLedge);
        boundaries.push(
          { id: `${fid}-bl`, axis: 'v', x: frame.left, y1: frame.top, y2: frame.bottom, kind: 'image', frameId: fid },
          { id: `${fid}-br`, axis: 'v', x: frame.right, y1: frame.top, y2: frame.bottom, kind: 'image', frameId: fid },
          { id: `${fid}-bt`, axis: 'h', y: frame.top, x1: frame.left, x2: frame.right, kind: 'image', frameId: fid },
          { id: `${fid}-bb`, axis: 'h', y: frame.bottom, x1: frame.left, x2: frame.right, kind: 'image', frameId: fid }
        );
      }
    }
    return { frames, topLedges, boundaries };
  }

  function getLiveFrameRect(f) {
    if (!f) return null;
    if (f.el?.isConnected !== false) {
      const r = safeRect(f.el);
      if (r && r.width >= MIN_IMG_W && r.height >= MIN_IMG_H) return { left: r1(r.left), top: r1(r.top), right: r1(r.right), bottom: r1(r.bottom), width: r1(r.width), height: r1(r.height) };
    }
    return { left: f.left, top: f.top, right: f.right, bottom: f.bottom, width: f.width, height: f.height };
  }
  const byId = (t, id) => (id && Array.isArray(t?.imageFrames) ? t.imageFrames.find((f) => f?.id === id) || null : null);
  const atXY = (t, x, y, pad = 0) => {
    for (const f of (t?.imageFrames || [])) {
      const r = getLiveFrameRect(f);
      if (r && x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad) return { frame: f, rect: r };
    }
    return null;
  };

  const DEFAULT_AMBIENT = Object.freeze({ r: 168, g: 196, b: 255, luma: 140, filter: 'drop-shadow(0 0 3px rgba(168,196,255,0.58))' });

  // Feature 3①: Cached tiny 16x16 offscreen canvas color/luma sampling (CORS-safe, cell-cached for 0 hot-path alloc)
  function sampleImageAmbient(frame, rect, x, y, doc) {
    const el = frame.el;
    let grid = sampleCache?.get(el);
    if (!grid) {
      grid = { ok: false, data: null, cells: null };
      try {
        const d = doc || el?.ownerDocument || (typeof document !== 'undefined' ? document : null);
        if (d?.createElement) {
          if (!sampleCv) { sampleCv = d.createElement('canvas'); sampleCv.width = 16; sampleCv.height = 16; }
          const ctx = sampleCv.getContext?.('2d', { willReadFrequently: true });
          if (ctx) {
            ctx.clearRect(0, 0, 16, 16); ctx.drawImage(el, 0, 0, 16, 16);
            const id = ctx.getImageData(0, 0, 16, 16);
            if (id?.data?.length >= 1024) grid = { ok: true, data: new Uint8ClampedArray(id.data), cells: new Array(256) };
          }
        }
      } catch {}
      if (sampleCache && el) sampleCache.set(el, grid);
    }
    if (!grid.ok || !grid.data) return DEFAULT_AMBIENT;
    const gx = floor(clamp((x - rect.left) / max(1, rect.width), 0, 0.999) * 16);
    const gy = floor(clamp((y - 14 - rect.top) / max(1, rect.height), 0, 0.999) * 16);
    const cellIdx = gy * 16 + gx;
    if (grid.cells[cellIdx]) return grid.cells[cellIdx];
    const k = cellIdx * 4, r = grid.data[k], g = grid.data[k + 1], b = grid.data[k + 2];
    const luma = round(0.299 * r + 0.587 * g + 0.114 * b);
    const filter = luma < 85
      ? `drop-shadow(0 0 4px rgba(${min(255, r + 95)},${min(255, g + 95)},${min(255, b + 105)},0.75)) brightness(1.08)`
      : luma > 185
        ? `drop-shadow(0 1px 3px rgba(${max(0, r - 90)},${max(0, g - 90)},${max(0, b - 80)},0.52)) saturate(1.08)`
        : `drop-shadow(0 0 3px rgba(${r},${g},${b},0.68)) saturate(1.05)`;
    return (grid.cells[cellIdx] = { r, g, b, luma, filter });
  }

  const clearPetImageState = (p) => stMod().clearMediaFields(p);

  function resolveMediaClipLedge(pet, t) {
    if (!pet || (!pet.imagePhoto && !pet.imageSwim)) return null;
    const m = pet.imagePhoto || pet.imageSwim, f = byId(t, m.frameId);
    if (f?.topLedge) return f.topLedge;
    return m?.scrollRect ? { inViewport: true, paneId: pet.paneId || 'chat', paneScrollEl: m.scrollEl || null, paneScrollRect: m.scrollRect, x1: pet.x - 16, x2: pet.x + 16, y: pet.y, anchorEl: m.anchorEl || null, clipAncestors: [] } : null;
  }
  const ripple = (p, now) => { if (p) { p.imgRippleStartAt = now; p.imgRippleUntil = now + 420; } };

  function tryHandleImageDrop(pet, t, vx, vy, now, phy) {
    if (!pet || !t || Math.hypot(vx || 0, vy || 0) >= 280) return false;
    for (const f of (t.imageFrames || [])) {
      const r = getLiveFrameRect(f);
      if (r && pet.x >= r.left - 4 && pet.x <= r.right + 4 && pet.y >= r.top - 10 && pet.y <= r.top + 8) {
        clearPetImageState(pet);
        return Boolean(phy?.landPetOnLedge && (phy.landPetOnLedge(pet, f.topLedge, pet.x, now, { terrain: t, pose: 'happy', sym: 'spark', dur: 1100 }), true));
      }
    }
    const hit = atXY(t, pet.x, pet.y - 14, 0);
    if (!hit) return false;
    const { frame: f, rect: r } = hit, mx = min(18, r.width * 0.22);
    Object.assign(pet, {
      x: clamp(pet.x, r.left + mx, r.right - mx), y: clamp(pet.y, r.top + min(28, r.height * 0.45), r.bottom - 2),
      vx: 0, vy: 0, ledge: null, wall: null, state: 'IDLE', paneId: f.paneId, inViewport: Boolean(f.scrollEl),
      targetScale: f.floorLedge.scale, inImageFrameId: f.id, imageEnteredAt: now, imageSwim: null, imagePeek: null,
      photoFlashStartAt: now, photoFlashUntil: now + 480,
      pose: { clawd: 'salute', cat: 'happy', dragon: 'cheerSticks', whale: 'happy' }[pet.kind] || 'happy', poseUntil: now + 3500,
      sym: pet.kind === 'dragon' ? 'heart' : 'spark', symUntil: now + 2600,
      jellyPop: { startAt: now, dur: 360, axis: 'h', dir: 1, strength: 0.36, mode: 'recoil', cycles: 2.6 },
      stateChangedAt: now, lastActivityAt: now, nextDecisionAt: now + 4200,
    });
    pet.imagePhoto = { frameId: f.id, anchorEl: f.el, scrollEl: f.scrollEl, scrollRect: f.scrollRect, offX: r1(pet.x - r.left), offY: r1(pet.y - r.top), startAt: now, until: now + 3600 };
    syncScrollXY(pet, f.scrollEl, f.scrollRect); ripple(pet, now);
    return true;
  }

  function startSwim(pet, f, r, now) {
    if (!pet || !f || !r) return false;
    const midY = clamp(r.top + r.height * 0.56, r.top + 28, r.bottom - 10), until = now + round(5200 + random() * 4800);
    Object.assign(pet, { ledge: null, state: 'IDLE', inImageFrameId: f.id, imageEnteredAt: pet.imageEnteredAt || now, paneId: f.paneId, inViewport: Boolean(f.scrollEl), targetScale: f.floorLedge.scale, swimBubblesUntil: until, pose: 'idle', poseUntil: 0, stateChangedAt: now });
    pet.imageSwim = { frameId: f.id, anchorEl: f.el, scrollEl: f.scrollEl, scrollRect: f.scrollRect, dir: pet.x > (r.left + r.right) * 0.5 ? -1 : 1, offX: r1(clamp(pet.x - r.left, 16, max(16, r.width - 16))), baseOffY: r1(midY - r.top), startAt: now, until };
    return true;
  }

  function galleryAct(pet, onTop, am, now) {
    const k = pet.kind;
    if (k === 'cat') { pet.pose = onTop ? 'cliffPeek' : 'chaseDot'; pet.sym = onTop ? 'q' : 'spark'; }
    else if (k === 'clawd') { pet.pose = onTop ? 'gaze' : (random() < 0.55 ? 'write' : 'polish'); pet.sym = onTop ? 'tilde' : 'spark'; if (!onTop) am?.triggerIdeaBulb?.(pet, now, 1300); }
    else if (k === 'dragon') { pet.pose = onTop || random() < 0.6 ? 'cheerSticks' : 'happy'; pet.sym = onTop ? 'heart' : 'spark'; }
    else { pet.pose = onTop ? 'happy' : 'whaleSpout'; pet.sym = onTop ? 'note' : 'spark'; }
    pet.poseUntil = now + 2600; pet.symUntil = now + 2200; pet.lastActivityAt = now; pet.nextDecisionAt = now + round(3200 + random() * 2600);
    return true;
  }

  function tryAutonomousImageAction(pet, t, phy, am, now) {
    if (!pet || !t || !phy || pet.recalled) return false;
    const S = phy.STATES, lk = pet.ledge?.kind, f = pet.ledge?.imageFrameId ? byId(t, pet.ledge.imageFrameId) : null;
    if (lk === 'imageTop' && f) {
      const r = getLiveFrameRect(f), roll = random();
      if (roll < 0.34) return galleryAct(pet, true, am, now);
      if (roll < 0.72 && r && r.height >= 54) {
        const dx = clamp(pet.x + (random() - 0.5) * 44, f.floorLedge.x1 + 10, f.floorLedge.x2 - 10);
        pet.inImageFrameId = f.id; pet.imageEnteredAt = now; pet.jellyPop = { startAt: now, dur: 420, axis: 'h', dir: 1, strength: 0.44 }; ripple(pet, now);
        if (pet.kind === 'whale' && r.height >= 72) pet.wantImageSwim = f.id;
        return phy.startJumpToLedge(pet, f.floorLedge, dx, now, { durationMs: 360, minApex: 20, onLandPose: 'happy', onLandSym: 'spark', onLandDur: 1300 });
      }
      return false;
    }
    if (lk === 'imageFloor' && pet.ledge.imageFrameId) {
      if (!f) { clearPetImageState(pet); return false; }
      const r = getLiveFrameRect(f);
      if (now - (pet.imageEnteredAt || now) > 11000 && random() < 0.48) {
        clearPetImageState(pet); pet.jellyPop = { startAt: now, dur: 400, axis: 'h', dir: -1, strength: 0.42 }; ripple(pet, now);
        return phy.startJumpToLedge(pet, f.topLedge, clamp(pet.x, f.topLedge.x1 + 12, f.topLedge.x2 - 12), now, { durationMs: 380, minApex: 28, onLandPose: 'happy', onLandSym: 'spark', onLandDur: 1000 });
      }
      if (pet.kind === 'whale' && r && r.height >= 72 && random() < 0.55) return startSwim(pet, f, r, now);
      if (r && r.width >= 96 && !pet.imagePeek && random() < 0.30) {
        const side = abs(pet.x - r.left) <= abs(r.right - pet.x) ? 'left' : 'right', px = side === 'left' ? f.floorLedge.x1 + 6 : f.floorLedge.x2 - 6;
        pet.imagePeek = { frameId: f.id, side, startAt: now, until: now + round(4500 + random() * 3500) };
        pet.mirror = side === 'right'; pet.eyeScan = side === 'left' ? 1 : -1; pet.pose = 'peek'; pet.poseUntil = pet.imagePeek.until; pet.sym = 'q'; pet.symUntil = now + 1500;
        if (abs(px - pet.x) > 10) { pet.state = S.WALK_LEDGE; pet.walkTargetX = px; pet.pose = 'walk'; pet.stateChangedAt = now; }
        pet.nextDecisionAt = now + 4800; return true;
      }
      if (random() < 0.58) return galleryAct(pet, false, am, now);
      const sp = max(0, f.floorLedge.x2 - f.floorLedge.x1 - 24);
      if (sp >= 20) {
        const dx = f.floorLedge.x1 + 12 + random() * sp;
        Object.assign(pet, { imagePeek: null, state: S.WALK_LEDGE, walkTargetX: dx, mirror: dx < pet.x, pose: 'walk', stateChangedAt: now, nextDecisionAt: now + round(2800 + random() * 2600) });
        return true;
      }
    }
    return false;
  }

  function stepPetMedia(pet, dtSec, t, phy, cursor, now) {
    if (!pet || !t) return;
    if (pet.recalled || pet.state === 'DRAG') { if (pet.imagePhoto || pet.imageSwim || pet.imagePeek) clearPetImageState(pet); return; }
    if ((pet.imagePhoto || pet.imageSwim) && stMod()?.setCov?.(pet.x, pet.y, t)) { clearPetImageState(pet); phy?.startGentleFall?.(pet, now, { vx: 0, vy: 24, pose: 'balance' }); return; }
    if (pet.wantImageSwim && pet.ledge?.kind === 'imageFloor' && pet.ledge.imageFrameId === pet.wantImageSwim && pet.state === 'IDLE') {
      const f = byId(t, pet.wantImageSwim); pet.wantImageSwim = null;
      if (f) { startSwim(pet, f, getLiveFrameRect(f), now); return; }
    }
    if (pet.imagePhoto) {
      const ph = pet.imagePhoto, f = byId(t, ph.frameId), r = f ? getLiveFrameRect(f) : (ph.anchorEl?.isConnected ? safeRect(ph.anchorEl) : null);
      if (!r || r.width < MIN_IMG_W || now >= ph.until) {
        pet.imagePhoto = null;
        if (f && r && pet.kind === 'whale' && r.height >= 72) startSwim(pet, f, r, now);
        else phy?.startGentleFall?.(pet, now, { vx: 0, vy: 24, pose: 'balance' });
        return;
      }
      pet.x = r1(r.left + ph.offX); pet.y = r1(r.top + ph.offY); syncScrollXY(pet, ph.scrollEl, ph.scrollRect); return;
    }
    if (pet.imageSwim) {
      const sw = pet.imageSwim, f = byId(t, sw.frameId), r = f ? getLiveFrameRect(f) : null;
      if (!f || !r || now >= sw.until) { pet.imageSwim = null; pet.swimBubblesUntil = 0; phy?.startGentleFall?.(pet, now, { vx: 0, vy: 22, pose: 'balance' }); return; }
      const dt = clamp(dtSec || 0.016, 0.0005, 0.06), pad = min(20, r.width * 0.22);
      sw.offX += sw.dir * 26 * dt;
      if (sw.offX <= pad) { sw.offX = pad; sw.dir = 1; } else if (sw.offX >= r.width - pad) { sw.offX = r.width - pad; sw.dir = -1; }
      const bob = sin((now - sw.startAt) / 520) * min(8, r.height * 0.12);
      pet.x = r1(r.left + sw.offX); pet.y = r1(clamp(r.top + sw.baseOffY + bob, r.top + 26, r.bottom - 6));
      pet.mirror = sw.dir < 0; pet.rot = sw.dir * sin((now - sw.startAt) / 520) * 5; pet.swimBubblesUntil = now + 200;
      syncScrollXY(pet, f.scrollEl, f.scrollRect); return;
    }
    if (pet.imagePeek) {
      const pk = pet.imagePeek;
      if (now >= pk.until || pet.ledge?.kind !== 'imageFloor') { pet.imagePeek = null; return; }
      if (pet.state === 'IDLE') { pet.pose = 'peek'; pet.poseUntil = pk.until; pet.mirror = pk.side === 'right'; pet.eyeScan = pk.side === 'left' ? 1 : -1; }
      if (cursor && (now - (cursor.movedAt || 0) < 600) && Math.hypot((cursor.x || 0) - pet.x, (cursor.y || 0) - (pet.y - 14)) <= 58) {
        const dir = pk.side === 'left' ? 1 : -1;
        Object.assign(pet, { imagePeek: null, pose: 'wow', poseUntil: now + 1100, sym: 'bang', symUntil: now + 1000, jellyPop: { startAt: now, dur: 360, axis: 'v', dir, strength: 0.42, mode: 'recoil', cycles: 2.5 } });
        if (pet.ledge) phy?.startJumpToLedge?.(pet, pet.ledge, clamp(pet.x + dir * 36, pet.ledge.x1 + 12, pet.ledge.x2 - 12), now, { durationMs: 260, minApex: 20, onLandPose: 'wow', onLandSym: 'sweat', onLandDur: 900 });
      }
    }
    if (pet.inImageFrameId && pet.ledge && pet.ledge.kind !== 'imageFloor' && !pet.wantImageSwim) pet.inImageFrameId = null;
  }

  function applyPetMediaVisuals(pet, node, t, doc) {
    if (!pet || !node?.canvas) return;
    const hit = (pet.inImageFrameId || pet.imagePhoto || pet.imageSwim || pet.state === 'DRAG') ? atXY(t, pet.x, pet.y - 14, 2) : null;
    let flt = '', op = '', cl = '';
    if (hit) {
      flt = sampleImageAmbient(hit.frame, hit.rect, pet.x, pet.y, doc).filter;
      if (pet.imagePeek && pet.state !== 'WALK_LEDGE') { op = '0.82'; cl = pet.imagePeek.side === 'left' ? 'inset(0px 0px 0px 26%)' : 'inset(0px 26% 0px 0px)'; }
    }
    if (node.lastMediaFilter !== flt) { node.lastMediaFilter = flt; node.canvas.style.filter = flt; }
    if (node.lastMediaOpacity !== op) { node.lastMediaOpacity = op; node.canvas.style.opacity = op; }
    if (node.lastMediaClip !== cl) { node.lastMediaClip = cl; node.canvas.style.clipPath = cl; }
  }

  function hasActiveMediaOverlay(pet, now) {
    return Boolean(pet && ((pet.photoFlashUntil || 0) > now || (pet.imgRippleUntil || 0) > now || (pet.swimBubblesUntil || 0) > now));
  }

  function drawMediaOverlays(ctx, pet, now) {
    if (!ctx || !pet) return;
    const rc = (c, x, y, w = 3, h = 3) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };
    if ((pet.photoFlashUntil || 0) > now) {
      const t = clamp((now - (pet.photoFlashStartAt || (pet.photoFlashUntil - 480))) / 480, 0, 1), r = round(6 + t * 18), c = t < 0.35 ? '#fff' : '#fff2a6';
      ctx.save(); ctx.globalAlpha = max(0, 1 - t * 0.92);
      rc(c, 45, 42 - r, 6, 3); rc(c, 45, 42 + r, 6, 3); rc(c, 45 - r, 42, 3, 6); rc(c, 48 + r, 42, 3, 6);
      if (t < 0.5) { const d = round(r * 0.65); for (const [ox, oy] of [[-d, -d], [d, -d], [-d, d], [d, d]]) rc('#fff', (ox < 0 ? 45 : 48) + ox, 42 + oy); }
      ctx.restore();
    }
    if ((pet.imgRippleUntil || 0) > now) {
      const t = clamp((now - (pet.imgRippleStartAt || (pet.imgRippleUntil - 420))) / 420, 0, 1);
      ctx.save(); ctx.globalAlpha = max(0, (1 - t) * 0.85);
      for (const [px, py] of [[-1.3, -0.6], [1.3, -0.6], [-1, 0.7], [1, 0.7]]) rc('#a8dcff', round(46 + px * (8 + t * 14)), round(58 + py * (5 + t * 10)));
      ctx.restore();
    }
    if ((pet.swimBubblesUntil || 0) > now) {
      ctx.save();
      for (let i = 0; i < 3; i++) {
        const ph = ((now + i * 420) % 1260) / 1260;
        ctx.globalAlpha = max(0, (1 - ph) * 0.85);
        rc(i % 2 === 0 ? '#9be0ff' : '#fff', round((pet.mirror ? 36 : 58) + sin(ph * PI * 2 + i) * 3), round(52 - ph * 24));
      }
      ctx.restore();
    }
  }

  return { collectImageFrames, findImageFrameById: byId, sampleImageAmbient, clearPetImageState, resolveMediaClipLedge, tryHandleImageDrop, tryAutonomousImageAction, stepPetMedia, applyPetMediaVisuals, hasActiveMediaOverlay, drawMediaOverlays };
});
