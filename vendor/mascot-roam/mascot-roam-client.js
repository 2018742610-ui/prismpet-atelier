// Ch30 Full-Window Text-Platforming & Semantic Mascot Roam Client
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root && typeof root === 'object') root.__agPrismMascotRoamFactory = api;
  if (typeof window !== 'undefined' && window && window !== root) window.__agPrismMascotRoamFactory = api;
})(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : this, function (G) {
  'use strict';

  const CANVAS_W = 96, CANVAS_H = 84, BASE_FOOT_Y = 78;
  const { abs, cos, floor, hypot, max, min, round, PI } = Math;

  function createMascotRoamClient(bootOpts = {}) {
    const win = bootOpts.window || bootOpts.win || (typeof window !== 'undefined' ? window : G);
    const doc = bootOpts.document || bootOpts.doc || win?.document || (typeof document !== 'undefined' ? document : null);
    const gm = (k) => (win && win[k]) || globalThis[k];
    const stM = gm('__agPrismMascotRoamStyles'), vcM = gm('__agPrismMascotRoamViewClip'), pnM = gm('__agPrismMascotRoamPanes');
    const trM = gm('__agPrismMascotTerrain'), skM = gm('__agPrismMascotRoamStack'), phM = gm('__agPrismMascotRoamPhysics');
    const brM = gm('__agPrismMascotBrainDirector'), evM = gm('__agPrismMascotRoamEvents'), acM = gm('__agPrismMascotRoamActs'), mdM = gm('__agPrismMascotRoamMedia');

    if (!doc || !trM || !phM || !brM) return null;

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

    stM?.ensureRoamStyle?.(doc);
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

    const S = phM.STATES;
    const rpcBridge = brM.createBrainRpcBridge(win);
    let terrain = trM.scanTerrain(doc, win);
    let pets = [], petNodes = new Map(), recalledMode = false, selectingText = false, occluded = false, viewHidden = false, paused = false;
    let rafId = 0, lastFrameAt = 0, vsyncOff = NaN, tickIdx = 0, lastTickAt = 0, lastTerrainAt = 0, lastOccludeAt = 0, lastAncAt = 0, layoutGen = 1, toastTimer = 0, lastViewCtx = null, lastPaneSig = '', prevPanes = [], lastStageCutout = '', domDirty = true, lastUiDrag = false, scrollDirty = false, scrollAccumY = 0;
    let watchedVp = null, vpCleanup = null, lastScrollTop = 0, lastScrollAt = 0, lastScrollActiveAt = 0;
    let chatObserver = null, lastUserMsgCount = 0, wasStreaming = false, lastStreamChaseAt = 0, llmReqSeq = 0, lastLlmAt = 0, llmBackoffUntil = 0;
    let lastBrainStatus = { mode: 'tier1-local', latencyMs: 0, lastMood: 'neutral', lastError: '' };
    const cursor = { x: NaN, y: NaN, movedAt: 0 };
    const panePool = pnM?.createPaneScrollLayerPool?.(doc, (paneId, host, dy, vel, now) => {
      if (destroyed) return;
      lastScrollActiveAt = now; scrollDirty = true; scrollAccumY += abs(dy || 0); layoutGen++;
      phM.handleViewportScroll(pets, terrain, trM.resolveAnchorPosition, dy, vel, now, paneId);
    }) || null;
    const eventBridge = evM?.createHostEventBridge?.({
      getPets: () => pets, getCfg: () => cfg, getTick: () => tickIdx,
      isReducedMotion: () => cfg.motionLevel === 'off', recordBond, scheduleSemantic: (k) => triggerSemanticReaction(k),
    }) || null;
    const nestedWatcher = vcM?.createNestedScrollWatcher?.((el) => {
      if (destroyed) return;
      const now = Date.now(); layoutGen++;
      for (let i = 0; i < pets.length; i++) {
        const p = pets[i];
        if (!p.ledge || p.ledge.nestedScrollEl !== el) continue;
        const res = trM.resolveAnchorPosition(p.ledge);
        if (res && res.connected) { p.y = res.y; p.ledge.y = res.y; skM?.syncPetScrollCoords?.(p, terrain); }
        const clip = vcM.computeEffectiveClipInfo(p.ledge, terrain, win);
        const fx = vcM.computePetClipAndFade(p, clip, 0);
        vcM.applyPetClipVisuals(petNodes.get(p.id), fx);
        vcM.maybeEvacuateClippedPet(p, fx, terrain, phM, now);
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
      stM?.drawPetCanvas?.(pet, node, { win, art: getArt(), tickIdx, idleState: S.IDLE, actsMod: acM, mediaMod: mdM });
    }
    function rescanTerrain(rec, now) {
      terrain = trM.scanTerrain(doc, win);
      layoutGen++;
      syncVpClipBounds();
      attachViewportScrollWatcher();
      if (rec) phM.reconcilePetsWithTerrain?.(pets, terrain, now || Date.now(), trM.resolveAnchorPosition);
    }

    function createPetNode(pet) {
      const wrap = doc.createElement('div');
      wrap.className = 'ag-roam-actor'; wrap.setAttribute('data-roam-pet', pet.kind); wrap.setAttribute('data-ag-prism-mascot-roam-owned', '1');
      const cv = doc.createElement('canvas');
      cv.className = 'ag-roam-canvas'; cv.width = CANVAS_W; cv.height = CANVAS_H; wrap.appendChild(cv);
      const hit = doc.createElement('div');
      hit.className = 'ag-roam-hit'; hit.setAttribute('role', 'button'); hit.setAttribute('tabindex', '-1'); hit.setAttribute('aria-label', pet.kind); wrap.appendChild(hit);
      const node = { wrap, canvas: cv, ctx: typeof cv.getContext === 'function' ? cv.getContext('2d') : null, hit, inVpParent: false, _f: { wantVp: false, targetParent: null, hopFx: null, pop: null, clipFx: null }, lPose: '', lSym: null, lMir: false, lEye: 0, lTick: -1 };

    // Pointer drag, poke, pet (hold), right-click feed
    let downX = 0, downY = 0, lastX = 0, lastY = 0, lastT = 0, petHoldTimer = 0, petHoldFired = false, activePid = null;

      const setCap = () => { try { if (activePid !== null) hit.setPointerCapture?.(activePid); } catch {} };
      const clearPtr = () => { try { if (activePid !== null) hit.releasePointerCapture?.(activePid); } catch {} win.removeEventListener('pointermove', onPtrMove); win.removeEventListener('pointerup', onPtrUp); win.removeEventListener('pointercancel', onPtrUp); };
      const onPtrMove = (ev) => {
        if (activePid !== null && ev.pointerId !== activePid) return;
        const now = Date.now();
        if (!pet.dragMoved && hypot(ev.clientX - downX, ev.clientY - downY) > 5) {
          pet.dragMoved = true; clearTimeout(petHoldTimer);
          skM?.dismountRidersOf?.(pet, pets, terrain, phM, now);
          Object.assign(pet, { stackedOn: null, stackUntil: 0, state: S.DRAG, ledge: null, wall: null, inViewport: false, recalled: false, recallTargetX: null, recallSaluted: false, recallGapTries: 0, recallWallPlan: null, crossPlan: null });
          mdM?.clearPetImageState?.(pet); wrap.setAttribute('data-dragging', '1');
          if (node.parentEl !== stageEl) { node.parentEl = stageEl; node.inVpParent = false; wrap.removeAttribute('data-in-vp'); stageEl.appendChild(wrap); setCap(); }
          syncWorkspaceOcclusion();
        }
        if (!pet.dragMoved) return;
        const dt = max(8, now - lastT) / 1000, cl = skM?.clampDragOutsideComposer?.(pet, ev.clientX, ev.clientY + 14 * pet.scale, terrain, now) || { x: ev.clientX, y: ev.clientY + 14 * pet.scale, blocked: false };
        const nx = cl.x, ny = cl.y;
        pet.vx = cl.cornerSlip ? pet.vx * 0.4 : pet.vx * 0.45 + ((nx - lastX) / dt) * 0.55;
        pet.vy = cl.cornerSlip ? pet.vy * 0.4 : pet.vy * 0.45 + ((ny - lastY) / dt) * 0.55;
        pet.x = nx; pet.y = ny; pet.rot = cl.blocked ? 0 : max(-18, min(18, -pet.vx * 0.03));
        if (!cl.blocked) { pnM?.evalUniversalBoundaryJelly?.(pet, lastX, lastY, terrain?.boundaries || [], now); acM?.trackDragShake?.(pet, pet.vx, now); }
        lastX = nx; lastY = ny; lastT = now;
      };
      const onPtrUp = (ev) => {
        if (activePid !== null && ev?.pointerId !== undefined && ev.pointerId !== activePid) return;
        clearTimeout(petHoldTimer); clearPtr(); wrap.removeAttribute('data-dragging');
        const wasM = pet.dragMoved, now = Date.now(); pet.dragMoved = false; activePid = null;
        if (wasM) {
          terrain = trM.scanTerrain(doc, win);
          if (!skM?.releaseCompressedDrag?.(pet, terrain, phM, now)) {
            pet.jellySx = pet.jellySy = 1; pet.jellySkew = 0;
            if (!mdM?.tryHandleImageDrop?.(pet, terrain, pet.vx, pet.vy, now, phM)) phM.releaseDrag(pet, pet.vx, pet.vy, terrain, now);
          }
          recordBond('drag_social', pet.kind);
        } else if (!petHoldFired && ev?.type === 'pointerup') {
          const pk = acM?.handlePoke?.(pet, now, tickIdx);
          if (!pk) Object.assign(pet, { pose: 'wow', poseUntil: now + 900, sym: 'spark', symUntil: now + 900, lastActivityAt: now });
          recordBond(pk?.bondId || 'poke', pet.kind);
        }
      };
      const onPtrDown = (ev) => {
        if (ev.button !== 0 || selectingText) return;
        ev.stopPropagation(); ev.preventDefault();
        activePid = ev.pointerId ?? null; setCap(); lastT = Date.now(); downX = lastX = ev.clientX; downY = lastY = ev.clientY;
        Object.assign(pet, { vx: 0, vy: 0, dragElasticUntil: 0, jellyLean: 0, recoilBounces: 0, recoilSettle: 0, dragLockSide: null, dragPress: null, jellyAngle: null, jellyN: 1, jellyT: 1 });
        pet.dragMoved = petHoldFired = false;
        petHoldTimer = setTimeout(() => {
          if (pet.dragMoved || destroyed) return;
          petHoldFired = true; const n = Date.now();
          if (acM?.handlePetHold) acM.handlePetHold(pet, n, tickIdx);
          else Object.assign(pet, { pose: 'pet', poseUntil: n + 1200, sym: 'heart', symUntil: n + 1200, lastActivityAt: n });
          recordBond('pet', pet.kind);
        }, 360);
        win.addEventListener('pointermove', onPtrMove, { passive: true });
        win.addEventListener('pointerup', onPtrUp); win.addEventListener('pointercancel', onPtrUp);
      };
      const onCtx = (ev) => {
        ev.preventDefault(); ev.stopPropagation();
        const now = Date.now(), fd = acM?.handleRandomFeed?.(pet, pets, terrain, phM, now, tickIdx);
        if (!fd) Object.assign(pet, { pose: 'feedDonut', poseUntil: now + 2200, sym: 'heart', symUntil: now + 2200, lastActivityAt: now });
        recordBond(fd?.bondId || 'feed_donut', pet.kind);
      };

      hit.addEventListener('pointerdown', onPtrDown); hit.addEventListener('contextmenu', onCtx);
      node.cleanup = () => { clearTimeout(petHoldTimer); hit.removeEventListener('pointerdown', onPtrDown); hit.removeEventListener('contextmenu', onCtx); clearPtr(); wrap.remove(); };

      stageEl.appendChild(wrap);
      return node;
    }

    function syncRoster() {
      const desired = stM?.parseActiveMainKinds ? stM.parseActiveMainKinds(cfg.mascot, gm('__agDualMascotRig')) : ['clawd', 'cat'];
      const dSet = new Set(desired);
      pets = pets.filter((p) => { if (dSet.has(p.kind)) return true; petNodes.get(p.id)?.cleanup?.(); petNodes.delete(p.id); return false; });
      const h = terrain.composerLedge || terrain.floorLedge, now = Date.now();
      const re = h ? (terrain.habitatRect ? max(h.x1 + 24, min(h.x2 - 18, terrain.habitatRect.left - 20)) : h.x2 - 26) : 480;
      const gap = h && desired.length > 1 ? min(48, max(24, floor(max(0, re - (h.x1 + 18)) / (desired.length - 1)))) : 48;
      for (let i = 0; i < desired.length; i++) {
        const k = desired[i];
        if (pets.some((p) => p.kind === k)) continue;
        const pet = phM.createPetEntity(`roam-${k}`, k, h ? max(h.x1 + 18, re - (desired.length - 1 - i) * gap) : 220 + i * 52, h ? h.y : terrain.winH - 4, { ledge: h, now });
        pet.nextDecisionAt = now + 4800 + i * 3600;
        if (recalledMode) pet.recalled = true;
        pets.push(pet); petNodes.set(pet.id, createPetNode(pet));
      }
    }

    function syncVpClipBounds() {
      if (panePool && terrain?.panes?.length) {
        panePool.syncPanes(terrain.panes, occluded, viewHidden);
        if (scrollLayerEl.parentElement) { try { scrollLayerEl.parentElement.removeAttribute?.('data-ag-roam-scroll-host'); scrollLayerEl.remove(); } catch {} }
        return;
      }
      const vpEl = terrain?.viewportEl || null;
      if (scrollLayerEl.parentElement && scrollLayerEl.parentElement !== vpEl) { try { scrollLayerEl.parentElement.removeAttribute?.('data-ag-roam-scroll-host'); } catch {} if (!vpEl) try { scrollLayerEl.remove(); } catch {} }
      if (vpEl && scrollLayerEl.parentElement !== vpEl) try { vpEl.setAttribute('data-ag-roam-scroll-host', '1'); vpEl.appendChild(scrollLayerEl); } catch {}
    }

    function syncStageCutout() {
      const cut = uiDragTracker?.isActive?.() ? '' : (stM?.computeStagePopoverCutout?.(doc) || '');
      if (cut !== lastStageCutout) { lastStageCutout = cut; stageEl.style.clipPath = cut; }
    }

    function syncWorkspaceOcclusion() {
      syncStageCutout();
      const settingsEl = stM?.findVisibleSettingsModal?.(doc, win) || null;
      const ovEl = settingsEl ? null : (vcM?.findVisibleOverviewPanel?.(doc, win) || null);
      const allComps = vcM ? vcM.findAllVisibleComposers(doc, win, ovEl) : [];
      const snapOpts = { settingsEl, composers: allComps, skipScroll: true };
      const next = Boolean(trM.isMainWorkspaceOccluded?.(doc, win, snapOpts));
      if (next !== occluded) {
        occluded = next;
        panePool?.setFlag?.('data-occluded', occluded);
        if (occluded) { stageEl.setAttribute('data-occluded', '1'); scrollLayerEl.setAttribute('data-occluded', '1'); }
        else { stageEl.removeAttribute('data-occluded'); scrollLayerEl.removeAttribute('data-occluded'); }
      }
      if (!vcM) return;
      const nextCtx = vcM.detectViewContext(doc, win, terrain, snapOpts);
      const overModal = Boolean(!occluded && (nextCtx.inSettingsModal || terrain?.inSettingsModal));
      if (overModal) stageEl.setAttribute('data-over-modal', '1'); else stageEl.removeAttribute('data-over-modal');
      const livePanes = pnM?.detectPanesAndDividers?.(doc, win, snapOpts)?.panes || [];
      const q2 = (el) => { const r = stM?.safeRect ? stM.safeRect(el) : el?.getBoundingClientRect?.(); return r ? `${round(r.left / 2)}:${round(r.right / 2)}:${round(r.top / 2)}` : '0'; };
      const cSig = allComps.map((c) => q2(c.el)).join(',');
      const sSig = q2(settingsEl);
      const nextPaneSig = `${livePanes.map((p) => `${p.id}:${round(p.rect.left / 8)}:${round(p.rect.width / 8)}`).join('|')}|c=${cSig}|s=${sSig}`;
      const viewChanged = !lastViewCtx || lastViewCtx.mode !== nextCtx.mode || lastViewCtx.convKey !== nextCtx.convKey;
      const layoutChanged = Boolean(lastPaneSig && nextPaneSig && nextPaneSig !== lastPaneSig);
      if (viewChanged || layoutChanged) {
        for (let i = 0; i < pets.length; i++) if (pets[i].inViewport) skM?.screenFromScrollCoords?.(pets[i], terrain);
        const oldPanes = prevPanes, tNow = Date.now();
        rescanTerrain(false, tNow);
        if (viewChanged) {
          const freshCtx = vcM.detectViewContext(doc, win, terrain);
          const tr = vcM.applyViewTransition(lastViewCtx, freshCtx, pets, terrain, phM, stageEl, scrollLayerEl, tNow);
          viewHidden = tr.hidden;
          panePool?.setFlag?.('data-view-hidden', viewHidden);
          lastViewCtx = freshCtx;
        } else if (layoutChanged) {
          pnM?.handlePaneLayoutChange?.(oldPanes, terrain.panes, terrain.dividers, pets, terrain, phM, tNow);
          phM.reconcilePetsWithTerrain?.(pets, terrain, tNow, trM.resolveAnchorPosition);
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
        const vel = dy / max(0.016, (now - lastScrollAt) / 1000);
        lastScrollTop = curTop; lastScrollAt = now; lastScrollActiveAt = now; scrollDirty = true; scrollAccumY += abs(dy || 0); layoutGen++;
        phM.handleViewportScroll(pets, terrain, trM.resolveAnchorPosition, dy, vel, now, 'chat');
      };
      vpEl.addEventListener('scroll', onScroll, { passive: true });
      vpCleanup = () => { try { vpEl.removeEventListener('scroll', onScroll); } catch {} };
    }

    function triggerSemanticReaction(trigger) {
      if (destroyed || recalledMode || cfg.mascotBrain === 'off' || !pets.length) return;
      const now = Date.now();
      rescanTerrain(false, now);
      const turns = brM.extractRecentTurns(doc, 4), ls = (terrain.textLedges || []).filter((l) => (l.paneId || 'chat') === 'chat'), ks = pets.map((p) => p.kind);
      if (!turns.length && !ls.length) return;
      const vl = brM.validateBehaviorPlan(brM.analyzeLocalContext(turns, ls, { petKinds: ks }), ks, ls);
      if (vl) { brM.executeBehaviorPlan(vl, pets, terrain, phM, now); lastBrainStatus = { mode: 'tier1-local', latencyMs: 1, lastMood: vl.mood, lastError: '' }; }
      if (cfg.mascotBrain !== 'auto' || now < llmBackoffUntil || now - lastLlmAt < 1800) return;
      lastLlmAt = now;
      const seq = ++llmReqSeq;
      rpcBridge.call('analyze', { trigger, turns, lines: brM.compactLineCatalog(ls, 16), petKinds: ks, endpoint: cfg.mascotBrainEndpoint || 'http://127.0.0.1:11434', model: cfg.mascotBrainModel || 'qwen3:4b' }, 9000).then((res) => {
        if (destroyed || recalledMode || seq !== llmReqSeq) return;
        if (!res?.ok || !res.plan) {
          const e = String(res?.error || ''); lastBrainStatus = { ...lastBrainStatus, lastError: e };
          if (/model_not_installed|http_404|ECONNREFUSED|fetch_failed|timeout|aborted/i.test(e)) llmBackoffUntil = Date.now() + 180000;
          return;
        }
        llmBackoffUntil = 0; terrain = trM.scanTerrain(doc, win);
        const fLs = (terrain.textLedges || []).filter((l) => (l.paneId || 'chat') === 'chat');
        const v2 = brM.validateBehaviorPlan({ ...res.plan, source: 'tier2-llm' }, ks, fLs);
        if (v2) { brM.executeBehaviorPlan(v2, pets, terrain, phM, Date.now()); lastBrainStatus = { mode: `tier2:${res.provider || 'llm'}:${res.model || cfg.mascotBrainModel}`, latencyMs: Number(res.latencyMs) || 0, lastMood: v2.mood, lastError: '' }; }
      }).catch(() => {});
    }

    function checkChatActivity(now) {
      const uc = doc.querySelectorAll?.('[data-testid="user-message"]')?.length || 0;
      if (lastUserMsgCount > 0 && uc > lastUserMsgCount) { lastUserMsgCount = uc; triggerSemanticReaction('user-send'); }
      else if (lastUserMsgCount === 0) lastUserMsgCount = uc;
      const stNow = doc.documentElement?.getAttribute?.('data-ag-cs-stream-active') === '1';
      if (stNow && !recalledMode && now - lastStreamChaseAt > 5600) {
        lastStreamChaseAt = now; terrain = trM.scanTerrain(doc, win);
        const ls = (terrain.textLedges || []).filter((l) => (l.paneId || 'chat') === 'chat');
        if (ls.length && pets.length) {
          const ck = evM?.CAMP_TO_KIND?.[String(eventBridge?.getHostState?.()?.camp || '').toLowerCase()] || '';
          const ic = pets.filter((p) => p.state === S.IDLE && (p.ledge?.paneId || p.paneId || 'chat') === 'chat' && !p.imagePhoto && !p.imageSwim);
          const ch = ic.find((p) => p.kind !== ck) || ic[0], nw = ls[ls.length - 1];
          if (ch) phM.navigateToLedge(ch, nw, phM.pickRestX(nw, ch.x, nw.scale || 1, phM.MAX_SINGLE_HOP_DX), now, { terrain, onLandPose: ch.kind === 'dragon' ? 'cheerSticks' : 'readAlong', onLandSym: ch.kind === 'dragon' ? 'spark' : 'note', onLandDur: 2200 });
        }
      }
      if (wasStreaming && !stNow) { if (eventBridge) eventBridge.onStreamAttrChange(false); else triggerSemanticReaction('assistant-complete'); }
      else if (stNow && !wasStreaming && eventBridge) eventBridge.onStreamAttrChange(true);
      wasStreaming = stNow;
    }

    const emitRoamState = () => {
      try { if (typeof win?.dispatchEvent === 'function' && typeof win?.CustomEvent === 'function') win.dispatchEvent(new win.CustomEvent('ag-prism:roam-state-changed', { detail: { recalled: recalledMode, status: recalledMode ? 'recalled' : 'roaming' } })); } catch {}
    };

    function recallToComposer() {
      recalledMode = true;
      const now = Date.now();
      lastTerrainAt = now;
      domDirty = true; scrollDirty = false; scrollAccumY = 0;
      terrain = trM.scanTerrain(doc, win);
      evM?.startActiveRecall?.(pets, terrain, phM, pnM, skM, now);
      const sc = stM?.formatShortcutLabel ? stM.formatShortcutLabel(cfg.mascotRoamShortcut, win?.navigator) : (cfg.mascotRoamShortcut || 'Alt+Shift+M');
      stM?.syncHabitatToggleUi?.(doc, true, isZh(), cfg.mascotRoamShortcut, win?.navigator);
      emitRoamState();
      showToast(isZh() ? `桌宠正在归位集合（点击摆件或按 ${sc} 恢复漫游）` : `Pets heading home to composer (click prop or ${sc} to release)`);
    }

    function releaseRoaming() {
      recalledMode = false;
      const now = Date.now();
      for (let i = 0; i < pets.length; i++) { const p = pets[i]; p.recalled = p.recallSaluted = false; p.recallTargetX = p.recallWallPlan = null; p.recallGapTries = 0; p.nextDecisionAt = now + 2600 + i * 2400; }
      stM?.syncHabitatToggleUi?.(doc, false, isZh(), cfg.mascotRoamShortcut, win?.navigator);
      emitRoamState();
      showToast(isZh() ? '桌宠已恢复全窗口自由漫游' : 'Pets released for free roaming');
    }
    function toggleRecall() { if (recalledMode) releaseRoaming(); else recallToComposer(); }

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
    on(doc, 'pointerup', () => setTimeout(() => { domDirty = true; syncSelecting(); syncStageCutout(); }, 30), { passive: true });
    on(doc, 'click', () => { domDirty = true; syncStageCutout(); setTimeout(() => { if (!destroyed) { domDirty = true; syncStageCutout(); syncWorkspaceOcclusion(); } }, 50); }, { passive: true, capture: true });

    on(win, 'keydown', (ev) => {
      if (!destroyed && stM?.matchShortcut?.(ev, cfg.mascotRoamShortcut || 'Alt+Shift+M')) { ev.preventDefault(); ev.stopPropagation(); toggleRecall(); }
    }, true);
    const uiDragTracker = stM?.createWorkspaceDragTracker ? stM.createWorkspaceDragTracker(doc, win) : null;
    if (uiDragTracker) cleanups.push(() => uiDragTracker.dispose());
    if (stM?.bindHabitatToggle) cleanups.push(stM.bindHabitatToggle(doc, toggleRecall, () => destroyed || selectingText));
    on(doc, 'dblclick', (ev) => {
      const t = ev.target;
      if (!destroyed && !occluded && t?.closest?.(stM?.SEL?.COMP || '[data-testid="agent-input-box"]') && !t.closest('[contenteditable="true"], textarea, input, button, .ag-v2-habitat-prop')) toggleRecall();
    });

    on(win, 'pointermove', (ev) => { cursor.x = ev.clientX; cursor.y = ev.clientY; cursor.movedAt = Date.now(); }, { passive: true });
    on(win, 'resize', () => { if (!destroyed) { domDirty = true; rescanTerrain(true); syncWorkspaceOcclusion(); } }, { passive: true });
    on(win, 'popstate', () => { if (!destroyed) setTimeout(() => { if (!destroyed) { domDirty = true; syncWorkspaceOcclusion(); } }, 60); }, { passive: true });
    on(win, 'hashchange', () => { if (!destroyed) { domDirty = true; syncWorkspaceOcclusion(); } }, { passive: true });
    on(doc, 'visibilitychange', () => { paused = Boolean(doc.hidden); if (!paused) { lastFrameAt = 0; domDirty = true; } });

    if (typeof MutationObserver === 'function' && doc.body) {
      let mutTimer = 0;
      chatObserver = new MutationObserver((muts) => {
        if (destroyed || (Array.isArray(muts) && !muts.some((m) => !m.target?.closest?.('[data-ag-prism-mascot-roam-owned="1"]')))) return;
        domDirty = true;
        if (mutTimer) return;
        mutTimer = setTimeout(() => {
          mutTimer = 0;
          if (destroyed) return;
          const t = Date.now();
          layoutGen++;
          for (const p of pets) {
            if (p && !p.stackedOn && !p.imagePhoto && !p.imageSwim && p.ledge?.anchorEl && (p.state === S.IDLE || p.state === S.SLEEP_ON_LINE || p.state === S.WALK_LEDGE)) {
              if (!trM.resolveAnchorPosition(p.ledge, true)?.connected) phM.dropWithRiders(p, pets, t);
            }
          }
          checkChatActivity(t);
        }, 280);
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

      const wallNow = Date.now();
      if (!Number.isFinite(vsyncOff) || abs(wallNow - (vsyncOff + ts)) > 250) vsyncOff = wallNow - ts;
      const now = vsyncOff + ts;
      const dtSec = lastFrameAt ? (ts - lastFrameAt) / 1000 : 0.016;
      lastFrameAt = ts;

      let anyMoving = false;
      for (let i = 0; i < pets.length; i++) {
        const p = pets[i], st = p.state;
        if ((p.recalled && !p.recallSaluted) || st === S.JUMP_ARC || st === S.RECALL_COMPOSER || st === S.FALL_GLIDE || st === S.TOSS_BALLISTIC || st === S.SQUEEZE_DIVIDER || st === S.CLIMB_WALL || st === S.WEDGE_GAP) { anyMoving = true; break; }
      }
      const isActivelyScrolling = now - lastScrollActiveAt < 180, idleSc = !isActivelyScrolling;
      const checkAnchor = domDirty || isActivelyScrolling || now - lastAncAt >= 15;
      if (checkAnchor) lastAncAt = now;
      const occInterval = domDirty ? (anyMoving ? 180 : 120) : (anyMoving ? 500 : 280);
      if (now - lastOccludeAt >= occInterval) {
        lastOccludeAt = now;
        domDirty = false;
        syncWorkspaceOcclusion();
      }
      if (viewHidden) return;

      if ((scrollAccumY >= 70 && now - lastTerrainAt >= 120) || (idleSc && now - lastTerrainAt >= (anyMoving ? (scrollDirty ? 180 : 2600) : 900))) {
        lastTerrainAt = now; scrollAccumY = 0;
        if (idleSc) scrollDirty = false;
        rescanTerrain(idleSc, now);
        if (idleSc) checkChatActivity(now);
      }

      const tickChanged = now - lastTickAt >= 100;
      if (tickChanged) { lastTickAt = now; tickIdx = (tickIdx + 1) % 100000; }

      const vp = terrain?.vpRect;
      const hasLegacyScrollHost = Boolean(terrain?.viewportEl && scrollLayerEl.parentElement === terrain.viewportEl);
      for (let i = 0; i < pets.length; i++) {
        const pet = pets[i], prevX = pet.x, prevY = pet.y;
        const pPaneId = pet.paneId || pet.ledge?.paneId || 'chat';
        const pLayer = panePool?.getLayer?.(pPaneId) || (pPaneId === 'chat' && hasLegacyScrollHost ? scrollLayerEl : null);
        const pScrolling = panePool ? panePool.isPaneScrolling(pPaneId, now) : isActivelyScrolling;
        if (pet.imagePhoto || pet.imageSwim) {
          mdM?.stepPetMedia?.(pet, dtSec, terrain, phM, cursor, now);
        } else if (pScrolling && pet.inViewport && pLayer && (pet.state === S.IDLE || pet.state === S.SLEEP_ON_LINE || pet.state === S.WAKE_ON_SCROLL)) {
          skM?.screenFromScrollCoords?.(pet, terrain);
        } else {
          phM.stepPet(pet, dtSec, terrain, trM.resolveAnchorPosition, pets, { now, activity: cfg.mascotRoamActivity, paused: paused || cfg.motionLevel === 'off', checkAnchor });
          mdM?.stepPetMedia?.(pet, dtSec, terrain, phM, cursor, now);
        }
        if (pet.state !== S.DRAG) pnM?.evalUniversalBoundaryJelly?.(pet, prevX, prevY, terrain?.boundaries || [], now);
        if (pet.recalled) evM?.stepRecallHoming?.(pet, terrain, phM, pnM, skM, now);
        else if (pet.crossPlan) stM?.stepCrossPanePlan?.(pet, terrain, phM, pnM, skM, now);
        skM?.enforceComposerKeepOut?.(pet, terrain, phM, now, prevX, prevY);
        acM?.stepSpecialStates?.(pet, now, tickIdx);
      }

      eventBridge?.syncStreamingIdlePoses?.(now);
      if (tickChanged) { acM?.stepSocialMicroScenes?.(pets, terrain, phM, now, tickIdx); if (!occluded) acM?.stepCursorCuriosity?.(pets, cursor, now, tickIdx); }
      skM?.resolvePetOverlapAndStacking?.(pets, terrain, phM, now);
      nestedWatcher?.sync?.(pets);

      const uiDragging = Boolean(uiDragTracker?.isActive?.());
      if (uiDragging !== lastUiDrag) {
        lastUiDrag = uiDragging;
        if (uiDragging) stageEl.setAttribute('data-ui-drag', '1'); else stageEl.removeAttribute('data-ui-drag');
      }
      const zHop = evM?.ZERO_HOP || { offsetY: 0, sqW: 0, sqH: 0 }, uPop = pnM?.UNIT_POP || { sx: 1, sy: 1, skew: 0 };
      // Read phase: compute parenting, clip & animations into pre-allocated node._f (0 per-frame allocations)
      for (let i = 0; i < pets.length; i++) {
        const pet = pets[i], node = petNodes.get(pet.id);
        if (!node) continue;
        const pPaneId = pet.paneId || pet.ledge?.paneId || 'chat';
        const pLayer = panePool?.getLayer?.(pPaneId) || (pPaneId === 'chat' && hasLegacyScrollHost && vp ? scrollLayerEl : null);
        const isRec = Boolean(pet.recalled && !pet.recallSaluted);
        const wantVp = Boolean(!uiDragging && !isRec && pet.inViewport && pLayer && pet.state !== S.DRAG && pet.state !== S.JUMP_ARC && pet.state !== S.FALL_GLIDE && pet.state !== S.TOSS_BALLISTIC && pet.state !== S.SQUEEZE_DIVIDER && pet.state !== S.WEDGE_GAP);
        const hopFx = evM?.evalInPlaceHop?.(pet, now) || zHop;
        let clipFx = null;
        if (vcM && wantVp) {
          const clipLedge = pet.ledge || mdM?.resolveMediaClipLedge?.(pet, terrain);
          if (clipLedge) {
            let cc = pet._clipC;
            if (!cc || cc.l !== clipLedge || cc.g !== layoutGen || abs(pet.y - cc.y) >= 2 || now - cc.at >= 180) {
              cc = pet._clipC = { l: clipLedge, g: layoutGen, y: pet.y, at: now, info: vcM.computeEffectiveClipInfo(clipLedge, terrain, win) };
            }
            clipFx = vcM.computePetClipAndFade(pet, cc.info, hopFx.offsetY);
            if (pet.ledge) vcM.maybeEvacuateClippedPet(pet, clipFx, terrain, phM, now);
          }
        }
        const f = node._f;
        f.wantVp = wantVp; f.targetParent = wantVp ? pLayer : stageEl; f.hopFx = hopFx; f.pop = pnM?.evalJellyPop?.(pet, now) || uPop; f.clipFx = clipFx;
      }
      // Write phase: batch DOM/GPU style mutations with zero interleaved reads
      for (let i = 0; i < pets.length; i++) {
        const pet = pets[i], node = petNodes.get(pet.id);
        if (!node) continue;
        const { wantVp, targetParent, hopFx, pop, clipFx } = node._f;
        if (node.parentEl !== targetParent) {
          node.parentEl = targetParent; node.inVpParent = wantVp;
          if (wantVp) { skM?.syncPetScrollCoords?.(pet, terrain); node.wrap.setAttribute('data-in-vp', '1'); }
          else { skM?.screenFromScrollCoords?.(pet, terrain); node.wrap.removeAttribute('data-in-vp'); }
          targetParent.appendChild(node.wrap);
        }
        const drawX = (wantVp ? pet.scrollX : pet.x) - CANVAS_W * 0.5;
        const whaleBob = (pet.kind === 'whale' && pet.state === S.IDLE && (!pet.poseUntil || now >= pet.poseUntil))
          ? -(0.5 - 0.5 * cos(((now % 2000) / 2000) * PI * 2)) * 2.5 : 0;
        const drawY = (wantVp ? pet.scrollY : pet.y) - BASE_FOOT_Y + hopFx.offsetY + whaleBob;
        const tf = skM?.buildActorTransform
          ? skM.buildActorTransform(pet, drawX, drawY, pop, hopFx)
          : `translate3d(${drawX.toFixed(2)}px,${drawY.toFixed(2)}px,0) scale(${(pet.scale || 1).toFixed(3)})`;
        if (node.lastTf !== tf) { node.lastTf = tf; node.wrap.style.transform = tf; }
        if (vcM) vcM.applyPetClipVisuals(node, clipFx);
        mdM?.applyPetMediaVisuals?.(pet, node, terrain, doc, now);
        const eye = pet.eyeScan || 0, mir = Boolean(pet.mirror);
        const subTick = (pet.dizzyUntil || 0) > now || (pet.bubblePopUntil || 0) > now || Boolean(mdM?.hasActiveMediaOverlay?.(pet, now));
        if (subTick || node.lTick !== tickIdx || node.lPose !== pet.pose || node.lSym !== pet.sym || node.lMir !== mir || node.lEye !== eye) {
          node.lTick = tickIdx; node.lPose = pet.pose; node.lSym = pet.sym; node.lMir = mir; node.lEye = eye;
          drawPetCanvas(pet, node);
        }
      }
    }

    syncVpClipBounds();
    attachViewportScrollWatcher();
    syncRoster();
    syncWorkspaceOcclusion();
    stM?.syncHabitatToggleUi?.(doc, recalledMode, isZh(), cfg.mascotRoamShortcut, win?.navigator);
    if (typeof win.requestAnimationFrame === 'function') rafId = win.requestAnimationFrame(renderLoop);

    return {
      sync(nextCfg = {}) {
        if (destroyed) return;
        const prevAct = cfg.mascotRoamActivity;
        const brainChg = ['mascotBrainEndpoint', 'mascotBrainModel', 'mascotBrain'].some((k) => nextCfg[k] !== undefined && nextCfg[k] !== cfg[k]);
        cfg = { ...cfg, ...nextCfg };
        if (brainChg) llmBackoffUntil = 0;
        if (cfg.mascotRoamActivity !== prevAct) {
          const pr = phM.ACTIVITY_PRESETS?.[cfg.mascotRoamActivity] || phM.ACTIVITY_PRESETS?.balanced;
          const cap = pr ? round(pr.roamIntervalMs[1] * 0.45) : 6000, now = Date.now();
          for (let i = 0; i < pets.length; i++) if (pets[i].nextDecisionAt > now + cap) pets[i].nextDecisionAt = now + 900 + i * 750;
        }
        rescanTerrain(true); syncRoster();
      },
      recallToComposer,
      releaseRoaming,
      toggleRecall,
      interactPet(kind, action = 'pet') {
        const p = pets.find((x) => x.kind === kind);
        if (!p || destroyed) return false;
        const n = Date.now();
        if (action === 'feed') recordBond(acM?.handleRandomFeed?.(p, pets, terrain, phM, n, tickIdx)?.bondId || 'feed_donut', p.kind);
        else if (action === 'poke') recordBond(acM?.handlePoke?.(p, n, tickIdx)?.bondId || 'poke', p.kind);
        else { acM?.handlePetHold?.(p, n, tickIdx); recordBond('pet', p.kind); }
        return true;
      },
      triggerReaction: triggerSemanticReaction,
      onHostEvent: (n, p) => eventBridge?.onHostEvent?.(n, p) || false,
      onHostState: (s) => eventBridge?.onHostState?.(s),
      onUserType: (t) => eventBridge?.onUserType?.(t),
      probeModels: () => { llmBackoffUntil = 0; return rpcBridge.call('probe-models', { endpoint: cfg.mascotBrainEndpoint || 'http://127.0.0.1:11434' }, 6000); },
      testBrainConnection: () => { llmBackoffUntil = 0; return rpcBridge.call('test-connection', { endpoint: cfg.mascotBrainEndpoint || 'http://127.0.0.1:11434', model: cfg.mascotBrainModel || 'qwen3:4b' }, 10000); },
      getStatus: () => ({ status: destroyed ? 'destroyed' : recalledMode ? 'recalled' : 'roaming', petCount: pets.length, ledgeCount: terrain?.textLedges?.length || 0, brain: { ...lastBrainStatus } }),
      getDebugState: () => ({
        destroyed, recalledMode, viewHidden, viewCtx: lastViewCtx ? { ...lastViewCtx } : null, cfg: { ...cfg }, brain: { ...lastBrainStatus },
        hostState: eventBridge?.getHostState?.() || null,
        terrain: { viewMode: terrain?.viewMode || 'chat', panes: (terrain?.panes || []).map((p) => p.id), dividers: (terrain?.dividers || []).map((d) => ({ id: d.id, x: d.x })), textLedgeCount: terrain?.textLedges?.length || 0, imageFrameCount: terrain?.imageFrames?.length || 0, totalLedgeCount: terrain?.ledges?.length || 0 },
        pets: pets.map((p) => ({ id: p.id, kind: p.kind, paneId: p.paneId || 'chat', state: p.state, x: round(p.x), y: round(p.y), scale: round(p.scale * 100) / 100, pose: p.pose, sym: p.sym, inViewport: p.inViewport, viewDocked: Boolean(p.viewDocked) })),
      }),
      destroy() {
        if (destroyed) return;
        destroyed = true; clearTimeout(toastTimer);
        eventBridge?.dispose?.(); nestedWatcher?.dispose?.(); panePool?.dispose?.();
        if (rafId) try { win.cancelAnimationFrame?.(rafId); } catch {}
        if (vpCleanup) { vpCleanup(); vpCleanup = null; }
        for (const [, nd] of petNodes) nd.cleanup?.();
        petNodes.clear(); pets = [];
        while (cleanups.length) try { cleanups.pop()(); } catch {}
        rpcBridge.dispose();
        try { scrollLayerEl.parentElement?.removeAttribute?.('data-ag-roam-scroll-host'); scrollLayerEl.remove(); stageEl.remove(); } catch {}
        stM?.syncHabitatToggleUi?.(doc, null); stM?.removeRoamStyle?.(doc);
        for (const a of ['data-ag-roam-active', 'data-ag-roam-selecting', 'data-ag-prism-mascot-roam']) doc.documentElement?.removeAttribute?.(a);
      },
    };
  }

  return createMascotRoamClient;
});
