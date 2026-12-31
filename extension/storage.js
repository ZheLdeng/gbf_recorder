// 本机数据库。sessions：每次录制一条；parts：录到的内容，按 [录制编号, 'events', 序号] 分批存
const database=new Promise((resolve,reject)=>{
  const req=indexedDB.open('gbf-recorder',1)
  req.onupgradeneeded=()=>{for(const k of ['sessions','parts'])req.result.createObjectStore(k)}
  req.onsuccess=()=>resolve(req.result)
  req.onerror=()=>reject(req.error)
})
async function transact(name,method,...args){
  const conn=await database
  return new Promise((resolve,reject)=>{
    const tx=conn.transaction(name,/^(?:get|count)/.test(method)?'readonly':'readwrite')
    const q=tx.objectStore(name)[method](...args)
    tx.oncomplete=()=>resolve(q.result)
    tx.onabort=()=>reject(tx.error)
  })
}
// 一次录制里从第 from 批开始的全部内容
const partsOf=(id,from=0)=>IDBKeyRange.bound([id,'events',from],[id,'events',Infinity])
