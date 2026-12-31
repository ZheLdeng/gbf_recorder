// Boss 的资料、每次行动、我方实际受到的伤害。只整理游戏响应里已有的字段；推测的归属会标明。
const bossText=v=>v&&typeof v==='object'?String(v.ja||v.en||''):String(v??'')
function bossHeader(data,wave){
  const params=Array.isArray(data?.boss?.param)?data.boss.param:Object.values(data?.boss?.param||{})
  return params.filter(b=>b&&b.hpmax!=null).map((b,i)=>'【Boss】第 '+(data?.battle?.count??wave)+' 战　位置 '+i+'　名称 '+(bossText(b.name)||b.monster||'未知')+'　敌人ID '+(b.enemy_id??'未提供')+'　等级 '+(b.Lv??'未提供')+'　属性代码 '+(b.attr??b.attribute??'未提供')+'　血量 '+b.hp+'/'+b.hpmax+'　CT上限 '+(b.recastmax??'未提供'))
}
function bossOmen(list){
  const texts=(Array.isArray(list)?list:Object.values(list||{})).flatMap(x=>x?.interrupt_display_text||[]).map(bossText).filter(Boolean)
  return texts.length?['  Boss 预兆　'+texts.join('；').replace(/<[^>]*>/g,' ')]:[]
}
function bossAction(action){
  const pos=action.pos??0
  if(action.cmd==='boss_gauge'&&action.hp!=null)return '  Boss 血量　位置 '+pos+'　'+action.hp+'/'+(action.hpmax??'?')
  if(action.cmd==='super')return '  Boss 行动　特技 '+(bossText(action.name)||'名称未知')
  if(action.cmd==='attack'&&action.from==='boss')return '  Boss 行动　普通攻击'
  if(action.cmd==='special_skill_interrupt')return '  Boss 预兆已解除'
  if(action.cmd==='die'&&action.to==='boss')return '  Boss 击破　位置 '+pos
  return null
}

// 反推原始伤害要用的条件（属性、暴击、防御、受击时双方的状态）一并留下，反推本身不在这里做。
// 字段含义：ability 的 to 是发动方；super=特动，attack(from boss)=普攻，damage/loop_damage(to player)=其它伤害；pos 是前排位置。
const BOSS_LOG_SCHEMA=1
const KNOWN_BOSS_CMDS=new Set(['super','attack','damage','loop_damage','condition','boss_gauge','die','special_skill_interrupt','ability','special','special_npc','summon','chain_cutin','wait','turn','normal_attack_end','contribution','heal','win','lose','windoweffect','effect','recast','replace','resurrection','unique_gauge','message','special_change','formchange','modechange','chain_burst_gauge','normal_attack_start','bgm','battlelog','turn_change','image_change','drop','hp','resurrection_available'])

