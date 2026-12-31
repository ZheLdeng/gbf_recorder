// 小窗只有两项：开始（或停止）录制、查看记录
const record=document.getElementById('record'),why=document.getElementById('why')
let tab,recording
const say=text=>{why.textContent=text;why.hidden=!text}
async function show(){
  [tab]=await chrome.tabs.query({active:true,currentWindow:true})
  recording=(await chrome.storage.session.get('recording')).recording
  record.textContent=recording?'停止录制':'开始录制'
  record.classList.toggle('on',!!recording)
  record.disabled=!recording&&!isGamePage(tab?.url)
  if(record.disabled)say('当前标签页不是游戏页面，请先切到游戏。')
}
record.onclick=async()=>{
  record.disabled=true
  // 侧边栏只能在点击的当下打开，不能等录制开始之后
  const panel=recording?true:chrome.sidePanel.open({windowId:tab.windowId}).then(()=>true,()=>false)
  const result=await chrome.runtime.sendMessage(recording?{stop:true}:{start:tab.id}).catch(e=>({error:e.message}))
  if(result?.ok&&await panel)return window.close()
  await show()
  say(result?.ok?'已经开始录制，但侧边栏没能打开，可从浏览器的侧边栏菜单打开。':result?.error||'操作没有成功，请重试。')
}
document.getElementById('records').onclick=()=>chrome.runtime.openOptionsPage().then(()=>window.close())
show().catch(e=>say(e.message))
