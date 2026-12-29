// Ch30 Mascot Roam Styles (0 innerHTML, GPU compositor-locked scroll layer, workspace-only z-index, tight hitboxes)
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root && typeof root === 'object') root.__agPrismMascotRoamStyles = api;
  if (typeof window !== 'undefined' && window && window !== root) window.__agPrismMascotRoamStyles = api;
})(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  const { abs, max, min, round: rnd } = Math;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const r1 = (v) => rnd(v * 10) / 10;
  const mod = (k) => (typeof window !== 'undefined' && window[k]) || globalThis[k];
  const hGap = (x, l) => (x < l.x1 ? l.x1 - x : x > l.x2 ? x - l.x2 : 0);
  const isClipOv = (v) => v === 'auto' || v === 'scroll' || v === 'hidden' || v === 'clip';
  const inRect = (x, y, r, px = 0, py = px) => Boolean(r && x >= r.left - px && x <= r.right + px && y >= r.top - py && y <= r.bottom + py);
  const setRect = (t) => t?.settingsRect || (t?.panes || []).find((p) => p?.id === 'settings')?.rect || null;
  const setCov = (x, y, t, px = 4, py = 6) => Boolean(t?.inSettingsModal && inRect(x, y, setRect(t), px, py));
  const isIg = (el, sc, sel) => {
    const ig = el?.closest?.(sel);
    if (!ig || ig === sc) return false;
    if (sc?.contains && !sc.contains(ig) && ig.getAttribute?.('aria-hidden') === 'true' && !ig.hidden) {
      const ig2 = el.closest(sel.replace(/\[aria-hidden="true"\]/g, '[hidden]'));
      return Boolean(ig2 && ig2 !== sc && (sc.contains(ig2) || ig2.hidden));
    }
    return true;
  };
  const ownsHab = (hr, x1, x2) => Boolean(hr && hr.right > x1 - 24 && hr.left < x2 + 24);
  const paneCompBox = (t, pId) => (t?.composerBoxes || []).find((b) => b?.paneId === pId && b.ledge) || (pId === 'chat' && t?.composerLedge ? { paneId: 'chat', rect: t.composerRect, ledge: t.composerLedge } : null);
  const paneComp = (t, pId) => paneCompBox(t, pId)?.ledge || null;
  const setWalk = (pet, x, now, st = 'WALK_LEDGE') => { pet.state = st; pet.walkTargetX = x; pet.mirror = x < pet.x; pet.pose = 'walk'; pet.stateChangedAt = now; return true; };
  const clearMediaFields = (p) => { if (p) Object.assign(p, { imagePhoto: null, imageSwim: null, imagePeek: null, inImageFrameId: null, wantImageSwim: null, imageEnteredAt: 0, swimBubblesUntil: 0, photoFlashUntil: 0 }); };

  const STYLE_ID = 'ag-prism-mascot-roam-css';
  const COMP_CARD = '.surface-composer-card';
  const COMP_ALT = '.agy-composer,.surface-composer,[data-testid="agent-input-box"],[data-testid="side-question-tab-composer"],[data-testid="subagent-tab-composer"],[data-testid="aux-pane-floating-composer"],[data-testid="composer"]';
  const COMP_ALL = `${COMP_CARD},${COMP_ALT}`;
  const SEL = Object.freeze({
    SETTINGS: '.settings-modal-container, .settings-modal-backdrop [role="dialog"]',
    COMP_CARD, COMP_ALT, COMP: COMP_ALL,
    COMP_BOX: '[data-testid="agent-input-box"]',
    VP: '[data-testid="autoscroll-viewport"], [data-ag-autoscroll="true"], .agy-scroll-viewport',
    HAB: '.ag-v2-habitat-prop',
    OV: '[data-testid="overview-panel"]',
  });
  const okColor = (c) => {
    if (!c || c === 'transparent' || c === 'none') return false;
    const m = String(c).match(/rgba?\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+(?:\s*,\s*([\d.]+))?\s*\)/i);
    return !m || m[1] === undefined || parseFloat(m[1]) > 0.025;
  };
  const isHidCs = (cs) => Boolean(cs && (cs.display === 'none' || cs.visibility === 'hidden' || (cs.opacity !== '' && cs.opacity !== undefined && Number(cs.opacity) <= 0.05) || /^rect\(\s*0(?:px)?\s*,\s*0(?:px)?\s*,\s*0(?:px)?\s*,\s*0(?:px)?\s*\)$/i.test(String(cs.clip || '')) || /^inset\(\s*(?:50|100)%/i.test(String(cs.clipPath || ''))));
  const hasVisBox = (el, win, minRad = 0) => {
    const cs = safeCs(el, win);
    if (!cs) return minRad <= 0;
    if (isHidCs(cs)) return false;
    if (minRad > 0 && (parseFloat(cs.borderTopLeftRadius) || 0) < minRad) return false;
    return ((parseFloat(cs.borderTopWidth) || 0) >= 0.5 && okColor(cs.borderTopColor)) || okColor(cs.backgroundColor);
  };
  function safeRect(el) {
    try {
      const r = el?.getBoundingClientRect?.();
      return r && Number.isFinite(r.width) && Number.isFinite(r.height) ? r : null;
    } catch { return null; }
  }
  function safeCs(el, win) {
    try { return el && win && typeof win.getComputedStyle === 'function' ? win.getComputedStyle(el) : null; } catch { return null; }
  }
  function isElVisible(el, win, minW = 20, minH = 12) {
    if (!el || el.hidden || el.isConnected === false) return false;
    const r = safeRect(el);
    return Boolean(r && r.width >= minW && r.height >= minH && !isHidCs(safeCs(el, win)));
  }
  function findVisibleSettingsModal(doc, win) {
    try { const el = doc?.querySelector?.(SEL.SETTINGS); return isElVisible(el, win, 260, 200) ? el : null; } catch { return null; }
  }
  function checkAncVis(el, stopEl, win, x1, x2, y) {
    const cs = safeCs(el, win);
    if (isHidCs(cs) || (cs?.color && !okColor(cs.color))) return false;
    for (let p = el.parentElement, d = 0; p && p !== stopEl && p.tagName !== 'BODY' && d++ < 28; p = p.parentElement) {
      if (p.hidden) return false;
      const pcs = safeCs(p, win);
      if (isHidCs(pcs)) return false;
      const cY = isClipOv(pcs?.overflowY), cX = isClipOv(pcs?.overflowX);
      if (cY || cX) {
        const pr = safeRect(p);
        if (pr && ((cY && (pr.height < 6 || y < pr.top - 2 || y > pr.bottom + 2)) || (cX && (pr.width < 6 || x2 <= pr.left + 4 || x1 >= pr.right - 4)))) return false;
      }
    }
    return true;
  }

  const ROAM_CSS = [
    'html[data-ag-roam-active="1"] .ag-cs-dual-stage .ag-v2-mascot-actor{opacity:0!important;visibility:hidden!important;pointer-events:none!important}',
    'html[data-ag-roam-active="1"] .ag-v2-habitat-prop{pointer-events:auto!important;cursor:pointer!important;z-index:26!important;transition:transform 150ms cubic-bezier(.22,1,.36,1),filter 150ms ease}',
    'html[data-ag-roam-active="1"] .ag-v2-habitat-prop:hover{transform:scale(1.16) translateY(-1px);filter:drop-shadow(0 0 7px rgba(251,191,36,.6))}',
    'html[data-ag-roam-active="1"] .ag-v2-habitat-prop:active{transform:scale(.9) translateY(1px)}',
    'html[data-ag-roam-active="1"] .ag-v2-habitat-prop[data-ag-roam-recalled="1"]{filter:drop-shadow(0 0 9px rgba(251,191,36,.85))}',
    'html:is([data-ag-roam-selecting="1"],[data-ag-pp-open="1"],[data-ag-cs-model-menu="1"]) .ag-v2-habitat-prop{pointer-events:none!important}',
    '[data-ag-roam-scroll-host="1"]{position:relative!important;isolation:isolate!important}',
    // Workspace stage sits at z:38 (above chat/sidebar/composer/pulse-bar <=36, STRICTLY below Model Selector z:50,
    // Quota popovers z:50/9990, and Prism Dock z:9990..10050!). Elevates to z:10005 ONLY while dragging a conversation row!
    '.ag-roam-stage{position:fixed;inset:0;z-index:24;pointer-events:none!important;overflow:hidden;user-select:none;contain:layout style}',
    '.ag-roam-stage[data-over-modal="1"]{z-index:5020}',
    '.ag-roam-stage[data-ui-drag="1"]{z-index:10005}',
    '.ag-roam-stage[data-occluded="1"]{z-index:24!important}',
    // Compositor-locked layer inside isolated scroll hosts: outranks virtualized z:10/20/30+ section headers without leaking above popovers/modals
    '.ag-roam-scroll-layer{position:absolute;left:0;top:0;width:0;height:0;z-index:999;pointer-events:none!important;overflow:visible;user-select:none}',
    ':is(.ag-roam-stage,.ag-roam-scroll-layer)[data-view-hidden="1"]{opacity:0!important;visibility:hidden!important;pointer-events:none!important}',
    '.ag-roam-actor{position:fixed;left:0;top:0;width:96px;height:84px;pointer-events:none!important;transform-origin:48px 78px;will-change:transform;user-select:none;transition:opacity 140ms ease}',
    '.ag-roam-actor[data-in-vp="1"]{position:absolute}',
    '.ag-roam-actor[data-dim="1"]{opacity:.36}',
    '.ag-roam-canvas{position:absolute;inset:0;width:96px;height:84px;display:block;image-rendering:pixelated;pointer-events:none!important}',
    '.ag-roam-hit{position:absolute;left:24px;top:44px;width:48px;height:34px;border-radius:10px;pointer-events:auto;cursor:grab;touch-action:none;background:transparent;outline:0}',
    '.ag-roam-hit:active,.ag-roam-actor[data-dragging="1"] .ag-roam-hit{cursor:grabbing!important}',
    ':is(.ag-roam-stage,.ag-roam-scroll-layer):is([data-occluded="1"],[data-view-hidden="1"]) .ag-roam-hit,html:is([data-ag-roam-selecting="1"],[data-ag-pp-open="1"],[data-ag-cs-model-menu="1"]) .ag-roam-hit{pointer-events:none!important;cursor:default!important}',
    'html[data-ag-roam-selecting="1"] .ag-roam-actor[data-in-vp="1"]{opacity:.42}',
    '.ag-roam-toast{position:fixed;right:22px;bottom:22px;z-index:10060;pointer-events:none!important;padding:6px 12px;border-radius:999px;font-size:11.5px;font-weight:600;letter-spacing:.01em;color:var(--ag-cs-fg,#f1f5f9);background:rgba(15,23,42,.82);border:1px solid rgba(148,163,184,.28);backdrop-filter:blur(10px);box-shadow:0 8px 24px rgba(0,0,0,.28);opacity:0;transform:translate3d(0,8px,0);transition:opacity 180ms ease,transform 180ms ease}',
    '.ag-roam-toast[data-open="1"]{opacity:1;transform:translate3d(0,0,0)}',
    'html[data-ag-cs-theme="light"] .ag-roam-toast{color:#0f172a;background:rgba(255,255,255,.88);border-color:rgba(15,23,42,.14)}',
  ].join('');

  function ensureRoamStyle(doc) {
    const d = doc || (typeof document !== 'undefined' ? document : null);
    if (!d?.createElement) return null;
    try {
      const ex = d.getElementById?.(STYLE_ID) || d.querySelector?.(`#${STYLE_ID}`);
      if (ex) { if (ex.textContent !== ROAM_CSS) ex.textContent = ROAM_CSS; return ex; }
      const st = d.createElement('style');
      st.id = STYLE_ID; st.setAttribute('data-ag-prism-mascot-roam-owned', '1'); st.textContent = ROAM_CSS;
      (d.head || d.documentElement || d.body)?.appendChild?.(st);
      return st;
    } catch { return null; }
  }
  const removeRoamStyle = (doc) => { try { (doc || (typeof document !== 'undefined' ? document : null))?.getElementById?.(STYLE_ID)?.remove?.(); } catch {} };

  function formatShortcutLabel(sc, nav) {
    const raw = String(sc || 'Alt+Shift+M').trim() || 'Alt+Shift+M', n = nav || (typeof navigator !== 'undefined' ? navigator : null);
    return /mac/i.test(String(n?.platform || n?.userAgent || '')) ? raw.replace(/\bAlt\b/gi, 'Option') : raw.replace(/\bOption\b/gi, 'Alt');
  }

  function syncHabitatToggleUi(doc, rec, zh, sc, nav) {
    const el = (doc || (typeof document !== 'undefined' ? document : null))?.querySelector?.(SEL.HAB);
    if (!el) return;
    if (rec === null) { el.removeAttribute?.('data-ag-roam-recalled'); el.removeAttribute?.('title'); return; }
    if (rec) el.setAttribute?.('data-ag-roam-recalled', '1'); else el.removeAttribute?.('data-ag-roam-recalled');
    const s = formatShortcutLabel(sc, nav);
    el.setAttribute?.('title', rec ? (zh ? `点击释放桌宠自由漫游（${s}）` : `Click to release pets for roaming (${s})`) : (zh ? `点击召回桌宠到输入框（${s}）` : `Click to recall pets to composer (${s})`));
  }

  function bindHabitatToggle(doc, onT, isB) {
    if (!doc?.addEventListener) return () => {};
    const hit = (e) => Boolean(e?.target?.closest?.(SEL.HAB));
    const onD = (e) => { if (!isB?.() && e.button === 0 && hit(e)) { e.preventDefault?.(); e.stopPropagation?.(); } };
    const onC = (e) => { if (!isB?.() && hit(e)) { e.preventDefault?.(); e.stopPropagation?.(); onT?.(); } };
    doc.addEventListener('pointerdown', onD, true); doc.addEventListener('click', onC, true);
    return () => { try { doc.removeEventListener('pointerdown', onD, true); doc.removeEventListener('click', onC, true); } catch {} };
  }

  function createWorkspaceDragTracker(doc, win) {
    let act = false, pend = false, sx = 0, sy = 0;
    const isP = (t) => Boolean(t?.closest?.('.ag-roam-hit, .ag-roam-actor'));
    const isS = (t) => Boolean(t?.closest?.('[data-testid="conversation-row-sidebar"], [data-testid="conversation-list-sidebar"], [draggable="true"], [data-testid*="sash"]'));
    const onD = (e) => { if (e.button === 0 && !isP(e.target) && isS(e.target)) { pend = true; sx = e.clientX || 0; sy = e.clientY || 0; } };
    const onM = (e) => { if (pend && !act && Math.hypot((e.clientX || 0) - sx, (e.clientY || 0) - sy) >= 4) act = true; };
    const onDr = (e) => { if (!isP(e.target)) { act = true; pend = false; } };
    const onE = () => { act = pend = false; };
    const evs = [[doc, 'pointerdown', onD, true], [win, 'pointermove', onM, { passive: true, capture: true }], [win, 'pointerup', onE, true], [win, 'pointercancel', onE, true], [doc, 'dragstart', onDr, true], [win, 'dragend', onE, true], [win, 'blur', onE, false]];
    evs.forEach(([t, k, fn, o]) => t?.addEventListener?.(k, fn, o));
    return { isActive: () => act || Boolean(doc?.querySelector?.('.ag-pp-drag-ghost')), dispose() { evs.forEach(([t, k, fn, o]) => { try { t?.removeEventListener?.(k, fn, Boolean(typeof o === 'object' ? o.capture : o)); } catch {} }); } };
  }

  function computeStagePopoverCutout(doc) {
    if (!doc?.querySelectorAll) return '';
    const rs = [], selC = '.card, #context-card, #speed-card, #quota-card';
    const col = (rEl, s) => { try { for (const el of (rEl?.querySelectorAll?.(s) || [])) { if (!el || el.hidden) continue; const r = el.getBoundingClientRect?.(); if (r && r.width >= 72 && r.height >= 36) rs.push(r); } } catch {} };
    try {
      for (const b of doc.querySelectorAll('#ag-prism-pulse-bar, #ag-pulse-status-bar, [data-ag-pulse-bar="true"]')) col(b?.shadowRoot || b, selC);
      col(doc, `:is(${COMP_ALL}) :is([role="dialog"],[role="menu"])`);
    } catch {}
    if (!rs.length) return '';
    const p = ['0px 0px', '100% 0px', '100% 100%', '0px 100%', '0px 0px'];
    for (const r of rs) {
      const L = Math.max(0, Math.floor(r.left) - 1), T = Math.max(0, Math.floor(r.top) - 1), R = Math.ceil(r.right) + 1, B = Math.ceil(r.bottom) + 1;
      const c = Math.min(8, Math.floor((R - L) * 0.15), Math.floor((B - T) * 0.15));
      p.push(`${L + c}px ${T}px`, `${R - c}px ${T}px`, `${R}px ${T + c}px`, `${R}px ${B - c}px`, `${R - c}px ${B}px`, `${L + c}px ${B}px`, `${L}px ${B - c}px`, `${L}px ${T + c}px`, `${L + c}px ${T}px`, '0px 0px');
    }
    return `polygon(evenodd, ${p.join(', ')})`;
  }

  function parseActiveMainKinds(spec, rig) {
    if (spec === 'off' || spec === false) return [];
    const mp = [['c', 'clawd'], ['k', 'cat'], ['d', 'dragon'], ['w', 'whale']];
    if (typeof rig?.parseMascotSpec === 'function') { try { const r = rig.parseMascotSpec(spec); return mp.filter(([k]) => r[k] > 0).map(([, v]) => v); } catch {} }
    const s = String(spec || 'crab');
    if (s === 'quad' || s === 'quad-minis') return ['clawd', 'cat', 'dragon', 'whale'];
    if (s.startsWith('r:')) return mp.filter(([k]) => new RegExp(`${k}[1-4]`).test(s)).map(([, v]) => v);
    return ['clawd', 'cat'];
  }

  function matchShortcut(ev, spec) {
    if (!ev || !spec || ev.repeat) return false;
    const ps = String(spec).toLowerCase().split('+').map((p) => p.trim()).filter(Boolean);
    if (!ps.length) return false;
    const key = ps.pop(), ms = new Set(ps);
    if ((ms.has('mod') || ms.has('cmd') || ms.has('meta') || ms.has('ctrl')) !== Boolean(ev.metaKey || ev.ctrlKey)) return false;
    if (ms.has('shift') !== Boolean(ev.shiftKey) || (ms.has('alt') || ms.has('option')) !== Boolean(ev.altKey)) return false;
    const code = String(ev.code || '').toLowerCase(), ec = key.length === 1 && key >= 'a' && key <= 'z' ? `key${key}` : key;
    return code === ec || String(ev.key || '').toLowerCase() === key;
  }

  const FALLBACK_COLORS = { clawd: '#d97757', cat: '#947fd6', dragon: '#d7dfef', whale: '#4e6fff' };

  function drawPetCanvas(pet, node, opts) {
    const cv = node?.canvas, ctx = node?.ctx;
    if (!cv || !ctx || !pet) return;
    const { win, art, tickIdx, idleState, actsMod, mediaMod } = opts, dpr = Math.min(2, Number(win?.devicePixelRatio) || 1);
    const pw = Math.round(96 * dpr), ph = Math.round(84 * dpr);
    if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, 96, 84); ctx.imageSmoothingEnabled = false;
    if (art?.buildClipLayers && art?.drawLayerSet) {
      const ls = art.buildClipLayers(pet.kind, pet.pose || 'idle', tickIdx, {
        sym: pet.sym || null, clipTick: Math.max(0, tickIdx - (pet.poseStartTick || 0)),
        breath: pet.state === idleState && pet.kind !== 'whale' && tickIdx % 20 >= 10, blink: pet.state === idleState && tickIdx % 37 === 0,
        eyeScan: pet.eyeScan || 0, earTwitch: pet.earTwitch || null, clawSnap: pet.clawSnap || null,
      });
      ctx.save();
      if (pet.mirror) { ctx.translate(48, 0); ctx.scale(-1, 1); ctx.translate(-48, 0); }
      art.drawLayerSet(ctx, 8, 16, 3, art.PALETTES?.[pet.kind] || art.PALETTES?.clawd, ls, null, dpr);
      ctx.restore();
      const now = Date.now(); actsMod?.drawCustomOverlays?.(ctx, pet, now); mediaMod?.drawMediaOverlays?.(ctx, pet, now);
      return;
    }
    ctx.fillStyle = FALLBACK_COLORS[pet.kind] || '#d97757'; ctx.fillRect(30, 48, 36, 24);
    ctx.fillStyle = '#141413'; ctx.fillRect(38, 54, 4, 6); ctx.fillRect(54, 54, 4, 6);
  }

  function stepFloorComposerAscent(pet, t, phy, sm, now, opts = {}) {
    const rec = Boolean(opts.recall), box = opts.box || paneCompBox(t, rec ? 'chat' : (pet?.paneId || 'chat')) || (t?.composerLedge ? { paneId: 'chat', rect: t.composerRect, ledge: t.composerLedge } : null);
    const c = box?.ledge;
    if (!pet || !c || !phy) return false;
    const S = phy.STATES, cr = box.rect, L = cr ? cr.left : c.x1, R = cr ? cr.right : c.x2, inL = pet.x < L, inR = pet.x > R;
    const walk = (x) => setWalk(pet, x, now, S.WALK_LEDGE);
    const safeX = (x) => (sm?.avoidHabitatX ? sm.avoidHabitatX(x, c, t, 1) : x);
    if (inL || inR) {
      const side = inL ? 'left' : 'right', H = max(0, pet.y - c.y);
      const cp = (t.panes || []).find((pn) => pn?.id === (box.paneId || 'chat'));
      const divX = inL ? (cp?.rect ? cp.rect.left : 0) : (cp?.rect ? cp.rect.right : (t.winW || 1200));
      const sideGap = inL ? (L - divX) : (divX - R), useDivWall = rec && sideGap <= 125 && H <= 115, tries = pet.recallGapTries || 0;
      if (H > 175 || (useDivWall ? tries >= 2 : tries >= 1)) {
        const wX = useDivWall ? divX : (inL ? L - 2 : R + 2), wSide = useDivWall ? side : (inL ? 'right' : 'left'), attX = wSide === 'left' ? wX + 14 : wX - 14;
        if (rec && !pet.recallWallPlan) {
          pet.recallWallPlan = { stage: 'walk_wall', side, wallX: wX };
          pet.mirror = inL; pet.pose = 'gaze'; pet.poseUntil = now + 420; pet.sym = 'q'; pet.symUntil = now + 400;
          mod('__agPrismMascotRoamActs')?.triggerIdeaBulb?.(pet, now, 1100); pet.sqW = -1; pet.sqH = 1; pet.sqUntil = now + 120; pet.recallReactUntil = now + 420;
          return true;
        }
        if (abs(pet.x - attX) > 16) { pet.sym = 'spark'; pet.symUntil = now + 700; return walk(attX); }
        const w = { id: `comp-wall-${side}`, side: wSide, x: wX, y1: useDivWall ? 40 : max(40, c.y - 24), y2: (t.winH || 900) - 4, compClimb: !useDivWall, fromRight: inR, targetLedge: c };
        if (pet.recallWallPlan) pet.recallWallPlan.stage = 'climb_wall';
        pet.crossPlan = null; phy.startWallClimb(pet, w, pet.y, now, { dir: -1 });
        pet.climbUntil = now + 8000; pet.sym = 'spark'; pet.symUntil = now + 800;
        return true;
      }
      if (useDivWall) {
        if (inL && pet.x < L - 28) return walk(L - 18);
        if (inR && pet.x > R + 28) return walk(R + 18);
        pet.recallGapTries = tries + 1;
        phy.startJumpToLedge(pet, c, safeX(clamp(pet.x, c.x1 + 22, c.x2 - 22)), now, { durationMs: 300, minApex: 34, recall: rec });
        pet.recallReactUntil = now + 380;
        return true;
      }
      const landX = safeX(inL ? c.x1 + 20 : c.x2 - 20), launchX = inL ? L - 26 : R + 26;
      const useKick = H > 115 || abs(landX - launchX) > 62, startX = useKick ? (inL ? L - 36 : R + 36) : launchX;
      if (abs(pet.x - startX) > 12) return walk(startX);
      pet.recallGapTries = tries + 1; pet.crossPlan = null;
      if (useKick) {
        const kx = inL ? L - 16 : R + 16, ky = rnd(c.y + min(58, H * 0.44));
        phy.startJumpToLedge(pet, { id: 'wk-pt', kind: 'wall', x1: kx - 4, x2: kx + 4, y: ky, scale: 1 }, kx, now, {
          durationMs: 245, chargeMs: 140, minApex: 22, recall: rec, allowWide: true, wallKick: { side, targetLedge: c, landX },
        });
        if (rec) pet.recallReactUntil = now + 720;
        return true;
      }
      phy.startJumpToLedge(pet, c, landX, now, { durationMs: 360, chargeMs: 220, minApex: max(88, rnd(H * 0.86)), recall: rec });
      if (rec) pet.recallReactUntil = now + 620;
      return true;
    }
    pet.crossPlan = null;
    phy.startJumpToLedge(pet, c, safeX(clamp(pet.x, c.x1 + 22, c.x2 - 22)), now, { durationMs: 300, minApex: 34, recall: rec });
    if (rec) pet.recallReactUntil = now + 380;
    return true;
  }

  function stepCrossPanePlan(pet, t, phy, pm, sm, now) {
    const pl = pet?.crossPlan;
    if (!pl || !t || !phy || !pm || pet.recalled) return false;
    const S = phy.STATES;
    if (now > pl.until || pet.state === S.DRAG) { pet.crossPlan = null; return false; }
    if (pet.state !== S.IDLE) return false;
    const walk = (x) => setWalk(pet, x, now, S.WALK_LEDGE);
    const cp = pet.ledge?.kind === 'floor' ? pm.paneIdAtX(t.panes, pet.x) : (pet.ledge?.paneId || pet.paneId || pm.paneIdAtX(t.panes, pet.x));
    const div = (t.dividers || []).find((d) => d.id === pl.divId) || pm.findDividerBetween?.(t.dividers, cp, pl.targetPane);
    if (!div && cp !== pl.targetPane) { pet.crossPlan = null; return false; }
    if (cp === pl.targetPane) {
      if (pet.ledge?.kind !== 'floor') { pet.crossPlan = null; return false; }
      const tBox = paneCompBox(t, pl.targetPane);
      if (tBox) return stepFloorComposerAscent(pet, t, phy, sm, now, { recall: false, box: tBox });
      const low = (t.textLedges || []).filter((l) => (l.paneId || 'chat') === pl.targetPane && pet.y - l.y >= 14 && pet.y - l.y <= 180).sort((a, b) => b.y - a.y);
      if (low.length) {
        const d = low[0], tx = phy.pickRestX(d, pet.x, d.scale || 1, 130);
        if (abs(tx - pet.x) > 130) return walk(clamp(tx, 20, (t.winW || 1200) - 20));
        pet.crossPlan = null;
        phy.startJumpToLedge(pet, d, tx, now, { durationMs: 360, chargeMs: 180, minApex: max(48, rnd((pet.y - d.y) * 0.65)) });
        return true;
      }
      pet.crossPlan = null; return false;
    }
    const dir = div.rightPane === pl.targetPane ? 1 : -1;
    if (pl.mode === 'glide' && pet.ledge && pet.ledge.kind !== 'floor') {
      const { lo, hi } = phy.ledgeBoundsX(pet.ledge, pet.scale), ex = dir > 0 ? hi : lo;
      if (abs(ex - pet.x) > 14) return walk(ex);
      pl.mode = 'floor';
      return pm.startDividerSqueeze(pet, div, null, div.x + dir * 28, now, { glideAfterSqueeze: true, dur: 520, otherPane: pl.targetPane });
    }
    if (pet.ledge?.kind === 'floor' && t.floorLedge) {
      const wx = div.x - dir * 16;
      if (abs(pet.x - wx) > 12) return walk(wx);
      return pm.startDividerSqueeze(pet, div, t.floorLedge, div.x + dir * 24, now, { dur: 460, otherPane: pl.targetPane });
    }
    if (pet.ledge) {
      const { lo, hi } = phy.ledgeBoundsX(pet.ledge, pet.scale), ex = dir > 0 ? hi : lo;
      if (abs(ex - pet.x) > 16) return walk(ex);
      if (pet.ledge.kind === 'composer') {
        const cr = paneCompBox(t, pet.ledge.paneId || cp)?.rect || t.composerRect;
        if (cr) {
          const gap = dir < 0 ? (cr.left - div.x) : (div.x - cr.right);
          if (gap < 48) {
            pl.mode = 'floor';
            return pm.startDividerSqueeze(pet, div, null, div.x + dir * 28, now, { glideAfterSqueeze: true, dur: 520, otherPane: pl.targetPane });
          }
          phy.startGentleFall(pet, now, { vx: dir * 260, vy: -95, pose: 'balance', ignoreLedge: pet.ledge });
          return true;
        }
      }
    }
    phy.startGentleFall(pet, now, { vx: dir * 135, vy: -82, pose: 'balance', ignoreLedge: pet.ledge });
    return true;
  }

  return { STYLE_ID, SEL, clamp, r1, mod, hGap, isClipOv, inRect, setRect, setCov, isIg, ownsHab, paneCompBox, paneComp, setWalk, clearMediaFields, checkAncVis, safeRect, safeCs, isElVisible, findVisibleSettingsModal, okColor, isHidCs, hasVisBox, ROAM_CSS, ensureRoamStyle, removeRoamStyle, formatShortcutLabel, syncHabitatToggleUi, bindHabitatToggle, createWorkspaceDragTracker, computeStagePopoverCutout, parseActiveMainKinds, matchShortcut, drawPetCanvas, stepFloorComposerAscent, stepCrossPanePlan };
});
