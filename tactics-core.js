/* ============================================================
 * 征战联盟 · 战术系统核心（纯逻辑，无 DOM）
 * 供 index.html / season-ui.js 共用；不影响旧 SimEngine。
 * 5 人模式：5 人打满 48 分钟，合计 240。
 * 9 人模式：首发 + 4 替补，按目标时间轮换，合计 240。
 * ============================================================ */
(function (global) {
  'use strict';

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const norm = v => clamp((Number(v) || 40) - 40, 0, 59) / 59;
  const to100 = v => clamp(Math.round(v), 25, 99);
  const POS_HGT = { PG: 58, SG: 66, SF: 74, PF: 84, C: 92 };
  const POSITIONS = ['PG', 'SG', 'SF', 'PF', 'C'];
  const POS_CN = { PG: '控卫', SG: '分卫', SF: '小前', PF: '大前', C: '中锋' };

  function makeRng(seed) {
    let s = (Number(seed) || 1) >>> 0;
    if (s === 0) s = 1;
    return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }
  function pickWeighted(list, weightFn, rng) {
    if (!list || !list.length) return null;
    const w = list.map(p => Math.max(0, Number(weightFn(p)) || 0));
    const tot = w.reduce((a, b) => a + b, 0);
    if (tot <= 0) return list[Math.floor(rng() * list.length)];
    let r = rng() * tot;
    for (let i = 0; i < list.length; i++) { r -= w[i]; if (r <= 0) return list[i]; }
    return list[list.length - 1];
  }

  function getMainPos(card, slotPos) {
    const raw = slotPos || (card && (card.pos || (card.alts && card.alts[0])));
    const p = String(raw || 'SF').toUpperCase();
    return POS_HGT[p] ? p : 'SF';
  }

  /* ---------- 5 人阵容位置分配：优先本位置/副位置，其次相邻位置组 ---------- */
  // 位置相近组：PG-SG-SF（外线）与 SF-PF-C（内线）；SF 是两组桥梁。
  function slotFitScore(card, slot) {
    const pos = getMainPos(card);
    const alts = (card && card.alts ? card.alts : []).map(x => String(x).toUpperCase());
    if (pos === slot || alts.indexOf(slot) >= 0) return 100;
    const pi = POSITIONS.indexOf(pos), si = POSITIONS.indexOf(slot);
    if (pi < 0 || si < 0) return 0;
    const inPerimeter = pi <= 2 && si <= 2;
    const inInterior = pi >= 2 && si >= 2;
    if (!inPerimeter && !inInterior) return 0;
    return 60 - Math.abs(pi - si) * 5;
  }

  function assignSlots(cards) {
    const list = (cards || []).filter(Boolean).slice(0, 5);
    if (list.length < 5) return list;
    let best = null, bestScore = -1;
    const used = [false, false, false, false, false];
    const cur = [];
    function rec(slot, score) {
      if (slot === 5) {
        if (score > bestScore) { bestScore = score; best = cur.slice(); }
        return;
      }
      for (let i = 0; i < list.length; i++) {
        if (used[i]) continue;
        const sc = slotFitScore(list[i], POSITIONS[slot]);
        used[i] = true; cur.push(list[i]);
        rec(slot + 1, score + sc);
        cur.pop(); used[i] = false;
      }
    }
    rec(0, 0);
    return best || list.slice();
  }

  /* ---------- 六维 → 内部属性（与 SimEngine 同源） ---------- */
  function deriveInternal(card) {
    const atk = Number(card.atk) || 70, def = Number(card.def) || 70, three = Number(card.three) || 70;
    const reb = Number(card.reb) || 70, play = Number(card.play) || 70, ath = Number(card.ath) || 70;
    const ovr = Number(card.ovr) || 70;
    const pos = getMainPos(card);
    const alts = card.alts || [];
    const altBonus = alts.some(p => { const s = String(p).toUpperCase(); return s === 'C' || s === 'PF'; }) ? 3 : 0;
    return {
      hgt: clamp(Math.round(POS_HGT[pos] + altBonus + (ovr - 80) * 0.12), 50, 99),
      stre: to100(30 + norm(def) * 24 + norm(ath) * 18 + norm(reb) * 14 + norm(atk) * 6),
      spd: to100(30 + norm(play) * 26 + norm(ath) * 22 + norm(three) * 10 + norm(def) * 8),
      jmp: to100(30 + norm(ath) * 28 + norm(reb) * 16 + norm(def) * 8 + norm(three) * 6),
      endu: to100(40 + norm(ath) * 22 + norm(def) * 12 + norm(play) * 10 + norm(atk) * 8),
      ins: to100(25 + norm(atk) * 32 + norm(reb) * 18 + norm(ath) * 12 + norm(def) * 6),
      dnk: to100(25 + norm(ath) * 32 + norm(atk) * 14 + norm(reb) * 10),
      ft: to100(38 + norm(three) * 32 + norm(play) * 12 + norm(atk) * 8),
      fg: to100(28 + norm(three) * 30 + norm(atk) * 24 + norm(play) * 8),
      tp: to100(25 + norm(three) * 54 + norm(play) * 8 + norm(atk) * 4),
      diq: to100(32 + norm(def) * 38 + norm(play) * 12 + norm(reb) * 10),
      oiq: to100(32 + norm(play) * 32 + norm(atk) * 18 + norm(three) * 10),
      drb: to100(32 + norm(play) * 32 + norm(ath) * 18 + norm(atk) * 8),
      pss: to100(25 + norm(play) * 48 + norm(atk) * 10 + norm(three) * 6),
      reb: to100(25 + norm(reb) * 44 + norm(def) * 16 + norm(ath) * 8),
      pot: clamp(Math.round(ovr), 40, 99)
    };
  }

  function buildSimPlayer(card, slotPos) {
    const a = deriveInternal(card);
    return Object.assign({
      pid: 'p' + (card.uid || card.id || card.name || Math.random()),
      name: card.name || card.full || '球员',
      pos: getMainPos(card, slotPos),
      card
    }, a, {
      atk: Number(card.atk) || 70,
      three: Number(card.three) || 70,
      def: Number(card.def) || 70,
      ath: Number(card.ath) || 70
    });
  }

  function teamRatings(players) {
    const avg = k => {
      const vals = players.map(p => Number(p[k])).filter(Number.isFinite);
      return vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : 70;
    };
    const off = avg('oiq') * 0.22 + avg('tp') * 0.16 + avg('fg') * 0.14 + avg('ins') * 0.12 + avg('pss') * 0.18 + avg('drb') * 0.10 + avg('atk') * 0.08;
    const def = avg('diq') * 0.35 + avg('spd') * 0.15 + avg('stre') * 0.15 + avg('hgt') * 0.20 + avg('jmp') * 0.15;
    const reb = avg('reb') * 0.55 + avg('hgt') * 0.30 + avg('stre') * 0.15;
    const pace = clamp(92 + (avg('spd') - 70) * 0.25 + (avg('pss') - 70) * 0.12, 88, 104);
    return { off, def, reb, pace };
  }

  function cardKey(c) { return String(c && (c.uid || c.id || c.name || '')); }
  function buildTeam(cfg) {
    const cards = (cfg.cards || []).slice();
    const startersRaw = (cfg.starters && cfg.starters.length ? cfg.starters : cards.slice(0, 5)).slice(0, 5);
    const benchRaw = (cfg.bench && cfg.bench.length ? cfg.bench : cards.slice(5, 9)).slice(0, 4);
    const players = startersRaw.map((c, i) => buildSimPlayer(c, POSITIONS[i]))
      .concat(benchRaw.map(c => buildSimPlayer(c)));
    let minutes = cfg.minutes || null;
    if (!minutes && benchRaw.length) {
      const def = [38, 36, 35, 33, 32, 18, 16, 16, 16];
      const list = startersRaw.concat(benchRaw);
      minutes = {};
      list.forEach((c, i) => { minutes[cardKey(c)] = def[i] || 6; });
    }
    return {
      tid: cfg.tid,
      name: cfg.name || '球队',
      abbr: cfg.abbr || '',
      isUser: !!cfg.isUser,
      players,
      starters: players.slice(0, 5),
      bench: players.slice(5),
      minutes,
      ratings: teamRatings(players),
      targetWinner: cfg.targetWinner || null
    };
  }

  /* ---------- 画像：9 项指标 + 30 队分位评级 ---------- */
  const GRADE_LIST = ['C', 'C+', 'B-', 'B', 'B+', 'A-', 'A', 'A+', 'S'];
  const METRIC_DEFS = {
    offOverall: { name: '综合进攻', group: 'off' },
    threeFire: { name: '三分火力', group: 'off' },
    insidePower: { name: '内线强攻', group: 'off' },
    playmaking: { name: '组织传导', group: 'off' },
    paceMetric: { name: '推进速度', group: 'off' },
    defOverall: { name: '综合防守', group: 'def' },
    pressure: { name: '对位压迫', group: 'def' },
    rimProtect: { name: '护框高度', group: 'def' },
    rebound: { name: '篮板保护', group: 'def' }
  };
  const avgOf = (arr, k) => arr.length ? arr.reduce((s, p) => s + (Number(p[k]) || 0), 0) / arr.length : 0;

  function rawProfile(players) {
    const starters = players.slice(0, 5);
    const guards = players.filter(p => p.pos === 'PG' || p.pos === 'SG');
    const wings = players.filter(p => p.pos === 'SF' || p.pos === 'PF');
    const bigs = players.filter(p => p.pos === 'C' || p.pos === 'PF');
    const g = guards.length ? guards : starters;
    const w = wings.length ? wings : starters;
    const b = bigs.length ? bigs : starters;
    return {
      offOverall: 0.30 * avgOf(starters, 'tp') + 0.25 * avgOf(starters, 'ins') + 0.20 * avgOf(starters, 'oiq') + 0.15 * avgOf(starters, 'pss') + 0.10 * avgOf(starters, 'fg'),
      threeFire: 0.70 * avgOf(starters, 'tp') + 0.30 * avgOf(starters, 'three'),
      insidePower: 0.50 * avgOf(b, 'ins') + 0.30 * avgOf(b, 'dnk') + 0.20 * avgOf(b, 'stre'),
      playmaking: 0.50 * avgOf(g, 'pss') + 0.30 * avgOf(starters, 'oiq') + 0.20 * avgOf(starters, 'drb'),
      paceMetric: 0.50 * avgOf(starters, 'spd') + 0.30 * avgOf(starters, 'ath') + 0.20 * avgOf(starters, 'pss'),
      defOverall: 0.30 * avgOf(starters, 'diq') + 0.25 * avgOf(starters, 'def') + 0.20 * avgOf(starters, 'stre') + 0.15 * avgOf(starters, 'spd') + 0.10 * avgOf(starters, 'hgt'),
      pressure: 0.50 * avgOf(w.concat(g), 'diq') + 0.30 * avgOf(w.concat(g), 'spd') + 0.20 * avgOf(w.concat(g), 'def'),
      rimProtect: 0.45 * avgOf(b, 'hgt') + 0.30 * avgOf(b, 'jmp') + 0.25 * avgOf(b, 'def'),
      rebound: 0.60 * avgOf(starters, 'reb') + 0.40 * avgOf(starters, 'stre')
    };
  }

  function buildBenchmark(teams) {
    const rows = (teams || []).map(t => {
      const cards = (t.cards || t.pool || []).slice(0, 5);
      const players = cards.map((c, i) => buildSimPlayer(c, POSITIONS[i]));
      return { abbr: t.abbr, cn: t.teamCn || t.cn || t.abbr, metrics: rawProfile(players) };
    });
    const ranks = {};
    Object.keys(METRIC_DEFS).forEach(k => { ranks[k] = rows.map(r => r.metrics[k]).sort((a, b) => a - b); });
    return { teams: rows, ranks };
  }

  function gradeFor(metric, value, ranks) {
    const arr = (ranks && ranks[metric]) || [];
    const rank = arr.length ? arr.filter(x => x < value).length / arr.length : 0.5;
    const idx = Math.min(GRADE_LIST.length - 1, Math.floor(rank * GRADE_LIST.length));
    return GRADE_LIST[idx];
  }

  function profileFor(cards, benchmark) {
    const players = (cards || []).slice(0, 5).map((c, i) => buildSimPlayer(c, POSITIONS[i]));
    const metrics = rawProfile(players);
    const grades = {};
    Object.keys(METRIC_DEFS).forEach(k => {
      const g = gradeFor(k, metrics[k], benchmark && benchmark.ranks);
      grades[k] = { value: metrics[k], grade: g, score: GRADE_LIST.indexOf(g) };
    });
    const weak = Object.keys(grades).sort((a, b) => grades[a].score - grades[b].score).slice(0, 2);
    const attackable = (cards || []).slice(0, 5).map(c => ({ name: c.name || '球员', pos: getMainPos(c), def: Number(c.def) || 70 }))
      .sort((a, b) => a.def - b.def).slice(0, 2);
    return { metrics, grades, weak, attackable };
  }

  /* ---------- 战术 ---------- */
  const OFF_TACTICS = [
    { id: 'three', name: '三分轰炸', tip: '多投三分，专打对手外线弱点', need: 'threeFire', counter: 'pressure' },
    { id: 'inside', name: '内线强攻', tip: '多打篮下，专打对手内线弱点', need: 'insidePower', counter: 'rimProtect' },
    { id: 'pnr', name: '挡拆突分', tip: '内外结合，进攻更均衡', need: 'playmaking', counter: 'defOverall' },
    { id: 'space', name: '五外拉开', tip: '拉开空间，多投三分和中投', need: 'threeFire', counter: 'rebound' }
  ];
  const DEF_TACTICS = [
    { id: 'switch', name: '无限换防', tip: '紧逼外线，逼对手失误', counter: 'threeFire' },
    { id: 'press', name: '全场紧逼', tip: '全场逼抢，打乱对手节奏', counter: 'playmaking' },
    { id: 'drop', name: '收缩护框', tip: '收紧篮下，限制对手内线', counter: 'insidePower' },
    { id: 'man', name: '人盯人', tip: '稳守对位，减少空位', counter: null }
  ];
  const tacticById = (id, list) => (list || []).find(t => t.id === id) || null;
  // 兼容：既接受 profileFor 的结构化画像，也接受 grades 扁平表
  function gradesOf(p) { return p && p.grades ? p.grades : p; }

  function offenseMods(tacticId, myP0, oppP0) {
    const myP = gradesOf(myP0), oppP = gradesOf(oppP0);
    const t = tacticById(tacticId, OFF_TACTICS) || OFF_TACTICS[2];
    const exe = (myP[t.need].score - 4) * 0.0022;
    const counter = (8 - oppP[t.counter].score) * 0.0055;
    const cap = c => clamp(c, -0.012, 0.032);
    const zone = { three: 0, rim: 0, mid: 0 }, make = { three: 0, rim: 0, mid: 0 };
    if (t.id === 'three') { zone.three = 0.16; zone.mid = -0.10; zone.rim = -0.05; make.three = cap(counter * 0.8 + exe); }
    if (t.id === 'inside') { zone.rim = 0.18; zone.three = -0.10; make.rim = cap(counter * 0.8 + exe); }
    if (t.id === 'pnr') { zone.rim = 0.07; zone.mid = 0.05; zone.three = -0.02; make.three = cap(counter * 0.30 + exe); make.rim = cap(counter * 0.40 + exe); make.mid = cap(counter * 0.30 + exe); }
    if (t.id === 'space') { zone.three = 0.09; zone.mid = 0.03; zone.rim = -0.03; make.three = cap(counter * 0.6 + exe); make.mid = cap(counter * 0.25); }
    return { zone, make, counter, exe };
  }
  function defenseMods(tacticId, myP0, oppP0) {
    const myP = gradesOf(myP0), oppP = gradesOf(oppP0);
    const t = tacticById(tacticId, DEF_TACTICS) || DEF_TACTICS[3];
    const exe = (myP.defOverall.score - 4) * 0.0018;
    const counter = t.counter ? (8 - oppP[t.counter].score) * 0.0045 : 0;
    const make = { three: 0, rim: 0, mid: 0 };
    const res = { make, tov: 0, counter, exe };
    if (t.id === 'switch') { make.three -= clamp(counter * 0.5 + exe, 0, 0.018); make.rim -= clamp(counter * 0.2, 0, 0.008); }
    if (t.id === 'press') { res.tov = clamp(0.020 + counter * 0.5, 0, 0.045); make.three -= 0.004; make.rim -= 0.004; make.mid -= 0.004; }
    if (t.id === 'drop') { make.rim -= clamp(counter * 0.7, 0, 0.024); make.mid -= clamp(counter * 0.15, 0, 0.006); make.three += 0.005; }
    if (t.id === 'man') { make.mid -= 0.005; res.tov = 0.006; }
    return res;
  }
  function recommendTactics(oppP0, myP0) {
    const oppP = gradesOf(oppP0), myP = gradesOf(myP0);
    let bestOff = OFF_TACTICS[0].id, bo = -1e9;
    OFF_TACTICS.forEach(t => {
      const counter = 8 - oppP[t.counter].score;
      const exe = myP ? (myP[t.need].score - 4) : 0;
      const v = counter + exe * 0.8;
      if (v > bo) { bo = v; bestOff = t.id; }
    });
    let bestDef = DEF_TACTICS[3].id, bd = -1e9;
    DEF_TACTICS.forEach(t => {
      const counter = t.counter ? (8 - oppP[t.counter].score) : 1.5;
      const exe = myP ? (myP.defOverall.score - 4) * 0.5 : 0;
      const v = counter + exe;
      if (v > bd) { bd = v; bestDef = t.id; }
    });
    return { off: bestOff, def: bestDef };
  }
  function tacticEffectText(mode, tacticId, myP0, oppP0) {
    const myP = gradesOf(myP0), oppP = gradesOf(oppP0);
    if (mode === 'off') {
      const t = tacticById(tacticId, OFF_TACTICS);
      const counter = (8 - oppP[t.counter].score) * 0.0055;
      const exe = (myP[t.need].score - 4) * 0.0022;
      const pct = clamp(counter * 0.8 + exe, -0.012, 0.032) * 100;
      const weak = oppP[t.counter].score <= 4 ? '（弱环）' : '';
      return `${t.name}：对方${METRIC_DEFS[t.counter].name} ${oppP[t.counter].grade}${weak} → 命中 ${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%`;
    }
    const t = tacticById(tacticId, DEF_TACTICS);
    const exe = (myP.defOverall.score - 4) * 0.0018;
    if (!t.counter) return `${t.name}：限制对方中距离 -0.5% · 抢断倾向 +0.6%`;
    const counter = (8 - oppP[t.counter].score) * 0.0045;
    const weak = oppP[t.counter].score <= 4 ? '（弱环）' : '';
    return `${t.name}：对方${METRIC_DEFS[t.counter].name} ${oppP[t.counter].grade}${weak} → 压制 ${(counter * 0.5 + exe) * 100 >= 0 ? '+' : ''}${((counter * 0.5 + exe) * 100).toFixed(1)}%`;
  }
  /** 战术综合优势 ∈ [-1,1]，用于小幅影响胜负 */
  function tacticalSwing(offId, defId, myP0, oppP0) {
    const myP = gradesOf(myP0), oppP = gradesOf(oppP0);
    const o = offenseMods(offId, myP, oppP);
    const d = defenseMods(defId, myP, oppP);
    const ov = o.counter * 0.8 + o.exe;
    const dv = d.counter * 0.5 + d.exe;
    return clamp((ov + dv) / 0.064, -1, 1);
  }
  function winChanceWithTactics(baseChance, swing) {
    if (baseChance >= 1) return 1;
    if (baseChance <= 0) return 0;
    return clamp(baseChance + 0.06 * (swing || 0), 0.02, 0.98);
  }

  /* ---------- 分钟 / 轮换 ---------- */
  function pickLineupMinutes(team, rng, perTeamPoss) {
    if (!team.minutes || !team.bench.length) return team.starters.slice();
    const perApp = 48 / Math.max(1, perTeamPoss);
    const remain = team.players.map(p => Math.max(0.05, (team.minutes[cardKey(p.card)] || 0) - (team._min[p.pid] || 0)));
    const chosen = [];
    const w = remain.slice();
    for (let k = 0; k < 5; k++) {
      const total = w.reduce((s, v) => s + v, 0);
      let pickIdx = -1;
      if (total <= 0) pickIdx = w.indexOf(Math.max.apply(null, w));
      else {
        let r = rng() * total;
        for (let i = 0; i < w.length; i++) { r -= w[i]; if (r <= 0) { pickIdx = i; break; } }
      }
      if (pickIdx < 0) pickIdx = w.indexOf(Math.max.apply(null, w));
      chosen.push(team.players[pickIdx]);
      w[pickIdx] = 0;
    }
    chosen.forEach(p => { team._min[p.pid] = (team._min[p.pid] || 0) + perApp; });
    return chosen;
  }
  function pickLineupDefault(team, rng) {
    if (!team.bench.length) return team.starters.slice();
    if (rng() < 0.40) {
      const out = team.starters[Math.floor(rng() * team.starters.length)];
      const inP = team.bench[Math.floor(rng() * team.bench.length)];
      return team.starters.map(p => (p === out ? inP : p));
    }
    return team.starters.slice();
  }

  /* ---------- 单回合（带战术修正） ---------- */
  function simulatePossession(off, def, rng, opt, mods) {
    const useMinutes = !!(mods && mods.useMinutes);
    const lineup = useMinutes ? pickLineupMinutes(off, rng, mods.perTeamPoss) : pickLineupDefault(off, rng);
    lineup.forEach(p => { off._apps[p.pid] = (off._apps[p.pid] || 0) + 1; });
    const handler = pickWeighted(lineup, p => (p.oiq || 70) * 0.5 + (p.pss || 70) * 0.3 + (p.drb || 70) * 0.2, rng) || lineup[0];
    const homeBonus = opt && opt.homeCourt ? 0.015 : 0;

    const toBase = 0.105 + (def.ratings.def - off.ratings.off) * 0.0012;
    const pTO = clamp(toBase - norm(handler.drb) * 0.035 + ((mods && mods.tov) || 0), 0.05, 0.25);
    if (rng() < pTO) {
      const stealer = pickWeighted(def.players, p => p.diq, rng);
      return { type: 'tov', offense: off, defense: def, player: handler, stealer, points: 0, tov: 1, stl: stealer ? 1 : 0, fga: 0, fgm: 0, tpa: 0, tpm: 0, fta: 0, ftm: 0 };
    }
    const z = (mods && mods.zone) || {};
    const pThree = clamp(0.18 + norm(handler.tp) * 0.24 - norm(handler.ins) * 0.08 + (z.three || 0), 0.06, 0.55);
    const pRim = clamp(0.34 + norm(handler.ins) * 0.22 + norm(handler.dnk) * 0.12 - norm(handler.tp) * 0.06 + (z.rim || 0), 0.15, 0.70);
    const zone = rng() < pThree ? 'three' : (rng() < pRim ? 'rim' : 'mid');
    const mk = (mods && mods.make) || {};
    let make;
    if (zone === 'three') make = 0.275 + norm(handler.tp) * 0.22 + norm(handler.oiq) * 0.05 + homeBonus - norm(def.ratings.def) * 0.055 + (mk.three || 0);
    else if (zone === 'rim') make = 0.48 + norm(handler.ins) * 0.18 + norm(handler.dnk) * 0.08 + norm(handler.stre) * 0.04 + homeBonus - norm(def.ratings.def) * 0.06 + (mk.rim || 0);
    else make = 0.36 + norm(handler.fg) * 0.14 + norm(handler.oiq) * 0.04 + homeBonus - norm(def.ratings.def) * 0.05 + (mk.mid || 0);
    make = clamp(make, 0.15, 0.75);

    if (rng() < make) {
      const pts = zone === 'three' ? 3 : 2;
      let assister = null;
      if (rng() < 0.55 + norm(handler.pss) * 0.20) assister = pickWeighted(lineup.filter(p => p.pid !== handler.pid), p => p.pss, rng);
      let ftPoints = 0, fouler = null;
      if (zone !== 'three' && rng() < 0.055 + norm(handler.stre) * 0.03) {
        ftPoints = rng() < 0.55 + norm(handler.ft) * 0.40 ? 1 : 0;
        if (ftPoints) fouler = pickWeighted(def.players, p => 110 - p.diq, rng);
      }
      return { type: 'score', offense: off, defense: def, player: handler, assister, zone, points: pts + ftPoints, made: true, ftPoints, fouler, fga: 1, fgm: 1, tpa: zone === 'three' ? 1 : 0, tpm: zone === 'three' ? 1 : 0, fta: ftPoints ? 1 : 0, ftm: ftPoints };
    }
    if (rng() < 0.09) {
      const fta = 2; let ftm = 0;
      for (let i = 0; i < fta; i++) { if (rng() < 0.55 + norm(handler.ft) * 0.40) ftm++; }
      const fouler = pickWeighted(def.players, p => 110 - p.diq, rng);
      return { type: 'foul', offense: off, defense: def, player: handler, fouler, points: ftm, made: ftm > 0, fga: 0, fgm: 0, tpa: 0, tpm: 0, fta, ftm, pf: fouler ? 1 : 0 };
    }
    const offReb = clamp(0.22 + (off.ratings.reb - def.ratings.reb) * 0.0015 + norm(handler.ins) * 0.03, 0.10, 0.40);
    const isOffReb = rng() < offReb;
    const rebounder = pickWeighted((isOffReb ? off : def).players, p => p.reb * 0.7 + p.hgt * 0.3, rng);
    let blocker = null;
    if (zone === 'rim' && rng() < 0.06 + norm(def.ratings.def) * 0.05) blocker = pickWeighted(def.players, p => p.hgt * 0.6 + p.jmp * 0.4, rng);
    return { type: 'miss', offense: off, defense: def, player: handler, zone, points: 0, made: false, offReb: isOffReb, rebounder, blocker, fga: 1, fgm: 0, tpa: zone === 'three' ? 1 : 0, tpm: 0, fta: 0, ftm: 0, blk: blocker ? 1 : 0 };
  }

  /* ---------- Box ---------- */
  function newBoxRow(p) {
    return { pid: p.pid, name: p.name, pos: p.pos, card: p.card, min: 0, pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, tov: 0, pf: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, ftm: 0, fta: 0, apps: 0, offReb: 0 };
  }
  function applyEvent(ev) {
    const off = ev.offense, def = ev.defense;
    const shooter = off._box[ev.player.pid];
    if (!shooter) return;
    shooter.fga += ev.fga || 0; shooter.fgm += ev.fgm || 0;
    shooter.tpa += ev.tpa || 0; shooter.tpm += ev.tpm || 0;
    shooter.fta += ev.fta || 0; shooter.ftm += ev.ftm || 0;
    shooter.pts += ev.points || 0;
    if (ev.type === 'tov') { shooter.tov += 1; if (ev.stealer && def._box[ev.stealer.pid]) def._box[ev.stealer.pid].stl += 1; }
    if (ev.assister && off._box[ev.assister.pid]) off._box[ev.assister.pid].ast += 1;
    if (ev.fouler && def._box[ev.fouler.pid]) def._box[ev.fouler.pid].pf += 1;
    if (ev.type === 'miss') {
      if (ev.blocker && def._box[ev.blocker.pid]) def._box[ev.blocker.pid].blk += 1;
      if (ev.rebounder) { const rb = (ev.offReb ? off : def)._box[ev.rebounder.pid]; if (rb) rb.reb += 1; }
    }
  }

  /* ---------- 比赛 ---------- */
  function fmtClock(sec) {
    sec = Math.max(0, Math.round(sec));
    return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
  }
  function blankQStat() { return { pts: 0, tpa: 0, tpm: 0, rimA: 0, rimM: 0, midA: 0, midM: 0, tov: 0, stl: 0, blk: 0, oreb: 0 }; }
  function addQStat(off, def, ev) {
    off.pts += ev.points || 0;
    off.tpa += ev.tpa || 0; off.tpm += ev.tpm || 0;
    if (ev.zone === 'rim') { off.rimA += ev.fga || 0; off.rimM += ev.fgm || 0; }
    if (ev.zone === 'mid') { off.midA += ev.fga || 0; off.midM += ev.fgm || 0; }
    if (ev.type === 'tov') { off.tov++; if (ev.stealer) def.stl++; }
    if (ev.blocker) def.blk++;
    if (ev.offReb) off.oreb++;
  }
  function buildPlay(sim, ev, homeOff, q, clock) {
    const tacticsHome = sim.tactics.home, tacticsAway = sim.tactics.away;
    const offTac = tacticById(homeOff ? tacticsHome.off : tacticsAway.off, OFF_TACTICS) || OFF_TACTICS[2];
    const defTac = tacticById(homeOff ? tacticsAway.def : tacticsHome.def, DEF_TACTICS) || DEF_TACTICS[3];
    const offId = offTac.id, defId = defTac.id;
    const nm = ev.player.name;
    const assist = ev.assister ? ev.assister.name : null;
    const reb = ev.rebounder ? ev.rebounder.name : null;
    let text = '', tag = '';
    if (ev.type === 'score') {
      if (ev.zone === 'three') {
        text = `${nm} 三分命中${assist ? `（${assist} 助攻）` : ''}`;
        if (offId === 'three' || offId === 'space') tag = offTac.name;
      } else if (ev.zone === 'rim') {
        const verb = offId === 'inside' ? '强攻篮下得手' : offId === 'pnr' ? '挡拆顺下得分' : '突破上篮得手';
        text = `${nm} ${verb}${assist ? `（${assist} 助攻）` : ''}`;
        if (offId === 'inside' || offId === 'pnr') tag = offTac.name;
      } else {
        text = `${nm} ${offId === 'pnr' ? '挡拆后中投命中' : '中距离跳投命中'}${assist ? `（${assist} 助攻）` : ''}`;
        if (offId === 'pnr') tag = offTac.name;
      }
      if (ev.ftPoints) text += '，加罚命中';
      if (ev.fouler) text += `（${ev.fouler.name} 犯规）`;
    } else if (ev.type === 'foul') {
      text = `${nm} 造成 ${ev.fouler ? ev.fouler.name : ''} 犯规，两罚 ${ev.ftm} 中`;
    } else if (ev.type === 'tov') {
      text = `${nm} 失误${ev.stealer ? `，被 ${ev.stealer.name} 抢断` : ''}`;
      if (defId === 'press') tag = '全场紧逼';
    } else {
      text = `${nm} ${ev.zone === 'three' ? '三分' : ev.zone === 'rim' ? '篮下' : '中距离'}不中`;
      if (ev.blocker) {
        text += `，被 ${ev.blocker.name} 封盖`;
        if (defId === 'drop') tag = '收缩护框';
      } else if (ev.zone === 'three' && defId === 'switch') tag = '无限换防';
      else if (ev.zone === 'mid' && defId === 'man') tag = '人盯人';
      if (ev.offReb && reb) text += `，${reb} 抢下前场篮板`;
    }
    return { quarter: q, clock, side: homeOff ? 'home' : 'away', type: ev.type, text, tag, points: ev.points || 0, player: nm };
  }
  function quarterEffectText(sim) {
    const userHome = sim.userSide !== 'away';
    const ut = userHome ? sim.tactics.home : sim.tactics.away;
    const off = tacticById(ut.off, OFF_TACTICS) || OFF_TACTICS[2];
    const def = tacticById(ut.def, DEF_TACTICS) || DEF_TACTICS[3];
    return `本节战术：${off.name} · ${def.name}`;
  }
  function quarterMods(sim) {
    const uo = offenseMods(sim.tactics.home.off, sim.homeProfile, sim.awayProfile);
    const ao = offenseMods(sim.tactics.away.off, sim.awayProfile, sim.homeProfile);
    const ud = defenseMods(sim.tactics.home.def, sim.homeProfile, sim.awayProfile);
    const ad = defenseMods(sim.tactics.away.def, sim.awayProfile, sim.homeProfile);
    const merge = (a, b) => ({ three: (a.three || 0) + (b.three || 0), rim: (a.rim || 0) + (b.rim || 0), mid: (a.mid || 0) + (b.mid || 0) });
    const pb = sim.powerBias || { home: 0, away: 0 };
    const hm = merge(uo.make, ad.make), am = merge(ao.make, ud.make);
    ['three', 'rim', 'mid'].forEach(k => { hm[k] = (hm[k] || 0) + (pb.home || 0); am[k] = (am[k] || 0) + (pb.away || 0); });
    return {
      home: { zone: uo.zone, make: hm, tov: ad.tov, useMinutes: !!sim.home.minutes, perTeamPoss: sim.perTeamPoss },
      away: { zone: ao.zone, make: am, tov: ud.tov, useMinutes: !!sim.away.minutes, perTeamPoss: sim.perTeamPoss }
    };
  }

  function createMatch(cfg) {
    const home = buildTeam(cfg.home);
    const away = buildTeam(cfg.away);
    const benchmark = cfg.benchmark;
    const sim = {
      home, away,
      homeProfile: profileFor(home.starters.map(p => p.card), benchmark),
      awayProfile: profileFor(away.starters.map(p => p.card), benchmark),
      tactics: {
        home: Object.assign({ off: 'pnr', def: 'man' }, cfg.tactics && cfg.tactics.home),
        away: Object.assign({ off: 'pnr', def: 'man' }, cfg.tactics && cfg.tactics.away)
      },
      totalPoss: Math.max(120, Math.round((home.ratings.pace + away.ratings.pace) / 2) * 2),
      possIndex: 0, homePts: 0, awayPts: 0, ot: 0,
      quarters: [], qStats: [], qMods: [], plays: [],
      rng: makeRng(cfg.seed != null ? cfg.seed : (Date.now() & 0x7fffffff)),
      forcedWinner: cfg.forcedWinner || null,
      userSide: cfg.userSide || 'home',
      powerBias: cfg.powerBias || { home: 0, away: 0 }
    };
    sim.perTeamPoss = sim.totalPoss / 2;
    [home, away].forEach(t => {
      t._apps = {}; t._box = {}; t._min = {};
      t.players.forEach(p => { t._box[p.pid] = newBoxRow(p); });
    });
    sim.mods = quarterMods(sim);
    return sim;
  }

  function simPossessions(sim, n, qLabel, periodSec) {
    const mods = quarterMods(sim);
    sim.mods = mods;
    const qsHome = blankQStat(), qsAway = blankQStat();
    const secPer = n ? periodSec / n : 0;
    const ut = sim.userSide === 'away' ? sim.tactics.away : sim.tactics.home;
    const ot = sim.userSide === 'away' ? sim.tactics.home : sim.tactics.away;
    sim.plays.push({
      quarter: qLabel, clock: fmtClock(periodSec), side: 'system', type: 'system',
      text: `${typeof qLabel === 'number' ? '第 ' + qLabel + ' 节开始' : '加时 ' + sim.ot + ' 开始'} · 我方 ${tacticById(ut.off, OFF_TACTICS).name} / ${tacticById(ut.def, DEF_TACTICS).name} · 对方 ${tacticById(ot.off, OFF_TACTICS).name} / ${tacticById(ot.def, DEF_TACTICS).name}`,
      tag: '', points: 0, scoreHome: sim.homePts, scoreAway: sim.awayPts
    });
    let hg = 0, ag = 0;
    for (let i = 0; i < n; i++) {
      const homeOff = (sim.possIndex % 2 === 0);
      const off = homeOff ? sim.home : sim.away;
      const def = homeOff ? sim.away : sim.home;
      const md = homeOff ? mods.home : mods.away;
      const ev = simulatePossession(off, def, sim.rng, { homeCourt: homeOff }, md);
      applyEvent(ev);
      addQStat(homeOff ? qsHome : qsAway, homeOff ? qsAway : qsHome, ev);
      if (homeOff) hg += ev.points || 0; else ag += ev.points || 0;
      const play = buildPlay(sim, ev, homeOff, qLabel, fmtClock(periodSec - (i + 1) * secPer));
      play.scoreHome = sim.homePts + hg;
      play.scoreAway = sim.awayPts + ag;
      sim.plays.push(play);
      sim.possIndex++;
    }
    sim.homePts += hg; sim.awayPts += ag;
    sim.plays.push({ quarter: qLabel, clock: '', side: 'system', type: 'summary', text: quarterEffectText(sim, qsHome, qsAway), tag: '', points: 0, scoreHome: sim.homePts, scoreAway: sim.awayPts });
    sim.qStats.push({ quarter: qLabel, home: qsHome, away: qsAway });
    sim.qMods.push({ quarter: qLabel, home: mods.home, away: mods.away });
    return { homeGain: hg, awayGain: ag };
  }

  function playQuarter(sim) {
    const n = Math.round(sim.totalPoss / 4);
    const q = sim.quarters.length + 1;
    const g = simPossessions(sim, n, q, 720);
    const rec = { quarter: q, home: g.homeGain, away: g.awayGain, totalHome: sim.homePts, totalAway: sim.awayPts };
    sim.quarters.push(rec);
    return rec;
  }
  function playOvertime(sim) {
    sim.ot++;
    const g = simPossessions(sim, 10, 'OT' + sim.ot, 300);
    const rec = { quarter: 'OT' + sim.ot, home: g.homeGain, away: g.awayGain, totalHome: sim.homePts, totalAway: sim.awayPts };
    sim.quarters.push(rec);
    return rec;
  }
  function gameOver(sim) {
    if (sim.quarters.length < 4) return false;
    return sim.homePts !== sim.awayPts || sim.ot >= 20;
  }

  function finalizeMinutes(sim) {
    const perTeamPoss = Math.max(1, sim.perTeamPoss);
    [sim.home, sim.away].forEach(t => {
      const isFive = !t.bench.length;
      t.players.forEach(p => {
        const row = t._box[p.pid];
        row.apps = t._apps[p.pid] || 0;
        row.min = isFive ? 48 : clamp(Math.round(48 * row.apps / perTeamPoss), 0, 48);
      });
      if (isFive) return;
      const rows = t.players.map(p => t._box[p.pid]).sort((a, b) => b.apps - a.apps);
      let diff = 240 - rows.reduce((s, r) => s + r.min, 0), guard = 0;
      while (diff !== 0 && guard < 300) {
        const r = rows[guard % rows.length];
        if (diff > 0 && r.min < 48) { r.min++; diff--; }
        else if (diff < 0 && r.min > 0) { r.min--; diff++; }
        guard++;
      }
    });
  }

  function toLegacyRows(sim, side) {
    const team = side === 'home' ? sim.home : sim.away;
    const diff = sim.homePts - sim.awayPts;
    const sign = side === 'home' ? 1 : -1;
    return team.players.map(p => {
      const r = team._box[p.pid];
      return {
        name: p.name,
        pos: p.pos,
        posCN: POS_CN[p.pos] || p.pos,
        minStr: `${r.min | 0}'00`,
        pts: r.pts | 0,
        reb: r.reb | 0,
        ast: r.ast | 0,
        fg: `${r.fgm | 0}/${r.fga | 0}`,
        tp: `${r.tpm | 0}/${r.tpa | 0}`,
        ft: `${r.ftm | 0}/${r.fta | 0}`,
        stl: r.stl | 0,
        blk: r.blk | 0,
        tov: r.tov | 0,
        pf: r.pf | 0,
        pm: Math.round(diff * sign * (r.min | 0) / 48)
      };
    });
  }

  function chooseAITactics(sim, side) {
    const my = side === 'home' ? sim.homeProfile : sim.awayProfile;
    const opp = side === 'home' ? sim.awayProfile : sim.homeProfile;
    return recommendTactics(opp, my);
  }

  /** 强制胜负兜底：末端调整 2 分，仅用于关卡/选秀的既定胜负 */
  function applyClutchCorrection(sim, target) {
    const need = target === 'home' ? (sim.awayPts - sim.homePts + 2) : (sim.homePts - sim.awayPts + 2);
    if (need <= 0) return;
    if (target === 'home') sim.homePts += need; else sim.awayPts += need;
    const last = sim.quarters[sim.quarters.length - 1];
    if (last) { if (target === 'home') last.home += need; else last.away += need; last.totalHome = sim.homePts; last.totalAway = sim.awayPts; }
    const team = target === 'home' ? sim.home : sim.away;
    const row = team.players.map(p => team._box[p.pid]).sort((a, b) => b.pts - a.pts)[0];
    if (row) row.pts += need;
    sim.plays.push({ quarter: sim.quarters.length ? sim.quarters[sim.quarters.length - 1].quarter : 4, clock: '0:00', side: target, type: 'score', text: `${row ? row.name : '球员'} 终场前关键得分`, tag: '', points: need });
    if (sim.plays.length) {
      for (let i = sim.plays.length - 1; i >= 0; i--) {
        if (sim.plays[i].side === target && sim.plays[i].type === 'score') { sim.plays[i].points += need; break; }
      }
    }
  }

  function finishMatch(sim) {
    if (sim.forcedWinner && sim.homePts !== sim.awayPts) {
      const winner = sim.homePts > sim.awayPts ? 'home' : 'away';
      if (winner !== sim.forcedWinner) applyClutchCorrection(sim, sim.forcedWinner);
    }
    finalizeMinutes(sim);
    return {
      homeScore: sim.homePts,
      awayScore: sim.awayPts,
      ot: sim.ot,
      quarters: sim.quarters,
      plays: sim.plays,
      qStats: sim.qStats,
      qMods: sim.qMods,
      homeBox: toLegacyRows(sim, 'home'),
      awayBox: toLegacyRows(sim, 'away'),
      homeProfile: sim.homeProfile,
      awayProfile: sim.awayProfile,
      tactics: sim.tactics,
      userSide: sim.userSide,
      homeTeam: sim.home,
      awayTeam: sim.away
    };
  }

  global.TacticsCore = {
    POSITIONS, POS_CN, GRADE_LIST, METRIC_DEFS,
    OFF_TACTICS, DEF_TACTICS,
    clamp, norm, deriveInternal, buildSimPlayer, teamRatings, buildTeam,
    buildBenchmark, profileFor, rawProfile, assignSlots, slotFitScore,
    offenseMods, defenseMods, recommendTactics, tacticEffectText, tacticalSwing, winChanceWithTactics,
    createMatch, playQuarter, playOvertime, gameOver, finishMatch,
    chooseAITactics, finalizeMinutes, toLegacyRows,
    tacticById
  };
})(window);
