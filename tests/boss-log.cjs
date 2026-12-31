// Boss 行动与受伤的整理；数据都是手写的
const vm=require('node:vm'),assert=require('node:assert/strict'),{load}=require('./helpers.cjs')
const box=load('party-summary.js','boss-log.js','battle-report.js')
const plain=v=>JSON.parse(JSON.stringify(v))
const start={type:'response',kind:'start',turn:1,battle:1,data:{turn:1,quest_id:'700001',battle:{count:'1',total:1},formation:['0','1','2','3'],
  boss:{param:[{name:{ja:'敵'},enemy_id:'1234567',Lv:'250',attr:'6',hp:'1000',hpmax:1000,recastmax:'3'}]},
  player:{param:[{name:'本名',hpmax:'50000'},{name:'甲',hpmax:'40000'},{name:'乙',hpmax:'40000'},{name:'丙',hpmax:'30000'},{name:'控え',hpmax:'20000'}]},
  scenario:[{cmd:'super',target:'player',name:{ja:'開幕'},list:[{damage:[{pos:0,value:5000},{pos:1,value:4000}]}]}],
  special_skill_indicate:[{interrupt_display_text:['10ヒット<br>させる']}]}}
const attack=(turn,scenario,status)=>({type:'response',kind:'normal_attack_result',turn,battle:1,data:{scenario,status}})
const rows=[start,
  {type:'response',kind:'guard_setting',turn:1,battle:1,data:{guard_status:{0:{target_num:3,is_guard_status:1}}}},
  attack(1,[{cmd:'attack',from:'player',num:0,damage:{a:[{value:120,pos:0}]}},{cmd:'boss_gauge',pos:0,hp:800,hpmax:1000},{cmd:'special_skill_interrupt'},{cmd:'wait'},
    {cmd:'condition',to:'player',pos:0,condition:{buff:[{status:'1001'},{status:'1003'}]}},
    {cmd:'super',target:'player',pos:0,name:{ja:'終焉'},list:[{damage:[{pos:0,value:10000},{pos:1,value:8000}]},{damage:[{pos:0,value:10000},{pos:3,value:3000}]}]},
    {cmd:'condition',to:'player',pos:0,condition:{buff:[{status:'1003'}],debuff:[{status:'1019'}]}},
    {cmd:'damage',to:'player',list:[{pos:2,value:7000}]},{cmd:'wait'},{cmd:'damage',to:'player',list:[{pos:0,value:99}]}],
    {turn:2,formation:['0','4','2','3']}),
  {type:'response',kind:'ability_result',turn:2,battle:1,data:{scenario:[{cmd:'ability',num:2,name:{ja:'自傷'}},{cmd:'damage',to:'player',list:[{pos:2,value:500}]}],status:{turn:2}}},
  attack(2,[{cmd:'attack',from:'boss',pos:0,damage:[[{pos:1,value:6000},{pos:1,value:0}],[{pos:3,value:0}]]},{cmd:'mystery'}],{turn:3})]
const log=plain(box.buildBossLog(rows)),b=log.battles[0]
assert.equal(log.battles.length,1);assert.equal(b.questId,'700001');assert.equal(b.bosses[0].enemyId,'1234567')
assert(!JSON.stringify(log).includes('本名'),'导出不应带主角名字')
assert.deepEqual(b.actions.map(a=>[a.kind,a.name,a.total]),[['super','開幕',9000],['super','終焉',38000],['other','来源不明（回合结束、持续伤害等）',99],['self','自傷',500],['attack','普通攻击',6000]])
const end=b.actions[1];assert.equal(end.hpPct,80);assert.equal(end.attribution,'部分按前序动作推测')
assert.deepEqual(end.added,[{to:'player',pos:0,status:'debuff:1019'}]);assert.deepEqual(end.removed,[{to:'player',pos:0,status:'buff:1001'}])
assert.equal(b.omens[0].cancelled,true);assert.equal(b.omens[0].conditions[0],'10ヒット させる')
// 防御中的丙不计入；主角两段合并成一次
const m=log.moves.find(x=>x.move==='終焉');assert.deepEqual([m.uses,m.samples,m.guarded],[1,3,1]);assert.deepEqual(m.damage,{min:7000,median:8000,max:20000});assert.equal(m.pct.max,.4)
// 换位后 1 号位是后补，最大 HP 要跟着换；0 伤不算样本
const n=log.moves.find(x=>x.kind==='attack');assert.equal(b.actions[4].hits[0].name,'控え');assert.equal(n.pct.max,.3);assert.equal(n.samples,1)
assert(!log.moves.some(x=>['self','other'].includes(x.kind)));assert.deepEqual(log.unknownCommands,{mystery:1})
const text=box.battleReport(rows)
for(const x of ['【Boss 行动与我方受伤】','T1 80% 特动 終焉','我方受伤　位置 0','未识别的动作类型：mystery×1','敵　終焉　使用 1 次'])assert(text.includes(x),x)
assert(!text.includes('undefined')&&!text.includes('NaN'),text)
// 没录到开局也能整理
const late=plain(box.buildBossLog(rows.slice(2)));assert.equal(late.battles[0].partial,true);assert.equal(late.battles[0].bosses[0].hpmax,1000)
// Boss 能力（ability 的 to 是 boss）造成的伤害算 Boss 的；带受击时的状态、属性、暴击
const cast=attack(3,[{cmd:'message',data:{player:{0:[{pos:0,text:'防御UP',status:'1003'}]}}},{cmd:'wait'},{cmd:'ability',to:'boss',pos:0,name:'試H4-5/終末の光(ランダム3回攻撃)'},{cmd:'windoweffect'},{cmd:'damage',to:'player',list:[{pos:0,value:1800,color:0,critical:true}]},{cmd:'damage',to:'player',list:[{pos:0,value:1700,color:0}]},{cmd:'wait'},
  {cmd:'super',target:'player',pos:0,name:'三割',list:[{damage:[{pos:0,value:15000,attr:'6'},{pos:1,value:0,miss:4}]}]},{cmd:'ability',to:'player',name:''},{cmd:'damage',to:'player',list:[{pos:0,value:9}]}],{turn:4})
