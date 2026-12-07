/* ============================================================
 * 战术系统 UI：赛前向导 / 节间弹窗 / 文字直播渲染
 * 依赖 window.TacticsCore
 * ============================================================ */
(function (global) {
  'use strict';
  const C = global.TacticsCore;
  if (!C) { console.warn('[tactics-ui] TacticsCore missing'); return; }

  const $ = id => document.getElementById(id);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const keyOf = c => String(c && (c.uid || c.id || c.name || Math.random()));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  const pct = v => (v >= 0 ? '+' : '') + (v * 100).toFixed(1) + '%';

  let prepState = null;
  let prepOpts = null;

  function gradeList(profile) {
    return Object.keys(C.METRIC_DEFS).map(k => ({ k, def: C.METRIC_DEFS[k], g: profile.grades[k] }));
  }
  function weakSet(profile) { return new Set(profile.weak || []); }

  function metricCard(k, info, weak) {
    const cls = String(info.grade).charAt(0);
    return `<div class="tp-pf ${weak.has(k) ? 'weak' : ''}">
      ${weak.has(k) ? '<span class="weak-tag">弱环</span>' : ''}
      <div class="g ${cls}">${info.grade}</div>
      <div class="n">${C.METRIC_DEFS[k].name}</div>
      <div class="v">${info.value.toFixed(1)}</div>
    </div>`;
  }

  function stepsHTML(step) {
    const labels = ['侦察', '战术', '阵容', '开战'];
    return `<div class="tp-steps">${labels.map((l, i) => `
      <div class="tp-step ${i === step ? 'on' : ''} ${i < step ? 'done' : ''}">
        <i>${i < step ? '✓' : i + 1}</i><span>${l}</span>
      </div>${i < labels.length - 1 ? '<div class="tp-line"></div>' : ''}`).join('')}</div>`;
  }

  function openPrep(opts, onConfirm) {
    if (!opts || !opts.myTeam || !opts.oppTeam) return;
    closePrep();
    prepOpts = opts;
    const my = opts.myTeam, opp = opts.oppTeam;
    const allow = !!opts.allowMinutes;
    const myStarters = (my.starters && my.starters.length ? my.starters : (my.cards || [])).slice(0, 5);
    const myBench = allow ? (my.bench && my.bench.length ? my.bench : (my.cards || []).slice(5, 9)) : [];
    const order = myStarters.concat(myBench).slice(0, allow ? 9 : 5);
    const defaults = [38, 36, 35, 33, 32, 18, 16, 16, 16];
    const minutes = {};
    order.forEach((c, i) => {
      const k = keyOf(c);
      const saved = my.minutes ? my.minutes[k] : undefined;
      minutes[k] = (saved != null && Number.isFinite(Number(saved))) ? Number(saved) : (defaults[i] || 6);
    });
    const rec = opts.defaults || { off: 'pnr', def: 'man' };
    prepState = {
      step: 0, allow, onConfirm: typeof onConfirm === 'function' ? onConfirm : null,
      order, minutes, off: rec.off || 'pnr', def: rec.def || 'man',
      sel: null, myTeam: { name: my.name || '我方', abbr: my.abbr || '' },
      oppTeam: { name: opp.name || '对手', abbr: opp.abbr || '' },
      benchmark: opts.benchmark || null
    };
    const el = document.createElement('div');
    el.className = 'tp-overlay'; el.id = 'tpOverlay';
    el.innerHTML = `<div class="tp-frame">
      <div class="tp-head"><b>${esc(opts.title || '赛前准备')}</b><span>${esc(prepState.myTeam.name)} VS ${esc(prepState.oppTeam.name)}</span><button type="button" class="tp-x" id="tpClose">×</button></div>
      <div id="tpSteps"></div>
      <div class="tp-scroll" id="tpScroll"></div>
      <div class="tp-nav" id="tpNav"></div>
    </div>`;
    document.body.appendChild(el);
    $('tpClose').onclick = () => { const cb = opts.onCancel; closePrep(); if (cb) cb(); };
    renderPrep();
  }

  function closePrep() {
    const el = $('tpOverlay');
    if (el) el.remove();
    prepState = null; prepOpts = null;
  }

  function myProfileNow() {
    const s = prepState;
    return C.profileFor(s.order.slice(0, 5), s.benchmark);
  }
  function oppProfileNow() {
    const s = prepState;
    return C.profileFor((s.oppCards || (prepOpts && prepOpts.oppTeam && (prepOpts.oppTeam.starters || prepOpts.oppTeam.cards)) || []).slice(0, 5), s.benchmark);
  }
  function oppStarters() {
    const t = prepOpts && prepOpts.oppTeam;
    return ((t && (t.starters || t.cards)) || []).slice(0, 5);
  }

  function renderPrep() {
    const s = prepState; if (!s) return;
    const myP = myProfileNow(), oppP = oppProfileNow();
    const step = s.step;
    $('tpSteps').innerHTML = stepsHTML(step);
    let body = '';
    if (step === 0) body = stepScout(oppP);
    else if (step === 1) body = stepTactics(myP, oppP);
    else if (step === 2) body = stepLineup(myP);
    else body = stepConfirm(myP, oppP);
    $('tpScroll').innerHTML = body;
    $('tpNav').innerHTML = navHTML(step);
    bindPrep(step, myP, oppP);
    $('tpScroll').scrollTop = 0;
  }

  function stepScout(oppP) {
    const s = prepState;
    const weak = weakSet(oppP);
    const opp = oppStarters();
    const attack = oppP.attackable || [];
    return `<div class="tp-title">对手画像 <span class="tp-sub">${esc(s.oppTeam.name)} · 来自真实球员属性</span></div>
      <div class="tp-h3">进攻画像</div>
      <div class="tp-grid">${['offOverall', 'threeFire', 'insidePower', 'playmaking', 'paceMetric'].map(k => metricCard(k, oppP.grades[k], weak)).join('')}</div>
      <div class="tp-h3">防守画像</div>
      <div class="tp-grid">${['defOverall', 'pressure', 'rimProtect', 'rebound'].map(k => metricCard(k, oppP.grades[k], weak)).join('')}</div>
      <div class="tp-attack">🎯 可针对球员：${attack.map(p => `<b>${esc(p.name)}</b>（${esc(p.pos)} · 防守 ${p.def}）`).join(' · ') || '—'}</div>
      <div class="tp-h3">对方首发（红框 = 防守薄弱点）</div>
      <div class="tp-lineup-mini">${opp.map(c => `${c ? `<div class="row ${attack.some(a => a.name === c.name) ? 'weak' : ''}">
        <span class="tp-pos">${esc(c.pos || '')}</span><b>${esc(c.name || '球员')}</b>
        <span class="nums">攻 ${c.atk == null ? '-' : c.atk} · 防 ${c.def == null ? '-' : c.def}</span>
      </div>` : ''}`).join('')}</div>
      <div class="tp-hint">评级由 30 支 NBA 球队的同一指标分位计算，S 为联盟前 11%，C 为后 11%。</div>`;
  }

  function stepTactics(myP, oppP) {
    const s = prepState;
    const rec = C.recommendTactics(oppP, myP);
    const off = C.OFF_TACTICS.map(t => `<div class="tp-tac ${s.off === t.id ? 'on' : ''}" data-tp-off="${t.id}">
      ${rec.off === t.id ? '<span class="rec">推荐</span>' : ''}<b>${t.name}</b><span>${t.tip}</span></div>`).join('');
    const def = C.DEF_TACTICS.map(t => `<div class="tp-tac ${s.def === t.id ? 'on' : ''}" data-tp-def="${t.id}">
      ${rec.def === t.id ? '<span class="rec">推荐</span>' : ''}<b>${t.name}</b><span>${t.tip}</span></div>`).join('');
    return `<div class="tp-title">战术选择 <span class="tp-sub">针对对方弱项</span></div>
      <div class="tp-h3">进攻战术（选 1）</div>
      <div class="tp-tac-list">${off}</div>
      <div class="tp-h3">防守战术（选 1）</div>
      <div class="tp-tac-list">${def}</div>`;
  }

  function stepLineup(myP) {
    const s = prepState;
    if (!s.allow) {
      return `<div class="tp-title">阵容确认 <span class="tp-sub">5 人阵容 · 无替补</span></div>
        <div class="tp-hint">本模式每队只有 5 名球员，5 人全部打满 48 分钟，合计 240 分钟，无需调整轮换。</div>
        <div style="margin-top:8px">${s.order.map((c, i) => `<div class="tp-row">
          <span class="tp-pos">${esc(C.POSITIONS[i] || c.pos || '')}</span><span class="st">首发</span>
          <span class="who">${esc(c.name || '球员')} <small>OVR ${c.ovr || '-'}</small></span>
          <span style="font-size:10px;font-weight:900;color:#f2c95d">48'</span>
        </div>`).join('')}</div>
        <div class="tp-total">合计 <b>240</b> / 240 分钟</div>`;
    }
    const total = Math.round(s.order.reduce((sum, c) => sum + (Number(s.minutes[keyOf(c)]) || 0), 0));
    const rows = s.order.map((c, i) => {
      const k = keyOf(c);
      return `<div class="tp-row ${s.sel === k ? 'sel' : ''}" data-tp-row="${esc(k)}">
        <span class="tp-pos">${esc(i < 5 ? (C.POSITIONS[i] || c.pos || '') : (c.pos || ''))}</span>
        <span class="st ${i < 5 ? '' : 'bench'}">${i < 5 ? '首发' : '替补'}</span>
        <span class="who">${esc(c.name || '球员')} <small>OVR ${c.ovr || '-'}</small></span>
        <span class="stepper">
          <button type="button" data-tp-minus="${esc(k)}">−</button>
          <input type="number" data-tp-min="${esc(k)}" value="${Math.round(s.minutes[k] || 0)}" min="0" max="48" step="1">
          <button type="button" data-tp-plus="${esc(k)}">＋</button>
        </span>
      </div>`;
    }).join('');
    return `<div class="tp-title">阵容与上场时间 <span class="tp-sub">首发 5 人 + 替补 4 人</span></div>
      <div class="tp-hint">点击两名球员可互换首发/替补（前 5 人为首发）。全队时间合计 240 分钟。</div>
      <div style="margin-top:8px">${rows}</div>
      <div class="tp-total ${total !== 240 ? 'bad' : ''}" id="tpTotal">合计 <b>${total}</b> / 240 分钟</div>
      <div class="tp-presets">
        <button type="button" class="tp-btn sm" data-tp-preset="star">主力多打</button>
        <button type="button" class="tp-btn sm" data-tp-preset="balance">均衡轮换</button>
        <button type="button" class="tp-btn sm" data-tp-preset="deep">深度轮换</button>
      </div>`;
  }

  function stepConfirm(myP, oppP) {
    const s = prepState;
    const off = C.tacticById(s.off, C.OFF_TACTICS), def = C.tacticById(s.def, C.DEF_TACTICS);
    const weak = (oppP.weak || []).map(k => `<span>${C.METRIC_DEFS[k].name} <b>${oppP.grades[k].grade}</b></span>`).join('');
    const attack = (oppP.attackable || []).map(p => `<span>${esc(p.name)} <b>防 ${p.def}</b></span>`).join('');
    const groups = s.allow
      ? `<div class="tp-hint" style="margin:0 0 3px">首发</div><div class="tp-conf-mins">${s.order.slice(0, 5).map((c, i) => `<div><span>${esc(C.POSITIONS[i] || c.pos || '')}</span><b>${esc(c.name)}</b><em>${Math.round(s.minutes[keyOf(c)] || 0)}'</em></div>`).join('')}</div>
         <div class="tp-hint" style="margin:7px 0 3px">替补</div><div class="tp-conf-mins">${s.order.slice(5, 9).map(c => `<div><span>${esc(c.pos || '')}</span><b>${esc(c.name)}</b><em>${Math.round(s.minutes[keyOf(c)] || 0)}'</em></div>`).join('')}</div>`
      : `<div class="tp-conf-mins">${s.order.slice(0, 5).map((c, i) => `<div><span>${esc(C.POSITIONS[i] || c.pos || '')}</span><b>${esc(c.name)}</b><em>48'</em></div>`).join('')}</div>`;
    return `<div class="tp-title">出战确认 <span class="tp-sub">最后一步</span></div>
      <div class="tp-match"><div><b>${esc(s.myTeam.name)}</b></div><div class="vs">VS</div><div><b>${esc(s.oppTeam.name)}</b></div></div>
      <div class="tp-h3">本场战术</div>
      <div class="tp-conf-tac"><div><span>进攻</span><b>${off.name}</b></div><div><span>防守</span><b>${def.name}</b></div></div>
      <div class="tp-fx">已选：${off.name} · ${def.name}</div>
      <div class="tp-h3">对方弱点</div><div class="tp-conf-weak">${weak}${attack || ''}</div>
      <div class="tp-h3">轮换安排</div>${groups}`;
  }

  function navHTML(step) {
    const left = step === 0 ? '<button type="button" class="tp-btn" id="tpCancel">取消</button>' : '<button type="button" class="tp-btn" id="tpPrev">上一步</button>';
    const right = step < 3 ? '<button type="button" class="tp-btn gold" id="tpNext">下一步</button>' : '<button type="button" class="tp-btn gold" id="tpStart">开始比赛</button>';
    return left + right;
  }

  function bindPrep(step, myP, oppP) {
    const s = prepState;
    const scroller = $('tpScroll');
    // 战术
    scroller.querySelectorAll('[data-tp-off]').forEach(el => el.addEventListener('click', () => { s.off = el.dataset.tpOff; renderPrep(); }));
    scroller.querySelectorAll('[data-tp-def]').forEach(el => el.addEventListener('click', () => { s.def = el.dataset.tpDef; renderPrep(); }));
    // 分钟
    scroller.querySelectorAll('[data-tp-plus]').forEach(b => b.addEventListener('click', e => {
      e.stopPropagation(); const k = b.dataset.tpPlus; s.minutes[k] = clamp((s.minutes[k] || 0) + 2, 0, 48); renderPrep();
    }));
    scroller.querySelectorAll('[data-tp-minus]').forEach(b => b.addEventListener('click', e => {
      e.stopPropagation(); const k = b.dataset.tpMinus; s.minutes[k] = clamp((s.minutes[k] || 0) - 2, 0, 48); renderPrep();
    }));
    scroller.querySelectorAll('[data-tp-min]').forEach(inp => inp.addEventListener('change', () => {
      const k = inp.dataset.tpMin; s.minutes[k] = clamp(parseInt(inp.value, 10) || 0, 0, 48); renderPrep();
    }));
    scroller.querySelectorAll('[data-tp-preset]').forEach(b => b.addEventListener('click', () => {
      applyPreset(b.dataset.tpPreset); renderPrep();
    }));
    // 交换首发
    scroller.querySelectorAll('[data-tp-row]').forEach(row => row.addEventListener('click', e => {
      if (e.target.closest('button,input')) return;
      const k = row.dataset.tpRow;
      if (!s.sel) { s.sel = k; renderPrep(); return; }
      if (s.sel === k) { s.sel = null; renderPrep(); return; }
      const a = s.order.findIndex(c => keyOf(c) === s.sel);
      const b = s.order.findIndex(c => keyOf(c) === k);
      if (a >= 0 && b >= 0) {
        const ka = keyOf(s.order[a]), kb = keyOf(s.order[b]);
        const t = s.order[a]; s.order[a] = s.order[b]; s.order[b] = t;
        // 分钟跟着槽位走：换入首发的人直接继承原首发的时间
        if (s.allow) { const mv = s.minutes[ka]; s.minutes[ka] = s.minutes[kb]; s.minutes[kb] = mv; }
      }
      s.sel = null; renderPrep();
    }));
    // 导航
    const prev = $('tpPrev'), next = $('tpNext'), start = $('tpStart'), cancel = $('tpCancel');
    if (prev) prev.onclick = () => { s.step = clamp(s.step - 1, 0, 3); renderPrep(); };
    if (next) next.onclick = () => { s.step = clamp(s.step + 1, 0, 3); renderPrep(); };
    if (cancel) cancel.onclick = () => { const cb = prepOpts && prepOpts.onCancel; closePrep(); if (cb) cb(); };
    if (start) start.onclick = () => confirmPrep();
  }

  function applyPreset(key) {
    const s = prepState;
    const idx = key === 'star' ? [42, 40, 38, 36, 34, 14, 13, 12, 11]
      : key === 'deep' ? [32, 30, 29, 28, 27, 25, 24, 23, 22]
        : [38, 36, 35, 33, 32, 18, 16, 16, 16];
    s.order.forEach((c, i) => { s.minutes[keyOf(c)] = idx[i] || 6; });
  }

  function normalizeMinutes(order, raw) {
    const keys = order.map(keyOf);
    const vals = keys.map(k => clamp(Math.round(Number(raw[k]) || 0), 0, 48));
    let diff = 240 - vals.reduce((a, b) => a + b, 0), guard = 0;
    while (diff !== 0 && guard < 400) {
      for (let i = 0; i < vals.length && diff !== 0; i++) {
        if (diff > 0 && vals[i] < 48) { vals[i]++; diff--; }
        else if (diff < 0 && vals[i] > 0) { vals[i]--; diff++; }
      }
      guard++;
    }
    const out = {};
    keys.forEach((k, i) => { out[k] = vals[i]; });
    return out;
  }

  function confirmPrep() {
    const s = prepState; if (!s) return;
    const myP = myProfileNow(), oppP = oppProfileNow();
    let minutes = null;
    if (s.allow) {
      const raw = {};
      s.order.forEach((c, i) => { raw[keyOf(c)] = Number(s.minutes[keyOf(c)]) || 0; });
      let total = s.order.reduce((sum, c) => sum + raw[keyOf(c)], 0);
      if (total <= 0) {
        const def = [38, 36, 35, 33, 32, 18, 16, 16, 16];
        s.order.forEach((c, i) => { raw[keyOf(c)] = def[i] || 6; });
        total = s.order.reduce((sum, c) => sum + raw[keyOf(c)], 0);
      }
      if (total !== 240) Object.keys(raw).forEach(k => { raw[k] = raw[k] * 240 / total; });
      minutes = normalizeMinutes(s.order, raw);
    }
    const result = {
      off: s.off, def: s.def,
      starters: s.order.slice(0, 5),
      bench: s.allow ? s.order.slice(5, 9) : [],
      minutes,
      myProfile: myP, oppProfile: oppP,
      swing: C.tacticalSwing(s.off, s.def, myP, oppP)
    };
    const cb = s.onConfirm || (prepOpts && prepOpts.onConfirm);
    closePrep();
    if (cb) cb(result);
  }

  /* ---------- 文字直播 ---------- */
  function qLabel(q) { return typeof q === 'number' ? 'Q' + q : String(q); }

  function feedRowHTML(play, userSide, opts) {
    if (play.type === 'system') return `<div class="lf-qsep">${esc(play.text)}</div>`;
    if (play.type === 'summary') return `<div class="lf-qsum">${esc(play.text)}</div>`;
    const me = play.side === userSide;
    const cls = me ? 'me' : 'opp';
    const meScore = userSide === 'home' ? play.scoreHome : play.scoreAway;
    const oppScore = userSide === 'home' ? play.scoreAway : play.scoreHome;
    const team = me ? '我方' : '对手';
    const avatar = (opts && opts.avatarFor && opts.avatarFor(play.player)) || `<span class="img-miss">${esc(String(play.player || '?').slice(0, 1))}</span>`;
    return `<div class="lf-row ${cls} ${play.points > 0 ? 'scored' : ''}">
      <div class="lf-avatar ${cls}">${avatar}</div>
      <div class="lf-main">
        <div class="lf-meta"><span class="lf-clock">[${qLabel(play.quarter)} ${play.clock || '0:00'}]</span><span class="lf-team">${team}</span></div>
        <div class="lf-text">${esc(play.text)}${play.tag ? `<span class="tp-tag">${esc(play.tag)}</span>` : ''}</div>
      </div>
      <div class="lf-score">${meScore|0} - ${oppScore|0}</div>
    </div>`;
  }

  function feedHTML(plays, userSide, opts) {
    return (plays || []).map(p => feedRowHTML(p, userSide, opts)).join('');
  }

  function appendFeed(listEl, plays, userSide, opts) {
    if (!listEl) return;
    listEl.insertAdjacentHTML('beforeend', feedHTML(plays, userSide, opts));
    listEl.scrollTop = listEl.scrollHeight;
  }

  function updateScore(el, sim, userSide) {
    if (!el) return;
    const me = userSide === 'home' ? sim.homePts : sim.awayPts;
    const opp = userSide === 'home' ? sim.awayPts : sim.homePts;
    el.textContent = `${me} - ${opp}`;
    el.classList.toggle('win', me > opp);
    el.classList.toggle('lose', me < opp);
  }

  function updateScoreFromPlay(el, play, userSide) {
    if (!el || !play) return;
    const me = userSide === 'home' ? (play.scoreHome | 0) : (play.scoreAway | 0);
    const opp = userSide === 'home' ? (play.scoreAway | 0) : (play.scoreHome | 0);
    el.textContent = `${me} - ${opp}`;
    el.classList.toggle('win', me > opp);
    el.classList.toggle('lose', me < opp);
  }

  /**
   * 逐条播放文字直播，播完本节最后一条（含节末战术总结）后才回调。
   * 这样节间战术弹窗不会抢在直播结束前出现。
   */
  function playFeed(opts) {
    const listEl = opts.listEl;
    const plays = (opts.plays || []).slice();
    const userSide = opts.userSide || 'home';
    const scoreEl = opts.scoreEl;
    const footEl = opts.footEl;
    const avatarFor = opts.avatarFor;
    const onDone = opts.onDone;
    let i = 0;
    let timer = null;
    const step = () => {
      if (i >= plays.length) {
        if (footEl) footEl.textContent = '直播结束';
        timer = setTimeout(() => { timer = null; if (onDone) onDone(); }, 360);
        return;
      }
      const p = plays[i++];
      appendFeed(listEl, [p], userSide, { avatarFor });
      if (scoreEl) updateScoreFromPlay(scoreEl, p, userSide);
      const delay = p.type === 'system' ? 220
        : p.type === 'summary' ? 380
          : (p.points > 0 ? 200 : 130);
      timer = setTimeout(step, delay);
    };
    if (footEl) footEl.textContent = '文字直播中…';
    step();
    return { skip() { if (timer) { clearTimeout(timer); timer = null; } } };
  }

  /* ---------- 节间战术弹窗 ---------- */
  function quarterSummary(sim, userSide) {
    const i = sim.qStats.length - 1;
    const st = sim.qStats[i];
    if (!st) return '';
    const userHome = userSide !== 'away';
    const u = userHome ? st.home : st.away;
    const o = userHome ? st.away : st.home;
    const ut = userHome ? sim.tactics.home : sim.tactics.away;
    const def = C.tacticById(ut.def, C.DEF_TACTICS) || C.DEF_TACTICS[3];
    const lines = [];
    lines.push(`本节：三分 <b>${u.tpm}/${u.tpa}</b> · 篮下 <b>${u.rimM}/${u.rimA}</b>`);
    lines.push(`<b>${def.name}</b>：让对手出现 ${o.tov} 次失误`);
    return lines.join('<br>');
  }

  function openQuarterModal(opts) {
    const sim = opts.sim;
    const userSide = opts.userSide || sim.userSide || 'home';
    const userHome = userSide !== 'away';
    const myP = userHome ? sim.homeProfile : sim.awayProfile;
    const oppP = userHome ? sim.awayProfile : sim.homeProfile;
    const cur = userHome ? sim.tactics.home : sim.tactics.away;
    const rec = C.recommendTactics(oppP, myP);
    let off = cur.off, def = cur.def;
    const me = userHome ? sim.homePts : sim.awayPts;
    const opp = userHome ? sim.awayPts : sim.homePts;
    const meAbbr = userHome ? sim.home.abbr : sim.away.abbr;
    const oppAbbr = userHome ? sim.away.abbr : sim.home.abbr;
    const quarterTitle = opts.nextLabel || '下一节';

    const el = document.createElement('div');
    el.className = 'tp-modal-overlay'; el.id = 'tpModal';
    function cards() {
      return `<div class="tp-tac-list">${C.OFF_TACTICS.map(t => `<div class="tp-tac ${off === t.id ? 'on' : ''}" data-tm-off="${t.id}">${rec.off === t.id ? '<span class="rec">推荐</span>' : ''}<b>${t.name}</b><span>${t.tip}</span></div>`).join('')}</div>
        <div class="tp-tac-list" style="margin-top:7px">${C.DEF_TACTICS.map(t => `<div class="tp-tac ${def === t.id ? 'on' : ''}" data-tm-def="${t.id}">${rec.def === t.id ? '<span class="rec">推荐</span>' : ''}<b>${t.name}</b><span>${t.tip}</span></div>`).join('')}</div>`;
    }
    function paint() {
      el.innerHTML = `<div class="tp-modal">
        <h2>${esc(quarterTitle)} · 战术调整</h2>
        <div class="tp-modal-score">${esc(meAbbr)} <b>${me}</b> : <b>${opp}</b> ${esc(oppAbbr)}</div>
        <div class="tp-modal-line">${quarterSummary(sim, userSide)}</div>
        <h3>进攻战术</h3>${cards()}
        <div class="tp-modal-btns">
          <button type="button" class="tp-btn" id="tmKeep">保持当前战术</button>
          <button type="button" class="tp-btn gold" id="tmApply">应用并继续</button>
        </div>
      </div>`;
      el.querySelectorAll('[data-tm-off]').forEach(x => x.addEventListener('click', () => { off = x.dataset.tmOff; paint(); }));
      el.querySelectorAll('[data-tm-def]').forEach(x => x.addEventListener('click', () => { def = x.dataset.tmDef; paint(); }));
      const keep = $('tmKeep'), apply = $('tmApply');
      if (keep) keep.onclick = () => { close(); if (opts.onKeep) opts.onKeep(); };
      if (apply) apply.onclick = () => { close(); if (opts.onApply) opts.onApply({ off, def }); };
    }
    function close() { const n = $('tpModal'); if (n) n.remove(); }
    document.body.appendChild(el);
    paint();
  }

  global.TacticsUI = {
    openPrep, closePrep,
    feedHTML, feedRowHTML, appendFeed, updateScore, updateScoreFromPlay, playFeed, quarterSummary,
    openQuarterModal
  };
})(window);
