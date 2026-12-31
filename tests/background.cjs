// 后台的开始、存储顺序、停止、超时、离开游戏页；用假的 chrome 接口和内存里的数据库
const assert=require('node:assert/strict'),{load,plain}=require('./helpers.cjs')
const GAME='https://game.granbluefantasy.jp/',POPUP='chrome-extension://x/popup.html'
const saved={sessions:new Map(),parts:new Map()},session={},log=[],tabs={7:{id:7,url:GAME+'#mypage'},8:{id:8,url:'https://example.com/'}}
let pending=[],failPut=false
const event=()=>{const fns=[];return {addListener:f=>fns.push(f),fns}}
// 每次唤醒后台都是一份全新的环境，只有 session 和数据库留着
function wake(){
  const onMessage=event(),onUpdated=event(),onRemoved=event()
  const chrome={
    storage:{session:{get:async k=>k in session?{[k]:plain(session[k])}:{},set:async o=>{Object.assign(session,plain(o))},remove:async k=>{delete session[k]}}},
    action:{setBadgeBackgroundColor:async()=>{},setBadgeText:async({text})=>log.push('badge '+text),setTitle:async()=>{}},
    runtime:{onMessage,getManifest:()=>({version:'2.0.0',name:'n'}),getURL:p=>'chrome-extension://x/'+p},
    scripting:{executeScript:async o=>log.push('inject '+o.files+(o.world?' '+o.world:''))},
    tabs:{onUpdated,onRemoved,get:async id=>tabs[id],create:async({url})=>log.push('open '+url),
      // 停止时，游戏页把手上剩下的内容交出来再回话
      sendMessage:async(id,m)=>{log.push('observe '+m.observe);if(!m.observe&&pending.length){const rows=pending;pending=[];await message({rows},{tab:tabs[id],url:GAME})}}}}
  const box=load({chrome,performance,importScripts(){},
    partsOf:id=>id,
    transact:async(store,method,...a)=>{
      await new Promise(r=>setTimeout(r,Math.random()*4))
      if(method==='count')return [...saved.parts.keys()].filter(k=>JSON.parse(k)[0]===a[0]).length
      if(method==='get')return saved[store].get(JSON.stringify(a[0]))
      if(failPut&&store==='parts')throw Error('磁盘满')
      saved[store].set(JSON.stringify(a[1]),plain(a[0]))
    }},'game-page.js','background.js')
  const message=(m,sender)=>new Promise(done=>{if(!onMessage.fns[0](m,sender,done))done(undefined)})
  return {box,message:(m,s)=>message(m,s),updated:(id,change,tab)=>onUpdated.fns[0](id,change,tab),removed:id=>onRemoved.fns[0](id)}
}
const popup={url:POPUP},game={tab:tabs[7],url:GAME,documentId:'d'}
const settle=()=>new Promise(r=>setTimeout(r,60))
const stored=id=>[...saved.parts].filter(([k])=>JSON.parse(k)[0]===id).sort((a,b)=>JSON.parse(a[0])[2]-JSON.parse(b[0])[2]).flatMap(([,v])=>v)
;(async()=>{
  let b=wake()
  // 只认小窗发来的开始；不是游戏页不录
  assert.equal(await b.message({start:7},game),undefined);assert.equal(session.recording,undefined)
  assert.match((await b.message({start:8},popup)).error,/游戏页面/);assert.equal(saved.sessions.size,0)
  assert.deepEqual(plain(await b.message({hello:true},game)),{on:false})
  assert.deepEqual(plain(await b.message({start:7},popup)),{ok:true})
  assert.deepEqual(log,['inject content.js','observe true','badge REC'])
  const {id,until}=session.recording;assert.equal(until-id,3600000)
  assert.deepEqual(plain(await b.message({hello:true},game)),{on:true,until})
  assert.deepEqual(plain(await b.message({hello:true},{...game,tab:tabs[8]})),{on:false,until})
  assert.match((await b.message({start:7},popup)).error,/已经在录制/)
  // 只往正在录的标签页注入监听
  log.length=0;assert.equal(await b.message({listen:true},{...game,tab:tabs[8]}),false);assert.deepEqual(log,[])
  assert.equal(await b.message({listen:true},game),true);assert.deepEqual(log,['inject response-observer.js MAIN'])
  // 同时到的几批按先后存；后台被收起再唤醒后接着编号；别的标签页的不收
  await Promise.all([1,2,3].map(n=>b.message({rows:[{n}]},game)));b=wake()
  await Promise.all([4,5].map(n=>b.message({rows:[{n}]},game)));await b.message({rows:[{n:99}]},{...game,tab:tabs[8]})
  assert.deepEqual([...saved.parts.keys()].map(k=>JSON.parse(k)),[0,1,2,3,4].map(n=>[id,'events',n]))
  // 停止：最后一批也存下，再收尾
  log.length=0;pending=[{n:6}];assert.deepEqual(plain(await b.message({stop:true},popup)),{ok:true})
  assert.deepEqual(stored(id).map(r=>r.n),[1,2,3,4,5,6]);assert.equal(session.recording,undefined)
  const done=saved.sessions.get(String(id))
  assert.deepEqual(Object.keys(done),['version','mode','id','start','settings','end','error']);assert(done.end>=done.start);assert.equal(done.error,'')
  assert.deepEqual(log,['observe false','badge ','open chrome-extension://x/records.html#'+id])
  await b.message({rows:[{n:7}]},game);assert.equal(stored(id).length,6)
  // 到 60 分钟、离开游戏、关掉标签页都会收尾；在游戏里换页、重新加载不会
  const again=async()=>{await new Promise(r=>setTimeout(r,3));assert((await b.message({start:7},popup)).ok)}
  await again();await b.message({timeUp:true},{...game,tab:tabs[8]});assert(session.recording);await b.message({timeUp:true},game);assert(!session.recording)
  await again();b.updated(7,{url:GAME+'#party'},tabs[7]);b.updated(7,{status:'loading'},tabs[7]);b.updated(8,{url:'https://a.example/'},tabs[8]);b.removed(8);await settle();assert(session.recording)
  b.updated(7,{url:'https://a.example/'},{});await settle();assert(!session.recording)
  await again();b.removed(7);await settle();assert(!session.recording)
  // 刚点开始就关掉标签页，也会收尾；连点两次停止只收一次
  await new Promise(r=>setTimeout(r,3));const starting=b.message({start:7},popup);while(!session.recording)await new Promise(r=>setTimeout(r,0));b.removed(7);await starting;await settle();assert(!session.recording)
  await again();log.length=0;await Promise.all([b.message({stop:true},popup),b.message({stop:true},popup)]);assert.equal(log.filter(x=>x.startsWith('open')).length,1)
  // 存不进去时停下，并记下原因
  await again();const last=session.recording.id;failPut=true;assert.equal(await b.message({rows:[{n:1}]},game),false);await settle()
  assert(!session.recording);assert.equal(saved.sessions.get(String(last)).error,'保存失败：磁盘满');assert(log.includes('badge !'))
  console.log('PASS 后台开始、按序存储、停止和自动收尾')
})().catch(e=>{console.error(e);process.exitCode=1})
