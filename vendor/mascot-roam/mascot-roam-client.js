// Ch30 Full-Window Text-Platforming & Semantic Mascot Roam Client
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root && typeof root === 'object') root.__agPrismMascotRoamFactory = api;
  if (typeof window !== 'undefined' && window && window !== root) window.__agPrismMascotRoamFactory = api;
})(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : this, function (G) {
  'use strict';

  const CANVAS_W = 96, CANVAS_H = 84, OX_GRID = 8, OY_GRID = 16, PX = 3, BASE_FOOT_Y = 78;

  const FALLBACK_COLORS = { clawd: '#d97757', cat: '#947fd6', dragon: '#d7dfef', whale: '#4e6fff' };

  function createMascotRoamClient(bootOpts = {}) {
    const win = bootOpts.window || bootOpts.win || (typeof window !== 'undefined' ? window : G);
    const doc = bootOpts.document || bootOpts.doc || win?.document || (typeof document !== 'undefined' ? document : null);
    const stylesMod = win?.__agPrismMascotRoamStyles || globalThis.__agPrismMascotRoamStyles;
    const viewClipMod = win?.__agPrismMascotRoamViewClip || globalThis.__agPrismMascotRoamViewClip;
    const panesMod = win?.__agPrismMascotRoamPanes || globalThis.__agPrismMascotRoamPanes;
    const terrainMod = win?.__agPrismMascotTerrain || globalThis.__agPrismMascotTerrain;
    const stackMod = win?.__agPrismMascotRoamStack || globalThis.__agPrismMascotRoamStack;
    const physicsMod = win?.__agPrismMascotRoamPhysics || globalThis.__agPrismMascotRoamPhysics;
    const brainMod = win?.__agPrismMascotBrainDirector || globalThis.__agPrismMascotBrainDirector;
    const eventsMod = win?.__agPrismMascotRoamEvents || globalThis.__agPrismMascotRoamEvents;
    const actsMod = win?.__agPrismMascotRoamActs || globalThis.__agPrismMascotRoamActs;
    const mediaMod = win?.__agPrismMascotRoamMedia || globalThis.__agPrismMascotRoamMedia;

    if (!doc || !terrainMod || !physicsMod || !brainMod) return null;

    let destroyed = false;
    let cfg = {
      mascot: String(bootOpts.mascot || 'crab'),
      mascotRoam: 'on',
      mascotRoamActivity: String(bootOpts.mascotRoamActivity || 'balanced'),
      mascotBrain: String(bootOpts.mascotBrain || 'auto'),
      mascotBrainEndpoint: String(bootOpts.mascotBrainEndpoint || 'http://127.0.0.1:11434'),
      mascotBrainModel: String(bootOpts.mascotBrainModel || 'qwen3:4b'),
      mascotRoamShortcut: String(bootOpts.mascotRoamShortcut || 'Alt+Shift+M'),
      motionLevel: String(bootOpts.motionLevel || 'ultra'),
      performanceMode: String(bootOpts.performanceMode || 'balanced'),
      ignoreReducedMotion: Boolean(bootOpts.ignoreReducedMotion),
      language: String(bootOpts.language || bootOpts.lang || 'auto'),
    };

    const cleanups = [];
    const on = (target, type, fn, opts) => {
      if (!target || typeof target.addEventListener !== 'function') return;
      target.addEventListener(type, fn, opts);
      cleanups.push(() => { try { target.removeEventListener(type, fn, opts); } catch {} });
    };

    stylesMod?.ensureRoamStyle?.(doc);
    doc.documentElement?.setAttribute?.('data-ag-prism-mascot-roam', 'on');
    doc.documentElement?.setAttribute?.('data-ag-roam-active', '1');

    const setElAttrs = (el, cls, role) => {
      el.className = cls;
      el.setAttribute('data-ag-prism-mascot-roam-owned', '1');
      if (role) { el.setAttribute('data-ag-no-i18n', ''); el.setAttribute('aria-hidden', 'true'); }
      return el;
    };
    const stageEl = setElAttrs(doc.createElement('div'), 'ag-roam-stage', 1);
    const scrollLayerEl = setElAttrs(doc.createElement('div'), 'ag-roam-scroll-layer', 1);
    const toastEl = setElAttrs(doc.createElement('div'), 'ag-roam-toast', 0);
    stageEl.appendChild(toastEl);

    (doc.body || doc.documentElement)?.appendChild?.(stageEl);

    const rpcBridge = brainMod.createBrainRpcBridge(win);
    let terrain = terrainMod.scanTerrain(doc, win);
    let pets = [], petNodes = new Map(), recalledMode = false, selectingText = false, occluded = false, viewHidden = false, paused = false;
    let rafId = 0, lastFrameAt = 0, tickIdx = 0, lastTickAt = 0, lastTerrainAt = 0, lastOccludeAt = 0, toastTimer = 0, lastViewCtx = null, lastPaneSig = '', prevPanes = [], lastStageCutout = '';
    let watchedVp = null, vpCleanup = null, lastScrollTop = 0, lastScrollAt = 0, lastScrollActiveAt = 0;
    let chatObserver = null, lastUserMsgCount = 0, wasStreaming = false, lastStreamChaseAt = 0, llmReqSeq = 0, lastLlmAt = 0, llmBackoffUntil = 0;
    let lastBrainStatus = { mode: 'tier1-local', latencyMs: 0, lastMood: 'neutral', lastError: '' };
    const cursor = { x: NaN, y: NaN, movedAt: 0 };
    const panePool = panesMod?.createPaneScrollLayerPool?.(doc, (paneId, host, dy, vel, now) => {
      if (destroyed) return;
      lastScrollActiveAt = now;
      physicsMod.handleViewportScroll(pets, terrain, terrainMod.resolveAnchorPosition, dy, vel, now, paneId);
    }) || null;
    const eventBridge = eventsMod?.createHostEventBridge?.({
      getPets: () => pets, getCfg: () => cfg, getTick: () => tickIdx,
      isReducedMotion: () => cfg.motionLevel === 'off', recordBond, scheduleSemantic: (k) => triggerSemanticReaction(k),
    }) || null;
    const nestedWatcher = viewClipMod?.createNestedScrollWatcher?.((el) => {
      if (destroyed) return;
      const now = Date.now();
      for (let i = 0; i < pets.length; i++) {
        const p = pets[i];
        if (!p.ledge || p.ledge.nestedScrollEl !== el) continue;
        const res = terrainMod.resolveAnchorPosition(p.ledge);
        if (res && res.connected) { p.y = res.y; p.ledge.y = res.y; stackMod?.syncPetScrollCoords?.(p, terrain); }
        const clip = viewClipMod.computeEffectiveClipInfo(p.ledge, terrain, win);
        const fx = viewClipMod.computePetClipAndFade(p, clip, 0);
        viewClipMod.applyPetClipVisuals(petNodes.get(p.id), fx);
        viewClipMod.maybeEvacuateClippedPet(p, fx, terrain, physicsMod, now);
      }
    }) || null;

    function showToast(msg) {
      if (destroyed || !toastEl) return;
      toastEl.textContent = String(msg || '');
      toastEl.setAttribute('data-open', '1');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => { if (!destroyed) toastEl.removeAttribute('data-open'); }, 1700);
    }
    function isZh() { return String(cfg.language || doc.documentElement?.getAttribute?.('data-ag-cs-lang') || 'zh-CN').toLowerCase().startsWith('zh'); }
    function recordBond(id, kind) { try { const b = win?.__agPrismMascotBond || globalThis.__agPrismMascotBond; b?.record?.(id, kind) ?? b?.recordInteraction?.(id, kind); } catch {} }
    function getArt() { return win?.__agPrismMascotArt || globalThis.__agPrismMascotArt || win?.__agDualMascotRig?.mascotArt || null; }

    function drawPetCanvas(pet, node) {
      stylesMod?.drawPetCanvas?.(pet, node, { win, art: getArt(), tickIdx, idleState: physicsMod.STATES.IDLE, actsMod, mediaMod });
    }

    function createPetNode(pet) {
      const wrap = doc.createElement('div');
      wrap.className = 'ag-roam-actor'; wrap.setAttribute('data-roam-pet', pet.kind); wrap.setAttribute('data-ag-prism-mascot-roam-owned', '1');
      const cv = doc.createElement('canvas');
      cv.className = 'ag-roam-canvas'; cv.width = CANVAS_W; cv.height = CANVAS_H; wrap.appendChild(cv);
      const hit = doc.createElement('div');
      hit.className = 'ag-roam-hit'; hit.setAttribute('role', 'button'); hit.setAttribute('tabindex', '-1'); hit.setAttribute('aria-label', pet.kind); wrap.appendChild(hit);
      const node = { wrap, canvas: cv, ctx: typeof cv.getContext === 'function' ? cv.getContext('2d') : null, hit, inVpParent: false, lastKey: '' };

    // Pointer drag, poke, pet (hold), right-click feed
    let downX = 0, downY = 0, lastX = 0, lastY = 0, lastT = 0, petHoldTimer = 0, petHoldFired = false, activePid = null;

      const onPtrMove = (ev) => {
        if (activePid !== null && ev.pointerId !== activePid) return;
        const now = Date.now();
        const dx = ev.clientX - downX;
        const dy = ev.clientY - downY;
        if (!pet.dragMoved && Math.hypot(dx, dy) > 5) {
          pet.dragMoved = true;
          clearTimeout(petHoldTimer);
          stackMod?.dismountRidersOf?.(pet, pets, terrain, physicsMod, now);
          pet.stackedOn = null; pet.stackUntil = 0; pet.state = physicsMod.STATES.DRAG;
          pet.ledge = null; pet.wall = null; pet.inViewport = false;
          pet.recalled = false; pet.recallTargetX = null; pet.recallSaluted = false;
          pet.recallGapTries = 0; pet.recallWallPlan = null; pet.crossPlan = null;
          mediaMod?.clearPetImageState?.(pet);
          wrap.setAttribute('data-dragging', '1');
        }
        if (!pet.dragMoved) return;
        const dt = Math.max(8, now - lastT) / 1000;
        const rawX = ev.clientX;
        const rawY = ev.clientY + 14 * pet.scale;
        const cl = stackMod?.clampDragOutsideComposer?.(pet, rawX, rawY, terrain, now) || { x: rawX, y: rawY, blocked: false };
        const nx = cl.x, ny = cl.y;
        pet.vx = cl.cornerSlip ? pet.vx * 0.4 : pet.vx * 0.45 + ((nx - lastX) / dt) * 0.55;
        pet.vy = cl.cornerSlip ? pet.vy * 0.4 : pet.vy * 0.45 + ((ny - lastY) / dt) * 0.55;
        pet.x = nx;
        pet.y = ny;
        pet.rot = cl.blocked ? 0 : Math.max(-18, Math.min(18, -pet.vx * 0.03));
        if (!cl.blocked) { panesMod?.evalUniversalBoundaryJelly?.(pet, lastX, lastY, terrain?.boundaries || [], now); actsMod?.trackDragShake?.(pet, pet.vx, now); }
        lastX = nx;
        lastY = ny;
        lastT = now;
      };

      const onPtrUp = (ev) => {
        if (activePid !== null && ev && ev.pointerId !== undefined && ev.pointerId !== activePid) return;
        clearTimeout(petHoldTimer);
        win.removeEventListener('pointermove', onPtrMove); win.removeEventListener('pointerup', onPtrUp); win.removeEventListener('pointercancel', onPtrUp);
        wrap.removeAttribute('data-dragging');
        const wasMoved = pet.dragMoved; pet.dragMoved = false; activePid = null;
        const now = Date.now();
        if (wasMoved) {
          terrain = terrainMod.scanTerrain(doc, win);
          if (!stackMod?.releaseCompressedDrag?.(pet, terrain, physicsMod, now)) {
            pet.jellySx = 1; pet.jellySy = 1; pet.jellySkew = 0;
            if (!mediaMod?.tryHandleImageDrop?.(pet, terrain, pet.vx, pet.vy, now, physicsMod)) physicsMod.releaseDrag(pet, pet.vx, pet.vy, terrain, now);
          }
          recordBond('drag_social', pet.kind);
        } else if (!petHoldFired && ev && ev.type === 'pointerup') {
          const pk = actsMod?.handlePoke?.(pet, now, tickIdx);
          if (!pk) { pet.pose = 'wow'; pet.poseUntil = now + 900; pet.sym = 'spark'; pet.symUntil = now + 900; pet.lastActivityAt = now; }
          recordBond(pk?.bondId || 'poke', pet.kind);
        }
      };

      const onPtrDown = (ev) => {
        if (ev.button !== 0 || selectingText) return;
        ev.stopPropagation(); ev.preventDefault();
        activePid = ev.pointerId ?? null; lastT = Date.now();
        downX = lastX = ev.clientX; downY = lastY = ev.clientY;
        pet.vx = pet.vy = pet.dragElasticUntil = pet.jellyLean = pet.recoilBounces = pet.recoilSettle = 0;
        pet.dragMoved = petHoldFired = false; pet.dragLockSide = pet.dragPress = pet.jellyAngle = null;
        pet.jellyN = pet.jellyT = 1;
        petHoldTimer = setTimeout(() => {
          if (!pet.dragMoved && !destroyed) {
            petHoldFired = true;
            const n = Date.now();
            if (actsMod?.handlePetHold) actsMod.handlePetHold(pet, n, tickIdx);
            else { pet.pose = 'pet'; pet.poseUntil = n + 1200; pet.sym = 'heart'; pet.symUntil = n + 1200; pet.lastActivityAt = n; }
            recordBond('pet', pet.kind);
          }
        }, 360);
        win.addEventListener('pointermove', onPtrMove, { passive: true });
        win.addEventListener('pointerup', onPtrUp); win.addEventListener('pointercancel', onPtrUp);
      };

      const onCtx = (ev) => {
        ev.preventDefault(); ev.stopPropagation();
        const now = Date.now();
        if (actsMod?.handleRandomFeed) { const fd = actsMod.handleRandomFeed(pet, pets, terrain, physicsMod, now, tickIdx); recordBond(fd.bondId || 'feed_donut', pet.kind); }
        else { pet.pose = 'feedDonut'; pet.poseUntil = now + 2200; pet.sym = 'heart'; pet.symUntil = now + 2200; pet.lastActivityAt = now; recordBond('feed_donut', pet.kind); }
      };

      hit.addEventListener('pointerdown', onPtrDown);
      hit.addEventListener('contextmenu', onCtx);
      node.cleanup = () => {
        clearTimeout(petHoldTimer);
        hit.removeEventListener('pointerdown', onPtrDown); hit.removeEventListener('contextmenu', onCtx);
        win.removeEventListener('pointermove', onPtrMove); win.removeEventListener('pointerup', onPtrUp); win.removeEventListener('pointercancel', onPtrUp);
        wrap.remove();
      };

      stageEl.appendChild(wrap);
      return node;
    }

    function syncRoster() {
      const rigMod = win?.__agDualMascotRig || globalThis.__agDualMascotRig;
      const desiredKinds = stylesMod?.parseActiveMainKinds ? stylesMod.parseActiveMainKinds(cfg.mascot, rigMod) : ['clawd', 'cat'];
      const desiredSet = new Set(desiredKinds);

      // Remove dropped pets
      pets = pets.filter((p) => {
        if (desiredSet.has(p.kind)) return true;
        const node = petNodes.get(p.id);
        node?.cleanup?.();
        petNodes.delete(p.id);
        return false;
      });

      const homeLedge = terrain.composerLedge || terrain.floorLedge;
      const now = Date.now();
      const rightEdge = homeLedge
        ? (terrain.habitatRect ? Math.max(homeLedge.x1 + 24, Math.min(homeLedge.x2 - 18, terrain.habitatRect.left - 20)) : homeLedge.x2 - 26)
        : 480;
      const cozyGap = homeLedge && desiredKinds.length > 1
        ? Math.min(48, Math.max(24, Math.floor(Math.max(0, rightEdge - (homeLedge.x1 + 18)) / (desiredKinds.length - 1))))
        : 48;
      for (let i = 0; i < desiredKinds.length; i++) {
        const kind = desiredKinds[i];
        if (pets.some((p) => p.kind === kind)) continue;
        const startX = homeLedge ? Math.max(homeLedge.x1 + 18, rightEdge - (desiredKinds.length - 1 - i) * cozyGap) : 220 + i * 52;
        const startY = homeLedge ? homeLedge.y : terrain.winH - 4;
        const pet = physicsMod.createPetEntity(`roam-${kind}`, kind, startX, startY, { ledge: homeLedge, now });
        pet.nextDecisionAt = now + 4800 + i * 3600;
        if (recalledMode) pet.recalled = true;
        pets.push(pet);
        petNodes.set(pet.id, createPetNode(pet));
      }
    }

    function syncVpClipBounds() {
      if (panePool && terrain?.panes?.length) {
        panePool.syncPanes(terrain.panes, occluded, viewHidden);
        if (scrollLayerEl.parentElement) { try { scrollLayerEl.parentElement.removeAttribute?.('data-ag-roam-scroll-host'); scrollLayerEl.remove(); } catch {} }
        return;
      }
      const vpEl = terrain?.viewportEl || null;
      if (vpEl && scrollLayerEl.parentElement !== vpEl) {
        if (scrollLayerEl.parentElement) try { scrollLayerEl.parentElement.removeAttribute?.('data-ag-roam-scroll-host'); } catch {}
        try { vpEl.setAttribute('data-ag-roam-scroll-host', '1'); vpEl.appendChild(scrollLayerEl); } catch {}
      } else if (!vpEl && scrollLayerEl.parentElement) {
        try { scrollLayerEl.parentElement.removeAttribute?.('data-ag-roam-scroll-host'); scrollLayerEl.remove(); } catch {}
      }
    }

    function syncStageCutout() {
      const cut = uiDragTracker?.isActive?.() ? '' : (stylesMod?.computeStagePopoverCutout?.(doc) || '');
      if (cut !== lastStageCutout) { lastStageCutout = cut; stageEl.style.clipPath = cut; }
    }

    function syncWorkspaceOcclusion() {
      syncStageCutout();
      const next = Boolean(terrainMod.isMainWorkspaceOccluded?.(doc, win));
      if (next !== occluded) {
        occluded = next;
        panePool?.setFlag?.('data-occluded', occluded);
        if (occluded) { stageEl.setAttribute('data-occluded', '1'); scrollLayerEl.setAttribute('data-occluded', '1'); }
        else { stageEl.removeAttribute('data-occluded'); scrollLayerEl.removeAttribute('data-occluded'); }
      }
      if (!viewClipMod) return;
      const nextCtx = viewClipMod.detectViewContext(doc, win, terrain);
      const overModal = Boolean(!occluded && (nextCtx.inSettingsModal || terrain?.inSettingsModal));
      if (overModal) stageEl.setAttribute('data-over-modal', '1'); else stageEl.removeAttribute('data-over-modal');
      const livePanes = panesMod?.detectPanesAndDividers?.(doc, win)?.panes || [];
      const nextPaneSig = livePanes.map((p) => `${p.id}:${Math.round(p.rect.left / 8)}:${Math.round(p.rect.width / 8)}`).join('|');
      const viewChanged = !lastViewCtx || lastViewCtx.mode !== nextCtx.mode || lastViewCtx.convKey !== nextCtx.convKey;
      const layoutChanged = Boolean(lastPaneSig && nextPaneSig && nextPaneSig !== lastPaneSig);
      if (viewChanged || layoutChanged) {
        for (let i = 0; i < pets.length; i++) if (pets[i].inViewport) stackMod?.screenFromScrollCoords?.(pets[i], terrain);
        const oldPanes = prevPanes;
        terrain = terrainMod.scanTerrain(doc, win);
        syncVpClipBounds();
        attachViewportScrollWatcher();
        if (viewChanged) {
          const freshCtx = viewClipMod.detectViewContext(doc, win, terrain);
          const tr = viewClipMod.applyViewTransition(lastViewCtx, freshCtx, pets, terrain, physicsMod, stageEl, scrollLayerEl, Date.now());
          viewHidden = tr.hidden;
          panePool?.setFlag?.('data-view-hidden', viewHidden);
          lastViewCtx = freshCtx;
        } else if (layoutChanged && panesMod) {
          panesMod.handlePaneLayoutChange(oldPanes, terrain.panes, terrain.dividers, pets, terrain, physicsMod, Date.now());
        }
        prevPanes = terrain.panes || [];
        lastPaneSig = nextPaneSig;
      } else if (!lastPaneSig && nextPaneSig) {
        prevPanes = terrain.panes || [];
        lastPaneSig = nextPaneSig;
      }
    }

    function attachViewportScrollWatcher() {
      syncVpClipBounds();
      if (panePool && terrain?.panes?.length) {
        if (vpCleanup) { vpCleanup(); vpCleanup = null; watchedVp = null; }
        return;
      }
      const vpEl = terrain?.viewportEl || null;
      if (vpEl === watchedVp) return;
      if (vpCleanup) { vpCleanup(); vpCleanup = null; }
      watchedVp = vpEl;
      if (!vpEl || typeof vpEl.addEventListener !== 'function') return;
      lastScrollTop = vpEl.scrollTop || 0;
      lastScrollAt = Date.now();
      const onScroll = () => {
        if (destroyed || !watchedVp) return;
        const now = Date.now(), curTop = watchedVp.scrollTop || 0, dy = curTop - lastScrollTop;
        const vel = dy / Math.max(0.016, (now - lastScrollAt) / 1000);
        lastScrollTop = curTop; lastScrollAt = now; lastScrollActiveAt = now;
        physicsMod.handleViewportScroll(pets, terrain, terrainMod.resolveAnchorPosition, dy, vel, now, 'chat');
      };
      vpEl.addEventListener('scroll', onScroll, { passive: true });
      vpCleanup = () => { try { vpEl.removeEventListener('scroll', onScroll); } catch {} };
    }

    function triggerSemanticReaction(triggerKind) {
      if (destroyed || recalledMode || cfg.mascotBrain === 'off' || !pets.length) return;
      const now = Date.now();
      terrain = terrainMod.scanTerrain(doc, win);
      syncVpClipBounds();
      attachViewportScrollWatcher();

      const turns = brainMod.extractRecentTurns(doc, 4);
      const ledges = (terrain.textLedges || []).filter((l) => (l.paneId || 'chat') === 'chat');
      const petKinds = pets.map((p) => p.kind);
      if (!turns.length && !ledges.length) return;

      // Tier 1: Zero-latency local heuristic reaction immediately
      const localPlan = brainMod.analyzeLocalContext(turns, ledges, { petKinds });
      const validLocal = brainMod.validateBehaviorPlan(localPlan, petKinds, ledges);
      if (validLocal) {
        brainMod.executeBehaviorPlan(validLocal, pets, terrain, physicsMod, now);
        lastBrainStatus = { mode: 'tier1-local', latencyMs: 1, lastMood: validLocal.mood, lastError: '' };
      }

      // Tier 2: Async lightweight LLM brain when mode === 'auto' (with smart 3m backoff on missing model / offline endpoint)
      if (cfg.mascotBrain !== 'auto') return;
      if (now < llmBackoffUntil || now - lastLlmAt < 1800) return;
      lastLlmAt = now;
      const seq = ++llmReqSeq;
      const lines = brainMod.compactLineCatalog(ledges, 16);

      rpcBridge.call('analyze', { trigger: triggerKind, turns, lines, petKinds, endpoint: cfg.mascotBrainEndpoint || 'http://127.0.0.1:11434', model: cfg.mascotBrainModel || 'qwen3:4b' }, 9000).then((res) => {
        if (destroyed || recalledMode || seq !== llmReqSeq) return;
        if (!res || !res.ok || !res.plan) {
          const errStr = String(res?.error || '');
          lastBrainStatus = { ...lastBrainStatus, lastError: errStr };
          if (/model_not_installed|http_404|ECONNREFUSED|fetch_failed|timeout|aborted/i.test(errStr)) llmBackoffUntil = Date.now() + 180000;
          return;
        }
        llmBackoffUntil = 0;
        const freshTerrain = terrainMod.scanTerrain(doc, win);
        terrain = freshTerrain;
        const freshChatLedges = (freshTerrain.textLedges || []).filter((l) => (l.paneId || 'chat') === 'chat');
        const validLlm = brainMod.validateBehaviorPlan({ ...res.plan, source: 'tier2-llm' }, petKinds, freshChatLedges);
        if (validLlm) {
          brainMod.executeBehaviorPlan(validLlm, pets, freshTerrain, physicsMod, Date.now());
          lastBrainStatus = { mode: `tier2:${res.provider || 'llm'}:${res.model || cfg.mascotBrainModel}`, latencyMs: Number(res.latencyMs) || 0, lastMood: validLlm.mood, lastError: '' };
        }
      }).catch(() => {});
    }

    function checkChatActivity(now) {
      const userMsgs = doc.querySelectorAll?.('[data-testid="user-message"]');
      const userCount = userMsgs ? userMsgs.length : 0;
      if (lastUserMsgCount > 0 && userCount > lastUserMsgCount) {
        lastUserMsgCount = userCount;
        triggerSemanticReaction('user-send');
      } else if (lastUserMsgCount === 0) {
        lastUserMsgCount = userCount;
      }

      const streamingNow = doc.documentElement?.getAttribute?.('data-ag-cs-stream-active') === '1';
      if (streamingNow && !recalledMode && now - lastStreamChaseAt > 5600) {
        lastStreamChaseAt = now;
        terrain = terrainMod.scanTerrain(doc, win);
        const ledges = (terrain.textLedges || []).filter((l) => (l.paneId || 'chat') === 'chat');
        if (ledges.length && pets.length) {
          const campKind = eventsMod?.CAMP_TO_KIND?.[String(eventBridge?.getHostState?.()?.camp || '').toLowerCase()] || '';
          const idleChat = pets.filter((p) => p.state === physicsMod.STATES.IDLE && (p.ledge?.paneId || p.paneId || 'chat') === 'chat' && !p.imagePhoto && !p.imageSwim);
          const chaser = idleChat.find((p) => p.kind !== campKind) || idleChat[0] || null;
          if (chaser) {
            const newest = ledges[ledges.length - 1];
            physicsMod.navigateToLedge(chaser, newest, physicsMod.pickRestX(newest, chaser.x, newest.scale || 1, physicsMod.MAX_SINGLE_HOP_DX), now, {
              terrain,
              onLandPose: chaser.kind === 'dragon' ? 'cheerSticks' : 'readAlong',
              onLandSym: chaser.kind === 'dragon' ? 'spark' : 'note',
              onLandDur: 2200,
            });
          }
        }
      }
      if (wasStreaming && !streamingNow) {
        if (eventBridge) eventBridge.onStreamAttrChange(false);
        else triggerSemanticReaction('assistant-complete');
      } else if (streamingNow && !wasStreaming && eventBridge) {
        eventBridge.onStreamAttrChange(true);
      }
      wasStreaming = streamingNow;
    }

    const emitRoamState = () => {
      try { if (typeof win?.dispatchEvent === 'function' && typeof win?.CustomEvent === 'function') win.dispatchEvent(new win.CustomEvent('ag-prism:roam-state-changed', { detail: { recalled: recalledMode, status: recalledMode ? 'recalled' : 'roaming' } })); } catch {}
    };

    function recallToComposer() {
      recalledMode = true;
      terrain = terrainMod.scanTerrain(doc, win);
      eventsMod?.startActiveRecall?.(pets, terrain, physicsMod, panesMod, stackMod, Date.now());
      const sc = stylesMod?.formatShortcutLabel ? stylesMod.formatShortcutLabel(cfg.mascotRoamShortcut, win?.navigator) : (cfg.mascotRoamShortcut || 'Alt+Shift+M');
      stylesMod?.syncHabitatToggleUi?.(doc, true, isZh(), cfg.mascotRoamShortcut, win?.navigator);
      emitRoamState();
      showToast(isZh() ? `桌宠正在归位集合（点击摆件或按 ${sc} 恢复漫游）` : `Pets heading home to composer (click prop or ${sc} to release)`);
    }

    function releaseRoaming() {
      recalledMode = false;
      const now = Date.now();
      for (let i = 0; i < pets.length; i++) { const p = pets[i]; p.recalled = p.recallSaluted = false; p.recallTargetX = p.recallWallPlan = null; p.recallGapTries = 0; p.nextDecisionAt = now + 2600 + i * 2400; }
      stylesMod?.syncHabitatToggleUi?.(doc, false, isZh(), cfg.mascotRoamShortcut, win?.navigator);
      emitRoamState();
      showToast(isZh() ? '桌宠已恢复全窗口自由漫游' : 'Pets released for free roaming');
    }
    function toggleRecall() { if (recalledMode) releaseRoaming(); else recallToComposer(); }

    // Text selection click-through guard (zero interference with copy/links)
    const syncSelecting = () => {
      try {
        const sel = win.getSelection?.();
        const active = Boolean(sel && !sel.isCollapsed && String(sel).trim().length > 0);
        if (active !== selectingText) {
          selectingText = active;
          if (active) doc.documentElement?.setAttribute?.('data-ag-roam-selecting', '1');
          else doc.documentElement?.removeAttribute?.('data-ag-roam-selecting');
        }
      } catch {}
    };
    on(doc, 'selectionchange', syncSelecting, { passive: true });
    on(doc, 'pointerup', () => setTimeout(() => { syncSelecting(); syncStageCutout(); }, 30), { passive: true });
    on(doc, 'click', () => { syncStageCutout(); setTimeout(syncStageCutout, 45); }, { passive: true, capture: true });

    // Recall shortcut (default Alt+Shift+M)
    on(win, 'keydown', (ev) => {
      if (!destroyed && stylesMod?.matchShortcut?.(ev, cfg.mascotRoamShortcut || 'Alt+Shift+M')) { ev.preventDefault(); ev.stopPropagation(); toggleRecall(); }
    }, true);
    const uiDragTracker = stylesMod?.createWorkspaceDragTracker ? stylesMod.createWorkspaceDragTracker(doc, win) : null;
    if (uiDragTracker) cleanups.push(() => uiDragTracker.dispose());
    if (stylesMod?.bindHabitatToggle) cleanups.push(stylesMod.bindHabitatToggle(doc, toggleRecall, () => destroyed || selectingText));
    on(doc, 'dblclick', (ev) => {
      const t = ev.target;
      if (!destroyed && t?.closest?.('[data-testid="agent-input-box"]') && !t.closest('[contenteditable="true"], textarea, input, button, .ag-v2-habitat-prop')) toggleRecall();
    });

    on(win, 'pointermove', (ev) => { cursor.x = ev.clientX; cursor.y = ev.clientY; cursor.movedAt = Date.now(); }, { passive: true });
    on(win, 'resize', () => { if (!destroyed) { terrain = terrainMod.scanTerrain(doc, win); syncVpClipBounds(); syncWorkspaceOcclusion(); } }, { passive: true });
    on(win, 'popstate', () => { if (!destroyed) setTimeout(() => { if (!destroyed) syncWorkspaceOcclusion(); }, 60); }, { passive: true });
    on(win, 'hashchange', () => { if (!destroyed) syncWorkspaceOcclusion(); }, { passive: true });
    on(doc, 'visibilitychange', () => { paused = Boolean(doc.hidden); });

    // MutationObserver for chat turns + stream-active attr
    if (typeof MutationObserver === 'function' && doc.body) {
      let mutTimer = 0;
      chatObserver = new MutationObserver(() => {
        if (destroyed || mutTimer) return;
        mutTimer = setTimeout(() => { mutTimer = 0; if (!destroyed) checkChatActivity(Date.now()); }, 280);
      });
      chatObserver.observe(doc.body, { childList: true, subtree: true });
      let attrObserver = null;
      if (doc.documentElement && eventBridge) {
        attrObserver = new MutationObserver(() => {
          if (destroyed) return;
          const active = doc.documentElement?.getAttribute?.('data-ag-cs-stream-active') === '1';
          wasStreaming = active;
          eventBridge.onStreamAttrChange(active);
        });
        attrObserver.observe(doc.documentElement, { attributes: true, attributeFilter: ['data-ag-cs-stream-active'] });
      }
      cleanups.push(() => { clearTimeout(mutTimer); try { chatObserver.disconnect(); } catch {} try { attrObserver?.disconnect?.(); } catch {} });
    }

    function renderLoop(ts) {
      if (destroyed) return;
      rafId = win.requestAnimationFrame(renderLoop);
      if (paused) return;

      const now = Date.now();
      const dtSec = lastFrameAt ? (ts - lastFrameAt) / 1000 : 0.016;
      lastFrameAt = ts;

      if (now - lastOccludeAt >= 60) {
        lastOccludeAt = now;
        syncWorkspaceOcclusion();
      }
      if (occluded || viewHidden) return;

      // Refresh terrain periodically when idle
      const isActivelyScrolling = now - lastScrollActiveAt < 180;
      if (!isActivelyScrolling && now - lastTerrainAt >= 900) {
        lastTerrainAt = now;
        terrain = terrainMod.scanTerrain(doc, win);
        syncVpClipBounds();
        attachViewportScrollWatcher();
        checkChatActivity(now);
      }

      const tickChanged = now - lastTickAt >= 100;
      if (tickChanged) {
        lastTickAt = now;
        tickIdx = (tickIdx + 1) % 100000;
      }

      const vp = terrain?.vpRect;
      const hasLegacyScrollHost = Boolean(terrain?.viewportEl && scrollLayerEl.parentElement === terrain.viewportEl);
      for (let i = 0; i < pets.length; i++) {
        const pet = pets[i];
        const prevX = pet.x, prevY = pet.y;
        const pPaneId = pet.paneId || pet.ledge?.paneId || 'chat';
        const pLayer = panePool?.getLayer?.(pPaneId) || (pPaneId === 'chat' && hasLegacyScrollHost ? scrollLayerEl : null);
        const pScrolling = panePool ? panePool.isPaneScrolling(pPaneId, now) : isActivelyScrolling;
        if (pet.imagePhoto || pet.imageSwim) {
          mediaMod?.stepPetMedia?.(pet, dtSec, terrain, physicsMod, cursor, now);
        } else if (pScrolling && pet.inViewport && pLayer && (pet.state === physicsMod.STATES.IDLE || pet.state === physicsMod.STATES.SLEEP_ON_LINE || pet.state === physicsMod.STATES.WAKE_ON_SCROLL)) {
          stackMod?.screenFromScrollCoords?.(pet, terrain);
        } else {
          physicsMod.stepPet(pet, dtSec, terrain, terrainMod.resolveAnchorPosition, pets, { now, activity: cfg.mascotRoamActivity, paused: paused || cfg.motionLevel === 'off' });
          mediaMod?.stepPetMedia?.(pet, dtSec, terrain, physicsMod, cursor, now);
        }
        if (pet.state !== physicsMod.STATES.DRAG) {
          panesMod?.evalUniversalBoundaryJelly?.(pet, prevX, prevY, terrain?.boundaries || [], now);
        }
        if (pet.recalled) eventsMod?.stepRecallHoming?.(pet, terrain, physicsMod, panesMod, stackMod, now);
        else if (pet.crossPlan) stylesMod?.stepCrossPanePlan?.(pet, terrain, physicsMod, panesMod, stackMod, now);
        stackMod?.enforceComposerKeepOut?.(pet, terrain, physicsMod, now, prevX, prevY);
        actsMod?.stepSpecialStates?.(pet, now, tickIdx);
      }

      eventBridge?.syncStreamingIdlePoses?.(now);
      if (tickChanged) { actsMod?.stepSocialMicroScenes?.(pets, terrain, physicsMod, now, tickIdx); actsMod?.stepCursorCuriosity?.(pets, cursor, now, tickIdx); }
      stackMod?.resolvePetOverlapAndStacking?.(pets, terrain, physicsMod, now);
      nestedWatcher?.sync?.(pets);

      const uiDragging = Boolean(uiDragTracker?.isActive?.());
      if (uiDragging) stageEl.setAttribute('data-ui-drag', '1'); else stageEl.removeAttribute('data-ui-drag');
      for (let i = 0; i < pets.length; i++) {
        const pet = pets[i];
        const node = petNodes.get(pet.id);
        if (!node) continue;
        const pPaneId = pet.paneId || pet.ledge?.paneId || 'chat';
        const pLayer = panePool?.getLayer?.(pPaneId) || (pPaneId === 'chat' && hasLegacyScrollHost && vp ? scrollLayerEl : null);
        const S = physicsMod.STATES;
        const wantVp = Boolean(!uiDragging && pet.inViewport && pLayer && pet.state !== S.DRAG && pet.state !== S.JUMP_ARC && pet.state !== S.FALL_GLIDE && pet.state !== S.TOSS_BALLISTIC && pet.state !== S.SQUEEZE_DIVIDER && pet.state !== S.WEDGE_GAP);
        const targetParent = wantVp ? pLayer : stageEl;
        if (node.parentEl !== targetParent) {
          node.parentEl = targetParent;
          node.inVpParent = wantVp;
          if (wantVp) { stackMod?.syncPetScrollCoords?.(pet, terrain); node.wrap.setAttribute('data-in-vp', '1'); }
          else { stackMod?.screenFromScrollCoords?.(pet, terrain); node.wrap.removeAttribute('data-in-vp'); }
          targetParent.appendChild(node.wrap);
        }

        const hopFx = eventsMod?.evalInPlaceHop?.(pet, now) || { offsetY: 0, sqW: 0, sqH: 0 };
        const pop = panesMod?.evalJellyPop?.(pet, now) || { sx: 1, sy: 1, skew: 0 };
        const drawX = (wantVp ? pet.scrollX : pet.x) - CANVAS_W * 0.5;
        const whaleBob = (pet.kind === 'whale' && pet.state === physicsMod.STATES.IDLE && (!pet.poseUntil || now >= pet.poseUntil))
          ? -(0.5 - 0.5 * Math.cos(((now % 2000) / 2000) * Math.PI * 2)) * 2.5 : 0;
        const drawY = (wantVp ? pet.scrollY : pet.y) - BASE_FOOT_Y + hopFx.offsetY + whaleBob;
        const tf = stackMod?.buildActorTransform
          ? stackMod.buildActorTransform(pet, drawX, drawY, pop, hopFx)
          : `translate3d(${drawX.toFixed(1)}px,${drawY.toFixed(1)}px,0) scale(${(pet.scale || 1).toFixed(3)})`;
        if (node.lastTf !== tf) { node.lastTf = tf; node.wrap.style.transform = tf; }
        if (viewClipMod) {
          const clipLedge = pet.ledge || mediaMod?.resolveMediaClipLedge?.(pet, terrain);
          if (wantVp && clipLedge) {
            const clipInfo = viewClipMod.computeEffectiveClipInfo(clipLedge, terrain, win);
            const fx = viewClipMod.computePetClipAndFade(pet, clipInfo, hopFx.offsetY);
            viewClipMod.applyPetClipVisuals(node, fx);
            if (pet.ledge) viewClipMod.maybeEvacuateClippedPet(pet, fx, terrain, physicsMod, now);
          } else {
            viewClipMod.applyPetClipVisuals(node, null);
          }
        }

        mediaMod?.applyPetMediaVisuals?.(pet, node, terrain, doc, now);
        const animOverlay = Boolean(actsMod?.hasActiveOverlay?.(pet, now) || mediaMod?.hasActiveMediaOverlay?.(pet, now));
        const frameKey = `${pet.pose}|${pet.sym || ''}|${pet.mirror ? 1 : 0}|${pet.eyeScan || 0}|${tickChanged ? tickIdx : -1}`;
        if (tickChanged || frameKey !== node.lastKey || (animOverlay && ((pet.dizzyUntil || 0) > now || (pet.bubblePopUntil || 0) > now || mediaMod?.hasActiveMediaOverlay?.(pet, now)))) {
          node.lastKey = frameKey;
          drawPetCanvas(pet, node);
        }
      }
    }

    syncVpClipBounds();
    attachViewportScrollWatcher();
    syncRoster();
    syncWorkspaceOcclusion();
    stylesMod?.syncHabitatToggleUi?.(doc, recalledMode, isZh(), cfg.mascotRoamShortcut, win?.navigator);
    if (typeof win.requestAnimationFrame === 'function') rafId = win.requestAnimationFrame(renderLoop);

    return {
      sync(nextCfg = {}) {
        if (destroyed) return;
        const prevAct = cfg.mascotRoamActivity;
        const brainChanged = (nextCfg.mascotBrainEndpoint !== undefined && nextCfg.mascotBrainEndpoint !== cfg.mascotBrainEndpoint) ||
          (nextCfg.mascotBrainModel !== undefined && nextCfg.mascotBrainModel !== cfg.mascotBrainModel) ||
          (nextCfg.mascotBrain !== undefined && nextCfg.mascotBrain !== cfg.mascotBrain);
        cfg = { ...cfg, ...nextCfg };
        if (brainChanged) llmBackoffUntil = 0;
        if (cfg.mascotRoamActivity !== prevAct) {
          const preset = physicsMod.ACTIVITY_PRESETS?.[cfg.mascotRoamActivity] || physicsMod.ACTIVITY_PRESETS?.balanced;
          const capMs = preset ? Math.round(preset.roamIntervalMs[1] * 0.45) : 6000;
          const now = Date.now();
          for (let i = 0; i < pets.length; i++) if (pets[i].nextDecisionAt > now + capMs) pets[i].nextDecisionAt = now + 900 + i * 750;
        }
        terrain = terrainMod.scanTerrain(doc, win);
        syncVpClipBounds();
        attachViewportScrollWatcher();
        syncRoster();
      },
      recallToComposer,
      releaseRoaming,
      toggleRecall,
      interactPet(kind, action = 'pet') {
        const pet = pets.find((p) => p.kind === kind);
        if (!pet || destroyed) return false;
        const now = Date.now();
        if (action === 'feed') { const fd = actsMod?.handleRandomFeed?.(pet, pets, terrain, physicsMod, now, tickIdx); recordBond(fd?.bondId || 'feed_donut', pet.kind); return true; }
        if (action === 'poke') { const pk = actsMod?.handlePoke?.(pet, now, tickIdx); recordBond(pk?.bondId || 'poke', pet.kind); return true; }
        actsMod?.handlePetHold?.(pet, now, tickIdx); recordBond('pet', pet.kind); return true;
      },
      triggerReaction: triggerSemanticReaction,
      onHostEvent: (name, payload) => eventBridge?.onHostEvent?.(name, payload) || false,
      onHostState: (state) => eventBridge?.onHostState?.(state),
      onUserType: (text) => eventBridge?.onUserType?.(text),
      probeModels() { llmBackoffUntil = 0; return rpcBridge.call('probe-models', { endpoint: cfg.mascotBrainEndpoint || 'http://127.0.0.1:11434' }, 6000); },
      testBrainConnection() { llmBackoffUntil = 0; return rpcBridge.call('test-connection', { endpoint: cfg.mascotBrainEndpoint || 'http://127.0.0.1:11434', model: cfg.mascotBrainModel || 'qwen3:4b' }, 10000); },
      getStatus() { return { status: destroyed ? 'destroyed' : recalledMode ? 'recalled' : 'roaming', petCount: pets.length, ledgeCount: terrain?.textLedges?.length || 0, brain: { ...lastBrainStatus } }; },
      getDebugState() {
        return {
          destroyed, recalledMode, viewHidden, viewCtx: lastViewCtx ? { ...lastViewCtx } : null, cfg: { ...cfg }, brain: { ...lastBrainStatus },
          hostState: eventBridge?.getHostState?.() || null,
          terrain: {
            viewMode: terrain?.viewMode || 'chat',
            panes: (terrain?.panes || []).map((p) => p.id),
            dividers: (terrain?.dividers || []).map((d) => ({ id: d.id, x: d.x })),
            textLedgeCount: terrain?.textLedges?.length || 0,
            imageFrameCount: terrain?.imageFrames?.length || 0,
            totalLedgeCount: terrain?.ledges?.length || 0,
          },
          pets: pets.map((p) => ({ id: p.id, kind: p.kind, paneId: p.paneId || 'chat', state: p.state, x: Math.round(p.x), y: Math.round(p.y), scale: Math.round(p.scale * 100) / 100, pose: p.pose, sym: p.sym, inViewport: p.inViewport, viewDocked: Boolean(p.viewDocked) })),
        };
      },
      destroy() {
        if (destroyed) return;
        destroyed = true; clearTimeout(toastTimer);
        eventBridge?.dispose?.(); nestedWatcher?.dispose?.(); panePool?.dispose?.();
        if (rafId && typeof win.cancelAnimationFrame === 'function') { try { win.cancelAnimationFrame(rafId); } catch {} }
        if (vpCleanup) { vpCleanup(); vpCleanup = null; }
        for (const [, node] of petNodes) node.cleanup?.();
        petNodes.clear(); pets = [];
        while (cleanups.length) { const fn = cleanups.pop(); try { fn(); } catch {} }
        rpcBridge.dispose();
        try { scrollLayerEl.parentElement?.removeAttribute?.('data-ag-roam-scroll-host'); scrollLayerEl.remove(); } catch {}
        try { stageEl.remove(); } catch {}
        stylesMod?.syncHabitatToggleUi?.(doc, null); stylesMod?.removeRoamStyle?.(doc);
        const de = doc.documentElement;
        de?.removeAttribute?.('data-ag-roam-active'); de?.removeAttribute?.('data-ag-roam-selecting'); de?.removeAttribute?.('data-ag-prism-mascot-roam');
      },
    };
  }

  return createMascotRoamClient;
});
