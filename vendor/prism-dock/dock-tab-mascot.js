// Obsidian Prism Dock tab: 'mascot' — PrismPet Atelier 4-AI Full-Window Roaming Console (pure DOM)
(function (r, f) {
  const m = f();
  r.__agPrismDockModules = r.__agPrismDockModules || {};
  r.__agPrismDockModules.mascot = m;
  if (typeof window !== 'undefined' && window && window !== r) {
    window.__agPrismDockModules = window.__agPrismDockModules || {};
    window.__agPrismDockModules.mascot = m;
  }
  if (typeof module === 'object' && module.exports) module.exports = m;
})(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  const BD = 'var(--hairline-strong,rgba(148,163,184,.24))';
  const BG_REC = 'var(--recessed,rgba(148,163,184,.07))';
  const PS = {
    off: { c: 0, k: 0, d: 0, w: 0, minis: false },
    crab: { c: 1, k: 1, d: 0, w: 0, minis: false },
    dual: { c: 1, k: 1, d: 0, w: 0, minis: false },
    minis: { c: 1, k: 1, d: 0, w: 0, minis: true },
    quad: { c: 1, k: 1, d: 1, w: 1, minis: false },
    'quad-minis': { c: 1, k: 1, d: 1, w: 1, minis: true },
  };
  const SQUAD = [
    { key: 'c', kind: 'clawd', hex: '#d97757', rgb: '217,119,87', zh: ['Claude · 橙蟹', '温柔克制 · 咖啡工匠'], en: ['Claude · Crab', 'Gentle craftsman · Coffee'] },
    { key: 'k', kind: 'cat', hex: '#947fd6', rgb: '148,127,214', zh: ['Gemini · 紫猫', '好奇跳脱 · 高敏感猫猫'], en: ['Gemini · Cat', 'Curious · Sensitive kitty'] },
    { key: 'd', kind: 'dragon', hex: '#d7dfef', rgb: '215,223,239', zh: ['GPT · 白龙', '社牛金毛 · 夸夸气氛组'], en: ['GPT · Dragon', 'Social hype · Cheerleader'] },
    { key: 'w', kind: 'whale', hex: '#4e6fff', rgb: '78,111,255', zh: ['DeepSeek · 蓝鲸', '深度思考 · 反差摸鱼'], en: ['DeepSeek · Whale', 'Deep thinker · Chill napper'] },
  ];
  const GUIDE_ZH = [
    ['单击 1 / 2-3 / 4+ 下', '各家性格回应 → 粉红腮红 → 背身生闷气'],
    ['长按 0.4s / 右键投喂', '摸头秒哄好 · 偏爱大餐 + 小伙伴围观蹭饭'],
    ['猛晃 3 下 / 高空重摔', '头顶绕圈 3px 像素金星晕眩 1.5 秒'],
    ['按压输入框 / 跨线', '圆角实心果冻压缩回弹 · 全边界果冻挤压'],
    ['戳熟睡蓝鼻涕泡', '「啪！」爆裂水滴惊醒 · 22:00 后自动深夜氛围'],
    ['聊天图片边框 / 拖入', '顶边站立 · 拖进内部 3.6s 合影定格 · 融图与躲猫猫'],
    ['点小蜡烛 / 快捷键', '主动排排坐归位集合 · 缝隙卡住会爬线脱困'],
  ];
  const GUIDE_EN = [
    ['Click 1 / 2-3 / 4+', 'AI reaction -> pink blush -> sulk (pet/feed forgives)'],
    ['Hold 0.4s / Right-click', 'Gentle pet / favorite feast + nearby spectator'],
    ['Shake 3x / Hard drop', 'Orbiting 3px gold dizzy stars for 1.5s'],
    ['Press composer / Cross', 'Rounded-corner jelly squish & bounce / seam squeeze'],
    ['Poke sleeping bubble', 'Pop! Burst droplets wake · 22:00+ late-night vibe'],
    ['In-chat images', 'Stand on top · drop inside for 3.6s photo-op & peek'],
    ['Click candle / Shortcut', 'Self-propelled huddle recall & wall-climb escape'],
  ];
  const BOND_PETS = ['clawd', 'cat', 'dragon', 'whale'];
  const BOND_TH = [0, 30, 90, 200, 360];

  let bondCln = null;
  const gW = (c) => c?.win || (typeof window !== 'undefined' ? window : null);
  const gR = (c, k, pk) => c?.[pk] || (typeof globalThis !== 'undefined' ? globalThis[k] : null) || gW(c)?.[k] || null;
  const gK = (x) => gR(x, '__agPrismDockUiKit', 'uiKit');
  const gB = (x) => gR(x, '__agPrismDockBridges', 'bridges');
  const gSp = (x) => gR(x, '__agPrismDockSpecimen', 'specimen');
  const gC = (c) => gB(c)?.gCfg ? gB(c).gCfg(c) : /* CH20_ELIDE_START */(c?.state?.config || c?.state?.cfg || {})/* CH20_ELIDE_END */;
  const tr = (x, k, v) => {
    let s = gB(x)?.tx ? gB(x).tx(x, k, v) : /* CH20_ELIDE_START */(typeof x?.t === 'function' ? x.t(k, v) : k)/* CH20_ELIDE_END */;
    if (v && typeof v === 'object' && typeof s === 'string') for (const [a, b] of Object.entries(v)) s = s.replaceAll(`{${a}}`, String(b ?? ''));
    return s;
  };
  const isZh = (x) => {
    const l = String(x?.lang || gC(x).language || gC(x).lang || 'zh-CN').toLowerCase();
    return l === 'auto' || l.startsWith('zh');
  };
  const L = (x, zh, en) => (isZh(x) ? zh : en);
  const err = (x, e) => (x?.showHumanError ? x.showHumanError(e) : gB(x)?.showHumanError?.(e, { ctx: x }));
  const norm = (v) => (v === false ? 'off' : v === 'dual' ? 'crab' : (typeof v === 'string' && v ? v : 'crab'));
  const parse = (r) => {
    const k = norm(r);
    if (PS[k]) return { ...PS[k] };
    const m = /^r:(?:([ckdw][0-4](?:,[ckdw][0-4])*)?(\+m)?)$/.exec(k);
    if (!m) return { c: 1, k: 1, d: 0, w: 0, minis: false };
    const o = { c: 0, k: 0, d: 0, w: 0, minis: !!m[2] };
    if (m[1]) for (const t of m[1].split(',')) if ('ckdw'.includes(t[0]) && +t.slice(1) > 0) o[t[0]] = 1;
    return o;
  };
  const enc = (s = {}) => {
    const c = s.c > 0 ? 1 : 0, k = s.k > 0 ? 1 : 0, d = s.d > 0 ? 1 : 0, w = s.w > 0 ? 1 : 0, m = !!s.minis;
    if (!c && !k && !d && !w && !m) return 'off';
    if (c && k && !d && !w) return m ? 'minis' : 'crab';
    if (c && k && d && w) return m ? 'quad-minis' : 'quad';
    return 'r:' + [['c1', c], ['k1', k], ['d1', d], ['w1', w]].filter((p) => p[1]).map((p) => p[0]).join(',') + (m ? '+m' : '');
  };
  const patchCfg = (x, obj, o = { rerender: false }) => {
    try {
      if (typeof x?.patchConfig === 'function') {
        const res = x.patchConfig(obj, o);
        if (res?.catch) res.catch((e) => err(x, e));
        return;
      }
      /* CH20_ELIDE_START */
      const st = gR(x, '__agPrismDockStore', 'store');
      for (const [k, v] of Object.entries(obj)) st?.setConfigKey?.(k, v, x);
      /* CH20_ELIDE_END */
    } catch (e) { err(x, e); }
  };
  const readBond = (x, snapOv) => {
    const w = gW(x), bm = gR(x, '__agPrismMascotBond');
    let sp = snapOv && typeof snapOv === 'object' ? snapOv : null;
    if (!sp) {
      if (typeof bm?.readSnapshot === 'function') { try { sp = bm.readSnapshot(w); } catch {} }
      if (!sp) { try { const raw = w?.localStorage?.getItem?.('ag-prism:mascot-bond-v1'); if (typeof raw === 'string' && raw) sp = JSON.parse(raw); } catch {} }
    }
    const total = Array.isArray(bm?.CODEX_CATALOG) && bm.CODEX_CATALOG.length ? bm.CODEX_CATALOG.length : 18;
    const lvOf = (xp) => {
      if (typeof bm?.resolveBondLevel === 'function') { try { const r = bm.resolveBondLevel(xp); if (r && Number.isFinite(Number(r.lv))) return Number(r.lv); } catch {} }
      const v = Number.isFinite(Number(xp)) ? Math.max(0, Number(xp)) : 0;
      let lv = 1;
      for (let i = 1; i < BOND_TH.length; i++) if (v >= BOND_TH[i]) lv = i + 1;
      return lv;
    };
    let lv = 1, done = 0;
    for (const k of BOND_PETS) { const cLv = lvOf(sp?.pets?.[k]?.xp || 0); if (cLv > lv) lv = cLv; }
    const cdx = sp?.codex && typeof sp.codex === 'object' ? sp.codex : null;
    if (cdx) for (const rec of Object.values(cdx)) if (rec && typeof rec === 'object' && ((Array.isArray(rec.p) && rec.p.length > 0) || (Number(rec.n) || 0) > 0)) done += 1;
    return { lv, done, total };
  };
  const activeCount = (raw) => { const p = parse(raw); return (p.c ? 1 : 0) + (p.k ? 1 : 0) + (p.d ? 1 : 0) + (p.w ? 1 : 0); };

  function renderMascot(ct, x) {
    const kit = gK(x);
    if (!ct || !kit) return;
    if (typeof bondCln === 'function') { try { bondCln(); } catch {} bondCln = null; }
    kit.clr(ct);
    const M = kit.mk;
    const curCfg = () => gC(x);
    const curSpec = () => norm(curCfg().mascot);
    const roamApi = () => gR(x, '__agPrismMascotRoam');
    const isRoamOn = () => curCfg().mascotRoam !== 'off' && curCfg().mascotRoam !== false;
    const isRecalled = () => Boolean(roamApi()?.getStatus?.()?.status === 'recalled');

    // 1) Top Swiss Live Status Header + One-Click Recall Action Strip
    const bSnap = readBond(x);
    const statusText = () => {
      const n = activeCount(curSpec());
      if (!n) return L(x, 'PrismPet · 已休眠', 'PrismPet · Sleeping');
      if (!isRoamOn()) return L(x, `输入框模式 · ${n} 只在场`, `Composer · ${n} active`);
      return isRecalled()
        ? L(x, `已召回集合 · ${n} 只在场`, `Recalled · ${n} active`)
        : L(x, `全窗口漫游中 · ${n} 只在场`, `Roaming · ${n} active`);
    };
    const spM = gSp(x);
    const mSt = spM?.renderSwissStatusHeader
      ? spM.renderSwissStatusHeader(x, { text: statusText(), meta: `Lv.${bSnap.lv} · ${bSnap.done}/${bSnap.total}`, active: activeCount(curSpec()) > 0, testId: 'prism-mascot-status-bar' })
      : null;
    const syncTopStatus = () => {
      const lbl = mSt?.querySelector?.('.swiss-stat-label, .swiss-status-text, span');
      if (lbl && lbl.textContent) lbl.textContent = statusText();
    };

    const recBtn = M(x, 'button', {
      type: 'button',
      class: 'btn-primary dock-btn',
      'data-testid': 'prism-mascot-roam-recall',
      style: { width: '100%', justifyContent: 'center', padding: '7px 12px', fontSize: '12px', borderRadius: '9px' },
      on: {
        click: (e) => {
          e?.stopPropagation?.();
          if (typeof x?.callDock === 'function') void x.callDock('mascot-roam-recall', {});
          else roamApi()?.toggleRecall?.();
          setTimeout(() => { syncRecallBtn(); syncTopStatus(); }, 80);
        },
      },
    });
    const syncRecallBtn = () => {
      const rawSc = String(curCfg().mascotRoamShortcut || 'Alt+Shift+M');
      const nav = gW(x)?.navigator || x.W?.navigator;
      const isMac = /mac/i.test(String(nav?.platform || nav?.userAgent || ''));
      const sc = isMac ? rawSc.replace(/\bAlt\b/gi, 'Option') : rawSc.replace(/\bOption\b/gi, 'Alt');
      recBtn.textContent = isRecalled()
        ? L(x, `释放全窗口漫游（${sc}）`, `Release Free Roaming (${sc})`)
        : L(x, `一键召回输入框集合（${sc}）`, `Recall Squad to Composer (${sc})`);
    };
    syncRecallBtn();

    // 2) Four-AI Persona Squad Cards (Claude / Gemini / GPT / DeepSeek)
    const rst = kit.resetButton ? kit.resetButton(x, { key: 'mascot', defaultValue: 'quad', value: curSpec() }) : null;
    const cardEls = [];
    const miniChip = M(x, 'button', {
      type: 'button', class: 'dock-btn', text: L(x, '迷你蟹守家', 'Mini Crabs'), 'data-testid': 'prism-mascot-minis-toggle',
      style: { fontSize: '11px', padding: '4px 9px', borderRadius: '8px' },
      on: { click: (e) => { e?.stopPropagation?.(); const sp = parse(curSpec()); sp.minis = !sp.minis; const en = enc(sp); patchCfg(x, { mascot: en }); syncSquad(en); } },
    });
    const allOnBtn = M(x, 'button', {
      type: 'button', class: 'btn-subtle dock-btn', text: L(x, '全员登场', 'All 4'), 'data-testid': 'prism-mascot-all-on',
      style: { fontSize: '11px', padding: '4px 9px', borderRadius: '8px' },
      on: { click: (e) => { e?.stopPropagation?.(); const en = parse(curSpec()).minis ? 'quad-minis' : 'quad'; patchCfg(x, { mascot: en }); syncSquad(en); } },
    });
    const allOffBtn = M(x, 'button', {
      type: 'button', class: 'btn-subtle dock-btn', text: L(x, '全部休息', 'Rest All'), 'data-testid': 'prism-mascot-all-off',
      style: { fontSize: '11px', padding: '4px 9px', borderRadius: '8px' },
      on: { click: (e) => { e?.stopPropagation?.(); patchCfg(x, { mascot: 'off' }); syncSquad('off'); } },
    });

    const styleAct = (el, on) => {
      if (!el?.style) return;
      el.setAttribute('aria-pressed', on ? 'true' : 'false');
      el.setAttribute('data-active', on ? '1' : '0');
      el.classList?.toggle?.('is-active', on);
      el.style.background = on ? 'rgba(245,158,11,.22)' : BG_REC;
      el.style.borderColor = on ? 'rgba(245,158,11,.85)' : BD;
      el.style.color = on ? '#fde68a' : 'var(--ink-secondary,#94a3b8)';
      el.style.fontWeight = on ? '600' : '500';
      el.style.boxShadow = on ? '0 0 0 1px rgba(245,158,11,.3) inset' : 'none';
    };

    const syncSquad = (raw) => {
      const sp = parse(raw);
      SQUAD.forEach((p, idx) => {
        const on = sp[p.key] > 0;
        const { card, dot, acts } = cardEls[idx];
        card.setAttribute('aria-pressed', on ? 'true' : 'false');
        card.setAttribute('data-active', on ? '1' : '0');
        if (card.style) {
          card.style.borderColor = on ? `rgba(${p.rgb},.65)` : BD;
          card.style.background = on ? `rgba(${p.rgb},.11)` : BG_REC;
          card.style.opacity = on ? '1' : '0.62';
        }
        if (dot.style) dot.style.boxShadow = on ? `0 0 8px rgba(${p.rgb},.75)` : 'none';
        if (acts) acts.hidden = !on;
      });
      styleAct(miniChip, sp.minis);
      if (rst) { const md = norm(raw) !== 'quad'; rst.hidden = !md; rst.classList?.toggle?.('is-modified', md); }
      syncTopStatus();
    };

    const mkMiniAct = (p, act, label) => M(x, 'button', {
      type: 'button', class: 'dock-btn', text: label, 'data-testid': `prism-mascot-${act}-${p.kind}`,
      style: { fontSize: '10px', padding: '2px 6px', borderRadius: '6px', border: `1px solid rgba(${p.rgb},.38)`, background: `rgba(${p.rgb},.12)` },
      on: {
        click: (e) => {
          e?.stopPropagation?.();
          const ok = roamApi()?.interactPet?.(p.kind, act);
          if (!ok) x?.toast?.(L(x, '请先开启全窗口漫游并让该桌宠登场', 'Enable roaming & summon this pet first'), 'info');
        },
      },
    });

    const squadGrid = M(x, 'div', {
      class: 'prism-ai-squad-grid',
      'data-testid': 'prism-mascot-lineup',
      'data-prism-key': 'mascot',
      'data-field-id': 'mascot',
      style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' },
    }, SQUAD.map((p) => {
      const dot = M(x, 'span', { style: { display: 'inline-block', width: '9px', height: '9px', borderRadius: '2px', background: p.hex, flexShrink: '0' } });
      const title = M(x, 'span', { text: isZh(x) ? p.zh[0] : p.en[0], style: { fontSize: '12px', fontWeight: '600', color: 'var(--ink-primary,#f1f5f9)' } });
      const sub = M(x, 'span', { text: isZh(x) ? p.zh[1] : p.en[1], style: { fontSize: '10.5px', color: 'var(--ink-secondary,#94a3b8)', lineHeight: '1.35' } });
      const acts = M(x, 'div', { style: { display: 'flex', gap: '4px', marginTop: '4px' } }, [
        mkMiniAct(p, 'pet', L(x, '摸头', 'Pet')),
        mkMiniAct(p, 'feed', L(x, '投喂', 'Feed')),
      ]);
      const toggleCard = (e) => {
        e?.stopPropagation?.();
        const sp = parse(curSpec());
        sp[p.key] = sp[p.key] > 0 ? 0 : 1;
        const en = enc(sp);
        patchCfg(x, { mascot: en });
        syncSquad(en);
      };
      const card = M(x, 'div', {
        role: 'button', tabIndex: 0, 'data-mascot-role': p.key, 'data-testid': `prism-mascot-card-${p.kind}`,
        style: { display: 'flex', flexDirection: 'column', gap: '4px', padding: '9px 10px', borderRadius: '10px', border: `1px solid ${BD}`, cursor: 'pointer', transition: 'border-color 140ms ease,background 140ms ease,opacity 140ms ease' },
        on: { click: toggleCard, keydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault?.(); toggleCard(e); } } },
      }, [
        M(x, 'div', { style: { display: 'flex', alignItems: 'center', gap: '6px' } }, [dot, title]),
        sub,
        acts,
      ]);
      cardEls.push({ card, dot, acts });
      return card;
    }));
    syncSquad(curSpec());

    const squadFoot = M(x, 'div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '8px', alignItems: 'center' } }, [allOnBtn, allOffBtn, miniChip]);
    const gSquad = kit.section(x, {
      id: 'mascot-squad',
      title: L(x, '四小只 AI 阵容', '4-AI Mascot Squad'),
      children: [recBtn, M(x, 'div', { style: { height: '8px' } }), squadGrid, squadFoot],
      attrs: { 'data-prism-group': 'mascot-squad', 'data-dock-section': 'mascot-squad' },
    });
    const gh = gSquad.querySelector?.('.group-head');
    if (gh) { gh.appendChild(M(x, 'span', { class: 'micro-badge is-warn', text: 'Beta' })); if (rst) gh.appendChild(rst); }

    // 3) Roaming & Rhythm Controls
    const mkSeg = (key, curVal, opts, onChange) => {
      const bs = [];
      const sy = (v) => bs.forEach((b, i) => styleAct(b, opts[i][0] === v));
      opts.forEach(([v, zhLbl, enLbl]) => {
        bs.push(M(x, 'button', {
          type: 'button', class: 'prism-seg-btn dock-btn', text: L(x, zhLbl, enLbl), 'data-seg-val': v,
          style: { padding: '0 10px', borderRadius: '6px' },
          on: {
            click: (e) => {
              e?.stopPropagation?.(); sy(v); patchCfg(x, { [key]: v }); onChange?.(v);
              x?.toast?.(L(x, `已切换：${zhLbl}`, `Switched: ${enLbl}`), 'info');
            },
          },
        }));
      });
      sy(curVal);
      return M(x, 'div', { style: { display: 'inline-flex', gap: '4px', flexWrap: 'wrap' } }, bs);
    };
    const rOn0 = isRoamOn();
    const rBtn = M(x, 'button', {
      type: 'button', class: 'prism-seg-btn dock-btn', text: rOn0 ? L(x, '已开启 ON', 'ON') : L(x, '已关闭 OFF', 'OFF'),
      'data-testid': 'prism-mascot-roam-toggle',
      style: { padding: '0 10px', borderRadius: '6px' },
      on: {
        click: (e) => {
          e?.stopPropagation?.();
          const nxt = !isRoamOn();
          rBtn.textContent = nxt ? L(x, '已开启 ON', 'ON') : L(x, '已关闭 OFF', 'OFF');
          styleAct(rBtn, nxt);
          patchCfg(x, { mascotRoam: nxt ? 'on' : 'off' });
          syncTopStatus();
          x?.toast?.(nxt ? L(x, '已开启全窗口漫游', 'Roaming enabled') : L(x, '已切回输入框模式', 'Composer mode'), 'info');
        },
      },
    });
    styleAct(rBtn, rOn0);
    const scIn = M(x, 'input', {
      type: 'text', class: 'dock-input', value: String(curCfg().mascotRoamShortcut || 'Alt+Shift+M'),
      placeholder: 'Alt+Shift+M', 'data-testid': 'prism-mascot-roam-shortcut',
      style: { width: '116px', fontSize: '11px', padding: '4px 7px', textAlign: 'center' },
      on: { change: () => { const v = scIn.value.trim() || 'Alt+Shift+M'; scIn.value = v; patchCfg(x, { mascotRoamShortcut: v }); syncRecallBtn(); } },
    });
    const gRoam = kit.section(x, {
      id: 'mascot-roam',
      title: L(x, '漫游与节奏', 'Roaming & Rhythm'),
      children: [
        M(x, 'div', { class: 'ctrl-row' }, [
          M(x, 'div', { class: 'ctrl-label-wrap' }, [
            M(x, 'span', { class: 'prism-row-label', text: L(x, '全窗口文字漫游', 'Full-Window Text Roaming') }),
            M(x, 'p', { class: 'ctrl-desc', text: L(x, '三栏文字跳跃、边界果冻挤压与圆角物理回弹', '3-pane text platforming, seam jelly & rounded physics') }),
          ]),
          M(x, 'div', { class: 'ctrl-action' }, [rBtn]),
        ]),
        M(x, 'div', { class: 'ctrl-row' }, [
          M(x, 'span', { class: 'prism-row-label', text: L(x, '日常活跃度', 'Activity Rhythm') }),
          mkSeg('mascotRoamActivity', curCfg().mascotRoamActivity || 'balanced', [['calm', '安静', 'Calm'], ['balanced', '均衡', 'Balanced'], ['lively', '活泼', 'Lively']]),
        ]),
        M(x, 'div', { class: 'ctrl-row' }, [
          M(x, 'div', { class: 'ctrl-label-wrap' }, [
            M(x, 'span', { class: 'prism-row-label', text: L(x, '召回快捷键', 'Recall Shortcut') }),
            M(x, 'p', { class: 'ctrl-desc', text: L(x, '也可直接点击输入框右侧小蜡烛切换', 'Or click the habitat candle on the composer') }),
          ]),
          M(x, 'div', { class: 'ctrl-action' }, [scIn]),
        ]),
      ],
      attrs: { 'data-prism-group': 'mascot-roam', 'data-dock-section': 'mascot-roam', 'data-testid': 'prism-mascot-roam-card' },
    });

    // 4) Collapsible Semantic Brain Section (auto-hides LLM fields when local/off!)
    const epIn = M(x, 'input', {
      type: 'text', class: 'dock-input', value: String(curCfg().mascotBrainEndpoint || 'http://127.0.0.1:11434'),
      placeholder: 'http://127.0.0.1:11434', 'data-testid': 'prism-mascot-brain-endpoint',
      style: { width: '100%', fontSize: '11px', padding: '4px 7px' },
      on: { change: () => patchCfg(x, { mascotBrainEndpoint: epIn.value.trim() || 'http://127.0.0.1:11434' }) },
    });
    const mdIn = M(x, 'input', {
      type: 'text', class: 'dock-input', value: String(curCfg().mascotBrainModel || 'qwen3:4b'),
      placeholder: 'qwen3:4b', 'data-testid': 'prism-mascot-brain-model',
      style: { width: '100%', fontSize: '11px', padding: '4px 7px' },
      on: { change: () => patchCfg(x, { mascotBrainModel: mdIn.value.trim() || 'qwen3:4b' }) },
    });
    const prOut = M(x, 'div', { class: 'prism-row-desc', style: { display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '4px' } });
    const prBtn = M(x, 'button', {
      type: 'button', class: 'btn-subtle dock-btn', text: L(x, '探测本机模型', 'Probe Models'), 'data-testid': 'prism-mascot-brain-probe',
      on: {
        click: async (e) => {
          e?.stopPropagation?.(); prBtn.disabled = true;
          try {
            const res = await x?.callDock?.('mascot-brain-probe', { endpoint: epIn.value.trim() });
            kit.clr(prOut);
            if (res?.ok && Array.isArray(res.models) && res.models.length) {
              for (const mn of res.models.slice(0, 8)) prOut.appendChild(M(x, 'button', { type: 'button', class: 'dock-btn', text: mn, style: { fontSize: '10.5px', padding: '2px 7px' }, on: { click: (ev) => { ev?.stopPropagation?.(); mdIn.value = mn; patchCfg(x, { mascotBrainModel: mn }); x?.toast?.(mn, 'info'); } } }));
            } else prOut.textContent = res?.error || L(x, '未检测到本机模型（已自动使用本地规则）', 'No local models (using Tier 1 rules)');
          } finally { prBtn.disabled = false; }
        },
      },
    });
    const tsBtn = M(x, 'button', {
      type: 'button', class: 'btn-subtle dock-btn', text: L(x, '测试连接', 'Test Connection'), 'data-testid': 'prism-mascot-brain-test',
      on: {
        click: async (e) => {
          e?.stopPropagation?.(); tsBtn.disabled = true;
          try {
            const res = await x?.callDock?.('mascot-brain-test', { endpoint: epIn.value.trim(), model: mdIn.value.trim() });
            const msg = res?.ok ? `OK · ${res.provider}:${res.model} (${res.latencyMs}ms · ${res.plan?.mood || 'neutral'})` : `Offline · ${res?.error || 'Tier 1 active'}`;
            prOut.textContent = msg; x?.toast?.(msg, res?.ok ? 'success' : 'info');
          } finally { tsBtn.disabled = false; }
        },
      },
    });
    const llmBox = M(x, 'div', { 'data-testid': 'prism-mascot-brain-llm-box', style: { marginTop: '6px' } }, [
      M(x, 'div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' } }, [
        M(x, 'div', {}, [M(x, 'div', { class: 'ctrl-desc', text: L(x, '模型地址', 'Endpoint') }), epIn]),
        M(x, 'div', {}, [M(x, 'div', { class: 'ctrl-desc', text: L(x, '模型名称', 'Model') }), mdIn]),
      ]),
      M(x, 'div', { style: { display: 'flex', gap: '6px', marginTop: '6px', alignItems: 'center' } }, [prBtn, tsBtn]),
      prOut,
    ]);
    const syncBrainMode = (mode) => { llmBox.hidden = mode !== 'auto'; };
    const brain0 = curCfg().mascotBrain || 'auto';
    syncBrainMode(brain0);
    const gBrain = kit.section(x, {
      id: 'mascot-brain',
      title: L(x, '语义情绪大脑', 'Semantic Mood Brain'),
      children: [
        M(x, 'div', { class: 'ctrl-row' }, [
          M(x, 'span', { class: 'prism-row-label', text: L(x, '推理模式', 'Mode') }),
          mkSeg('mascotBrain', brain0, [['auto', '双层自动', 'Auto'], ['local', '仅本地规则', 'Local'], ['off', '关闭', 'Off']], syncBrainMode),
        ]),
        llmBox,
      ],
      attrs: { 'data-prism-group': 'mascot-brain', 'data-dock-section': 'mascot-brain', 'data-testid': 'prism-mascot-brain-card' },
    });

    // 5) Collapsible Quick Interaction Cheat-Sheet + Compact Bond Codex + Quiet Footer
    const guideRows = (isZh(x) ? GUIDE_ZH : GUIDE_EN).map(([k, v]) =>
      M(x, 'div', { style: { display: 'flex', justifyContent: 'space-between', gap: '8px', padding: '4px 0', borderBottom: `1px solid ${BD}`, fontSize: '11px' } }, [
        M(x, 'span', { text: k, style: { fontWeight: '600', color: 'var(--ink-primary,#f1f5f9)', whiteSpace: 'nowrap' } }),
        M(x, 'span', { text: v, style: { color: 'var(--ink-secondary,#94a3b8)', textAlign: 'right' } }),
      ])
    );
    const guideBody = M(x, 'div', { hidden: true, 'data-testid': 'prism-mascot-guide-body', style: { marginTop: '6px' } }, guideRows);
    const guideBtn = M(x, 'button', {
      type: 'button', class: 'btn-subtle dock-btn', text: L(x, '展开互动手势与彩蛋速查 ▾', 'Show Gesture & Easter-Egg Guide ▾'),
      'data-testid': 'prism-mascot-guide-toggle',
      style: { width: '100%', justifyContent: 'space-between', fontSize: '11.5px', padding: '6px 10px' },
      on: {
        click: (e) => {
          e?.stopPropagation?.();
          guideBody.hidden = !guideBody.hidden;
          guideBtn.textContent = guideBody.hidden
            ? L(x, '展开互动手势与彩蛋速查 ▾', 'Show Gesture & Easter-Egg Guide ▾')
            : L(x, '收起互动手势与彩蛋速查 ▴', 'Hide Gesture & Easter-Egg Guide ▴');
        },
      },
    });

    const fmtBond = (sm) => { const r = tr(x, 'masCodexSummary', sm); return r === 'masCodexSummary' ? `Lv.${sm.lv} · ${sm.done}/${sm.total}` : r; };
    const cdxSum = M(x, 'div', { class: 'prism-row-label prism-codex-summary', text: fmtBond(bSnap), 'data-testid': 'prism-mascot-codex-summary' });
    const cdxBtn = M(x, 'button', {
      type: 'button', class: 'btn-subtle dock-btn prism-codex-btn', text: tr(x, 'masCodexBtn'), 'data-dock-action': 'open-mascot-codex', 'data-testid': 'prism-mascot-codex-open',
      on: {
        click: (e) => {
          e?.stopPropagation?.();
          const codexUi = gR(x, '__agPrismMascotCodexUi');
          if (typeof codexUi?.openCodex === 'function') codexUi.openCodex({ doc: x?.doc || ct?.ownerDocument, win: gW(x), openModal: x?.openModal, getLang: () => x?.lang || curCfg().language || 'en', uiText: (l) => gR(x, '__agPrismDockI18n')?.packs?.[l] || null });
          else x?.toast?.(tr(x, 'masCodexUnavailable'), 'info');
        },
      },
    });
    const cdxRow = M(x, 'div', { class: 'ctrl-row prism-codex-card', 'data-prism-control': 'mascotCodex', 'data-prism-key': 'mascot-codex', 'data-field-id': 'mascot-codex' }, [
      M(x, 'div', { class: 'ctrl-label-wrap' }, [cdxSum, M(x, 'p', { class: 'ctrl-desc', text: tr(x, 'masCodexDesc') })]),
      M(x, 'div', { class: 'ctrl-action' }, [cdxBtn]),
    ]);
    const gExtras = kit.section(x, {
      id: 'mascot-codex',
      title: L(x, '互动速查与羁绊图鉴', 'Quick Guide & Bond Codex'),
      children: [guideBtn, guideBody, M(x, 'div', { style: { height: '8px' } }), cdxRow],
      attrs: { 'data-prism-group': 'mascot-codex', 'data-dock-section': 'mascot-codex', 'data-testid': 'prism-mascot-codex-card' },
    });

    const wBond = gW(x);
    if (typeof wBond?.addEventListener === 'function') {
      const onBondEv = (ev) => { cdxSum.textContent = fmtBond(readBond(x, ev?.detail?.snapshot)); };
      const onRoamEv = () => { syncRecallBtn(); syncTopStatus(); };
      wBond.addEventListener('ag-prism:mascot-bond-updated', onBondEv);
      wBond.addEventListener('ag-prism:roam-state-changed', onRoamEv);
      let cleaned = false;
      const rmBond = () => {
        if (cleaned) return;
        cleaned = true;
        try { wBond.removeEventListener?.('ag-prism:mascot-bond-updated', onBondEv); wBond.removeEventListener?.('ag-prism:roam-state-changed', onRoamEv); } catch {}
        if (bondCln === rmBond) bondCln = null;
      };
      bondCln = rmBond;
      x?.onTabCleanup?.(rmBond);
    }

    const db = M(x, 'button', {
      type: 'button', class: 'prism-btn-danger-ghost', text: tr(x, 'masDisableBtn'), 'data-prism-action': 'disable-mascot', 'data-mascot-disable': '1',
      on: {
        click: (e) => {
          e?.stopPropagation?.();
          const fn = x?.disableModuleWithUndo ? (o) => x.disableModuleWithUndo(o) : /* CH20_ELIDE_START */(o) => gB(x)?.disableModuleWithUndo?.({ ctx: x, ...o })/* CH20_ELIDE_END */;
          void fn({ moduleId: 'mascot', moduleLabel: tr(x, 'tabMascot'), fallbackTab: x?.state?.lastCoreTab || 'appearance' });
        },
      },
    });
    const tpHint = tr(x, 'tpSwitchHint');
    const noteText = L(x, 'PrismPet Atelier · 纯像素肢体语言，关闭后零注入', 'PrismPet Atelier · Pure pixel body language, 0 B when off') + (tpHint && tpHint !== 'tpSwitchHint' ? ` · ${tpHint}` : '');
    const ft = M(x, 'footer', { class: 'prism-quiet-strip', 'data-prism-group': 'mascot-footer', 'data-dock-section': 'mascot-footer', 'data-prism-key': 'mascot-disable', 'data-field-id': 'mascot-disable' }, [
      M(x, 'p', { class: 'prism-quiet-note', text: noteText }),
      db,
    ]);

    const rt = M(x, 'div', { class: 'prism-tab-body', 'data-prism-tab': 'mascot' }, [mSt, gSquad, gRoam, gBrain, gExtras, ft].filter(Boolean));
    x?.renderSlots?.(rt, 'mascot');
    ct.appendChild(rt);
  }

  function getMascotSearchItems(x) {
    const gSq = L(x, '四小只 AI 阵容', '4-AI Mascot Squad');
    const gRm = L(x, '漫游与节奏', 'Roaming & Rhythm');
    const gBr = L(x, '语义情绪大脑', 'Semantic Mood Brain');
    const gCx = tr(x, 'masCodexTitle');
    const gDs = tr(x, 'masDisableBtn');
    return [
      ...SQUAD.map((p) => ({ id: `mascot:${p.kind}`, tab: 'mascot', key: 'mascot', fieldId: `mascot-${p.kind}`, sectionId: 'mascot-squad', sectionLabel: gSq, section: gSq, group: 'mascot-squad', title: isZh(x) ? p.zh[0] : p.en[0], description: isZh(x) ? p.zh[1] : p.en[1], selector: `[data-testid="prism-mascot-card-${p.kind}"]`, keywords: [p.kind, p.en[0].toLowerCase(), 'mascot', 'pet'] })),
      { id: 'mascot:roam', tab: 'mascot', key: 'mascotRoam', fieldId: 'mascot-roam', sectionId: 'mascot-roam', sectionLabel: gRm, section: gRm, group: 'mascot-roam', title: L(x, '全窗口文字漫游', 'Full-Window Text Roaming'), description: L(x, '召回/释放、活跃度与快捷键', 'Recall, rhythm & shortcut'), selector: '[data-testid="prism-mascot-roam-toggle"]', keywords: ['roam', 'recall', 'shortcut', 'mascot'] },
      { id: 'mascot:brain', tab: 'mascot', key: 'mascotBrain', fieldId: 'mascot-brain', sectionId: 'mascot-brain', sectionLabel: gBr, section: gBr, group: 'mascot-brain', title: L(x, '语义情绪大脑', 'Semantic Mood Brain'), description: L(x, '本地规则与 Ollama 语义大脑', 'Local rules & Ollama semantic brain'), selector: '[data-testid="prism-mascot-brain-card"]', keywords: ['brain', 'ollama', 'llm', 'mood', 'mascot'] },
      { id: 'mascot:codex', tab: 'mascot', key: 'mascot-codex', fieldId: 'mascot-codex', sectionId: 'mascot-codex', sectionLabel: gCx, section: gCx, group: 'mascot-codex', title: gCx, description: tr(x, 'masCodexDesc'), selector: '[data-testid="prism-mascot-codex-open"]', keywords: ['bond', 'codex', 'guide', 'mascot'] },
      { id: 'mascot:disable-tab', tab: 'mascot', key: 'mascot-disable', fieldId: 'mascot-disable', sectionId: 'mascot-footer', sectionLabel: gDs, section: gDs, group: 'mascot-footer', title: gDs, description: tr(x, 'masFooterNote'), selector: '[data-prism-action="disable-mascot"]', keywords: ['disable', 'hide', 'mascot'] },
    ];
  }

  return { render: renderMascot, getSearchItems: getMascotSearchItems };
});
