// 侧边栏：每秒看一次新录到的内容，画出队伍，标出还没录到的
const $=id=>document.getElementById(id)
let sessionId,nextPart,stale,deck,supporter,characters,zenith,observing,attacks
function reset(id){sessionId=id;nextPart=0;stale=true;deck=supporter=null;characters=new Map();zenith=new Map();observing=null;attacks=0}
function draw(){
  drawParty($('party'),{deck,supporter,characters,zenith})
  $('hint').textContent=!deck?'打开编成页，队伍会显示在这里；录制前就开着的编成页也会读到。':'✓ 已录到　— 看过页面、没有装备　✗ 还没录到。戒指和耳环要打开角色强化页，AF 要打开角色详情页。'
}
function status(){$('state').textContent='正在录制'+(observing===null?'，等待游戏响应':observing?'':'，监听没有启动，请刷新游戏页后重新录制')+(attacks?' · 战斗已录 '+attacks+' 次攻击':'')}
function take(row){
  if(row.type!=='response')return
  if(row.kind==='status')observing=row.status==='active'
  if(row.kind==='normal_attack_result')attacks++
  const d=row.data
  if(row.kind==='deck'&&d?.deck)deck=d.deck
  else if(row.kind==='supporter'&&d)supporter=d
  else if(row.kind==='character'&&d?.id!=null)characters.set(String(d.id),d)
  else if(row.kind==='zenith'&&d?.characterId!=null)zenith.set(String(d.characterId),d)
  else return
  stale=true
}
async function poll(){
  const {recording}=await chrome.storage.session.get('recording')
  if(recording&&sessionId!==recording.id)reset(recording.id)
  if(recording)for(const rows of await transact('parts','getAll',partsOf(sessionId,nextPart))){nextPart++;rows.forEach(take)}
  // 画到一半出错时下次再画，不会一直停在空白
  if(stale){draw();stale=false}
  if(recording)status()
  else $('state').textContent=sessionId?'录制已结束':'还没有开始录制'
}
let running=false
async function tick(){if(running)return;running=true;try{await poll()}catch(e){$('state').textContent='读取失败 '+e.message}finally{running=false}}
reset(null);tick();setInterval(tick,1000)
