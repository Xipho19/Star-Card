/**
 * 球星卡 · 征战联盟 —— 比赛模拟引擎（纯函数，无 DOM / 无项目依赖）
 *
 * 设计约束（见 docs/比赛赛季系统接入信息报告.md 与落地方案）：
 * - 主工程 index.html 的游戏代码在 IIFE 内，POOL/attrs/state 均为闭包私有；
 *   因此本引擎只接收"纯数据卡牌"：
 *     { id|pid, name, pos, alts?, ovr, atk, def, three, reb, play, ath, uid? }
 *   六维由 index.html 的 attrs() 预处理后再传入（引擎不再做位置加成）。
 * - 所有对外函数挂 window.SimEngine，控制台可独立测试。
 * - 带 seed 可复现；引擎不读写存档。
 */
(function (global) {
  'use strict';

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  // 六维 40..99 -> 0..1（与主工程 attrs() 的输出范围一致）
  const norm = v => clamp((Number(v) || 40) - 40, 0, 59) / 59;
  const to100 = v => clamp(Math.round(v), 25, 99);

  const POS_HGT = { PG: 58, SG: 66, SF: 74, PF: 84, C: 92 };
  const POS_ORDER = ['PG', 'SG', 'SF', 'PF', 'C'];

  /* ==========================================================
   * 随机与辅助（附录 C）
   * ========================================================== */
  function makeRng(seed) {
    let s = (Number(seed) || 1) >>> 0;
    if (s === 0) s = 1;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function pickWeighted(list, weightFn, rng) {
    if (!list || !list.length) return null;
    const weights = list.map(p => Math.max(0, Number(weightFn(p)) || 0));
    const total = weights.reduce((a, b) => a + b, 0);
    if (total <= 0) return list[Math.floor(rng() * list.length)];
    let r = rng() * total;
    for (let i = 0; i < list.length; i++) {
      r -= weights[i];
      if (r <= 0) return list[i];
    }
    return list[list.length - 1];
  }

  function pickHandler(lineup, rng) {
    return pickWeighted(
      lineup,
      p => (p.oiq || 70) * 0.5 + (p.pss || 70) * 0.3 + (p.drb || 70) * 0.2,
      rng
    );
  }

  function pickLineup(team, rng) {
    const starters = (team.starters || []).slice();
    if (!team.bench || !team.bench.length) return starters;
    // 第一版：60% 纯首发，40% 换一名替补上来（轮换痕迹同时记入出场时间）
    if (rng() < 0.40) {
      const out = starters[Math.floor(rng() * starters.length)];
      const inP = team.bench[Math.floor(rng() * team.bench.length)];
      return starters.map(p => (p === out ? inP : p));
    }
    return starters;
  }

  /* ==========================================================
   * 六维 → 15 项内部属性（方案 4.3）
   * ========================================================== */
  function getMainPos(card, slotPos) {
    const raw = slotPos || (card && card.pos) || (card && card.alts && card.alts[0]) || 'SF';
    const p = String(raw).toUpperCase();
    return POS_HGT[p] ? p : 'SF';
  }

  function deriveInternal(card, slotPos) {
    // 主工程 attrs 为闭包私有；六维一律由调用方预处理后放在 card 上
    const attrs = {
      atk: Number(card && card.atk) || 70,
      def: Number(card && card.def) || 70,
      three: Number(card && card.three) || 70,
      reb: Number(card && card.reb) || 70,
      play: Number(card && card.play) || 70,
      ath: Number(card && card.ath) || 70
    };

    const atk = attrs.atk, def = attrs.def, three = attrs.three;
    const reb = attrs.reb, play = attrs.play, ath = attrs.ath;
    const ovr = Number(card && card.ovr) || 70;

    const pos = getMainPos(card, slotPos);
    const alts = (card && card.alts) || [];
    const altBonus = alts.some(p => {
      const s = String(p).toUpperCase();
      return s === 'C' || s === 'PF';
    }) ? 3 : 0;

    const hgt = clamp(Math.round(POS_HGT[pos] + altBonus + (ovr - 80) * 0.12), 50, 99);

    return {
      hgt,
      stre: to100(30 + norm(def) * 24 + norm(ath) * 18 + norm(reb) * 14 + norm(atk) * 6),
      spd:  to100(30 + norm(play) * 26 + norm(ath) * 22 + norm(three) * 10 + norm(def) * 8),
      jmp:  to100(30 + norm(ath) * 28 + norm(reb) * 16 + norm(def) * 8 + norm(three) * 6),
      endu: to100(40 + norm(ath) * 22 + norm(def) * 12 + norm(play) * 10 + norm(atk) * 8),
      ins:  to100(25 + norm(atk) * 32 + norm(reb) * 18 + norm(ath) * 12 + norm(def) * 6),
      dnk:  to100(25 + norm(ath) * 32 + norm(atk) * 14 + norm(reb) * 10),
      ft:   to100(38 + norm(three) * 32 + norm(play) * 12 + norm(atk) * 8),
      fg:   to100(28 + norm(three) * 30 + norm(atk) * 24 + norm(play) * 8),
      tp:   to100(25 + norm(three) * 54 + norm(play) * 8 + norm(atk) * 4),
      diq:  to100(32 + norm(def) * 38 + norm(play) * 12 + norm(reb) * 10),
      oiq:  to100(32 + norm(play) * 32 + norm(atk) * 18 + norm(three) * 10),
      drb:  to100(32 + norm(play) * 32 + norm(ath) * 18 + norm(atk) * 8),
      pss:  to100(25 + norm(play) * 48 + norm(atk) * 10 + norm(three) * 6),
      reb:  to100(25 + norm(reb) * 44 + norm(def) * 16 + norm(ath) * 8),
      pot:  clamp(Math.round(ovr), 40, 99)
    };
  }

  /* ==========================================================
   * 球员 / 球队构建（方案 5.2、附录 A）
   * ========================================================== */
  function buildSimPlayer(card, slotPos, prefix) {
    const a = deriveInternal(card, slotPos);
    return Object.assign({
      pid: (prefix || 'ai') + ':' + (card.uid || card.id || card.name || 'x'),
      name: card.name || card.full || '球员',
      pos: getMainPos(card, slotPos),
      card
    }, a, {
      atk: Number(card.atk) || 70,
      three: Number(card.three) || 70
    });
  }

  function teamRatings(players) {
    const avg = key => {
      const vals = players.map(p => Number(p[key])).filter(Number.isFinite);
      return vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : 70;
    };
    const avgOr = (key, fallback) => (players.some(p => Number.isFinite(Number(p[key]))) ? avg(key) : avg(fallback));

    const off = (
      avg('oiq') * 0.22 + avg('tp') * 0.16 + avg('fg') * 0.14 +
      avg('ins') * 0.12 + avg('pss') * 0.18 + avg('drb') * 0.10 +
      avgOr('atk', 'oiq') * 0.08
    );
    const def = (
      avg('diq') * 0.35 + avg('spd') * 0.15 + avg('stre') * 0.15 +
      avg('hgt') * 0.20 + avg('jmp') * 0.15
    );
    const reb = avg('reb') * 0.55 + avg('hgt') * 0.30 + avg('stre') * 0.15;
    const pace = clamp(92 + (avg('spd') - 70) * 0.25 + (avg('pss') - 70) * 0.12, 88, 104);

    return { off, def, reb, pace };
  }

  function buildSimTeam(def) {
    const cards = (def.cards || []).slice();
    const startersRaw = (def.starters && def.starters.length ? def.starters : cards.slice(0, 5)).slice(0, 5);
    const benchRaw = (def.bench && def.bench.length ? def.bench : cards.slice(5, 9)).slice(0, 4);

    const prefix = (def.isUser ? 'u' : 'ai') + ':' + (def.tid == null ? 0 : def.tid);
    const players = startersRaw.concat(benchRaw).map((c, i) =>
      buildSimPlayer(c, i < 5 ? (c.pos || 'SF') : (c.pos || 'SF'), prefix)
    );

    return {
      tid: def.tid,
      name: def.name || '球队',
      abbr: def.abbr || '',
      isUser: !!def.isUser,
      players,
      starters: players.slice(0, 5),
      bench: players.slice(5),
      ratings: teamRatings(players),
      seed: def.seed || 1
    };
  }

  /* ==========================================================
   * 单回合模拟（方案 5.5，第一版可落地参数）
   * ========================================================== */
  function simulatePossession(off, def, rng, opt) {
    const lineup = pickLineup(off, rng);
    lineup.forEach(p => { off._apps[p.pid] = (off._apps[p.pid] || 0) + 1; });
    const handler = pickHandler(lineup, rng);

    const offRatings = off.ratings;
    const defRatings = def.ratings;
    const homeBonus = opt && opt.homeCourt ? 0.015 : 0;

    // 1) 失误
    const toBase = 0.105 + (defRatings.def - offRatings.off) * 0.0012;
    const pTO = clamp(toBase - norm(handler.drb) * 0.035, 0.06, 0.20);
    if (rng() < pTO) {
      const stealer = pickWeighted(def.players, p => p.diq, rng);
      return {
        type: 'tov', offense: off, defense: def, player: handler, stealer, points: 0,
        tov: 1, stl: stealer ? 1 : 0, fga: 0, fgm: 0, tpa: 0, tpm: 0, fta: 0, ftm: 0
      };
    }

    // 2) 选择出手区域
    const pThree = clamp(0.18 + norm(handler.tp) * 0.24 - norm(handler.ins) * 0.08, 0.10, 0.48);
    const pRim = clamp(0.34 + norm(handler.ins) * 0.22 + norm(handler.dnk) * 0.12 - norm(handler.tp) * 0.06, 0.22, 0.62);
    const zone = rng() < pThree ? 'three' : (rng() < pRim ? 'rim' : 'mid');

    // 3) 命中率
    let make;
    if (zone === 'three') {
      make = 0.275 + norm(handler.tp) * 0.22 + norm(handler.oiq) * 0.05
           + homeBonus - norm(defRatings.def) * 0.055;
    } else if (zone === 'rim') {
      make = 0.48 + norm(handler.ins) * 0.18 + norm(handler.dnk) * 0.08
           + norm(handler.stre) * 0.04 + homeBonus - norm(defRatings.def) * 0.06;
    } else {
      make = 0.36 + norm(handler.fg) * 0.14 + norm(handler.oiq) * 0.04
           + homeBonus - norm(defRatings.def) * 0.05;
    }
    make = clamp(make, 0.18, 0.72);

    if (rng() < make) {
      const pts = zone === 'three' ? 3 : 2;
      // 助攻
      let assister = null;
      if (rng() < 0.55 + norm(handler.pss) * 0.20) {
        assister = pickWeighted(lineup.filter(p => p.pid !== handler.pid), p => p.pss, rng);
      }
      // 2+1 / 3+1
      let ftPoints = 0;
      let fouler = null;
      if (zone !== 'three' && rng() < 0.055 + norm(handler.stre) * 0.03) {
        ftPoints = rng() < 0.55 + norm(handler.ft) * 0.40 ? 1 : 0;
        if (ftPoints) fouler = pickWeighted(def.players, p => 110 - p.diq, rng);
      }
      return {
        type: 'score', offense: off, defense: def, player: handler, assister, zone,
        points: pts + ftPoints, made: true, ftPoints, fouler,
        fga: 1, fgm: 1,
        tpa: zone === 'three' ? 1 : 0,
        tpm: zone === 'three' ? 1 : 0,
        fta: ftPoints ? 1 : 0,
        ftm: ftPoints
      };
    }

    // 3.5) 投失 →犯规送罚球（补充项，让 pf/totals 更接近真实）
    if (rng() < 0.09) {
      const fta = 2;
      let ftm = 0;
      for (let i = 0; i < fta; i++) {
        if (rng() < 0.55 + norm(handler.ft) * 0.40) ftm++;
      }
      const fouler = pickWeighted(def.players, p => 110 - p.diq, rng);
      return {
        type: 'foul', offense: off, defense: def, player: handler, fouler,
        points: ftm, made: ftm > 0,
        fga: 0, fgm: 0, tpa: 0, tpm: 0, fta, ftm,
        pf: fouler ? 1 : 0
      };
    }

    // 4) 篮板
    const offReb = clamp(
      0.22 + (offRatings.reb - defRatings.reb) * 0.0015 + norm(handler.ins) * 0.03,
      0.10, 0.40
    );
    const isOffReb = rng() < offReb;
    const rebounder = pickWeighted(
      (isOffReb ? off : def).players,
      p => p.reb * 0.7 + p.hgt * 0.3,
      rng
    );

    // 5) 盖帽
    let blocker = null;
    if (zone === 'rim' && rng() < 0.06 + norm(defRatings.def) * 0.05) {
      blocker = pickWeighted(def.players, p => p.hgt * 0.6 + p.jmp * 0.4, rng);
    }

    return {
      type: 'miss', offense: off, defense: def, player: handler, zone, points: 0, made: false,
      offReb: isOffReb, rebounder, blocker,
      fga: 1, fgm: 0,
      tpa: zone === 'three' ? 1 : 0,
      tpm: 0, fta: 0, ftm: 0,
      blk: blocker ? 1 : 0
    };
  }

  /* ==========================================================
   * Box score
   * ========================================================== */
  const BOX_KEYS = ['min', 'pts', 'reb', 'ast', 'stl', 'blk', 'tov', 'pf',
    'fgm', 'fga', 'tpm', 'tpa', 'ftm', 'fta', 'offReb', 'defReb', 'apps'];

  function newBoxRow(p) {
    const row = { pid: p.pid, name: p.name, pos: p.pos, isUser: !!p.card && !!p.card.uid };
    BOX_KEYS.forEach(k => { row[k] = 0; });
    return row;
  }

  function emptyTotals() {
    const t = {};
    ['pts', 'reb', 'ast', 'stl', 'blk', 'tov', 'pf', 'fgm', 'fga', 'tpm', 'tpa', 'ftm', 'fta'].forEach(k => { t[k] = 0; });
    return t;
  }

  function buildBox(team, totalPossessions, rng) {
    const rows = {};
    team.players.forEach(p => { rows[p.pid] = newBoxRow(p); });
    // 出场时间：按在场回合占比折算 48 分钟
    team.players.forEach(p => {
      const apps = team._apps[p.pid] || 0;
      rows[p.pid].apps = apps;
      rows[p.pid].min = clamp(Math.round(48 * apps / Math.max(1, totalPossessions)), 0, 48);
    });
    return rows;
  }

  function applyEventToBox(box, ev) {
    const off = ev.offense, def = ev.defense;
    const hit = (team, pid) => team && team._box[pid];
    const shooter = hit(off, ev.player && ev.player.pid);
    if (!shooter) return;

    shooter.fga += ev.fga || 0;
    shooter.fgm += ev.fgm || 0;
    shooter.tpa += ev.tpa || 0;
    shooter.tpm += ev.tpm || 0;
    shooter.fta += ev.fta || 0;
    shooter.ftm += ev.ftm || 0;
    shooter.pts += ev.points || 0;

    if (ev.type === 'tov') {
      shooter.tov += 1;
      const stealer = ev.stealer && hit(def, ev.stealer.pid);
      if (stealer) stealer.stl += 1;
    }
    if (ev.assister) {
      const a = hit(off, ev.assister.pid);
      if (a) a.ast += 1;
    }
    if (ev.fouler) {
      const f = hit(def, ev.fouler.pid);
      if (f) f.pf += 1;
    }
    if (ev.type === 'miss') {
      if (ev.blocker) {
        const b = hit(def, ev.blocker.pid);
        if (b) b.blk += 1;
      }
      if (ev.rebounder) {
        const rb = hit(ev.offReb ? off : def, ev.rebounder.pid);
        if (rb) {
          rb.reb += 1;
          if (ev.offReb) rb.offReb += 1; else rb.defReb += 1;
        }
      }
    }
  }

  function finalizeBox(team) {
    const players = team.players.map(p => team._box[p.pid]).filter(Boolean);
    const totals = emptyTotals();
    players.forEach(r => {
      for (const k in totals) totals[k] += r[k] || 0;
    });
    return { players, totals };
  }

  /* ==========================================================
   * 单场比赛主循环（方案 5.4：pace 决定回合数，平分加时）
   * ========================================================== */
  function simulateGame(home, away, opts) {
    opts = opts || {};
    const seed = opts.seed != null ? Number(opts.seed) : (Date.now() & 0x7fffffff);
    const rng = makeRng(seed);

    // 清空每场临时容器（复用 buildSimTeam 产物时安全）
    [home, away].forEach(t => {
      t._apps = {};
      t._box = {};
      t.players.forEach(p => { t._box[p.pid] = newBoxRow(p); });
    });

    const totalPoss = Math.max(120, Math.round((home.ratings.pace + away.ratings.pace) / 2) * 2);
    let homePts = 0, awayPts = 0;
    // 主场多 1.5% 的回合进攻收益通过 homeCourt 传给 simulatePossession
    for (let i = 0; i < totalPoss; i++) {
      const homeOff = (i % 2 === 0);
      const ev = homeOff
        ? simulatePossession(home, away, rng, { homeCourt: !opts.neutral })
        : simulatePossession(away, home, rng, { homeCourt: false });
      if (homeOff) {
        homePts += ev.points || 0;
        applyEventToBox(home._box, ev);
      } else {
        awayPts += ev.points || 0;
        applyEventToBox(away._box, ev);
      }
    }

    // 加时：各 5 回合，最多 20 个加时
    let ot = 0;
    while (homePts === awayPts && ot < 20) {
      ot++;
      for (let i = 0; i < 5; i++) {
        let ev = simulatePossession(home, away, rng, { homeCourt: !opts.neutral });
        homePts += ev.points || 0;
        applyEventToBox(home._box, ev);
        ev = simulatePossession(away, home, rng, { homeCourt: false });
        awayPts += ev.points || 0;
        applyEventToBox(away._box, ev);
      }
    }

    // 出场时间：按在场回合占比折算，并归一化到全队合计 240 分钟（5 人 × 48 分钟）
    // 每个回合有 5 人在场，totalApps = 5 × 回合数，故单人时间 = 240 × 个人回合占比
    [home, away].forEach(team => {
      const totalApps = Object.keys(team._apps).reduce((s, k) => s + (team._apps[k] || 0), 0);
      team.players.forEach(p => {
        const row = team._box[p.pid];
        if (row) row.min = clamp(Math.round(240 * (team._apps[p.pid] || 0) / Math.max(1, totalApps)), 0, 48);
      });
    });

    const homeBox = finalizeBox(home);
    const awayBox = finalizeBox(away);

    // 自洽兜底：球员得分合计必须等于球队总分
    const fixTotal = (box, score) => {
      const sum = box.players.reduce((s, r) => s + (r.pts | 0), 0);
      const diff = score - sum;
      if (diff !== 0 && box.players.length) {
        const top = box.players.slice().sort((a, b) => b.pts - a.pts)[0];
        top.pts += diff;
        box.totals.pts += diff;
      }
    };
    fixTotal(homeBox, homePts);
    fixTotal(awayBox, awayPts);

    const result = {
      homeScore: homePts,
      awayScore: awayPts,
      ot,
      homeBox,
      awayBox,
      seed
    };

    // 逐回合事件（可选）：用同 seed 重放一遍并录事件，保持可复现
    if (opts.playByPlay) {
      result.events = buildPlayByPlay(home, away, seed);
    }

    return result;
  }

  /* ==========================================================
   * Play-by-play 事件导出（供赛季文字直播二次消费）
   * 说明：真实回合在 simulateGame 内已消耗 rng；为保持"带 seed 可复现"
   * 且不重跑两遍，这里采用"重放式"：用同 seed 再跑一遍并录事件。
   * ========================================================== */
  function buildPlayByPlay(home, away, seed) {
    const rng = makeRng(seed);
    [home, away].forEach(t => {
      t._apps = {};
    });
    const totalPoss = Math.max(120, Math.round((home.ratings.pace + away.ratings.pace) / 2) * 2);
    const events = [];
    let hm = 0, aw = 0;
    const qLen = Math.ceil(totalPoss / 4);
    const push = (ev, q) => {
      events.push({
        kind: ev.type === 'score' ? 'score' : ev.type,
        side: ev.offense === home ? 'home' : 'away',
        player: ev.player && ev.player.name,
        assister: ev.assister && ev.assister.name,
        stealer: ev.stealer && ev.stealer.name,
        blocker: ev.blocker && ev.blocker.name,
        rebounder: ev.rebounder && ev.rebounder.name,
        offReb: !!ev.offReb,
        zone: ev.zone,
        points: ev.points || 0,
        quarter: clamp(q + 1, 1, 4),
        homeScore: hm,
        awayScore: aw
      });
    };
    for (let i = 0; i < totalPoss; i++) {
      const q = clamp(Math.floor(i / qLen), 0, 3);
      const homeOff = (i % 2 === 0);
      const ev = homeOff
        ? simulatePossession(home, away, rng, { homeCourt: true })
        : simulatePossession(away, home, rng, { homeCourt: false });
      if (homeOff) hm += ev.points || 0; else aw += ev.points || 0;
      if (ev.points > 0 || ev.type === 'tov' || (ev.type === 'miss' && ev.blocker)) push(ev, q);
    }
    return events;
  }

  /* ==========================================================
   * 旧版 box 渲染适配（喂给 index.html 的 renderBoxScoreSide）
   * 行格式：{name, pos, posCN, minStr, pts, reb, ast, fg, tp, ft, stl, blk, tov, pf, pm}
   * ========================================================== */
  function toLegacyBox(box, teamScore, oppScore, posCN) {
    const cn = posCN || { PG: '控卫', SG: '分卫', SF: '小前', PF: '大前', C: '中锋' };
    const diff = (teamScore | 0) - (oppScore | 0);
    return (box.players || []).map(r => ({
      name: r.name,
      pos: r.pos,
      posCN: cn[r.pos] || r.pos,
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
      pm: Math.round(diff * (r.min | 0) / 48)
    }));
  }

  global.SimEngine = {
    makeRng,
    pickWeighted,
    pickHandler,
    pickLineup,
    deriveInternal,
    buildSimPlayer,
    buildSimTeam,
    teamRatings,
    simulatePossession,
    simulateGame,
    toLegacyBox,
    _internal: { clamp, norm, to100, POS_HGT, POS_ORDER, getMainPos, BOX_KEYS }
  };
})(window);
