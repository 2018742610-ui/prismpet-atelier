// Ch30 View-Context Transitions, Ancestor Clip-Chain (Sticky/Nested Scroll Guard) & Pixel-Level Fade Mask Sync
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root && typeof root === 'object') root.__agPrismMascotRoamViewClip = api;
  if (typeof window !== 'undefined' && window && window !== root) window.__agPrismMascotRoamViewClip = api;
})(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  const { max, min, abs, round } = Math;
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const round1 = (v) => round(v * 10) / 10;

  const BASE_FOOT_Y = 78;
  const CANVAS_H = 84;
  const OVERVIEW_SEL = '[data-testid="overview-panel"]';
  const CONV_VIEW_SEL = '[data-testid="conversation-view"]';
  const COMPOSER_TIERS = [
    '[data-testid="agent-input-box"] .surface-composer-card',
    '.surface-composer-card',
    '[data-testid="agent-input-box"]',
  ];
  const TAKEOVER_SEL = '[data-testid="interaction-takeover-card"], .agy-takeover-frame, .agy-takeover-card';
  const SETTINGS_MODAL_SEL = '.settings-modal-container, .settings-modal-backdrop [role="dialog"]';
  const STICKY_HEADER_SEL = '[data-testid="step-plan"], [data-testid*="step-plan-header" i], [data-testid="worked-for-collapsible"]';

  let nextElToken = 1;
  const elTokens = typeof WeakMap === 'function' ? new WeakMap() : null;
  function tokenOf(el) {
    if (!el || !elTokens) return 0;
    let id = elTokens.get(el);
    if (!id) { id = nextElToken++; elTokens.set(el, id); }
    return id;
  }

  function safeRect(el) {
    try {
      if (!el || typeof el.getBoundingClientRect !== 'function') return null;
      const r = el.getBoundingClientRect();
      return r && Number.isFinite(r.width) && Number.isFinite(r.height) ? r : null;
    } catch { return null; }
  }

  function safeCs(el, win) {
    try {
      return el && win && typeof win.getComputedStyle === 'function' ? win.getComputedStyle(el) : null;
    } catch { return null; }
  }

  function isElVisible(el, win, minW = 20, minH = 12) {
    if (!el || el.hidden || el.isConnected === false) return false;
    const r = safeRect(el);
    if (!r || r.width < minW || r.height < minH) return false;
    const cs = safeCs(el, win);
    if (cs && (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) <= 0.05)) return false;
    return true;
  }

  function findVisibleSettingsModal(doc, win) {
    try {
      const el = doc?.querySelector?.(SETTINGS_MODAL_SEL);
      return isElVisible(el, win, 260, 200) ? el : null;
    } catch { return null; }
  }

  function findVisibleOverviewPanel(doc, win) {
    try {
      // If the middle chat conversation-view is visibly open alongside a right aux pane,
      // an overview-panel inside the right aux pane is Pane 2 ('aux'), NOT a fullscreen takeover!
      const conv = doc?.querySelector?.(CONV_VIEW_SEL);
      const chatVp = conv?.querySelector?.('[data-testid="autoscroll-viewport"]');
      if (isElVisible(conv, win, 180, 140) && isElVisible(chatVp, win, 140, 100)) {
        const list = doc?.querySelectorAll?.(OVERVIEW_SEL);
        if (!list) return null;
        const cvr = safeRect(conv);
        for (let i = 0; i < list.length; i++) {
          const ov = list[i];
          if (!isElVisible(ov, win, 220, 160)) continue;
          const ovr = safeRect(ov);
          // Only treat as fullscreen overview if it actually overlaps/covers the chat viewport horizontally!
          const overlapW = cvr && ovr ? min(cvr.right, ovr.right) - max(cvr.left, ovr.left) : 0;
          if (cvr && overlapW > cvr.width * 0.5) return ov;
        }
        return null;
      }
      const list = doc?.querySelectorAll?.(OVERVIEW_SEL);
      if (!list) return null;
      for (let i = 0; i < list.length; i++) {
        if (isElVisible(list[i], win, 220, 160)) return list[i];
      }
    } catch {}
    return null;
  }

  /**
   * Finds the truly active visible composer card (handling Overview floating pill, Home composer, and Chat composer).
   */
  function findActiveComposer(doc, win, overviewEl) {
    if (!doc) return null;
    const winH = max(240, Number(win?.innerHeight) || 800);
    const scope = overviewEl || doc;

    try {
      // If an inline ask_question / grill-me takeover card is open above/replacing the composer,
      // use its top rim as the safe composer roof so pets stay clickable/draggable above the options!
      if (!overviewEl) {
        const tkCards = Array.from(doc.querySelectorAll?.(TAKEOVER_SEL) || []);
        for (let i = 0; i < tkCards.length; i++) {
          const tk = tkCards[i];
          if (!isElVisible(tk, win, 140, 40) || tk.closest?.(OVERVIEW_SEL)) continue;
          return { el: tk, rect: safeRect(tk), inOverview: false, isTakeover: true };
        }
      }
      // Strictly prefer inner visible .surface-composer-card over outer [data-testid="agent-input-box"]
      // (On New Chat Home, agent-input-box wraps a 40px [本机][不关联项目] toolbar above .surface-composer-card!)
      for (let ti = 0; ti < COMPOSER_TIERS.length; ti++) {
        const cards = Array.from(scope.querySelectorAll?.(COMPOSER_TIERS[ti]) || []);
        for (let i = 0; i < cards.length; i++) {
          let el = cards[i];
          if (!isElVisible(el, win, 100, 24)) continue;
          if (!overviewEl && el.closest?.(OVERVIEW_SEL)) continue;
          if (ti === 2) {
            const inner = el.querySelector?.('.surface-composer-card');
            if (inner && isElVisible(inner, win, 100, 24)) el = inner;
          }
          return { el, rect: safeRect(el), inOverview: Boolean(overviewEl) };
        }
      }
    } catch {}

    // Fallback inside Overview Panel (图一): detect the bottom floating pill input box ("Ask anything")
    if (overviewEl) {
      try {
        const inputs = Array.from(overviewEl.querySelectorAll?.('[contenteditable="true"], textarea, input') || []);
        for (let i = inputs.length - 1; i >= 0; i--) {
          const inp = inputs[i];
          if (!isElVisible(inp, win, 60, 14)) continue;
          const ir = safeRect(inp);
          if (!ir || ir.top < winH * 0.52) continue;
          let box = inp;
          for (let step = 0; step < 4 && box.parentElement && box.parentElement !== overviewEl; step++) {
            const p = box.parentElement;
            const pr = safeRect(p);
            if (!pr || pr.width > 680 || pr.height > 170) break;
            if (pr.width >= 120 && pr.height >= 34) box = p;
          }
          const br = safeRect(box);
          if (br && br.width >= 110 && br.height >= 28 && br.top >= winH * 0.45) {
            return { el: box, rect: br, inOverview: true };
          }
        }
      } catch {}
    }

    return null;
  }

  /**
   * Classifies the current Antigravity workspace view:
   * - 'chat': active conversation with visible autoscroll-viewport
   * - 'composer-only': Overview/Quick Panel (图一) or Home with a visible composer but no active chat viewport
   * - 'hidden-view': Settings / Plugins / Automations / non-chat page with neither chat viewport nor composer
   */
  function detectViewContext(doc, win, terrain) {
    const pathname = String(win?.location?.pathname || '');
    const settingsEl = findVisibleSettingsModal(doc, win);
    if (settingsEl) {
      return {
        mode: 'page',
        convKey: `settings:${tokenOf(settingsEl)}`,
        pathname,
        hasVisibleVp: false,
        hasVisibleComposer: false,
        inOverview: false,
        inSettingsModal: true,
        composerWidth: 0,
      };
    }
    const overviewEl = findVisibleOverviewPanel(doc, win);
    let convEl = null;
    if (!overviewEl) {
      try {
        const c = doc?.querySelector?.(CONV_VIEW_SEL);
        if (isElVisible(c, win, 200, 160)) convEl = c;
      } catch {}
    }
    const liveVp = (terrain?.viewportEl && isElVisible(terrain.viewportEl, win, 180, 120))
      ? terrain.viewportEl
      : doc?.querySelector?.('[data-testid="autoscroll-viewport"]');
    const hasVisibleVp = Boolean(!overviewEl && liveVp && isElVisible(liveVp, win, 180, 120));
    const liveComp = findActiveComposer(doc, win, overviewEl);
    const compRect = liveComp?.rect || (terrain?.composerLedge?.anchorEl && isElVisible(terrain.composerLedge.anchorEl, win, 100, 24) ? safeRect(terrain.composerLedge.anchorEl) : null);
    const hasVisibleComposer = Boolean(compRect && compRect.width >= 100 && compRect.height >= 24);

    const mode = hasVisibleVp ? 'chat' : hasVisibleComposer ? 'composer-only' : 'page';
    const cid = convEl?.getAttribute?.('data-cascade-id') || '';
    const mainPaneEl = (terrain?.panes || []).find((p) => p && p.id === 'chat')?.el || null;
    const convKey = mode === 'chat'
      ? `chat:${pathname}:${cid}:${tokenOf(convEl || terrain?.viewportEl)}`
      : `${mode}:${pathname}:${tokenOf(overviewEl || liveComp?.el || terrain?.composerLedge?.anchorEl || mainPaneEl?.firstElementChild || mainPaneEl)}`;

    return {
      mode,
      convKey,
      pathname,
      hasVisibleVp,
      hasVisibleComposer,
      inOverview: Boolean(overviewEl),
      inSettingsModal: false,
      composerWidth: compRect ? round1(compRect.width) : 0,
    };
  }

  /**
   * Cleanly docks all pets onto the active composer roof (used on conversation/workspace switch,
   * returning from Settings/Plugins, or compactly stacking 2x2 on narrow Overview pills like 图一).
   */
  function dockPetsOnComposer(pets, terrain, physics, now, opts = {}) {
    if (!Array.isArray(pets) || !pets.length || !physics) return false;
    const comp = terrain?.composerLedge;
    if (!comp) return false;
    const isNarrowMode = Boolean(opts.composerOnly);
    const span = max(48, comp.x2 - comp.x1);
    const desiredScale = isNarrowMode && span < 360 ? clamp(round1(span / 310), 0.72, 0.92) : 1;
    const { lo, hi: rawHi } = physics.ledgeBoundsX(comp, desiredScale);
    const hi = terrain?.habitatRect ? max(lo, min(rawHi, terrain.habitatRect.left - round(16 * desiredScale))) : rawHi;
    const usable = max(0, hi - lo);
    const slotWidth = round(64 * desiredScale);
    const maxSingleRow = max(1, Math.floor(usable / max(36, slotWidth)));
    const needStack = pets.length > maxSingleRow;
    const cols = needStack ? max(1, Math.ceil(pets.length / 2)) : pets.length;
    const headH = round(25 * desiredScale);

    for (let i = 0; i < pets.length; i++) {
      const p = pets[i];
      p.routeQueue = []; p.jump = null; p.wall = null;
      p.imagePhoto = null; p.imageSwim = null; p.imagePeek = null; p.inImageFrameId = null; p.wantImageSwim = null; p.swimBubblesUntil = 0; p.photoFlashUntil = 0;
      p.inViewport = false;
      p.offscreenAt = 0;
      p.deepFadeAt = 0;
      p.clipEvacAt = 0;
      p.viewDocked = isNarrowMode;
      p.ledge = comp;
      p.state = physics.STATES.IDLE;
      p.targetScale = desiredScale;
      p.scale = desiredScale;
      p.vx = 0;
      p.vy = 0;
      p.rot = 0;
      p.lastActivityAt = now;
      p.stateChangedAt = now;

      if (needStack) {
        const colIdx = Math.floor(i / 2);
        const rowIdx = i % 2;
        const frac = cols === 1 ? 0.5 : colIdx / (cols - 1);
        const colX = clamp(lo + frac * usable, lo, hi);
        if (rowIdx === 0) {
          p.stackedOn = null;
          p.stackUntil = 0;
          p.x = colX;
          p.y = comp.y;
        } else {
          const holder = pets[i - 1];
          p.stackedOn = holder.id;
          p.stackUntil = isNarrowMode ? 0 : now + 12000;
          p.x = holder.x;
          p.y = holder.y - headH;
        }
      } else {
        p.stackedOn = null;
        p.stackUntil = 0;
        if (isNarrowMode) {
          const frac = pets.length === 1 ? 0.5 : (i + 0.5) / pets.length;
          p.x = clamp(lo + frac * usable, lo, hi);
        } else {
          const gap = pets.length > 1 ? min(round(48 * desiredScale), Math.floor(usable / (pets.length - 1))) : 48;
          p.x = clamp(hi - (pets.length - 1 - i) * gap, lo, hi);
        }
        p.y = comp.y;
      }

      if (opts.greet) {
        p.pose = 'gaze';
        p.poseUntil = now + 950;
        p.sym = i === 0 ? 'spark' : null;
        p.symUntil = i === 0 ? now + 950 : 0;
        p.sqW = 1; p.sqH = -1; p.sqUntil = now + 130;
      }
      p.nextDecisionAt = isNarrowMode ? now + 60000 : now + 4200 + i * 2400;
    }
    return true;
  }

  /**
   * Parses a CSS linear-gradient mask-image string to estimate top/bottom vertical fade band heights in pixels.
   */
  function parseVerticalMaskFade(maskImage, boxHeight) {
    const out = { fadeTopPx: 0, fadeBottomPx: 0 };
    if (!maskImage || maskImage === 'none' || !maskImage.includes('gradient')) return out;
    const low = maskImage.toLowerCase();
    // Skip horizontal-only gradients (90deg / to right / to left)
    if (/(?:90deg|270deg|to\s+right|to\s+left)/.test(low)) return out;
    const h = max(1, Number(boxHeight) || 100);
    const hasTransparentStart = /gradient\(\s*(?:[^,]*,\s*)?(?:transparent|rgba?\([^)]*,\s*0(?:\.0+)?\s*\))/.test(low) ||
      /(?:transparent|rgba?\([^)]*,\s*0(?:\.0+)?\s*\))\s*0(?:%|px)/.test(low);
    const hasTransparentEnd = /(?:transparent|rgba?\([^)]*,\s*0(?:\.0+)?\s*\))\s*(?:100%|calc\(100%|\))/.test(low);

    if (hasTransparentStart) {
      const mPx = low.match(/(?:rgb|black|#[0-9a-f]{3,6})[^,]*?\s+(\d+(?:\.\d+)?)px/);
      const mPct = low.match(/(?:rgb|black|#[0-9a-f]{3,6})[^,]*?\s+(\d+(?:\.\d+)?)%/);
      if (mPx) out.fadeTopPx = clamp(parseFloat(mPx[1]), 12, min(80, h * 0.45));
      else if (mPct) out.fadeTopPx = clamp((parseFloat(mPct[1]) / 100) * h, 12, min(80, h * 0.45));
      else out.fadeTopPx = clamp(h * 0.2, 18, 44);
    }
    if (hasTransparentEnd) {
      const mCalc = low.match(/calc\(100%\s*-\s*(\d+(?:\.\d+)?)px\)/);
      const mPctEnd = low.match(/(\d+(?:\.\d+)?)%\s*,\s*(?:transparent|rgba?\([^)]*,\s*0(?:\.0+)?\s*\))/);
      if (mCalc) out.fadeBottomPx = clamp(parseFloat(mCalc[1]), 12, min(80, h * 0.45));
      else if (mPctEnd) out.fadeBottomPx = clamp(((100 - parseFloat(mPctEnd[1])) / 100) * h, 12, min(80, h * 0.45));
      else out.fadeBottomPx = clamp(h * 0.24, 22, 48);
    }
    return out;
  }

  /**
   * Walks up from anchorEl to viewportEl collecting all nested clipping/scrolling/masking ancestors.
   */
  function collectClipAncestors(anchorEl, viewportEl, win) {
    const ancestors = [];
    let nestedScrollEl = null;
    if (!anchorEl || !viewportEl) return { ancestors, nestedScrollEl };
    let cur = anchorEl.parentElement;
    let depth = 0;
    while (cur && cur !== viewportEl && cur.tagName !== 'BODY' && depth < 36) {
      depth++;
      const cs = safeCs(cur, win);
      if (cs) {
        const ovY = cs.overflowY || '';
        const ovX = cs.overflowX || '';
        const rawClipsY = ovY === 'auto' || ovY === 'scroll' || ovY === 'hidden' || ovY === 'clip';
        const clipsX = ovX === 'auto' || ovX === 'scroll' || ovX === 'hidden' || ovX === 'clip';
        const rawScrollY = ovY === 'auto' || ovY === 'scroll';
        const mi = cs.maskImage || cs.webkitMaskImage || '';
        const hasMask = Boolean(mi && mi !== 'none' && !String(cur.className || '').includes('shimmer'));
        const op = Number(cs.opacity);
        const hasOpacity = Number.isFinite(op) && op < 0.99;
        const isBleedBox = String(cur.className || '').includes('bleed-contain');
        const cr = safeRect(cur);
        const sh = Number(cur.scrollHeight) || 0;
        const ch = Number(cur.clientHeight) || (cr ? cr.height : 0);
        // Ignore single-line .truncate / flex-row horizontal clips (< 48px tall) so they never clip a pet's headroom!
        const clipsY = Boolean(isBleedBox || (rawClipsY && cr && cr.height >= 48 && (rawScrollY || sh > ch + 4)));
        const scrollableY = Boolean(clipsY && (rawScrollY || isBleedBox));

        if (clipsY || clipsX || hasMask || hasOpacity || isBleedBox) {
          ancestors.push({ el: cur, clipsY, clipsX, scrollableY, hasMask, isBleedBox });
          if ((scrollableY || isBleedBox) && sh > ch + 4 && !nestedScrollEl) {
            nestedScrollEl = cur;
          }
        }
      }
      cur = cur.parentElement;
    }
    return { ancestors, nestedScrollEl };
  }

  /**
   * Collects sticky/pinned headers inside or overlapping the top of autoscroll-viewport
   * (such as the stationary "整体流程完成情况" step-plan checklist header).
   */
  function collectStickyOccluders(doc, win, viewportEl, vpRect) {
    const occluders = [];
    if (!doc || !viewportEl || !vpRect) return occluders;
    const scope = viewportEl.closest?.(CONV_VIEW_SEL) || viewportEl;
    const seen = new Set();

    const consider = (el) => {
      if (!el || seen.has(el) || el.closest?.('.ag-roam-stage, .ag-roam-scroll-layer')) return;
      seen.add(el);
      const cs = safeCs(el, win);
      if (!cs || cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) <= 0.05) return;
      const isSticky = cs.position === 'sticky' || cs.position === 'fixed';
      const isStepPlan = Boolean(el.matches?.(STICKY_HEADER_SEL));
      if (!isSticky && !isStepPlan) return;
      // Only treat as top occluder if it is actually sticky/fixed (non-sticky step headers already clip via nestedScrollEl)
      if (!isSticky) return;
      const r = safeRect(el);
      if (!r || r.width < 100 || r.height < 16) return;
      if (r.bottom <= vpRect.top + 2 || r.top >= vpRect.bottom - 40) return;
      if (r.right <= vpRect.left + 10 || r.left >= vpRect.right - 10) return;
      occluders.push({ el, left: round1(r.left), top: round1(r.top), right: round1(r.right), bottom: round1(r.bottom) });
    };

    try {
      const explicit = scope.querySelectorAll?.(STICKY_HEADER_SEL) || [];
      for (let i = 0; i < explicit.length; i++) consider(explicit[i]);
      const stickyEls = scope.querySelectorAll?.('.sticky, [style*="sticky"]') || [];
      for (let i = 0; i < stickyEls.length; i++) consider(stickyEls[i]);
    } catch {}
    return occluders;
  }

  /**
   * Computes the live effective clip rectangle, fade band heights, and ancestor opacity for any ledge.
   */
  function computeEffectiveClipInfo(ledge, terrain, win) {
    const vp = ledge?.paneScrollRect || terrain?.vpRect;
    if (!ledge || !ledge.inViewport || !vp) return null;
    let left = vp.left;
    let top = vp.top;
    let right = vp.right;
    let bottom = vp.bottom;
    let fadeTopPx = 14;
    let fadeBottomPx = 16;
    let ancestorOpacity = 1;

    // 1) Intersect with all nested clipping/scrolling/masking ancestors
    const ancestors = Array.isArray(ledge.clipAncestors) ? ledge.clipAncestors : [];
    for (let i = 0; i < ancestors.length; i++) {
      const a = ancestors[i];
      if (!a || !a.el || a.el.isConnected === false) continue;
      const r = safeRect(a.el);
      if (!r || r.width < 10 || r.height < 8) continue;
      const cs = safeCs(a.el, win);
      if (cs) {
        const op = Number(cs.opacity);
        if (Number.isFinite(op) && op < 1) ancestorOpacity *= clamp(op, 0, 1);
      }

      const mi = cs ? (cs.maskImage || cs.webkitMaskImage || '') : '';
      const hasMask = Boolean(mi && mi !== 'none');
      const sh = Number(a.el.scrollHeight) || 0;
      const ch = Number(a.el.clientHeight) || r.height;
      const st = Number(a.el.scrollTop) || 0;
      const overflowsY = sh > ch + 4;
      const parsed = hasMask ? parseVerticalMaskFade(mi, r.height) : null;
      const hasTopMask = Boolean(parsed && parsed.fadeTopPx > 0);
      const hasBotMask = Boolean(parsed && parsed.fadeBottomPx > 0);

      // Only enforce a hard clip wall on edges that ACTUALLY clip/scroll or carry a CSS fade mask!
      // Non-overflowing overflow-y:auto wrappers (e.g. step-plan wrapper with sh === ch, st === 0)
      // must NEVER decapitate pets standing on the top border or trigger false evacuation drops.
      if (a.clipsY || a.scrollableY || a.isBleedBox) {
        const activeTopClip = hasTopMask || (overflowsY && st > 1) || r.top > ledge.y + 2;
        const activeBotClip = hasBotMask || (overflowsY && (sh - ch - st > 2)) || r.bottom < ledge.y - 2;
        if (activeTopClip && r.top > top) {
          top = r.top;
          fadeTopPx = 0;
        }
        if (activeBotClip && r.bottom < bottom) {
          bottom = r.bottom;
          fadeBottomPx = 0;
        }
      }
      if (a.clipsX) {
        if (r.left > left) left = r.left;
        if (r.right < right) right = r.right;
      }

      // Parse explicit CSS mask-image fade bands
      if (parsed) {
        if (parsed.fadeTopPx > 0 && abs(r.top - top) <= 4) fadeTopPx = max(fadeTopPx, parsed.fadeTopPx);
        if (parsed.fadeBottomPx > 0 && abs(r.bottom - bottom) <= 4) fadeBottomPx = max(fadeBottomPx, parsed.fadeBottomPx);
      }

      // Detect overflowing nested scrollable containers (e.g., Antigravity's detailed tool-call feed in 图二)
      if ((a.scrollableY || a.isBleedBox) && overflowsY) {
        if (st > 2 && abs(r.top - top) <= 4) {
          fadeTopPx = max(fadeTopPx, round1(34 * min(1, st / 20)));
        }
        const remBottom = sh - ch - st;
        if (remBottom > 2 && abs(r.bottom - bottom) <= 4) {
          fadeBottomPx = max(fadeBottomPx, round1(44 * min(1, remBottom / 20)));
        }
      }
    }

    // Also include anchorEl's own opacity if faded
    if (ledge.anchorEl) {
      const acs = safeCs(ledge.anchorEl, win);
      const aop = acs ? Number(acs.opacity) : 1;
      if (Number.isFinite(aop) && aop < 1) ancestorOpacity *= clamp(aop, 0, 1);
    }

    // 2) Exclude any sticky/pinned header overlapping the top of this ledge
    const occluders = Array.isArray(terrain.stickyOccluders) ? terrain.stickyOccluders : [];
    for (let i = 0; i < occluders.length; i++) {
      const occ = occluders[i];
      if (!occ || (occ.el && ledge.anchorEl && occ.el.contains?.(ledge.anchorEl))) continue;
      if (occ.right <= ledge.x1 || occ.left >= ledge.x2) continue;
      if (occ.bottom > top && occ.bottom < bottom - 8) {
        top = occ.bottom;
        fadeTopPx = max(fadeTopPx, 10);
      }
    }

    if (bottom <= top) {
      return { left, top, right, bottom: top, fadeTopPx: 0, fadeBottomPx: 0, ancestorOpacity: 0, collapsed: true };
    }
    return {
      left: round1(left),
      top: round1(top),
      right: round1(right),
      bottom: round1(bottom),
      fadeTopPx: round1(fadeTopPx),
      fadeBottomPx: round1(fadeBottomPx),
      ancestorOpacity: round1(ancestorOpacity * 100) / 100,
      collapsed: false,
    };
  }

  /**
   * Computes pixel-level vertical alpha at a screen Y coordinate within clipInfo.
   */
  function sampleAlphaAtY(screenY, clip) {
    if (!clip || clip.collapsed) return 0;
    if (screenY <= clip.top || screenY >= clip.bottom) return 0;
    let a = clip.ancestorOpacity ?? 1;
    if (clip.fadeTopPx > 0 && screenY < clip.top + clip.fadeTopPx) {
      a *= clamp((screenY - clip.top) / clip.fadeTopPx, 0, 1);
    }
    if (clip.fadeBottomPx > 0 && screenY > clip.bottom - clip.fadeBottomPx) {
      a *= clamp((clip.bottom - screenY) / clip.fadeBottomPx, 0, 1);
    }
    return clamp(a, 0, 1);
  }

  /**
   * Computes exact local CSS clip-path (hard boundary against sticky/nested scroll headers)
   * AND pixel-level vertical mask-image (smooth fade-gradient harmony like 图二).
   */
  function computePetClipAndFade(pet, clip, hopOffsetY = 0) {
    if (!pet || !clip) {
      return { clipPath: '', maskImage: '', footAlpha: 1, clippedOut: false, nearTopClip: false, nearBottomClip: false };
    }
    if (clip.collapsed) {
      return { clipPath: 'inset(100% 0 0 0)', maskImage: '', footAlpha: 0, clippedOut: true, nearTopClip: true, nearBottomClip: false };
    }
    const sc = max(0.45, Number(pet.scale) || 1);
    const footScreenY = pet.y + hopOffsetY;
    const screenAtLocal = (ly) => footScreenY - (BASE_FOOT_Y - ly) * sc;

    // Exact local inset pixels for hard boundary clipping (0 frames of bleed over sticky headers!)
    const rawTopLocal = BASE_FOOT_Y - (footScreenY - clip.top) / sc;
    const topInset = clamp(round1(rawTopLocal), 0, CANVAS_H);
    const rawBotLocal = BASE_FOOT_Y + (clip.bottom - footScreenY) / sc;
    const bottomInset = clamp(round1(CANVAS_H - rawBotLocal), 0, CANVAS_H);

    const clipPath = (topInset > 0.5 || bottomInset > 0.5)
      ? `inset(${topInset}px 0px ${bottomInset}px 0px)`
      : '';

    const a30 = sampleAlphaAtY(screenAtLocal(30), clip);
    const a48 = sampleAlphaAtY(screenAtLocal(48), clip);
    const a64 = sampleAlphaAtY(screenAtLocal(64), clip);
    const a78 = sampleAlphaAtY(screenAtLocal(78), clip);
    const a84 = sampleAlphaAtY(screenAtLocal(84), clip);

    const isFaded = a30 < 0.99 || a48 < 0.99 || a64 < 0.99 || a78 < 0.99;
    let maskImage = '';
    if (isFaded) {
      const f = (v) => v.toFixed(2);
      maskImage = `linear-gradient(to bottom, rgba(0,0,0,${f(a30)}) 36%, rgba(0,0,0,${f(a48)}) 57%, rgba(0,0,0,${f(a64)}) 76%, rgba(0,0,0,${f(a78)}) 93%, rgba(0,0,0,${f(a84)}) 100%)`;
    }

    const nearTopClip = footScreenY <= clip.top + 16 * sc;
    const nearBottomClip = footScreenY >= clip.bottom + 6;
    const clippedOut = topInset >= 76 || bottomInset >= 40 || (a48 <= 0.04 && a78 <= 0.04);

    return {
      clipPath,
      maskImage,
      footAlpha: a78,
      clippedOut,
      nearTopClip,
      nearBottomClip,
    };
  }

  function applyPetClipVisuals(node, fx) {
    if (!node || !node.wrap || !node.wrap.style) return;
    const nextClip = fx ? fx.clipPath || '' : '';
    const nextMask = fx ? fx.maskImage || '' : '';
    if (node.lastClip !== nextClip) {
      node.lastClip = nextClip;
      node.wrap.style.clipPath = nextClip;
    }
    if (node.lastMask !== nextMask) {
      node.lastMask = nextMask;
      node.wrap.style.maskImage = nextMask;
      node.wrap.style.webkitMaskImage = nextMask;
    }
  }

  /**
   * Auto-evacuates a pet that is being pushed under a sticky header / nested scroll top clip ("总流程完成情况")
   * or sitting in a deeply faded edge zone (alpha < 0.25), hopping gracefully to a clear visible ledge.
   */
  function maybeEvacuateClippedPet(pet, fx, terrain, physics, now) {
    if (!pet || !fx || !terrain || !physics) return false;
    const S = physics.STATES;
    if (pet.recalled || pet.viewDocked || pet.stackedOn) return false;
    if (pet.state !== S.IDLE && pet.state !== S.SLEEP_ON_LINE) return false;

    const needClipEvac = Boolean(fx.nearTopClip || fx.nearBottomClip || fx.clippedOut);
    const needFadeEvac = !needClipEvac && fx.footAlpha < 0.25;

    if (!needClipEvac && !needFadeEvac) {
      pet.clipEvacAt = 0;
      pet.deepFadeAt = 0;
      return false;
    }

    if (needClipEvac) {
      if (!pet.clipEvacAt) { pet.clipEvacAt = now; return false; }
      if (now - pet.clipEvacAt < 140) return false;
    } else {
      if (!pet.deepFadeAt) { pet.deepFadeAt = now; return false; }
      if (now - pet.deepFadeAt < 420) return false;
    }

    pet.clipEvacAt = 0;
    pet.deepFadeAt = 0;
    pet.routeQueue = [];

    // Pick a clear, non-nested visible ledge in the SAME pane within MAX_SINGLE_HOP_DX, or drop gently
    const vp = terrain.vpRect;
    const curPane = pet.ledge?.paneId || pet.paneId || 'chat';
    const maxDx = Number(physics.MAX_SINGLE_HOP_DX) || 135;
    const hGap = (l) => (pet.x < l.x1 ? l.x1 - pet.x : pet.x > l.x2 ? pet.x - l.x2 : 0);
    const safeCandidates = (terrain.textLedges || []).filter((l) =>
      l && l !== pet.ledge && !l.nestedScrollEl && (l.paneId || 'chat') === curPane &&
      (!vp || curPane !== 'chat' || (l.y >= vp.top + 48 && l.y <= vp.bottom - 28)) &&
      abs(l.y - pet.y) <= 150 && hGap(l) <= maxDx
    );
    const compOk = curPane === 'chat' && terrain.composerLedge && hGap(terrain.composerLedge) <= maxDx;
    const target = safeCandidates.length
      ? safeCandidates.reduce((best, cur) => (abs(cur.y - pet.y) < abs(best.y - pet.y) ? cur : best), safeCandidates[0])
      : (compOk ? terrain.composerLedge : null);

    const tx = target ? physics.pickRestX(target, pet.x, target.scale || 1, maxDx) : 0;
    if (target && abs(tx - pet.x) <= maxDx + 10) {
      physics.startJumpToLedge(pet, target, tx, now, {
        durationMs: 320,
        onLandPose: needClipEvac ? 'wow' : 'idle',
        onLandSym: needClipEvac ? 'sweat' : null,
        onLandDur: needClipEvac ? 750 : 0,
      });
    } else {
      physics.startGentleFall(pet, now, { vx: 0, vy: 28, pose: 'balance', sym: 'sweat' });
    }
    return true;
  }

  /**
   * Watches any nested inner scroll containers (e.g., detailed tool-call logs below sticky steps)
   * currently hosting pets, invoking onScroll immediately on scroll frames for 0-lag clipping & tracking.
   */
  function createNestedScrollWatcher(onScroll) {
    const active = new Map();
    function sync(pets) {
      const want = new Set();
      if (Array.isArray(pets)) {
        for (let i = 0; i < pets.length; i++) {
          const el = pets[i]?.ledge?.nestedScrollEl;
          if (el && el.isConnected !== false && typeof el.addEventListener === 'function') want.add(el);
        }
      }
      for (const [el, cleanup] of active) {
        if (!want.has(el)) { cleanup(); active.delete(el); }
      }
      for (const el of want) {
        if (active.has(el)) continue;
        const handler = () => { try { onScroll(el); } catch {} };
        el.addEventListener('scroll', handler, { passive: true });
        active.set(el, () => { try { el.removeEventListener('scroll', handler); } catch {} });
      }
    }
    function dispose() {
      for (const [, cleanup] of active) cleanup();
      active.clear();
    }
    return { sync, dispose };
  }

  /**
   * Pure-physics conversation switch (chat -> chat or New Empty Chat):
   * - Pets in Left Sidebar ('sidebar') or Right Aux Pane ('aux') stay 100% undisturbed!
   * - Pets on the composer roof or bottom floor stay right where they are.
   * - Pets on old chat text lines keep their exact screen (x, y): if a new chat text line sits right
   *   under their feet they re-anchor seamlessly; otherwise they fall straight down under gravity (vx = 0)!
   */
  function handleConversationSwitch(pets, terrain, physics, now) {
    if (!Array.isArray(pets) || !pets.length || !physics || !terrain) return false;
    const S = physics.STATES;
    const chatLedges = (terrain.ledges || []).filter((l) => l && (l.paneId || 'chat') === 'chat');
    for (let i = 0; i < pets.length; i++) {
      const p = pets[i];
      if (!p || p.state === S.DRAG || p.state === 'WEDGE_GAP' || p.state === 'SQUEEZE_DIVIDER') continue;
      p.viewDocked = false;
      const paneId = p.ledge?.paneId || p.paneId || 'chat';
      const paneStillLive = !Array.isArray(terrain.panes) || !terrain.panes.length || terrain.panes.some((pn) => pn && pn.id === paneId);
      if ((paneId === 'sidebar' || paneId === 'aux') && paneStillLive) continue;
      if (p.ledge?.kind === 'composer' && terrain.composerLedge) {
        p.ledge = terrain.composerLedge;
        p.x = physics.clampOnLedge(terrain.composerLedge, p.x, p.scale);
        p.y = terrain.composerLedge.y;
        continue;
      }
      if (p.ledge?.kind === 'floor' && terrain.floorLedge) {
        p.ledge = terrain.floorLedge;
        continue;
      }
      if ((p.state === S.JUMP_ARC || p.state === S.RECALL_COMPOSER) && p.jump?.targetLedge?.inViewport && p.jump.targetLedge.anchorEl?.isConnected === false) {
        p.jump = null; p.routeQueue = []; p.ledge = null; p.inViewport = false;
        physics.startGentleFall(p, now, { vx: 0, vy: 24, pose: 'balance' });
        continue;
      }
      if (p.state === S.JUMP_ARC || p.state === S.RECALL_COMPOSER || p.state === S.FALL_GLIDE || p.state === S.TOSS_BALLISTIC) continue;
      p.routeQueue = []; p.stackedOn = null; p.stackUntil = 0;
      p.imagePhoto = null; p.imageSwim = null; p.imagePeek = null; p.inImageFrameId = null; p.wantImageSwim = null; p.swimBubblesUntil = 0; p.photoFlashUntil = 0;
      let support = null, bestDy = Infinity;
      for (let j = 0; j < chatLedges.length; j++) {
        const l = chatLedges[j];
        if (!l || l.kind === 'floor') continue;
        const dy = abs(l.y - p.y);
        if (dy > 10 || dy >= bestDy) continue;
        const { lo, hi } = physics.ledgeBoundsX(l, l.scale || p.scale);
        if (p.x >= lo - 6 && p.x <= hi + 6) { bestDy = dy; support = l; }
      }
      if (support) {
        p.ledge = support; p.paneId = 'chat'; p.y = support.y;
        p.x = physics.clampOnLedge(support, p.x, support.scale || p.scale);
        p.inViewport = Boolean(support.inViewport);
        if (p.inViewport) {
          const sh = support.paneScrollEl || terrain.viewportEl;
          const sr = support.paneScrollRect || terrain.vpRect;
          if (sh && sr) { p.scrollX = p.x - sr.left + (Number(sh.scrollLeft) || 0); p.scrollY = p.y - sr.top + (Number(sh.scrollTop) || 0); }
        }
      } else {
        p.ledge = null; p.inViewport = false;
        physics.startGentleFall(p, now, { vx: 0, vy: 24, pose: 'balance' });
      }
    }
    return true;
  }

  function applyViewTransition(prevCtx, nextCtx, pets, terrain, physics, stageEl, scrollLayerEl, now) {
    if (!nextCtx) return { hidden: false, changed: false };
    // Never hide pets on in-app pages (Automations / Plugins / Powertools / Settings); only fullscreen lightboxes occlude!
    if (stageEl && scrollLayerEl) {
      stageEl.removeAttribute('data-view-hidden');
      scrollLayerEl.removeAttribute('data-view-hidden');
    }

    const modeChanged = !prevCtx || prevCtx.mode !== nextCtx.mode;
    const convChanged = Boolean(prevCtx && prevCtx.convKey !== nextCtx.convKey);
    const isNarrowOverview = nextCtx.mode === 'composer-only' && (nextCtx.inOverview || (nextCtx.composerWidth > 0 && nextCtx.composerWidth < 460));
    const wasNarrowOverview = Boolean(prevCtx && prevCtx.mode === 'composer-only' && (prevCtx.inOverview || (prevCtx.composerWidth > 0 && prevCtx.composerWidth < 460)));

    if (isNarrowOverview || (modeChanged && wasNarrowOverview)) {
      dockPetsOnComposer(pets, terrain, physics, now, {
        composerOnly: nextCtx.mode === 'composer-only',
        greet: Boolean(prevCtx),
      });
      return { hidden: false, changed: true };
    }
    if (convChanged || (prevCtx && modeChanged)) {
      handleConversationSwitch(pets, terrain, physics, now);
      return { hidden: false, changed: true };
    }
    return { hidden: false, changed: false };
  }

  return {
    OVERVIEW_SEL,
    findVisibleSettingsModal,
    findVisibleOverviewPanel,
    findActiveComposer,
    detectViewContext,
    dockPetsOnComposer,
    handleConversationSwitch,
    parseVerticalMaskFade,
    collectClipAncestors,
    collectStickyOccluders,
    computeEffectiveClipInfo,
    sampleAlphaAtY,
    computePetClipAndFade,
    applyPetClipVisuals,
    maybeEvacuateClippedPet,
    createNestedScrollWatcher,
    applyViewTransition,
  };
});
