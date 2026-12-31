// 侧边栏的队伍图：主角横幅、五名角色、武器盘、召唤石。只画录到的内容，没录到的格子留空。
const filled=v=>!!v&&typeof v==='object'&&Object.keys(v).length>0
// 每项：ok 录到；none 页面看过、角色没有；miss 还没看到。戒指和耳环来自强化页，AF 来自详情页
function memberMarks(member,detail,extra){
  const form=detail?.npc_arousal_form??detail?.param?.npc_arousal_form??member?.param?.npc_arousal_form
  const groups=extra?.groups,has=re=>!groups?'miss':groups.some(g=>re.test(g.type||'')&&g.bonus?.length)?'ok':'none'
  return [
    {label:'类型',state:form==null?'miss':'ok',text:form==null?'':AWAKENING[form]||'代码 '+form},
    {label:'戒指',state:has(/^EX/i)},
    {label:'耳环',state:has(/エーテリアル|aether/i)},
    {label:'AF',state:!detail?'miss':filled(detail.artifact)?'ok':'none'}]
}
function quickSlot(pc){
  const id=pc?.quick_user_summon_id
  if(id==null||String(id)==='0')return null
  return Object.entries(pc.summons||{}).find(([,x])=>x?.param?.id!=null&&String(x.param.id)===String(id))?.[0]??null
}
const assetRoot='https://prd-game-a-granbluefantasy.akamaized.net/assets/img/sp/assets/'
const plain=v=>typeof v==='string'||typeof v==='number'?String(v):''
function asset(type,id,size){id=plain(id);return /^[a-zA-Z0-9_-]+$/.test(id)?assetRoot+type+'/'+size+'/'+id+'.jpg':null}
function el(tag,cls,...kids){const e=document.createElement(tag);if(cls)e.className=cls;e.append(...kids.filter(k=>k!=null&&k!==''));return e}
// 图片加载失败时露出名字
function tile(cls,url,name,...over){
  const box=el('div',cls+(name?'':' empty'),el('span','name',name||''))
  if(url){
    const img=el('img');img.alt=name;img.referrerPolicy='no-referrer'
    img.onerror=()=>img.remove();img.src=url;box.append(img)
  }
  if(name)box.title=name
  box.append(...over.filter(Boolean));return box
}
const nameOf=x=>plain(x?.master?.name)||plain(x?.master?.id)
const uiRoot='https://prd-game-a-granbluefantasy.akamaized.net/assets/img/sp/ui/icon/'
function icon(path,label,cls){
  if(!/^[a-z_]+\/[a-zA-Z0-9_-]+$/.test(path))return null
  const img=el('img',cls);img.alt=label;img.title=label;img.referrerPolicy='no-referrer';img.onerror=()=>img.remove();img.src=uiRoot+path+'.png';return img
}
// 可以自选技能的武器：终末 3、U武 13、破坏武 44 看第 3 技能，龙武 27/40 看第 2 技能
function chosenSkill(item){
  const key={3:'skill3',13:'skill3',44:'skill3',27:'skill2',40:'skill2'}[item?.master?.series_id]
  return key?plain(item[key]?.name):''
}
function carried(type,label,id,name){
  if(!id)return null
  const box=tile('carried',asset(type,id,'s'),name||label+' '+id);box.title=label+'：'+(name||'编号 '+id);return box
}
function leaderView(pc){
  const job=pc?.job,box=el('div','leader')
  if(!job)return el('div','leader empty','主角')
  const url=asset('leader',pc.param?.image,'result_ml')
  if(url){const img=el('img');img.alt='';img.referrerPolicy='no-referrer';img.onerror=()=>img.remove();img.src=url;box.append(img)}
  const skills=(Array.isArray(pc.set_action)?pc.set_action:Object.values(pc.set_action||{})).map(a=>plain(a?.name)).filter(Boolean)
  box.append(el('div','job',el('b','',nameOf(job)||'职业未提供'),el('small','','Lv'+(job.param?.level??'?')+(Number(job.param?.master_level)?' · ML'+job.param.master_level:''))))
  box.append(el('div','carry',carried('familiar','精灵',pc.familiar_id,MANATURA[pc.familiar_id]),carried('shield','盾牌',pc.shield_id)))
  box.append(el('div','skills',...skills.map(s=>el('span','',s))));return box
}
function memberView(member,detail,extra){
  if(!member?.param?.id)return el('div','member',el('div','face empty'))
  const id=plain(member.param.image_id_3).replace(/^skin\/(.+?)_[^_]+$/,'$1')
  const ring=detail?.has_npcaugment_constant??detail?.param?.has_npcaugment_constant??member.param.has_npcaugment_constant
  const owned=ring===true||String(ring)==='1',badge=owned?el('i','ring','久远'):null
  if(badge)badge.title='已戴久远之戒'
  const tips={ok:'已录到',none:'看过页面，没有装备',miss:'还没录到'}
  return el('div','member',tile('face',asset('npc',id,'raid_normal'),nameOf(member),badge,el('i','lv',plain(member.param.level)&&'Lv'+member.param.level)),
    el('ul','marks',...memberMarks(member,detail,extra).map(m=>{const li=el('li',m.state,el('span','',m.label),el('b','',m.text||{ok:'✓',none:'—',miss:'✗'}[m.state]));li.title=m.label+'：'+tips[m.state];return li})))
}
function weaponView(item,main){
  if(!item?.master?.id)return tile('weapon'+(main?' main':''),null,'')
  const p=item.param||{},skills=['skill1','skill2','skill3','skill4'].map(k=>plain(item[k]?.name)).filter(Boolean),chosen=chosenSkill(item),form=plain(p.arousal?.form_name)
  const plug=(Array.isArray(p.augment_skill_icon_image)?p.augment_skill_icon_image:[]).slice(0,3).map(x=>icon('augment_skill/'+plain(x),'插件'))
  // 终末、U武的第 2 技能是自选的，图标能看出是哪一种
  const second=['3','13'].includes(plain(item.master.series_id))?icon('skill/'+plain(item.skill2?.image),plain(item.skill2?.name)||'第 2 技能'):null
  const icons=el('div','icons',...plug,second,form?icon('arousal_type/type_'+plain(p.arousal.form),'觉醒 '+form+' '+(p.arousal.level??'?')+' 级'):null)
  const box=tile('weapon'+(main?' main':''),asset('weapon',p.image_id||item.master.id,main?'ls':'m'),nameOf(item),el('i','lv',plain(p.level)&&'Lv'+p.level),Number(p.quality)?el('i','plus','+'+p.quality):null,chosen?el('i','chosen',chosen):null,icons.childNodes.length?icons:null)
  box.title=[nameOf(item),'技能等级 '+(p.skill_level??'?'),...skills,form&&'觉醒 '+form+' '+(p.arousal.level??'?')+' 级',...augmentTexts(p).map(x=>'插件 '+x)].filter(Boolean).join('\n');return box
}
function summonView(item,size,quick,label){
  const p=item?.param||{},name=nameOf(item)
  return tile('summon '+(size==='ls'?'tall':''),name?asset('summon',p.image_id||item.master.id,size):null,name,name&&plain(p.level)?el('i','lv','Lv'+p.level):null,Number(p.quality)?el('i','plus','+'+p.quality):null,quick?el('i','quick','Quick'):null,!name&&label?el('i','what',label):null)
}
// supporter：{supporter,group,priority}；与当前编成对不上时不画，避免张冠李戴
function friendOf(deck,supporter){
  const s=supporter?.supporter
  if(!s||supporter.group==null||supporter.priority==null||String(supporter.group)+String(supporter.priority)!==String(deck?.priority))return null
  return {master:{id:s.summon_id,name:s.summon_name},param:{image_id:s.summon_image_id,level:s.summon_level,quality:s.summon_quality}}
}
function drawParty(root,{deck,supporter,characters,zenith}){
  const pc=deck?.pc,w=pc?.weapons||{},s=pc?.summons||{},a=pc?.sub_summons||{},quick=quickSlot(pc)
  const team=[1,2,3,4,5].map(i=>{const m=deck?.npc?.[i],id=String(m?.param?.id);return memberView(m,characters.get(id),zenith.get(id))})
  const extra=[11,12,13].some(i=>w[i]?.master?.id)
  root.replaceChildren(leaderView(pc),el('div','team',...team),
    el('div','weapons',weaponView(w[1],true),...[2,3,4,5,6,7,8,9,10,...(extra?[11,12,13]:[])].map(i=>weaponView(w[i])) ),
    el('div','summons',summonView(s[1],'ls',quick==='1','主召'),el('div','subs',...[2,3,4,5].map(i=>summonView(s[i],'m',quick===String(i))),...[1,2].map(i=>summonView(a[i],'m',false,'副加护'))),summonView(friendOf(deck,supporter),'ls',false,'好友召')))
}
