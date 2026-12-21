// Ch30 3-Column Pane Engine: Universal Text Terrain, Per-Pane 120Hz Scroll Layers & Jelly-Squish Divider Crossing
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root && typeof root === 'object') root.__agPrismMascotRoamPanes = api;
  if (typeof window !== 'undefined' && window && window !== root) window.__agPrismMascotRoamPanes = api;
})(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  const { abs, max, min, round, sin, cos, exp, PI } = Math;
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const round1 = (v) => round(v * 10) / 10;

  const SIDEBAR_SPLIT_SEL = '[data-testid="sidebar-split"]';
  const AUX_SPLIT_SEL = '[data-testid="aux-pane-split"]';
  const CHAT_VP_SEL = '[data-testid="autoscroll-viewport"], [data-ag-autoscroll="true"], .agy-scroll-viewport';
  const PANE_IGNORE_SEL = '.sr-only, [aria-hidden="true"], [hidden], [data-testid="agent-input-box"], .surface-composer-card, input, textarea, [contenteditable="true"], .xterm, .xterm-screen, canvas, svg, .ag-roam-stage, .ag-roam-scroll-layer, .ag-cs-crab, #ag-prism-overlay-portal, [role="dialog"], [role="menu"]';
  const AUX_BOX_SEL = 'pre, [data-testid="user-message-bubble"], .agy-user-bubble, [data-testid*="search" i], input[type="search"], input[type="text"], input:not([type]), [role="searchbox"]';
  const BOUNDARY_BOX_SEL = '[data-testid="step-plan"], [data-testid="user-message-bubble"], .agy-user-bubble, [data-testid="changed-files-card"], [data-testid="interaction-takeover-card"], [data-testid="input-box-notification-card"], .ag-cs-home-panel, .ag-cs-home-stat, .ag-cs-quota-card, .ag-cs-hs-side, .settings-modal-container, pre';

  function safeRect(el) {
    try {
      if (!el || typeof el.getBoundingClientRect !== 'function') return null;
      const r = el.getBoundingClientRect();
      return r && Number.isFinite(r.width) && Number.isFinite(r.height) ? r : null;
    } catch { return null; }
  }

  function safeCs(el, win) {
    try { return el && win && typeof win.getComputedStyle === 'function' ? win.getComputedStyle(el) : null; } catch { return null; }
  }

  function isVisibleBox(el, win, minW = 60, minH = 80) {
    if (!el || el.hidden || el.isConnected === false) return false;
    const r = safeRect(el);
    if (!r || r.width < minW || r.height < minH) return false;
    const cs = safeCs(el, win);
    if (cs && (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) <= 0.05)) return false;
    return true;
  }

  function findPaneScrollContainer(paneEl, paneId, win) {
    if (!paneEl) return null;
    try {
      if (paneId === 'chat') {
        const vp = paneEl.querySelector?.(CHAT_VP_SEL);
        if (isVisibleBox(vp, win, 120, 80)) return vp;
      }
      if (paneId === 'sidebar') {
        const sbList = paneEl.querySelector?.('[data-testid="conversation-list-sidebar"]');
        if (sbList) {
          const cs = safeCs(sbList, win);
          if (cs && (cs.overflowY === 'auto' || cs.overflowY === 'scroll')) return sbList;
          const inner = sbList.querySelector?.('.overflow-y-auto, [style*="overflow"]');
          if (isVisibleBox(inner, win, 80, 100)) return inner;
          if (isVisibleBox(sbList, win, 80, 100)) return sbList;
        }
      }
      if (paneId === 'aux') {
        const vp = paneEl.querySelector?.(CHAT_VP_SEL);
        if (isVisibleBox(vp, win, 100, 80)) return vp;
      }
      // General fallback: tallest visible vertically scrollable container inside paneEl (excluding terminal & tiny rows)
      const cands = Array.from(paneEl.querySelectorAll?.('*') || []);
      let best = null;
      let bestArea = 0;
      for (let i = 0; i < cands.length && i < 240; i++) {
        const el = cands[i];
        if (!el || el.closest?.('.xterm, .ag-roam-scroll-layer')) continue;
        const cs = safeCs(el, win);
        if (!cs || (cs.overflowY !== 'auto' && cs.overflowY !== 'scroll')) continue;
        const r = safeRect(el);
        if (!r || r.width < 90 || r.height < 140) continue;
        const area = r.width * r.height;
        if (area > bestArea) { bestArea = area; best = el; }
      }
      if (best) return best;
      const pcs = safeCs(paneEl, win);
      return pcs && (pcs.overflowY === 'auto' || pcs.overflowY === 'scroll') ? paneEl : null;
    } catch { return null; }
  }

  /**
   * Detects the 3 Antigravity workspace columns ('sidebar', 'chat', 'aux')
   * and the vertical divider seams separating them.
   */
  function detectPanesAndDividers(doc, win) {
    const panes = [];
    const dividers = [];
    if (!doc) return { panes, dividers };
    const winH = max(240, Number(win?.innerHeight) || 800);

    let sbEl = null, chatEl = null, auxEl = null;

    try {
      const setDlg = doc.querySelector?.('.settings-modal-container, .settings-modal-backdrop [role="dialog"]');
      if (isVisibleBox(setDlg, win, 260, 200)) {
        chatEl = setDlg;
      } else {
        const sbSplit = doc.querySelector?.(SIDEBAR_SPLIT_SEL);
        const sbKids = sbSplit && sbSplit.children ? Array.from(sbSplit.children) : [];
        if (sbKids.length >= 1 && isVisibleBox(sbKids[0], win, 100, 160)) sbEl = sbKids[0];
        const auxSplit = doc.querySelector?.(AUX_SPLIT_SEL);
        const auxKids = auxSplit && auxSplit.children ? Array.from(auxSplit.children) : [];
        if (auxKids.length >= 1 && isVisibleBox(auxKids[0], win, 140, 140)) chatEl = auxKids[0];
        if (auxKids.length >= 3 && isVisibleBox(auxKids[2], win, 120, 140)) auxEl = auxKids[2];
        // Fallback for non-chat pages (Automations / Plugins / Powertools) inside sidebar-split or main
        if (!chatEl && sbKids.length >= 2) {
          for (let i = sbKids.length - 1; i >= 1; i--) if (isVisibleBox(sbKids[i], win, 180, 140)) { chatEl = sbKids[i]; break; }
        }
        if (!chatEl) {
          const mainCand = doc.querySelector?.('main, [role="main"], .agy-sheet, #root');
          if (isVisibleBox(mainCand, win, 240, 180)) chatEl = mainCand;
        }
      }
    } catch {}

    const pushPane = (id, el) => {
      if (!el) return;
      const r = safeRect(el);
      if (!r || r.width < 80 || r.height < 120) return;
      const scrollEl = findPaneScrollContainer(el, id, win);
      const sr = scrollEl ? (safeRect(scrollEl) || r) : r;
      panes.push({
        id,
        el,
        rect: { left: round1(r.left), top: round1(r.top), right: round1(r.right), bottom: round1(r.bottom), width: round1(r.width), height: round1(r.height) },
        scrollEl,
        scrollRect: scrollEl ? { left: round1(sr.left), top: round1(sr.top), right: round1(sr.right), bottom: round1(sr.bottom), width: round1(sr.width), height: round1(sr.height) } : null,
      });
    };

    pushPane('sidebar', sbEl);
    pushPane('chat', chatEl);
    pushPane('aux', auxEl);

    const byId = Object.fromEntries(panes.map((p) => [p.id, p]));
    if (byId.sidebar && byId.chat) {
      const x = round1((byId.sidebar.rect.right + byId.chat.rect.left) * 0.5);
      dividers.push({ id: 'div-sb-chat', x, y1: 0, y2: winH, leftPane: 'sidebar', rightPane: 'chat' });
    }
    if (byId.chat && byId.aux) {
      const x = round1((byId.chat.rect.right + byId.aux.rect.left) * 0.5);
      dividers.push({ id: 'div-chat-aux', x, y1: 0, y2: winH, leftPane: 'chat', rightPane: 'aux' });
    } else if (byId.sidebar && byId.aux && !byId.chat) {
      const x = round1((byId.sidebar.rect.right + byId.aux.rect.left) * 0.5);
      dividers.push({ id: 'div-sb-aux', x, y1: 0, y2: winH, leftPane: 'sidebar', rightPane: 'aux' });
    }

    return { panes, dividers };
  }

  /**
   * Universal read-only Range.getClientRects() text scanner for Sidebar & Right Aux Pane.
   * Lets pets stand on ANY visible text line in the left/right columns while strictly skipping
   * typing inputs, active text selections, and terminal canvases (.xterm / canvas).
   */
  function collectPaneTextLedges(doc, win, pane, viewClipMod, computeScaleFn, buildRestZonesFn, maxCount = 42) {
    const out = [];
    if (!doc || !pane || !pane.el || !pane.rect) return out;
    const pr = pane.rect;
    const scrollEl = pane.scrollEl || null;
    const sr = pane.scrollRect || pr;
    const range = typeof doc.createRange === 'function' ? doc.createRange() : null;
    if (!range || typeof doc.createTreeWalker !== 'function') return out;

    const tempTerrain = { vpRect: sr, stickyOccluders: [] };

    // Optional visual box roofs inside right aux pane (e.g., top search bar "搜索或输入网址", code blocks)
    if (pane.id === 'aux') {
      try {
        const boxes = Array.from(pane.el.querySelectorAll?.(AUX_BOX_SEL) || []);
        for (let i = 0; i < boxes.length && out.length < 6; i++) {
          const b = boxes[i];
          if (!b || b.closest?.('.xterm, .ag-roam-stage, .ag-roam-scroll-layer')) continue;
          const br = safeRect(b);
          if (!br || br.width < 80 || br.height < 18 || br.top < pr.top + 8 || br.top > pr.bottom - 36) continue;
          const isSearch = b.tagName === 'INPUT' || /search/i.test(String(b.getAttribute?.('data-testid') || b.getAttribute?.('role') || ''));
          let hostBox = b;
          if (isSearch) {
            for (let up = 0; up < 3 && hostBox.parentElement && hostBox.parentElement !== pane.el; up++) {
              const phr = safeRect(hostBox.parentElement);
              if (!phr || phr.height > 64 || phr.width > pr.width - 16) break;
              hostBox = hostBox.parentElement;
            }
          }
          const hr = safeRect(hostBox) || br;
          const hcs = safeCs(hostBox, win);
          const hasSurface = !hcs || (parseFloat(hcs.borderTopWidth) >= 0.5 && hcs.borderTopColor !== 'transparent' && !/,\s*0(?:\.0+)?\)/.test(hcs.borderTopColor || '')) || (hcs.backgroundColor && hcs.backgroundColor !== 'transparent' && !/,\s*0(?:\.0+)?\)/.test(hcs.backgroundColor));
          if (!hasSurface) continue;
          const x1 = clamp(hr.left + 8, pr.left + 8, pr.right - 28);
          const x2 = clamp(hr.right - 8, x1 + 24, pr.right - 8);
          const inScroll = Boolean(scrollEl && scrollEl.contains?.(hostBox));
          const ledge = {
            id: `${pane.id}-blk-${out.length}`,
            kind: isSearch ? 'bubble' : 'code',
            role: 'ui',
            paneId: pane.id,
            inViewport: inScroll,
            paneScrollEl: inScroll ? scrollEl : null,
            paneScrollRect: inScroll ? sr : null,
            x1: round1(x1), x2: round1(x2), y: round1(hr.top - 1),
            fontSize: 14, lineHeight: 28,
            anchorEl: hostBox,
            clipAncestors: [],
            nestedScrollEl: null,
            offsetXInAnchor: round1(x1 - hr.left),
            offsetYInAnchor: -1,
            spanWidth: round1(x2 - x1),
            textSnippet: String(hostBox.textContent || '').trim().slice(0, 60),
            restZones: buildRestZonesFn(x1, x2, 'bubble'),
          };
          ledge.scale = computeScaleFn(ledge);
          out.push(ledge);
        }
      } catch {}
    }

    const walker = doc.createTreeWalker(pane.el, 4 /* NodeFilter.SHOW_TEXT */);
    const groups = [];
    let tn = walker.nextNode();
    let scanned = 0;

    while (tn && scanned < 220 && groups.length < maxCount) {
      const raw = String(tn.nodeValue || '');
      if (raw.trim().length >= 2) {
        const pe = tn.parentElement || tn.parentNode;
        const ig = pe?.closest?.(PANE_IGNORE_SEL);
        const ignored = !pe || (ig && ig !== pane.el);
        if (!ignored) {
          const pRect = safeRect(pe);
          if (pRect && pRect.width >= 18 && pRect.height >= 8 && pRect.bottom >= pr.top + 8 && pRect.top <= pr.bottom - 14) {
            scanned++;
            try {
              range.selectNodeContents(tn);
              const rects = typeof range.getClientRects === 'function' ? Array.from(range.getClientRects()) : [];
              const cs = safeCs(pe, win);
              const fs = cs ? parseFloat(cs.fontSize) : 13;
              const lh = cs ? parseFloat(cs.lineHeight) : 0;
              const fontSize = Number.isFinite(fs) && fs >= 8 && fs <= 72 ? round1(fs) : 13;
              const aRect = pRect;
              const inScroll = Boolean(scrollEl && scrollEl.contains?.(pe));
              const clipTop = inScroll ? max(pr.top, sr.top) : pr.top;
              const clipBot = inScroll ? min(pr.bottom, sr.bottom) : pr.bottom;

              for (let ri = 0; ri < rects.length; ri++) {
                const r = rects[ri];
                if (!r || r.width < 22 || r.height < 8) continue;
                if (r.top < clipTop + 8 || r.top > clipBot - 14) continue;
                const rx1 = clamp(r.left, pr.left + 6, pr.right - 22);
                const rx2 = clamp(r.right, rx1 + 18, pr.right - 6);
                let merged = null;
                for (let gi = groups.length - 1; gi >= max(0, groups.length - 4); gi--) {
                  const g = groups[gi];
                  if (abs(g.y - r.top) <= 5 && rx1 <= g.x2 + 24 && rx2 >= g.x1 - 24) { merged = g; break; }
                }
                if (merged) {
                  merged.x1 = min(merged.x1, rx1);
                  merged.x2 = max(merged.x2, rx2);
                  merged.y = min(merged.y, r.top);
                } else {
                  groups.push({
                    x1: rx1, x2: rx2, y: r.top,
                    fontSize,
                    lineHeight: round1(max(Number.isFinite(lh) && lh >= 10 ? lh : fontSize * 1.38, r.height)),
                    anchorEl: pe,
                    aRectLeft: aRect.left,
                    aRectTop: aRect.top,
                    inScroll,
                    snippet: raw.replace(/\s+/g, ' ').trim().slice(0, 80),
                  });
                }
              }
            } catch {}
          }
        }
      }
      tn = walker.nextNode();
    }

    for (let i = 0; i < groups.length && out.length < maxCount; i++) {
      const g = groups[i];
      if (g.x2 - g.x1 < 28) continue;
      if (out.some((e) => abs(e.y - g.y) < 10 && abs(e.x1 - g.x1) < 30)) continue;
      const clipData = g.inScroll && viewClipMod ? viewClipMod.collectClipAncestors(g.anchorEl, scrollEl, win) : { ancestors: [], nestedScrollEl: null };
      const ledge = {
        id: `${pane.id}-ln-${out.length}`,
        kind: pane.id === 'sidebar' ? 'sidebar' : 'textLine',
        role: 'ui',
        paneId: pane.id,
        inViewport: g.inScroll,
        paneScrollEl: g.inScroll ? scrollEl : null,
        paneScrollRect: g.inScroll ? sr : null,
        x1: round1(g.x1), x2: round1(g.x2), y: round1(g.y),
        fontSize: g.fontSize, lineHeight: g.lineHeight,
        anchorEl: g.anchorEl,
        clipAncestors: clipData.ancestors,
        nestedScrollEl: clipData.nestedScrollEl,
        offsetXInAnchor: round1(g.x1 - g.aRectLeft),
        offsetYInAnchor: round1(g.y - g.aRectTop),
        spanWidth: round1(g.x2 - g.x1),
        textSnippet: g.snippet,
        restZones: buildRestZonesFn(g.x1, g.x2, 'textLine'),
      };
      if (g.inScroll && viewClipMod) {
        const ci = viewClipMod.computeEffectiveClipInfo(ledge, tempTerrain, win);
        if (ci && (ci.collapsed || ledge.y < ci.top + 6 || ledge.y > ci.bottom - 10)) continue;
      }
      ledge.scale = computeScaleFn(ledge);
      out.push(ledge);
    }
    return out;
  }

  function findDividerBetween(dividers, fromPane, toPane) {
    if (!Array.isArray(dividers) || !fromPane || !toPane || fromPane === toPane) return null;
    for (let i = 0; i < dividers.length; i++) {
      const d = dividers[i];
      if ((d.leftPane === fromPane && d.rightPane === toPane) || (d.rightPane === fromPane && d.leftPane === toPane)) {
        return d;
      }
    }
    return null;
  }

  function paneIdAtX(panes, x) {
    if (!Array.isArray(panes) || !panes.length) return 'chat';
    for (let i = 0; i < panes.length; i++) {
      const p = panes[i];
      if (x >= p.rect.left - 2 && x <= p.rect.right + 2) return p.id;
    }
    return panes.reduce((b, c) => (abs((c.rect.left + c.rect.right) * 0.5 - x) < abs((b.rect.left + b.rect.right) * 0.5 - x) ? c : b), panes[0]).id;
  }

  function startDividerSqueeze(pet, div, tgt, tx0, now, opts = {}) {
    if (!pet || !div || (!tgt && !opts.glideAfterSqueeze)) return false;
    const dir = tx0 >= div.x ? 1 : -1, sc = max(0.5, Number(pet.scale) || 1);
    const tsc = tgt && Number.isFinite(tgt.scale) ? tgt.scale : sc;
    const pressX = div.x - dir * (10 * sc), emergeX = div.x + dir * (16 * tsc);
    let glide = Boolean(opts.glideAfterSqueeze), tx = tx0, ty = tgt ? tgt.y : pet.y + 6;
    const ed = abs(tx - emergeX);
    if (!glide && tgt?.kind === 'floor' && ed > 26) tx = emergeX + dir * 26;
    else if (!glide && !opts.slingshot && ed > 95) { glide = true; tx = emergeX + dir * 26; ty = pet.y + 6; }
    const dur = clamp(opts.slingshot ? clamp(round(560 + abs(tx - emergeX) * 1.45), 640, 960) : (Number(opts.dur) || 620), 320, 960);

    pet.state = 'SQUEEZE_DIVIDER'; pet.ledge = pet.wall = pet.stackedOn = pet.paneId = null;
    pet.stackUntil = pet.offscreenAt = pet.clipEvacAt = pet.deepFadeAt = 0; pet.inViewport = false;
    pet.mirror = dir < 0; pet.targetScale = tsc; pet.pose = 'walk'; pet.poseUntil = now + dur;
    pet.sym = 'sweat'; pet.symUntil = now + round(dur * 0.65); pet.stateChangedAt = pet.lastActivityAt = now;
    pet.squeeze = {
      startAt: now, dur, dir, dividerX: div.x, x0: pet.x, y0: pet.y, pressX, emergeX,
      targetX: tx, targetY: ty, targetLedge: glide ? null : tgt, popped: false,
      recall: Boolean(opts.recall), glide, slingshot: Boolean(opts.slingshot),
      otherPane: opts.otherPane || (dir > 0 ? div.rightPane : div.leftPane) || 'chat',
    };
    return true;
  }

  function stepDividerSqueeze(pet, now, phy, terrain) {
    const sq = pet?.squeeze;
    if (!sq) { pet.jellySx = pet.jellySy = 1; pet.jellySkew = 0; if (pet) pet.state = phy.STATES.IDLE; return; }
    const t = clamp((now - sq.startAt) / sq.dur, 0, 1), dir = sq.dir;
    if (t < 0.26) {
      const p = t / 0.26, e = 1 - Math.pow(1 - p, 2);
      pet.x = sq.x0 + (sq.pressX - sq.x0) * e + (p > 0.45 ? sin((p - 0.45) * PI * 7) * 1.6 : 0);
      pet.y = sq.y0 + (sq.targetY - sq.y0) * (e * 0.15);
      pet.jellySx = 1 - 0.28 * e; pet.jellySy = 1 + 0.18 * e; pet.jellySkew = dir * 4 * e; pet.rot = dir * 5 * e;
    } else if (t < 0.68) {
      const p = (t - 0.26) / 0.42, e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2, d = sin(p * PI);
      pet.x = sq.pressX + (sq.emergeX - sq.pressX) * e;
      pet.y = sq.y0 + (sq.targetY - sq.y0) * (0.15 + 0.45 * e);
      pet.jellySx = 0.72 - 0.38 * d; pet.jellySy = 1.18 + 0.24 * d; pet.jellySkew = -dir * 9 * d; pet.rot = -dir * 4 * d;
    } else {
      const p = (t - 0.68) / 0.32, e = 1 - Math.pow(1 - p, 2), sp = exp(-4.8 * p) * cos(p * PI * 2.5 - 0.55);
      if (!sq.popped) { sq.popped = true; pet.pose = 'happy'; pet.sym = 'spark'; pet.symUntil = now + 720; }
      const arc = sin(p * PI) * (sq.slingshot ? clamp(16 + abs(sq.targetX - sq.emergeX) * 0.16, 16, 42) : 12);
      pet.x = sq.emergeX + (sq.targetX - sq.emergeX) * e;
      pet.y = sq.y0 + (sq.targetY - sq.y0) * (0.60 + 0.40 * e) - arc;
      pet.jellySx = clamp(1 + 0.28 * sp, 0.78, 1.28); pet.jellySy = clamp(1 - 0.24 * sp, 0.76, 1.22);
      pet.jellySkew = dir * 5 * exp(-5 * p) * sin(p * PI * 2); pet.rot = dir * 6 * (1 - p);
    }
    if (t >= 1) {
      pet.squeeze = null; pet.jellySx = pet.jellySy = 1; pet.jellySkew = pet.rot = 0;
      if (sq.glide || !sq.targetLedge) {
        pet.paneId = sq.otherPane;
        if (phy.startGentleFall) phy.startGentleFall(pet, now, { vx: dir * 52, vy: 20, pose: 'balance' });
        else pet.state = phy.STATES.IDLE;
        return;
      }
      phy.landPetOnLedge(pet, sq.targetLedge, sq.targetX, now, { pose: 'happy', sym: 'spark', dur: 680, recall: sq.recall, terrain });
    }
  }

  /**
   * Collects ALL visible jelly-squish boundary membranes:
   * - Full-height vertical column dividers (including bottom floor edge y=0..winH!)
   * - Visible bordered cards: task progress ([data-testid="step-plan"]), sent user bubbles, code blocks & cards
   */
  function collectBoundaries(doc, win, dividers) {
    const out = [];
    const winH = max(240, Number(win?.innerHeight) || 800);
    for (let i = 0; i < (dividers || []).length; i++) {
      const d = dividers[i];
      out.push({ id: d.id, axis: 'v', x: d.x, y1: 0, y2: winH, kind: 'divider', strength: 1 });
    }
    if (!doc) return out;
    try {
      const els = Array.from(doc.querySelectorAll?.(BOUNDARY_BOX_SEL) || []);
      for (let i = 0; i < els.length && out.length < 140; i++) {
        const el = els[i];
        if (!el || el.hidden || el.closest?.('.ag-roam-stage, .ag-roam-scroll-layer')) continue;
        const r = safeRect(el);
        if (!r || r.width < 80 || r.height < 26 || r.bottom < 0 || r.top > winH) continue;
        const l = round1(r.left), t = round1(r.top), rr = round1(r.right), b = round1(r.bottom);
        out.push({ id: `bx-l-${i}`, axis: 'v', x: l, y1: t, y2: b, kind: 'box', strength: 0.88 });
        out.push({ id: `bx-r-${i}`, axis: 'v', x: rr, y1: t, y2: b, kind: 'box', strength: 0.88 });
        out.push({ id: `bx-t-${i}`, axis: 'h', y: t, x1: l, x2: rr, kind: 'box', strength: 0.8 });
        out.push({ id: `bx-b-${i}`, axis: 'h', y: b, x1: l, x2: rr, kind: 'box', strength: 0.8 });
      }
    } catch {}
    return out;
  }

  /**
   * Universal Boundary Jelly-Squish Crossing Detector for ALL motion states
   * (DRAG, WALK_LEDGE, TOSS_BALLISTIC, FALL_GLIDE, JUMP_ARC, RECALL_COMPOSER):
   * triggers a full compress -> elastic "boing!" wave whenever a pet crosses ANY divider or card/bubble border!
   */
  function evalUniversalBoundaryJelly(pet, prevX, prevY, boundaries, now) {
    if (!pet || pet.state === 'SQUEEZE_DIVIDER' || pet.state === 'WEDGE_GAP' || (pet.jump && !pet.jump.launched)) return false;
    if (!Array.isArray(boundaries) || !boundaries.length) {
      pet.jellySx = 1; pet.jellySy = 1; pet.jellySkew = 0;
      return false;
    }
    const mdx = pet.x - prevX;
    const mdy = pet.y - prevY;
    const isDrag = pet.state === 'DRAG';
    const movingH = abs(mdx) > 0.25 || isDrag;
    const movingV = abs(mdy) > 0.35 || isDrag;
    let crossed = false;
    let nearVD = Infinity, nearVDir = 1, nearVStr = 1;
    let nearHD = Infinity, nearHStr = 0.8;

    for (let i = 0; i < boundaries.length; i++) {
      const b = boundaries[i];
      if (!b) continue;
      if (b.axis === 'v') {
        if (pet.y < b.y1 - 8 || pet.y > b.y2 + 26) continue;
        const d = abs(pet.x - b.x);
        if (movingH && d < nearVD) { nearVD = d; nearVDir = pet.x >= b.x ? 1 : -1; nearVStr = b.strength || 1; }
        const hitV = (prevX < b.x && pet.x >= b.x) || (prevX > b.x && pet.x <= b.x);
        if (hitV && (!pet._bCd || pet._bCd.id !== b.id || now - pet._bCd.at > 240)) {
          crossed = true;
          pet._bCd = { id: b.id, at: now };
          const dir = pet.x >= b.x ? 1 : -1;
          pet.jellyPop = { startAt: now, dur: 360, axis: 'v', dir, strength: b.strength || 1 };
          if (b.kind === 'image') { pet.imgRippleStartAt = now; pet.imgRippleUntil = now + 420; }
          pet.sym = 'spark';
          pet.symUntil = now + 680;
          if (pet.state === 'DRAG') pet.pose = 'wow';
          if (pet.state === 'TOSS_BALLISTIC') pet.vx *= 0.9;
        }
      } else if (b.axis === 'h') {
        if (pet.x < b.x1 - 8 || pet.x > b.x2 + 8) continue;
        const d = abs(pet.y - b.y);
        if (movingV && abs(mdy) > 0.6 && d < nearHD) { nearHD = d; nearHStr = b.strength || 0.8; }
        const hitH = ((prevY < b.y - 1 && pet.y >= b.y + 1) || (prevY > b.y + 1 && pet.y <= b.y - 1)) && abs(mdy) >= 1.2;
        if (hitH && (!pet._bCd || pet._bCd.id !== b.id || now - pet._bCd.at > 260)) {
          crossed = true;
          pet._bCd = { id: b.id, at: now };
          pet.jellyPop = { startAt: now, dur: 360, axis: 'h', dir: pet.y >= b.y ? 1 : -1, strength: b.strength || 0.8 };
          if (b.kind === 'image') { pet.imgRippleStartAt = now; pet.imgRippleUntil = now + 420; }
          pet.sym = 'spark';
          pet.symUntil = now + 640;
          if (pet.state === 'DRAG') pet.pose = 'wow';
        }
      }
    }

    const popActive = Boolean(pet.jellyPop && now - pet.jellyPop.startAt < pet.jellyPop.dur * 0.4);
    if (!popActive && nearVD < 26 && (isDrag || abs(mdx) > 0.35)) {
      const prox = (1 - nearVD / 26) * nearVStr;
      pet.jellySx = 1 - 0.54 * prox;
      pet.jellySy = 1 + 0.34 * prox;
      pet.jellySkew = -nearVDir * 8 * prox;
    } else if (!popActive && nearHD < 20 && abs(mdy) > 0.8) {
      const prox = (1 - nearHD / 20) * nearHStr;
      pet.jellySx = 1 + 0.28 * prox;
      pet.jellySy = 1 - 0.40 * prox;
      pet.jellySkew = 0;
    } else {
      pet.jellySx = 1;
      pet.jellySy = 1;
      pet.jellySkew = 0;
    }
    return crossed;
  }

  function evalDragDividerJelly(pet, prevX, dividers, now) {
    const bounds = (dividers || []).map((d) => ({ id: d.id, axis: 'v', x: d.x, y1: -999, y2: 99999, strength: 1 }));
    return evalUniversalBoundaryJelly(pet, prevX, pet ? pet.y : 0, bounds, now);
  }

  function evalJellyPop(pet, now) {
    const pop = pet?.jellyPop;
    if (!pop) return { sx: 1, sy: 1, skew: 0 };
    const t = (now - pop.startAt) / pop.dur;
    if (t >= 1 || t < 0) { pet.jellyPop = null; return { sx: 1, sy: 1, skew: 0 }; }
    const str = Number.isFinite(pop.strength) ? pop.strength : 1;
    const isH = pop.axis === 'h';
    if (pop.mode === 'recoil') {
      const cyc = Number.isFinite(pop.cycles) ? pop.cycles : 3.4;
      const raw = (1 - t) * exp(-2.0 * t) * cos(t * PI * cyc);
      const s = raw < 0 ? raw * 1.22 : raw;
      if (Number.isFinite(pop.angle)) return { sx: clamp(1 - 0.38 * str * s, 0.58, 1.28), sy: clamp(1 + 0.32 * str * s, 0.74, 1.34), skew: 0, angle: pop.angle };
      return isH
        ? { sx: clamp(1 + 0.34 * str * s, 0.74, 1.36), sy: clamp(1 - 0.38 * str * s, 0.58, 1.28), skew: 0 }
        : { sx: clamp(1 - 0.38 * str * s, 0.58, 1.28), sy: clamp(1 + 0.30 * str * s, 0.76, 1.32), skew: -(pop.dir || 1) * 5 * str * s };
    }
    // Phase 0..0.24: crisp squish through membrane (ensures fast tosses & walks visibly compress!)
    if (t < 0.24) {
      const q = sin((t / 0.24) * PI);
      return isH
        ? { sx: 1 + 0.32 * str * q, sy: 1 - 0.44 * str * q, skew: 0 }
        : { sx: 1 - 0.50 * str * q, sy: 1 + 0.34 * str * q, skew: -(pop.dir || 1) * 8 * str * q };
    }
    // Phase 0.24..1.0: damped harmonic elastic "boing!" rebound
    const p = (t - 0.24) / 0.76;
    const spring = exp(-4.4 * p) * cos(p * PI * 2.4 - 0.35);
    return isH
      ? { sx: clamp(1 - 0.22 * str * spring, 0.76, 1.26), sy: clamp(1 + 0.26 * str * spring, 0.76, 1.28), skew: 0 }
      : { sx: clamp(1 + 0.28 * str * spring, 0.76, 1.30), sy: clamp(1 - 0.22 * str * spring, 0.76, 1.24), skew: (pop.dir || 1) * 6 * str * exp(-4.8 * p) * sin(p * PI * 2) };
  }

  /**
   * Pure physical pane-toggle / resize response:
   * 1) Pets keep their exact screen (x, y) position first (ZERO artificial sideways yank or teleport).
   * 2) If a moving vertical divider swept across a pet's x (e.g., right aux pane opened winW -> 660 or closed 660 -> winW),
   *    immediately trigger the in-place jelly-squish membrane pass-through effect + spark!
   * 3) Ground check at (x, y): if solid ground still sits directly under the pet's feet, stay standing on it;
   *    if the ground compressed away or vanished (empty space underneath), detach into pure vertical gravity fall
   *    (vx = 0) strictly inside the pet's current column until landing on text or the pane's bottom floor!
   */
  function handlePaneLayoutChange(prevPanes, nextPanes, nextDividers, pets, terrain, physics, now) {
    if (!Array.isArray(pets) || !pets.length || !physics || !terrain) return false;
    const winW = max(320, Number(terrain.winW) || 1200);
    const prevById = Object.fromEntries((prevPanes || []).map((pn) => [pn.id, pn]));
    const nextById = Object.fromEntries((nextPanes || []).map((pn) => [pn.id, pn]));

    // Compute divider sweep intervals [oldX, newX] for both right aux divider and left sidebar divider
    const sweeps = [];
    const oldAuxX = prevById.aux ? prevById.aux.rect.left : winW;
    const newAuxX = nextById.aux ? nextById.aux.rect.left : winW;
    if (abs(newAuxX - oldAuxX) >= 12) sweeps.push({ oldX: oldAuxX, newX: newAuxX });

    const oldSbX = prevById.sidebar ? prevById.sidebar.rect.right : 0;
    const newSbX = nextById.sidebar ? nextById.sidebar.rect.right : 0;
    if (abs(newSbX - oldSbX) >= 12) sweeps.push({ oldX: oldSbX, newX: newSbX });

    let adjusted = false;
    for (let i = 0; i < pets.length; i++) {
      const p = pets[i];
      if (!p || p.state === physics.STATES.DRAG || p.state === 'SQUEEZE_DIVIDER') continue;

      // Step 1: Did any moving divider sweep past this pet's screen x? -> Trigger in-place jelly effect!
      for (let s = 0; s < sweeps.length; s++) {
        const sw = sweeps[s];
        const lo = min(sw.oldX, sw.newX) - 10;
        const hi = max(sw.oldX, sw.newX) + 10;
        if (p.x >= lo && p.x <= hi) {
          const dir = sw.newX < sw.oldX ? 1 : -1;
          p.jellyPop = { startAt: now, dur: 400, axis: 'v', dir, strength: 1.05 };
          p.sym = 'spark';
          p.symUntil = now + 720;
          p.pose = 'wow';
          p.poseUntil = now + 680;
          adjusted = true;
          break;
        }
      }

      const np = paneIdAtX(nextPanes, p.x);
      p.paneId = np;
      if (p.state === physics.STATES.FALL_GLIDE || p.state === physics.STATES.TOSS_BALLISTIC || p.state === physics.STATES.JUMP_ARC) continue;

      let sup = Boolean(p.ledge?.kind === 'floor');
      if (!sup && p.ledge?.anchorEl && p.ledge.anchorEl.isConnected !== false) {
        const r = safeRect(p.ledge.anchorEl);
        if (r && r.width > 16 && (p.ledge.paneId || 'chat') === np) {
          const ox = p.ledge.offsetXInAnchor || 0, lx1 = round1(r.left + ox), ly = round1(r.top + (p.ledge.offsetYInAnchor || 0));
          const isB = Boolean(p.ledge.isBlockBox || /^(?:composer|bubble|imageTop|imageFloor)$/.test(p.ledge.kind));
          const lx2 = isB ? max(lx1 + 24, round1(r.right - max(0, ox))) : max(lx1 + 24, min(round1(lx1 + (p.ledge.spanWidth || r.width)), round1(r.right)));
          if (p.x >= lx1 - 6 && p.x <= lx2 + 6 && abs(ly - p.y) <= 24) { p.ledge.x1 = lx1; p.ledge.x2 = lx2; p.ledge.y = p.y = ly; sup = true; }
        }
      }
      if (!sup) {
        const du = (terrain.ledges || []).find((l) => l && l.kind !== 'floor' && (l.paneId || 'chat') === np && p.x >= l.x1 - 4 && p.x <= l.x2 + 4 && abs(l.y - p.y) <= 18);
        if (du) physics.landPetOnLedge(p, du, p.x, now, { terrain });
        else { p.routeQueue = []; p.stackedOn = null; p.stackUntil = 0; p.recalled = false; physics.startGentleFall(p, now, { vx: 0, vy: 28, pose: 'balance' }); }
        adjusted = true;
      }
    }
    return adjusted;
  }

  function createPaneScrollLayerPool(doc, onPaneScroll) {
    const layers = new Map();
    const drop = (e) => { if (e.cleanup) e.cleanup(); try { e.hostEl?.removeAttribute?.('data-ag-roam-scroll-host'); e.layerEl.remove(); } catch {} };
    function syncPanes(panes, occ, vh) {
      const seen = new Set();
      for (let i = 0; i < (panes || []).length; i++) {
        const pn = panes[i], host = pn?.scrollEl;
        if (!pn || !host || host.isConnected === false) continue;
        seen.add(pn.id);
        let e = layers.get(pn.id);
        if (!e) {
          const el = doc.createElement('div');
          el.className = 'ag-roam-scroll-layer';
          el.setAttribute('data-ag-prism-mascot-roam-owned', '1'); el.setAttribute('data-roam-pane-layer', pn.id);
          el.setAttribute('data-ag-no-i18n', ''); el.setAttribute('aria-hidden', 'true');
          e = { layerEl: el, hostEl: null, lastTop: 0, lastAt: 0, lastActiveAt: 0, cleanup: null };
          layers.set(pn.id, e);
        }
        if (e.hostEl !== host) {
          if (e.cleanup) { e.cleanup(); e.cleanup = null; }
          try { e.hostEl?.removeAttribute?.('data-ag-roam-scroll-host'); } catch {}
          e.hostEl = host; e.lastTop = Number(host.scrollTop) || 0; e.lastAt = Date.now();
          try { host.setAttribute('data-ag-roam-scroll-host', '1'); host.appendChild(e.layerEl); } catch {}
          if (typeof host.addEventListener === 'function') {
            const onS = () => {
              const t = Date.now(), c = Number(host.scrollTop) || 0, dy = c - e.lastTop, dt = max(0.016, (t - e.lastAt) / 1000);
              e.lastTop = c; e.lastAt = e.lastActiveAt = t;
              try { onPaneScroll(pn.id, host, dy, dy / dt, t); } catch {}
            };
            host.addEventListener('scroll', onS, { passive: true });
            e.cleanup = () => { try { host.removeEventListener('scroll', onS); } catch {} };
          }
        }
        if (occ) e.layerEl.setAttribute('data-occluded', '1'); else e.layerEl.removeAttribute('data-occluded');
        if (vh) e.layerEl.setAttribute('data-view-hidden', '1'); else e.layerEl.removeAttribute('data-view-hidden');
      }
      for (const [id, e] of layers) if (!seen.has(id)) { drop(e); layers.delete(id); }
    }
    const getLayer = (id) => { const e = layers.get(id || 'chat'); return e && e.hostEl && e.layerEl.parentElement === e.hostEl ? e.layerEl : null; };
    const isPaneScrolling = (id, now) => { const e = layers.get(id || 'chat'); return Boolean(e && now - e.lastActiveAt < 180); };
    const setFlag = (a, on) => { for (const [, e] of layers) { if (on) e.layerEl.setAttribute(a, '1'); else e.layerEl.removeAttribute(a); } };
    const dispose = () => { for (const [, e] of layers) drop(e); layers.clear(); };
    return { syncPanes, getLayer, isPaneScrolling, setFlag, dispose };
  }

  function measurePaneEdgeGap(t, div, pid) {
    let best = Infinity;
    const list = t?.textLedges || [];
    for (let i = 0; i < list.length; i++) {
      const l = list[i];
      if (!l || (l.paneId || 'chat') !== pid) continue;
      const g = l.x1 > div.x ? l.x1 - div.x : l.x2 < div.x ? div.x - l.x2 : 0;
      if (g < best) best = g;
    }
    if (pid === 'chat' && t?.composerLedge) {
      const c = t.composerLedge, cg = c.x1 > div.x ? c.x1 - div.x : c.x2 < div.x ? div.x - c.x2 : 0;
      if (cg < best) best = cg;
    }
    return best;
  }

  function tryCrossPaneSqueeze(pet, t, phy, now) {
    if (!pet || !t || !Array.isArray(t.dividers) || !t.dividers.length || !phy) return false;
    const curPane = pet.ledge?.kind === 'floor' ? paneIdAtX(t.panes, pet.x) : (pet.ledge?.paneId || pet.paneId || paneIdAtX(t.panes, pet.x));
    const adj = t.dividers.filter((d) => d.leftPane === curPane || d.rightPane === curPane);
    if (!adj.length || Math.random() >= (curPane === 'chat' ? 0.34 : 0.50)) return false;

    const ordered = adj.slice().sort((a, b) => abs(a.x - pet.x) - abs(b.x - pet.x));
    for (let i = 0; i < ordered.length; i++) {
      const div = ordered[i], curGap = measurePaneEdgeGap(t, div, curPane);
      if (abs(div.x - pet.x) > max(168, (Number.isFinite(curGap) ? curGap : 0) + 125)) continue;
      const other = div.leftPane === curPane ? div.rightPane : div.leftPane;
      const otherGap = measurePaneEdgeGap(t, div, other);
      const gap = max(Number.isFinite(curGap) ? curGap : 0, Number.isFinite(otherGap) ? otherGap : 0);

      if (pet.ledge?.kind === 'floor' && abs(div.x - pet.x) <= 64 && t.floorLedge) {
        return startDividerSqueeze(pet, div, t.floorLedge, div.x + (div.rightPane === other ? 24 : -24), now, { dur: 460, otherPane: other });
      }
      if (gap <= 230) {
        const isMed = gap > 135, lim = isMed ? 235 : 145;
        const cands = (t.textLedges || []).filter((l) => (l.paneId || 'chat') === other && abs(l.y - pet.y) <= 125 && (l.x1 > div.x ? l.x1 - div.x : l.x2 < div.x ? div.x - l.x2 : 0) <= lim);
        let tgt = cands.length ? cands[Math.floor(Math.random() * cands.length)] : null;
        if (!tgt && other === 'chat' && t.composerLedge && abs(t.composerLedge.y - pet.y) <= 145) {
          const c = t.composerLedge;
          if ((c.x1 > div.x ? c.x1 - div.x : c.x2 < div.x ? div.x - c.x2 : 0) <= lim) tgt = c;
        }
        if (tgt) {
          const tx = phy.pickRestX(tgt, div.x, tgt.scale || 1, lim);
          if (abs(tx - pet.x) <= (isMed ? 300 : 210)) return startDividerSqueeze(pet, div, tgt, tx, now, { slingshot: isMed, otherPane: other });
        }
      }
      if (t.floorLedge) {
        pet.crossPlan = { targetPane: other, divId: div.id, divX: div.x, mode: curPane === 'chat' ? 'floor' : (Math.random() < 0.5 ? 'floor' : 'glide'), startedAt: now, until: now + 15000 };
        return true;
      }
    }
    return false;
  }

  return { detectPanesAndDividers, collectPaneTextLedges, collectBoundaries, findDividerBetween, paneIdAtX, measurePaneEdgeGap, startDividerSqueeze, stepDividerSqueeze, evalUniversalBoundaryJelly, evalDragDividerJelly, evalJellyPop, handlePaneLayoutChange, createPaneScrollLayerPool, tryCrossPaneSqueeze };
});
