// Ch30 Mascot Roam Styles (0 innerHTML, GPU compositor-locked scroll layer, workspace-only z-index, tight hitboxes)
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root && typeof root === 'object') root.__agPrismMascotRoamStyles = api;
  if (typeof window !== 'undefined' && window && window !== root) window.__agPrismMascotRoamStyles = api;
})(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : this, function () {
  'use strict';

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
  const hasVisBox = (el, win, minRad = 0) => {
    const cs = safeCs(el, win);
    if (!cs) return minRad <= 0;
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
    if (!r || r.width < minW || r.height < minH) return false;
    const cs = safeCs(el, win);
    return !cs || (cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.05);
  }
  function findVisibleSettingsModal(doc, win) {
    try { const el = doc?.querySelector?.(SEL.SETTINGS); return isElVisible(el, win, 260, 200) ? el : null; } catch { return null; }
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
    // Compositor-locked layer inside isolated scroll hosts: outranks virtualized z:10/20/30+ section headers without leaking above popovers/modals
    '.ag-roam-scroll-layer{position:absolute;left:0;top:0;width:0;height:0;z-index:999;pointer-events:none!important;overflow:visible;user-select:none}',
    ':is(.ag-roam-stage,.ag-roam-scroll-layer):is([data-occluded="1"],[data-view-hidden="1"]){opacity:0!important;visibility:hidden!important;pointer-events:none!important}',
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
    if (!d || typeof d.createElement !== 'function') return null;
    try {
      const existing = d.getElementById?.(STYLE_ID) || d.querySelector?.(`#${STYLE_ID}`);
      if (existing) {
        if (existing.textContent !== ROAM_CSS) existing.textContent = ROAM_CSS;
        return existing;
      }
      const st = d.createElement('style');
      st.id = STYLE_ID;
      st.setAttribute('data-ag-prism-mascot-roam-owned', '1');
      st.textContent = ROAM_CSS;
      (d.head || d.documentElement || d.body)?.appendChild?.(st);
      return st;
    } catch {
      return null;
    }
  }

  function removeRoamStyle(doc) {
    const d = doc || (typeof document !== 'undefined' ? document : null);
    try {
      d?.getElementById?.(STYLE_ID)?.remove?.();
    } catch {}
  }

  function formatShortcutLabel(shortcut, nav) {
    const raw = String(shortcut || 'Alt+Shift+M').trim() || 'Alt+Shift+M';
    const n = nav || (typeof navigator !== 'undefined' ? navigator : null);
    const isMac = /mac/i.test(String(n?.platform || n?.userAgent || ''));
    return isMac ? raw.replace(/\bAlt\b/gi, 'Option') : raw.replace(/\bOption\b/gi, 'Alt');
  }

  function syncHabitatToggleUi(doc, recalled, zh, shortcut, nav) {
    const d = doc || (typeof document !== 'undefined' ? document : null);
    const el = d?.querySelector?.(SEL.HAB);
    if (!el) return;
    if (recalled === null) {
      el.removeAttribute?.('data-ag-roam-recalled');
      el.removeAttribute?.('title');
      return;
    }
    if (recalled) el.setAttribute?.('data-ag-roam-recalled', '1');
    else el.removeAttribute?.('data-ag-roam-recalled');
    const sc = formatShortcutLabel(shortcut, nav);
    el.setAttribute?.('title', recalled
      ? (zh ? `点击释放桌宠自由漫游（${sc}）` : `Click to release pets for roaming (${sc})`)
      : (zh ? `点击召回桌宠到输入框（${sc}）` : `Click to recall pets to composer (${sc})`));
  }

  function bindHabitatToggle(doc, onToggle, isBlocked) {
    if (!doc || typeof doc.addEventListener !== 'function') return () => {};
    const hit = (ev) => Boolean(ev?.target?.closest?.(SEL.HAB));
    const onDown = (ev) => { if (!isBlocked?.() && ev.button === 0 && hit(ev)) { ev.preventDefault?.(); ev.stopPropagation?.(); } };
    const onClick = (ev) => { if (!isBlocked?.() && hit(ev)) { ev.preventDefault?.(); ev.stopPropagation?.(); onToggle?.(); } };
    doc.addEventListener('pointerdown', onDown, true);
    doc.addEventListener('click', onClick, true);
    return () => {
      try { doc.removeEventListener('pointerdown', onDown, true); doc.removeEventListener('click', onClick, true); } catch {}
    };
  }

  function createWorkspaceDragTracker(doc, win) {
    let active = false, pending = false, sx = 0, sy = 0;
    const isPet = (t) => Boolean(t?.closest?.('.ag-roam-hit, .ag-roam-actor'));
    const isSrc = (t) => Boolean(t?.closest?.('[data-testid="conversation-row-sidebar"], [data-testid="conversation-list-sidebar"], [draggable="true"], [data-testid*="sash"]'));
    const onDown = (ev) => { if (ev.button === 0 && !isPet(ev.target) && isSrc(ev.target)) { pending = true; sx = ev.clientX || 0; sy = ev.clientY || 0; } };
    const onMove = (ev) => { if (pending && !active && Math.hypot((ev.clientX || 0) - sx, (ev.clientY || 0) - sy) >= 4) active = true; };
    const onDrag = (ev) => { if (!isPet(ev.target)) { active = true; pending = false; } };
    const onEnd = () => { active = false; pending = false; };
    const evs = [[doc, 'pointerdown', onDown, true], [win, 'pointermove', onMove, { passive: true, capture: true }], [win, 'pointerup', onEnd, true], [win, 'pointercancel', onEnd, true], [doc, 'dragstart', onDrag, true], [win, 'dragend', onEnd, true], [win, 'blur', onEnd, false]];
    evs.forEach(([t, k, fn, o]) => t?.addEventListener?.(k, fn, o));
    return {
      isActive: () => active || Boolean(doc?.querySelector?.('.ag-pp-drag-ghost')),
      dispose() { evs.forEach(([t, k, fn, o]) => { try { t?.removeEventListener?.(k, fn, Boolean(typeof o === 'object' ? o.capture : o)); } catch {} }); },
    };
  }

  function computeStagePopoverCutout(doc) {
    if (!doc || typeof doc.querySelectorAll !== 'function') return '';
    const rects = [], selC = '.card, #context-card, #speed-card, #quota-card';
    const collect = (rEl, sel) => {
      try {
        for (const el of (rEl?.querySelectorAll?.(sel) || [])) {
          if (!el || el.hidden) continue;
          const r = el.getBoundingClientRect?.();
          if (r && r.width >= 72 && r.height >= 36) rects.push(r);
        }
      } catch {}
    };
    try {
      for (const b of doc.querySelectorAll('#ag-prism-pulse-bar, #ag-pulse-status-bar, [data-ag-pulse-bar="true"]')) collect(b?.shadowRoot || b, selC);
      collect(doc, `:is(${COMP_ALL}) :is([role="dialog"],[role="menu"])`);
    } catch {}
    if (!rects.length) return '';
    const p = ['0px 0px', '100% 0px', '100% 100%', '0px 100%', '0px 0px'];
    for (const r of rects) {
      const L = Math.max(0, Math.floor(r.left) - 1), T = Math.max(0, Math.floor(r.top) - 1), R = Math.ceil(r.right) + 1, B = Math.ceil(r.bottom) + 1;
      const c = Math.min(8, Math.floor((R - L) * 0.15), Math.floor((B - T) * 0.15));
      p.push(`${L + c}px ${T}px`, `${R - c}px ${T}px`, `${R}px ${T + c}px`, `${R}px ${B - c}px`, `${R - c}px ${B}px`, `${L + c}px ${B}px`, `${L}px ${B - c}px`, `${L}px ${T + c}px`, `${L + c}px ${T}px`, '0px 0px');
    }
    return `polygon(evenodd, ${p.join(', ')})`;
  }

  function parseActiveMainKinds(mascotSpec, rigMod) {
    if (mascotSpec === 'off' || mascotSpec === false) return [];
    if (typeof rigMod?.parseMascotSpec === 'function') {
      try {
        const r = rigMod.parseMascotSpec(mascotSpec);
        const out = [];
        if (r.c > 0) out.push('clawd');
        if (r.k > 0) out.push('cat');
        if (r.d > 0) out.push('dragon');
        if (r.w > 0) out.push('whale');
        return out;
      } catch {}
    }
    const s = String(mascotSpec || 'crab');
    if (s === 'quad' || s === 'quad-minis') return ['clawd', 'cat', 'dragon', 'whale'];
    if (s.startsWith('r:')) {
      const out = [];
      if (/c[1-4]/.test(s)) out.push('clawd');
      if (/k[1-4]/.test(s)) out.push('cat');
      if (/d[1-4]/.test(s)) out.push('dragon');
      if (/w[1-4]/.test(s)) out.push('whale');
      return out;
    }
    return ['clawd', 'cat'];
  }

  function matchShortcut(ev, spec) {
    if (!ev || !spec || ev.repeat) return false;
    const parts = String(spec).toLowerCase().split('+').map((p) => p.trim()).filter(Boolean);
    if (!parts.length) return false;
    const key = parts[parts.length - 1];
    const mods = new Set(parts.slice(0, -1));
    const needMod = mods.has('mod') || mods.has('cmd') || mods.has('meta') || mods.has('ctrl');
    const hasMod = Boolean(ev.metaKey || ev.ctrlKey);
    if (needMod !== hasMod) return false;
    if (mods.has('shift') !== Boolean(ev.shiftKey)) return false;
    if ((mods.has('alt') || mods.has('option')) !== Boolean(ev.altKey)) return false;
    const code = String(ev.code || '').toLowerCase();
    const expectedCode = key.length === 1 && key >= 'a' && key <= 'z' ? `key${key}` : key;
    return code === expectedCode || String(ev.key || '').toLowerCase() === key;
  }

  const FALLBACK_COLORS = { clawd: '#d97757', cat: '#947fd6', dragon: '#d7dfef', whale: '#4e6fff' };

  function drawPetCanvas(pet, node, opts) {
    const cv = node?.canvas, ctx = node?.ctx;
    if (!cv || !ctx || !pet) return;
    const { win, art, tickIdx, idleState, actsMod, mediaMod } = opts;
    const dpr = Math.min(2, Number(win?.devicePixelRatio) || 1);
    const pw = Math.round(96 * dpr), ph = Math.round(84 * dpr);
    if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, 96, 84);
    ctx.imageSmoothingEnabled = false;
    if (art && typeof art.buildClipLayers === 'function' && typeof art.drawLayerSet === 'function') {
      const pal = art.PALETTES?.[pet.kind] || art.PALETTES?.clawd;
      const layers = art.buildClipLayers(pet.kind, pet.pose || 'idle', tickIdx, {
        sym: pet.sym || null, clipTick: Math.max(0, tickIdx - (pet.poseStartTick || 0)),
        breath: pet.state === idleState && pet.kind !== 'whale' && tickIdx % 20 >= 10,
        blink: pet.state === idleState && tickIdx % 37 === 0,
        eyeScan: pet.eyeScan || 0, earTwitch: pet.earTwitch || null, clawSnap: pet.clawSnap || null,
      });
      ctx.save();
      if (pet.mirror) { ctx.translate(48, 0); ctx.scale(-1, 1); ctx.translate(-48, 0); }
      art.drawLayerSet(ctx, 8, 16, 3, pal, layers, null, dpr);
      ctx.restore();
      const now = Date.now();
      actsMod?.drawCustomOverlays?.(ctx, pet, now);
      mediaMod?.drawMediaOverlays?.(ctx, pet, now);
      return;
    }
    ctx.fillStyle = FALLBACK_COLORS[pet.kind] || '#d97757';
    ctx.fillRect(30, 48, 36, 24);
    ctx.fillStyle = '#141413';
    ctx.fillRect(38, 54, 4, 6);
    ctx.fillRect(54, 54, 4, 6);
  }

  const { abs, max, min, round: rnd } = Math;
  const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
  const walkTo = (pet, S, x, now) => { pet.state = S.WALK_LEDGE; pet.walkTargetX = x; pet.mirror = x < pet.x; pet.pose = 'walk'; pet.stateChangedAt = now; return true; };

  const boxForPane = (t, pId) => (t?.composerBoxes || []).find((b) => b?.paneId === pId && b.ledge) || (pId === 'chat' && t?.composerLedge ? { paneId: 'chat', rect: t.composerRect, ledge: t.composerLedge } : null);

  function stepFloorComposerAscent(pet, t, phy, sm, now, opts = {}) {
    const rec = Boolean(opts.recall), box = opts.box || boxForPane(t, rec ? 'chat' : (pet?.paneId || 'chat')) || (t?.composerLedge ? { paneId: 'chat', rect: t.composerRect, ledge: t.composerLedge } : null);
    const c = box?.ledge;
    if (!pet || !c || !phy) return false;
    const S = phy.STATES, cr = box.rect, L = cr ? cr.left : c.x1, R = cr ? cr.right : c.x2, inL = pet.x < L, inR = pet.x > R;
    const walk = (x) => walkTo(pet, S, x, now);
    const safeX = (x) => (sm?.avoidHabitatX ? sm.avoidHabitatX(x, c, t, 1) : x);
    if (inL || inR) {
      const side = inL ? 'left' : 'right', H = max(0, pet.y - c.y);
      const cp = (t.panes || []).find((pn) => pn?.id === (box.paneId || 'chat'));
      const divX = inL ? (cp?.rect ? cp.rect.left : 0) : (cp?.rect ? cp.rect.right : (t.winW || 1200));
      const sideGap = inL ? (L - divX) : (divX - R), useDivWall = rec && sideGap <= 125 && H <= 115, tries = pet.recallGapTries || 0;
      if (H > 175 || (useDivWall ? tries >= 2 : tries >= 1)) {
        const wX = useDivWall ? divX : (inL ? L - 2 : R + 2), wSide = useDivWall ? side : (inL ? 'right' : 'left'), attX = wSide === 'left' ? wX + 14 : wX - 14;
        if (rec && !pet.recallWallPlan) {
          const am = (typeof window !== 'undefined' && window.__agPrismMascotRoamActs) || globalThis.__agPrismMascotRoamActs;
          pet.recallWallPlan = { stage: 'walk_wall', side, wallX: wX };
          pet.mirror = inL; pet.pose = 'gaze'; pet.poseUntil = now + 420; pet.sym = 'q'; pet.symUntil = now + 400;
          am?.triggerIdeaBulb?.(pet, now, 1100); pet.sqW = -1; pet.sqH = 1; pet.sqUntil = now + 120; pet.recallReactUntil = now + 420;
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
        phy.startJumpToLedge(pet, c, safeX(cl(pet.x, c.x1 + 22, c.x2 - 22)), now, { durationMs: 300, minApex: 34, recall: rec });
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
    phy.startJumpToLedge(pet, c, safeX(cl(pet.x, c.x1 + 22, c.x2 - 22)), now, { durationMs: 300, minApex: 34, recall: rec });
    if (rec) pet.recallReactUntil = now + 380;
    return true;
  }

  function stepCrossPanePlan(pet, t, phy, pm, sm, now) {
    const pl = pet?.crossPlan;
    if (!pl || !t || !phy || !pm || pet.recalled) return false;
    const S = phy.STATES;
    if (now > pl.until || pet.state === S.DRAG) { pet.crossPlan = null; return false; }
    if (pet.state !== S.IDLE) return false;
    const walk = (x) => walkTo(pet, S, x, now);
    const cp = pet.ledge?.kind === 'floor' ? pm.paneIdAtX(t.panes, pet.x) : (pet.ledge?.paneId || pet.paneId || pm.paneIdAtX(t.panes, pet.x));
    const div = (t.dividers || []).find((d) => d.id === pl.divId) || pm.findDividerBetween?.(t.dividers, cp, pl.targetPane);
    if (!div && cp !== pl.targetPane) { pet.crossPlan = null; return false; }
    if (cp === pl.targetPane) {
      if (pet.ledge?.kind !== 'floor') { pet.crossPlan = null; return false; }
      const tBox = boxForPane(t, pl.targetPane);
      if (tBox) return stepFloorComposerAscent(pet, t, phy, sm, now, { recall: false, box: tBox });
      const low = (t.textLedges || []).filter((l) => (l.paneId || 'chat') === pl.targetPane && pet.y - l.y >= 14 && pet.y - l.y <= 180).sort((a, b) => b.y - a.y);
      if (low.length) {
        const d = low[0], tx = phy.pickRestX(d, pet.x, d.scale || 1, 130);
        if (abs(tx - pet.x) > 130) return walk(cl(tx, 20, (t.winW || 1200) - 20));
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
        const cr = boxForPane(t, pet.ledge.paneId || cp)?.rect || t.composerRect;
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

  return { STYLE_ID, SEL, safeRect, safeCs, isElVisible, findVisibleSettingsModal, okColor, hasVisBox, ROAM_CSS, ensureRoamStyle, removeRoamStyle, formatShortcutLabel, syncHabitatToggleUi, bindHabitatToggle, createWorkspaceDragTracker, computeStagePopoverCutout, parseActiveMainKinds, matchShortcut, drawPetCanvas, stepFloorComposerAscent, stepCrossPanePlan };
});
