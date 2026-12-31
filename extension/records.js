// 记录列表：查看、导出、删除
const $=id=>document.getElementById(id)
const timeOf=session=>new Date(session.id).toLocaleString()
const readRows=async id=>(await transact('parts','getAll',partsOf(id))).flat().sort((a,b)=>a.t-b.t)
function download(session,ext,text,type='text/plain;charset=utf-8'){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([text],{type}));a.download='GBF-'+session.id+'.'+ext;a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
const saveJson=(session,rows)=>download(session,'json',simulatorExport(session,rows),'application/json')
let opened=null
async function open(session){
  const rows=await readRows(session.id)
  opened=session.id
  $('title').textContent=timeOf(session)
  $('report').textContent=battleReport(rows)
  $('saveReport').onclick=()=>download(session,'txt',battleReport(rows))
  $('saveBoss').onclick=()=>download(session,'boss.json',bossExport(session,rows),'application/json')
  $('saveEvidence').onclick=()=>download(session,'evidence.txt',pursuitReport(rows))
  $('detail').hidden=false
  for(const li of $('list').children)li.classList.toggle('open',li.dataset.id===String(opened))
}
async function remove(session){
  if(!confirm('永久删除 '+timeOf(session)+' 的记录？'))return
  await transact('parts','delete',partsOf(session.id))
  await transact('sessions','delete',session.id)
  if(opened===session.id){opened=null;$('detail').hidden=true}
  await showList()
}
function item(session,recording){
  const li=document.createElement('li'),name=document.createElement('b'),state=document.createElement('span')
  li.dataset.id=session.id;li.classList.toggle('open',session.id===opened)
  name.textContent=timeOf(session)
  state.textContent=recording?'正在录制':!session.end?'没有正常结束':Math.max(1,Math.round((session.end-session.start)/60000))+' 分钟'+(session.error?'　'+session.error:'')
  li.append(name,state)
  const button=(text,cls,run)=>{
    const b=document.createElement('button');b.textContent=text;b.className=cls;b.disabled=recording
    b.onclick=()=>run().catch(e=>$('notice').textContent=e.message);li.append(b)
  }
  button('查看','',()=>open(session))
  button('导出给模拟器','main',async()=>saveJson(session,await readRows(session.id)))
  button('删除','delete',()=>remove(session))
  return li
}
async function showList(){
  const sessions=(await transact('sessions','getAll')).reverse(),{recording}=await chrome.storage.session.get('recording')
  $('list').replaceChildren(...sessions.map(s=>item(s,s.id===recording?.id)))
  $('notice').textContent=sessions.length?'数据只存在本机。导出的文件含角色名和配队，分享前请自己看一眼。':'还没有记录。在游戏页点扩展图标，选「开始录制」。'
  return sessions
}
// 切回这个标签页时刷新列表
document.addEventListener('visibilitychange',()=>{if(!document.hidden)showList().catch(e=>$('notice').textContent=e.message)})
showList().then(sessions=>{const s=sessions.find(s=>s.id===Number(location.hash.slice(1)));if(s?.end)return open(s)}).catch(e=>$('notice').textContent=e.message)
