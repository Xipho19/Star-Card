/**
 * 球星卡 · 征战联盟 —— 赛季 UI（season-ui.js）
 *
 * 依赖：
 * - window.SeasonBridge（index.html IIFE 内暴露：state/save/toast/球队生成/模拟/季后赛推进）
 * - window.SimEngine（sim-engine.js：simulateGame/toLegacyBox）
 * - 复用主工程 #battleOverlay / #liveFeed / #boxScorePanel 播放文字直播（复制播放节奏，不改旧函数）
 */
(function (global) {
  'use strict';

  const $ = id => document.getElementById(id);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const B = () => global.SeasonBridge;
  const E = () => global.SimEngine;

  let seasonBusy = false;   // 一键模拟进行中
  let liveDoneCb = null;    // 直播播完回调

  const S = () => B().getState().season;

  /* ==========================================================
   * 打开 / 关闭
   * ========================================================== */
  function openSeason(){
    const el=$("seasonScreen"); if(!el) return;
    el.hidden=false;
    renderSeason();
  }
  function closeSeason(){
    const el=$("seasonScreen"); if(!el) return;
    el.hidden=true;
  }
  function isOpen(){ const el=$("seasonScreen"); return !!el && !el.hidden; }

  /* ==========================================================
   * 渲染总入口
   * ========================================================== */
  function renderSeason(){
    const body=$("seasonBody"); if(!body) return;
    const season=S();
    if(!season || season.phase==="idle" || !season.teams.length){
      renderPickTeam(body);
    } else if(season.phase==="regular"){
      renderRegular(body);
    } else {
      renderPlayoffs(body);
    }
    // 头部副标题
    const sub=$("seasonHeadSub");
    if(sub){
      if(season.phase==="idle" || !season.teams.length) sub.textContent="选择一支球队，开启 82 场常规赛";
      else if(season.phase==="regular") sub.textContent=`第 ${season.day+1} 轮 · ${recordText(userTid())}`;
      else if(season.phase==="playoffs") sub.textContent="季后赛 · 系列赛进行中";
      else sub.textContent=`赛季结束 · ${champName()} 夺冠`;
    }
  }

  function userTid(){ try{ return B().userTid(); }catch(_){ return -1; } }
  function userTeam(){ const s=S(); return s.teams.find(t=>t.isUser)||null; }
  function champName(){
    const s=S();
    if(!s.playoffs || s.playoffs.champion==null) return "";
    const t=s.teams.find(x=>x.tid===s.playoffs.champion);
    return t ? t.name : "";
  }
  function teamName(tid){ const t=S().teams.find(x=>x.tid===tid); return t?t.name:String(tid); }
  function recordText(tid){
    const st=S().standings[tid];
    if(!st) return "0胜0负";
    return `${st.w}胜${st.l}负`;
  }

  /* ==========================================================
   * 选队页
   * ========================================================== */
  function renderPickTeam(root){
    const teams=B().teams();
    const cards=teams.map((t,i)=>{
      const star=t.pool[0];
      const avg=Math.round(t.pool.slice(0,5).reduce((s,c)=>s+(c.ovr|0),0)/5);
      return `<button type="button" class="season-team" data-team-idx="${i}">
        <span class="st-abbr">${t.abbr}</span>
        <span class="st-name">${t.teamCn}</span>
        <span class="st-star">${star?star.name:"—"} ${star?star.ovr:""}</span>
        <span class="st-avg">首发均评 ${avg}</span>
      </button>`;
    }).join("");
    root.innerHTML=`
      <div class="season-intro">
        <p class="season-lead">选择一支 NBA 球队并接管它——然后挑选你的首发阵容与替补，</p>
        <p class="season-lead">带领这套阵容打满 <b>82 场常规赛</b>，冲击季后赛与总冠军。</p>
        <p class="season-tip">每个赛季结束（夺冠或出局）后，都需要重新选择球队与阵容开新赛季。</p>
      </div>
      <div class="season-team-grid">${cards}</div>`;
    root.querySelectorAll("[data-team-idx]").forEach(btn=>{
      btn.addEventListener("click", ()=>{
        const t=teams[Number(btn.dataset.teamIdx)];
        openLineupPick(t);
      });
    });
  }

  /* ==========================================================
   * 选队后：两步选阵容弹窗（① 选首发阵容套 ② 选 4 名替补）
   * 卡面用 unified card（与首页同一套球星卡），战力含羁绊总战力
   * ========================================================== */
  function lineupCardGrid(cards){
    // 仿首页：第一行 2 张、第二行 3 张
    const slot=(c,i)=>{
      if(c) return `<div class="lp-slot">${B().cardHTML(c,{lazy:true,fx:false})}</div>`;
      return `<div class="lp-slot lp-empty"><div class="lp-empty-plus">+</div></div>`;
    };
    const row1=cards.slice(0,2).map((c,i)=>slot(c,i)).join("");
    const row2=cards.slice(2,5).map((c,i)=>slot(c,i+2)).join("");
    return `<div class="lp-grid"><div class="lp-row lp-row2">${row1}</div><div class="lp-row lp-row3">${row2}</div></div>`;
  }

  function openLineupPick(team){
    const body=$("seasonBody");
    const lineups=B().lineups().filter(l=>l.unlocked);
    const usable=lineups.filter(l=>l.cards.filter(Boolean).length===5);
    if(!usable.length){
      B().toast("请先在首页配好一套完整的首发阵容");
      return;
    }
    let selLineup=usable[usable.length-1].idx;

    const lineupCards=usable.map(l=>{
      const info=B().lineupPowerInfo(l.cards.filter(Boolean));
      return `<button type="button" class="lp-lineup ${l.idx===selLineup?"on":""}" data-lp-lineup="${l.idx}">
        <div class="lp-lineup-head"><b>首发 ${l.idx+1}</b><span>战力 ${info.final}</span></div>
        ${lineupCardGrid(l.cards)}
        <div class="lp-bond-line">基础 ${info.bare} · 羁绊 +${info.pct}% → ${info.final}</div>
      </button>`;
    }).join("");

    body.innerHTML=`
      <div class="lp-step" id="lpStep">第 1 步 · 选择首发阵容</div>
      <div class="season-intro"><p class="season-lead">接管 <b>${team.teamCn}</b>——从你的首发阵容中选择一套作为征战班底。</p></div>
      <div class="lp-lineup-list">${lineupCards}</div>
      <div class="season-actions">
        <button type="button" class="season-btn" id="lpBack">重选球队</button>
        <button type="button" class="season-btn gold" id="lpNext" disabled>下一步 · 选替补</button>
      </div>`;

    body.querySelectorAll("[data-lp-lineup]").forEach(btn=>{
      btn.addEventListener("click", ()=>{
        selLineup=Number(btn.dataset.lpLineup);
        body.querySelectorAll("[data-lp-lineup]").forEach(b=>b.classList.toggle("on", Number(b.dataset.lpLineup)===selLineup));
        const nb=$("lpNext"); if(nb) nb.disabled=false;
      });
    });
    $("lpBack").addEventListener("click", ()=>renderSeason());
    $("lpNext").addEventListener("click", ()=>renderBenchPick(team, selLineup));
  }

  function renderBenchPick(team, lineupIdx){
    const body=$("seasonBody");
    const lineup=B().lineups().find(l=>l.idx===lineupIdx);
    const starters=lineup?lineup.cards.filter(Boolean):[];
    if(B().benchCandidates(lineupIdx).length<4){
      B().toast("替补不足 4 人，无法开赛");
      return;
    }
    let selBench=[];

    const renderSel=()=>{
      // 4 个替补容器：已选显示球星卡，未选显示 +（统一用 lp-filled 保持框体存在）
      const slots=[0,1,2,3].map(i=>{
        const uid=selBench[i];
        if(uid){
          const c=B().benchCandidates(lineupIdx).find(x=>String(x.uid)===String(uid));
          return `<div class="lp-slot lp-filled" data-lp-slot="${i}">${c?B().cardHTML(c,{lazy:true,fx:false}):""}<button type="button" class="lp-slot-x" data-lp-remove="${uid}">×</button></div>`;
        }
        return `<div class="lp-slot lp-filled lp-empty" data-lp-add="${i}"><div class="lp-empty-plus">+</div></div>`;
      });
      // 两行布局：2+2
      return `<div class="lp-grid"><div class="lp-row lp-row2">${slots[0]}${slots[1]}</div><div class="lp-row lp-row3">${slots[2]}${slots[3]}</div></div>`;
    };

    const paintHead=()=>{
      const info=B().lineupPowerInfo(starters);
      const selCards=selBench.map(uid=>B().benchCandidates(lineupIdx).find(x=>String(x.uid)===String(uid))).filter(Boolean);
      return `<div class="lp-step lp-step-row"><span>第 2 步 · 选择 4 名替补</span><button type="button" class="season-btn sm gold" id="btnAutoBench">一键搭配</button></div>
      <div class="season-summary">
        <div class="ss-row"><b>征战阵容</b><span>战力 ${info.final}</span></div>
        ${lineupCardGrid(starters)}
      </div>
      <div class="lp-bench-count">已选替补 <b id="lpCount">${selBench.length}</b> / 4（点击 + 号从球员列表选择）</div>
      <div id="lpSelSlots">${renderSel()}</div>`;
    };

    body.innerHTML=paintHead()+`
      <div class="season-actions">
        <button type="button" class="season-btn" id="lpBack2">上一步</button>
        <button type="button" class="season-btn gold" id="lpStart" disabled>开赛</button>
      </div>`;

    const refresh=()=>{
      // 整体重画第 2 步页面（保留动作按钮状态）
      const keepOverlay=$("lpPicker");
      const wasPickerOpen=keepOverlay&&keepOverlay.classList.contains("show");
      body.innerHTML=paintHead()+`
        <div class="season-actions">
          <button type="button" class="season-btn" id="lpBack2">上一步</button>
          <button type="button" class="season-btn gold" id="lpStart" ${selBench.length!==4?"disabled":""}>开赛</button>
        </div>`;
      bindSelArea();
      $("lpBack2").addEventListener("click", ()=>openLineupPick(team));
      $("lpStart").addEventListener("click", ()=>{
        startSeason(team.abbr, lineupIdx, selBench);
      });
      if(wasPickerOpen){
        // 弹窗开着时保持打开（内容同步）
        if(keepOverlay) keepOverlay.classList.add("show");
      }
    };

    function bindSelArea(){
      const selEl=$("lpSelSlots"); if(!selEl) return;
      selEl.querySelectorAll("[data-lp-add]").forEach(el=>{
        el.addEventListener("click", ()=>openCardPicker(lineupIdx, selBench, (uid)=>{
          if(selBench.length<4 && !selBench.includes(uid)) selBench.push(uid);
          refresh();
        }));
      });
      selEl.querySelectorAll("[data-lp-remove]").forEach(el=>{
        el.addEventListener("click", ()=>{
          selBench=selBench.filter(x=>String(x)!==String(el.dataset.lpRemove));
          refresh();
        });
      });
      // 一键搭配：替补 4 人默认取替补中总评（战力）最高的四名
      const auto=$("btnAutoBench");
      if(auto && !auto._bound){
        auto._bound=true;
        auto.addEventListener("click", ()=>{
          const cands=B().benchCandidates(lineupIdx);
          if(cands.length<4){ B().toast("替补不足 4 人"); return; }
          selBench=cands.slice().sort((a,b)=>B().powerOfCard(b)-B().powerOfCard(a)).slice(0,4).map(c=>String(c.uid));
          refresh();
          B().toast("已一键搭配战力最高的 4 名替补");
        });
      }
    }
    bindSelArea();
    const st0=$("lpStart"); if(st0) st0.disabled=selBench.length!==4;
    $("lpBack2").addEventListener("click", ()=>openLineupPick(team));
    $("lpStart").addEventListener("click", ()=>{
      startSeason(team.abbr, lineupIdx, selBench);
    });
  }

  /* ==========================================================
   * 底部球员卡选择弹窗（仿提升界面：底部弹出 + 筛选）
   * ========================================================== */
  let pickerFilter="ALL";
  function openCardPicker(lineupIdx, selBench, onPick){
    const body=$("seasonBody");
    const cands=B().benchCandidates(lineupIdx);
    let overlay=$("lpPicker");
    if(!overlay){
      overlay=document.createElement("div");
      overlay.id="lpPicker";
      overlay.className="lp-picker";
      document.getElementById("seasonScreen").querySelector(".season-shell").appendChild(overlay);
    }
    const paint=()=>{
      const groups={ ALL:"全部", G:"后卫", F:"前锋", C:"中锋" };
      const list=cands.filter(c=>{
        if(pickerFilter==="ALL") return true;
        if(pickerFilter==="G") return c.pos==="PG"||c.pos==="SG";
        if(pickerFilter==="F") return c.pos==="SF"||c.pos==="PF";
        if(pickerFilter==="C") return c.pos==="C";
        return true;
      });
      const sel=selBench.slice();
      overlay.innerHTML=`
        <div class="lpp-mask" id="lppMask"></div>
        <div class="lpp-sheet">
          <div class="lpp-head">
            <b>选择替补球员</b>
            <span>${selBench.length} / 4</span>
          </div>
          <div class="lpp-filters">
            ${Object.entries(groups).map(([k,v])=>`<button type="button" class="lpp-filter ${pickerFilter===k?"on":""}" data-lpp-f="${k}">${v}</button>`).join("")}
          </div>
          <div class="lpp-list">
            ${list.length?list.map(c=>{
              const picked=sel.includes(String(c.uid));
              return `<button type="button" class="lpp-card ${picked?"picked":""}" data-lpp-pick="${c.uid}">
                ${B().cardHTML(c,{lazy:true,fx:false})}
                ${picked?`<span class="lpp-tick">✓</span>`:""}
              </button>`;
            }).join(""):`<div class="season-empty">没有可选择的球员</div>`}
          </div>
          <button type="button" class="season-btn gold" id="lppDone">完成</button>
        </div>`;
      overlay.querySelectorAll("[data-lpp-f]").forEach(btn=>{
        btn.addEventListener("click", ()=>{ pickerFilter=btn.dataset.lppF; paint(); });
      });
      overlay.querySelectorAll("[data-lpp-pick]").forEach(btn=>{
        btn.addEventListener("click", ()=>{
          const uid=String(btn.dataset.lppPick);
          if(selBench.includes(uid)){
            // 已选 → 取消
            const i=selBench.findIndex(x=>String(x)===uid);
            if(i>=0) selBench.splice(i,1);
          } else if(selBench.length<4){
            selBench.push(uid);
          } else {
            B().toast("最多选 4 名替补");
            return;
          }
          if(onPick) onPick(uid);
          // 重新渲染弹窗内勾选态
          overlay.querySelectorAll("[data-lpp-pick]").forEach(b=>{
            b.classList.toggle("picked", selBench.includes(String(b.dataset.lppPick)));
          });
          const span=overlay.querySelector(".lpp-head span");
          if(span) span.textContent=`${selBench.length} / 4`;
        });
      });
      const mask=$("lppMask"), done=$("lppDone");
      if(mask) mask.addEventListener("click", closePicker);
      if(done) done.addEventListener("click", closePicker);
    };
    overlay.classList.add("show");
    paint();
  }
  function closePicker(){
    const overlay=$("lpPicker");
    if(overlay) overlay.classList.remove("show");
  }

  function startSeason(userAbbr, lineupIdx, benchUids){
    const bridge=B();
    const s=bridge.startSeasonData(userAbbr, lineupIdx, benchUids);
    if(!s){ bridge.toast("球队数量异常，无法开赛"); return; }
    bridge.toast(`赛季开打！你已接管 ${teamNameOfAbbr(userAbbr)}`);
    renderSeason();
  }

  function teamNameOfAbbr(abbr){
    const t=B().teams().find(x=>x.abbr===String(abbr).toUpperCase());
    return t ? t.teamCn : abbr;
  }

  /* ==========================================================
   * 常规赛主页
   * ========================================================== */
  function renderRegular(root){
    const s=S();
    const ut=userTid();
    const nextGames=B().nextDayGames();
    const myGame=nextGames.find(g=>g.home===ut||g.away===ut);
    const playedCnt=s.schedule.filter(g=>g.played).length;
    const totalCnt=s.schedule.length;
    const pct=totalCnt?Math.round(playedCnt/totalCnt*100):0;
    // 常规赛全部打完：显示"进入季后赛"/"退出该模式"
    const seasonDone=totalCnt>0 && playedCnt>=totalCnt;
    const made=seasonDone?B().madePlayoffs():false;

    root.innerHTML=`
      <div class="season-summary">
        <div class="ss-row"><b>${userTeam()?userTeam().name:"我的球队"}</b><span>${recordText(ut)}</span></div>
        <div class="ss-progress"><i style="width:${pct}%"></i></div>
        <div class="ss-meta">常规赛进度 ${playedCnt}/${totalCnt} 场（${pct}%）</div>
        ${myGame?`<div class="ss-next">下一场：${gameLabel(myGame)}</div>`:`<div class="ss-next">常规赛已完成</div>`}
      </div>
      <div class="season-actions">
        <button type="button" class="season-btn" id="btnSimNext" ${seasonBusy||!nextGames.length?"disabled":""}>模拟下一轮</button>
        <button type="button" class="season-btn gold" id="btnSimSeason" ${seasonBusy||!nextGames.length?"disabled":""}>一键模拟到常规赛结束</button>
      </div>
      <div class="season-progress" id="seasonProgress" style="display:none">
        <div class="sp-bar"><i id="seasonProgressBar"></i></div>
        <div class="sp-text" id="seasonProgressText">0%</div>
      </div>
      <div class="season-sec-title">赛季进程</div>
      <div class="season-dots" id="seasonDots"></div>
      ${seasonDone?`<div class="season-actions"><button type="button" class="season-btn gold" id="btnSeasonPhase">${made?"进入季后赛":"退出该模式"}</button></div>`:""}`;

    renderSeasonDots();

    const bn=$("btnSimNext"), bs=$("btnSimSeason");
    if(bn) bn.addEventListener("click", ()=>simNextDay());
    if(bs) bs.addEventListener("click", ()=>simRestOfSeason());
    const bp=$("btnSeasonPhase");
    if(bp) bp.addEventListener("click", ()=>{
      if(made){
        // 进季后赛：生成对阵并切换到季后赛视图
        B().finishRegularIfNeeded();
        B().save();
        renderSeason();
      } else {
        B().askConfirm("本赛季未能进入季后赛。退出征战联盟并重新选择球队吗？", "征战联盟", "退出该模式", "取消").then(ok=>{
          if(!ok) return;
          resetSeason();
        });
      }
    });
  }

  function gameLabel(g){
    return `${teamName(g.away)} @ ${teamName(g.home)}`;
  }

  // 赛季进程点阵：绿色=胜，红色=负，灰色=未打（按你的 82 场顺序）
  function renderSeasonDots(){
    const el=$("seasonDots"); if(!el) return;
    const s=S();
    const ut=userTid();
    const mine=s.schedule.filter(g=>g.home===ut||g.away===ut);
    let w=0, l=0;
    const dots=mine.map(g=>{
      if(!g.played) return `<span class="sdot pending"></span>`;
      const win=(g.home===ut)?(g.homeScore>g.awayScore):(g.awayScore>g.homeScore);
      if(win){ w++; return `<span class="sdot win"></span>`; }
      l++; return `<span class="sdot loss"></span>`;
    }).join("");
    el.innerHTML=dots+`<div class="sdot-caption">已模拟 ${w+l}/${mine.length} 场 · ${w}胜 ${l}负</div>`;
  }

  function renderRecentResults(){
    const el=$("seasonResults"); if(!el) return;
    const s=S();
    const played=s.schedule.filter(g=>g.played).slice(-10).reverse();
    if(!played.length){ el.innerHTML=`<div class="season-empty">还没有比赛结果</div>`; return; }
    el.innerHTML=played.map(g=>`<div class="result-row">
      <span class="rday">第${g.day+1}轮</span>
      <span class="rteams">${teamName(g.away)} ${g.awayScore} : ${g.homeScore} ${teamName(g.home)}</span>
    </div>`).join("");
  }

  /* ==========================================================
   * 模拟（分帧，避免卡 UI）
   * ========================================================== */
  function simNextDay(){
    if(seasonBusy) return;
    const games=B().nextDayGames();
    if(!games.length){ B().toast("常规赛已全部结束"); B().finishRegularIfNeeded(); renderSeason(); return; }
    seasonBusy=true;
    games.forEach(g=>B().simOne(g));
    S().day=(S().schedule.find(x=>!x.played)||{day:S().day}).day;
    seasonBusy=false;
    try{ B().bumpQuest("seasonSim"); }catch(_){}
    afterRegularStep();
  }

  function simRestOfSeason(){
    if(seasonBusy) return;
    const pending=S().schedule.filter(g=>!g.played);
    if(!pending.length){ afterRegularStep(); return; }
    seasonBusy=true;
    const prog=$("seasonProgress"), bar=$("seasonProgressBar"), txt=$("seasonProgressText");
    if(prog) prog.style.display="block";
    let i=0;
    const step=()=>{
      const batch=pending.slice(i,i+25);
      batch.forEach(g=>B().simOne(g));
      i+=batch.length;
      const pct=Math.round(i/pending.length*100);
      if(bar) bar.style.width=pct+"%";
      if(txt) txt.textContent=`模拟中 ${i}/${pending.length} 场（${pct}%）`;
      renderSeasonDots();   // 点阵实时更新：绿=胜 红=负
      if(i<pending.length){ setTimeout(step,0); }
      else {
        seasonBusy=false;
        const s=S();
        const np=s.schedule.find(x=>!x.played);
        s.day=np?np.day:s.day;
        try{ B().bumpQuest("seasonSim"); }catch(_){}
        afterRegularStep();
      }
    };
    setTimeout(step,30);
  }

  function afterRegularStep(){
    const bridge=B();
    const entered=bridge.finishRegularIfNeeded();
    bridge.save();
    if(entered){
      bridge.toast("常规赛结束！季后赛对阵已生成");
    }
    renderSeason();
  }

  /* ==========================================================
   * 季后赛页
   * ========================================================== */
  function renderPlayoffs(root){
    const s=S();
    const po=s.playoffs;
    if(!po){ root.innerHTML=`<div class="season-empty">季后赛尚未生成</div>`; return; }
    const ut=userTid();

    // 统一轮次赛制为 7场4胜（旧存档首轮曾标 5场3胜，与引擎判定不一致）
    po.rounds.forEach(r=>{ if(r && r.bestOf===5) r.bestOf=7; });

    // 自动修复卡住的指针：当前轮已全部打完但未推进 → 立即晋级/填充下一轮
    if(s.phase==="playoffs" && po.champion==null){
      const cur=po.rounds[po.round];
      if(cur && cur.series.length && cur.series.every(x=>x.winner!=null)){
        B().advance();
      }
    }

    const inBracket=po.rounds.some(r=>r.series.some(sr=>sr.high===ut||sr.low===ut));

    // 未进季后赛：直接跑完剩余比赛，只展示总决赛对战结果
    if(s.phase==="playoffs" && !inBracket){
      B().simAllIfOut();
    }

    // 用户已出局（在表中但当前轮没有自己的未完系列赛）→ 出现"模拟剩余结果"
    let userOut=false;
    if(s.phase==="playoffs" && po.champion==null && inBracket){
      const cur=po.rounds[po.round];
      const userActive=cur && cur.series.some(sr=>(sr.high===ut||sr.low===ut) && sr.winner==null);
      if(!userActive) userOut=true;
    }

    const CONF_CN={ east:"东部", west:"西部" };
    const roundNameOf=(round)=>round.name;
    const myConf=teamConf(ut);
    let bracketHTML="";

    const confBlockHTML=(conf)=>{
      const confRounds=[];
      po.rounds.forEach((round,ri)=>{
        if(ri>=3) return;
        // 只显示当前进行到的阶段（已结束的轮次不再展示）
        if(ri!==po.round) return;
        const series=round.series.filter(sr=>sr.conf===conf);
        // 首轮：按 tid 所属联盟过滤（首轮 series 无 conf 字段）
        const list = series.length ? series
          : (round.round1 ? round.series.filter(sr=>teamConf(sr.high)===conf) : []);
        if(list.length){
          confRounds.push({ round, ri, list });
        }
      });
      if(!confRounds.length) return "";
      return `<div class="po-conf">
        <div class="po-conf-name">${CONF_CN[conf]}${po.champion!=null&&po.bracket&&po.bracket[conf]&&po.bracket[conf].winner!=null?" · 冠军 "+teamName(po.bracket[conf].winner):""}</div>
        ${confRounds.map(({round,ri,list})=>`
          <div class="po-round ${ri===po.round?"cur":""}">
            <div class="po-round-name">${roundNameOf(round)}${ri===po.round&&s.phase==="playoffs"?"（进行中）":list.every(x=>x.winner!=null)?"（已结束）":""}</div>
            ${list.map(ser=>seriesHTML(ser, round, ut)).join("")}
          </div>`).join("")}
      </div>`;
    };

    const finalsBlock=()=>{
      const fin=po.rounds[3];
      // 只有打到总决赛（或已决出冠军）才显示总决赛面板
      if(!fin || !fin.series.length) return "";
      if(po.round<3 && po.champion==null) return "";
      return `<div class="po-conf finals">
        <div class="po-conf-name">总决赛</div>
        <div class="po-round ${po.round===3&&s.phase==="playoffs"?"cur":""}">
          ${fin.series.map(ser=>seriesHTML(ser, fin, ut)).join("")}
        </div>
      </div>`;
    };

    if(inBracket){
      // 进了季后赛：只显示当前阶段的本联盟对战面板（+ 总决赛阶段的总决赛面板）
      bracketHTML+=confBlockHTML(myConf);
      bracketHTML+=finalsBlock();
    }else{
      // 未进季后赛：直接显示总决赛对战结果
      bracketHTML+=finalsBlock();
    }

    if(po.champion!=null){
      bracketHTML+=`<div class="po-champ">🏆 总冠军：${teamName(po.champion)}${po.champion===ut?" —— 恭喜夺冠！":""}</div>`;
    }

    let actionsHTML="";
    if(po.champion!=null){
      actionsHTML=`<button type="button" class="season-btn gold" id="btnEndSeason">结束本赛季 · 重新征战</button>`;
    }else if(userOut){
      actionsHTML=`<button type="button" class="season-btn gold" id="btnSimRest">模拟剩余结果</button>`;
    }

    root.innerHTML=`
      <div class="season-summary">
        <div class="ss-row"><b>${userTeam()?userTeam().name:"我的球队"}</b><span>常规赛 ${recordText(ut)}</span></div>
        ${actionsHTML?`<div class="season-actions">${actionsHTML}</div>`:""}
      </div>
      <div class="season-bracket">${bracketHTML}</div>`;

    bindSeriesButtons(root);
    const bn=$("btnEndSeason");
    if(bn) bn.addEventListener("click", ()=>{
      const champ=po.champion===ut?"恭喜夺冠！":"本赛季征程结束";
      B().askConfirm(`${champ} 每个赛季结束后需要重新选择球队与阵容。现在开新赛季吗？`, "征战联盟", "重新征战", "稍后再说").then(ok=>{
        if(!ok) return;
        resetSeason();
      });
    });
    const bs=$("btnSimRest");
    if(bs) bs.addEventListener("click", ()=>{
      B().simAllIfOut();
      B().save();
      showChampionPopup();
    });
  }

  // 总冠军弹窗：显示本赛季总冠军球队，点击"结束本赛季"回到已结束状态
  function showChampionPopup(){
    const s=S();
    const po=s.playoffs;
    if(!po || po.champion==null){ renderSeason(); return; }
    if(po.champShown){ renderSeason(); return; }
    po.champShown=true;
    B().save();
    const ut=userTid();
    const win=po.champion===ut;
    const ov=document.createElement("div");
    ov.className="champ-overlay";
    ov.innerHTML=`
      <div class="champ-card">
        <div class="champ-kicker">${win?"🎉 恭喜夺冠":"🏆 总冠军诞生"}</div>
        ${B().teamLogoHTML(teamName(po.champion),84)}
        <div class="champ-name">${teamName(po.champion)}</div>
        <div class="champ-sub">${win?"你带领球队捧起了总冠军奖杯！":"本赛季总冠军已产生"}</div>
        <div class="season-actions"><button type="button" class="season-btn gold" id="champClose">结束本赛季</button></div>
      </div>`;
    document.body.appendChild(ov);
    const close=()=>{ ov.remove(); renderSeason(); };
    const btn=document.getElementById("champClose");
    if(btn) btn.addEventListener("click", close);
    ov.addEventListener("click", e=>{ if(e.target===ov) close(); });
  }

  // 赛季结束 → 清空回选队页（每个赛季结束都必须重开）
  function resetSeason(){
    const s=S();
    s.phase="idle"; s.teams=[]; s.schedule=[]; s.standings={}; s.stats={};
    s.playoffs=null; s.champion=null; s.day=0;
    s.userTeamKey=""; s.userLineupIdx=null; s.userBenchUids=[];
    B().save();
    renderSeason();
  }

  function teamConf(tid){
    const t=S().teams.find(x=>x.tid===tid);
    return t ? (t.conf||"east") : "east";
  }

  function seriesHTML(ser, round, ut){
    const s=S();
    const userIn=ser.high===ut||ser.low===ut;
    const need=(round.bestOf||7)===5?3:4;
    const wH=ser.wins[ser.high]||0, wL=ser.wins[ser.low]||0;
    const done=ser.winner!=null;
    const po=S().playoffs;
    const canPlayNow = userIn && !done && po && po.rounds[po.round]===round && s.phase==="playoffs" && !seasonBusy;
    // 简洁版：队徽 + 队名 + 总比分（胜方金色）
    return `<div class="po-series ${userIn?"mine":""} ${done?"done":""}">
      <div class="ps-versus">
        <div class="ps-side ${ser.winner===ser.high?"win":""} ${ser.winner===ser.low?"lose":""}">
          ${B().teamLogoHTML(teamName(ser.high),34)}
          <b>${teamName(ser.high)}</b>
          <span class="ps-score">${wH}</span>
        </div>
        <div class="ps-vs">VS</div>
        <div class="ps-side ${ser.winner===ser.low?"win":""} ${ser.winner===ser.high?"lose":""}">
          ${B().teamLogoHTML(teamName(ser.low),34)}
          <b>${teamName(ser.low)}</b>
          <span class="ps-score">${wL}</span>
        </div>
      </div>
      <div class="ps-meta">${need}胜制 · 已打 ${ser.games.length} 场${done?` · ${teamName(ser.winner)} 晋级`:""}</div>
      ${canPlayNow?`<button type="button" class="season-btn gold ps-play" data-series-play="1">开始本场（文字直播）</button>`:""}
      ${!userIn&&!done?`<div class="ps-auto">自动模拟中</div>`:""}
    </div>`;
  }

  let _curRoundIdx=-1;

  function bindSeriesButtons(root){
    root.querySelectorAll("[data-series-play]").forEach(btn=>{
      btn.addEventListener("click", ()=>{
        if(seasonBusy) return;
        const po=S().playoffs;
        if(!po) return;
        const round=po.rounds[po.round];
        if(!round) return;
        const ut=userTid();
        const ser=round.series.find(x=>(x.high===ut||x.low===ut) && x.winner==null);
        if(!ser){ B().toast("没有待打的主场比赛"); return; }
        playUserSeriesGame(ser, round);
      });
    });
  }

  /* ==========================================================
   * 用户季后赛比赛：battleOverlay + #liveFeed 文字直播
   * （复刻 startLiveCommentary 的播放节奏，不改旧函数）
   * ========================================================== */
  function playUserSeriesGame(ser, round){
    // 战术系统接入：有核心/UI 桥接时走新路径
    if(window.TacticsCore && window.TacticsUI && B().tacticalSeriesData){
      try{ return playTacticalSeriesGame(ser, round); }catch(e){ console.warn("[tactics season]", e); }
    }
    const result=B().simSeriesGame(ser);
    if(!result || !result.game){ renderSeason(); return; }
    B().simRoundOne();   // 用户打一场，同轮其它系列赛各模拟一场
    try{ B().bumpQuest("seasonGame"); }catch(_){}
    const game=result.game;
    const ut=userTid();
    // 视角：用户队固定为 "me"
    const userIsHome = result.homeTid===ut;
    const myScore = userIsHome?game.homeScore:game.awayScore;
    const oppScore = userIsHome?game.awayScore:game.homeScore;
    const myBoxRaw = userIsHome?game.homeBox:game.awayBox;
    const oppBoxRaw = userIsHome?game.awayBox:game.homeBox;
    const myTeamObj = userIsHome?result.home:result.away;
    const oppTeamObj = userIsHome?result.away:result.home;

    // ---- 打开 battleOverlay（复制 runMatch 的赛前准备，不调用旧流程）----
    $("bMeName").textContent="我的球队";
    $("bOppName").textContent=oppTeamObj.name;
    if($("bMePow")) $("bMePow").textContent=`${userTeam()?userTeam().name:"我的球队"}`;
    if($("bOppPow")) $("bOppPow").textContent=oppTeamObj.name;
    if($("vsPowStrip")) $("vsPowStrip").style.display="none";
    if($("vsStage")) $("vsStage").style.display="none"; // 不放卡面（引擎卡不在主工程 roster）
    $("liveScore").className="live-score cinema";
    $("liveScore").textContent="0 - 0";
    $("rewardPanel").style.display="none";
    $("lootPanel").style.display="none";
    hideBoxScoreSafe();
    hideLiveFeedSafe();
    const tip=$("tipoff");
    if(tip){ tip.classList.remove("show"); void tip.offsetWidth; tip.classList.add("show"); }
    $("battleOverlay").classList.add("show");
    $("bMsg").textContent=`季后赛 · ${round.name} 第 ${ser.games.length} 场`;

    // ---- box score（通过桥接写入主工程渲染缓存；赛季层无法直接访问其闭包变量）----
    try{
      const meRows=E().toLegacyBox(myBoxRaw, myScore, oppScore);
      const oppRows=E().toLegacyBox(oppBoxRaw, oppScore, myScore);
      _lastBox={me:meRows,opp:oppRows};
      B().setSeasonBox(meRows, oppRows);
    }catch(e){ console.warn("[season box]", e); }

    // ---- 直播事件：引擎 playByPlay -> liveFeed 行格式（附球员卡面做头像）----
    const imgMap={};
    try{
      B().teamCards(result.homeTid).concat(B().teamCards(result.awayTid)).forEach(c=>{
        if(c && c.name) imgMap[c.name]=c;
      });
    }catch(_){}
    const events=buildSeasonLiveEvents(game, userIsHome, myScore, oppScore, imgMap);
    startSeasonLive(events, myScore, oppScore, ()=>{
      // 播完：显示 box，更新系列赛（不自动关弹窗，让用户看完赛后数据）
      showSeasonBoxAfterLive();
      B().save();
      if(ser.winner!=null){
        B().simRoundAi();     // 同轮其它 AI 系列赛打完
        B().advance();        // 晋级/夺冠（用户出局时不再自动跑完，交给"模拟剩余结果"按钮）
      }
      // 每日任务：赢下季后赛比赛
      if(myScore>oppScore){ try{ B().bumpQuest("seasonWin"); }catch(_){} }
      // 直播区域替换为最终比分：球队logo+队名+比分（胜方绿、负方红）
      try{
        const list=$("lfList");
        if(list){
          const myName=userTeam()?userTeam().name:"我的球队";
          const oppName=oppTeamObj.name;
          const myWin=myScore>oppScore;
          list.innerHTML=`<div class="season-final-score">
            <div class="ps-side">
              ${B().teamLogoHTML(myName,38)}
              <b>${myName}</b>
              <span class="ps-score ${myWin?"green":"red"}">${myScore}</span>
            </div>
            <div class="ps-vs">VS</div>
            <div class="ps-side">
              ${B().teamLogoHTML(oppName,38)}
              <b>${oppName}</b>
              <span class="ps-score ${myWin?"red":"green"}">${oppScore}</span>
            </div>
          </div>`;
        }
        if($("lfFootText")) $("lfFootText").textContent="比赛结束";
      }catch(_){}
      showSeasonCloseBtn(ser);
    });
  }

  /* ==========================================================
   * 战术版季后赛：9 人阵容 + 赛前向导 + 节间调整
   * ========================================================== */
  function playTacticalSeriesGame(ser, round){
    const U=window.TacticsUI;
    const data=B().tacticalSeriesData(ser);
    if(!data || !data.userTeam || !data.oppTeam || (data.userTeam.cards||[]).length<5){
      B().toast("阵容数据异常，无法进入战术赛前");
      return;
    }
    const my=data.userTeam, opp=data.oppTeam;
    U.openPrep({
      title:"征战联盟 · 赛前准备",
      myTeam:{name:my.name, abbr:my.abbr, cards:my.cards, starters:my.starters, bench:my.bench, minutes:my.minutes},
      oppTeam:{name:opp.name, abbr:opp.abbr, cards:opp.cards, starters:opp.starters, bench:opp.bench},
      benchmark:data.benchmark,
      allowMinutes:true,
      defaults:data.tactics||{off:"pnr",def:"man"},
      onCancel:()=>{},
      onConfirm:(res)=>startTacticalSeasonGame(ser, round, data, res)
    });
  }

  function startTacticalSeasonGame(ser, round, data, res){
    const C=window.TacticsCore, U=window.TacticsUI;
    const userSide=data.userSide, aiSide=userSide==="home"?"away":"home";
    const userCfg={
      name:data.userTeam.name, abbr:data.userTeam.abbr,
      cards:res.starters.concat(res.bench||[]), starters:res.starters, bench:res.bench||[],
      minutes:res.minutes, isUser:true
    };
    const oppCfg={
      name:data.oppTeam.name, abbr:data.oppTeam.abbr,
      cards:data.oppTeam.cards, starters:data.oppTeam.starters, bench:data.oppTeam.bench, isUser:false
    };
    const homeCfg=userSide==="home"?userCfg:oppCfg;
    const awayCfg=userSide==="home"?oppCfg:userCfg;
    const tactics={};
    tactics[userSide]={off:res.off,def:res.def};
    tactics[aiSide]={off:"pnr",def:"man"};
    const sim=C.createMatch({
      home:homeCfg, away:awayCfg, benchmark:data.benchmark,
      tactics, userSide, seed:(Date.now()&0x7fffffff)
    });
    sim.tactics[aiSide]=C.chooseAITactics(sim, aiSide);
    try{ B().saveTacticsPrefs(res); }catch(_){}

    // ---- 打开 battleOverlay（沿用赛季直播的页面结构）----
    $("bMeName").textContent="我的球队";
    $("bOppName").textContent=data.oppTeam.name;
    if($("bMePow")) $("bMePow").textContent=(userTeam()&&userTeam().name)||"我的球队";
    if($("bOppPow")) $("bOppPow").textContent=data.oppTeam.name;
    if($("vsPowStrip")) $("vsPowStrip").style.display="none";
    if($("vsStage")) $("vsStage").style.display="none";
    $("liveScore").className="live-score cinema";
    $("liveScore").textContent="0 - 0";
    $("rewardPanel").style.display="none";
    $("lootPanel").style.display="none";
    hideBoxScoreSafe();
    hideLiveFeedSafe();
    const tip=$("tipoff");
    if(tip){ tip.classList.remove("show"); void tip.offsetWidth; tip.classList.add("show"); }
    $("battleOverlay").classList.add("show");
    $("bMsg").textContent=`季后赛 · ${round.name} 第 ${ser.games.length+1} 场`;

    const box=$("liveFeed"), list=$("lfList");
    if(box){ box.style.display="flex"; box.classList.remove("done"); }
    if(list) list.innerHTML="";
    const sheet=document.querySelector("#battleOverlay .battle-sheet");
    if(sheet){ sheet.classList.add("live-on","text-live"); sheet.classList.remove("live-done"); sheet.scrollTop=0; }
    if($("lfSpeed")) $("lfSpeed").style.display="none";
    if($("lfSkip")) $("lfSkip").style.display="none";
    if($("lfFastEnd")) $("lfFastEnd").style.display="inline-block";
    if($("lfFootText")) $("lfFootText").textContent="战术直播";

    const avatarMap={};
    (data.home.cards||[]).concat(data.away.cards||[]).forEach(c=>{ if(c&&c.name) avatarMap[c.name]=c; });
    const avatarFor=name=>{
      const c=avatarMap[name];
      if(!c) return "";
      try{ return B().faceHTML(c); }catch(_){ return ""; }
    };
    let feedCursor=0, feedHandle=null, fastEnded=false;
    window.__tacticsFastEnd=()=>{
      if(fastEnded) return;
      fastEnded=true;
      if($("lfFastEnd")) $("lfFastEnd").style.display="none";
      if(feedHandle){ try{ feedHandle.skip(); }catch(_){} feedHandle=null; }
      const modal=document.getElementById("tpModal"); if(modal) modal.remove();
      // 保持当前战术，直接模拟剩余所有节次/加时
      let guard=0;
      while(!C.gameOver(sim) && guard++<30){
        sim.tactics[aiSide]=C.chooseAITactics(sim, aiSide);
        if(sim.quarters.length>=4) C.playOvertime(sim); else C.playQuarter(sim);
      }
      finishTacticalSeasonGame(ser, round, data, sim, userSide);
    };
    const playNext=()=>{
      sim.tactics[aiSide]=C.chooseAITactics(sim, aiSide);
      if(sim.quarters.length>=4) C.playOvertime(sim); else C.playQuarter(sim);
      const plays=sim.plays.slice(feedCursor);
      feedCursor=sim.plays.length;
      // 等本节文字直播播放完毕后再弹节间战术
      feedHandle=U.playFeed({
        listEl:list, plays, userSide,
        scoreEl:$("liveScore"), footEl:$("lfFootText"), avatarFor,
        onDone:()=>{
          if(fastEnded) return;
          if(C.gameOver(sim)){ finishTacticalSeasonGame(ser, round, data, sim, userSide); return; }
          const n=sim.quarters.length;
          const next=n>=4?`加时 ${sim.ot+1}`:`第 ${n+1} 节`;
          U.openQuarterModal({
            sim, userSide, nextLabel:next,
            onKeep:()=>playNext(),
            onApply:(t)=>{ sim.tactics[userSide]={off:t.off,def:t.def}; playNext(); }
          });
        }
      });
    };
    playNext();
  }

  function finishTacticalSeasonGame(ser, round, data, sim, userSide){
    const C=window.TacticsCore;
    const battleSheet=document.querySelector("#battleOverlay .battle-sheet");
    if(battleSheet) battleSheet.classList.add("live-done");
    if($("lfFastEnd")) $("lfFastEnd").style.display="none";
    window.__tacticsFastEnd=null;
    const result=C.finishMatch(sim);
    const myScore=userSide==="home"?result.homeScore:result.awayScore;
    const oppScore=userSide==="home"?result.awayScore:result.homeScore;
    const myRows=userSide==="home"?result.homeBox:result.awayBox;
    const oppRows=userSide==="home"?result.awayBox:result.homeBox;
    const win=myScore>oppScore;

    let rec=null;
    try{
      rec=B().recordTacticalGame(ser,{
        homeTid:data.homeTid, awayTid:data.awayTid,
        homeScore:result.homeScore, awayScore:result.awayScore,
        game:{homeScore:result.homeScore,awayScore:result.awayScore,homeBox:result.homeBox,awayBox:result.awayBox,events:result.plays}
      });
      B().simRoundOne();
    }catch(e){ console.warn("[season record]", e); }
    try{ B().bumpQuest("seasonGame"); }catch(_){}
    if(win){ try{ B().bumpQuest("seasonWin"); }catch(_){} }
    _lastBox={me:myRows,opp:oppRows};
    try{ B().setSeasonBox(myRows,oppRows); }catch(_){}

    const score=$("liveScore");
    if(score){
      score.textContent=`${myScore} - ${oppScore}`;
      score.classList.toggle("win",win);
      score.classList.toggle("lose",!win);
    }
    $("bMsg").textContent=`季后赛 · ${round.name} 第 ${ser.games.length} 场 结束`;
    // 最终比分（带队徽）
    try{
      const list=$("lfList");
      if(list){
        list.innerHTML=`<div class="season-final-score">
          <div class="ps-side">
            ${B().teamLogoHTML(data.userTeam.name,38)}
            <b>${data.userTeam.name}</b>
            <span class="ps-score ${win?"green":"red"}">${myScore}</span>
          </div>
          <div class="ps-vs">VS</div>
          <div class="ps-side">
            ${B().teamLogoHTML(data.oppTeam.name,38)}
            <b>${data.oppTeam.name}</b>
            <span class="ps-score ${win?"red":"green"}">${oppScore}</span>
          </div>
        </div>`;
      }
      if($("lfFootText")) $("lfFootText").textContent="比赛结束";
    }catch(_){}
    showSeasonBoxAfterLive();
    try{
      B().save();
      if(rec && rec.finished){
        B().simRoundAi();
        B().advance();
      }
    }catch(e){ console.warn("[season advance]", e); }
    showSeasonCloseBtn(ser);
  }

  // 直播结束后：显示"关闭直播"按钮（赛后数据可慢慢看），点击才收起弹窗
  function showSeasonCloseBtn(ser){
    const foot=$("battleFoot");
    const ov=$("battleOverlay");
    if(!foot || !ov) { closeSeasonBattle(ser); return; }
    let btn=$("bSeasonClose");
    if(!btn){
      btn=document.createElement("button");
      btn.type="button"; btn.id="bSeasonClose";
      btn.textContent="关闭直播";
      btn.style.cssText="width:100%;min-height:48px;display:none;font-size:16px;font-weight:900;border:0;border-radius:12px;color:#1a1206;background:linear-gradient(180deg,#f2c95d,#e0a93e);cursor:pointer";
      foot.appendChild(btn);
    }
    // 隐藏主页对局用的返回/去偷家按钮，只留赛季关闭按钮
    const bc=$("bClose"); if(bc) bc.style.display="none";
    const lg=$("lootGoBtn"); if(lg) lg.style.display="none";
    ov.classList.add("has-exit-btns");
    btn.style.display="block";
    // 把 sheet 滚到底，确保按钮和数据可见
    const sheet=document.querySelector("#battleOverlay .battle-sheet");
    if(sheet){
      sheet.classList.add("has-exit");
      try{ sheet.scrollTop=sheet.scrollHeight; }catch(e){}
    }
    btn.onclick=()=>{ closeSeasonBattle(ser); };
  }

  function closeSeasonBattle(ser){
    const btn=$("bSeasonClose"); if(btn) btn.style.display="none";
    const ov=$("battleOverlay");
    if(ov) ov.classList.remove("show","has-exit-btns");
    hideLiveFeedSafe();
    hideBoxScoreSafe();
    if($("vsStage")) $("vsStage").style.display="";
    renderSeason();
    // 用户打完总决赛（夺冠或亚军）→ 总冠军弹窗收尾
    const po2=S().playoffs;
    if(ser && ser.winner!=null && po2 && po2.champion!=null && !po2.champShown){
      showChampionPopup();
    }
  }

  let _lastBox=null;   // 当前赛季比赛的赛后数据备份（主工程缓存可能被其它流程清掉）
  function showSeasonBoxAfterLive(){
    const panel=$("boxScorePanel");
    if(panel){ panel.style.display="block"; }
    // 主工程缓存可能被遗留异步流程清空，先回写本场数据再渲染
    if(_lastBox){ try{ B().setSeasonBox(_lastBox.me, _lastBox.opp); }catch(_){}}
    try{ renderBoxScoreSide("me"); }catch(_){}
    if($("lfSkip")) $("lfSkip").style.display="none";
    if($("lfSpeed")) $("lfSpeed").style.display="none";
  }

  function hideBoxScoreSafe(){ try{ hideBoxScore(); }catch(_){ const p=$("boxScorePanel"); if(p) p.style.display="none"; } }
  function hideLiveFeedSafe(){ try{ hideLiveFeed(); }catch(_){ const b=$("liveFeed"); if(b){ b.style.display="none"; } } }

  function buildSeasonLiveEvents(game, userIsHome, myScore, oppScore, imgMap){
    // 把引擎 playByPlay 事件转成 liveFeed 可播放的行（side: me/opp，scoreMe/scoreOpp 为用户视角）
    const raw=game.events||[];
    const evs=[];
    let sm=0, so=0;
    const qLen=720;
    raw.forEach(ev=>{
      const mine=(ev.side==="home")===userIsHome;
      if(mine) sm=ev.homeScore; else so=ev.homeScore;
      // 引擎事件里的 homeScore/awayScore 是主场视角累计；换算用户视角
      const scoreMe = userIsHome?ev.homeScore:ev.awayScore;
      const scoreOpp = userIsHome?ev.awayScore:ev.homeScore;
      const side = mine?"me":"opp";
      let text="";
      if(ev.kind==="score"){
        const zoneTxt=ev.zone==="three"?"命中三分":ev.zone==="rim"?"篮下得分":"中投命中";
        text=`${ev.player||"球员"} ${zoneTxt}${ev.assister?`（助攻：${ev.assister}）`:""}`;
      } else if(ev.kind==="tov"){
        text=`${ev.player||"球员"} 失误，${ev.stealer||"对手"} 抢断`;
      } else if(ev.kind==="miss" && ev.blocker){
        text=`${ev.player||"球员"} 出手被 ${ev.blocker} 封盖`;
      } else {
        return;
      }
      evs.push({
        kind: ev.kind==="score"?"score":"non",
        side,
        points: mine?ev.points:0,   // 对方得分也计入比分展示
        quarter: ev.quarter||1,
        rem: qLen,
        scoreMe, scoreOpp,
        card: (imgMap && ev.player && imgMap[ev.player]) || null,
        text
      });
    });
    // 补节次/结束标记
    evs.unshift({kind:"jumpBall",quarter:1,rem:720,scoreMe:0,scoreOpp:0,side:"neutral",points:0,text:`跳球：${userTeam()?userTeam().name:"我的球队"} vs 对手`});
    for(let q=1;q<=4;q++){
      evs.push({kind:"periodStart",quarter:q,rem:720,side:"neutral",points:0,scoreMe:0,scoreOpp:0,text:`第${q}节开始`});
    }
    evs.push({kind:"gameOver",quarter:4,rem:0,side:"neutral",points:0,scoreMe:myScore,scoreOpp:oppScore,text:"全场比赛结束"});
    evs.sort((a,b)=>{
      const qa=(a.kind==="jumpBall"?0:a.kind==="periodStart"?a.quarter-0.5:a.quarter);
      const qb=(b.kind==="jumpBall"?0:b.kind==="periodStart"?b.quarter-0.5:b.quarter);
      return qa-qb;
    });
    // 修正排序后重算滚动比分
    let sm2=0, so2=0;
    evs.forEach(ev=>{
      if(ev.kind==="score"){ if(ev.side==="me") sm2=Math.max(sm2,ev.scoreMe); else so2=Math.max(so2,ev.scoreOpp); }
      ev.scoreMe=ev.kind==="gameOver"?myScore:ev.scoreMe;
      ev.scoreOpp=ev.kind==="gameOver"?oppScore:ev.scoreOpp;
    });
    return evs;
  }

  /* ==========================================================
   * 直播播放器（复制 startLiveCommentary 的节奏与 UI 控制）
   * ========================================================== */
  let sTimer=null, sState=null, sSeq=0;
  const S_LIVE_MS=380;

  function startSeasonLive(events, myPts, oppPts, onDone){
    const box=$("liveFeed"), list=$("lfList");
    if(!box || !list || !events.length){
      if(onDone) setTimeout(onDone, 600);
      return;
    }
    hideLiveFeedSafe();
    const sheet=document.querySelector("#battleOverlay .battle-sheet");
    if(sheet){
      sheet.classList.add("live-on","text-live");
      sheet.classList.remove("live-done");
      sheet.scrollTop=0;
    }
    box.style.display="flex";
    box.classList.remove("done");
    list.innerHTML="";
    if($("lfFootText")) $("lfFootText").textContent="正在直播...";
    if($("lfSpeed")){ $("lfSpeed").style.display=""; $("lfSpeed").textContent="1x"; }
    if($("lfSkip")) $("lfSkip").style.display="";
    const seq=++sSeq;
    sState={ seq, events, index:0, speed:1, done:onDone, finished:false, lastMe:0, lastOpp:0 };
    if(sTimer) clearTimeout(sTimer);
    sTimer=setTimeout(stepSeasonLive, 320);
  }

  function seasonLiveRowHTML(ev){
    const side=ev.side||"neutral";
    const cls=[side,(ev.points|0)>0?"scored":"",ev.kind==="gameOver"?"final":""].filter(Boolean).join(" ");
    const team=side==="me"?"我方":side==="opp"?"对手":"";
    const rem=clamp(Math.round(Number(ev.rem)||0),0,720);
    const clock=`Q${ev.quarter||4} ${String(Math.floor(rem/60)).padStart(2,"0")}:${String(rem%60).padStart(2,"0")}`;
    const fallback=ev.kind==="gameOver"?"终":side==="me"?"我":"敌";
    // 有球员卡面就用球星素材头像（与主页文字直播一致），否则用文字
    const avatar=ev.card
      ? `<span class="lf-avatar ${side}">${B().faceHTML(ev.card)}</span>`
      : `<span class="lf-avatar neutral">${fallback}</span>`;
    return `<div class="lf-row ${cls}">
      ${avatar}
      <div class="lf-main">
        <div class="lf-meta"><span class="lf-clock">[${clock}]</span>${team?`<span class="lf-team">${team}</span>`:""}</div>
        <div class="lf-text">${ev.text||""}</div>
      </div>
      <div class="lf-score">${ev.scoreMe|0} - ${ev.scoreOpp|0}</div>
    </div>`;
  }

  function stepSeasonLive(){
    const st=sState;
    if(!st || st.finished) return;
    if(st.index>=st.events.length){ finishSeasonLive(); return; }
    const ev=st.events[st.index++];
    const list=$("lfList");
    if(list && ev){
      list.insertAdjacentHTML("afterbegin", seasonLiveRowHTML(ev));
      while(list.children.length>60) list.removeChild(list.lastElementChild);
      const changed=!st || st.lastMe!==(ev.scoreMe|0) || st.lastOpp!==(ev.scoreOpp|0);
      st.lastMe=ev.scoreMe|0; st.lastOpp=ev.scoreOpp|0;
      const score=$("liveScore");
      if(score){
        score.textContent=`${ev.scoreMe|0} - ${ev.scoreOpp|0}`;
        if(changed){ score.classList.remove("score-run"); void score.offsetWidth; score.classList.add("score-run"); }
      }
    }
    if(st.index>=st.events.length){ sTimer=setTimeout(finishSeasonLive, 520); return; }
    sTimer=setTimeout(stepSeasonLive, S_LIVE_MS/(st.speed||1));
  }

  function finishSeasonLive(){
    const st=sState;
    if(!st || st.finished) return;
    st.finished=true;
    if(sTimer){ clearTimeout(sTimer); sTimer=null; }
    const score=$("liveScore");
    if(score){
      score.classList.toggle("win",(st.lastMe)>(st.lastOpp));
      score.classList.toggle("lose",(st.lastMe)<(st.lastOpp));
    }
    if($("lfFootText")) $("lfFootText").textContent="直播结束";
    if($("liveFeed")) $("liveFeed").classList.add("done");
    const sheet=document.querySelector("#battleOverlay .battle-sheet");
    if(sheet) sheet.classList.add("live-done");
    if($("lfSkip")) $("lfSkip").style.display="none";
    if($("lfSpeed")) $("lfSpeed").style.display="none";
    const seq=st.seq, done=st.done;
    sState=null;
    sTimer=setTimeout(()=>{ sTimer=null; if(seq!==sSeq) return; try{ done&&done(); }catch(e){ console.warn("[season live]", e); } }, 420);
  }

  function skipSeasonLive(){
    const st=sState;
    if(!st || st.finished) return;
    if(sTimer){ clearTimeout(sTimer); sTimer=null; }
    const list=$("lfList");
    while(st.index<st.events.length){
      const ev=st.events[st.index++];
      if(list && ev) list.insertAdjacentHTML("afterbegin", seasonLiveRowHTML(ev));
    }
    if(list) while(list.children.length>60) list.removeChild(list.lastElementChild);
    finishSeasonLive();
  }

  function toggleSeasonLiveSpeed(){
    const st=sState;
    if(!st || st.finished) return;
    st.speed=st.speed===1?2:(st.speed===2?4:1);
    if($("lfSpeed")) $("lfSpeed").textContent=st.speed+"x";
  }

  /* ==========================================================
   * 绑定
   * ========================================================== */
  function bind(){
    const toggle=$("seasonToggle");
    if(toggle && !toggle._seasonBound){
      toggle._seasonBound=true;
      toggle.addEventListener("click", ()=>{ openSeason(); });
    }
    const close=$("seasonClose");
    if(close && !close._seasonBound){
      close._seasonBound=true;
      close.addEventListener("click", closeSeason);
    }
    const lfSkip=$("lfSkip");
    if(lfSkip && !lfSkip._seasonBound){
      lfSkip._seasonBound=true;
      lfSkip.addEventListener("click", ()=>{ if(sState && !sState.finished) skipSeasonLive(); });
    }
    const lfSpeed=$("lfSpeed");
    if(lfSpeed && !lfSpeed._seasonBound){
      lfSpeed._seasonBound=true;
      lfSpeed.addEventListener("click", ()=>{ if(sState && !sState.finished) toggleSeasonLiveSpeed(); });
    }
  }

  if(document.readyState==="loading"){
    document.addEventListener("DOMContentLoaded", bind);
  } else {
    bind();
  }

  global.SeasonUI = { openSeason, closeSeason, renderSeason };
})(window);
