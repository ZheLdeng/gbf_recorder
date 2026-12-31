// 把录到的响应按顺序写成文字报告
// 从任意嵌套的伤害结构里取出每一段：带有数值 value 的对象
function damageHits(value){
  const hits=[]
  const visit=v=>{
    if(!v||typeof v!=='object')return
    if(!Array.isArray(v)&&v.value!=null&&Number.isFinite(Number(v.value)))hits.push(v)
    else Object.values(v).forEach(visit)
  }
  visit(value);return hits
}
function battleReport(rows){
  const lines=[...summarizeParty(rows),''],unavailable=[]
  const names={normal_attack_result:'普通攻击',ability_result:'技能',summon_result:'召唤',fatal_chain_result:'FC',group_gauge_action_result:'连锁技能',temporary_item_result:'使用道具',event_temporary_item_result:'使用道具',user_recovery:'全体回复',start:'战斗开始'}
  let count=0,deck=0,artifacts=0,stones=[]
  // 召唤石冷却：开局和每次攻击后各列一行，Quick 是游戏里设成 Full Auto 自动召唤的那个
  const recast=list=>{
    const items=(Array.isArray(list)?list:Object.values(list||{})).map((x,i)=>x&&x.recast!=null&&(stones[i]||x.name)?(i+1)+' '+(stones[i]||x.name)+' '+x.recast+(x.is_full_auto_quick_summon||x.is_quick_summon?'（Quick）':''):null).filter(Boolean)
    return items.length?['  召唤冷却　'+items.join('　')]:[]
  }
  const numbers=value=>damageHits(value).map(h=>Number(h.value))
  for(const r of rows){
    if(r.type!=='response')continue
    if(r.error){unavailable.push(r.error);continue}
    if(r.kind==='status'){if(r.status!=='active')unavailable.push('未能启用响应监听');continue}
    if(r.kind==='deck'){deck++;continue}
    if(r.kind==='artifact'){artifacts++;continue}
    if(!names[r.kind])continue
    count++
    const t=r.turn||r.data?.turn||r.data?.status?.turn||'?'
    const wave=r.battle||'?'
    const actorLabel=actor=>actor==null?'未知':String(actor)+(r.names?.[actor]?' '+r.names[actor]:'')
    const req=r.request||{}
    const id=req.ability_id??req.ability_no??null
    const caster=req.ability_character_num??req.character_num
    const target=req.ability_aim_num??req.target
    lines.push('第 '+wave+' 战 T'+t+'　'+names[r.kind]+(id==null?'':'　技能标识 '+id)+(caster==null?'':'　使用者 '+actorLabel(caster))+(target==null?'':'　目标位置 '+target))
    const scenario=Array.isArray(r.data?.scenario)?r.data.scenario:[]
    if(r.kind==='start'){
      stones=(Array.isArray(r.data?.summon)?r.data.summon:Object.values(r.data?.summon||{})).map(x=>x?.name||'')
      lines.push(...bossHeader(r.data,wave),...bossOmen(r.data?.special_skill_indicate),...recast(r.data?.summon))
    }
    let source=null,warned=false,lastBoss=null
    for(const action of scenario){
      if(!action||typeof action!=='object')continue
      const cmd=action.cmd
      const bossLine=bossAction(action)
      // 血量变化很密，只保留每次响应的最后一条
      if(bossLine){if(cmd==='boss_gauge')lastBoss={...lastBoss,[action.pos??0]:bossLine};else lines.push(bossLine)}
      const hurt=bossDamageLine(action,pos=>actorLabel(r.data?.status?.formation?.[pos]??pos))
      if(hurt)lines.push(hurt)
      if(['ability','special','special_npc','summon','chain_cutin'].includes(cmd)){
        source={kind:cmd,actor:action.num??null,name:(typeof action.name==='object'?(action.name?.ja||action.name?.en):action.name)??action.ability_name??null}
        if(cmd==='ability')lines.push('  '+(r.kind==='summon_result'?'召唤关联动作 ':'使用技能 ')+(source.name||'名称未知')+'　角色位置 '+actorLabel(source.actor))
      }
      let damage=[],actor=null,kind='未知',confidence='响应提供'
      if(cmd==='attack'&&action.from==='player'){
        damage=numbers(action.damage);actor=action.num??null;kind='普通攻击'
      }else if((cmd==='special'||cmd==='special_npc')&&Array.isArray(action.list)){
        damage=action.list.flatMap(item=>numbers(item.damage));actor=action.num??null;kind='奥义'
      }else if(cmd==='summon'&&Array.isArray(action.list)){
        damage=action.list.flatMap(item=>numbers(item?.damage));kind='召唤'
      }else if((cmd==='damage'||cmd==='loop_damage')&&action.to==='boss'){
        damage=numbers(action.list)
        if(r.kind==='fatal_chain_result')kind='FC'
        else if(r.kind==='summon_result')kind='召唤'
        else if(source&&source.kind==='ability'){kind='技能';actor=source.actor;confidence='按前序动作推测'}
        else if(source&&['special','special_npc'].includes(source.kind)){kind='追加伤害';actor=source.actor;confidence='按前序动作推测'}
        else if(source?.kind==='chain_cutin')kind='连锁相关'
      }
      if(damage.length){
        lines.push('  '+kind+'　角色位置 '+actorLabel(actor)+'　伤害 '+damage.join(' + ')+' = '+damage.reduce((a,b)=>a+b,0)+'　'+confidence)
        if(cmd==='attack'){
          const groups=Array.isArray(action.damage)?action.damage:Object.values(action.damage||{})
          groups.forEach((group,groupIndex)=>{
            const hits=damageHits(group)
            if(hits.length){
              lines.push('    目标/组 '+(groupIndex+1)+'　'+hits.map((h,i)=>{const meta=[];for(const [field,value] of [['attack_count',h.attack_count],['concurrent_attack_count',h.concurrent_attack_count],['pos',h.pos]])if(value!=null)meta.push(field+'='+value);return '第'+(i+1)+'段 '+h.value+(meta.length?'（'+meta.join('，')+'）':'')}).join('，'))
            }
          })
          if(damage.length>1&&!warned){lines.push('    主伤和追伤没有可验证的明确标记，暂按顺序列出各段。');warned=true}
        }
      }
      if(cmd==='wait')source=null
    }
    if(lastBoss)lines.push(...Object.values(lastBoss))
    if(r.kind!=='start')lines.push(...bossOmen(r.data?.status?.special_skill_indicate))
    if(r.kind==='normal_attack_result'||r.kind==='summon_result')lines.push(...recast(r.data?.status?.summon))
    if(r.kind!=='start'&&!scenario.length)lines.push('  未收到可识别的伤害场景，保留响应数据供检查')
  }
  if(!count)lines.push('没有捕获到战斗响应。请在开始录制后进入战斗，仍然没有时请刷新游戏页后重录。')
  if(count)lines.push('',bossLogReport(rows))
  if(!deck)lines.push('未捕获配队。录制时打开配队页面后再查看。')
  if(!artifacts)lines.push('未捕获 AF 列表。仅能显示游戏在录制时实际返回的数据。')
  if(unavailable.length)lines.push(...unavailable.map(x=>'提示 '+x))
  return lines.join('\n')
}
