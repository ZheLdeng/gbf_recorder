// 把每次普攻的逐段命中和当时角色身上的增益并列出来，供人核对追伤来源；不下结论。
const pursuitEvidenceText=text=>/追撃|追加ダメージ/.test(String(text||''))
function evidenceAbilityName(item){
  const v=item?.['ability-name']??item?.ability_name??item?.name
  if(v&&typeof v==='object')return String(v.ja||v.en||Object.values(v).find(x=>typeof x==='string')||'')
  return typeof v==='string'?v:''
}
function buildPursuitEvidence(rows){
  const responses=rows.filter(r=>r.type==='response'),catalogs=new Map(),snapshots=[],attacks=[],state=new Map()
  function addCatalog(data){
    for(const [abilityPos,group] of Object.entries(data?.ability||{})){
      for(const [slot,slotItems] of Object.entries(group?.list||{})){
        const items=Array.isArray(slotItems)?slotItems:[slotItems]
        for(const item of items){
          const buffs=item?.ability_detail?.buff
          if(!buffs||typeof buffs!=='object')continue
          const abilityName=evidenceAbilityName(item)
          for(const [buffKey,b] of Object.entries(buffs)){
            if(b?.status==null)continue
            const status=String(b.status)
            if(!catalogs.has(status))catalogs.set(status,{status,entries:[]})
            const entry={abilityPos:String(abilityPos),slot:String(slot),buffKey:String(buffKey),abilityName,detail:String(b.detail||''),effect:String(b.effect||''),pursuit:pursuitEvidenceText(b.detail)}
            const signature=JSON.stringify(entry),entries=catalogs.get(status).entries
            if(!entries.some(x=>JSON.stringify(x)===signature))entries.push(entry)
          }
        }
      }
    }
  }
  function addSnapshot(pos,buffObjects,source,responseIndex,scenarioIndex){
    const statuses=[]
    for(const b of buffObjects||[]){const s=typeof b==='string'?b:(b?.status==null?'':String(b.status));if(s)statuses.push(s)}
    const counts={};for(const status of statuses)counts[status]=(counts[status]||0)+1
    const snapshot={id:snapshots.length,pos,source,responseIndex,scenarioIndex,statuses,counts}
    snapshots.push(snapshot);return snapshot
  }
  function candidates(counts){
    const out={}
    for(const [status,count] of Object.entries(counts||{})){
      const base=status.split('_')[0],catalog=catalogs.get(status)||catalogs.get(base)
      if(catalog?.entries.some(e=>e.pursuit))out[status]=count
    }
    return out
  }
  const hitsOf=damage=>damageHits(damage).map(v=>({value:Number(v.value),attackCount:v.attack_count??null,concurrentCount:v.concurrent_attack_count??null}))
  for(let responseIndex=0;responseIndex<responses.length;responseIndex++){
    const r=responses[responseIndex],data=r.data||{}
    if(r.kind==='start'){
      addCatalog(data)
      for(const [pos,member] of (Array.isArray(data.player?.param)?data.player.param:[]).entries()){
        if(Array.isArray(member?.condition?.buff))state.set(pos,addSnapshot(pos,member.condition.buff,'start',responseIndex,null))
      }
      continue
    }
    if(!Array.isArray(data.scenario))continue
    for(const [scenarioIndex,a] of data.scenario.entries()){
      if(!a||typeof a!=='object')continue
      if(a.cmd==='condition'&&a.to==='player'&&Number.isInteger(a.pos)&&Array.isArray(a.condition?.buff)){
        state.set(a.pos,addSnapshot(a.pos,a.condition.buff,'condition',responseIndex,scenarioIndex))
      }else if(a.cmd==='attack'&&a.from==='player'){
        const hits=hitsOf(a.damage),actor=a.num??a.pos??null,snapshot=actor==null?null:state.get(Number(actor))||state.get(a.pos)||null
        attacks.push({order:attacks.length+1,responseIndex,kind:r.kind,turn:r.turn??null,scenarioIndex,actor,totalAttackNum:a.total_attack_num??null,buffSnapshotId:snapshot?snapshot.id:null,candidateCounts:candidates(snapshot?.counts),hits})
      }
    }
  }
  return {catalogs:[...catalogs.values()],snapshots,attacks}
}
function pursuitReport(rows){
  const evidence=buildPursuitEvidence(rows),snapshots=new Map(evidence.snapshots.map(s=>[s.id,s]))
  const lines=['【角色增益 × 普攻命中证据】','增益取自游戏响应中的 start.player 与 condition.buff；重复状态原样计数，不合并。重复次数不等于追伤来源数量。追伤候选只按 start 技能说明中包含「追撃」或「追加ダメージ」的 buff 条目筛选，归属仍未判定。']
  const candidates=evidence.catalogs.filter(c=>c.entries.some(e=>e.pursuit))
  if(!evidence.catalogs.length)lines.push('未捕获 start 技能定义，无法按说明筛选追伤候选；命中所处的原始状态计数仍会列出。')
  else if(!candidates.length)lines.push('本次 start 技能说明中未筛到追伤候选状态；增益可能来自其它来源，不能据此确认没有追伤。')
  else{
    lines.push('追伤候选状态（仅凭技能说明文字，不是归因结论）：')
    for(const catalog of candidates){
      const matched=catalog.entries.filter(e=>e.pursuit),names=[...new Set(matched.map(e=>e.abilityName).filter(Boolean))],details=[...new Set(matched.map(e=>e.detail).filter(Boolean))],other=catalog.entries.length-matched.length
      lines.push('  '+catalog.status+'　技能 '+(names.join(' / ')||'名称未提供')+'　说明 '+details.join('；')+'　（同 ID 说明 '+matched.length+' 条追伤文字 / 共 '+catalog.entries.length+' 条'+(other?'，另有 '+other+' 条非追伤说明':'')+'）')
    }
  }
  if(!evidence.attacks.length){lines.push('没有捕获到可分析的玩家普通攻击动作。');return lines.join('\n')}
  lines.push('')
  for(const a of evidence.attacks){
    const candidate=Object.entries(a.candidateCounts).map(([id,n])=>id+'×'+n).join('，')||'无',s=a.buffSnapshotId==null?null:snapshots.get(a.buffSnapshotId)
    const sequence=a.hits.map(h=>h.concurrentCount??'?').join(','),attackCounts=[...new Set(a.hits.map(h=>h.attackCount).filter(v=>v!=null))].join('/')||'未知'
    lines.push('#'+a.order+' 响应'+a.responseIndex+' '+a.kind+' T'+(a.turn??'?')+' scenario['+a.scenarioIndex+'] 角色位置'+a.actor+' attack_count '+attackCounts+' / total_attack_num '+(a.totalAttackNum??'未知')+'　命中 '+a.hits.length)
    lines.push('  追伤候选状态的原始计数：'+candidate+'　'+(s?'状态快照#'+s.id+'（'+s.source+'，响应'+s.responseIndex+(s.scenarioIndex==null?'':' scenario['+s.scenarioIndex+']')+'）':'未捕获当时状态快照'))
    lines.push('  concurrent_attack_count 序列：'+sequence)
  }
  lines.push('','以上是动作级状态快照与命中的并列证据，尚未证明某个状态产生了某段数值。需对照无追伤、单一已知追伤、多个已知追伤的受控记录与画面确认。')
  return lines.join('\n')
}
