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
  const CONV_VIEW_SEL = '[data-testid="conversation-view"]';
  const TAKEOVER_SEL = '[data-testid="interaction-takeover-card"], .agy-takeover-frame, .agy-takeover-card';
  const COMP_SKIP_SEL = '.monaco-editor, .xterm, [role="dialog"]';
  const STICKY_HEADER_SEL = '[data-testid="step-plan"], [data-testid*="step-plan-header" i], [data-testid="worked-for-collapsible"]';
  const stMod = () => (typeof window !== 'undefined' && window.__agPrismMascotRoamStyles) || globalThis.__agPrismMascotRoamStyles;
  const safeRect = (el) => stMod()?.safeRect?.(el) ?? null;
  const safeCs = (el, w) => stMod()?.safeCs?.(el, w) ?? null;
  const isElVisible = (el, w, mw = 20, mh = 12) => Boolean(stMod()?.isElVisible?.(el, w, mw, mh));
  const findVisibleSettingsModal = (d, w) => stMod()?.findVisibleSettingsModal?.(d, w) ?? null;
  const OVERVIEW_SEL = '[data-testid="overview-panel"]';

  let nextElToken = 1;
  const elTokens = typeof WeakMap === 'function' ? new WeakMap() : null;
  function tokenOf(el) {
    if (!el || !elTokens) return 0;
    let id = elTokens.get(el);
    if (!id) { id = nextElToken++; elTokens.set(el, id); }
    return id;
  }

  function findVisibleOverviewPanel(doc, win) {
    try {
      const list = doc?.querySelectorAll?.(OVERVIEW_SEL);
      if (!list?.length) return null;
      const conv = doc?.querySelector?.(CONV_VIEW_SEL);
      const hasChat = isElVisible(conv, win, 180, 140) && isElVisible(conv?.querySelector?.('[data-testid="autoscroll-viewport"]'), win, 140, 100);
      const cvr = hasChat ? safeRect(conv) : null;
      for (let i = 0; i < list.length; i++) {
        const ov = list[i];
        if (!isElVisible(ov, win, 220, 160)) continue;
        if (!cvr) return ov;
        const ovr = safeRect(ov);
        if (ovr && min(cvr.right, ovr.right) - max(cvr.left, ovr.left) > cvr.width * 0.5) return ov;
      }
    } catch {}
    return null;
  }

  function findAllVisibleComposers(doc, win, overviewEl) {
    const out = [];
    if (!doc) return out;
    const winH = max(240, Number(win?.innerHeight) || 800), scope = overviewEl || doc;
    const add = (el, rect, extra) => {
      if (!el || !rect || rect.width < 100 || rect.height < 24) return;
      for (let i = 0; i < out.length; i++) {
        const o = out[i];
        if (o.el === el || o.el.contains?.(el) || el.contains?.(o.el)) {
          if (el.contains?.(o.el)) return;
          out[i] = { el, rect, ...extra }; return;
        }
        const ox = max(0, min(o.rect.right, rect.right) - max(o.rect.left, rect.left));
        const oy = max(0, min(o.rect.bottom, rect.bottom) - max(o.rect.top, rect.top));
        if (ox * oy > 0.6 * min(o.rect.width * o.rect.height, rect.width * rect.height)) return;
      }
      out.push({ el, rect, ...extra });
    };
    const sm = stMod(), tiers = [sm?.SEL?.COMP_CARD || '.surface-composer-card', sm?.SEL?.COMP_ALT || '[data-testid="agent-input-box"]'];
    const hasVisBox = (el) => (sm?.hasVisBox ? sm.hasVisBox(el, win, 6) : false);
    try {
      if (!overviewEl) {
        for (const tk of (doc.querySelectorAll?.(TAKEOVER_SEL) || [])) {
          if (isElVisible(tk, win, 140, 40) && !tk.closest?.(OVERVIEW_SEL)) add(tk, safeRect(tk), { inOverview: false, isTakeover: true });
        }
      }
      for (let ti = 0; ti < tiers.length; ti++) {
        for (let el of (scope.querySelectorAll?.(tiers[ti]) || [])) {
          if (!isElVisible(el, win, 100, 24) || (!overviewEl && el.closest?.(OVERVIEW_SEL))) continue;
          if (ti === 1) { const inner = el.querySelector?.('.surface-composer-card, .agy-composer'); if (inner && isElVisible(inner, win, 100, 24)) el = inner; }
          add(el, safeRect(el), { inOverview: Boolean(overviewEl) });
        }
      }
      const edSel = overviewEl ? '[contenteditable="true"], textarea, input' : '[contenteditable="true"], textarea';
      const eds = Array.from(scope.querySelectorAll?.(edSel) || []);
      for (let i = eds.length - 1; i >= 0; i--) {
        const inp = eds[i];
        if (!inp || (!overviewEl && (inp.closest?.(COMP_SKIP_SEL) || inp.closest?.(OVERVIEW_SEL)))) continue;
        if (out.some((o) => o.el === inp || o.el.contains?.(inp))) continue;
        const ir = isElVisible(inp, win, 60, 14) ? safeRect(inp) : null;
        if (!ir || ir.top < winH * 0.48) continue;
        let box = inp, best = null;
        for (let s = 0; s < 5 && box.parentElement && box.parentElement !== scope && box.parentElement.tagName !== 'BODY'; s++) {
          const p = box.parentElement, pr = safeRect(p);
          if (!pr || pr.width > (overviewEl ? 680 : 960) || pr.height > (overviewEl ? 170 : 260) || pr.top < winH * 0.40) break;
          if (pr.width >= 120 && pr.height >= 34) {
            box = p;
            if (hasVisBox(p)) best = p;
          }
        }
        const pick = best || (overviewEl ? box : null), br = pick ? safeRect(pick) : null;
        if (br && br.width >= (overviewEl ? 110 : 160) && br.height >= (overviewEl ? 28 : 42) && br.top >= winH * 0.42) {
          add(pick, br, { inOverview: Boolean(overviewEl) });
          if (overviewEl) break;
        }
      }
    } catch {}
    return out;
  }

  function findActiveComposer(doc, win, overviewEl) {
    return findAllVisibleComposers(doc, win, overviewEl)[0] || null;
  }

  /**
   * Classifies the current Antigravity workspace view:
   * - 'chat': active conversation with visible autoscroll-viewport
   * - 'composer-only': Overview/Quick Panel (图一) or Home with a visible composer but no active chat viewport
   * - 'hidden-view': Settings / Plugins / Automations / non-chat page with neither chat viewport nor composer
   */
  function detectViewContext(doc, win, t, opts) {
    const pathname = String(win?.location?.pathname || ''), sEl = opts && 'settingsEl' in opts ? opts.settingsEl : findVisibleSettingsModal(doc, win);
    if (sEl) return { mode: 'page', convKey: `settings:${tokenOf(sEl)}`, pathname, hasVisibleVp: false, hasVisibleComposer: false, inOverview: false, inSettingsModal: true, composerWidth: 0 };
    const ov = findVisibleOverviewPanel(doc, win);
    let cEl = null;
    if (!ov) { try { const c = doc?.querySelector?.(CONV_VIEW_SEL); if (isElVisible(c, win, 200, 160)) cEl = c; } catch {} }
    const lVp = t?.viewportEl && isElVisible(t.viewportEl, win, 180, 120) ? t.viewportEl : doc?.querySelector?.('[data-testid="autoscroll-viewport"]');
    const hasVisibleVp = Boolean(!ov && lVp && isElVisible(lVp, win, 180, 120));
    const lCp = opts?.composers ? (opts.composers[0] || null) : findActiveComposer(doc, win, ov);
    const cR = lCp?.rect || (t?.composerLedge?.anchorEl && isElVisible(t.composerLedge.anchorEl, win, 100, 24) ? safeRect(t.composerLedge.anchorEl) : null);
    const hasVisibleComposer = Boolean(cR && cR.width >= 100 && cR.height >= 24);
    const mode = hasVisibleVp ? 'chat' : hasVisibleComposer ? 'composer-only' : 'page';
    const cid = cEl?.getAttribute?.('data-cascade-id') || '', mp = (t?.panes || []).find((p) => p?.id === 'chat')?.el || null;
    const convKey = mode === 'chat' ? `chat:${pathname}:${cid}:${tokenOf(cEl || t?.viewportEl)}` : `${mode}:${pathname}:${tokenOf(ov || lCp?.el || t?.composerLedge?.anchorEl || mp?.firstElementChild || mp)}`;
    return { mode, convKey, pathname, hasVisibleVp, hasVisibleComposer, inOverview: Boolean(ov), inSettingsModal: false, composerWidth: cR ? round1(cR.width) : 0 };
  }

  /**
   * Cleanly docks all pets onto the active composer roof (used on conversation/workspace switch,
   * returning from Settings/Plugins, or compactly stacking 2x2 on narrow Overview pills like 图一).
   */
  function dockPetsOnComposer(pets, t, phy, now, opts = {}) {
    const comp = t?.composerLedge;
    if (!Array.isArray(pets) || !pets.length || !phy || !comp) return false;
    const nar = Boolean(opts.composerOnly), sp = max(48, comp.x2 - comp.x1);
    const sc = nar && sp < 360 ? clamp(round1(sp / 310), 0.72, 0.92) : 1;
    const { lo, hi: rHi } = phy.ledgeBoundsX(comp, sc);
    const hi = t?.habitatRect ? max(lo, min(rHi, t.habitatRect.left - round(16 * sc))) : rHi, use = max(0, hi - lo);
    const needSt = pets.length > max(1, Math.floor(use / max(36, round(64 * sc)))), cols = needSt ? max(1, Math.ceil(pets.length / 2)) : pets.length, hh = round(25 * sc);
    for (let i = 0; i < pets.length; i++) {
      const p = pets[i];
      Object.assign(p, { routeQueue: [], jump: null, wall: null, imagePhoto: null, imageSwim: null, imagePeek: null, inImageFrameId: null, wantImageSwim: null, swimBubblesUntil: 0, photoFlashUntil: 0, inViewport: false, offscreenAt: 0, deepFadeAt: 0, clipEvacAt: 0, viewDocked: nar, ledge: comp, state: phy.STATES.IDLE, targetScale: sc, scale: sc, vx: 0, vy: 0, rot: 0, lastActivityAt: now, stateChangedAt: now });
      if (needSt) {
        const cx = clamp(lo + (cols === 1 ? 0.5 : Math.floor(i / 2) / (cols - 1)) * use, lo, hi);
        if (i % 2 === 0) { p.stackedOn = null; p.stackUntil = 0; p.x = cx; p.y = comp.y; }
        else { const h = pets[i - 1]; p.stackedOn = h.id; p.stackUntil = nar ? 0 : now + 12000; p.x = h.x; p.y = h.y - hh; }
      } else {
        p.stackedOn = null; p.stackUntil = 0;
        const g = pets.length > 1 ? min(round(48 * sc), Math.floor(use / (pets.length - 1))) : 48;
        p.x = nar ? clamp(lo + (pets.length === 1 ? 0.5 : (i + 0.5) / pets.length) * use, lo, hi) : clamp(hi - (pets.length - 1 - i) * g, lo, hi);
        p.y = comp.y;
      }
      if (opts.greet) Object.assign(p, { pose: 'gaze', poseUntil: now + 950, sym: i === 0 ? 'spark' : null, symUntil: i === 0 ? now + 950 : 0, sqW: 1, sqH: -1, sqUntil: now + 130 });
      p.nextDecisionAt = nar ? now + 60000 : now + 4200 + i * 2400;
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
    if (/(?:90deg|270deg|to\s+right|to\s+left)/.test(low)) return out;
    const h = max(1, Number(boxHeight) || 100), cap = min(80, h * 0.45);
    const t0 = /gradient\(\s*(?:[^,]*,\s*)?(?:transparent|rgba?\([^)]*,\s*0(?:\.0+)?\s*\))|(?:transparent|rgba?\([^)]*,\s*0(?:\.0+)?\s*\))\s*0(?:%|px)/.test(low);
    const t1 = /(?:transparent|rgba?\([^)]*,\s*0(?:\.0+)?\s*\))\s*(?:100%|calc\(100%|\))/.test(low);
    if (t0) {
      const mp = low.match(/(?:rgb|black|#[0-9a-f]{3,6})[^,]*?\s+(\d+(?:\.\d+)?)(px|%)/);
      out.fadeTopPx = mp ? clamp(mp[2] === 'px' ? parseFloat(mp[1]) : (parseFloat(mp[1]) / 100) * h, 12, cap) : clamp(h * 0.2, 18, 44);
    }
    if (t1) {
      const mc = low.match(/calc\(100%\s*-\s*(\d+(?:\.\d+)?)px\)/), mp = low.match(/(\d+(?:\.\d+)?)%\s*,\s*(?:transparent|rgba?\([^)]*,\s*0(?:\.0+)?\s*\))/);
      out.fadeBottomPx = mc ? clamp(parseFloat(mc[1]), 12, cap) : mp ? clamp(((100 - parseFloat(mp[1])) / 100) * h, 12, cap) : clamp(h * 0.24, 22, 48);
    }
    return out;
  }

  const EMPTY_CHAIN = Object.freeze({ ancestors: Object.freeze([]), nestedScrollEl: null, collapsed: false });
  const NO_CLIP = Object.freeze({ clipPath: '', maskImage: '', footAlpha: 1, clippedOut: false, nearTopClip: false, nearBottomClip: false });
  const DEAD_CLIP_FX = Object.freeze({ clipPath: 'inset(100% 0 0 0)', maskImage: '', footAlpha: 0, clippedOut: true, nearTopClip: true, nearBottomClip: false });

  /**
   * O(V) tree-memoized ancestor clip-chain collector (calls getComputedStyle/getBoundingClientRect
   * at most once per unique DOM node across an entire scan pass, propagating collapsed subtrees in O(1)).
   */
  function collectClipAncestors(el, viewportEl, win, cache) {
    const startParent = el?.parentElement;
    if (!el || !viewportEl || !startParent) return EMPTY_CHAIN;
    const sm = stMod(), isClip = sm.isClipOv;
    const walk = (node, depth) => {
      if (!node || node === viewportEl || node.tagName === 'BODY' || depth >= 36) return EMPTY_CHAIN;
      if (cache?.has(node)) return cache.get(node);
      const parentChain = walk(node.parentElement, depth + 1);
      const cs = safeCs(node, win);
      let result = parentChain;
      if (cs) {
        const overflowY = cs.overflowY || '', overflowX = cs.overflowX || '';
        const isScrollY = overflowY === 'auto' || overflowY === 'scroll';
        const className = String(node.className || '');
        const maskImg = cs.maskImage || cs.webkitMaskImage || '';
        const hasMask = Boolean(maskImg && maskImg !== 'none' && !className.includes('shimmer'));
        const opacity = Number(cs.opacity), hasOpacity = Number.isFinite(opacity) && opacity < 0.99;
        const isBleedBox = className.includes('bleed-contain');
        const isHidden = Boolean(sm?.isHidCs?.(cs));
        const clipsY = Boolean(isBleedBox || isClip(overflowY)), clipsX = isClip(overflowX);
        const scrollableY = Boolean(clipsY && (isScrollY || isBleedBox));
        if (clipsY || clipsX || hasMask || hasOpacity || isBleedBox || isHidden) {
          const rect = safeRect(node);
          const scrollH = Number(node.scrollHeight) || 0, clientH = Number(node.clientHeight) || (rect ? rect.height : 0);
          const collapsed = Boolean(parentChain.collapsed || isHidden || (rect && ((clipsY && rect.height < 6) || (clipsX && rect.width < 6))));
          const nestedScrollEl = (scrollableY || isBleedBox) && rect && rect.height >= 48 && scrollH > clientH + 4 ? node : parentChain.nestedScrollEl;
          result = { ancestors: [{ el: node, clipsY, clipsX, scrollableY, hasMask, isBleedBox }, ...parentChain.ancestors], nestedScrollEl, collapsed };
        }
      }
      if (cache) cache.set(node, result);
      return result;
    };
    return walk(startParent, 0);
  }

  /**
   * Collects sticky/pinned headers inside or overlapping the top of autoscroll-viewport
   * (such as the stationary "整体流程完成情况" step-plan checklist header).
   */
  function collectStickyOccluders(doc, win, viewportEl, vpRect) {
    const out = [];
    if (!doc || !viewportEl || !vpRect) return out;
    const scope = viewportEl.closest?.(CONV_VIEW_SEL) || viewportEl, seen = new Set();
    const consider = (el) => {
      if (!el || seen.has(el) || el.closest?.('.ag-roam-stage, .ag-roam-scroll-layer')) return;
      seen.add(el);
      const cs = safeCs(el, win);
      if (!cs || cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) <= 0.05 || (cs.position !== 'sticky' && cs.position !== 'fixed')) return;
      const r = safeRect(el);
      if (!r || r.width < 100 || r.height < 16 || r.bottom <= vpRect.top + 2 || r.top >= vpRect.bottom - 40 || r.right <= vpRect.left + 10 || r.left >= vpRect.right - 10) return;
      out.push({ el, left: round1(r.left), top: round1(r.top), right: round1(r.right), bottom: round1(r.bottom) });
    };
    try { for (const el of (scope.querySelectorAll?.(`${STICKY_HEADER_SEL}, .sticky, [style*="sticky"]`) || [])) consider(el); } catch {}
    return out;
  }

  function computeEffectiveClipInfo(ledge, terrain, win) {
    const vp = ledge?.paneScrollRect || terrain?.vpRect;
    if (!ledge || !ledge.inViewport || !vp) return null;
    let clipL = vp.left, clipT = vp.top, clipR = vp.right, clipB = vp.bottom;
    let fadeTopPx = 14, fadeBottomPx = 16, ancestorOpacity = 1;
    const collapsedBox = () => ({ left: clipL, top: clipT, right: clipR, bottom: clipT, fadeTopPx: 0, fadeBottomPx: 0, ancestorOpacity: 0, collapsed: true });
    for (const anc of (ledge.clipAncestors || [])) {
      if (!anc?.el || anc.el.isConnected === false) continue;
      const cs = safeCs(anc.el, win), op = cs ? Number(cs.opacity) : 1;
      if (stMod()?.isHidCs?.(cs)) return collapsedBox();
      const rect = safeRect(anc.el);
      if (!rect) continue;
      if ((anc.clipsY && rect.height < 6) || (anc.clipsX && rect.width < 6)) return collapsedBox();
      if (rect.width < 10 || rect.height < 8) continue;
      if (Number.isFinite(op) && op < 1) ancestorOpacity *= clamp(op, 0, 1);
      const maskImg = cs ? (cs.maskImage || cs.webkitMaskImage || '') : '';
      const scrollH = Number(anc.el.scrollHeight) || 0, clientH = Number(anc.el.clientHeight) || rect.height, scrollTop = Number(anc.el.scrollTop) || 0;
      const overflowsY = scrollH > clientH + 4;
      const parsedMask = maskImg && maskImg !== 'none' ? parseVerticalMaskFade(maskImg, rect.height) : null;
      if (anc.clipsY || anc.scrollableY || anc.isBleedBox) {
        if ((parsedMask?.fadeTopPx > 0 || (overflowsY && scrollTop > 1) || rect.top > ledge.y + 2) && rect.top > clipT) { clipT = rect.top; fadeTopPx = 0; }
        if ((parsedMask?.fadeBottomPx > 0 || (overflowsY && scrollH - clientH - scrollTop > 2) || rect.bottom < ledge.y - 2) && rect.bottom < clipB) { clipB = rect.bottom; fadeBottomPx = 0; }
      }
      if (anc.clipsX) { if (rect.left > clipL) clipL = rect.left; if (rect.right < clipR) clipR = rect.right; }
      if (parsedMask) {
        if (parsedMask.fadeTopPx > 0 && abs(rect.top - clipT) <= 4) fadeTopPx = max(fadeTopPx, parsedMask.fadeTopPx);
        if (parsedMask.fadeBottomPx > 0 && abs(rect.bottom - clipB) <= 4) fadeBottomPx = max(fadeBottomPx, parsedMask.fadeBottomPx);
      }
      if ((anc.scrollableY || anc.isBleedBox) && overflowsY) {
        if (scrollTop > 2 && abs(rect.top - clipT) <= 4) fadeTopPx = max(fadeTopPx, round1(34 * min(1, scrollTop / 20)));
        const remaining = scrollH - clientH - scrollTop;
        if (remaining > 2 && abs(rect.bottom - clipB) <= 4) fadeBottomPx = max(fadeBottomPx, round1(44 * min(1, remaining / 20)));
      }
    }
    if (ledge.anchorEl) {
      const ancCs = safeCs(ledge.anchorEl, win);
      if (stMod()?.isHidCs?.(ancCs)) return collapsedBox();
      const ancOp = Number(ancCs?.opacity);
      if (Number.isFinite(ancOp) && ancOp < 1) ancestorOpacity *= clamp(ancOp, 0, 1);
    }
    for (const occ of (terrain.stickyOccluders || [])) {
      if (!occ || (occ.el && ledge.anchorEl && occ.el.contains?.(ledge.anchorEl)) || occ.right <= ledge.x1 || occ.left >= ledge.x2) continue;
      if (occ.bottom > clipT && occ.bottom < clipB - 8) { clipT = occ.bottom; fadeTopPx = max(fadeTopPx, 10); }
    }
    if (clipB <= clipT || clipR <= clipL || (Number.isFinite(ledge.x1) && Number.isFinite(ledge.x2) && (ledge.x2 <= clipL + 4 || ledge.x1 >= clipR - 4))) return collapsedBox();
    return { left: round1(clipL), top: round1(clipT), right: round1(clipR), bottom: round1(clipB), fadeTopPx: round1(fadeTopPx), fadeBottomPx: round1(fadeBottomPx), ancestorOpacity: round1(ancestorOpacity * 100) / 100, collapsed: false };
  }

  /**
   * Computes pixel-level vertical alpha at a screen Y coordinate within clipInfo.
   */
  function sampleAlphaAtY(y, c) {
    if (!c || c.collapsed || y <= c.top || y >= c.bottom) return 0;
    let a = c.ancestorOpacity ?? 1;
    if (c.fadeTopPx > 0 && y < c.top + c.fadeTopPx) a *= clamp((y - c.top) / c.fadeTopPx, 0, 1);
    if (c.fadeBottomPx > 0 && y > c.bottom - c.fadeBottomPx) a *= clamp((c.bottom - y) / c.fadeBottomPx, 0, 1);
    return clamp(a, 0, 1);
  }

  /**
   * Computes exact local CSS clip-path (hard boundary against sticky/nested scroll headers)
   * AND pixel-level vertical mask-image (smooth fade-gradient harmony like 图二).
   */
  function computePetClipAndFade(pet, clip, hopOffsetY = 0) {
    if (!pet || !clip) return NO_CLIP;
    if (clip.collapsed) return DEAD_CLIP_FX;
    const sc = max(0.45, Number(pet.scale) || 1), fy = pet.y + hopOffsetY;
    const ti = clamp(round1(BASE_FOOT_Y - (fy - clip.top) / sc), 0, CANVAS_H);
    const bi = clamp(round1(CANVAS_H - (BASE_FOOT_Y + (clip.bottom - fy) / sc)), 0, CANVAS_H);
    const a0 = sampleAlphaAtY(fy - (BASE_FOOT_Y - 30) * sc, clip), a1 = sampleAlphaAtY(fy - (BASE_FOOT_Y - 48) * sc, clip);
    const a2 = sampleAlphaAtY(fy - (BASE_FOOT_Y - 64) * sc, clip), a3 = sampleAlphaAtY(fy, clip), a4 = sampleAlphaAtY(fy + (CANVAS_H - BASE_FOOT_Y) * sc, clip);
    const nearT = fy <= clip.top + 16 * sc, nearB = fy >= clip.bottom + 6;
    if (ti <= 0.5 && bi <= 0.5 && a0 >= 0.99 && a1 >= 0.99 && a2 >= 0.99 && a3 >= 0.99 && !nearT && !nearB) return NO_CLIP;
    const maskImage = (a0 < 0.99 || a1 < 0.99 || a2 < 0.99 || a3 < 0.99)
      ? `linear-gradient(to bottom, rgba(0,0,0,${a0.toFixed(2)}) 36%, rgba(0,0,0,${a1.toFixed(2)}) 57%, rgba(0,0,0,${a2.toFixed(2)}) 76%, rgba(0,0,0,${a3.toFixed(2)}) 93%, rgba(0,0,0,${a4.toFixed(2)}) 100%)` : '';
    return { clipPath: (ti > 0.5 || bi > 0.5) ? `inset(${ti}px 0px ${bi}px 0px)` : '', maskImage, footAlpha: a3, clippedOut: ti >= 76 || bi >= 40 || (a1 <= 0.04 && a3 <= 0.04), nearTopClip: nearT, nearBottomClip: nearB };
  }

  function applyPetClipVisuals(node, fx) {
    const s = node?.wrap?.style;
    if (!s) return;
    const c = fx?.clipPath || '', m = fx?.maskImage || '';
    if (node.lastClip !== c) { node.lastClip = c; s.clipPath = c; }
    if (node.lastMask !== m) { node.lastMask = m; s.maskImage = s.webkitMaskImage = m; }
  }

  function maybeEvacuateClippedPet(pet, fx, terrain, physics, now) {
    if (!pet || !fx || !terrain || !physics) return false;
    const S = physics.STATES;
    if (pet.recalled || pet.viewDocked || pet.stackedOn || (pet.state !== S.IDLE && pet.state !== S.SLEEP_ON_LINE)) return false;
    const needC = Boolean(fx.nearTopClip || fx.nearBottomClip || fx.clippedOut), needF = !needC && fx.footAlpha < 0.25;
    if (!needC && !needF) { pet.clipEvacAt = pet.deepFadeAt = 0; return false; }
    if (needC) { if (!pet.clipEvacAt) { pet.clipEvacAt = now; return false; } if (now - pet.clipEvacAt < 140) return false; }
    else { if (!pet.deepFadeAt) { pet.deepFadeAt = now; return false; } if (now - pet.deepFadeAt < 420) return false; }
    pet.clipEvacAt = pet.deepFadeAt = 0; pet.routeQueue = [];
    const vp = terrain.vpRect, curP = pet.ledge?.paneId || pet.paneId || 'chat', maxDx = Number(physics.MAX_SINGLE_HOP_DX) || 135, sm = stMod();
    const cands = (terrain.textLedges || []).filter((l) => l && l !== pet.ledge && !l.nestedScrollEl && (l.paneId || 'chat') === curP && (!vp || curP !== 'chat' || (l.y >= vp.top + 48 && l.y <= vp.bottom - 28)) && abs(l.y - pet.y) <= 150 && sm.hGap(pet.x, l) <= maxDx);
    const pComp = sm.paneComp(terrain, curP);
    const tgt = cands.length ? cands.reduce((b, c) => (abs(c.y - pet.y) < abs(b.y - pet.y) ? c : b), cands[0]) : (pComp && sm.hGap(pet.x, pComp) <= maxDx ? pComp : null);
    const tx = tgt ? physics.pickRestX(tgt, pet.x, tgt.scale || 1, maxDx) : 0;
    if (tgt && abs(tx - pet.x) <= maxDx + 10) physics.startJumpToLedge(pet, tgt, tx, now, { durationMs: 320, onLandPose: needC ? 'wow' : 'idle', onLandSym: needC ? 'sweat' : null, onLandDur: needC ? 750 : 0 });
    else physics.startGentleFall(pet, now, { vx: 0, vy: 28, pose: 'balance', sym: 'sweat' });
    return true;
  }

  function createNestedScrollWatcher(onScroll) {
    const active = new Map();
    const sync = (pets) => {
      let hasAny = false;
      const list = pets || [];
      for (let i = 0; i < list.length; i++) {
        const el = list[i]?.ledge?.nestedScrollEl;
        if (el && el.isConnected !== false && typeof el.addEventListener === 'function') { hasAny = true; break; }
      }
      if (!hasAny) {
        if (active.size) { for (const [, fn] of active) fn(); active.clear(); }
        return;
      }
      const want = new Set();
      for (let i = 0; i < list.length; i++) { const el = list[i]?.ledge?.nestedScrollEl; if (el && el.isConnected !== false && typeof el.addEventListener === 'function') want.add(el); }
      for (const [el, fn] of active) if (!want.has(el)) { fn(); active.delete(el); }
      for (const el of want) {
        if (active.has(el)) continue;
        const h = () => { try { onScroll(el); } catch {} };
        el.addEventListener('scroll', h, { passive: true });
        active.set(el, () => { try { el.removeEventListener('scroll', h); } catch {} });
      }
    };
    return { sync, dispose() { for (const [, fn] of active) fn(); active.clear(); } };
  }

  function handleConversationSwitch(pets, terrain, physics, now, opts) {
    if (!Array.isArray(pets) || !pets.length || !physics || !terrain) return false;
    const S = physics.STATES, cr = terrain.composerRect, comp = terrain.composerLedge, st = stMod();
    const sm = st?.mod?.('__agPrismMascotRoamStack'), resAnc = st?.mod?.('__agPrismMascotTerrain')?.resolveAnchorPosition;
    const isSet = Boolean(terrain.inSettingsModal || opts?.prevSettings), cov = (x, y) => Boolean(st?.setCov?.(x, y, terrain));
    const drop = (p) => { p.ledge = null; p.inViewport = false; if (physics.dropWithRiders) physics.dropWithRiders(p, pets, now); else physics.startGentleFall(p, now, { vx: 0, vy: 24, pose: 'balance' }); };
    const syncSc = (p, l) => { const sh = l.paneScrollEl || terrain.viewportEl, sr = l.paneScrollRect || terrain.vpRect; if (p.inViewport && sh && sr) { p.scrollX = p.x - sr.left + (Number(sh.scrollLeft) || 0); p.scrollY = p.y - sr.top + (Number(sh.scrollTop) || 0); } };
    let popIdx = 0;
    for (const p of pets) {
      if (!p || p.stackedOn || p.state === S.DRAG || p.state === 'WEDGE_GAP' || p.state === 'SQUEEZE_DIVIDER') continue;
      p.viewDocked = false;
      const paneId = p.ledge?.paneId || p.paneId || 'chat';
      if (p.state === S.CLIMB_WALL) {
        const lw = physics.liveWall?.(p.wall, p.y, terrain);
        if (!lw) physics.startGentleFall(p, now, { vx: 0, vy: 28, pose: 'balance' }); else p.wall = lw;
        continue;
      }
      if ((p.state === S.JUMP_ARC || p.state === S.RECALL_COMPOSER) && p.jump?.targetLedge?.inViewport && p.jump.targetLedge.anchorEl?.isConnected === false) { p.jump = null; p.routeQueue = []; drop(p); continue; }
      if (p.state === S.JUMP_ARC || p.state === S.RECALL_COMPOSER || p.state === S.FALL_GLIDE || p.state === S.TOSS_BALLISTIC) continue;
      if (isSet && (p.imagePhoto || p.imageSwim)) { if (cov(p.x, p.y)) { st?.clearMediaFields?.(p); drop(p); } continue; }
      if ((paneId === 'sidebar' || paneId === 'aux') && !terrain.inSettingsModal && (!terrain.panes?.length || terrain.panes.some((pn) => pn?.id === paneId))) continue;
      const onSet = p.ledge?.paneId === 'settings' || p.ledge?.id === 'settings-roof';
      if (cov(p.x, p.y) && !onSet && p.ledge?.kind !== 'floor') { p.routeQueue = []; st?.clearMediaFields?.(p); drop(p); continue; }
      if (p.ledge?.kind === 'composer') {
        const cMatch = (terrain.ledges || []).find((l) => l && l.kind === 'composer' && p.x >= l.x1 - 6 && p.x <= l.x2 + 6) || (comp && p.x >= comp.x1 - 6 && p.x <= comp.x2 + 6 ? comp : null);
        if (cMatch) { p.ledge = cMatch; p.x = physics.clampOnLedge(cMatch, p.x, p.scale); p.y = cMatch.y; continue; }
      }
      if (p.ledge?.kind === 'floor' && terrain.floorLedge) {
        const boxes = Array.isArray(terrain.composerBoxes) && terrain.composerBoxes.length ? terrain.composerBoxes : (comp && cr ? [{ rect: cr, ledge: comp }] : []);
        const hitB = boxes.find((b) => b?.rect && b.ledge && p.x >= b.rect.left - 14 && p.x <= b.rect.right + 14 && p.y > b.rect.top + 6);
        if (hitB && sm?.popPetOntoComposer?.(p, terrain, physics, now, 40 + popIdx++ * 55, hitB.ledge)) continue;
        p.ledge = terrain.floorLedge; continue;
      }
      if (isSet && p.ledge?.kind === 'imageFloor') {
        const fr = (terrain.imageFrames || []).find((f) => f && (f.id === p.ledge.imageFrameId || (p.ledge.anchorEl && f.el === p.ledge.anchorEl)));
        if (fr?.floorLedge) { p.ledge = fr.floorLedge; p.y = fr.floorLedge.y; p.x = physics.clampOnLedge(fr.floorLedge, p.x, p.scale); syncSc(p, fr.floorLedge); continue; }
        if (p.ledge.anchorEl && resAnc?.(p.ledge, true)?.connected) continue;
      }
      p.routeQueue = []; if (!isSet) st?.clearMediaFields?.(p);
      const sup = physics.findLiveSupportLedge?.(p, terrain, paneId);
      if (sup && sup.kind !== 'floor') {
        p.ledge = sup; p.paneId = sup.paneId || paneId; p.y = sup.y; p.x = physics.clampOnLedge(sup, p.x, sup.scale || p.scale); p.inViewport = Boolean(sup.inViewport); syncSc(p, sup); continue;
      }
      const res = isSet && p.ledge && !onSet && p.ledge.anchorEl && resAnc ? resAnc(p.ledge, true) : null;
      if (res?.connected && res.x2 - res.x1 >= 18 && p.x >= res.x1 - 4 && p.x <= res.x2 + 4) { p.y = p.ledge.y = res.y; p.ledge.x1 = res.x1; p.ledge.x2 = res.x2; syncSc(p, p.ledge); continue; }
      st?.clearMediaFields?.(p); drop(p);
    }
    for (const p of pets) {
      if (!p || !p.stackedOn || p.state === S.DRAG) continue;
      const h = pets.find((x) => x && x.id === p.stackedOn);
      if (h && h.ledge && !h.stackedOn && (h.state === S.IDLE || h.state === S.SLEEP_ON_LINE) && ((isSet && !cov(p.x, p.y)) || (!isSet && (h.paneId === 'sidebar' || h.paneId === 'aux' || h.ledge.kind === 'composer')))) {
        p.ledge = h.ledge; p.paneId = h.paneId; p.inViewport = h.inViewport; continue;
      }
      p.stackedOn = null; p.stackUntil = 0; p.routeQueue = []; st?.clearMediaFields?.(p); drop(p);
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
    const isNarrowOverview = nextCtx.mode === 'composer-only' && (nextCtx.inOverview || (nextCtx.composerWidth > 0 && nextCtx.composerWidth < 340));
    const wasNarrowOverview = Boolean(prevCtx && prevCtx.mode === 'composer-only' && (prevCtx.inOverview || (prevCtx.composerWidth > 0 && prevCtx.composerWidth < 340)));

    if (isNarrowOverview || (modeChanged && wasNarrowOverview)) {
      dockPetsOnComposer(pets, terrain, physics, now, {
        composerOnly: nextCtx.mode === 'composer-only',
        greet: Boolean(prevCtx),
      });
      return { hidden: false, changed: true };
    }
    if (convChanged || (prevCtx && modeChanged)) {
      handleConversationSwitch(pets, terrain, physics, now, { prevSettings: Boolean(prevCtx?.inSettingsModal) });
      return { hidden: false, changed: true };
    }
    return { hidden: false, changed: false };
  }

  return { findVisibleSettingsModal, findVisibleOverviewPanel, findAllVisibleComposers, findActiveComposer, detectViewContext, dockPetsOnComposer, handleConversationSwitch, parseVerticalMaskFade, collectClipAncestors, collectStickyOccluders, computeEffectiveClipInfo, sampleAlphaAtY, computePetClipAndFade, applyPetClipVisuals, maybeEvacuateClippedPet, createNestedScrollWatcher, applyViewTransition };
});