// 把任意嵌套的伤害结构摊平成 [{pos,value,hp}]
function takenHits(value){
  const hits=[]
  const visit=(v,key)=>{
    if(Array.isArray(v)){for(const x of v)visit(x,key);return}
    if(!v||typeof v!=='object')return
    if(v.value!=null&&Number.isFinite(Number(v.value))){
      hits.push({pos:Number(v.pos??v.num??key??0),value:Number(v.value),hp:v.hp==null?null:Number(v.hp),attr:v.attr??v.color??null,critical:!!v.critical,miss:Number(v.miss)||0,guard:!!v.guard})
      return
    }
    for(const [k,x] of Object.entries(v))visit(x,/^\d+$/.test(k)?k:key)
  }
  visit(value,null)
  return hits
}
const statusIds=condition=>['buff','debuff'].flatMap(k=>(Array.isArray(condition?.[k])?condition[k]:[]).map(b=>k+':'+(typeof b==='string'?b:b?.status))).filter(x=>!x.endsWith('undefined'))
// 每一下都正好是最大 HP 的整数百分比时，返回这个百分比；这类伤害不看防御，不用反推
function hpPercent(hits){
  const real=hits.filter(h=>h.value&&!h.guard&&!h.miss)
  if(!real.length||real.some(h=>!h.hpmax))return null
  const p=Math.round(real[0].value/real[0].hpmax*100)
  return p>=1&&real.every(h=>Math.abs(h.value-h.hpmax*p/100)<=1)?p:null
}
// 开发用招式名形如「試H4-5/終末の光(ランダム3回攻撃)」：拆出招式名，原文另存
const moveName=v=>{const raw=bossText(v);return raw.replace(/^[^/]*\//,'').replace(/[(（][^()（）]*[)）]\s*$/,'').trim()||raw}
// 同一次行动里，血量不同的几个人受到完全相同的伤害：固定数值，也不看防御
function fixedDamage(hits){
  const real=hits.filter(h=>h.value&&!h.guard&&!h.miss)
  return new Set(real.map(h=>h.index)).size>1&&new Set(real.map(h=>h.value)).size===1&&new Set(real.map(h=>h.hpmax)).size>1?real[0].value:null
}
// 这次伤害能不能反推：kill=扣光剩余 HP，percent=按最大 HP 比例，fixed=固定值，其余为 null（要按防御和减伤反推）
function natureOf(hits){
  const real=hits.filter(h=>h.value&&!h.guard&&!h.miss)
  if(real.length&&real.every(h=>h.hpLeft===0&&h.value===h.hpBefore))return {type:'kill',value:null}
  const p=hpPercent(hits);if(p)return {type:'percent',value:p}
  const f=fixedDamage(hits);return f?{type:'fixed',value:f}:null
}
const NATURE={kill:()=>'直接扣光剩余 HP（即死）',percent:v=>'每段固定扣最大 HP 的 '+v+'%',fixed:v=>'每段固定 '+v.toLocaleString('en-US')}
const listOf=v=>Array.isArray(v)?v:Object.values(v||{})
const median=v=>{const s=[...v].sort((a,b)=>a-b),m=s.length>>1;return s.length%2?s[m]:(s[m-1]+s[m])/2}

function buildBossLog(rows){
  const battles=[],unknown={},statusNames={}
  let battle=null
  const open=(row,data)=>{
    const bosses=listOf(data?.boss?.param).filter(b=>b&&b.hpmax!=null).map((b,pos)=>({pos,enemyId:b.enemy_id==null?null:String(b.enemy_id),name:bossText(b.name)||b.monster||'未知',level:b.Lv??null,attr:b.attr??b.attribute??null,hpmax:Number(b.hpmax),ctMax:b.recastmax==null?null:Number(b.recastmax)}))
    battle={questId:data?.quest_id==null?null:String(data.quest_id),wave:Number(data?.battle?.count??row.battle)||null,partial:!bosses.length,bosses,party:[],actions:[],omens:[]}
    battle.live={hp:bosses.map((b,i)=>Number(listOf(data?.boss?.param)[i]?.hp??b.hpmax)),status:{},guard:{},hpmax:{},hpNow:{},side:null,omen:[]}
    for(const [side,list] of [['player',data?.player?.param],['boss',data?.boss?.param]])listOf(list).forEach((p,i)=>{if(p?.condition)battle.live.status[side+i]=statusIds(p.condition)})
    battles.push(battle)
    member(data?.player,data?.formation)
  }
  // 前排位置 → 名字与最大 HP
  const member=(player,formation)=>{
    if(Array.isArray(formation))battle.live.formation=formation.map(Number)
    listOf(player?.param).forEach((p,i)=>{
      if(!p)return
      const max=Number(p.hpmax)
      if(max>0)battle.live.hpmax[i]=max
      if(p.hp!=null)battle.live.hpNow[i]=Number(p.hp)
      if(!battle.party[i])battle.party[i]={index:i,name:i===0?'主角':bossText(p.name)||null,hpmax:max>0?max:null}
      else if(max>0)battle.party[i].hpmax=max
    })
  }
  const who=pos=>{const i=battle.live.formation?.[pos]??pos;return {index:i,name:battle.party[i]?.name||null,hpmax:battle.live.hpmax[i]??battle.party[i]?.hpmax??null}}
  const omen=(list,turn)=>{
    const text=listOf(list).flatMap(x=>listOf(x?.interrupt_display_text)).map(bossText).filter(Boolean).map(x=>x.replace(/<[^>]*>/g,' '))
    if(text.length&&text.join()!==battle.live.omen.join())battle.omens.push({turn,hpPct:pct(0),conditions:text,cancelled:false})
    battle.live.omen=text
  }
  const pct=pos=>{const b=battle.bosses[pos],hp=battle.live.hp[pos];return b?.hpmax&&Number.isFinite(hp)?Math.round(hp/b.hpmax*1e4)/100:null}

  for(const row of rows){
    if(row.type!=='response'||row.error||!row.data)continue
    if(battle)battle.live.side=null
    const data=row.data,turn=Number(row.turn||data.turn||data.status?.turn)||null
    if(row.kind==='start')open(row,data)
    if(row.kind==='guard_setting'){
      if(battle)for(const g of listOf(data.guard_status))battle.live.guard[Number(g.target_num)]=!!Number(g.is_guard_status)
      continue
    }
    if(!Array.isArray(data.scenario)){if(battle&&row.kind==='start')omen(data.special_skill_indicate,turn);continue}
    // 没录到开局也照样整理，只是缺 Boss 资料
    if(!battle||(row.battle&&battle.wave&&row.battle!==battle.wave))open(row,row.kind==='start'?data:{battle:{count:row.battle}})
    let cause=null
    for(const [index,a] of data.scenario.entries()){
      if(!a||typeof a!=='object'||!a.cmd)continue
      if(!KNOWN_BOSS_CMDS.has(a.cmd))unknown[a.cmd]=(unknown[a.cmd]||0)+1
      const add=(kind,name,raw,sure,by)=>{
        const hits=takenHits(raw).map(h=>{const w=who(h.pos),hpBefore=battle.live.hpNow[w.index]??null;if(h.hp!=null)battle.live.hpNow[w.index]=h.hp;return {pos:h.pos,index:w.index,name:w.name,value:h.value,hpBefore,hpLeft:h.hp,hpmax:w.hpmax,attr:h.attr,critical:h.critical,miss:h.miss,guard:h.guard||!!battle.live.guard[w.index]}})
        const action={turn,response:row.kind,scenarioIndex:index,kind,name,bossPos:Number(kind==='damage'?by?.bossPos??0:a.pos??0)||0,hpPct:pct(Number(a.from==='boss'||kind==='super'?a.pos??0:0)||0),hits,total:hits.reduce((n,h)=>n+h.value,0),attribution:sure?'响应提供':'按前序动作推测',added:[],removed:[]}
        const context=()=>{if(hits.length)action.status={boss:battle.live.status['boss'+action.bossPos]||[],player:Object.fromEntries([...new Set(hits.map(h=>h.pos))].map(p=>[p,battle.live.status['player'+p]||[]]))}}
        context()
        battle.actions.push(action);return action
      }
      if(a.cmd==='super'){
        cause={side:'boss',action:add('super',bossText(a.name)||'名称未知',a.target&&a.target!=='player'?null:a.list,true)}
      }else if(a.cmd==='attack'&&a.from==='boss'){
        cause={side:'boss',action:add('attack','普通攻击',a.damage,true)}
      }else if(a.cmd==='ability'&&a.to==='boss'&&(bossText(a.name)||battle.live.side==='boss')){
        // 有的 Boss 能力没有名字，用特效编号区分；没造成伤害的无名能力最后会去掉
        const raw=bossText(a.name),action=add('ability',raw?moveName(raw):'无名能力',null,true)
        action.rawName=raw||null;cause={side:'boss',action}
      }else if(['effect','windoweffect'].includes(a.cmd)&&cause?.side==='boss'&&cause.action.kind==='ability'&&!cause.action.effect&&/enemy_\d/.test(a.kind||'')){
        cause.action.effect=a.kind;if(!cause.action.rawName)cause.action.name='无名能力 '+a.kind.replace(/^.*enemy_/,'')
      }else if(['ability','special','special_npc','summon','chain_cutin'].includes(a.cmd)&&a.to!=='boss'||a.cmd==='attack'&&a.from==='player'){
        cause={side:'player',name:bossText(a.name)||null}
      }else if((a.cmd==='damage'||a.cmd==='loop_damage')&&a.to==='player'){
        // 特动自身不带数值、随后才结算的，并回那次特动
        if(cause?.side==='boss'){
          const extra=add('damage',cause.action.name,a.list??a.damage,false,cause.action);battle.actions.pop()
          cause.action.hits.push(...extra.hits);cause.action.total+=extra.total;if(extra.status)cause.action.status={boss:extra.status.boss,player:{...extra.status.player,...cause.action.status?.player}}
          if(extra.hits.length&&cause.action.kind!=='ability')cause.action.attribution='部分按前序动作推测'
        }else if(cause?.side==='player')add('self',cause.name||'我方技能',a.list??a.damage,false)
        else add('other','来源不明（回合结束、持续伤害等）',a.list??a.damage,false)
      }else if(a.cmd==='condition'&&(a.to==='player'||a.to==='boss')){
        const key=a.to+(a.pos??0),now=statusIds(a.condition),before=battle.live.status[key]
        // 只对比已知的前一次状态；第一次出现时不算新增
        if(before&&cause?.side==='boss'){
          const at={to:a.to,pos:a.pos??0}
          for(const s of now)if(!before.includes(s))cause.action.added.push({...at,status:s})
          for(const s of before)if(!now.includes(s))cause.action.removed.push({...at,status:s})
        }
        battle.live.status[key]=now
      }else if(a.cmd==='message'){
        const visit=(v,depth=0)=>{if(!v||typeof v!=='object'||depth>5)return;if(v.status!=null&&typeof v.text==='string'){statusNames[v.status]??=v.text;return}Object.values(v).forEach(x=>visit(x,depth+1))}
        visit(a.data)
      }else if(a.cmd==='boss_gauge'&&a.hp!=null){
        const pos=Number(a.pos??0);battle.live.hp[pos]=Number(a.hp)
        if(!battle.bosses[pos]&&a.hpmax!=null)battle.bosses[pos]={pos,enemyId:null,name:bossText(a.name)||'未知',level:null,attr:null,hpmax:Number(a.hpmax),ctMax:null}
      }else if(a.cmd==='special_skill_interrupt'){
        if(battle.omens.length)battle.omens.at(-1).cancelled=true
        battle.live.omen=[]
      }else if(a.cmd==='heal'&&a.to==='player'){
        for(const h of takenHits(a.list))if(h.hp!=null)battle.live.hpNow[who(h.pos).index]=h.hp
      }else if(a.cmd==='replace'&&a.npc!=null){
        // 有人倒下、后排补位：之后这个位置就是新的人
        battle.live.formation??=[0,1,2,3];battle.live.formation[Number(a.pos)]=Number(a.npc);delete battle.live.status['player'+a.pos]
      }else if(a.cmd==='turn'){battle.live.side=a.mode||null;cause=null}
      else if(a.cmd==='turn_change')battle.live.side=null
      else if(a.cmd==='wait')cause=null
    }
    member(data.status?.player,data.status?.formation)
    omen(row.kind==='start'?data.special_skill_indicate:data.status?.special_skill_indicate,turn)
    // 防御指令只管一回合
    if(row.kind==='normal_attack_result')battle.live.guard={}
  }
  for(const b of battles){
    delete b.live
    b.actions=b.actions.filter(a=>a.kind!=='ability'||a.rawName||a.hits.length||a.added.length||a.removed.length)
    for(const a of b.actions)a.nature=natureOf(a.hits)
  }
  const kept=battles.filter(b=>b.bosses.length||b.actions.length)
  return {schema:BOSS_LOG_SCHEMA,battles:kept,moves:bossMoves(kept),statusNames,unknownCommands:unknown}
}

// 同一 Boss 同一招式合并：每名角色单次受到的总伤、段数、占最大 HP 的比例
function bossMoves(battles){
  const groups=new Map()
  for(const b of battles)for(const a of b.actions){
    if(a.kind==='self'||a.kind==='other'||a.kind==='ability'&&!a.rawName&&!a.hits.length)continue
    const boss=b.bosses[a.bossPos]||b.bosses[0],key=JSON.stringify([b.questId,boss?.enemyId,boss?.name,a.kind,a.name,a.nature?.type,a.nature?.value])
    if(!groups.has(key))groups.set(key,{questId:b.questId,enemyId:boss?.enemyId??null,boss:boss?.name??'未知',bossHpmax:boss?.hpmax??null,kind:a.kind,move:a.name,nature:a.nature,uses:0,at:[],targets:[],damage:[],pct:[],hits:[],each:[],guarded:0})
    const g=groups.get(key),by=new Map()
    g.uses++;g.at.push({turn:a.turn,hpPct:a.hpPct})
    for(const h of a.hits){if(!by.has(h.index))by.set(h.index,[]);by.get(h.index).push(h)}
    g.targets.push(by.size);g.each.push(...a.hits)
    for(const hits of by.values()){
      if(hits[0].guard){g.guarded++;continue}
      const sum=hits.reduce((n,h)=>n+h.value,0)
      // 0 是闪避、无敌或幻影，不能当成招式伤害
      if(!sum)continue
      g.damage.push(sum);g.hits.push(hits.length)
      if(hits[0].hpmax)g.pct.push(sum/hits[0].hpmax)
    }
  }
  const range=v=>v.length?{min:Math.min(...v),median:median(v),max:Math.max(...v)}:null
  return [...groups.values()].map(({each,...g})=>({...g,hpPercent:g.nature?.type==='percent'?g.nature.value:null,perHit:range(each.filter(h=>h.value&&!h.guard).map(h=>h.value)),samples:g.damage.length,targets:range(g.targets),damage:range(g.damage),pct:range(g.pct),hits:range(g.hits)}))
}

// 战斗报告里跟在每次 Boss 行动后面的一行
function bossDamageLine(action,label){
  const taken=action.cmd==='super'&&(!action.target||action.target==='player')?action.list:action.cmd==='attack'&&action.from==='boss'?action.damage:['damage','loop_damage'].includes(action.cmd)&&action.to==='player'?action.list??action.damage:null
  const hits=taken?takenHits(taken):[]
  return hits.length?'    我方受伤　'+hits.map(h=>'位置 '+label(h.pos)+' '+h.value).join('，')+'　合计 '+hits.reduce((n,h)=>n+h.value,0):null
}
function bossLogReport(rows){
  const log=buildBossLog(rows),lines=['【Boss 行动与我方受伤】','伤害是扣除我方防御、减伤后的实际数值；0 伤（闪避、无敌）和防御指令中的不计入招式统计。']
  const f=v=>Math.round(v).toLocaleString('en-US'),span=(r,g=f)=>!r?'暂无数据':r.min===r.max?g(r.min):g(r.min)+'～'+g(r.max)+'（中位 '+g(r.median)+'）',p=v=>(v*100).toFixed(1)+'%'
  for(const [i,b] of log.battles.entries()){
    lines.push('','■ 战斗 '+(i+1)+'　'+(b.bosses.filter(Boolean).map(x=>x.name+' '+f(x.hpmax)).join(' / ')||'Boss 未知')+(b.partial?'　（没录到开局，缺部分资料）':''))
    for(const a of b.actions){
      const change=[['新增状态',a.added],['消失状态',a.removed]].filter(x=>x[1].length).map(([t,v])=>t+' '+v.map(x=>(x.to==='boss'?'敌':'我'+x.pos)+' '+x.status).join('，'))
      lines.push('  T'+(a.turn??'?')+' '+(a.hpPct==null?'':a.hpPct+'% ')+(a.kind==='super'?'特动 ':a.kind==='ability'?'能力 ':a.kind==='self'?'我方自伤 ':'')+a.name+'　'+(a.hits.length?a.hits.map(h=>(h.name||'位置'+h.pos)+' '+f(h.value)+(h.hpmax?' ('+p(h.value/h.hpmax)+')':'')+(h.guard?' 防御':'')).join('，'):'无伤害数值')+(a.attribution==='响应提供'?'':'　'+a.attribution)+(change.length?'　'+change.join('　'):''))
    }
    for(const o of b.omens)lines.push('  预兆 T'+(o.turn??'?')+' '+(o.hpPct==null?'':o.hpPct+'% ')+o.conditions.join('；')+'　'+(o.cancelled?'已解除':'未见解除'))
  }
  if(log.moves.length){
    lines.push('','■ 按招式汇总（每名角色单次）')
    for(const m of log.moves)lines.push('  '+m.boss+'　'+m.move+'　使用 '+m.uses+' 次　'+(m.damage?'伤害 '+span(m.damage)+(m.pct?'　占最大 HP '+span(m.pct,p):'')+'　段数 '+span(m.hits)+'　命中人数 '+span(m.targets)+(m.nature?'　'+NATURE[m.nature.type](m.nature.value):'　每段 '+span(m.perHit)+'（扣除我方防御和减伤后）')+'　样本 '+m.samples:'没有有效伤害样本'))
  }else lines.push('','没有录到 Boss 对我方的行动。')
  const odd=Object.entries(log.unknownCommands)
  if(odd.length)lines.push('','未识别的动作类型：'+odd.map(([k,n])=>k+'×'+n).join('，'))
  return lines.join('\n')
}
