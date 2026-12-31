// 从响应里整理配队，写成报告开头的文字；侧边栏也用这里的几样
const AWAKENING={1:'平衡',2:'攻击',3:'防御',4:'连击'}
// 精灵（マナダイバー 等职业携带），编号来自 pc.familiar_id
const MANATURA={1:'ブルロネ',2:'シャルク',3:'リヴァイアサン・ミニステル',4:'ユグドラシル・ミニステル',5:'バハムート・ミニステル',6:'ル・オー・ミニステル',7:'ミニック',8:'ウロボロス・ミニステル',9:'エウロペ・ミニステル',10:'ウィルナス・ミニステル',11:'アガスティア・ダブル',12:'ダークラプチャー・ダブル',13:'チャチャゼロ',14:'ペルフィード',15:'黒麒麟・ダブル',16:'ココ＆ミミ'}
// 插件的结构不固定，把其中能读的名称和数值都列出来
function augmentTexts(param){
  const out=[]
  const walk=(x,depth)=>{
    if(!x||typeof x!=='object'||depth>5)return
    if(Array.isArray(x))return x.forEach(v=>walk(v,depth+1))
    const name=[x.name,x.skill_name,x.title].find(v=>typeof v==='string'&&v),value=[x.show_value,x.effect_value,x.value].find(v=>typeof v==='string'&&v||typeof v==='number')
    if(name||value!=null)out.push([name,value].filter(v=>v!=null).join(' '))
    else if(x.skill_id)out.push('编号 '+x.skill_id)
    if(!name&&value==null)Object.values(x).forEach(v=>walk(v,depth+1))
  }
  walk(param?.augment_skill_info,0)
  const o=param?.odiant
  if(o?.is_odiant_weapon)out.push('禁祸 '+o.exorcision_level+'/'+o.max_exorcision_level)
  return out
}
// 只写响应里有的字段，取不到的写明「未知」「未提供」
function summarizeParty(rows){
  const responses=rows.filter(r=>r.type==='response')
  const deck=responses.filter(r=>r.kind==='deck'&&r.data?.deck).at(-1)?.data.deck
  if(!deck)return ['【配队】未捕获']
  const lines=['【配队】'+(deck.name||'名称未提供')]
  const job=deck.pc?.job
  if(job){
    const p=job.param||{},m=job.master||{},bonus=job.bonue||{}
    lines.push('主角职业 '+(m.name||m.id||'未知')+'　职业等级 '+(p.level??'未知')+'　精通等级 '+(p.master_level??'未知'))
    for(const [key,label] of [['level_up_bonus','职业升级加成'],['master_bonus','已解锁精通加成'],['master_bonus_of_job','当前职业精通加成']]){
      const entries=bonus[key]
      if(!Array.isArray(entries)){lines.push('  '+label+' 未提供');continue}
      const items=entries.filter(x=>x?.is_enabled!==false).map(x=>{
        const name=x.name||x.kind_jp||x.type||'未知'
        const value=x.value??x.param
        const percent=x.is_percent==='1'||x.is_percent===1||x.is_percent_master==='1'||x.is_percent_master===1
        return name+' '+(value??'?')+(percent?'%':'')
      })
      if(!items.length){lines.push('  '+label+' 无可显示项');continue}
      lines.push('  '+label+'（'+items.length+' 项）')
      for(const item of items)lines.push('    '+item)
    }
    const lb=responses.filter(r=>r.kind==='leaderZenith'&&r.data?.entries?.length).at(-1)
    lines.push(lb?'  主角 LB 页面已采样 '+lb.data.entries.length+' 项，内容和完整性待核对':'  主角 LB 逐格状态 未确认，职业加成字段不等同于完整 LB 页面')
  }else lines.push('主角职业与加成 未捕获')
  const detail=new Map()
  for(const r of responses)if(r.kind==='character'&&r.data?.id!=null)detail.set(String(r.data.id),r.data)
  for(const [slot,member] of Object.entries(deck.npc||{})){
    if(!member?.param)continue
    const p=member.param,m=member.master||{},d=detail.get(String(p.id))
    const raw=d?.has_npcaugment_constant??d?.param?.has_npcaugment_constant??p.has_npcaugment_constant
    const ring=raw===true||raw===1||raw==='1'?'有':raw===false||raw===0||raw==='0'?'无':'未知'
    const form=d?.npc_arousal_form??d?.param?.npc_arousal_form??p.npc_arousal_form
    const formName=AWAKENING[form]??(form==null?'未知':'未知（代码 '+form+'）')
    lines.push('角色 '+slot+' '+(m.name||m.id||'未知')+'　等级 '+(d?.param?.level??p.level??'未知')+'　类型代码 '+(d?.master?.type??m.type??'未知')+'　觉醒类型 '+formName+'　久远之戒 '+ring)
  }
  // 武器、召唤：只写响应里有的字段，取不到的写「未提供」
  const gear=(label,items)=>{
    const entries=Object.entries(items||{}).filter(([,x])=>x?.master?.id!=null)
    if(!entries.length){lines.push(label+' 未提供');return}
    for(const [slot,x] of entries){
      const p=x.param||{},skills=['skill1','skill2','skill3','skill4'].map(k=>x[k]).filter(k=>k?.name||k?.image).map(k=>(k.name||'未知')+(k.image?'['+k.image+']':''))
      const augment=p.augment_skill_icon_image,form=p.arousal?.form
      lines.push(label+' '+slot+' '+(x.master.name||'未知')+'　ID '+x.master.id+'　等级 '+(p.level??'未提供')+'　技能等级 '+(p.skill_level??'未提供')+(p.quality!=null&&String(p.quality)!=='0'?'　加值 '+p.quality:'')+(p.arousal?.form_name?'　觉醒 '+p.arousal.form_name+' '+(p.arousal.level??'?')+' 级':form?'　觉醒代码 '+form:'')+(Array.isArray(augment)&&augment.length?'　插件 '+[...augment,...augmentTexts(p)].join('、'):'')+(skills.length?'　技能 '+skills.join('、'):''))
    }
  }
  const kept=[['精灵',deck.pc?.familiar_id,MANATURA[deck.pc?.familiar_id]],['盾牌',deck.pc?.shield_id]].filter(([,id])=>id).map(([k,id,name])=>k+' '+(name?name+' ':'')+'编号 '+id)
  if(kept.length)lines.push(kept.join('　'))
  gear('武器',deck.pc?.weapons)
  gear('召唤石',deck.pc?.summons)
  return lines
}
