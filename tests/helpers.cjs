// 测试共用：在独立环境里载入扩展的脚本
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path')
const root=path.join(__dirname,'..','extension')
function load(...files){
  const box=typeof files[0]==='object'?files.shift():{}
  vm.createContext(box)
  for(const f of files)vm.runInContext(fs.readFileSync(path.join(root,f),'utf8'),box,{filename:f})
  return box
}
// 另一个环境里的对象原型不同，转一次才能用 deepEqual 比较
const plain=v=>JSON.parse(JSON.stringify(v))
module.exports={load,plain,root}
