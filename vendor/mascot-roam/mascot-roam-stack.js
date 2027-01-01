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
  const petSc = (p) => clamp(Number(p?.scale) || 1, 0.55, 1.15);
  const BODY_HALF_PX = 14;
  const stMod = () => (typeof window !== 'undefined' && window.__agPrismMascotRoamStyles) || globalThis.__agPrismMascotRoamStyles;
  const ownsHab = (hr, l, r) => stMod().ownsHab(hr, l, r);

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

  const EMPTY_BOXES = Object.freeze([]);
  function getComposerBoxes(terrain) {
    if (!terrain) return EMPTY_BOXES;
    const raw = terrain.composerBoxes;
    if (Array.isArray(raw) && raw.length) {
      let allValid = true;
      for (let i = 0; i < raw.length; i++) if (!raw[i]?.rect) { allValid = false; break; }
      if (allValid) return raw;
      if (terrain._vcbSrc === raw && terrain._vcbLen === raw.length) return terrain._vcb;
      const out = [];
      for (let i = 0; i < raw.length; i++) if (raw[i]?.rect) out.push(raw[i]);
      terrain._vcbSrc = raw; terrain._vcbLen = raw.length; terrain._vcb = out;
      return out;
    }
    if (!terrain.composerRect) return EMPTY_BOXES;
    if (terrain._fbBox && terrain._fbBox[0].rect === terrain.composerRect && terrain._fbBox[0].ledge === (terrain.composerLedge || null)) return terrain._fbBox;
    return (terrain._fbBox = [{ id: 'composer-roof', paneId: 'chat', isPrimary: true, rect: terrain.composerRect, ledge: terrain.composerLedge || null }]);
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

  function roundedBoxMetrics(cr, sc, t) {
    const rPet = BODY_HALF_PX * sc, w = max(1, cr.right - cr.left), h = max(1, cr.bottom - cr.top);
    const R = clamp(Number.isFinite(Number(cr.radius)) ? Number(cr.radius) : 10, 4, min(32, min(w, h) * 0.48));
    const winH = max(cr.bottom, Number(t?.winH) || cr.bottom), hasUnderSpace = (winH - cr.bottom) >= round(40 * sc);
    return {
      rPet, R, rEff: R + rPet, winH, hasUnderSpace,
      coreL: cr.left + R, coreR: cr.right - R, coreT: cr.top + R,
      coreB: hasUnderSpace ? (cr.bottom - R) : max(winH + 999, cr.bottom + 999),
      leftWall: cr.left - rPet, rightWall: cr.right + rPet, topWall: cr.top - rPet,
      botWall: hasUnderSpace ? (cr.bottom + rPet) : max(winH + 999, cr.bottom + 999),
    };
  }

  function segmentTouchesRoundedBox(x0, y0, x1, y1, m) {
    if (hypot(x1 - clamp(x1, m.coreL, m.coreR), y1 - clamp(y1, m.coreT, m.coreB)) < m.rEff) return true;
    const dx = x1 - x0, dy = y1 - y0, ls = dx * dx + dy * dy;
    const cs = m.hasUnderSpace ? [[m.coreL, m.coreT], [m.coreR, m.coreT], [m.coreL, m.coreB], [m.coreR, m.coreB]] : [[m.coreL, m.coreT], [m.coreR, m.coreT]];
    for (const [cx, cy] of cs) {
      const u = ls > 1e-6 ? clamp(((cx - x0) * dx + (cy - y0) * dy) / ls, 0, 1) : 0;
      if (hypot(x0 + u * dx - cx, y0 + u * dy - cy) < m.rEff) return true;
    }
    return Boolean(segmentHitComposerFace(x0, y0, x1, y1, m.coreL, m.coreR, m.topWall, m.botWall, m.hasUnderSpace) || segmentHitComposerFace(x0, y0, x1, y1, m.leftWall, m.rightWall, m.coreT, m.coreB, m.hasUnderSpace));
  }

  function hasTopWallAt(x, terrain) {
    const ps = terrain?.panes;
    if (!Array.isArray(ps) || !ps.length) return false;
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i], r = p?.rect;
      if (!r || (p.id !== 'sidebar' && p.id !== 'aux')) continue;
      if (p.id === 'sidebar' ? x <= r.right : x >= r.left) return true;
    }
    return false;
  }

  function clampDragOutsideComposer(pet, nx, ny, terrain, now) {
    if (!pet) return { x: nx, y: ny, blocked: false };
    const boxes = getComposerBoxes(terrain), tNow = now || Date.now(), sc = petSc(pet);
    const clearLock = () => Object.assign(pet, { dragLockSide: null, dragLockBoxId: null, dragPress: null, jellySx: 1, jellySy: 1, jellySkew: 0, jellyAngle: null, jellyN: 1, jellyT: 1, jellyLean: 0 });
    const setSquish = (ax, ay, pen, ln, lt, lk) => {
      const ang = atan2(ay, ax);
      Object.assign(pet, { jellyAngle: ang, jellyN: ln, jellyT: lt, jellyLean: ax * (-ay) * lk * pen, jellySx: abs(ax) * ln + abs(ay) * lt, jellySy: abs(ay) * ln + abs(ax) * lt, jellySkew: 0 });
      if (pen > 0.22) { pet.pose = 'wow'; pet.sym = 'sweat'; pet.symUntil = tNow + 350; }
      return ang;
    };
    const clampWall = (res) => {
      if (!res || res.blocked || !terrain) return res;
      const winW = Number(terrain.winW), winH = Number(terrain.winH);
      if (!(winW >= 200 && winH >= 180)) return res;
      const rPet = BODY_HALF_PX * sc, wX = round(22 * sc), wL = wX, wR = winW - wX, wB = winH - 4, wT = round(rPet * 2) + 2;
      const dxL = res.x < wL ? wL - res.x : 0, dxR = res.x > wR ? res.x - wR : 0;
      const dyB = res.y > wB ? res.y - wB : 0, dyT = res.y < wT && hasTopWallAt(res.x, terrain) ? wT - res.y : 0;
      if (!dxL && !dxR && !dyB && !dyT) return res;
      const vxN = dxL - dxR, vyN = dyT - dyB, depth = hypot(vxN, vyN), normX = vxN / depth, normY = vyN / depth;
      const pen = 1 - exp(-depth / 22), angle = setSquish(normX, normY, pen, 1 - 0.44 * pen, 1 + 0.36 * pen, 22);
      const side = abs(normX) >= abs(normY) ? (normX > 0 ? 'left' : 'right') : (normY > 0 ? 'top' : 'bottom');
      const pr = pet.dragPress = { side, pen, depth, nx: normX, ny: normY, angle, isWall: true };
      return { ...pr, x: clamp(res.x, wL, wR), y: dyT ? wT : dyB ? wB : res.y, blocked: true };
    };
    const clampHab = (res, box) => {
      const hr = terrain?.habitatRect, cr = box?.rect;
      if (!hr || !res || (cr && !ownsHab(hr, cr.left, cr.right))) return clampWall(res);
      const rPet = BODY_HALF_PX * sc, hRad = min(8, (hr.right - hr.left) * 0.45, (hr.bottom - hr.top) * 0.45);
      const hL = hr.left + hRad, hR = hr.right - hRad, hT = hr.top + hRad, hB = max(hT, cr ? cr.top : hr.bottom), hEff = hRad + rPet;
      const bx = res.x, by = res.y - rPet, qx = clamp(bx, hL, hR), qy = clamp(by, hT, hB), dx = bx - qx, dy = by - qy, hd = hypot(dx, dy);
      if (hd >= hEff) return clampWall(res);
      const hnx = hd > 1e-3 ? dx / hd : ((Number.isFinite(pet.x) ? pet.x : bx) <= (hr.left + hr.right) * 0.5 ? -1 : 1), hny = hd > 1e-3 ? dy / hd : 0;
      const pen = 1 - exp(-(hEff - hd) / 26);
      setSquish(hnx, hny, pen, 1 - 0.36 * pen, 1 + 0.28 * pen, 16);
      const outX = hd > 1e-3 ? (qx + hEff * hnx) : (hnx < 0 ? hL - hEff : hR + hEff);
      const outY = res.blocked && res.side === 'top' && cr ? min(cr.top, qy + hEff * hny + rPet) : (qy + hEff * hny + rPet);
      return { ...res, x: outX, y: outY, blocked: true, habitatBlocked: true };
    };
    const evalBox = (box, m, lock, cx, cy) => {
      const apply = (qx, qy, normX, normY) => {
        const depth = m.rEff - ((cx - qx) * normX + (cy - qy) * normY);
        if (depth <= 0) { clearLock(); return { x: nx, y: ny, blocked: false }; }
        const pen = 1 - exp(-depth / 34), angle = setSquish(normX, normY, pen, 1 - 0.42 * pen, 1 + 0.36 * pen, 22);
        const outY = m.hasUnderSpace ? (qy + m.rEff * normY + m.rPet) : min(qy + m.rEff * normY + m.rPet, m.winH - 4);
        const pr = pet.dragPress = { side: lock, pen, depth, nx: normX, ny: normY, angle, boxId: box.id, paneId: box.paneId };
        return { ...pr, x: qx + m.rEff * normX, y: outY, blocked: true };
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
    if (!boxes.length) { clearLock(); return clampWall({ x: nx, y: ny, blocked: false }); }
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
    clearLock();
    return clampHab({ x: tx, y: ty, blocked: false, cornerSlip: slipping }, boxes[0]);
  }

  function releaseCompressedDrag(pet, terrain, physics, now) {
    const press = pet?.dragPress;
    if (pet) Object.assign(pet, { dragLockSide: null, dragLockBoxId: null, dragPress: null, dragElasticUntil: 0, jellyAngle: null, jellyN: 1, jellyT: 1, jellyLean: 0 });
    const isWall = Boolean(press?.isWall), boxes = isWall ? EMPTY_BOXES : getComposerBoxes(terrain);
    const box = isWall ? null : ((press?.boxId && boxes.find((b) => b.id === press.boxId)) || boxes[0]);
    if (!press || !physics || (!isWall && !box?.rect) || press.pen < 0.06) return false;
    const tNow = now || Date.now(), cr = box?.rect, sc = petSc(pet);
    const pen = clamp(press.pen, 0.06, 1), side = press.side, str = clamp(0.36 + 0.48 * pen, 0.36, 0.84);
    const dur = round(420 + 380 * pen), cycles = +(2.4 + 2.2 * pen).toFixed(2), extra = pen >= 0.78 ? 3 : pen >= 0.42 ? 2 : 1;
    const nx = Number.isFinite(press.nx) ? press.nx : (side === 'left' ? -1 : side === 'right' ? 1 : 0);
    const ny = Number.isFinite(press.ny) ? press.ny : (side === 'top' ? -1 : side === 'bottom' ? 1 : 0);
    const angle = Number.isFinite(press.angle) ? press.angle : atan2(ny, nx);
    Object.assign(pet, { jellySx: 1, jellySy: 1, jellySkew: 0, rot: 0, ledge: null, wall: null, inViewport: false });
    if (!isWall && (side === 'left' || side === 'right') && abs(ny) < 0.45) {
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
      return `translate3d(${ox.toFixed(2)}px,${oy.toFixed(2)}px,0) scale(${sc.toFixed(3)}) translate(0px,-${BODY_HALF_PX}px) rotate(${deg.toFixed(1)}deg) scale(${ln.toFixed(3)},${lt.toFixed(3)}) rotate(${(-deg).toFixed(1)}deg)${leanStr} translate(0px,${BODY_HALF_PX}px)`;
    }
    const sx = sc * (pet.jellySx || 1) * (pop?.sx || 1) * (1 + ((pet.sqW || 0) + (hopFx?.sqW || 0)) * 0.04);
    const sy = sc * (pet.jellySy || 1) * (pop?.sy || 1) * (1 + ((pet.sqH || 0) + (hopFx?.sqH || 0)) * 0.04);
    const skew = (pet.jellySkew || 0) + (pop?.skew || 0);
    const skewStr = abs(skew) > 0.2 ? ` skewY(${skew.toFixed(1)}deg)` : '';
    return `translate3d(${drawX.toFixed(2)}px,${drawY.toFixed(2)}px,0) scale(${sx.toFixed(3)},${sy.toFixed(3)}) rotate(${(pet.rot || 0).toFixed(1)}deg)${skewStr}`;
  }

  function startGapWedge(pet, side, cr, paneBounds, terrain, now, targetLedge) {
    if (!pet || !cr) return false;
    const sc = petSc(pet);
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
      const hr = terrain?.habitatRect, ownsH = ownsHab(hr, comp.x1, comp.x2);
      const ap = ownsH && w.side === 'right' ? max(38, round((comp.y - hr.top) + 22)) : 0;
      physics.startJumpToLedge(pet, comp, tx, now, { durationMs: 360, minApex: ap, onLandPose: 'happy', onLandSym: 'spark', onLandDur: 950 });
    } else if (physics) pet.state = physics.STATES.IDLE;
  }

  function avoidHabitatX(x, ledge, terrain, scale) {
    const hr = terrain?.habitatRect;
    if (!hr || !ledge || ledge.kind !== 'composer' || !ownsHab(hr, ledge.x1, ledge.x2)) return x;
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
  function enforceHabitatObstacle(pet, terrain, physics, now, prevX0, prevY0) {
    const habitatRect = terrain?.habitatRect;
    if (!pet || !habitatRect || !physics) return false;
    const S = physics.STATES;
    if (pet.state === S.DRAG || pet.state === 'WEDGE_GAP' || pet.state === 'SQUEEZE_DIVIDER') return false;
    const scale = clamp(Number(pet.scale) || 1, 0.55, 1.15);
    const padPx = round(BODY_HALF_PX * scale), obsL = habitatRect.left - padPx, obsR = habitatRect.right + padPx;
    const tNow = now || Date.now();
    if (pet.state === S.JUMP_ARC || pet.state === S.RECALL_COMPOSER) {
      const jump = pet.jump;
      if (!jump) return false;
      if (jump.targetLedge?.kind === 'composer') jump.x1 = avoidHabitatX(jump.x1, jump.targetLedge, terrain, scale);
      if (min(jump.x0, jump.x1) < habitatRect.right + 6 && max(jump.x0, jump.x1) > habitatRect.left - 6 && max(jump.y0, jump.y1) >= habitatRect.top - 12) {
        jump.apex = max(jump.apex || 18, round((min(jump.y0, jump.y1) - habitatRect.top) + 22));
      }
      return false;
    }
    if (pet.state === S.WALK_LEDGE && pet.ledge?.kind === 'composer') {
      const prevX = Number.isFinite(prevX0) ? prevX0 : pet.x;
      if (!((pet.x > obsL && pet.x < obsR) || (min(prevX, pet.x) <= obsL && max(prevX, pet.x) >= obsR))) return false;
      const dir = (Number.isFinite(pet.walkTargetX) ? pet.walkTargetX : pet.x) >= prevX ? 1 : -1;
      const { lo, hi } = physics.ledgeBoundsX(pet.ledge, scale);
      pet.x = dir > 0 ? min(obsL - 1, prevX) : max(obsR + 1, prevX);
      if (dir > 0 ? (pet.walkTargetX > habitatRect.right && obsR + 5 <= hi) : (pet.walkTargetX < habitatRect.left && obsL - 5 >= lo)) {
        const dest = dir > 0 ? max(obsR + 6, avoidHabitatX(pet.walkTargetX, pet.ledge, terrain, scale)) : min(obsL - 6, avoidHabitatX(pet.walkTargetX, pet.ledge, terrain, scale));
        physics.startJumpToLedge(pet, pet.ledge, dest, tNow, { minApex: max(36, round((pet.ledge.y - habitatRect.top) + 24)), durationMs: 360 });
      } else {
        Object.assign(pet, { state: S.IDLE, pose: 'idle', mirror: dir > 0, stateChangedAt: tNow });
      }
      return true;
    }
    if (pet.state === S.FALL_GLIDE || pet.state === S.TOSS_BALLISTIC) {
      if (pet.x <= obsL || pet.x >= obsR || pet.y <= habitatRect.top || (pet.y - padPx * 2) >= habitatRect.bottom) return false;
      const boxes = getComposerBoxes(terrain);
      let compLedge = terrain.composerLedge;
      for (let i = 0; i < boxes.length; i++) {
        if (ownsHab(habitatRect, boxes[i].rect.left, boxes[i].rect.right)) { compLedge = boxes[i].ledge || compLedge; break; }
      }
      const compLo = compLedge ? compLedge.x1 + padPx : 0, compHi = compLedge ? compLedge.x2 - padPx : (Number(terrain.winW) || 1200);
      const prevX = Number.isFinite(prevX0) ? prevX0 : pet.x;
      const goLeft = obsL - 6 >= compLo && (obsR + 6 > compHi || prevX <= (habitatRect.left + habitatRect.right) * 0.5);
      const outDir = goLeft ? -1 : 1;
      pet.x = goLeft ? obsL - 2 : obsR + 2;
      if (Number.isFinite(prevY0) && prevY0 <= habitatRect.top + 8) {
        pet.y = min(pet.y, habitatRect.top - 1); pet.state = S.TOSS_BALLISTIC; pet.vx = outDir * 95; pet.vy = -125;
        pet.jellyPop = { startAt: tNow, dur: 320, axis: 'h', dir: -1, strength: 0.9 };
      } else {
        pet.vx = outDir * clamp(abs(pet.vx) * 0.55, 80, 180); pet.vy = min(pet.vy, -85);
        pet.jellyPop = { startAt: tNow, dur: 320, axis: 'v', dir: outDir, strength: 0.95 };
      }
      Object.assign(pet, { pose: 'wow', poseUntil: tNow + 680, sym: 'bang', symUntil: tNow + 700, stateChangedAt: tNow });
      return true;
    }
    if ((pet.state === S.IDLE || pet.state === S.SLEEP_ON_LINE) && pet.ledge?.kind === 'composer' && pet.x > obsL && pet.x < obsR) {
      physics.startJumpToLedge(pet, pet.ledge, avoidHabitatX(pet.x, pet.ledge, terrain, scale), tNow, { minApex: max(32, round((pet.ledge.y - habitatRect.top) + 20)), durationMs: 300 });
      return true;
    }
    return false;
  }

  function popPetOntoComposer(pet, t, phy, now, chargeMs = 35, targetComp = null) {
    const c = targetComp || t?.composerLedge;
    if (!pet || !c || !phy?.startJumpToLedge) return false;
    const lx = avoidHabitatX(clamp(pet.x, c.x1 + 18, c.x2 - 18), c, t, petSc(pet));
    pet.recoilSettle = 1; pet.sym = 'bang'; pet.symUntil = now + 480; pet.popUpUntil = now + chargeMs + 340;
    return phy.startJumpToLedge(pet, c, lx, now, { durationMs: 320, chargeMs, minApex: 28, onLandPose: 'wow', onLandSym: 'spark', onLandDur: 720, recall: pet.recalled });
  }

  function enforceComposerKeepOut(pet, terrain, physics, now, prevX, prevY) {
    const boxes = getComposerBoxes(terrain);
    if (!pet || !boxes.length || !physics) return false;
    if (enforceHabitatObstacle(pet, terrain, physics, now, prevX, prevY)) return true;
    const S = physics.STATES, tNow = now || Date.now();
    if (pet.state === S.DRAG || pet.state === S.CLIMB_WALL || pet.state === 'WEDGE_GAP' || pet.state === 'SQUEEZE_DIVIDER' || (pet.popUpUntil || 0) > tNow || pet.jump?.wallKick) return false;
    const sc = petSc(pet), padX = round(14 * sc), minFitGap = round(48 * sc);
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

  function seatRiderOnHolder(rider, holder) {
    const headH = round(25 * clamp(holder.scale, 0.55, 1.15));
    rider.ledge = holder.ledge;
    rider.paneId = holder.paneId || holder.ledge?.paneId || 'chat';
    rider.inViewport = holder.inViewport;
    rider.targetScale = holder.targetScale;
    rider.scale = holder.scale;
    rider.x = holder.x;
    rider.y = holder.y - headH;
    if (holder.inViewport) { rider.scrollX = holder.scrollX; rider.scrollY = holder.scrollY - headH; }
  }

  function resolvePetOverlapAndStacking(allPets, terrain, physics, now) {
    if (!Array.isArray(allPets) || allPets.length < 2 || !physics) return;
    const S = physics.STATES, len = allPets.length, isRest = (p) => Boolean(p && (p.state === S.IDLE || p.state === S.SLEEP_ON_LINE));
    for (let i = 0; i < len; i++) {
      const rider = allPets[i];
      if (!rider?.stackedOn) continue;
      let holder = null;
      for (let k = 0; k < len; k++) if (allPets[k]?.id === rider.stackedOn) { holder = allPets[k]; break; }
      const holderStat = isRest(holder), riderStat = isRest(rider);
      if (!holderStat || !riderStat || holder.stackedOn) {
        rider.stackedOn = null; rider.stackUntil = 0;
        if (holder?.ledge && holderStat && rider.state !== S.DRAG && rider.state !== S.JUMP_ARC) {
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
      seatRiderOnHolder(rider, holder);
    }
    for (let i = 0; i < len; i++) {
      const a = allPets[i];
      if (!isRest(a) || a.stackedOn) continue;
      for (let j = i + 1; j < len; j++) {
        const b = allPets[j];
        if (!isRest(b) || b.stackedOn || abs(a.y - b.y) >= 18) continue;
        const minSep = round(22 * (a.scale + b.scale));
        if (abs(a.x - b.x) >= minSep) continue;
        const ledge = b.ledge || a.ledge;
        let nudged = false;
        if (ledge) {
          const { lo, hi } = physics.ledgeBoundsX(ledge, b.scale), dir = b.x >= a.x ? 1 : -1;
          const hr = terrain?.habitatRect, ownsH = ledge.kind === 'composer' && ownsHab(hr, ledge.x1, ledge.x2);
          const habPad = ownsH ? round(BODY_HALF_PX * b.scale) : 0;
          for (let attempt = 0; attempt < 2; attempt++) {
            const cx = a.x + (attempt === 0 ? dir : -dir) * (minSep + 4);
            if (cx < lo || cx > hi || (ownsH && cx > hr.left - habPad && cx < hr.right + habPad)) continue;
            let blocked = false;
            for (let k = 0; k < len; k++) {
              const o = allPets[k];
              if (o !== b && isRest(o) && !o.stackedOn && abs(o.y - b.y) < 18 && abs(o.x - cx) < minSep) { blocked = true; break; }
            }
            if (!blocked) { b.x = cx; syncPetScrollCoords(b, terrain); nudged = true; break; }
          }
        }
        if (nudged) continue;
        let aHasRider = false;
        for (let k = 0; k < len; k++) if (allPets[k]?.stackedOn === a.id) { aHasRider = true; break; }
        if (!aHasRider && !a.stackedOn) { b.stackedOn = a.id; b.stackUntil = now + round(9000 + random() * 8000); seatRiderOnHolder(b, a); b.sqW = 1; b.sqH = -1; b.sqUntil = now + 110; }
        else if (b.ledge?.kind !== 'composer') physics.startGentleFall(b, now, { vx: (random() - 0.5) * 60, vy: 18, pose: 'balance' });
      }
    }
  }

  return { hasTopWallAt, syncPetScrollCoords, screenFromScrollCoords, clampDragOutsideComposer, releaseCompressedDrag, buildActorTransform, avoidHabitatX, enforceHabitatObstacle, stepGapWedge, popPetOntoComposer, enforceComposerKeepOut, dismountRidersOf, resolvePetOverlapAndStacking };
});
