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

  function resolveChatBounds(terrain) {
    const chatPane = Array.isArray(terrain?.panes) ? terrain.panes.find((p) => p && p.id === 'chat') : null;
    return {
      left: chatPane?.rect ? chatPane.rect.left : 0,
      right: chatPane?.rect ? chatPane.rect.right : (Number(terrain?.winW) || 1200),
    };
  }

  function segmentHitComposerFace(x0, y0, x1, y1, L, R, T, B, allowBottom) {
    const dx = x1 - x0;
    const dy = y1 - y0;
    let tx0 = -Infinity, tx1 = Infinity;
    if (dx === 0) {
      if (x0 <= L || x0 >= R) return null;
    } else {
      const a = (L - x0) / dx;
      const b = (R - x0) / dx;
      tx0 = min(a, b);
      tx1 = max(a, b);
    }
    let ty0 = -Infinity, ty1 = Infinity;
    if (dy === 0) {
      if (y0 <= T || y0 >= B) return null;
    } else {
      const a = (T - y0) / dy;
      const b = (B - y0) / dy;
      ty0 = min(a, b);
      ty1 = max(a, b);
    }
    const tEnter = max(tx0, ty0);
    const tExit = min(tx1, ty1);
    if (tExit <= max(0, tEnter) || tEnter > 1) return null;
    if (tEnter >= 0) {
      if (tx0 >= ty0) return dx > 0 ? 'left' : 'right';
      return dy > 0 ? 'top' : (allowBottom ? 'bottom' : 'top');
    }
    const dTop = abs(y1 - T);
    const dLeft = abs(x1 - L);
    const dRight = abs(R - x1);
    const dBot = allowBottom ? abs(B - y1) : Infinity;
    const best = min(dTop, dLeft, dRight, dBot);
    if (best === dTop) return 'top';
    if (best === dLeft) return 'left';
    if (best === dRight) return 'right';
    return 'bottom';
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

  /**
   * Solid rounded-rectangle face-locked barrier during manual DRAG:
   * - Operates in exact pet body-center space against composer's true rounded-corner Minkowski SDF (R + rPet).
   * - Locks to contact surface (top / left / right / bottom) so dragging through or past the opposite side
   *   NEVER teleports across the box; lateral motion slides smoothly along the flat wall & wraps smoothly
   *   around the rounded corners with exact oblique inward normal squish!
   */
  function clampDragOutsideComposer(pet, nx, ny, terrain, now) {
    const cr = terrain?.composerRect;
    if (!pet || !cr) return { x: nx, y: ny, blocked: false };
    const tNow = now || Date.now();
    const sc = clamp(Number(pet.scale) || 1, 0.55, 1.15);
    const m = roundedBoxMetrics(cr, sc, terrain);

    const clearLock = () => {
      pet.dragLockSide = null;
      pet.dragPress = null;
      pet.jellySx = 1;
      pet.jellySy = 1;
      pet.jellySkew = 0;
      pet.jellyAngle = null;
      pet.jellyN = 1;
      pet.jellyT = 1;
      pet.jellyLean = 0;
    };

    const applyObliqueContact = (lock, qx, qy, normX, normY, cx, cy) => {
      const depth = m.rEff - ((cx - qx) * normX + (cy - qy) * normY);
      if (depth <= 0) { clearLock(); return { x: nx, y: ny, blocked: false }; }
      const pen = 1 - exp(-depth / 34);
      const ln = 1 - 0.42 * pen;
      const lt = 1 + 0.36 * pen;
      const angle = atan2(normY, normX);
      const restCx = qx + m.rEff * normX;
      const restCy = qy + m.rEff * normY;
      const outY = m.hasUnderSpace ? (restCy + m.rPet) : min(restCy + m.rPet, m.winH - 4);
      pet.jellyAngle = angle;
      pet.jellyN = ln;
      pet.jellyT = lt;
      pet.jellyLean = normX * (-normY) * 22 * pen;
      pet.jellySx = abs(normX) * ln + abs(normY) * lt;
      pet.jellySy = abs(normY) * ln + abs(normX) * lt;
      pet.jellySkew = 0;
      if (pen > 0.22) { pet.pose = 'wow'; pet.sym = 'sweat'; pet.symUntil = tNow + 350; }
      pet.dragPress = { side: lock, pen, depth, nx: normX, ny: normY, angle };
      return { x: restCx, y: outY, blocked: true, side: lock, pen, nx: normX, ny: normY, angle };
    };

    const evalLocked = (lock, cx, cy) => {
      if (lock === 'top' || lock === 'bottom') {
        const isT = lock === 'top';
        const signY = isT ? -1 : 1;
        if (isT ? cy <= m.topWall : cy >= m.botWall) { clearLock(); return { x: nx, y: ny, blocked: false }; }
        if (cx <= m.leftWall || cx >= m.rightWall) {
          clearLock();
          pet.dragElasticUntil = tNow + 180;
          const cornerX = cx <= m.leftWall ? m.leftWall : m.rightWall;
          const cornerY = (isT ? m.coreT : m.coreB) + m.rPet;
          return { x: cornerX, y: m.hasUnderSpace ? cornerY : min(cornerY, m.winH - 4), blocked: false, cornerSlip: true };
        }
        const qy = isT ? m.coreT : m.coreB;
        if (cx < m.coreL) {
          const cosA = clamp((cx - m.coreL) / m.rEff, -1, 0);
          const sinA = signY * sqrt(max(0, 1 - cosA * cosA));
          return applyObliqueContact(lock, m.coreL, qy, cosA, sinA, cx, cy);
        }
        if (cx > m.coreR) {
          const cosA = clamp((cx - m.coreR) / m.rEff, 0, 1);
          const sinA = signY * sqrt(max(0, 1 - cosA * cosA));
          return applyObliqueContact(lock, m.coreR, qy, cosA, sinA, cx, cy);
        }
        return applyObliqueContact(lock, cx, qy, 0, signY, cx, cy);
      }

      if (lock === 'left' || lock === 'right') {
        const isL = lock === 'left';
        const signX = isL ? -1 : 1;
        if (isL ? cx <= m.leftWall : cx >= m.rightWall) { clearLock(); return { x: nx, y: ny, blocked: false }; }
        if (cy <= m.topWall || (m.hasUnderSpace && cy >= m.botWall)) {
          clearLock();
          pet.dragElasticUntil = tNow + 180;
          const cornerX = isL ? m.coreL : m.coreR;
          const cornerY = (cy <= m.topWall ? m.topWall : m.botWall) + m.rPet;
          return { x: cornerX, y: cornerY, blocked: false, cornerSlip: true };
        }
        const qx = isL ? m.coreL : m.coreR;
        if (cy < m.coreT) {
          const sinA = clamp((cy - m.coreT) / m.rEff, -1, 0);
          const cosA = signX * sqrt(max(0, 1 - sinA * sinA));
          return applyObliqueContact(lock, qx, m.coreT, cosA, sinA, cx, cy);
        }
        if (m.hasUnderSpace && cy > m.coreB) {
          const sinA = clamp((cy - m.coreB) / m.rEff, 0, 1);
          const cosA = signX * sqrt(max(0, 1 - sinA * sinA));
          return applyObliqueContact(lock, qx, m.coreB, cosA, sinA, cx, cy);
        }
        return applyObliqueContact(lock, qx, cy, signX, 0, cx, cy);
      }
      return null;
    };

    const clampAgainstHabitatDrag = (res) => {
      const hr = terrain?.habitatRect;
      if (!hr || !res) return res;
      const hRad = min(8, (hr.right - hr.left) * 0.45, (hr.bottom - hr.top) * 0.45);
      const hL = hr.left + hRad, hR = hr.right - hRad, hT = hr.top + hRad, hB = max(hT, cr.top);
      const hEff = hRad + m.rPet;
      const bx = res.x, by = res.y - m.rPet;
      const qx = clamp(bx, hL, hR), qy = clamp(by, hT, hB);
      const dx = bx - qx, dy = by - qy;
      const hd = hypot(dx, dy);
      if (hd >= hEff) return res;
      let hnx = 0, hny = -1;
      if (hd > 1e-3) { hnx = dx / hd; hny = dy / hd; }
      else { hnx = (Number.isFinite(pet.x) ? pet.x : bx) <= (hr.left + hr.right) * 0.5 ? -1 : 1; hny = 0; }
      const depth = hEff - hd;
      const pen = 1 - exp(-depth / 26);
      const ln = 1 - 0.36 * pen, lt = 1 + 0.28 * pen;
      const outX = hd > 1e-3 ? (qx + hEff * hnx) : (hnx < 0 ? hL - hEff : hR + hEff);
      const rawOutY = qy + hEff * hny + m.rPet;
      const outY = res.blocked && res.side === 'top' ? min(cr.top, rawOutY) : rawOutY;
      const angle = atan2(hny, hnx);
      pet.jellyAngle = angle; pet.jellyN = ln; pet.jellyT = lt; pet.jellyLean = hnx * (-hny) * 16 * pen;
      pet.jellySx = abs(hnx) * ln + abs(hny) * lt; pet.jellySy = abs(hny) * ln + abs(hnx) * lt;
      if (pen > 0.22) { pet.pose = 'wow'; pet.sym = 'sweat'; pet.symUntil = tNow + 350; }
      return { ...res, x: outX, y: outY, blocked: true, habitatBlocked: true };
    };

    const rawCx = nx;
    const rawCy = ny - m.rPet;
    if (pet.dragLockSide) {
      const res = evalLocked(pet.dragLockSide, rawCx, rawCy);
      if (res) return clampAgainstHabitatDrag(res);
    }

    const px = Number.isFinite(pet.x) ? pet.x : nx;
    const py = Number.isFinite(pet.y) ? pet.y : ny;
    let tx = nx, ty = ny, slipping = false;
    if (pet.dragElasticUntil && tNow < pet.dragElasticUntil) {
      if (hypot(nx - px, ny - py) <= 3) {
        pet.dragElasticUntil = 0;
      } else {
        tx = px + (nx - px) * 0.36;
        ty = py + (ny - py) * 0.36;
        slipping = true;
      }
    }

    const cx0 = px, cy0 = py - m.rPet;
    const cx1 = tx, cy1 = ty - m.rPet;
    if (!segmentTouchesRoundedBox(cx0, cy0, cx1, cy1, m)) {
      pet.dragPress = null;
      pet.jellyAngle = null;
      pet.jellyN = 1;
      pet.jellyT = 1;
      pet.jellyLean = 0;
      return clampAgainstHabitatDrag({ x: tx, y: ty, blocked: false, cornerSlip: slipping });
    }
    let hitFace = segmentHitComposerFace(cx0, cy0, cx1, cy1, m.leftWall, m.rightWall, m.topWall, m.botWall, m.hasUnderSpace);
    if (!hitFace) {
      // Corner-arc graze fallback: lock toward dominant radial axis
      const qx = clamp(cx1, m.coreL, m.coreR);
      const qy = clamp(cy1, m.coreT, m.coreB);
      const dx = cx1 - qx, dy = cy1 - qy;
      hitFace = abs(dx) >= abs(dy) ? (dx <= 0 ? 'left' : 'right') : (dy <= 0 ? 'top' : (m.hasUnderSpace ? 'bottom' : 'top'));
    }
    pet.dragElasticUntil = 0;
    pet.dragLockSide = hitFace;
    return clampAgainstHabitatDrag(evalLocked(hitFace, cx1, cy1) || { x: tx, y: ty, blocked: false });
  }

  /**
   * Spring / jelly recoil when releasing a pet that was squished against the composer wall or rounded corner.
   * Launches strictly along the exact outward surface normal (including 45° diagonal corners!)
   * and fires seamless damped oblique jelly oscillation along that exact normal!
   */
  function releaseCompressedDrag(pet, terrain, physics, now) {
    const press = pet?.dragPress;
    if (pet) {
      pet.dragLockSide = null;
      pet.dragPress = null;
      pet.dragElasticUntil = 0;
      pet.jellyAngle = null;
      pet.jellyN = 1;
      pet.jellyT = 1;
      pet.jellyLean = 0;
    }
    if (!press || !physics || !terrain?.composerRect || press.pen < 0.06) return false;
    const tNow = now || Date.now();
    const cr = terrain.composerRect;
    const sc = clamp(Number(pet.scale) || 1, 0.55, 1.15);
    const pen = clamp(press.pen, 0.06, 1);
    const side = press.side;
    const str = clamp(0.36 + 0.48 * pen, 0.36, 0.84);
    const dur = round(420 + 380 * pen);
    const cycles = +(2.4 + 2.2 * pen).toFixed(2);
    const extraBounces = pen >= 0.78 ? 3 : pen >= 0.42 ? 2 : 1;
    const normX = Number.isFinite(press.nx) ? press.nx : (side === 'left' ? -1 : side === 'right' ? 1 : 0);
    const normY = Number.isFinite(press.ny) ? press.ny : (side === 'top' ? -1 : side === 'bottom' ? 1 : 0);
    const angle = Number.isFinite(press.angle) ? press.angle : atan2(normY, normX);

    pet.jellySx = 1; pet.jellySy = 1; pet.jellySkew = 0; pet.rot = 0;
    pet.ledge = null; pet.wall = null; pet.inViewport = false;
    if ((side === 'left' || side === 'right') && abs(normY) < 0.45) {
      const chatBounds = resolveChatBounds(terrain);
      const minFitGap = round(48 * sc);
      const gap = side === 'left' ? cr.left - chatBounds.left : chatBounds.right - cr.right;
      if (gap < minFitGap) return startGapWedge(pet, side, cr, chatBounds, terrain, tNow);
    }

    const launchSpeed = round(125 + 145 * pen);
    pet.x += normX * 2; pet.y += normY * 2;
    pet.state = physics.STATES.TOSS_BALLISTIC;
    pet.vx = round(normX * launchSpeed + (abs(normX) < 0.35 ? clamp((pet.vx || 0) * 0.35, -130, 130) : 0));
    pet.vy = round(normY * launchSpeed + (abs(normY) < 0.35 ? -round(70 + 80 * pen) : 0));
    pet.recoilBounces = extraBounces; pet.recoilStrength = pen; pet.recoilSettle = 0;
    pet.jellyPop = { startAt: tNow, dur, axis: abs(normY) >= abs(normX) ? 'h' : 'v', dir: normX < 0 ? -1 : 1, strength: str, mode: 'recoil', angle, cycles };
    pet.pose = normY <= -0.5 ? 'happy' : 'wow'; pet.poseUntil = tNow + 780;
    pet.sym = 'spark'; pet.symUntil = tNow + 800;
    pet.stateChangedAt = tNow; pet.lastActivityAt = tNow;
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

  function startGapWedge(pet, side, cr, chatBounds, terrain, now) {
    if (!pet || !cr) return false;
    const sc = clamp(Number(pet.scale) || 1, 0.55, 1.15);
    const gap = side === 'left' ? max(4, cr.left - chatBounds.left) : max(4, chatBounds.right - cr.right);
    const seamX = side === 'left'
      ? clamp((chatBounds.left + cr.left) * 0.5, chatBounds.left + 6, cr.left - 6)
      : clamp((cr.right + chatBounds.right) * 0.5, cr.right + 6, chatBounds.right - 6);
    const wedgeY = clamp(pet.y, cr.top + 22, cr.bottom - 10);
    const comp = terrain?.composerLedge || null;

    pet.state = 'WEDGE_GAP';
    pet.ledge = null;
    pet.wall = null;
    pet.jump = null;
    pet.routeQueue = [];
    pet.stackedOn = null;
    pet.stackUntil = 0;
    pet.inViewport = false;
    pet.vx = 0;
    pet.vy = 0;
    pet.x = seamX;
    pet.y = wedgeY;
    pet.pose = 'worry';
    pet.poseUntil = now + 620;
    pet.sym = 'sweat';
    pet.symUntil = now + 620;
    pet.stateChangedAt = now;
    pet.lastActivityAt = now;
    pet.wedge = {
      startAt: now,
      dur: 540,
      side,
      seamX,
      wedgeY,
      squishX: clamp(gap / (46 * sc), 0.36, 0.56),
      targetLedge: comp,
    };
    return true;
  }

  /**
   * Option C Comedy Narrow-Gap Wedge Animation:
   * Squished skinny between composer & divider -> sweats & wiggles ~0.54s -> "boing!" pops up onto composer roof!
   */
  function stepGapWedge(pet, now, physics, terrain) {
    const w = pet?.wedge;
    if (!w) {
      pet.jellySx = 1; pet.jellySy = 1; pet.jellySkew = 0; pet.rot = 0;
      if (pet && physics) pet.state = physics.STATES.IDLE;
      return;
    }
    const t = clamp((now - w.startAt) / w.dur, 0, 1);
    if (t < 1) {
      const wiggle = sin(t * 28);
      pet.x = w.seamX + wiggle * 1.4;
      pet.y = w.wedgeY + sin(t * 22) * 2.4;
      pet.jellySx = w.squishX + 0.04 * abs(wiggle);
      pet.jellySy = 1.32 + 0.08 * sin(t * 24);
      pet.jellySkew = (w.side === 'left' ? 1 : -1) * 5 * wiggle;
      pet.rot = wiggle * 7;
      pet.pose = 'worry';
      pet.sym = 'sweat';
      return;
    }

    // Pop out ("啵！") straight up onto the composer roof with elastic spring overshoot + spark!
    pet.wedge = null;
    pet.jellySx = 1;
    pet.jellySy = 1;
    pet.jellySkew = 0;
    pet.rot = 0;
    pet.jellyPop = { startAt: now, dur: 380, axis: 'h', dir: -1, strength: 1.15 };
    pet.sym = 'spark';
    pet.symUntil = now + 820;

    const comp = terrain?.composerLedge || w.targetLedge;
    if (comp && physics) {
      const { lo, hi } = physics.ledgeBoundsX(comp, pet.scale);
      const tx = avoidHabitatX(w.side === 'left' ? min(hi, lo + 18) : max(lo, hi - 18), comp, terrain, pet.scale);
      const needApex = terrain?.habitatRect && w.side === 'right' ? max(38, round((comp.y - terrain.habitatRect.top) + 22)) : 0;
      physics.startJumpToLedge(pet, comp, tx, now, {
        durationMs: 360,
        minApex: needApex,
        onLandPose: 'happy',
        onLandSym: 'spark',
        onLandDur: 950,
      });
    } else if (physics) {
      pet.state = physics.STATES.IDLE;
    }
  }

  function avoidHabitatX(x, ledge, terrain, scale) {
    const hr = terrain?.habitatRect;
    if (!hr || !ledge || ledge.kind !== 'composer') return x;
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
      const comp = terrain.composerLedge;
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

  /**
   * Solid Physical Composer Keep-Out (Option C):
   * - Top impact -> lands cleanly on composer roof.
   * - Side impact / narrow-gap trap:
   *   - Wide gap (>= pet width + 12px, e.g. 106px in 2-col mode): flat-face jelly bonk + elastic bounce -> drops naturally to floor!
   *   - Narrow gap (< pet width + 12px, e.g. 16px in 3-col mode): comedy jelly wedge (sweat & wiggle ~0.54s) -> "boing!" pops up onto composer roof!
   */
  function popPetOntoComposer(pet, t, phy, now, chargeMs = 35) {
    const c = t?.composerLedge;
    if (!pet || !c || !phy?.startJumpToLedge) return false;
    const lx = avoidHabitatX(clamp(pet.x, c.x1 + 18, c.x2 - 18), c, t, clamp(Number(pet.scale) || 1, 0.55, 1.15));
    pet.recoilSettle = 1; pet.sym = 'bang'; pet.symUntil = now + 480; pet.popUpUntil = now + chargeMs + 340;
    return phy.startJumpToLedge(pet, c, lx, now, { durationMs: 320, chargeMs, minApex: 28, onLandPose: 'wow', onLandSym: 'spark', onLandDur: 720, recall: pet.recalled });
  }

  function enforceComposerKeepOut(pet, terrain, physics, now, prevX, prevY) {
    if (!pet || !terrain || !terrain.composerRect || !physics) return false;
    if (enforceHabitatObstacle(pet, terrain, physics, now, prevX, prevY)) return true;
    const S = physics.STATES, tNow = now || Date.now();
    if (pet.state === S.DRAG || pet.state === S.CLIMB_WALL || pet.state === 'WEDGE_GAP' || pet.state === 'SQUEEZE_DIVIDER' || (pet.popUpUntil || 0) > tNow || pet.jump?.wallKick) return false;
    const cr = terrain.composerRect;
    const sc = clamp(Number(pet.scale) || 1, 0.55, 1.15);
    const padX = round(14 * sc);
    const roofY = cr.top - 1;
    const chatBounds = resolveChatBounds(terrain);
    const minFitGap = round(48 * sc);
    const leftGap = cr.left - chatBounds.left;
    const rightGap = chatBounds.right - cr.right;

    // 1) Detect falling/flung pet entering a TOO-NARROW side gap right next to the composer (3-col 16px crack!)
    if ((pet.state === S.FALL_GLIDE || pet.state === S.TOSS_BALLISTIC) && pet.y >= cr.top + 14 && pet.y <= cr.bottom + 4) {
      if (leftGap < minFitGap && pet.x >= chatBounds.left - 4 && pet.x <= cr.left + 4) {
        return startGapWedge(pet, 'left', cr, chatBounds, terrain, tNow);
      }
      if (rightGap < minFitGap && pet.x >= cr.right - 4 && pet.x <= chatBounds.right + 4) {
        return startGapWedge(pet, 'right', cr, chatBounds, terrain, tNow);
      }
    }

    // 2) Check collision with solid composer box interior
    if (pet.x < cr.left - padX || pet.x > cr.right + padX || pet.y <= roofY) return false;

    const pX = Number.isFinite(prevX) ? prevX : pet.x;
    const pY = Number.isFinite(prevY) ? prevY : pet.y;
    const nearSideWall = pX <= cr.left + 8 || pX >= cr.right - 8 || abs(pet.x - cr.left) <= 36 || abs(pet.x - cr.right) <= 36;
    const fromAbove = (pY <= cr.top + 6 || !nearSideWall) && pet.x >= cr.left - 6 && pet.x <= cr.right + 6;

    // 2a) Arriving from above -> roof landing; inside re-appeared composer -> popcorn bounce!
    if (fromAbove) {
      const evMod = (typeof window !== 'undefined' && window.__agPrismMascotRoamEvents) || globalThis.__agPrismMascotRoamEvents;
      if (pet.recoilBounces > 0 && evMod?.handleRecoilBounce?.(pet, roofY, tNow)) return true;
      if ((pet.state === S.IDLE || pet.state === S.SLEEP_ON_LINE || pet.state === S.WALK_LEDGE) && pY > cr.top + 10 && popPetOntoComposer(pet, terrain, physics, tNow, 35)) return true;
      pet.y = roofY;
      if (pet.state === S.FALL_GLIDE || pet.state === S.TOSS_BALLISTIC) {
        if (terrain.composerLedge) physics.landPetOnLedge(pet, terrain.composerLedge, pet.x, tNow, { terrain });
        else { pet.vy = 0; pet.state = S.IDLE; }
      }
      return true;
    }

    // 2b) Horizontal side collision (flung/walked into left or right wall of composer!)
    const hitLeft = pX <= cr.left || abs(pet.x - cr.left) <= abs(pet.x - cr.right);
    const side = hitLeft ? 'left' : 'right';
    const gap = hitLeft ? leftGap : rightGap;

    if (gap < minFitGap) {
      // Narrow gap cannot fit pet -> Option C comedy jelly wedge -> pop up onto roof!
      return startGapWedge(pet, side, cr, chatBounds, terrain, tNow);
    }

    // Wide gap fits pet comfortably -> flat-face jelly bonk + elastic bounce -> drops naturally to floor!
    pet.x = hitLeft ? cr.left - padX - 1 : cr.right + padX + 1;
    pet.jellyPop = { startAt: tNow, dur: 340, axis: 'v', dir: hitLeft ? -1 : 1, strength: 1.05 };
    pet.sym = 'bang';
    pet.symUntil = tNow + 760;
    pet.pose = 'wow';
    pet.poseUntil = tNow + 760;

    if (pet.state === S.TOSS_BALLISTIC || pet.state === S.FALL_GLIDE || pet.state === S.JUMP_ARC) {
      const bounceSpeed = clamp(abs(pet.vx) * 0.52, 72, 210);
      const bounceVx = hitLeft ? -bounceSpeed : bounceSpeed;
      physics.startGentleFall(pet, tNow, { vx: bounceVx, vy: -90, pose: 'wow', sym: 'bang' });
    } else if (pet.ledge && pet.ledge.kind === 'floor') {
      // Walking on floor into composer side -> bounce back gently along floor!
      pet.state = S.IDLE;
      pet.vx = 0;
      pet.mirror = !hitLeft;
    } else {
      physics.startGentleFall(pet, tNow, { vx: hitLeft ? -85 : 85, vy: -75, pose: 'wow', sym: 'bang' });
    }
    return true;
  }

  function dismountRidersOf(holder, allPets, terrain, physics, now) {
    if (!holder || !Array.isArray(allPets) || !physics) return;
    for (let i = 0; i < allPets.length; i++) {
      const r = allPets[i];
      if (!r || r.stackedOn !== holder.id) continue;
      r.stackedOn = null;
      r.stackUntil = 0;
      if (holder.ledge && r.state !== physics.STATES.DRAG) {
        const { lo, hi } = physics.ledgeBoundsX(holder.ledge, r.scale);
        const side = r.x <= (lo + hi) * 0.5 ? 28 : -28;
        r.ledge = holder.ledge;
        r.inViewport = Boolean(holder.ledge.inViewport);
        r.x = clamp(holder.x + side, lo, hi);
        r.y = holder.ledge.y;
        r.state = physics.STATES.IDLE;
        syncPetScrollCoords(r, terrain);
      } else if (r.state !== physics.STATES.DRAG) {
        physics.startGentleFall(r, now, { vx: (random() - 0.5) * 60, vy: 22, pose: 'balance' });
      }
    }
  }

  /**
   * Strict non-overlap + cute stacking ("叠罗汉"):
   * - Passing pets (WALK_LEDGE / JUMP_ARC) may briefly pass through each other.
   * - Stationary pets (IDLE / SLEEP_ON_LINE) NEVER overlap bodies:
   *   1) Try nudging horizontally strictly within rendered text/box bounds;
   *   2) Otherwise stack cleanly ON TOP of the other pet's head (max stack height = 2);
   *   3) If already stacked 2-high, gently hop aside to prevent a 3-way pileup.
   */
  function resolvePetOverlapAndStacking(allPets, terrain, physics, now) {
    if (!Array.isArray(allPets) || allPets.length < 2 || !physics) return;
    const S = physics.STATES;
    const isStationary = (p) => p && (p.state === S.IDLE || p.state === S.SLEEP_ON_LINE);

    // 1) Keep active stacked riders seated cleanly on top of holder's head
    for (let i = 0; i < allPets.length; i++) {
      const rider = allPets[i];
      if (!rider || !rider.stackedOn) continue;
      const holder = allPets.find((p) => p && p.id === rider.stackedOn);
      if (!holder || !isStationary(holder) || !isStationary(rider) || holder.stackedOn) {
        rider.stackedOn = null;
        rider.stackUntil = 0;
        if (holder && holder.ledge && rider.state !== S.DRAG && rider.state !== S.JUMP_ARC) {
          rider.ledge = holder.ledge;
          rider.inViewport = Boolean(holder.ledge.inViewport);
          rider.y = holder.ledge.y;
          syncPetScrollCoords(rider, terrain);
        }
        continue;
      }
      if (rider.stackUntil && now >= rider.stackUntil && rider.ledge) {
        const minSep = round(22 * (holder.scale + rider.scale));
        const { lo, hi } = physics.ledgeBoundsX(rider.ledge, rider.scale);
        const freeX = holder.x + minSep <= hi ? holder.x + minSep : holder.x - minSep >= lo ? holder.x - minSep : null;
        if (freeX !== null) {
          rider.stackedOn = null;
          rider.stackUntil = 0;
          physics.startJumpToLedge(rider, rider.ledge, freeX, now, { durationMs: 260 });
          continue;
        }
        rider.stackUntil = now + 9000;
      }
      const headH = round(25 * clamp(holder.scale, 0.55, 1.15));
      rider.ledge = holder.ledge;
      rider.paneId = holder.paneId || holder.ledge?.paneId || 'chat';
      rider.inViewport = holder.inViewport;
      rider.targetScale = holder.targetScale;
      rider.scale = holder.scale;
      rider.x = holder.x;
      rider.y = holder.y - headH;
      if (holder.inViewport) {
        rider.scrollX = holder.scrollX;
        rider.scrollY = holder.scrollY - headH;
      }
    }

    // 2) Resolve any remaining overlap among unstacked stationary pets
    const hasRider = (id) => allPets.some((p) => p && p.stackedOn === id);
    for (let i = 0; i < allPets.length; i++) {
      const a = allPets[i];
      if (!isStationary(a) || a.stackedOn) continue;
      for (let j = i + 1; j < allPets.length; j++) {
        const b = allPets[j];
        if (!isStationary(b) || b.stackedOn) continue;
        if (abs(a.y - b.y) >= 18) continue;
        const minSep = round(22 * (a.scale + b.scale));
        if (abs(a.x - b.x) >= minSep) continue;

        const ledge = b.ledge || a.ledge;
        let nudged = false;
        if (ledge) {
          const { lo, hi } = physics.ledgeBoundsX(ledge, b.scale);
          const dir = b.x >= a.x ? 1 : -1;
          for (const cx of [a.x + dir * (minSep + 4), a.x - dir * (minSep + 4)]) {
            if (cx < lo || cx > hi) continue;
            if (ledge.kind === 'composer' && terrain?.habitatRect && cx > terrain.habitatRect.left - round(BODY_HALF_PX * b.scale) && cx < terrain.habitatRect.right + round(BODY_HALF_PX * b.scale)) continue;
            const blocked = allPets.some((o) => o !== b && isStationary(o) && !o.stackedOn && abs(o.y - b.y) < 18 && abs(o.x - cx) < minSep);
            if (!blocked) {
              b.x = cx;
              syncPetScrollCoords(b, terrain);
              nudged = true;
              break;
            }
          }
        }
        if (nudged) continue;

        if (!hasRider(a.id) && !a.stackedOn) {
          const headH = round(25 * clamp(a.scale, 0.55, 1.15));
          b.stackedOn = a.id;
          b.stackUntil = now + round(9000 + random() * 8000);
          b.ledge = a.ledge;
          b.paneId = a.paneId || a.ledge?.paneId || 'chat';
          b.inViewport = a.inViewport;
          b.targetScale = a.targetScale;
          b.scale = a.scale;
          b.x = a.x;
          b.y = a.y - headH;
          if (a.inViewport) {
            b.scrollX = a.scrollX;
            b.scrollY = a.scrollY - headH;
          }
          b.sqW = 1; b.sqH = -1; b.sqUntil = now + 110;
        } else if (terrain && terrain.composerLedge && b.ledge !== terrain.composerLedge) {
          physics.startGentleFall(b, now, { vx: (random() - 0.5) * 60, vy: 18, pose: 'balance' });
        }
      }
    }
  }

  return { syncPetScrollCoords, screenFromScrollCoords, clampDragOutsideComposer, releaseCompressedDrag, buildActorTransform, avoidHabitatX, enforceHabitatObstacle, startGapWedge, stepGapWedge, popPetOntoComposer, enforceComposerKeepOut, dismountRidersOf, resolvePetOverlapAndStacking };
});
