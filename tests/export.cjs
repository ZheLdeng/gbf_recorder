// 锁住「导出给模拟器」的格式；数据都是手写的
const assert=require('node:assert/strict'),{load,plain}=require('./helpers.cjs')
const box=load('party-summary.js','boss-log.js','pursuit-evidence.js','battle-report.js','export.js')
const [session,rows]=[{version:'2.0.0',mode:'battle',id:1,start:1.5,settings:{},end:9.5,error:''},[
  {t:2.5,type:'response',kind:'status',status:'active'},
  {t:3.5,type:'response',kind:'start',path:'/rest/raid/start.json',request:{},data:{turn:1,quest_id:'7',battle:{count:'1',total:'1'},boss:{param:[{name:{ja:'敵'},enemy_id:'1',hp:'100',hpmax:'100'}]},player:{param:[{name:'主角',hp:'50',hpmax:'50'}]},scenario:[]},turn:null,battle:null,names:['主角','','','']},
  {t:4.5,type:'response',kind:'ability_result',path:'/rest/raid/ability_result.json',request:{ability_id:'5',ability_character_num:1},data:{scenario:[{cmd:'super',target:'player',pos:0,name:'技',list:[{damage:[{pos:0,value:10,hp:40}]}]}],status:{turn:1}},turn:1,battle:1,names:['主角','','','']},
  {t:5.5,type:'response',kind:'ability_result',path:'/rest/raid/ability_result.json',request:{ability_id:'5',ability_character_num:'1'},data:{scenario:[],status:{turn:1}},turn:1,battle:1,names:['主角','','','']}]]
const text=box.simulatorExport(session,rows),out=JSON.parse(text)
assert.deepEqual(Object.keys(out),['session','rows','boss'])
// 录到的内容原样写出，不增不减，字段顺序和类型都不变
assert(text.startsWith('{"session":'+JSON.stringify(session)+',"rows":'+JSON.stringify(rows)+',"boss":'))
assert.deepEqual(out.rows.filter(r=>r.kind==='ability_result').map(r=>r.request.ability_character_num),[1,'1'])
assert.deepEqual(Object.keys(out.boss),['schema','battles','moves','statusNames','unknownCommands']);assert.equal(out.boss.schema,1)
const [battle]=out.boss.battles
assert.deepEqual(Object.keys(battle),['questId','wave','partial','bosses','party','actions','omens'])
assert.deepEqual(battle.actions[0].hits[0],{pos:0,index:0,name:'主角',value:10,hpBefore:50,hpLeft:40,hpmax:50,attr:null,critical:false,miss:0,guard:false})
const boss=JSON.parse(box.bossExport(session,rows))
assert.deepEqual(boss,{recorded:1,version:'2.0.0',...plain(out.boss)})
console.log('PASS 导出格式')
