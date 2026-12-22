// Ch30 Strict Non-Overlap, Stacking ("叠罗汉"), Compositor Scroll Coords & Composer Keep-Out Physics
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root && typeof root === 'object') root.__agPrismMascotRoamStack = api;
  if (typeof window !== 'undefined' && window && window !== root) window.__agPrismMascotRoamStack = api;
})(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  const { abs, atan2, cos, exp, hypot, max, min, PI, round, random, sin, sqrt } = Math;
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const BODY_HALF_PX = 14;

  function resolvePetScrollHost(pet, terrain) {
    const ledge = pet?.ledge;
    if (ledge?.paneScrollEl && ledge?.paneScrollRect) return { el: ledge.paneScrollEl, rect: ledge.paneScrollRect };
    if (pet?.paneId && Array.isArray(terrain?.panes)) {
      const pn = terrain.panes.find((p) => p.id === pet.paneId);
      if (pn?.scrollEl && pn?.scrollRect) return { el: pn.scrollEl, rect: pn.scrollRect };
    }
    if (terrain?.viewportEl && terrain?.vpRect) return { el: terrain.viewportEl, rect: terrain.vpRect };
    return null;
  }

  function syncPetScrollCoords(pet, terrain) {
    if (!pet || !pet.inViewport) return;
    const host = resolvePetScrollHost(pet, terrain);
    if (!host) return;
    pet.scrollX = pet.x - host.rect.left + (Number(host.el.scrollLeft) || 0);
    pet.scrollY = pet.y - host.rect.top + (Number(host.el.scrollTop) || 0);
  }

  function screenFromScrollCoords(pet, terrain) {
    if (!pet || !pet.inViewport) return;
    const host = resolvePetScrollHost(pet, terrain);
    if (!host || host.el?.isConnected === false) return;
    pet.x = pet.scrollX - (Number(host.el.scrollLeft) || 0) + host.rect.left;
    pet.y = pet.scrollY - (Number(host.el.scrollTop) || 0) + host.rect.top;
  }

  function resolvePaneBounds(terrain, paneId = 'chat') {
    const pn = Array.isArray(terrain?.panes) ? terrain.panes.find((p) => p && p.id === paneId) : null;
    return { left: pn?.rect ? pn.rect.left : 0, right: pn?.rect ? pn.rect.right : (Number(terrain?.winW) || 1200) };
  }

  function getComposerBoxes(terrain) {
    if (Array.isArray(terrain?.composerBoxes) && terrain.composerBoxes.length) return terrain.composerBoxes.filter((b) => b && b.rect);
    return terrain?.composerRect ? [{ id: 'composer-roof', paneId: 'chat', isPrimary: true, rect: terrain.composerRect, ledge: terrain.composerLedge || null }] : [];
  }

  function segmentHitComposerFace(x0, y0, x1, y1, L, R, T, B, allowBottom) {
    const dx = x1 - x0, dy = y1 - y0;
    let tx0 = -Infinity, tx1 = Infinity, ty0 = -Infinity, ty1 = Infinity;
    if (dx === 0) { if (x0 <= L || x0 >= R) return null; } else { const a = (L - x0) / dx, b = (R - x0) / dx; tx0 = min(a, b); tx1 = max(a, b); }
    if (dy === 0) { if (y0 <= T || y0 >= B) return null; } else { const a = (T - y0) / dy, b = (B - y0) / dy; ty0 = min(a, b); ty1 = max(a, b); }
    const tE = max(tx0, ty0), tX = min(tx1, ty1);
    if (tX <= max(0, tE) || tE > 1) return null;
    if (tE >= 0) return tx0 >= ty0 ? (dx > 0 ? 'left' : 'right') : (dy > 0 ? 'top' : (allowBottom ? 'bottom' : 'top'));
    const dT = abs(y1 - T), dL = abs(x1 - L), dR = abs(R - x1), dB = allowBottom ? abs(B - y1) : Infinity, m = min(dT, dL, dR, dB);
    return m === dT ? 'top' : m === dL ? 'left' : m === dR ? 'right' : 'bottom';
  }

  function roundedBoxMetrics(cr, sc, terrain) {
    const rPet = BODY_HALF_PX * sc;
    const w = max(1, cr.right - cr.left);
    const h = max(1, cr.bottom - cr.top);
    const R = clamp(Number.isFinite(Number(cr.radius)) ? Number(cr.radius) : 10, 4, min(32, min(w, h) * 0.48));
    const winH = max(cr.bottom, Number(terrain?.winH) || cr.bottom);
    const hasUnderSpace = (winH - cr.bottom) >= round(40 * sc);
    const coreL = cr.left + R;
    const coreR = cr.right - R;
    const coreT = cr.top + R;
    const coreB = hasUnderSpace ? (cr.bottom - R) : max(winH + 999, cr.bottom + 999);
    const rEff = R + rPet;
    return {
      rPet, R, rEff, winH, hasUnderSpace,
      coreL, coreR, coreT, coreB,
      leftWall: cr.left - rPet,
      rightWall: cr.right + rPet,
      topWall: cr.top - rPet,
      botWall: hasUnderSpace ? (cr.bottom + rPet) : max(winH + 999, cr.bottom + 999),
    };
  }

  function segmentTouchesRoundedBox(x0, y0, x1, y1, m) {
    const qx1 = clamp(x1, m.coreL, m.coreR);
    const qy1 = clamp(y1, m.coreT, m.coreB);
    if (hypot(x1 - qx1, y1 - qy1) < m.rEff) return true;
    const dx = x1 - x0, dy = y1 - y0;
    const lenSq = dx * dx + dy * dy;
    // Check if segment passes through any corner-arc disk or straight core band
    const corners = m.hasUnderSpace
      ? [[m.coreL, m.coreT], [m.coreR, m.coreT], [m.coreL, m.coreB], [m.coreR, m.coreB]]
      : [[m.coreL, m.coreT], [m.coreR, m.coreT]];
    for (let i = 0; i < corners.length; i++) {
      const [cx, cy] = corners[i];
      const u = lenSq > 1e-6 ? clamp(((cx - x0) * dx + (cy - y0) * dy) / lenSq, 0, 1) : 0;
      if (hypot(x0 + u * dx - cx, y0 + u * dy - cy) < m.rEff) return true;
    }
    // Check intersection with inner cross-bars (flat top/bottom/side bands excluding corner cutouts)
    if (segmentHitComposerFace(x0, y0, x1, y1, m.coreL, m.coreR, m.topWall, m.botWall, m.hasUnderSpace)) return true;
    if (segmentHitComposerFace(x0, y0, x1, y1, m.leftWall, m.rightWall, m.coreT, m.coreB, m.hasUnderSpace)) return true;
    return false;
  }

  function clampDragOutsideComposer(pet, nx, ny, terrain, now) {
    const boxes = getComposerBoxes(terrain);
    if (!pet || !boxes.length) return { x: nx, y: ny, blocked: false };
    const tNow = now || Date.now(), sc = clamp(Number(pet.scale) || 1, 0.55, 1.15);
    const clearLock = () => Object.assign(pet, { dragLockSide: null, dragLockBoxId: null, dragPress: null, jellySx: 1, jellySy: 1, jellySkew: 0, jellyAngle: null, jellyN: 1, jellyT: 1, jellyLean: 0 });
    const clampHab = (res, box) => {
      const hr = terrain?.habitatRect, cr = box?.rect;
      if (!hr || !res || (cr && (hr.right <= cr.left - 24 || hr.left >= cr.right + 24))) return res;
      const rPet = BODY_HALF_PX * sc, hRad = min(8, (hr.right - hr.left) * 0.45, (hr.bottom - hr.top) * 0.45);
      const hL = hr.left + hRad, hR = hr.right - hRad, hT = hr.top + hRad, hB = max(hT, cr ? cr.top : hr.bottom), hEff = hRad + rPet;
      const bx = res.x, by = res.y - rPet, qx = clamp(bx, hL, hR), qy = clamp(by, hT, hB), dx = bx - qx, dy = by - qy, hd = hypot(dx, dy);
      if (hd >= hEff) return res;
      const hnx = hd > 1e-3 ? dx / hd : ((Number.isFinite(pet.x) ? pet.x : bx) <= (hr.left + hr.right) * 0.5 ? -1 : 1), hny = hd > 1e-3 ? dy / hd : 0;
      const pen = 1 - exp(-(hEff - hd) / 26), ln = 1 - 0.36 * pen, lt = 1 + 0.28 * pen;
      const outX = hd > 1e-3 ? (qx + hEff * hnx) : (hnx < 0 ? hL - hEff : hR + hEff);
      const outY = res.blocked && res.side === 'top' && cr ? min(cr.top, qy + hEff * hny + rPet) : (qy + hEff * hny + rPet);
      Object.assign(pet, { jellyAngle: atan2(hny, hnx), jellyN: ln, jellyT: lt, jellyLean: hnx * (-hny) * 16 * pen, jellySx: abs(hnx) * ln + abs(hny) * lt, jellySy: abs(hny) * ln + abs(hnx) * lt });
      if (pen > 0.22) { pet.pose = 'wow'; pet.sym = 'sweat'; pet.symUntil = tNow + 350; }
      return { ...res, x: outX, y: outY, blocked: true, habitatBlocked: true };
    };
    const evalBox = (box, m, lock, cx, cy) => {
      const apply = (qx, qy, normX, normY) => {
        const depth = m.rEff - ((cx - qx) * normX + (cy - qy) * normY);
        if (depth <= 0) { clearLock(); return { x: nx, y: ny, blocked: false }; }
        const pen = 1 - exp(-depth / 34), ln = 1 - 0.42 * pen, lt = 1 + 0.36 * pen, angle = atan2(normY, normX);
        const outY = m.hasUnderSpace ? (qy + m.rEff * normY + m.rPet) : min(qy + m.rEff * normY + m.rPet, m.winH - 4);
        Object.assign(pet, { jellyAngle: angle, jellyN: ln, jellyT: lt, jellyLean: normX * (-normY) * 22 * pen, jellySx: abs(normX) * ln + abs(normY) * lt, jellySy: abs(normY) * ln + abs(normX) * lt, jellySkew: 0 });
        if (pen > 0.22) { pet.pose = 'wow'; pet.sym = 'sweat'; pet.symUntil = tNow + 350; }
        pet.dragPress = { side: lock, pen, depth, nx: normX, ny: normY, angle, boxId: box.id, paneId: box.paneId };
        return { x: qx + m.rEff * normX, y: outY, blocked: true, side: lock, pen, nx: normX, ny: normY, angle };
      };
      if (lock === 'top' || lock === 'bottom') {
        const isT = lock === 'top', sy = isT ? -1 : 1;
        if (isT ? cy <= m.topWall : cy >= m.botWall) { clearLock(); return { x: nx, y: ny, blocked: false }; }
        if (cx <= m.leftWall || cx >= m.rightWall) {
          clearLock(); pet.dragElasticUntil = tNow + 180;
          const cy0 = (isT ? m.coreT : m.coreB) + m.rPet;
          return { x: cx <= m.leftWall ? m.leftWall : m.rightWall, y: m.hasUnderSpace ? cy0 : min(cy0, m.winH - 4), blocked: false, cornerSlip: true };
        }
        const qy = isT ? m.coreT : m.coreB;
        if (cx < m.coreL) { const cA = clamp((cx - m.coreL) / m.rEff, -1, 0); return apply(m.coreL, qy, cA, sy * sqrt(max(0, 1 - cA * cA))); }
        if (cx > m.coreR) { const cA = clamp((cx - m.coreR) / m.rEff, 0, 1); return apply(m.coreR, qy, cA, sy * sqrt(max(0, 1 - cA * cA))); }
        return apply(cx, qy, 0, sy);
      }
      if (lock === 'left' || lock === 'right') {
        const isL = lock === 'left', sx = isL ? -1 : 1;
        if (isL ? cx <= m.leftWall : cx >= m.rightWall) { clearLock(); return { x: nx, y: ny, blocked: false }; }
        if (cy <= m.topWall || (m.hasUnderSpace && cy >= m.botWall)) {
          clearLock(); pet.dragElasticUntil = tNow + 180;
          return { x: isL ? m.coreL : m.coreR, y: (cy <= m.topWall ? m.topWall : m.botWall) + m.rPet, blocked: false, cornerSlip: true };
        }
        const qx = isL ? m.coreL : m.coreR;
        if (cy < m.coreT) { const sA = clamp((cy - m.coreT) / m.rEff, -1, 0); return apply(qx, m.coreT, sx * sqrt(max(0, 1 - sA * sA)), sA); }
        if (m.hasUnderSpace && cy > m.coreB) { const sA = clamp((cy - m.coreB) / m.rEff, 0, 1); return apply(qx, m.coreB, sx * sqrt(max(0, 1 - sA * sA)), sA); }
        return apply(qx, cy, sx, 0);
      }
      return null;
    };
    const rPet = BODY_HALF_PX * sc;
    if (pet.dragLockSide) {
      const lb = boxes.find((b) => b.id === pet.dragLockBoxId) || boxes[0];
      const res = lb ? evalBox(lb, roundedBoxMetrics(lb.rect, sc, terrain), pet.dragLockSide, nx, ny - rPet) : null;
      if (res) return clampHab(res, lb);
    }
    const px = Number.isFinite(pet.x) ? pet.x : nx, py = Number.isFinite(pet.y) ? pet.y : ny;
    let tx = nx, ty = ny, slipping = false;
    if (pet.dragElasticUntil && tNow < pet.dragElasticUntil) {
      if (hypot(nx - px, ny - py) <= 3) pet.dragElasticUntil = 0;
      else { tx = px + (nx - px) * 0.36; ty = py + (ny - py) * 0.36; slipping = true; }
    }
    for (const box of boxes) {
      const m = roundedBoxMetrics(box.rect, sc, terrain);
      const cx0 = px, cy0 = py - m.rPet, cx1 = tx, cy1 = ty - m.rPet;
      if (!segmentTouchesRoundedBox(cx0, cy0, cx1, cy1, m)) continue;
      let hitFace = segmentHitComposerFace(cx0, cy0, cx1, cy1, m.leftWall, m.rightWall, m.topWall, m.botWall, m.hasUnderSpace);
      if (!hitFace) {
        const dx = cx1 - clamp(cx1, m.coreL, m.coreR), dy = cy1 - clamp(cy1, m.coreT, m.coreB);
        hitFace = abs(dx) >= abs(dy) ? (dx <= 0 ? 'left' : 'right') : (dy <= 0 ? 'top' : (m.hasUnderSpace ? 'bottom' : 'top'));
      }
      pet.dragElasticUntil = 0; pet.dragLockSide = hitFace; pet.dragLockBoxId = box.id;
      return clampHab(evalBox(box, m, hitFace, cx1, cy1) || { x: tx, y: ty, blocked: false }, box);
    }
    Object.assign(pet, { dragPress: null, jellyAngle: null, jellyN: 1, jellyT: 1, jellyLean: 0 });
    return clampHab({ x: tx, y: ty, blocked: false, cornerSlip: slipping }, boxes[0]);
  }

  function releaseCompressedDrag(pet, terrain, physics, now) {
    const press = pet?.dragPress;
    if (pet) Object.assign(pet, { dragLockSide: null, dragLockBoxId: null, dragPress: null, dragElasticUntil: 0, jellyAngle: null, jellyN: 1, jellyT: 1, jellyLean: 0 });
    const boxes = getComposerBoxes(terrain);
    const box = (press?.boxId && boxes.find((b) => b.id === press.boxId)) || boxes[0];
    if (!press || !physics || !box?.rect || press.pen < 0.06) return false;
    const tNow = now || Date.now(), cr = box.rect, sc = clamp(Number(pet.scale) || 1, 0.55, 1.15);
    const pen = clamp(press.pen, 0.06, 1), side = press.side, str = clamp(0.36 + 0.48 * pen, 0.36, 0.84);
    const dur = round(420 + 380 * pen), cycles = +(2.4 + 2.2 * pen).toFixed(2), extra = pen >= 0.78 ? 3 : pen >= 0.42 ? 2 : 1;
    const nx = Number.isFinite(press.nx) ? press.nx : (side === 'left' ? -1 : side === 'right' ? 1 : 0);
    const ny = Number.isFinite(press.ny) ? press.ny : (side === 'top' ? -1 : side === 'bottom' ? 1 : 0);
    const angle = Number.isFinite(press.angle) ? press.angle : atan2(ny, nx);
    Object.assign(pet, { jellySx: 1, jellySy: 1, jellySkew: 0, rot: 0, ledge: null, wall: null, inViewport: false });
    if ((side === 'left' || side === 'right') && abs(ny) < 0.45) {
      const pb = resolvePaneBounds(terrain, box.paneId), gap = side === 'left' ? cr.left - pb.left : pb.right - cr.right;
      if (gap < round(48 * sc)) return startGapWedge(pet, side, cr, pb, terrain, tNow, box.ledge);
    }
    const spd = round(125 + 145 * pen);
    pet.x += nx * 2; pet.y += ny * 2;
    Object.assign(pet, {
      state: physics.STATES.TOSS_BALLISTIC,
      vx: round(nx * spd + (abs(nx) < 0.35 ? clamp((pet.vx || 0) * 0.35, -130, 130) : 0)),
      vy: round(ny * spd + (abs(ny) < 0.35 ? -round(70 + 80 * pen) : 0)),
      recoilBounces: extra, recoilStrength: pen, recoilSettle: 0,
      jellyPop: { startAt: tNow, dur, axis: abs(ny) >= abs(nx) ? 'h' : 'v', dir: nx < 0 ? -1 : 1, strength: str, mode: 'recoil', angle, cycles },
      pose: ny <= -0.5 ? 'happy' : 'wow', poseUntil: tNow + 780, sym: 'spark', symUntil: tNow + 800, stateChangedAt: tNow, lastActivityAt: tNow,
    });
    return true;
  }

  /**
   * Builds GPU CSS transform for a pet actor, supporting both standard axis-aligned jelly/squash
   * and exact oblique normal-axis rounded-corner squish centered around the pet's body!
   */
  function buildActorTransform(pet, drawX, drawY, pop, hopFx) {
    const sc = pet.scale || 1;
    const obliqueDrag = Number.isFinite(pet.jellyAngle);
    const obliquePop = !obliqueDrag && Number.isFinite(pop?.angle);
    if (obliqueDrag || obliquePop) {
      const ang = obliqueDrag ? pet.jellyAngle : pop.angle;
      const ln = obliqueDrag ? (pet.jellyN || 1) : (pop.sx || 1);
      const lt = obliqueDrag ? (pet.jellyT || 1) : (pop.sy || 1);
      const lean = obliqueDrag ? (pet.jellyLean || 0) : 0;
      const deg = (ang * 180) / PI;
      const shift = ln < 1 ? (1 - ln) * BODY_HALF_PX * sc : 0;
      const ox = drawX - shift * cos(ang);
      const oy = drawY - shift * sin(ang);
      const leanStr = abs(lean) > 0.2 ? ` rotate(${lean.toFixed(1)}deg)` : '';
      return `translate3d(${ox.toFixed(1)}px,${oy.toFixed(1)}px,0) scale(${sc.toFixed(3)}) translate(0px,-${BODY_HALF_PX}px) rotate(${deg.toFixed(1)}deg) scale(${ln.toFixed(3)},${lt.toFixed(3)}) rotate(${(-deg).toFixed(1)}deg)${leanStr} translate(0px,${BODY_HALF_PX}px)`;
    }
    const sx = sc * (pet.jellySx || 1) * (pop?.sx || 1) * (1 + ((pet.sqW || 0) + (hopFx?.sqW || 0)) * 0.04);
    const sy = sc * (pet.jellySy || 1) * (pop?.sy || 1) * (1 + ((pet.sqH || 0) + (hopFx?.sqH || 0)) * 0.04);
    const skew = (pet.jellySkew || 0) + (pop?.skew || 0);
    const skewStr = abs(skew) > 0.2 ? ` skewY(${skew.toFixed(1)}deg)` : '';
    return `translate3d(${drawX.toFixed(1)}px,${drawY.toFixed(1)}px,0) scale(${sx.toFixed(3)},${sy.toFixed(3)}) rotate(${(pet.rot || 0).toFixed(1)}deg)${skewStr}`;
  }

  function startGapWedge(pet, side, cr, paneBounds, terrain, now, targetLedge) {
    if (!pet || !cr) return false;
    const sc = clamp(Number(pet.scale) || 1, 0.55, 1.15);
    const gap = side === 'left' ? max(4, cr.left - paneBounds.left) : max(4, paneBounds.right - cr.right);
    const seamX = side === 'left' ? clamp((paneBounds.left + cr.left) * 0.5, paneBounds.left + 6, cr.left - 6) : clamp((cr.right + paneBounds.right) * 0.5, cr.right + 6, paneBounds.right - 6);
    const wedgeY = clamp(pet.y, cr.top + 22, cr.bottom - 10);
    Object.assign(pet, { state: 'WEDGE_GAP', ledge: null, wall: null, jump: null, routeQueue: [], stackedOn: null, stackUntil: 0, inViewport: false, vx: 0, vy: 0, x: seamX, y: wedgeY, pose: 'worry', poseUntil: now + 620, sym: 'sweat', symUntil: now + 620, stateChangedAt: now, lastActivityAt: now });
    pet.wedge = { startAt: now, dur: 540, side, seamX, wedgeY, squishX: clamp(gap / (46 * sc), 0.36, 0.56), targetLedge: targetLedge || terrain?.composerLedge || null };
    return true;
  }

  function stepGapWedge(pet, now, physics, terrain) {
    const w = pet?.wedge;
    if (!w) { pet.jellySx = pet.jellySy = 1; pet.jellySkew = pet.rot = 0; if (pet && physics) pet.state = physics.STATES.IDLE; return; }
    const t = clamp((now - w.startAt) / w.dur, 0, 1);
    if (t < 1) {
      const wg = sin(t * 28);
      pet.x = w.seamX + wg * 1.4; pet.y = w.wedgeY + sin(t * 22) * 2.4;
      pet.jellySx = w.squishX + 0.04 * abs(wg); pet.jellySy = 1.32 + 0.08 * sin(t * 24);
      pet.jellySkew = (w.side === 'left' ? 1 : -1) * 5 * wg; pet.rot = wg * 7; pet.pose = 'worry'; pet.sym = 'sweat';
      return;
    }
    pet.wedge = null; pet.jellySx = pet.jellySy = 1; pet.jellySkew = pet.rot = 0;
    pet.jellyPop = { startAt: now, dur: 380, axis: 'h', dir: -1, strength: 1.15 }; pet.sym = 'spark'; pet.symUntil = now + 820;
    const comp = w.targetLedge || terrain?.composerLedge;
    if (comp && physics) {
      const { lo, hi } = physics.ledgeBoundsX(comp, pet.scale), tx = avoidHabitatX(w.side === 'left' ? min(hi, lo + 18) : max(lo, hi - 18), comp, terrain, pet.scale);
      const hr = terrain?.habitatRect, ownsH = hr && hr.right > comp.x1 - 24 && hr.left < comp.x2 + 24;
      const ap = ownsH && w.side === 'right' ? max(38, round((comp.y - hr.top) + 22)) : 0;
      physics.startJumpToLedge(pet, comp, tx, now, { durationMs: 360, minApex: ap, onLandPose: 'happy', onLandSym: 'spark', onLandDur: 950 });
    } else if (physics) pet.state = physics.STATES.IDLE;
  }

  function avoidHabitatX(x, ledge, terrain, scale) {
    const hr = terrain?.habitatRect;
    if (!hr || !ledge || ledge.kind !== 'composer' || hr.right <= ledge.x1 - 24 || hr.left >= ledge.x2 + 24) return x;
    const pad = round(BODY_HALF_PX * clamp(Number(scale) || 1, 0.55, 1.15));
    const obsL = hr.left - pad, obsR = hr.right + pad;
    if (x <= obsL || x >= obsR) return x;
    const lo = ledge.x1 + pad, hi = ledge.x2 - pad;
    const lx = obsL - 4, rx = obsR + 4;
    const leftOk = lx >= lo, rightOk = rx <= hi;
    if (leftOk && rightOk) return abs(x - lx) <= abs(rx - x) ? lx : rx;
    if (leftOk) return lx;
    if (rightOk) return rx;
    return clamp(lx, ledge.x1, ledge.x2);
  }

  /**
   * Solid physical obstacle for the right-corner Habitat Prop (.ag-v2-habitat-prop):
   * - Pets CANNOT stand on, overlap, or walk through it; walking into it triggers a clean hurdle jump OVER it!
   * - Jumping over it automatically raises arc apex above its top; falling/tossing onto it bounces off cleanly.
   */
  function enforceHabitatObstacle(pet, terrain, physics, now, prevX, prevY) {
    const hr = terrain?.habitatRect;
    if (!pet || !hr || !physics) return false;
    const S = physics.STATES;
    if (pet.state === S.DRAG || pet.state === 'WEDGE_GAP' || pet.state === 'SQUEEZE_DIVIDER') return false;
    const sc = clamp(Number(pet.scale) || 1, 0.55, 1.15);
    const padX = round(BODY_HALF_PX * sc);
    const obsL = hr.left - padX, obsR = hr.right + padX;
    const tNow = now || Date.now();

    if (pet.state === S.JUMP_ARC || pet.state === S.RECALL_COMPOSER) {
      const j = pet.jump;
      if (!j) return false;
      if (j.targetLedge?.kind === 'composer') j.x1 = avoidHabitatX(j.x1, j.targetLedge, terrain, sc);
      if (min(j.x0, j.x1) < hr.right + 6 && max(j.x0, j.x1) > hr.left - 6 && max(j.y0, j.y1) >= hr.top - 12) {
        j.apex = max(j.apex || 18, round((min(j.y0, j.y1) - hr.top) + 22));
      }
      return false;
    }

    if (pet.state === S.WALK_LEDGE && pet.ledge?.kind === 'composer') {
      const pX = Number.isFinite(prevX) ? prevX : pet.x;
      const crossed = (pet.x > obsL && pet.x < obsR) || (min(pX, pet.x) <= obsL && max(pX, pet.x) >= obsR);
      if (!crossed) return false;
      const dir = (Number.isFinite(pet.walkTargetX) ? pet.walkTargetX : pet.x) >= pX ? 1 : -1;
      const { lo, hi } = physics.ledgeBoundsX(pet.ledge, sc);
      pet.x = dir > 0 ? min(obsL - 1, pX) : max(obsR + 1, pX);
      const wantOtherSide = dir > 0 ? (pet.walkTargetX > hr.right && obsR + 5 <= hi) : (pet.walkTargetX < hr.left && obsL - 5 >= lo);
      if (wantOtherSide) {
        let dest = avoidHabitatX(pet.walkTargetX, pet.ledge, terrain, sc);
        dest = dir > 0 ? max(obsR + 6, dest) : min(obsL - 6, dest);
        physics.startJumpToLedge(pet, pet.ledge, dest, tNow, { minApex: max(36, round((pet.ledge.y - hr.top) + 24)), durationMs: 360 });
      } else {
        pet.state = S.IDLE; pet.pose = 'idle'; pet.mirror = dir > 0; pet.stateChangedAt = tNow;
      }
      return true;
    }

    if (pet.state === S.FALL_GLIDE || pet.state === S.TOSS_BALLISTIC) {
      if (pet.x <= obsL || pet.x >= obsR || pet.y <= hr.top || (pet.y - padX * 2) >= hr.bottom) return false;
      const comp = getComposerBoxes(terrain).find((b) => hr.right > b.rect.left - 24 && hr.left < b.rect.right + 24)?.ledge || terrain.composerLedge;
      const compLo = comp ? comp.x1 + padX : 0, compHi = comp ? comp.x2 - padX : (Number(terrain.winW) || 1200);
      const canL = obsL - 6 >= compLo, canR = obsR + 6 <= compHi;
      const pX = Number.isFinite(prevX) ? prevX : pet.x;
      const pushLeft = canL && (!canR || pX <= (hr.left + hr.right) * 0.5);
      const outDir = pushLeft ? -1 : 1;
      const fromTop = Number.isFinite(prevY) && prevY <= hr.top + 8;
      pet.x = pushLeft ? obsL - 2 : obsR + 2;
      if (fromTop) {
        pet.y = min(pet.y, hr.top - 1);
        pet.state = S.TOSS_BALLISTIC; pet.vx = outDir * 95; pet.vy = -125;
        pet.jellyPop = { startAt: tNow, dur: 320, axis: 'h', dir: -1, strength: 0.9 };
      } else {
        pet.vx = outDir * clamp(abs(pet.vx) * 0.55, 80, 180); pet.vy = min(pet.vy, -85);
        pet.jellyPop = { startAt: tNow, dur: 320, axis: 'v', dir: outDir, strength: 0.95 };
      }
      pet.pose = 'wow'; pet.poseUntil = tNow + 680; pet.sym = 'bang'; pet.symUntil = tNow + 700; pet.stateChangedAt = tNow;
      return true;
    }

    if ((pet.state === S.IDLE || pet.state === S.SLEEP_ON_LINE) && pet.ledge?.kind === 'composer' && pet.x > obsL && pet.x < obsR) {
      const safeX = avoidHabitatX(pet.x, pet.ledge, terrain, sc);
      physics.startJumpToLedge(pet, pet.ledge, safeX, tNow, { minApex: max(32, round((pet.ledge.y - hr.top) + 20)), durationMs: 300 });
      return true;
    }
    return false;
  }

  function popPetOntoComposer(pet, t, phy, now, chargeMs = 35, targetComp = null) {
    const c = targetComp || t?.composerLedge;
    if (!pet || !c || !phy?.startJumpToLedge) return false;
    const lx = avoidHabitatX(clamp(pet.x, c.x1 + 18, c.x2 - 18), c, t, clamp(Number(pet.scale) || 1, 0.55, 1.15));
    pet.recoilSettle = 1; pet.sym = 'bang'; pet.symUntil = now + 480; pet.popUpUntil = now + chargeMs + 340;
    return phy.startJumpToLedge(pet, c, lx, now, { durationMs: 320, chargeMs, minApex: 28, onLandPose: 'wow', onLandSym: 'spark', onLandDur: 720, recall: pet.recalled });
  }

  function enforceComposerKeepOut(pet, terrain, physics, now, prevX, prevY) {
    const boxes = getComposerBoxes(terrain);
    if (!pet || !boxes.length || !physics) return false;
    if (enforceHabitatObstacle(pet, terrain, physics, now, prevX, prevY)) return true;
    const S = physics.STATES, tNow = now || Date.now();
    if (pet.state === S.DRAG || pet.state === S.CLIMB_WALL || pet.state === 'WEDGE_GAP' || pet.state === 'SQUEEZE_DIVIDER' || (pet.popUpUntil || 0) > tNow || pet.jump?.wallKick) return false;
    const sc = clamp(Number(pet.scale) || 1, 0.55, 1.15), padX = round(14 * sc), minFitGap = round(48 * sc);
    const pX = Number.isFinite(prevX) ? prevX : pet.x, pY = Number.isFinite(prevY) ? prevY : pet.y;

    for (const box of boxes) {
      const cr = box.rect, roofY = cr.top - 1, pb = resolvePaneBounds(terrain, box.paneId);
      const leftGap = cr.left - pb.left, rightGap = pb.right - cr.right;
      if ((pet.state === S.FALL_GLIDE || pet.state === S.TOSS_BALLISTIC) && pet.y >= cr.top + 14 && pet.y <= cr.bottom + 4) {
        if (leftGap < minFitGap && pet.x >= pb.left - 4 && pet.x <= cr.left + 4) return startGapWedge(pet, 'left', cr, pb, terrain, tNow, box.ledge);
        if (rightGap < minFitGap && pet.x >= cr.right - 4 && pet.x <= pb.right + 4) return startGapWedge(pet, 'right', cr, pb, terrain, tNow, box.ledge);
      }
      if (pet.x < cr.left - padX || pet.x > cr.right + padX || pet.y <= roofY) continue;
      const nearSide = pX <= cr.left + 8 || pX >= cr.right - 8 || abs(pet.x - cr.left) <= 36 || abs(pet.x - cr.right) <= 36;
      const fromAbove = (pY <= cr.top + 6 || !nearSide) && pet.x >= cr.left - 6 && pet.x <= cr.right + 6;
      if (fromAbove) {
        const evMod = (typeof window !== 'undefined' && window.__agPrismMascotRoamEvents) || globalThis.__agPrismMascotRoamEvents;
        if (pet.recoilBounces > 0 && evMod?.handleRecoilBounce?.(pet, roofY, tNow)) return true;
        if ((pet.state === S.IDLE || pet.state === S.SLEEP_ON_LINE || pet.state === S.WALK_LEDGE) && pY > cr.top + 10 && popPetOntoComposer(pet, terrain, physics, tNow, 35, box.ledge)) return true;
        pet.y = roofY;
        if (pet.state === S.FALL_GLIDE || pet.state === S.TOSS_BALLISTIC) {
          if (box.ledge) physics.landPetOnLedge(pet, box.ledge, pet.x, tNow, { terrain });
          else { pet.vy = 0; pet.state = S.IDLE; }
        }
        return true;
      }
      const hitLeft = pX <= cr.left || abs(pet.x - cr.left) <= abs(pet.x - cr.right);
      const side = hitLeft ? 'left' : 'right', gap = hitLeft ? leftGap : rightGap;
      if (gap < minFitGap) return startGapWedge(pet, side, cr, pb, terrain, tNow, box.ledge);
      pet.x = hitLeft ? cr.left - padX - 1 : cr.right + padX + 1;
      pet.jellyPop = { startAt: tNow, dur: 340, axis: 'v', dir: hitLeft ? -1 : 1, strength: 1.05 };
      pet.sym = 'bang'; pet.symUntil = tNow + 760; pet.pose = 'wow'; pet.poseUntil = tNow + 760;
      if (pet.state === S.TOSS_BALLISTIC || pet.state === S.FALL_GLIDE || pet.state === S.JUMP_ARC) {
        const bs = clamp(abs(pet.vx) * 0.52, 72, 210);
        physics.startGentleFall(pet, tNow, { vx: hitLeft ? -bs : bs, vy: -90, pose: 'wow', sym: 'bang' });
      } else if (pet.ledge?.kind === 'floor') { pet.state = S.IDLE; pet.vx = 0; pet.mirror = !hitLeft; }
      else physics.startGentleFall(pet, tNow, { vx: hitLeft ? -85 : 85, vy: -75, pose: 'wow', sym: 'bang' });
      return true;
    }
    return false;
  }

  function dismountRidersOf(holder, allPets, terrain, physics, now) {
    if (!holder || !Array.isArray(allPets) || !physics) return;
    for (const r of allPets) {
      if (!r || r.stackedOn !== holder.id) continue;
      r.stackedOn = null; r.stackUntil = 0;
      if (holder.ledge && r.state !== physics.STATES.DRAG) {
        const { lo, hi } = physics.ledgeBoundsX(holder.ledge, r.scale);
        r.ledge = holder.ledge; r.inViewport = Boolean(holder.ledge.inViewport);
        r.x = clamp(holder.x + (r.x <= (lo + hi) * 0.5 ? 28 : -28), lo, hi); r.y = holder.ledge.y; r.state = physics.STATES.IDLE;
        syncPetScrollCoords(r, terrain);
      } else if (r.state !== physics.STATES.DRAG) physics.startGentleFall(r, now, { vx: (random() - 0.5) * 60, vy: 22, pose: 'balance' });
    }
  }

  function resolvePetOverlapAndStacking(allPets, terrain, physics, now) {
    if (!Array.isArray(allPets) || allPets.length < 2 || !physics) return;
    const S = physics.STATES, isStat = (p) => p && (p.state === S.IDLE || p.state === S.SLEEP_ON_LINE);
    const seatOn = (r, h) => {
      const headH = round(25 * clamp(h.scale, 0.55, 1.15));
      Object.assign(r, { ledge: h.ledge, paneId: h.paneId || h.ledge?.paneId || 'chat', inViewport: h.inViewport, targetScale: h.targetScale, scale: h.scale, x: h.x, y: h.y - headH });
      if (h.inViewport) { r.scrollX = h.scrollX; r.scrollY = h.scrollY - headH; }
    };
    for (const rider of allPets) {
      if (!rider?.stackedOn) continue;
      const holder = allPets.find((p) => p && p.id === rider.stackedOn);
      if (!holder || !isStat(holder) || !isStat(rider) || holder.stackedOn) {
        rider.stackedOn = null; rider.stackUntil = 0;
        if (holder?.ledge && isStat(holder) && rider.state !== S.DRAG && rider.state !== S.JUMP_ARC) {
          rider.ledge = holder.ledge; rider.inViewport = Boolean(holder.ledge.inViewport); rider.y = holder.ledge.y; syncPetScrollCoords(rider, terrain);
        } else if (rider.state !== S.DRAG && rider.state !== S.JUMP_ARC && rider.state !== S.FALL_GLIDE && rider.state !== S.TOSS_BALLISTIC) {
          physics.startGentleFall(rider, now, { vx: (random() - 0.5) * 50, vy: 22, pose: 'balance' });
        }
        continue;
      }
      if (rider.stackUntil && now >= rider.stackUntil && rider.ledge) {
        const minSep = round(22 * (holder.scale + rider.scale)), { lo, hi } = physics.ledgeBoundsX(rider.ledge, rider.scale);
        const freeX = holder.x + minSep <= hi ? holder.x + minSep : holder.x - minSep >= lo ? holder.x - minSep : null;
        if (freeX !== null) { rider.stackedOn = null; rider.stackUntil = 0; physics.startJumpToLedge(rider, rider.ledge, freeX, now, { durationMs: 260 }); continue; }
        rider.stackUntil = now + 9000;
      }
      seatOn(rider, holder);
    }
    const hasRider = (id) => allPets.some((p) => p && p.stackedOn === id);
    for (let i = 0; i < allPets.length; i++) {
      const a = allPets[i];
      if (!isStat(a) || a.stackedOn) continue;
      for (let j = i + 1; j < allPets.length; j++) {
        const b = allPets[j];
        if (!isStat(b) || b.stackedOn || abs(a.y - b.y) >= 18) continue;
        const minSep = round(22 * (a.scale + b.scale));
        if (abs(a.x - b.x) >= minSep) continue;
        const ledge = b.ledge || a.ledge;
        let nudged = false;
        if (ledge) {
          const { lo, hi } = physics.ledgeBoundsX(ledge, b.scale), dir = b.x >= a.x ? 1 : -1;
          const hr = terrain?.habitatRect, ownsH = ledge.kind === 'composer' && hr && hr.right > ledge.x1 - 24 && hr.left < ledge.x2 + 24;
          for (const cx of [a.x + dir * (minSep + 4), a.x - dir * (minSep + 4)]) {
            if (cx < lo || cx > hi || (ownsH && cx > hr.left - round(BODY_HALF_PX * b.scale) && cx < hr.right + round(BODY_HALF_PX * b.scale))) continue;
            if (!allPets.some((o) => o !== b && isStat(o) && !o.stackedOn && abs(o.y - b.y) < 18 && abs(o.x - cx) < minSep)) {
              b.x = cx; syncPetScrollCoords(b, terrain); nudged = true; break;
            }
          }
        }
        if (nudged) continue;
        if (!hasRider(a.id) && !a.stackedOn) { b.stackedOn = a.id; b.stackUntil = now + round(9000 + random() * 8000); seatOn(b, a); b.sqW = 1; b.sqH = -1; b.sqUntil = now + 110; }
        else if (b.ledge?.kind !== 'composer') physics.startGentleFall(b, now, { vx: (random() - 0.5) * 60, vy: 18, pose: 'balance' });
      }
    }
  }

  return { syncPetScrollCoords, screenFromScrollCoords, clampDragOutsideComposer, releaseCompressedDrag, buildActorTransform, avoidHabitatX, enforceHabitatObstacle, stepGapWedge, popPetOntoComposer, enforceComposerKeepOut, dismountRidersOf, resolvePetOverlapAndStacking };
});
