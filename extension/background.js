// 后台：开始和停止录制，把游戏页交来的内容写进本机数据库。
// 浏览器会随时收起后台、有消息再唤醒，所以「正在录哪一页」存在 chrome.storage.session，不放在变量里。
importScripts('game-page.js','storage.js')
const TIME_LIMIT=60*60*1000
const now=()=>performance.timeOrigin+performance.now()
const current=async()=>(await chrome.storage.session.get('recording')).recording
async function badge(text,title){
  await chrome.action.setBadgeBackgroundColor({color:'#af3449'})
  await chrome.action.setBadgeText({text})
  await chrome.action.setTitle({title})
}

// 写入排队进行，保证先到的先存；停止时排在最后一批之后收尾
let queue=Promise.resolve(),next=null
const inOrder=job=>{const result=queue.then(job);queue=result.catch(()=>{});return result}
async function save(tabId,rows){
  const rec=await current()
  if(rec?.tabId!==tabId)return
  if(next?.id!==rec.id)next={id:rec.id,part:await transact('parts','count',partsOf(rec.id))}
  await transact('parts','put',rows,[rec.id,'events',next.part++])
}

// 开始和停止一个接一个做，不会交叉
let turn=Promise.resolve()
const oneByOne=job=>turn=turn.then(job).catch(e=>({error:e.message}))
const start=tab=>oneByOne(async()=>{
  if(await current())return {error:'已经在录制了'}
  if(!isGamePage(tab?.url))return {error:'请先打开并选中游戏页面'}
  const id=Date.now()
  await transact('sessions','put',{version:chrome.runtime.getManifest().version,mode:'battle',id,start:now(),settings:{}},id)
  const recording={tabId:tab.id,id,until:id+TIME_LIMIT}
  await chrome.storage.session.set({recording})
  try{
    // 安装或更新扩展之前就打开的游戏页里还没有 content.js，补一份；已经有的会自己跳过
    await chrome.scripting.executeScript({target:{tabId:tab.id},files:['content.js']})
    await chrome.tabs.sendMessage(tab.id,{observe:true,until:recording.until})
    await badge('REC','正在录制')
    return {ok:true}
  }catch(e){
    await finish(recording,'没能开始录制：'+e.message)
    return {error:e.message}
  }
})
const stop=error=>oneByOne(async()=>{
  const recording=await current()
  if(recording)await finish(recording,error||'')
  return {ok:true}
})
async function finish(recording,error){
  // 游戏页先交出手上剩下的内容，再收尾
  await chrome.tabs.sendMessage(recording.tabId,{observe:false}).catch(()=>{})
  await inOrder(async()=>{
    const session=await transact('sessions','get',recording.id)
    await transact('sessions','put',{...session,end:now(),error},recording.id)
  }).catch(e=>{error||=e.message})
  await chrome.storage.session.remove('recording')
  await badge(error?'!':'',error||chrome.runtime.getManifest().name)
  await chrome.tabs.create({url:chrome.runtime.getURL('records.html#'+recording.id)})
}

chrome.runtime.onMessage.addListener((m,sender,reply)=>{
  const answer=(promise,failed)=>{promise.then(reply,()=>reply(failed));return true}
  if(sender.url===chrome.runtime.getURL('popup.html')){
    if(m.start)return answer(chrome.tabs.get(m.start).then(start),{error:'无法访问游戏标签页'})
    if(m.stop)return answer(stop())
    return
  }
  const tabId=sender.tab?.id
  if(tabId==null||!isGamePage(sender.url))return
  if(m.hello)return answer(current().then(rec=>({on:rec?.tabId===tabId,until:rec?.until})))
  if(m.timeUp)return answer(current().then(rec=>rec?.tabId===tabId?stop():null))
  if(m.rows)return answer(inOrder(()=>save(tabId,m.rows)).then(()=>true,e=>{stop('保存失败：'+e.message);return false}))
  if(m.listen)return answer(current().then(async rec=>{
    if(rec?.tabId!==tabId)return false
    // 立即注入：默认要等页面加载完，录制中刷新编成页会漏掉队伍
    await chrome.scripting.executeScript({target:{tabId,documentIds:[sender.documentId]},world:'MAIN',injectImmediately:true,files:['response-observer.js']})
    return true
  }),false)
})

// 正在录的标签页离开游戏或被关掉时收尾
const leave=async(id,url)=>{if((await current())?.tabId===id&&!isGamePage(url))await stop()}
chrome.tabs.onUpdated.addListener((id,change,tab)=>{if(change.url||change.status==='loading')leave(id,change.url||tab.url)})
chrome.tabs.onRemoved.addListener(id=>leave(id))
