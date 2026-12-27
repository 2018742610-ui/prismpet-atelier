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
  const IGNORE_ANCESTOR_SEL = '.sr-only, [aria-hidden="true"], [hidden], input, textarea, [contenteditable="true"], .ag-roam-stage, .ag-cs-crab, #ag-prism-overlay-portal, [role="dialog"], [role="menu"]';
  const ALLOWED_BTN_TEXT_SEL = '[data-testid="worked-for-collapsible"], [data-testid="thinking-collapsible-trigger"], [data-testid="tool-group-collapsible"]';

  const BASE_PET_H = 30;
  const MIN_SCALE = 0.52;
  const MAX_SCALE = 1.15;
  const MAX_TEXT_NODES = 240;
  const MAX_LEDGES = 96;

  const { abs, max, min, round } = Math;
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const r1 = (v) => round(v * 10) / 10;

  const stMod = () => (typeof window !== 'undefined' && window.__agPrismMascotRoamStyles) || globalThis.__agPrismMascotRoamStyles;
  const safeQ = (r, s) => { try { return r && typeof r.querySelector === 'function' ? r.querySelector(s) : null; } catch { return null; } };
  const safeQa = (r, s) => { try { return r && typeof r.querySelectorAll === 'function' ? Array.from(r.querySelectorAll(s)) : []; } catch { return []; } };
  const safeRect = (el) => stMod()?.safeRect?.(el) ?? null;
  const findSettings = (d, w) => stMod()?.findVisibleSettingsModal?.(d, w) ?? null;

  function readTypo(el, w, fbH) {
    let fs = 14, lh = Number.isFinite(fbH) && fbH > 8 ? fbH : 22;
    try {
      const cs = el && w?.getComputedStyle ? w.getComputedStyle(el) : null;
      if (cs) {
        const a = parseFloat(cs.fontSize), b = parseFloat(cs.lineHeight);
        if (Number.isFinite(a) && a >= 8 && a <= 96) fs = a;
        lh = Number.isFinite(b) && b >= 10 && b <= 140 ? b : max(fs * 1.35, Number.isFinite(fbH) && fbH > 8 ? fbH : 0);
      }
    } catch {}
    return { fontSize: r1(fs), lineHeight: r1(lh) };
  }

  function computeScaleForLedge(l) {
    if (!l) return 1;
    const k = l.kind;
    if (k === 'composer' || k === 'floor' || k === 'wall') return 1;
    if (k === 'sidebar') return 0.78;
    if (k === 'imageTop' || k === 'imageFloor') return r1(clamp((l.lineHeight || 24) / BASE_PET_H, 0.66, 0.98) * 10) / 10;
    const lh = Number.isFinite(l.lineHeight) && l.lineHeight > 0 ? l.lineHeight : (Number.isFinite(l.fontSize) && l.fontSize > 0 ? l.fontSize * 1.4 : 22);
    const f = k === 'bubble' || k === 'heading' ? 1.04 : k === 'code' ? 0.86 : 0.92;
    return r1(clamp((lh * f) / BASE_PET_H, MIN_SCALE, MAX_SCALE) * 10) / 10;
  }

  function detectRole(el) {
    try {
      if (!el?.closest) return 'assistant';
      if (el.closest('[data-testid="user-message"], [data-testid="user-message-bubble"], .agy-user-bubble')) return 'user';
      return el.closest('pre, code') ? 'code' : 'assistant';
    } catch { return 'assistant'; }
  }

  function buildRestZones(x1, x2, kind) {
    const sp = x2 - x1, pad = min(14, sp * 0.3), lo = x1 + pad, hi = max(lo, x2 - pad), mid = r1((x1 + x2) * 0.5);
    if (kind === 'textLine') {
      return sp >= 56
        ? [{ x: r1(hi), kind: 'lineTail', priority: 1 }, { x: r1(lo), kind: 'lineStart', priority: 1 }, { x: r1((lo + hi) * 0.5), kind: 'lineMid', priority: 2 }]
        : [{ x: r1((lo + hi) * 0.5), kind: 'lineMid', priority: 1 }];
    }
    return sp >= 44
      ? [{ x: r1(x1 + min(32, sp * 0.22)), kind: 'edgeLeft', priority: 1 }, { x: r1(x2 - min(32, sp * 0.22)), kind: 'edgeRight', priority: 1 }, { x: mid, kind: 'center', priority: 2 }]
      : [{ x: mid, kind: 'center', priority: 2 }];
  }

  const isVisColor = (c) => (stMod()?.okColor ? stMod().okColor(c) : Boolean(c && c !== 'transparent' && c !== 'none'));
  const hasVisBox = (el, w) => (stMod()?.hasVisBox ? stMod().hasVisBox(el, w, 0) : true);

  function collectVisibleTextLedges(doc, win, vpEl, vpR, stO = [], vc = null) {
    const out = [];
    if (!doc || !vpEl || !vpR || vpR.width < 80 || vpR.height < 60) return out;
    const msgs = safeQa(vpEl, MESSAGE_SEL), roots = msgs.length ? msgs : [vpEl], seen = new Set();
    const rng = typeof doc.createRange === 'function' ? doc.createRange() : null, tmp = { vpRect: vpR, stickyOccluders: stO }, ancCache = new Map();
    let sn = 0;
    const pushIfVis = (id, kind, role, x1, x2, y, fs, lh, anc, ox, oy, snip, isBlk, clipEl) => {
      const cd = vc?.collectClipAncestors?.(clipEl || anc, vpEl, win, ancCache) || { ancestors: [], nestedScrollEl: null };
      const c = {
        id, kind, role, paneId: 'chat', inViewport: true, paneScrollEl: vpEl, paneScrollRect: vpR,
        x1: r1(x1), x2: r1(x2), y: r1(y), fontSize: fs, lineHeight: r1(lh), anchorEl: anc,
        clipAncestors: cd.ancestors, nestedScrollEl: cd.nestedScrollEl,
        offsetXInAnchor: r1(ox), offsetYInAnchor: r1(oy), spanWidth: r1(x2 - x1),
        textSnippet: snip, restZones: buildRestZones(x1, x2, kind),
      };
      if (isBlk) c.isBlockBox = true;
      const ci = vc?.computeEffectiveClipInfo?.(c, tmp, win);
      if (ci && (ci.collapsed || c.y < ci.top + 8 || c.y > ci.bottom - 10 || vc.sampleAlphaAtY(c.y, ci) < 0.32)) return;
      out.push(c);
    };

    for (let m = 0; m < roots.length && out.length < MAX_LEDGES; m++) {
      const mEl = roots[m], mr = safeRect(mEl);
      if (!mr || mr.bottom < vpR.top - 48 || mr.top > vpR.bottom + 48) continue;
      const role = detectRole(mEl);
      const blks = [mEl, ...safeQa(mEl, BLOCK_LEDGE_SEL)];
      for (let bi = 0; bi < blks.length && out.length < MAX_LEDGES; bi++) {
        const blk = blks[bi];
        if (!blk || seen.has(blk)) continue;
        const isBub = blk.matches?.('[data-testid="user-message-bubble"], .agy-user-bubble'), isCode = String(blk.tagName || '').toLowerCase() === 'pre';
        const isCard = blk.matches?.('[data-testid="step-plan"], [data-testid="changed-files-card"]');
        if ((!isBub && !isCode && !isCard) || !hasVisBox(blk, win)) continue;
        seen.add(blk);
        const r = safeRect(blk);
        if (!r || r.width < 36 || r.height < 14 || r.top < vpR.top - 24 || r.top > vpR.bottom + 24) continue;
        const x1 = clamp(r.left + 4, vpR.left + 6, vpR.right - 24), x2 = clamp(r.right - 4, x1 + 24, vpR.right - 6), tp = readTypo(blk, win, r.height);
        pushIfVis(`blk-${out.length}`, isCode ? 'code' : 'bubble', isCode ? 'code' : role, x1, x2, r.top, tp.fontSize, tp.lineHeight, blk, x1 - r.left, 0, String(blk.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 120), true);
      }

      if (!rng || typeof doc.createTreeWalker !== 'function') continue;
      const wk = doc.createTreeWalker(mEl, 4), gs = [];
      for (let tn = wk.nextNode(); tn && sn < MAX_TEXT_NODES && out.length + gs.length < MAX_LEDGES; tn = wk.nextNode()) {
        const raw = String(tn.nodeValue || '');
        if (raw.trim().length < 2) continue;
        const pe = tn.parentElement || tn.parentNode;
        const btn = pe?.closest?.('button');
        if (!pe || (btn && !btn.matches?.(ALLOWED_BTN_TEXT_SEL)) || pe.closest?.(IGNORE_ANCESTOR_SEL)) continue;
        const pr = safeRect(pe), cs = pr && win?.getComputedStyle ? win.getComputedStyle(pe) : null;
        if (!pr || pr.width <= 2 || pr.height <= 2 || pr.bottom < vpR.top - 20 || pr.top > vpR.bottom + 20) continue;
        if (stMod()?.isHidCs?.(cs) || (cs?.color && !isVisColor(cs.color)) || (cs?.fontSize && parseFloat(cs.fontSize) < 6)) continue;
        sn++;
        try {
          rng.selectNodeContents(tn);
          const rs = typeof rng.getClientRects === 'function' ? Array.from(rng.getClientRects()) : [];
          const tp = readTypo(pe, win, rs[0]?.height), peClipY = cs && (cs.overflowY === 'hidden' || cs.overflowY === 'clip');
          const anc = pe.closest?.('p, li, pre, h1, h2, h3, h4, blockquote, [data-testid="user-message-bubble"], .agy-user-bubble') || pe;
          const ar = safeRect(anc) || pr, inPre = Boolean(pe.closest?.('pre')), inCode = inPre || Boolean(pe.closest?.('code')), inH = Boolean(pe.closest?.('h1, h2, h3, h4'));
          for (const r of rs) {
            if (!r || r.width < 22 || r.height < 8 || r.top < vpR.top + 6 || r.top > vpR.bottom - 12 || (peClipY && (r.top > pr.bottom - 2 || r.bottom < pr.top + 2))) continue;
            const rx1 = clamp(r.left, vpR.left + 8, vpR.right - 22), rx2 = clamp(r.right, rx1 + 18, vpR.right - 8);
            let mg = null;
            for (let gi = gs.length - 1; gi >= max(0, gs.length - 6); gi--) {
              const g = gs[gi];
              if (g.anc === anc && abs(g.y - r.top) <= 5 && rx1 <= g.x2 + 28 && rx2 >= g.x1 - 28) { mg = g; break; }
            }
            if (mg) {
              mg.x1 = min(mg.x1, rx1); mg.x2 = max(mg.x2, rx2); mg.y = min(mg.y, r.top);
              if (mg.snip.length < 110) mg.snip = `${mg.snip} ${raw.trim()}`.trim().slice(0, 120);
            } else {
              gs.push({ kind: inPre ? 'code' : inH ? 'heading' : 'textLine', role: inCode ? 'code' : role, x1: rx1, x2: rx2, y: r.top, fs: tp.fontSize, lh: max(tp.lineHeight, r.height), anc, pe, at: ar.top, al: ar.left, snip: raw.replace(/\s+/g, ' ').trim().slice(0, 120) });
            }
          }
        } catch {}
      }
      for (let gi = 0; gi < gs.length && out.length < MAX_LEDGES; gi++) {
        const g = gs[gi];
        if (g.x2 - g.x1 < 34 || out.some((e) => e.inViewport && abs(e.y - g.y) < 7 && abs(e.x1 - g.x1) < 28 && abs(e.x2 - g.x2) < 48)) continue;
        pushIfVis(`ln-${out.length}`, g.kind, g.role, g.x1, g.x2, g.y, g.fs, g.lh, g.anc, g.x1 - g.al, g.y - g.at, g.snip, false, g.pe);
      }
    }
    return out;
  }

  function clipSpanByRect(x1, x2, y, occR, side) {
    if (!occR || occR.width < 40 || occR.height < 40 || occR.top > y + 6 || occR.bottom < y - 6) return { clipped: false, segs: x2 - x1 >= 20 ? [{ x1, x2, side: null }] : [] };
    const lx2 = r1(min(x2, occR.left - 4)), rx1 = r1(max(x1, occR.right + 4)), segs = [];
    if ((!side || side === 'left') && lx2 - x1 >= 20) segs.push({ x1, x2: lx2, side: 'left' });
    if ((!side || side === 'right') && x2 - rx1 >= 20) segs.push({ x1: rx1, x2, side: 'right' });
    return { clipped: true, segs };
  }

  function scanTerrain(doc, win) {
    const d = doc || (typeof document !== 'undefined' ? document : null);
    const w = win || (typeof window !== 'undefined' ? window : null);
    const vc = w?.__agPrismMascotRoamViewClip || globalThis.__agPrismMascotRoamViewClip || null;
    const pm = w?.__agPrismMascotRoamPanes || globalThis.__agPrismMascotRoamPanes || null;
    const winW = max(320, Number(w?.innerWidth) || 1200), winH = max(240, Number(w?.innerHeight) || 800);
    const ledges = [], walls = [{ id: 'wall-left', side: 'left', x: 0, y1: 44, y2: winH - 22 }, { id: 'wall-right', side: 'right', x: winW, y1: 44, y2: winH - 22 }];

    const settingsEl = findSettings(d, w);
    const overviewEl = settingsEl ? null : (vc?.findVisibleOverviewPanel?.(d, w) || null);
    const { panes, dividers } = (!overviewEl && pm) ? pm.detectPanesAndDividers(d, w) : { panes: [], dividers: [] };

    let composerLedge = null, composerRect = null, habitatRect = null;
    const composerBoxes = [];
    const habEl = d.querySelector?.(stMod()?.SEL?.HAB || '.ag-v2-habitat-prop');
    if (habEl && !habEl.hidden) {
      const hr = safeRect(habEl);
      if (hr && hr.width >= 8 && hr.height >= 8 && hr.right > 0 && hr.left < winW) {
        habitatRect = { left: r1(hr.left), top: r1(hr.top), right: r1(hr.right), bottom: r1(hr.bottom), width: r1(hr.width), height: r1(hr.height) };
      }
    }
    const rawComps = vc?.findAllVisibleComposers?.(d, w, overviewEl) || (() => {
      const a = vc?.findActiveComposer?.(d, w, overviewEl);
      if (a) return [a];
      const fb = safeQ(d, stMod()?.SEL?.COMP || '.surface-composer-card, [data-testid="agent-input-box"]'), fr = safeRect(fb);
      return fr ? [{ el: fb, rect: fr }] : [];
    })();
    const setR = settingsEl ? safeRect(settingsEl) : null;
    const readRad = (el, r) => {
      let rad = 10;
      if (!el || !w?.getComputedStyle) return rad;
      const rd = (n) => { try { const v = parseFloat(w.getComputedStyle(n)?.borderTopLeftRadius); return Number.isFinite(v) ? v : 0; } catch { return 0; } };
      let rv = rd(el);
      if (rv < 4 && el.querySelectorAll) {
        const ks = el.querySelectorAll('.surface-composer-card, div, form');
        for (let ki = 0; ki < ks.length && ki < 10; ki++) {
          const kr = safeRect(ks[ki]);
          if (kr && kr.width >= r.width * 0.85 && kr.height >= r.height * 0.7) { const v = rd(ks[ki]); if (v >= 4) { rv = v; break; } }
        }
      }
      return rv >= 4 ? clamp(rv, 4, min(32, Math.floor(min(r.width, r.height) * 0.48))) : rad;
    };
    for (let ci = 0; ci < rawComps.length; ci++) {
      const cItem = rawComps[ci], r = cItem?.rect;
      if (!r || r.width < 100 || r.height < 24) continue;
      const pId = panes.length && pm?.paneIdAtX ? pm.paneIdAtX(panes, (r.left + r.right) * 0.5) : 'chat';
      const isPrim = (!composerBoxes.some((b) => b.isPrimary)) && (pId === 'chat' || !rawComps.some((o) => o?.rect && panes.length && pm?.paneIdAtX?.(panes, (o.rect.left + o.rect.right) * 0.5) === 'chat'));
      const rad = readRad(cItem.el, r), ins = min(12, max(6, r.width * 0.05));
      const rawX1 = r1(r.left + ins), rawX2 = r1(r.right - ins), cy = r1(r.top - 1), clipped = clipSpanByRect(rawX1, rawX2, cy, setR);
      const rawR = { left: r1(r.left), top: r1(r.top), right: r1(r.right), bottom: r1(r.bottom), radius: r1(rad) };
      const bRect = clipped.clipped ? null : rawR;
      const ownsHab = Boolean(habitatRect && habitatRect.right > r.left - 24 && habitatRect.left < r.right + 24);
      const idBase = isPrim ? 'composer-roof' : `composer-${pId}-${ci}`;
      let boxLedge = null;
      for (const seg of clipped.segs) {
        const cl = {
          id: seg.side ? `${idBase}-${seg.side}` : idBase, kind: 'composer', role: 'ui', paneId: pId, inViewport: false,
          x1: seg.x1, x2: seg.x2, y: cy, fontSize: 14, lineHeight: 30, anchorEl: cItem.el, clipOccluderEl: clipped.clipped ? settingsEl : null, clipSide: seg.side || null,
          offsetXInAnchor: r1(seg.x1 - r.left), offsetYInAnchor: -1, spanWidth: r1(seg.x2 - seg.x1), textSnippet: '',
          restZones: buildRestZones(seg.x1, seg.x2, 'composer').filter((z) => !ownsHab || z.x < habitatRect.left - 18 || z.x > habitatRect.right + 18),
        };
        ledges.push(cl);
        if (!boxLedge || (cl.x2 - cl.x1) > (boxLedge.x2 - boxLedge.x1)) boxLedge = cl;
      }
      composerBoxes.push({ id: idBase, paneId: pId, isPrimary: isPrim, rect: bRect, rawRect: rawR, ledge: boxLedge, el: cItem.el });
      if (isPrim) { composerRect = bRect; composerLedge = boxLedge; }
    }

    let viewportEl = null, vpRect = null;
    if (!overviewEl) {
      const cp = panes.find((p) => p.id === 'chat');
      if (cp?.scrollEl?.matches?.(VIEWPORT_SEL)) { viewportEl = cp.scrollEl; vpRect = safeRect(viewportEl); }
      if (!viewportEl) {
        for (const cand of safeQa(d, VIEWPORT_SEL)) {
          if (!cand || cand.hidden || cand.isConnected === false) continue;
          const vr = safeRect(cand);
          if (!vr || vr.width < 120 || vr.height < 80) continue;
          const cs = w?.getComputedStyle ? w.getComputedStyle(cand) : null;
          if (cs && (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) <= 0.05)) continue;
          viewportEl = cand; vpRect = vr; break;
        }
      }
    }

    const viewMode = viewportEl ? 'chat' : composerLedge ? 'composer-only' : 'page';
    const floorLedge = { id: 'window-floor', kind: 'floor', role: 'ui', paneId: 'chat', inViewport: false, x1: 16, x2: winW - 16, y: winH - 4, fontSize: 14, lineHeight: 30, anchorEl: null, offsetXInAnchor: 0, offsetYInAnchor: 0, spanWidth: winW - 32, textSnippet: '', restZones: [{ x: r1(winW * 0.2), kind: 'floor', priority: 3 }, { x: r1(winW * 0.8), kind: 'floor', priority: 3 }] };
    if (!overviewEl) ledges.push(floorLedge);
    if (settingsEl && setR && setR.width >= 260 && setR.height >= 200) {
      const sx1 = r1(setR.left + 16), sx2 = r1(setR.right - 16);
      ledges.push({ id: 'settings-roof', kind: 'bubble', isBlockBox: true, role: 'ui', paneId: 'chat', inViewport: false, x1: sx1, x2: sx2, y: r1(setR.top - 1), fontSize: 14, lineHeight: 28, anchorEl: settingsEl, offsetXInAnchor: 16, offsetYInAnchor: -1, spanWidth: r1(sx2 - sx1), textSnippet: '', restZones: buildRestZones(sx1, sx2, 'bubble') });
    }
    for (const dv of dividers) walls.push({ id: `wall-${dv.id}`, side: 'left', x: dv.x, y1: dv.y1, y2: dv.y2 });
    const finalWalls = setR && setR.width >= 40 && setR.height >= 40 ? walls.flatMap((wl) => {
      if (wl.x < setR.left - 18 || wl.x > setR.right + 18) return [wl];
      const outW = [], t2 = r1(min(wl.y2, setR.top - 10)), b1 = r1(max(wl.y1, setR.bottom + 10));
      if (t2 - wl.y1 >= 56) outW.push({ ...wl, id: `${wl.id}-top`, y2: t2 });
      if (wl.y2 - b1 >= 56) outW.push({ ...wl, id: `${wl.id}-bot`, y1: b1 });
      return outW;
    }) : walls;

    const stickyOccluders = vc?.collectStickyOccluders?.(d, w, viewportEl, vpRect) || [];
    const boundaries = pm?.collectBoundaries?.(d, w, dividers) || [];
    const textLedges = collectVisibleTextLedges(d, w, viewportEl, vpRect, stickyOccluders, vc);
    const mediaMod = (typeof window !== 'undefined' && window.__agPrismMascotRoamMedia) || globalThis.__agPrismMascotRoamMedia;
    const mediaRes = !overviewEl && mediaMod?.collectImageFrames
      ? mediaMod.collectImageFrames(d, w, panes, viewportEl, vpRect, vc, stickyOccluders, computeScaleForLedge, buildRestZones)
      : { frames: [], topLedges: [], boundaries: [] };
    textLedges.push(...mediaRes.topLedges);
    boundaries.push(...mediaRes.boundaries);

    if (!overviewEl && pm) {
      for (const pn of panes) {
        if (pn.id === 'chat' && viewportEl) continue;
        textLedges.push(...pm.collectPaneTextLedges(d, w, pn, vc, computeScaleForLedge, buildRestZones, pn.id === 'aux' || pn.id === 'chat' ? 42 : 28));
      }
    }

    const finalText = [];
    for (const l of textLedges) {
      const mx = (l.x1 + l.x2) * 0.5;
      if (composerBoxes.some((b) => { const br = b.rawRect || b.rect; return br && l.y >= br.top - 2 && l.y <= br.bottom + 2 && mx >= br.left - 2 && mx <= br.right + 2; })) continue;
      if (setR && l.paneId !== 'settings') {
        const cl = clipSpanByRect(l.x1, l.x2, l.y, setR);
        if (cl.clipped) {
          for (const seg of cl.segs) finalText.push({ ...l, id: `${l.id}-${seg.side}`, x1: seg.x1, x2: seg.x2, spanWidth: r1(seg.x2 - seg.x1), clipOccluderEl: settingsEl, clipSide: seg.side });
          continue;
        }
      }
      finalText.push(l);
    }
    finalText.sort((a, b) => a.y - b.y || a.x1 - b.x1);
    for (let i = 0; i < finalText.length; i++) { finalText[i].lineIndex = i; finalText[i].scale = computeScaleForLedge(finalText[i]); ledges.push(finalText[i]); }
    for (const l of ledges) if (l.scale === undefined) l.scale = computeScaleForLedge(l);

    return {
      ts: Date.now(), winW, winH, viewMode, inOverview: Boolean(overviewEl), inSettingsModal: Boolean(settingsEl),
      settingsRect: setR && setR.width >= 40 && setR.height >= 40 ? { left: r1(setR.left), top: r1(setR.top), right: r1(setR.right), bottom: r1(setR.bottom) } : null,
      panes, dividers, boundaries, stickyOccluders, viewportEl,
      vpRect: vpRect ? { left: r1(vpRect.left), top: r1(vpRect.top), right: r1(vpRect.right), bottom: r1(vpRect.bottom), width: r1(vpRect.width), height: r1(vpRect.height) } : null,
      composerRect, habitatRect, composerLedge, composerBoxes, floorLedge, imageFrames: mediaRes.frames, textLedges: finalText, ledges, walls: finalWalls,
    };
  }

  function isRealFullscreenBackdrop(el, cs) {
    if (!el || !cs) return false;
    if (isVisColor(cs.backgroundColor)) return true;
    const bf = String(cs.backdropFilter || cs.webkitBackdropFilter || '').trim().toLowerCase();
    if (bf && bf !== 'none') return true;
    const mr = safeRect(el.querySelector?.('img, video, [role="dialog"], [aria-modal="true"], [data-testid*="lightbox" i], [data-testid*="image" i]'));
    return Boolean(mr && mr.width >= 160 && mr.height >= 120);
  }

  function isMainWorkspaceOccluded(doc, win, opts) {
    const d = doc || (typeof document !== 'undefined' ? document : null), w = win || (typeof window !== 'undefined' ? window : null);
    if (!d) return false;
    const winW = max(320, Number(w?.innerWidth) || 1200), winH = max(240, Number(w?.innerHeight) || 800);
    const hasSet = Boolean(opts && 'settingsEl' in opts ? opts.settingsEl : findSettings(d, w));
    const vis = (cs) => !cs || (cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.05);
    const getCs = (el) => (w?.getComputedStyle ? w.getComputedStyle(el) : null);
    for (const el of safeQa(d, '[role="dialog"], [aria-modal="true"], [data-testid*="lightbox" i], [data-testid*="image-preview" i], [data-testid*="image-viewer" i], .ag-omni-pane, #ag-prism-side-stage')) {
      if (!el || el.hidden || el.closest?.('.settings-modal-backdrop')) continue;
      if (el.matches?.('[data-testid="interaction-takeover-card"], .agy-takeover-frame, .agy-takeover-card, [data-testid="side-question-panel"], [data-testid="overview-panel-host-overlay"], .settings-modal-container')) continue;
      const isMV = Boolean(el.getAttribute?.('aria-modal') === 'true' || el.matches?.('[data-testid*="lightbox" i], [data-testid*="image-preview" i], [data-testid*="image-viewer" i], .ag-omni-pane, #ag-prism-side-stage'));
      if (!isMV && (el.closest?.('[data-radix-popper-content-wrapper]') || el.hasAttribute?.('data-side') || el.hasAttribute?.('data-align'))) continue;
      const r = safeRect(el);
      if (!r || r.width < 260 || r.height < 180 || (!isMV && r.width < winW * 0.42 && r.height < winH * 0.58)) continue;
      if (vis(getCs(el))) return true;
    }
    const skipBk = (el) => {
      const c = el.classList;
      return Boolean(c?.contains?.('agy-shell') || c?.contains?.('ag-roam-stage') || c?.contains?.('ag-pp-drag-ghost') || c?.contains?.('ag-pp-drop-line') || c?.contains?.('settings-modal-backdrop') || el.id === 'ag-prism-overlay-portal' || el.id === 'root' || (hasSet && el.getAttribute?.('data-testid') === 'modal-backdrop') || el.getAttribute?.('data-ag-prism-mascot-roam-owned') === '1' || el.getAttribute?.('data-ag-prism-wallpaper-owned') === '1' || el.getAttribute?.('data-testid') === 'holiday-snow-overlay');
    };
    const scanBk = (list, reqFixed) => {
      for (const el of list) {
        if (!el || el.hidden || skipBk(el)) continue;
        const r = safeRect(el);
        if (!r || r.width < winW * 0.55 || r.height < winH * 0.55) continue;
        const cs = getCs(el);
        if (cs && (!reqFixed || cs.position === 'fixed') && vis(cs) && cs.pointerEvents !== 'none' && isRealFullscreenBackdrop(el, cs)) return true;
      }
      return false;
    };
    return scanBk(d.body?.children ? Array.from(d.body.children) : [], true) || scanBk(safeQa(d, '.fixed.inset-0, [style*="position: fixed"][style*="inset: 0"]'), false);
  }

  function resolveAnchorPosition(ledge, checkStyle = false) {
    if (!ledge) return null;
    const el = ledge.anchorEl, dead = { x1: ledge.x1, x2: ledge.x2, y: ledge.y, connected: false };
    if (!el || el.isConnected === false || el.hidden) return { ...dead, connected: !el };
    const r = safeRect(el);
    if (!r || r.width < 12 || r.height < 4) return dead;
    let x1, x2, y;
    const isBox = Boolean(ledge.isBlockBox || ledge.kind === 'bubble' || ledge.kind === 'imageTop' || ledge.kind === 'imageFloor');
    if (ledge.kind === 'composer') {
      const ins = min(12, max(6, r.width * 0.05));
      x1 = r1(r.left + ins); x2 = r1(r.right - ins); y = r1(r.top - 1);
    } else {
      const ox = ledge.offsetXInAnchor || 0;
      x1 = r1(r.left + ox); y = ledge.kind === 'imageFloor' ? r1(r.bottom - 2) : r1(r.top + (ledge.offsetYInAnchor || 0));
      x2 = max(x1 + 24, isBox ? r1(r.right - max(0, ox)) : min(r1(x1 + (ledge.spanWidth || max(24, ledge.x2 - ledge.x1))), r1(r.right)));
      if (!isBox && (y < r.top - 4 || y > r.bottom + 4 || x1 >= r.right - 8 || (typeof el.textContent === 'string' && el.textContent.trim().length < 2))) return dead;
    }
    if (checkStyle) {
      const w = typeof window !== 'undefined' ? window : null, sm = stMod(), cs = sm?.safeCs?.(el, w);
      if (sm?.isHidCs?.(cs) || (cs?.color && !isVisColor(cs.color))) return dead;
      const isC = (v) => v === 'hidden' || v === 'clip' || v === 'auto' || v === 'scroll';
      for (let p = el.parentElement, d = 0; p && p !== ledge.paneScrollEl && p.tagName !== 'BODY' && d++ < 28; p = p.parentElement) {
        if (p.hidden) return dead;
        const pcs = sm?.safeCs?.(p, w);
        if (sm?.isHidCs?.(pcs)) return dead;
        const cY = isC(pcs?.overflowY), cX = isC(pcs?.overflowX);
        if (cY || cX) {
          const pr = safeRect(p);
          if (pr && ((cY && (pr.height < 6 || y < pr.top - 2 || y > pr.bottom + 2)) || (cX && (pr.width < 6 || x2 <= pr.left + 4 || x1 >= pr.right - 4)))) return dead;
        }
      }
    }
    const oc = ledge.clipOccluderEl;
    if (oc && oc.isConnected !== false && !oc.hidden) {
      const seg = clipSpanByRect(x1, x2, y, safeRect(oc), ledge.clipSide).segs[0];
      if (!seg) return { x1: 0, x2: 0, y, connected: false };
      x1 = seg.x1; x2 = seg.x2;
    }
    return { x1, x2, y, connected: true };
  }

  return { MIN_SCALE, MAX_SCALE, computeScaleForLedge, scanTerrain, resolveAnchorPosition, isMainWorkspaceOccluded };
});
