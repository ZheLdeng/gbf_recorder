// 核对 extension/ 里的文件：清单、网页、脚本引用到的都在，也没有多余的
const fs=require('node:fs'),path=require('node:path')
const root=path.join(__dirname,'..','extension'),read=f=>fs.readFileSync(path.join(root,f),'utf8')
const have=fs.readdirSync(root),m=JSON.parse(read('manifest.json'))
const need=new Set(['manifest.json',m.background.service_worker,m.action.default_popup,m.side_panel.default_path,m.options_page,...m.content_scripts.flatMap(c=>c.js)])
for(const f of have.filter(f=>f.endsWith('.html')))for(const x of read(f).matchAll(/(?:src|href)="([^":#]+)"/g))need.add(x[1])
// 后台载入的（importScripts）和注入到页面的（files:[…]）
for(const x of read(m.background.service_worker).matchAll(/(?:importScripts\(|files:\[)([^)\]]*)/g))for(const f of x[1].matchAll(/'([^']+)'/g))need.add(f[1])
const missing=[...need].filter(f=>!have.includes(f)),unused=have.filter(f=>!need.has(f))
if(missing.length||unused.length){console.error('缺少：'+(missing.join('、')||'无')+'　没用到：'+(unused.join('、')||'无'));process.exit(1)}