const more=plain(box.buildBossLog([start,...rows.slice(2,3),cast])),light=more.battles[0].actions.find(a=>a.kind==='ability')
assert.equal(light.name,'終末の光');assert.equal(light.rawName,'試H4-5/終末の光(ランダム3回攻撃)');assert.equal(light.total,3500);assert.equal(light.attribution,'响应提供')
assert.deepEqual([light.hits[0].attr,light.hits[0].critical,light.hits[1].critical],[0,true,false]);assert.deepEqual(light.status.player['0'],['buff:1003','debuff:1019'])
assert.equal(more.statusNames['1003'],'防御UP')
assert.equal(more.moves.find(x=>x.move==='三割').hpPercent,30);assert.equal(more.moves.find(x=>x.move==='終末の光').hpPercent,null)
assert.equal(more.battles[0].actions.at(-1).kind,'self')
// 无名的 Boss 能力只在 Boss 行动阶段算 Boss 的；固定值、即死、比例分开
const odd=attack(3,[{cmd:'ability',to:'boss',name:''},{cmd:'damage',to:'player',list:[{pos:1,value:8,hp:39992}]},{cmd:'turn',mode:'boss'},
  {cmd:'super',target:'player',pos:0,name:'固定',list:[{damage:[{pos:0,value:3000,hp:47000},{pos:1,value:3000,hp:36992}]}]},
  {cmd:'super',target:'player',pos:0,name:'即死',list:[{damage:[{pos:1,value:36992,hp:0}]}]},
  {cmd:'wait'},{cmd:'ability',to:'boss',name:''},{cmd:'windoweffect',kind:'ab_all_enemy_77_02'},{cmd:'damage',to:'player',list:[{pos:0,value:1845,hp:45155}]},{cmd:'wait'},{cmd:'ability',to:'boss',name:''},{cmd:'turn_change'}],{turn:4})
const acts=plain(box.buildBossLog([start,odd])).battles[0].actions.slice(1)
assert.deepEqual(acts.map(a=>[a.kind,a.name,a.nature]),[['other','来源不明（回合结束、持续伤害等）',null],['super','固定',{type:'fixed',value:3000}],['super','即死',{type:'kill',value:null}],['ability','无名能力 77_02',null]])
assert.equal(acts[3].hits[0].hpBefore,47000)
// 没有 formation 时，补位后的伤害要算在补上来的人身上
const swap=plain(box.buildBossLog([start,attack(1,[{cmd:'replace',pos:1,npc:'4'},{cmd:'attack',from:'boss',pos:0,damage:[[{pos:1,value:700}]]}],{turn:2})])).battles[0].actions.at(-1)
assert.deepEqual([swap.hits[0].name,swap.hits[0].index,swap.hits[0].hpmax],['控え',4,20000])
// 统计缺少逐段伤害范围时，报告仍应可生成，不能阻断导出。
vm.runInContext(`buildBossLog = () => ({battles: [], unknownCommands: {}, moves: [{boss:'敵', move:'攻撃', uses:1, damage:{min:1,max:1,median:1}, pct:null, hits:{min:1,max:1,median:1}, targets:{min:1,max:1,median:1}, nature:null, perHit:null, samples:1}]})`,box)
assert(box.bossLogReport([]).includes('暂无数据'))
console.log('PASS Boss 行动、我方受伤、防御、按招式汇总')
