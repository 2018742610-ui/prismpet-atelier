// Ch30 Read-Only Chat Text & Window Terrain Scanner (0 DOM mutation, Range.getClientRects, dynamic typography scale)
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root && typeof root === 'object') root.__agPrismMascotTerrain = api;
  if (typeof window !== 'undefined' && window && window !== root) window.__agPrismMascotTerrain = api;
})(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  const VIEWPORT_SEL = '[data-testid="autoscroll-viewport"], [data-ag-autoscroll="true"], .agy-scroll-viewport, [data-testid="conversation-view"] [data-radix-scroll-area-viewport]';
  const MESSAGE_SEL = '[data-testid="user-message"], [data-testid="user-message-bubble"], .agy-user-bubble, [data-testid="agent-response"], [data-testid="planner-response-text"]';
  const BLOCK_LEDGE_SEL = '[data-testid="user-message-bubble"], .agy-user-bubble, [data-testid="step-plan"], [data-testid="changed-files-card"], pre';
  const COMPOSER_SEL = '[data-testid="agent-input-box"] .surface-composer-card, [data-testid="agent-input-box"], .surface-composer-card';
  const SIDEBAR_SPLIT_SEL = '[data-testid="sidebar-split"]';
  const SIDEBAR_ROW_SEL = '[data-testid="conversation-row-sidebar"]';
  const IGNORE_ANCESTOR_SEL = '.sr-only, [aria-hidden="true"], [hidden], input, textarea, [contenteditable="true"], .ag-roam-stage, .ag-cs-crab, #ag-prism-overlay-portal, [role="dialog"], [role="menu"]';
  const ALLOWED_BTN_TEXT_SEL = '[data-testid="worked-for-collapsible"], [data-testid="thinking-collapsible-trigger"], [data-testid="tool-group-collapsible"]';

  const BASE_PET_H = 30;
  const MIN_SCALE = 0.52;
  const MAX_SCALE = 1.15;
  const MAX_TEXT_NODES = 240;
  const MAX_LEDGES = 96;

  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const round1 = (v) => Math.round(v * 10) / 10;

  function safeQ(rootEl, sel) {
    try { return rootEl && typeof rootEl.querySelector === 'function' ? rootEl.querySelector(sel) : null; } catch { return null; }
  }
  function safeQa(rootEl, sel) {
    try { return rootEl && typeof rootEl.querySelectorAll === 'function' ? Array.from(rootEl.querySelectorAll(sel)) : []; } catch { return []; }
  }
  function safeRect(el) {
    try {
      if (!el || typeof el.getBoundingClientRect !== 'function') return null;
      const r = el.getBoundingClientRect();
      return r && Number.isFinite(r.width) && Number.isFinite(r.height) ? r : null;
    } catch { return null; }
  }

  function readTypography(el, win, fallbackH) {
    let fontSize = 14;
    let lineHeight = Number.isFinite(fallbackH) && fallbackH > 8 ? fallbackH : 22;
    try {
      const cs = el && win && typeof win.getComputedStyle === 'function' ? win.getComputedStyle(el) : null;
      if (cs) {
        const fs = parseFloat(cs.fontSize);
        if (Number.isFinite(fs) && fs >= 8 && fs <= 96) fontSize = fs;
        const lh = parseFloat(cs.lineHeight);
        if (Number.isFinite(lh) && lh >= 10 && lh <= 140) lineHeight = lh;
        else lineHeight = Math.max(fontSize * 1.35, Number.isFinite(fallbackH) && fallbackH > 8 ? fallbackH : 0);
      }
    } catch {}
    return { fontSize: round1(fontSize), lineHeight: round1(lineHeight) };
  }

  /**
   * Dynamically computes pet visual scale from the measured typography of any ledge.
   * Adapts seamlessly to headings, body text, small code blocks, custom fonts, and zoom changes.
   */
  function computeScaleForLedge(ledge) {
    if (!ledge) return 1;
    if (ledge.kind === 'composer' || ledge.kind === 'floor' || ledge.kind === 'wall') return 1;
    if (ledge.kind === 'sidebar') return 0.78;
    if (ledge.kind === 'imageTop' || ledge.kind === 'imageFloor') return round1(clamp((ledge.lineHeight || 24) / BASE_PET_H, 0.66, 0.98) * 10) / 10;
    const lh = Number.isFinite(ledge.lineHeight) && ledge.lineHeight > 0
      ? ledge.lineHeight
      : Number.isFinite(ledge.fontSize) && ledge.fontSize > 0 ? ledge.fontSize * 1.4 : 22;
    const factor = ledge.kind === 'bubble' || ledge.kind === 'heading' ? 1.04 : ledge.kind === 'code' ? 0.86 : 0.92;
    return round1(clamp((lh * factor) / BASE_PET_H, MIN_SCALE, MAX_SCALE) * 10) / 10;
  }

  function detectMessageRole(el) {
    try {
      if (!el || typeof el.closest !== 'function') return 'assistant';
      if (el.closest('[data-testid="user-message"], [data-testid="user-message-bubble"], .agy-user-bubble')) return 'user';
      if (el.closest('pre, code')) return 'code';
      return 'assistant';
    } catch {
      return 'assistant';
    }
  }

  function buildRestZones(x1, x2, kind) {
    const zones = [];
    const span = x2 - x1;
    const pad = Math.min(14, span * 0.3);
    const lo = x1 + pad;
    const hi = Math.max(lo, x2 - pad);
    if (kind === 'textLine') {
      // Strictly stay ON rendered glyphs — never float past x2 into blank whitespace
      if (span >= 56) {
        zones.push({ x: round1(hi), kind: 'lineTail', priority: 1 });
        zones.push({ x: round1(lo), kind: 'lineStart', priority: 1 });
        zones.push({ x: round1((lo + hi) * 0.5), kind: 'lineMid', priority: 2 });
      } else {
        zones.push({ x: round1((lo + hi) * 0.5), kind: 'lineMid', priority: 1 });
      }
    } else if (span >= 44) {
      zones.push({ x: round1(x1 + Math.min(32, span * 0.22)), kind: 'edgeLeft', priority: 1 });
      zones.push({ x: round1(x2 - Math.min(32, span * 0.22)), kind: 'edgeRight', priority: 1 });
      zones.push({ x: round1((x1 + x2) * 0.5), kind: 'center', priority: 2 });
    } else {
      zones.push({ x: round1((x1 + x2) * 0.5), kind: 'center', priority: 2 });
    }
    return zones;
  }

  function isNonTransparentColor(c) {
    if (!c || c === 'transparent' || c === 'none') return false;
    const m = String(c).match(/rgba?\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+(?:\s*,\s*([\d.]+))?\s*\)/i);
    if (!m) return true;
    return m[1] === undefined ? true : parseFloat(m[1]) > 0.025;
  }

  function hasVisibleBoxSurface(el, win) {
    if (!el || !win || typeof win.getComputedStyle !== 'function') return true;
    try {
      const cs = win.getComputedStyle(el);
      if (!cs) return true;
      const bw = parseFloat(cs.borderTopWidth) || 0;
      if (bw >= 0.5 && isNonTransparentColor(cs.borderTopColor)) return true;
      if (isNonTransparentColor(cs.backgroundColor)) return true;
      return false;
    } catch { return true; }
  }

  function collectVisibleTextLedges(doc, win, viewportEl, vpRect, stickyOccluders = [], viewClipMod = null) {
    const ledges = [];
    if (!doc || !viewportEl || !vpRect || vpRect.width < 80 || vpRect.height < 60) return ledges;
    const messages = safeQa(viewportEl, MESSAGE_SEL);
    const roots = messages.length ? messages : [viewportEl];
    const seenBlocks = new Set();
    const range = typeof doc.createRange === 'function' ? doc.createRange() : null;
    const tempTerrain = { vpRect, stickyOccluders };
    let scannedNodes = 0;

    for (let m = 0; m < roots.length && ledges.length < MAX_LEDGES; m++) {
      const msgEl = roots[m];
      const msgRect = safeRect(msgEl);
      if (!msgRect || msgRect.bottom < vpRect.top - 48 || msgRect.top > vpRect.bottom + 48) continue;
      const role = detectMessageRole(msgEl);

      // 1) Block-level ledges ONLY for elements with a truly visible physical box (bubbles, step-plan cards, code blocks).
      // Never treat transparent full-width buttons (like worked-for-collapsible "用时 30秒") as a box ledge!
      const blocks = [msgEl, ...safeQa(msgEl, BLOCK_LEDGE_SEL)];
      for (let bi = 0; bi < blocks.length && ledges.length < MAX_LEDGES; bi++) {
        const blk = blocks[bi];
        if (!blk || seenBlocks.has(blk)) continue;
        const tag = String(blk.tagName || '').toLowerCase();
        const isBubble = blk.matches?.('[data-testid="user-message-bubble"], .agy-user-bubble');
        const isCode = tag === 'pre';
        const isCard = blk.matches?.('[data-testid="step-plan"], [data-testid="changed-files-card"]');
        if (!isBubble && !isCode && !isCard) continue;
        if (!hasVisibleBoxSurface(blk, win)) continue;
        seenBlocks.add(blk);
        const r = safeRect(blk);
        if (!r || r.width < 36 || r.height < 14) continue;
        if (r.top < vpRect.top - 24 || r.top > vpRect.bottom + 24) continue;
        const x1 = clamp(r.left + 4, vpRect.left + 6, vpRect.right - 24);
        const x2 = clamp(r.right - 4, x1 + 24, vpRect.right - 6);
        const typo = readTypography(blk, win, r.height);
        const kind = isBubble ? 'bubble' : isCode ? 'code' : 'bubble';
        const snippet = String(blk.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 120);
        const clipData = viewClipMod?.collectClipAncestors?.(blk, viewportEl, win) || { ancestors: [], nestedScrollEl: null };
        const cand = {
          id: `blk-${ledges.length}`,
          kind,
          isBlockBox: true,
          role: isCode ? 'code' : role,
          paneId: 'chat',
          inViewport: true,
          paneScrollEl: viewportEl,
          paneScrollRect: vpRect,
          x1: round1(x1),
          x2: round1(x2),
          y: round1(r.top),
          fontSize: typo.fontSize,
          lineHeight: typo.lineHeight,
          anchorEl: blk,
          clipAncestors: clipData.ancestors,
          nestedScrollEl: clipData.nestedScrollEl,
          offsetXInAnchor: round1(x1 - r.left),
          offsetYInAnchor: 0,
          spanWidth: round1(x2 - x1),
          textSnippet: snippet,
          restZones: buildRestZones(x1, x2, kind),
        };
        const cInfo = viewClipMod?.computeEffectiveClipInfo?.(cand, tempTerrain, win);
        if (cInfo && (cInfo.collapsed || cand.y < cInfo.top + 8 || cand.y > cInfo.bottom - 10 || viewClipMod.sampleAlphaAtY(cand.y, cInfo) < 0.32)) {
          continue;
        }
        ledges.push(cand);
      }

      // 2) Fine-grained visual text-line ledges via read-only Range.getClientRects()
      if (!range || typeof doc.createTreeWalker !== 'function') continue;
      const walker = doc.createTreeWalker(msgEl, 4 /* NodeFilter.SHOW_TEXT */);
      const lineGroups = [];
      let tn = walker.nextNode();
      while (tn && scannedNodes < MAX_TEXT_NODES && ledges.length + lineGroups.length < MAX_LEDGES) {
        const raw = String(tn.nodeValue || '');
        if (raw.trim().length >= 2) {
          const parentEl = tn.parentElement || tn.parentNode;
          const inBtn = parentEl && typeof parentEl.closest === 'function' ? parentEl.closest('button') : null;
          const btnIgnored = Boolean(inBtn && !inBtn.matches?.(ALLOWED_BTN_TEXT_SEL));
          const ignored = btnIgnored || Boolean(parentEl && typeof parentEl.closest === 'function' && parentEl.closest(IGNORE_ANCESTOR_SEL));
          if (parentEl && !ignored) {
            const pRect = safeRect(parentEl);
            const pcs = pRect && win && typeof win.getComputedStyle === 'function' ? win.getComputedStyle(parentEl) : null;
            const pClippedOut = Boolean(
              !pRect || pRect.width <= 2 || pRect.height <= 2 ||
              (pcs && (pcs.display === 'none' || pcs.visibility === 'hidden' || Number(pcs.opacity) <= 0.05 ||
                /^rect\(\s*0(?:px)?\s*,\s*0(?:px)?\s*,\s*0(?:px)?\s*,\s*0(?:px)?\s*\)$/i.test(String(pcs.clip || '')) ||
                /^inset\(\s*(?:50|100)%/i.test(String(pcs.clipPath || ''))))
            );
            if (!pClippedOut && pRect.bottom >= vpRect.top - 20 && pRect.top <= vpRect.bottom + 20) {
              scannedNodes++;
              try {
                range.selectNodeContents(tn);
                const rects = typeof range.getClientRects === 'function' ? Array.from(range.getClientRects()) : [];
                const typo = readTypography(parentEl, win, rects[0]?.height);
                const anchorEl = (typeof parentEl.closest === 'function' && parentEl.closest('p, li, pre, h1, h2, h3, h4, blockquote, [data-testid="user-message-bubble"], .agy-user-bubble')) || parentEl;
                const aRect = safeRect(anchorEl) || pRect;
                const inPre = Boolean(typeof parentEl.closest === 'function' && parentEl.closest('pre'));
                const inCode = Boolean(inPre || (typeof parentEl.closest === 'function' && parentEl.closest('code')));
                const inHeading = Boolean(typeof parentEl.closest === 'function' && parentEl.closest('h1, h2, h3, h4'));

                for (let ri = 0; ri < rects.length; ri++) {
                  const r = rects[ri];
                  if (!r || r.width < 22 || r.height < 8) continue;
                  if (r.top < vpRect.top + 6 || r.top > vpRect.bottom - 12) continue;
                  const rx1 = clamp(r.left, vpRect.left + 8, vpRect.right - 22);
                  const rx2 = clamp(r.right, rx1 + 18, vpRect.right - 8);
                  let merged = null;
                  for (let gi = lineGroups.length - 1; gi >= Math.max(0, lineGroups.length - 6); gi--) {
                    const g = lineGroups[gi];
                    // Only merge horizontally adjacent inline runs (never bridge huge blank gaps across columns!)
                    if (g.anchorEl === anchorEl && Math.abs(g.y - r.top) <= 5 && rx1 <= g.x2 + 28 && rx2 >= g.x1 - 28) {
                      merged = g;
                      break;
                    }
                  }
                  if (merged) {
                    merged.x1 = Math.min(merged.x1, rx1);
                    merged.x2 = Math.max(merged.x2, rx2);
                    merged.y = Math.min(merged.y, r.top);
                    if (merged.textSnippet.length < 110) {
                      merged.textSnippet = `${merged.textSnippet} ${raw.trim()}`.trim().slice(0, 120);
                    }
                  } else {
                    lineGroups.push({
                      kind: inPre ? 'code' : inHeading ? 'heading' : 'textLine',
                      role: inCode ? 'code' : role,
                      inViewport: true,
                      x1: rx1,
                      x2: rx2,
                      y: r.top,
                      fontSize: typo.fontSize,
                      lineHeight: Math.max(typo.lineHeight, r.height),
                      anchorEl,
                      aRectTop: aRect.top,
                      aRectLeft: aRect.left,
                      textSnippet: raw.replace(/\s+/g, ' ').trim().slice(0, 120),
                    });
                  }
                }
              } catch {}
            }
          }
        }
        tn = walker.nextNode();
      }

      for (let gi = 0; gi < lineGroups.length && ledges.length < MAX_LEDGES; gi++) {
        const g = lineGroups[gi];
        if (g.x2 - g.x1 < 34) continue;
        const dup = ledges.some((e) => e.inViewport && Math.abs(e.y - g.y) < 7 && Math.abs(e.x1 - g.x1) < 28 && Math.abs(e.x2 - g.x2) < 48);
        if (dup) continue;
        const clipData = viewClipMod?.collectClipAncestors?.(g.anchorEl, viewportEl, win) || { ancestors: [], nestedScrollEl: null };
        const cand = {
          id: `ln-${ledges.length}`,
          kind: g.kind,
          role: g.role,
          paneId: 'chat',
          inViewport: true,
          paneScrollEl: viewportEl,
          paneScrollRect: vpRect,
          x1: round1(g.x1),
          x2: round1(g.x2),
          y: round1(g.y),
          fontSize: g.fontSize,
          lineHeight: round1(g.lineHeight),
          anchorEl: g.anchorEl,
          clipAncestors: clipData.ancestors,
          nestedScrollEl: clipData.nestedScrollEl,
          offsetXInAnchor: round1(g.x1 - g.aRectLeft),
          offsetYInAnchor: round1(g.y - g.aRectTop),
          spanWidth: round1(g.x2 - g.x1),
          textSnippet: g.textSnippet,
          restZones: buildRestZones(g.x1, g.x2, g.kind),
        };
        const cInfo = viewClipMod?.computeEffectiveClipInfo?.(cand, tempTerrain, win);
        if (cInfo && (cInfo.collapsed || cand.y < cInfo.top + 8 || cand.y > cInfo.bottom - 10 || viewClipMod.sampleAlphaAtY(cand.y, cInfo) < 0.32)) {
          continue;
        }
        ledges.push(cand);
      }
    }

    return ledges;
  }

  function scanTerrain(doc, win) {
    const d = doc || (typeof document !== 'undefined' ? document : null);
    const w = win || (typeof window !== 'undefined' ? window : null);
    const viewClipMod = w?.__agPrismMascotRoamViewClip || globalThis.__agPrismMascotRoamViewClip || null;
    const panesMod = w?.__agPrismMascotRoamPanes || globalThis.__agPrismMascotRoamPanes || null;
    const winW = Math.max(320, Number(w?.innerWidth) || 1200);
    const winH = Math.max(240, Number(w?.innerHeight) || 800);

    const ledges = [];
    const walls = [
      { id: 'wall-left', side: 'left', x: 0, y1: 44, y2: winH - 22 },
      { id: 'wall-right', side: 'right', x: winW, y1: 44, y2: winH - 22 },
    ];

    const settingsEl = findVisibleSettingsModalEl(d, w);
    const overviewEl = settingsEl ? null : (viewClipMod?.findVisibleOverviewPanel?.(d, w) || null);
    const { panes, dividers } = (!overviewEl && panesMod)
      ? panesMod.detectPanesAndDividers(d, w)
      : { panes: [], dividers: [] };

    // Composer roof (home base) & hard keep-out zone so pets NEVER enter inside the typing input box
    let composerLedge = null;
    let composerRect = null;
    const activeComp = settingsEl ? null : viewClipMod?.findActiveComposer?.(d, w, overviewEl);
    const compEl = settingsEl
      ? null
      : (activeComp
        ? activeComp.el
        : (safeQ(d, '[data-testid="agent-input-box"] .surface-composer-card') || safeQ(d, '.surface-composer-card') || safeQ(d, '[data-testid="agent-input-box"]')));
    const compRect = activeComp ? activeComp.rect : safeRect(compEl);
    let habitatRect = null;
    const habEl = settingsEl ? null : d.querySelector?.('.ag-v2-habitat-prop');
    if (habEl && !habEl.hidden) {
      const hr = safeRect(habEl);
      if (hr && hr.width >= 8 && hr.height >= 8 && hr.right > 0 && hr.left < winW) {
        habitatRect = { left: round1(hr.left), top: round1(hr.top), right: round1(hr.right), bottom: round1(hr.bottom), width: round1(hr.width), height: round1(hr.height) };
      }
    }
    if (compRect && compRect.width >= 100 && compRect.height >= 24) {
      let compRadius = 10;
      if (compEl && w && typeof w.getComputedStyle === 'function') {
        const readRad = (node) => {
          try { const v = parseFloat(w.getComputedStyle(node)?.borderTopLeftRadius); return Number.isFinite(v) ? v : 0; }
          catch { return 0; }
        };
        let rVal = readRad(compEl);
        if (rVal < 4 && typeof compEl.querySelectorAll === 'function') {
          const kids = compEl.querySelectorAll('.surface-composer-card, div, form');
          for (let ki = 0; ki < kids.length && ki < 10; ki++) {
            const kr = safeRect(kids[ki]);
            if (!kr || kr.width < compRect.width * 0.85 || kr.height < compRect.height * 0.7) continue;
            const rv = readRad(kids[ki]);
            if (rv >= 4) { rVal = rv; break; }
          }
        }
        if (rVal >= 4) compRadius = clamp(rVal, 4, Math.min(32, Math.floor(Math.min(compRect.width, compRect.height) * 0.48)));
      }
      composerRect = {
        left: round1(compRect.left),
        top: round1(compRect.top),
        right: round1(compRect.right),
        bottom: round1(compRect.bottom),
        radius: round1(compRadius),
      };
      const insetX = Math.min(12, Math.max(6, compRect.width * 0.05));
      composerLedge = {
        id: 'composer-roof',
        kind: 'composer',
        role: 'ui',
        paneId: 'chat',
        inViewport: false,
        x1: round1(compRect.left + insetX),
        x2: round1(compRect.right - insetX),
        y: round1(compRect.top - 1),
        fontSize: 14,
        lineHeight: 30,
        anchorEl: compEl,
        offsetXInAnchor: round1(insetX),
        offsetYInAnchor: -1,
        spanWidth: round1(compRect.width - insetX * 2),
        textSnippet: '',
        restZones: buildRestZones(compRect.left + insetX, compRect.right - insetX, 'composer')
          .filter((z) => !habitatRect || z.x < habitatRect.left - 18 || z.x > habitatRect.right + 18),
      };
      ledges.push(composerLedge);
    }

    // Chat scroll viewport (only when not covered by fullscreen Overview Panel or Settings Modal)
    let viewportEl = null;
    let vpRect = null;
    if (!overviewEl && !settingsEl) {
      const chatPane = panes.find((p) => p.id === 'chat');
      if (chatPane?.scrollEl && chatPane.scrollEl.matches?.(VIEWPORT_SEL)) {
        viewportEl = chatPane.scrollEl;
        vpRect = safeRect(viewportEl);
      }
      if (!viewportEl) {
        const vpCandidates = safeQa(d, VIEWPORT_SEL);
        for (let i = 0; i < vpCandidates.length; i++) {
          const cand = vpCandidates[i];
          if (!cand || cand.hidden || cand.isConnected === false) continue;
          const vr = safeRect(cand);
          if (!vr || vr.width < 120 || vr.height < 80) continue;
          const cs = w && typeof w.getComputedStyle === 'function' ? w.getComputedStyle(cand) : null;
          if (cs && (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) <= 0.05)) continue;
          viewportEl = cand;
          vpRect = vr;
          break;
        }
      }
    }

    const viewMode = viewportEl ? 'chat' : composerLedge ? 'composer-only' : 'page';

    // Window floor fallback (excluded from composer-only Overview mode so pets stay on the floating pill!)
    const floorLedge = {
      id: 'window-floor',
      kind: 'floor',
      role: 'ui',
      paneId: 'chat',
      inViewport: false,
      x1: 16,
      x2: winW - 16,
      y: winH - 4,
      fontSize: 14,
      lineHeight: 30,
      anchorEl: null,
      offsetXInAnchor: 0,
      offsetYInAnchor: 0,
      spanWidth: winW - 32,
      textSnippet: '',
      restZones: [{ x: round1(winW * 0.2), kind: 'floor', priority: 3 }, { x: round1(winW * 0.8), kind: 'floor', priority: 3 }],
    };
    if (!overviewEl) ledges.push(floorLedge);
    if (settingsEl) {
      const sr = safeRect(settingsEl);
      if (sr && sr.width >= 260 && sr.height >= 200) {
        const sx1 = round1(sr.left + 16), sx2 = round1(sr.right - 16);
        ledges.push({
          id: 'settings-roof', kind: 'bubble', isBlockBox: true, role: 'ui', paneId: 'chat', inViewport: false,
          x1: sx1, x2: sx2, y: round1(sr.top - 1), fontSize: 14, lineHeight: 28, anchorEl: settingsEl,
          offsetXInAnchor: 16, offsetYInAnchor: -1, spanWidth: round1(sx2 - sx1), textSnippet: '',
          restZones: buildRestZones(sx1, sx2, 'bubble'),
        });
      }
    }

    // Add divider sashes as climbable walls too
    for (let i = 0; i < dividers.length; i++) {
      const dv = dividers[i];
      walls.push({ id: `wall-${dv.id}`, side: 'left', x: dv.x, y1: dv.y1, y2: dv.y2 });
    }

    const stickyOccluders = viewClipMod?.collectStickyOccluders?.(d, w, viewportEl, vpRect) || [];
    const boundaries = panesMod?.collectBoundaries?.(d, w, dividers) || [];
    const textLedges = collectVisibleTextLedges(d, w, viewportEl, vpRect, stickyOccluders, viewClipMod);
    const mediaMod = (typeof window !== 'undefined' && window.__agPrismMascotRoamMedia) || globalThis.__agPrismMascotRoamMedia;
    const mediaRes = !overviewEl && mediaMod?.collectImageFrames
      ? mediaMod.collectImageFrames(d, w, panes, viewportEl, vpRect, viewClipMod, stickyOccluders, computeScaleForLedge, buildRestZones)
      : { frames: [], topLedges: [], boundaries: [] };
    for (let mi = 0; mi < mediaRes.topLedges.length; mi++) textLedges.push(mediaRes.topLedges[mi]);
    for (let bi = 0; bi < mediaRes.boundaries.length; bi++) boundaries.push(mediaRes.boundaries[bi]);

    // Universal visible text scanning across Left Sidebar ('sidebar'), Right Aux Pane ('aux'),
    // New Chat Home Screen, and non-chat in-app pages (Automations / Plugins / Powertools / Settings)!
    if (!overviewEl && panesMod) {
      for (let pi = 0; pi < panes.length; pi++) {
        const pn = panes[pi];
        if (pn.id === 'chat' && viewportEl) continue;
        const cap = pn.id === 'aux' ? 42 : pn.id === 'chat' ? 42 : 28;
        const extra = panesMod.collectPaneTextLedges(d, w, pn, viewClipMod, computeScaleForLedge, buildRestZones, cap);
        for (let ei = 0; ei < extra.length; ei++) textLedges.push(extra[ei]);
      }
    }

    textLedges.sort((a, b) => a.y - b.y || a.x1 - b.x1);
    for (let i = 0; i < textLedges.length; i++) {
      textLedges[i].lineIndex = i;
      textLedges[i].scale = computeScaleForLedge(textLedges[i]);
      ledges.push(textLedges[i]);
    }
    for (let i = 0; i < ledges.length; i++) {
      if (ledges[i].scale === undefined) ledges[i].scale = computeScaleForLedge(ledges[i]);
    }

    return {
      ts: Date.now(),
      winW,
      winH,
      viewMode,
      inOverview: Boolean(overviewEl),
      inSettingsModal: Boolean(settingsEl),
      panes,
      dividers,
      boundaries,
      stickyOccluders,
      viewportEl,
      vpRect: vpRect ? { left: round1(vpRect.left), top: round1(vpRect.top), right: round1(vpRect.right), bottom: round1(vpRect.bottom), width: round1(vpRect.width), height: round1(vpRect.height) } : null,
      composerRect,
      habitatRect,
      composerLedge,
      floorLedge,
      imageFrames: mediaRes.frames,
      textLedges,
      ledges,
      walls,
    };
  }

  function findVisibleSettingsModalEl(d, w) {
    const el = safeQ(d, '.settings-modal-container, .settings-modal-backdrop [role="dialog"]');
    if (!el || el.hidden || el.isConnected === false) return null;
    const r = safeRect(el);
    if (!r || r.width < 260 || r.height < 200) return null;
    const cs = w && typeof w.getComputedStyle === 'function' ? w.getComputedStyle(el) : null;
    if (cs && (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) <= 0.05)) return null;
    return el;
  }

  function isRealFullscreenBackdrop(el, cs) {
    if (!el || !cs) return false;
    if (isNonTransparentColor(cs.backgroundColor)) return true;
    const bf = String(cs.backdropFilter || cs.webkitBackdropFilter || '').trim().toLowerCase();
    if (bf && bf !== 'none') return true;
    const media = el.querySelector?.('img, video, [role="dialog"], [aria-modal="true"], [data-testid*="lightbox" i], [data-testid*="image" i]');
    if (media) {
      const mr = safeRect(media);
      if (mr && mr.width >= 160 && mr.height >= 120) return true;
    }
    return false;
  }

  /**
   * Detects whether an image lightbox, modal dialog, or fullscreen overlay is covering the main workspace.
   * Ensures pets stay strictly on the main workspace and never bleed across opened images/modals,
   * while NEVER hiding pets for transparent DnD / conversation-drag capture layers.
   */
  function isMainWorkspaceOccluded(doc, win) {
    const d = doc || (typeof document !== 'undefined' ? document : null);
    const w = win || (typeof window !== 'undefined' ? window : null);
    if (!d) return false;
    const winW = Math.max(320, Number(w?.innerWidth) || 1200);
    const winH = Math.max(240, Number(w?.innerHeight) || 800);
    const hasSettingsModal = Boolean(findVisibleSettingsModalEl(d, w));

    // 1) Explicit modal / dialog / lightbox / side-stage / omni-viewer checks
    const explicit = safeQa(
      d,
      '[role="dialog"], [aria-modal="true"], [data-testid*="lightbox" i], [data-testid*="image-preview" i], [data-testid*="image-viewer" i], .ag-omni-pane, #ag-prism-side-stage'
    );
    for (let i = 0; i < explicit.length; i++) {
      const el = explicit[i];
      if (!el || el.hidden) continue;
      if (el.matches?.('[data-testid="interaction-takeover-card"], .agy-takeover-frame, .agy-takeover-card, [data-testid="side-question-panel"], [data-testid="overview-panel-host-overlay"], .settings-modal-container')) continue;
      if (el.closest?.('.settings-modal-backdrop')) continue;
      const isModalOrViewer = Boolean(
        el.getAttribute?.('aria-modal') === 'true' ||
        el.matches?.('[data-testid*="lightbox" i], [data-testid*="image-preview" i], [data-testid*="image-viewer" i], .ag-omni-pane, #ag-prism-side-stage')
      );
      if (!isModalOrViewer && (el.closest?.('[data-radix-popper-content-wrapper]') || el.hasAttribute?.('data-side') || el.hasAttribute?.('data-align'))) continue;
      const r = safeRect(el);
      if (!r || r.width < 260 || r.height < 180) continue;
      if (!isModalOrViewer && r.width < winW * 0.42 && r.height < winH * 0.58) continue;
      const cs = w && typeof w.getComputedStyle === 'function' ? w.getComputedStyle(el) : null;
      if (!cs || (cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.05)) {
        return true;
      }
    }

    // 2) Generic fullscreen fixed backdrop / image viewer overlay (must have visible scrim, blur, or media!)
    const bodyKids = d.body && d.body.children ? Array.from(d.body.children) : [];
    for (let i = 0; i < bodyKids.length; i++) {
      const el = bodyKids[i];
      if (!el || el.hidden) continue;
      if (
        el.classList?.contains?.('agy-shell') ||
        el.classList?.contains?.('ag-roam-stage') ||
        el.classList?.contains?.('ag-pp-drag-ghost') ||
        el.classList?.contains?.('ag-pp-drop-line') ||
        el.classList?.contains?.('settings-modal-backdrop') ||
        (hasSettingsModal && el.getAttribute?.('data-testid') === 'modal-backdrop') ||
        el.id === 'ag-prism-overlay-portal' ||
        el.id === 'root' ||
        el.getAttribute?.('data-ag-prism-mascot-roam-owned') === '1' ||
        el.getAttribute?.('data-ag-prism-wallpaper-owned') === '1'
      ) continue;
      const r = safeRect(el);
      if (!r || r.width < winW * 0.55 || r.height < winH * 0.55) continue;
      const cs = w && typeof w.getComputedStyle === 'function' ? w.getComputedStyle(el) : null;
      if (cs && cs.position === 'fixed' && cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.05 && cs.pointerEvents !== 'none' && isRealFullscreenBackdrop(el, cs)) {
        return true;
      }
    }

    // 3) Also detect fixed fullscreen overlays nested inside #root / .agy-shell (must have visible scrim, blur, or media!)
    const fixedOverlays = safeQa(d, '.fixed.inset-0, [style*="position: fixed"][style*="inset: 0"]');
    for (let i = 0; i < fixedOverlays.length; i++) {
      const el = fixedOverlays[i];
      if (!el || el.hidden) continue;
      if (
        el.classList?.contains?.('ag-roam-stage') ||
        el.classList?.contains?.('settings-modal-backdrop') ||
        (hasSettingsModal && el.getAttribute?.('data-testid') === 'modal-backdrop') ||
        el.id === 'ag-prism-overlay-portal' ||
        el.getAttribute?.('data-ag-prism-mascot-roam-owned') === '1' ||
        el.getAttribute?.('data-ag-prism-wallpaper-owned') === '1' ||
        el.getAttribute?.('data-testid') === 'holiday-snow-overlay'
      ) continue;
      const r = safeRect(el);
      if (!r || r.width < winW * 0.55 || r.height < winH * 0.55) continue;
      const cs = w && typeof w.getComputedStyle === 'function' ? w.getComputedStyle(el) : null;
      if (cs && cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.05 && cs.pointerEvents !== 'none' && isRealFullscreenBackdrop(el, cs)) {
        return true;
      }
    }
    return false;
  }

  /**
   * Fast O(1) coordinate refresh for an anchored ledge during scroll without re-running Range scanning.
   */
  function resolveAnchorPosition(ledge) {
    if (!ledge) return null;
    if (!ledge.anchorEl || ledge.anchorEl.isConnected === false) return { x1: ledge.x1, x2: ledge.x2, y: ledge.y, connected: !ledge.anchorEl };
    const r = safeRect(ledge.anchorEl);
    if (!r || (r.width === 0 && r.height === 0)) return { x1: ledge.x1, x2: ledge.x2, y: ledge.y, connected: false };
    const offX = ledge.offsetXInAnchor || 0;
    const x1 = round1(r.left + offX);
    const y = ledge.kind === 'imageFloor' ? round1(r.bottom - 2) : round1(r.top + (ledge.offsetYInAnchor || 0));
    const isBox = Boolean(ledge.isBlockBox || ledge.kind === 'composer' || ledge.kind === 'bubble' || ledge.kind === 'imageTop' || ledge.kind === 'imageFloor');
    const liveRight = round1(r.right - Math.max(0, offX));
    const rawX2 = round1(x1 + (ledge.spanWidth || Math.max(24, ledge.x2 - ledge.x1)));
    const x2 = isBox ? Math.max(x1 + 24, liveRight) : Math.max(x1 + 24, Math.min(rawX2, round1(r.right)));
    return { x1, x2, y, connected: true };
  }

  return {
    BASE_PET_H,
    MIN_SCALE,
    MAX_SCALE,
    computeScaleForLedge,
    scanTerrain,
    resolveAnchorPosition,
    isMainWorkspaceOccluded,
  };
});
