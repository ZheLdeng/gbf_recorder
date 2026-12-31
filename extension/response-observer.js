// 注入到游戏页自己的环境里，旁听页面用 jQuery 收到的响应，挑出需要的字段、去掉隐私后转给 content.js。
// 不发请求，不改请求和响应，不点击。
(()=>{
  // 只在录制时注入：开始录制才登记监听，停止时全部拆掉，页面里不留变量
  // 页面里还有上一份(扩展更新、没有正常停下)时，先让它停下，由这一份接手
  const channel='gbf-recorder-response', stopEvent=channel+'-stop'
  document.dispatchEvent(new Event(stopEvent))
  let stopped=false, timer, pageTimer, heard=null, attempts=0
  let pageDeck=null,lastDeck=''
  const limit=1000000
  const allowed=/^\/rest\/(?:raid|multiraid)\/(?:start|normal_attack_result|ability_result|summon_result|fatal_chain_result|group_gauge_action_result|temporary_item_result|event_temporary_item_result|user_recovery|guard_setting|special_skill_setting|get_select_if|get_hiddenweapon)(?:\.json)?(?:\/|$)/
  const secret=/(?:token|cookie|session|authorization|password|nick_?name|last_login|user_id|raid_id|member_info|chat|message)/i
  const otherPaths=new Set(),shapes=new Set()
  // 结算页：伤害统计在哪个字段还没有确认，所以留下字段结构(只有名字和类型)，名字像伤害、战斗记录的那几块连数值一起收。
  // 别的玩家的内容不收；langMsg 是几百条界面文案，跳过；页面 HTML 只留标签上像伤害统计的类名
  const tally=/damage|battle_?log|dealt|contribut/i,others=/user|member|mvp|rank|friend|guild|profile/i
  function resultParts(data){
    const fields=[],kept={};let left=4000
    const walk=(v,at,depth)=>{
      if(--left<0||depth>12)return
      if(Array.isArray(v)){if(v.length)walk(v[0],at+'[]',depth+1);return}
      if(!v||typeof v!=='object'){if(fields.length<600)fields.push(at+':'+typeof v);return}
      for(const [k,x] of Object.entries(v)){
        if(k==='langMsg'||secret.test(k)||others.test(k)&&!tally.test(k))continue
        const key=/^\d+$/.test(k)?'N':k,path=at?at+'.'+key:key
        if(tally.test(k)&&x&&typeof x==='object'&&Object.keys(kept).length<20){kept[path]=x}
        walk(x,path,depth+1)
      }
    }
    walk(data?.option,'',0)
    const html=[...new Set(String(typeof data?.data==='string'?decode(data.data):'').slice(0,2e6).match(/[\w-]*(?:damage|dmg|battle-?log|contribut)[\w-]*/gi)||[])].slice(0,80)
    return {fields:[...new Set(fields)],...(html.length?{html}:{}),...(Object.keys(kept).length?{kept}:{})}
  }
  // 自己的名字换成「主角」；增益归属只留「是不是自己」，不留玩家编号
  let ownName=''
  const ownId=()=>String(window.Game?.userId??'')
  const pick=(o,keys)=>Object.fromEntries(keys.filter(k=>o?.[k]!==undefined).map(k=>[k,o[k]]))
  // 没有收下的字段只记字段名，方便以后补录
  const rest=(o,used)=>Object.keys(o||{}).filter(k=>!(k in used)&&!secret.test(k)).slice(0,120)
  // 编成、职业页里的主角技能：名字 ↔ 图标编号(如 2900_1)，每个只记一次。来源有两种：JSON 里的同一条，或 HTML 里的同一块
  const skillPage=/\/(?:party|job|ability)[^/]*\//,otherPage=/npc|weapon|summon|deck|content\/index/,jobPage=/job|abilit/
  const icon=/(?:^|ico\d*-(?:ability[-_]?)?|\/)(\d{1,6}_\d{1,2})(?=$|\D)/,seenSkills=new Set()
  const iconUrl=/\/ability\/(?:\w+\/)*(\d{1,6}_\d{1,2})(?!\d)/
  const tagIcon=/(?:\bico\d*-(?:ability[-_]?)?|\/ability\/(?:\w+\/)*)(\d{1,6}_\d{1,2})(?!\d)|(?:class[-_]?name|icon)\s*=\s*["']?(\d{1,6}_\d{1,2})(?=["'\s]|$)/i
  const decode=v=>{
    if(!/%3C/i.test(v))return v
    if(!/ |%20/.test(v))v=v.replace(/\+/g,' ')
    try{return decodeURIComponent(v)}catch{return v.replace(/(?:%[0-9a-f]{2})+/gi,m=>{try{return decodeURIComponent(m)}catch{return m}})}
  }
  const marks={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '}
  const entity=s=>s.replace(/&(?:#(\d{1,6})|#x([\da-f]{1,5})|([a-z]+));/gi,(m,d,h,n)=>n?marks[n.toLowerCase()]??m:String.fromCodePoint(d?+d:parseInt(h,16)))
  const toJson=s=>{try{const v=JSON.parse(s);return v&&typeof v==='object'?v:null}catch{return null}}
  // 把 HTML 当文字拆成一棵树：不建真的元素，所以不会执行脚本、加载图片，也不碰页面。模板里的 <%= x %> 换成 {x}
  const template=t=>t.replace(/<%[=-]?([\s\S]{0,1000}?)%>/g,(_,e)=>'{'+e.replace(/"[^"]*"|'[^']*'/g,'').replace(/[^\w.$]+/g,' ').trim().slice(0,40)+'}')
  function parseHtml(text){
    const root={tag:'',cls:'',attr:'',kids:[],n:0,up:null},icons=[],json=[];let left=100000
    // 找不到结尾的注释、引号会让正则反复扫到底，所以自己往前走，坏标签太多就停
    const read=(t,cur,depth)=>{
      const top=cur,open=/<(\/?)([a-z][\w-]*)((?:"[^"]{0,20000}"|'[^']{0,20000}'|[^'">]){0,20000})>/iy
      for(let i=0,bad=0;i<t.length&&--left>0;){
        if(t[i]!=='<'){
          const end=t.indexOf('<',i),s=t.slice(i,i=end<0?t.length:end)
          if(s.trim())cur.kids.push({text:entity(s).replace(/\s+/g,' ').trim()})
          continue
        }
        if(t.startsWith('<!--',i)){const end=t.indexOf('-->',i);if(end<0)return;i=end+3;continue}
        open.lastIndex=i;const m=open.exec(t)
        if(!m){if(++bad>200)return;i++;continue}
        i=open.lastIndex
        const tag=m[2].toLowerCase()
        if(m[1]){
          let p=cur;while(p!==top&&p.tag!==tag)p=p.up
          if(p!==top)cur=p.up
          continue
        }
        if(tag==='script'||tag==='style'){
          const close=tag==='script'?/<\/script/gi:/<\/style/gi;close.lastIndex=i;const end=close.exec(t);if(!end)return
          const body=t.slice(i,end.index);i=end.index
          if(tag==='style')continue
          if(/template|html/i.test(m[3])){if(depth<3)read(body,cur,depth+1)}
          else if(/\d_\d/.test(body)){const v=toJson(body.slice(body.search(/[[{]/),Math.max(body.lastIndexOf('}'),body.lastIndexOf(']'))+1));if(v)json.push(v)}
          continue
        }
        const attr=entity(m[3]),node={tag,attr,cls:[...attr.matchAll(/(?:^|\s)(?:class|id)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"']+))/gi)].map(x=>x[1]??x[2]??x[3]).join(' '),kids:[],n:0,up:cur}
        cur.kids.push(node)
        for(const x of m[3].matchAll(/=\s*(?:"([[{][^"]*)"|'([[{][^']*)')/g)){const v=/\d_\d/.test(x[0])&&toJson(entity(x[1]??x[2]));if(v)json.push(v)}
        const hit=attr.match(tagIcon),ref=hit?.[1]||hit?.[2]
        if(ref){
          node.ref=ref;let p=cur;while(p&&p.ref!==ref)p=p.up
          if(!p&&icons.length<3000){icons.push(node);for(let q=node;q;q=q.up)q.n++}
        }
        if(!/\/\s*$/.test(m[3])&&!/^(?:img|br|hr|input|meta|link|source|area|col|embed|wbr)$/.test(tag))cur=node
      }
    }
    read(template(text),root,0);return {icons,json}
  }
  const good=(s,max=60)=>{s=(s||'').replace(/\s+/g,' ').trim();return s&&s.length<=max&&/\p{L}/u.test(s)&&!/[{}<>]|^(?:Lv|new)(?:\W|\d|$)/i.test(s)?s:''}
  // 可能是玩家名字的地方一律不读
  const person=/user|player|nick|guild|member|friend|profile/i,skillWord=/abilit|skill|action/i
  const textOf=n=>n.text??n.kids.map(textOf).join('')
  // 在一块里找技能名：先看写明是技能名的属性和类名，再看一般的 name，最后看图片说明
  function nameIn(card,loose){
    const find=test=>{const go=n=>{
      if(n.text!==undefined||(!n.n&&person.test(n.cls)))return ''
      let s=test(n);if(s)return s
      for(const k of n.kids)if((s=go(k)))return s
      return ''
    };return go(card)}
    const attr=(n,re)=>{const m=n.attr.match(re);return good(m?.[1]??m?.[2])}
    const byClass=re=>n=>/name/i.test(n.cls)&&re.test(n.cls)&&!person.test(n.cls)?good(textOf(n)):''
    return find(n=>attr(n,/(?:^|\s)(?:data-)?(?:ability|action|skill)[-_]?name\s*=\s*(?:"([^"]*)"|'([^']*)')/i))||find(byClass(skillWord))
      ||(loose?find(n=>attr(n,/\sdata-name\s*=\s*(?:"([^"]*)"|'([^']*)')/i))||find(n=>/job|party|class-name/i.test(n.cls)?'':byClass(/./)(n))||find(n=>n.tag==='img'?attr(n,/\s(?:alt|title)\s*=\s*(?:"([^"]*)"|'([^']*)')/i):''):'')
  }
  const notName=/。|ターン|使用|間隔|装備|設定|変更|選択|詳細|習得|解放条件/
  function skillName(node){
    // 往外找到只含这一个图标的最大一块（最多 5 层），由近到远找名字
    const cards=[];for(let p=node;p?.tag&&p.n===1&&cards.length<5;p=p.up)cards.push(p)
    for(const [i,c] of cards.entries()){const s=nameIn(c,i<3);if(s)return {name:s}}
    // 图标和名字并排、外面没有单独一层：图标在前时取到下一个图标为止
    const last=cards.at(-1),row=last?.up
    if(row?.n>1){
      const tags=row.kids.filter(k=>k.tag)
      if(tags[0]?.n)for(let i=tags.indexOf(last)+1;i<tags.length&&!tags[i].n;i++){const s=nameIn(tags[i],true);if(s)return {name:s}}
    }
    // 没有写明哪里是名字：技能块里第一段像名字的短文字，标成推测
    const leaf=n=>{
      if(n.text!==undefined){const s=good(n.text,40);return s&&!notName.test(s)?s:''}
      if(!n.n&&person.test(n.cls))return ''
      for(const k of n.kids){const s=leaf(k);if(s)return s}
      return ''
    }
    for(const c of cards.slice(1,4))if(skillWord.test(c.cls)&&!person.test(c.cls)){const s=leaf(c);if(s)return {name:s,guess:true}}
    return null
  }
  // 返回新的技能、看到的图标数，以及第一个没找到名字的图标（用来记结构）
  function skillIcons(root,html){
    const list=[],stat={icons:0,named:0,lost:null};let left=20000
    const add=(name,ref,more)=>{
      const key=ref+'|'+name
      if(!seenSkills.has(key)&&seenSkills.size<5000){seenSkills.add(key);list.push({name:name.slice(0,80),class_name:ref,...more})}
    }
    const walk=(v,depth)=>{
      if(typeof v==='string'){
        if(!html||v.length<20||v.length>3000000||!/\d_\d/.test(v))return
        if(/^\s*[[{]/.test(v)){const j=toJson(v);if(j)return walk(j,depth+1)}
        if(!/<|%3C/i.test(v))return
        const page=parseHtml(decode(v)),found=page.icons.map(n=>[n,skillName(n)]),uses=new Map()
        for(const [n,s] of found)if(s)uses.set(s.name,(uses.get(s.name)||new Set()).add(n.ref))
        for(const [n,s] of found){
          stat.icons++
          // 同一段文字配上许多不同图标的，是标题或按钮，不是技能名
          if(s&&uses.get(s.name).size<=3){stat.named++;add(s.name,n.ref,{from:'html',...(s.guess?{guess:true}:{})})}
          else stat.lost??=n
        }
        for(const j of page.json)walk(j,depth+1)
        return
      }
      if(!v||typeof v!=='object'||depth>12||--left<0)return
      const raw=v.name??v.ability_name??v['ability-name']??v.action_name,name=typeof raw==='object'?raw?.ja:raw
      const ref=String(v.class_name||v.action_icon||v.class||'').match(icon)?.[1]||[v.icon,v.image,v.img].map(x=>typeof x==='string'&&x.match(iconUrl)?.[1]).find(Boolean)
      if(ref&&typeof name==='string'&&name){stat.icons++;stat.named++;add(name,ref,pick(v,['action_id','icon_type','recast','level']))}
      for(const x of Object.values(v))walk(x,depth+1)
    }
    walk(root,0);return {list,...stat}
  }
  // 没认出来时用来判断该怎么读：只有字段名、标签、类名、属性名和打码后的图片路径，不含文字和编号
  const mask=s=>s.replace(/^\w+:\/\/[^/]*|[?#].*$/g,'').replace(/\d+/g,'N').replace(/[^\w\-./{}$ ]+/g,'').trim()
  function tagShape(tag,attr){
    const out=[tag]
    for(const m of attr.matchAll(/([\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)){
      if(secret.test(m[1].replace(/-/g,'_')))continue
      const v=m[2]??m[3]??m[4]
      out.push(/^(?:class|id|type)$/i.test(m[1])||/\/ability\//.test(v)?m[1]+'='+mask(v.replace(/.*url\(/,'')).slice(0,100):m[1])
    }
    return out.join(' ').slice(0,160)
  }
  function skillShape(root,found){
    const keys=new Set(),html=[new Set(),new Set(),new Set()]
    const walk=(v,path,depth)=>{
      if(typeof v==='string'){
        if(v.length<20||v.length>3000000||!/<|%3C/i.test(v))return
        // 带技能图标的标签排最前，其次是技能名、技能块，最后是其它图标，免得名额被用光
        for(const m of template(decode(v)).matchAll(/<([a-z][\w-]*)([^<>]{0,4000}(?:abilit|skill|ico)[^<>]{0,4000})>/gi)){
          const a=entity(m[2]),rank=/\/ability\/|ico\d*-(?:ability|\d+_|\{)/i.test(a)?0:/abilit|skill/i.test(a)?1:2
          if(html[rank].size<30)html[rank].add(tagShape(m[1].toLowerCase(),a))
        }
        return
      }
      if(!v||typeof v!=='object'||depth>5)return
      for(const [k,x] of Object.entries(v).slice(0,60)){
        if(secret.test(k)||keys.size>=200)continue
        const p=path+(path&&'.')+k.replace(/\d+/g,'N');keys.add(p)
        // 界面文字和道具清单与技能无关，不展开
        if(!/^(?:langMsg|display_list)$/.test(k))walk(x,p,depth+1)
      }
    }
    walk(root,'',0)
    let card=found.lost,size=60
    for(let i=0;i<3&&card?.up?.tag;i++)card=card.up
    const outline=n=>n.text!==undefined?'#':--size<0?'':'<'+tagShape(n.tag,n.attr)+'>'+(n.kids.length?'('+n.kids.map(outline).join('')+')':'')
    return {keys:[...keys],html:html.flatMap(s=>[...s]).slice(0,40),icons:found.icons,named:found.named,...(card?{card:outline(card).slice(0,1500)}:{})}
  }
  const removePrivate=(value,depth=0)=>{
    if(depth>25)return null
    // 战斗文字里也会出现自己的名字（「～は無差別攻撃をした」）；只有一个字的名字容易误伤别的词，只换整串
    if(typeof value==='string')return (!ownName?value:ownName.length>1?value.split(ownName).join('主角'):value===ownName?'主角':value).slice(0,2000)
    if(!value||typeof value!=='object')return value
    if(Array.isArray(value))return value.slice(0,1000).map(v=>removePrivate(v,depth+1))
    const out={}
    for(const [k,v] of Object.entries(value)){
      const owner=k.match(/^personal_(buff|debuff)_user_id$/)
      if(owner){if(v&&ownId())out['personal_'+owner[1]+'_is_mine']=String(v)===ownId();continue}
      if(secret.test(k))continue
      out[k]=removePrivate(v,depth+1)
    }
    return out
  }
  /** 「覚醒 Lv 7」→ 7。要有 Lv 才算；「Lv10で解放」这类条件不算；写了几个不同的就不猜 */
  const awakeText=text=>{const l=new Set([...text.normalize('NFKC').replace(/\s+/g,' ').matchAll(/覚醒[^覚\d]{0,12}?(?:Lv|レベル)[ .:]{0,3}(\d{1,2})(?!\d)(?! ?(?:で|以上|から|まで|に))/gi)].map(m=>+m[1]).filter(x=>x>=1&&x<=10));return l.size===1?[...l][0]:0}
  const emit=detail=>document.dispatchEvent(new CustomEvent(channel,{detail}))
  function receive(ev,xhr,settings,data,source){
    if(stopped)return
    try{
      const u=new URL(settings.url,location.href)
      if(u.origin!==location.origin)return
      let kind
      if(allowed.test(u.pathname))kind=u.pathname.split('/')[3].replace('.json','')
      else if(u.pathname.includes('/party/deck'))kind='deck'
      else if(/\/quest\/content\/supporter(?:_raid)?\//.test(u.pathname))kind='supporter'
      else if(u.pathname.includes('/rest/artifact/list'))kind='artifact'
      else if(/\/(?:party|npc)\/npc\//.test(u.pathname))kind='character'
      else if(/\/weapon\/(?:(?:container_)?list|(?:recycling|decompose)\/list)\//.test(u.pathname))kind='weaponList'
      else if(/\/party\/(?:save_)?calculate_setting/.test(u.pathname))kind='calcSetting'
      else if(u.pathname.includes('/party/job_equipped'))kind='jobEquipped'
      else if(/\/(?:npc)?zenith\/bonus_list(?:\/|$)/.test(u.pathname))kind='zenithBonus'
      else if(/^\/result(?:multi)?\/content\/index\/|\/(?:user_)?battle_?log(?:s|\.json|\/|$)/.test(u.pathname))kind='result'
      else if(secret.test(u.pathname))return
      else kind='page'
      // 职业、技能页的响应可能整个就是一段 HTML
      const skills=kind==='page'&&skillPage.test(u.pathname),text=skills&&typeof data==='string'
      if(!data||typeof data!=='object'&&!text)return
      if(kind==='page'){
        // 角色的 LB 页、觉醒页: 只取名字带 arousal 的数字，等级就在这两页上。数字连同位置一起留，认不准等级时可以事后核对
        if(/\/npczenith\/content\/index\/|\/rest\/npc\/arousal\/npc_arousal\//.test(u.pathname)){
          const found=[];let left=2000
          const look=(v,path,depth)=>{if(!v||typeof v!=='object'||depth>8)return;for(const [k,x] of Object.entries(v)){if(--left<0||found.length>=40)return;const p=path?path+'.'+k:k;if(/user|name/i.test(k))continue;if(/arousal/i.test(p)&&/^(?:\d{1,5}|true|false)$/.test(String(x)))found.push([p.slice(-80),x]);else look(x,p,depth+1)}}
          look(data.option||data,'',0)
          const levels=new Set(found.filter(([p])=>/(?:^|[._])arousal[._]level$/.test(p)&&!/(?:max|open|next|need|require)[^.]*$/.test(p)).map(x=>+x[1]).filter(x=>x>=1&&x<=10))
          let html='';try{html=typeof data.data==='string'?decodeURIComponent(data.data):''}catch{html=String(data.data)}
          html=html.slice(0,5e5)
          const shown=awakeText(html.replace(/<[^<>]*>/g,' ')),tags=[...html.matchAll(/<[a-z]+\s[^<>]*arousal[^<>]*>/gi)].slice(0,10).map(m=>m[0].match(/class="([^"]{1,160})"/)?.[1]).filter(Boolean)
          if(found.length||shown||tags.length)emit(JSON.stringify({kind:'npcArousal',path:u.pathname.replace(/\d+/g,'N'),data:{id:String(data.user_npc_id??u.pathname.match(/(\d+)\/?$/)?.[1]??''),...(levels.size===1?{level:[...levels][0]}:{}),...(shown?{shown}:{}),found,tags}}))
        }
        // 其它页面不录内容，只记一次地址（编号打码），用来判断还缺哪个页面；技能名和图标编号除外
        const seen=u.pathname.replace(/\d+/g,'N').slice(0,120),found=skills?skillIcons(data,!otherPage.test(u.pathname)):null
        if(found?.list.length)emit(JSON.stringify({kind:'skillIcons',path:seen,data:{list:removePrivate(found.list)}}))
        // 有图标没认出名字，或职业、技能页什么都没找到时，附上结构，每种情况一次
        const lost=found&&(found.lost?'lost':!found.named&&jobPage.test(seen)?'none':''),shapeKey=seen+'|'+lost
        const shape=lost&&!shapes.has(shapeKey)&&shapes.size<40
        if(!shape&&otherPaths.has(seen)||otherPaths.size>=200)return
        if(shape)shapes.add(shapeKey)
        otherPaths.add(seen);emit(JSON.stringify({kind,path:seen,data:{fields:text?[]:rest(data,{}),...(shape?{shape:skillShape(data,found)}:{})}}));return
      }
      const own=[...Object.values((kind==='start'?data.player?.param:null)||window.stage?.gGameStatus?.player?.param||{})].find(p=>Number(p?.leader)===1)?.name
      if(own)ownName=String(own)
      let payload
      if(kind==='deck')payload={deck:data.deck}
      else if(kind==='supporter'){const d=data.option?.auto_select?.decks_info;payload={supporter:d?.supporter,group:d?.last_used_group_priority,priority:d?.last_used_deck_priority}}
      else if(kind==='artifact')payload={list:data.list}
      else if(kind==='character')payload={id:data.id,master:data.master,param:data.param,ability:data.ability,artifact:data.artifact,npc_arousal_form:data.npc_arousal_form,has_npcaugment_constant:data.has_npcaugment_constant}
      else if(kind==='weaponList')payload={list:Object.values(data.list||{}).map(w=>({master:pick(w?.master,['id','name','series_id','attribute','kind']),param:pick(w?.param,['id','image_id','level','skill_level','quality','arousal','odiant','augment_image','augment_skill_icon_image','augment_skill_info'])}))}
      else if(kind==='calcSetting')payload=pick(data,['summon_id','image_id'])
      else if(kind==='zenithBonus')payload={npc:u.pathname.includes('/npczenith/'),id:u.pathname.match(/bonus_list\/(\d+)/)?.[1]??null,...pick(data,['bonus_list','current_cost','max_cost'])}
      else if(kind==='jobEquipped')payload={id:data.job?.param?.id,ability:data.job?.ability}
      else if(kind==='special_skill_setting')payload={}
      else if(kind==='result')payload=resultParts(u.pathname.startsWith('/result')?data:{option:{battle_log:data}})
      else if(kind==='get_select_if')payload={select_ability_info:data.select_ability_info}
      else if(kind==='get_hiddenweapon')payload={hiddenweapon_info:data.hiddenweapon_info}
      else if(kind==='start')payload={turn:data.turn,ability:data.ability,player:data.player,boss:data.boss,quest_id:data.quest_id,battle:{count:data.battle?.count,total:data.battle?.total},special_skill_indicate:data.special_skill_indicate??data.status?.special_skill_indicate,scenario:data.scenario,formation:data.status?.formation??data.formation,summon:data.summon,supporter:data.supporter,...pick(data,['special_skill_flag','timer','fellow','limit_number','turn_waiting','group_gauge','unique_gauge','unique_gauge_time_limit','hp_trigger_action_list','turn_trigger_action_list','enemy_passive_effect','field_effect','chain_burst_gauge','hp_gauge_count','battle_auto_type','is_auto_guard','user_full_auto_permit_flag','user_full_auto_quick_summon_setting_flag','shield_id','familiar_id'])}
      else if(kind==='guard_setting')payload={guard_status:data.guard_status}
      else payload={scenario:data.scenario,status:{turn:data.status?.turn,ability:data.status?.ability,player:data.status?.player,formation:data.status?.formation,special_skill_indicate:data.status?.special_skill_indicate,summon:data.status?.summon,supporter:data.status?.supporter,...pick(data.status,['timer','fellow','unique_gauge_time_limit','is_guard_status','available_hp_trigger_action_list','available_turn_trigger_action_list','bossmode','enemy_passive_effect','group_gauge','chain_burst_gauge'])}}
      if(kind==='start')payload.other_fields=rest(data,payload)
      else if(payload.status)payload.status.other_fields=rest(data.status,payload.status)
      let request={}
      try{const p=typeof settings.data==='string'?JSON.parse(settings.data):settings.data;for(const k of ['ability_id','ability_no','pos','position','character_id','character_num','ability_character_num','ability_aim_num','ability_sub_param','summon_id','target','item_id',...(kind==='special_skill_setting'?['value']:kind==='calcSetting'?['group_priority','priority','image_id']:[])])if(p?.[k]!=null)request[k]=p[k]}catch{}
      const packet=JSON.stringify({kind,path:kind==='result'?u.pathname.replace(/\d+/g,'N'):u.pathname,...(source==='page'?{source}:{}),request:removePrivate(request),data:removePrivate(payload),turn:Number(window.stage?.gGameStatus?.turn)||null,battle:Number(window.stage?.pJsnData?.battle?.count)||null,names:Array.from({length:4},(_,i)=>removePrivate(String(window.stage?.gGameStatus?.player?.param?.[i]?.name||'')).slice(0,32))})
      if(packet.length>limit){emit(JSON.stringify({kind,error:'响应超过大小限制，已跳过'}));return}
      if(kind==='deck'&&data.deck)lastDeck=JSON.stringify(data.deck)
      emit(packet)
    }catch(e){emit(JSON.stringify({error:'响应读取失败'}))}
  }
  // 编成页开着却没有新响应时(录制前就打开了，或页面用了已有的数据)，读页面里已经加载好的队伍；只读，不发请求
  function readPage(){
    try{
      if(!/party\/index/.test(location.hash||''))return
      const deck=window.Game?.view?.deck_model?.attributes?.deck
      if(!deck?.pc||deck===pageDeck)return
      pageDeck=deck
      if(JSON.stringify(deck)!==lastDeck)receive(null,null,{url:'/party/deck/'+(Number(deck.priority)||0)},{deck},'page')
    }catch{}
  }
  // 多人本里别人行动时，自己没有响应，但页面里的 Boss 血量和状态会变：每半秒看一眼，变了才记。单人本不记
  let lastBoss=''
  function readBoss(){
    try{
      const game=window.stage?.gGameStatus,setup=window.stage?.pJsnData
      if(!(Number(setup?.limit_number)>1))return
      const boss=Object.values(game?.boss?.param||{}).slice(0,3).map(p=>{
        const ids=k=>Array.isArray(p?.condition?.[k])?p.condition[k].slice(0,200).map(x=>String(typeof x==='object'?x?.status:x)):undefined
        return {hp:Number(p?.hp),hpmax:Number(p?.hpmax),buff:ids('buff'),debuff:ids('debuff')}
      })
      if(!boss.length||!Number.isFinite(boss[0].hp))return
      const now=JSON.stringify(boss)
      if(now===lastBoss)return
      lastBoss=now
      emit(JSON.stringify({kind:'bossLive',data:{boss},turn:Number(game.turn)||null,battle:Number(setup.battle?.count)||null}))
    }catch{}
  }
  const status=value=>{emit(JSON.stringify({kind:'status',status:value}))}
  function install(){
    const jq=window.jQuery||window.$
    if(typeof jq==='function'&&typeof jq(document).ajaxSuccess==='function'){
      clearInterval(timer)
      if(jq===heard)return
      heard?.(document).off('ajaxSuccess',receive)
      jq(document).ajaxSuccess(receive)
      heard=jq
      status('active')
    }else if(++attempts>=600){clearInterval(timer);if(!heard)status('unavailable')}
  }
  // 每个脚本加载完就看一次有没有 jQuery，赶在页面发第一个请求之前登记；轮询只是兜底
  const onScript=ev=>{if(!heard&&ev.target?.localName==='script')install()}
  function stop(){
    stopped=true;clearInterval(timer);clearInterval(pageTimer)
    document.removeEventListener('load',onScript,true)
    document.removeEventListener(stopEvent,stop)
    heard?.(document).off('ajaxSuccess',receive)
  }
  document.addEventListener('load',onScript,true)
  document.addEventListener(stopEvent,stop)
  timer=setInterval(install,50);install()
  readPage()
  // 页面换了一份 jQuery 时跟着换
  pageTimer=setInterval(()=>{readPage();readBoss();if(heard)install()},500)
})()
