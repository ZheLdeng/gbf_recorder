// 游戏页里的隔离脚本：录制期间收下 response-observer.js 转来的响应，读角色强化页上的文字，每 250 毫秒交给后台一次。
// 只读页面，不点击、不改动。没在录制时什么都不做。
(()=>{
  if(globalThis.__gbfRecorderInstalled)return
  globalThis.__gbfRecorderInstalled=true
  const channel='gbf-recorder-response'
  let close
  function start(until){
    if(close)return
    const control=new AbortController()
    const rows=[]
    let previous='',previousLeader='',previousAwake=''
    const add=data=>rows.push({t:performance.timeOrigin+performance.now(),type:'response',...data})
    document.addEventListener(channel,ev=>{
      try{if(typeof ev.detail==='string'&&ev.detail.length<=1000000)add(JSON.parse(ev.detail))}catch{}
    },{signal:control.signal})
    const unavailable=()=>add({kind:'status',status:'unavailable'})
    chrome.runtime.sendMessage({listen:true}).then(ok=>{
      if(control.signal.aborted)document.dispatchEvent(new Event(channel+'-stop'))
      else if(!ok)unavailable()
    }).catch(()=>{if(!control.signal.aborted)unavailable()})

    const label=e=>e.localName+(e.id?'#'+CSS.escape(e.id):'')+Array.from(e.classList).slice(0,8).map(c=>'.'+CSS.escape(c)).join('')
    // 觉醒 Lv 也写在 LB 页上，没有戒指、耳环的角色也有，所以单独记一行。连类名、data 属性一起留，数字是图片时也认得出来
    const awake=page=>{
      const near=Array.from(page.querySelectorAll('[class*="arousal" i],[id*="arousal" i],[class*="awak" i]')).slice(0,12)
      // 要有 Lv 才算；「Lv10で解放」这类条件不算；写了几个不同的就不猜
      const found=new Set(Array.from((page.textContent||'').normalize('NFKC').replace(/\s+/g,' ').matchAll(/覚醒[^覚\d]{0,12}?(?:Lv|レベル)[ .:]{0,3}(\d{1,2})(?!\d)(?! ?(?:で|以上|から|まで|に))/gi),m=>+m[1]).filter(x=>x>=1&&x<=10))
      if(!near.length&&!found.size)return
      const data={id:page.getAttribute('data-user-npc-id'),...(found.size===1?{shown:[...found][0]}:{}),near:near.map(e=>({selector:label(e).slice(0,160),text:(e.textContent||'').replace(/\s+/g,' ').trim().slice(0,80),...Object.fromEntries(Array.from(e.attributes).filter(a=>/^data-(?!.*(?:user|name))/.test(a.name)&&/^[\w.-]{1,24}$/.test(a.value)).slice(0,6).map(a=>[a.name,a.value])),digits:Array.from(e.querySelectorAll('[class*="num" i],[class*="lv" i],[class*="level" i]')).slice(0,6).map(n=>n.className.toString().slice(0,60))}))}
      const signature=JSON.stringify(data)
      if(signature!==previousAwake){previousAwake=signature;add({kind:'npcArousal',data})}
    }
    // 主角和角色的 LB 页：戒指、耳环只写在页面上，响应里没有。内容变了才记
    const scan=()=>{
      const leaderPage=document.querySelector('.cnt-zenith:not(.npc)')
      if(leaderPage){
        const nodes=Array.from(leaderPage.querySelectorAll('.prt-bonus-detail,[data-skill-id],[data-ability-id]')).slice(0,150)
        const data={entries:nodes.map(e=>({selector:e.className?.toString().slice(0,160)||'',text:(e.textContent||'').trim().slice(0,250),skillId:e.getAttribute('data-skill-id'),abilityId:e.getAttribute('data-ability-id'),level:e.getAttribute('data-level')}))}
        const signature=JSON.stringify(data)
        if(data.entries.length&&signature!==previousLeader){previousLeader=signature;add({kind:'leaderZenith',data})}
      }
      const page=document.querySelector('.cnt-zenith.npc'),list=document.querySelector('#prt-extra-lb-list')
      if(page)awake(page)
      if(!page||!list)return
      const data={characterId:page.getAttribute('data-user-npc-id'),groups:[]}
      for(const title of list.querySelectorAll(':scope > .prt-extra-lb-title')){
        const next=title.nextElementSibling
        if(!next?.matches('.prt-extra-lb-info'))continue
        const bonus=Array.from(next.querySelectorAll(':scope > .prt-bonus-detail:not(.is-master)')).map(e=>({name:e.querySelector('.txt-bonus-name')?.textContent.trim()||'',value:e.querySelector('.txt-current-bonus')?.textContent.trim()||'',icon:e.querySelector('.prt-bonus-icon')?.className||''}))
        if(bonus.length)data.groups.push({type:title.textContent.trim(),bonus})
      }
      const signature=JSON.stringify(data)
      if(data.groups.length&&signature!==previous){previous=signature;add({kind:'zenith',data})}
    }
    const flush=()=>{
      // 扩展更新或重载后，这一份已经联系不上扩展，自己停下
      if(!chrome.runtime?.id)return close?.()
      if(!rows.length)return
      const batch=rows.splice(0)
      // 后台没被唤醒时内容还没交出去，留到下一次
      return chrome.runtime.sendMessage({rows:batch}).catch(e=>{if(/Receiving end/.test(e?.message))rows.unshift(...batch)})
    }
    const timer=setInterval(()=>{
      scan();flush()
      if(close&&Date.now()>until){until=Infinity;chrome.runtime.sendMessage({timeUp:true}).catch(()=>{})}
    },250)
    window.addEventListener('pagehide',()=>close?.(),{signal:control.signal})
    close=()=>{
      document.dispatchEvent(new Event(channel+'-stop'))
      control.abort();clearInterval(timer);close=null
      return flush()
    }
    scan()
  }
  chrome.runtime.onMessage.addListener((m,sender,reply)=>{
    if(typeof m.observe!=='boolean')return
    Promise.resolve(m.observe?start(m.until):close?.()).then(()=>reply(true))
    return true
  })
  const hello=()=>chrome.runtime.sendMessage({hello:true}).then(v=>{if(v?.on)start(v.until)}).catch(()=>{})
  window.addEventListener('pageshow',e=>{if(e.persisted)hello()})
  hello()
})()
