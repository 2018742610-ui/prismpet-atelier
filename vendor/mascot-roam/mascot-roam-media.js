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
  const IGNORE_SEL = '.sr-only,[aria-hidden="true"],[hidden],[role="dialog"],[role="menu"],[data-testid="agent-input-box"],.surface-composer-card,.ag-roam-stage,.ag-cs-crab,#ag-prism-overlay-portal';
  const sampleCache = typeof WeakMap === 'function' ? new WeakMap() : null;
  let sampleCv = null;

  function safeRect(el) {
    try {
      const r = el?.getBoundingClientRect?.();
      return r && Number.isFinite(r.width) && Number.isFinite(r.height) ? r : null;
    } catch { return null; }
  }

  function isMediaEl(el, r, win) {
    if (!el || !r || r.width < MIN_IMG_W || r.height < MIN_IMG_H || el.hidden) return false;
    const tag = String(el.tagName || '').toLowerCase();
    if (tag === 'img' && (el.complete === false || (Number.isFinite(el.naturalWidth) && el.naturalWidth === 0))) return false;
    if (tag === 'canvas' && (r.width < 110 || r.height < 80)) return false;
    try { if (el.closest?.(IGNORE_SEL)) return false; } catch {}
    if (r.width < 72 && r.height < 72 && /avatar|icon|logo|emoji/.test(`${el.alt || ''} ${el.className || ''}`.toLowerCase())) return false;
    try {
      const cs = win?.getComputedStyle?.(el);
      if (cs && (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) <= 0.08)) return false;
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
      const tmpT = { vpRect: sr, stickyOccluders: sc.paneId === 'chat' ? (stickyOccluders || []) : [] };
      for (let i = 0; i < els.length && frames.length < MAX_FRAMES; i++) {
        const el = els[i];
        if (!el || seen.has(el)) continue;
        const r = safeRect(el);
        if (!isMediaEl(el, r, win)) continue;
        if (sr && (r.bottom < sr.top + 10 || r.top > sr.bottom - 10)) continue;
        seen.add(el);

        const padX = min(6, r.width * 0.08);
        const x1 = r1(clamp(r.left + padX, sr ? sr.left + 4 : 4, (sr ? sr.right : 4000) - 20));
        const x2 = r1(clamp(r.right - padX, x1 + 24, (sr ? sr.right : 4000) - 4));
        const fid = `img-${sc.paneId}-${frames.length}`;
        const clip = sc.scrollEl && viewClipMod?.collectClipAncestors ? viewClipMod.collectClipAncestors(el, sc.scrollEl, win) : { ancestors: [], nestedScrollEl: null };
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
    if (f.el && f.el.isConnected !== false) {
      const r = safeRect(f.el);
      if (r && r.width >= MIN_IMG_W && r.height >= MIN_IMG_H) return { left: r1(r.left), top: r1(r.top), right: r1(r.right), bottom: r1(r.bottom), width: r1(r.width), height: r1(r.height) };
    }
    return { left: f.left, top: f.top, right: f.right, bottom: f.bottom, width: f.width, height: f.height };
  }

  function findImageFrameById(terrain, id) {
    const fs = terrain?.imageFrames;
    if (!id || !Array.isArray(fs)) return null;
    for (let i = 0; i < fs.length; i++) if (fs[i]?.id === id) return fs[i];
    return null;
  }

  function findImageFrameAt(terrain, x, y, pad = 0) {
    const fs = terrain?.imageFrames;
    if (!Array.isArray(fs) || !fs.length) return null;
    for (let i = 0; i < fs.length; i++) {
      const f = fs[i], r = getLiveFrameRect(f);
      if (r && x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad) return { frame: f, rect: r };
    }
    return null;
  }

  // Feature 3①: Cached tiny 16x16 offscreen canvas color/luma sampling (CORS-safe)
  function sampleImageAmbient(frame, rect, x, y, doc) {
    const el = frame.el;
    let grid = sampleCache?.get(el);
    if (!grid) {
      grid = { ok: false, data: null };
      try {
        const d = doc || el?.ownerDocument || (typeof document !== 'undefined' ? document : null);
        if (d?.createElement) {
          if (!sampleCv) { sampleCv = d.createElement('canvas'); sampleCv.width = 16; sampleCv.height = 16; }
          const ctx = sampleCv.getContext?.('2d', { willReadFrequently: true });
          if (ctx) {
            ctx.clearRect(0, 0, 16, 16); ctx.drawImage(el, 0, 0, 16, 16);
            const id = ctx.getImageData(0, 0, 16, 16);
            if (id?.data?.length >= 1024) grid = { ok: true, data: new Uint8ClampedArray(id.data) };
          }
        }
      } catch {}
      if (sampleCache && el) sampleCache.set(el, grid);
    }
    if (!grid.ok || !grid.data) return { r: 168, g: 196, b: 255, luma: 140, filter: 'drop-shadow(0 0 3px rgba(168,196,255,0.58))' };
    const gx = floor(clamp((x - rect.left) / max(1, rect.width), 0, 0.999) * 16);
    const gy = floor(clamp((y - 14 - rect.top) / max(1, rect.height), 0, 0.999) * 16);
    const k = (gy * 16 + gx) * 4, r = grid.data[k], g = grid.data[k + 1], b = grid.data[k + 2];
    const luma = round(0.299 * r + 0.587 * g + 0.114 * b);
    const filter = luma < 85
      ? `drop-shadow(0 0 4px rgba(${min(255, r + 95)},${min(255, g + 95)},${min(255, b + 105)},0.75)) brightness(1.08)`
      : luma > 185
        ? `drop-shadow(0 1px 3px rgba(${max(0, r - 90)},${max(0, g - 90)},${max(0, b - 80)},0.52)) saturate(1.08)`
        : `drop-shadow(0 0 3px rgba(${r},${g},${b},0.68)) saturate(1.05)`;
    return { r, g, b, luma, filter };
  }

  function clearPetImageState(pet) {
    if (!pet) return;
    pet.imagePhoto = null; pet.imageSwim = null; pet.imagePeek = null;
    pet.inImageFrameId = null; pet.wantImageSwim = null; pet.imageEnteredAt = 0;
    pet.swimBubblesUntil = 0; pet.photoFlashUntil = 0;
  }

  function resolveMediaClipLedge(pet, terrain) {
    if (!pet || (!pet.imagePhoto && !pet.imageSwim)) return null;
    const fid = pet.imagePhoto?.frameId || pet.imageSwim?.frameId;
    const f = findImageFrameById(terrain, fid);
    if (f?.topLedge) return f.topLedge;
    const meta = pet.imagePhoto || pet.imageSwim;
    if (!meta?.scrollRect) return null;
    return { inViewport: true, paneId: pet.paneId || 'chat', paneScrollEl: meta.scrollEl || null, paneScrollRect: meta.scrollRect, x1: pet.x - 16, x2: pet.x + 16, y: pet.y, anchorEl: meta.anchorEl || null, clipAncestors: [] };
  }

  function triggerBorderRipple(pet, now) {
    if (pet) { pet.imgRippleStartAt = now; pet.imgRippleUntil = now + 420; }
  }

  // Feature 2B inside 2C + Opt 3:
  // - Feet within [-10, +8]px of an image's top border -> crisp top-border magnetic perch on imageTop!
  // - Clearly dropped inside image interior -> 3.6s Photo-Op Sticker Freeze + 3px camera flash!
  function tryHandleImageDrop(pet, terrain, vx, vy, now, physicsMod) {
    if (!pet || !terrain || Math.hypot(vx || 0, vy || 0) >= 280) return false;
    const frames = terrain.imageFrames;
    if (Array.isArray(frames) && frames.length) {
      for (let i = 0; i < frames.length; i++) {
        const f = frames[i], r = getLiveFrameRect(f);
        if (!r || pet.x < r.left - 4 || pet.x > r.right + 4) continue;
        if (pet.y >= r.top - 10 && pet.y <= r.top + 8) {
          clearPetImageState(pet);
          if (physicsMod?.landPetOnLedge) {
            physicsMod.landPetOnLedge(pet, f.topLedge, pet.x, now, { terrain, pose: 'happy', sym: 'spark', dur: 1100 });
            return true;
          }
          return false;
        }
      }
    }
    const hit = findImageFrameAt(terrain, pet.x, pet.y - 14, 0);
    if (!hit) return false;
    const { frame: f, rect: r } = hit;
    const mx = min(18, r.width * 0.22);
    pet.x = clamp(pet.x, r.left + mx, r.right - mx);
    pet.y = clamp(pet.y, r.top + min(28, r.height * 0.45), r.bottom - 2);
    pet.vx = 0; pet.vy = 0; pet.ledge = null; pet.wall = null; pet.state = 'IDLE';
    pet.paneId = f.paneId; pet.inViewport = Boolean(f.scrollEl); pet.targetScale = f.floorLedge.scale;
    pet.inImageFrameId = f.id; pet.imageEnteredAt = now; pet.imageSwim = null; pet.imagePeek = null;
    pet.imagePhoto = { frameId: f.id, anchorEl: f.el, scrollEl: f.scrollEl, scrollRect: f.scrollRect, offX: r1(pet.x - r.left), offY: r1(pet.y - r.top), startAt: now, until: now + 3600 };
    pet.photoFlashStartAt = now; pet.photoFlashUntil = now + 480;
    pet.pose = { clawd: 'salute', cat: 'happy', dragon: 'cheerSticks', whale: 'happy' }[pet.kind] || 'happy';
    pet.poseUntil = now + 3500;
    pet.sym = pet.kind === 'dragon' ? 'heart' : 'spark'; pet.symUntil = now + 2600;
    pet.jellyPop = { startAt: now, dur: 360, axis: 'h', dir: 1, strength: 0.36, mode: 'recoil', cycles: 2.6 };
    pet.stateChangedAt = pet.lastActivityAt = now; pet.nextDecisionAt = now + 4200;
    syncScrollXY(pet, f.scrollEl, f.scrollRect);
    triggerBorderRipple(pet, now);
    return true;
  }

  function startWhaleAquariumSwim(pet, f, r, now) {
    if (!pet || !f || !r) return false;
    const midY = clamp(r.top + r.height * 0.56, r.top + 28, r.bottom - 10);
    pet.ledge = null; pet.state = 'IDLE'; pet.inImageFrameId = f.id; pet.imageEnteredAt = pet.imageEnteredAt || now;
    pet.paneId = f.paneId; pet.inViewport = Boolean(f.scrollEl); pet.targetScale = f.floorLedge.scale;
    pet.imageSwim = { frameId: f.id, anchorEl: f.el, scrollEl: f.scrollEl, scrollRect: f.scrollRect, dir: pet.x > (r.left + r.right) * 0.5 ? -1 : 1, offX: r1(clamp(pet.x - r.left, 16, max(16, r.width - 16))), baseOffY: r1(midY - r.top), startAt: now, until: now + round(5200 + random() * 4800) };
    pet.swimBubblesUntil = pet.imageSwim.until; pet.pose = 'idle'; pet.poseUntil = 0; pet.stateChangedAt = now;
    return true;
  }

  function triggerGalleryPersonaAct(pet, onTop, actsMod, now) {
    const k = pet.kind;
    if (k === 'cat') { pet.pose = onTop ? 'cliffPeek' : 'chaseDot'; pet.sym = onTop ? 'q' : 'spark'; }
    else if (k === 'clawd') { pet.pose = onTop ? 'gaze' : (random() < 0.55 ? 'write' : 'polish'); pet.sym = onTop ? 'tilde' : 'spark'; if (!onTop) actsMod?.triggerIdeaBulb?.(pet, now, 1300); }
    else if (k === 'dragon') { pet.pose = onTop || random() < 0.6 ? 'cheerSticks' : 'happy'; pet.sym = onTop ? 'heart' : 'spark'; }
    else { pet.pose = onTop ? 'happy' : 'whaleSpout'; pet.sym = onTop ? 'note' : 'spark'; }
    pet.poseUntil = now + 2600; pet.symUntil = now + 2200; pet.lastActivityAt = now; pet.nextDecisionAt = now + round(3200 + random() * 2600);
    return true;
  }

  // Feature 2A + 3② + 3③: Autonomous actions on imageTop & inside imageFloor
  function tryAutonomousImageAction(pet, terrain, physicsMod, actsMod, now) {
    if (!pet || !terrain || !physicsMod || pet.recalled) return false;
    const S = physicsMod.STATES, lk = pet.ledge?.kind;
    if (lk === 'imageTop' && pet.ledge.imageFrameId) {
      const f = findImageFrameById(terrain, pet.ledge.imageFrameId);
      if (!f) return false;
      const r = getLiveFrameRect(f), roll = random();
      if (roll < 0.34) return triggerGalleryPersonaAct(pet, true, actsMod, now);
      if (roll < 0.72 && r && r.height >= 54) {
        const dx = clamp(pet.x + (random() - 0.5) * 44, f.floorLedge.x1 + 10, f.floorLedge.x2 - 10);
        pet.inImageFrameId = f.id; pet.imageEnteredAt = now;
        pet.jellyPop = { startAt: now, dur: 420, axis: 'h', dir: 1, strength: 0.44 };
        triggerBorderRipple(pet, now);
        if (pet.kind === 'whale' && r.height >= 72) pet.wantImageSwim = f.id;
        return physicsMod.startJumpToLedge(pet, f.floorLedge, dx, now, { durationMs: 360, minApex: 20, onLandPose: 'happy', onLandSym: 'spark', onLandDur: 1300 });
      }
      return false;
    }
    if (lk === 'imageFloor' && pet.ledge.imageFrameId) {
      const f = findImageFrameById(terrain, pet.ledge.imageFrameId);
      if (!f) { clearPetImageState(pet); return false; }
      const r = getLiveFrameRect(f);
      if (now - (pet.imageEnteredAt || now) > 11000 && random() < 0.48) {
        clearPetImageState(pet);
        pet.jellyPop = { startAt: now, dur: 400, axis: 'h', dir: -1, strength: 0.42 };
        triggerBorderRipple(pet, now);
        return physicsMod.startJumpToLedge(pet, f.topLedge, clamp(pet.x, f.topLedge.x1 + 12, f.topLedge.x2 - 12), now, { durationMs: 380, minApex: 28, onLandPose: 'happy', onLandSym: 'spark', onLandDur: 1000 });
      }
      if (pet.kind === 'whale' && r && r.height >= 72 && random() < 0.55) return startWhaleAquariumSwim(pet, f, r, now);
      if (r && r.width >= 96 && !pet.imagePeek && random() < 0.30) {
        const side = abs(pet.x - r.left) <= abs(r.right - pet.x) ? 'left' : 'right';
        const px = side === 'left' ? f.floorLedge.x1 + 6 : f.floorLedge.x2 - 6;
        pet.imagePeek = { frameId: f.id, side, startAt: now, until: now + round(4500 + random() * 3500) };
        pet.mirror = side === 'right'; pet.eyeScan = side === 'left' ? 1 : -1;
        pet.pose = 'peek'; pet.poseUntil = pet.imagePeek.until; pet.sym = 'q'; pet.symUntil = now + 1500;
        if (abs(px - pet.x) > 10) { pet.state = S.WALK_LEDGE; pet.walkTargetX = px; pet.pose = 'walk'; pet.stateChangedAt = now; }
        pet.nextDecisionAt = now + 4800;
        return true;
      }
      if (random() < 0.58) return triggerGalleryPersonaAct(pet, false, actsMod, now);
      const span = max(0, f.floorLedge.x2 - f.floorLedge.x1 - 24);
      if (span >= 20) {
        const dx = f.floorLedge.x1 + 12 + random() * span;
        pet.imagePeek = null; pet.state = S.WALK_LEDGE; pet.walkTargetX = dx; pet.mirror = dx < pet.x; pet.pose = 'walk'; pet.stateChangedAt = now;
        pet.nextDecisionAt = now + round(2800 + random() * 2600);
        return true;
      }
    }
    return false;
  }

  function stepPetMedia(pet, dtSec, terrain, physicsMod, cursor, now) {
    if (!pet || !terrain) return;
    if (pet.recalled || pet.state === 'DRAG') { if (pet.imagePhoto || pet.imageSwim || pet.imagePeek) clearPetImageState(pet); return; }
    if (pet.wantImageSwim && pet.ledge?.kind === 'imageFloor' && pet.ledge.imageFrameId === pet.wantImageSwim && pet.state === 'IDLE') {
      const f = findImageFrameById(terrain, pet.wantImageSwim); pet.wantImageSwim = null;
      if (f) { startWhaleAquariumSwim(pet, f, getLiveFrameRect(f), now); return; }
    }
    if (pet.imagePhoto) {
      const ph = pet.imagePhoto, f = findImageFrameById(terrain, ph.frameId);
      const r = f ? getLiveFrameRect(f) : (ph.anchorEl?.isConnected ? safeRect(ph.anchorEl) : null);
      if (!r || r.width < MIN_IMG_W || now >= ph.until) {
        pet.imagePhoto = null;
        if (f && r && pet.kind === 'whale' && r.height >= 72) startWhaleAquariumSwim(pet, f, r, now);
        else physicsMod?.startGentleFall?.(pet, now, { vx: 0, vy: 24, pose: 'balance' });
        return;
      }
      pet.x = r1(r.left + ph.offX); pet.y = r1(r.top + ph.offY);
      syncScrollXY(pet, ph.scrollEl, ph.scrollRect);
      return;
    }
    if (pet.imageSwim) {
      const sw = pet.imageSwim, f = findImageFrameById(terrain, sw.frameId), r = f ? getLiveFrameRect(f) : null;
      if (!f || !r || now >= sw.until) { pet.imageSwim = null; pet.swimBubblesUntil = 0; physicsMod?.startGentleFall?.(pet, now, { vx: 0, vy: 22, pose: 'balance' }); return; }
      const dt = clamp(dtSec || 0.016, 0.004, 0.06), pad = min(20, r.width * 0.22);
      sw.offX += sw.dir * 26 * dt;
      if (sw.offX <= pad) { sw.offX = pad; sw.dir = 1; } else if (sw.offX >= r.width - pad) { sw.offX = r.width - pad; sw.dir = -1; }
      const bob = sin((now - sw.startAt) / 520) * min(8, r.height * 0.12);
      pet.x = r1(r.left + sw.offX); pet.y = r1(clamp(r.top + sw.baseOffY + bob, r.top + 26, r.bottom - 6));
      pet.mirror = sw.dir < 0; pet.rot = sw.dir * sin((now - sw.startAt) / 520) * 5; pet.swimBubblesUntil = now + 200;
      syncScrollXY(pet, f.scrollEl, f.scrollRect);
      return;
    }
    if (pet.imagePeek) {
      const pk = pet.imagePeek;
      if (now >= pk.until || pet.ledge?.kind !== 'imageFloor') { pet.imagePeek = null; return; }
      if (pet.state === 'IDLE') {
        pet.pose = 'peek'; pet.poseUntil = pk.until;
        pet.mirror = pk.side === 'right'; pet.eyeScan = pk.side === 'left' ? 1 : -1;
      }
      if (cursor && (now - (cursor.movedAt || 0) < 600) && Math.hypot((cursor.x || 0) - pet.x, (cursor.y || 0) - (pet.y - 14)) <= 58) {
        const dir = pk.side === 'left' ? 1 : -1;
        pet.imagePeek = null; pet.pose = 'wow'; pet.poseUntil = now + 1100; pet.sym = 'bang'; pet.symUntil = now + 1000;
        pet.jellyPop = { startAt: now, dur: 360, axis: 'v', dir, strength: 0.42, mode: 'recoil', cycles: 2.5 };
        if (pet.ledge) physicsMod?.startJumpToLedge?.(pet, pet.ledge, clamp(pet.x + dir * 36, pet.ledge.x1 + 12, pet.ledge.x2 - 12), now, { durationMs: 260, minApex: 20, onLandPose: 'wow', onLandSym: 'sweat', onLandDur: 900 });
      }
    }
    if (pet.inImageFrameId && pet.ledge && pet.ledge.kind !== 'imageFloor' && !pet.wantImageSwim) pet.inImageFrameId = null;
  }

  function applyPetMediaVisuals(pet, node, terrain, doc) {
    if (!pet || !node?.canvas) return;
    const hit = (pet.inImageFrameId || pet.imagePhoto || pet.imageSwim || pet.state === 'DRAG') ? findImageFrameAt(terrain, pet.x, pet.y - 14, 2) : null;
    let flt = '', op = '', cl = '';
    if (hit) {
      flt = sampleImageAmbient(hit.frame, hit.rect, pet.x, pet.y, doc).filter;
      if (pet.imagePeek && pet.state !== 'WALK_LEDGE') {
        op = '0.82';
        cl = pet.imagePeek.side === 'left' ? 'inset(0px 0px 0px 26%)' : 'inset(0px 26% 0px 0px)';
      }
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
    if ((pet.photoFlashUntil || 0) > now) {
      const t = clamp((now - (pet.photoFlashStartAt || (pet.photoFlashUntil - 480))) / 480, 0, 1), r = round(6 + t * 18);
      ctx.save(); ctx.globalAlpha = max(0, 1 - t * 0.92); ctx.fillStyle = t < 0.35 ? '#ffffff' : '#fff2a6';
      ctx.fillRect(45, 42 - r, 6, 3); ctx.fillRect(45, 42 + r, 6, 3); ctx.fillRect(45 - r, 42, 3, 6); ctx.fillRect(48 + r, 42, 3, 6);
      if (t < 0.5) { const d = round(r * 0.65); ctx.fillStyle = '#ffffff'; ctx.fillRect(45 - d, 42 - d, 3, 3); ctx.fillRect(48 + d, 42 - d, 3, 3); ctx.fillRect(45 - d, 42 + d, 3, 3); ctx.fillRect(48 + d, 42 + d, 3, 3); }
      ctx.restore();
    }
    if ((pet.imgRippleUntil || 0) > now) {
      const t = clamp((now - (pet.imgRippleStartAt || (pet.imgRippleUntil - 420))) / 420, 0, 1);
      const pts = [[-1.3, -0.6], [1.3, -0.6], [-1.0, 0.7], [1.0, 0.7]];
      ctx.save(); ctx.globalAlpha = max(0, (1 - t) * 0.85); ctx.fillStyle = '#a8dcff';
      for (let i = 0; i < pts.length; i++) ctx.fillRect(round(46 + pts[i][0] * (8 + t * 14)), round(58 + pts[i][1] * (5 + t * 10)), 3, 3);
      ctx.restore();
    }
    if ((pet.swimBubblesUntil || 0) > now) {
      ctx.save();
      for (let i = 0; i < 3; i++) {
        const ph = ((now + i * 420) % 1260) / 1260;
        ctx.globalAlpha = max(0, (1 - ph) * 0.85); ctx.fillStyle = i % 2 === 0 ? '#9be0ff' : '#ffffff';
        ctx.fillRect(round((pet.mirror ? 36 : 58) + sin(ph * PI * 2 + i) * 3), round(52 - ph * 24), 3, 3);
      }
      ctx.restore();
    }
  }

  return { MIN_IMG_W, MIN_IMG_H, collectImageFrames, getLiveFrameRect, findImageFrameById, findImageFrameAt, sampleImageAmbient, clearPetImageState, resolveMediaClipLedge, triggerBorderRipple, tryHandleImageDrop, startWhaleAquariumSwim, tryAutonomousImageAction, stepPetMedia, applyPetMediaVisuals, hasActiveMediaOverlay, drawMediaOverlays };
});
