// 增益快照和普攻命中的对照；数据都是手写的
const assert=require('node:assert/strict'),{load,plain}=require('./helpers.cjs')
const context=load('battle-report.js','pursuit-evidence.js')
const hit=(value,ac,cc)=>({value,attack_count:ac,concurrent_attack_count:cc,pos:0,is_random_attack:true,critical:true})
const buffEntry=(status,detail,effect)=>({status,detail,effect})
const start={type:'response',kind:'start',turn:1,battle:1,data:{turn:1,player:{param:[
 {condition:{buff:[{status:'9005_5'},{status:'9001'}]}},
 {condition:{buff:[{status:'9004'}]}},
]},ability:{
 '1':{list:{'1':[{ability_name:{ja:'甲技'},ability_detail:{buff:{0:buffEntry('9001','通常攻撃時に追加ダメージが発生する状態','3ターン')}}}]}},
 '2':{list:{'2':[{'ability-name':{ja:'乙技'},ability_detail:{buff:{
   0:buffEntry('9002','攻撃行動を2回行う状態','2ターン'),
   1:buffEntry('9002','通常攻撃時に追加ダメージが発生する状態','2ターン'),
   2:buffEntry('9002','通常攻撃時に子犬が走る状態','2ターン'),
   3:buffEntry('9004','3回攻撃しやすい状態','3ターン'),
 }}}]}},
 '3':{list:{'1':[{ability_name:'丙技',ability_detail:{buff:{0:buffEntry('9003','攻撃UP/追撃効果','3ターン')}}}]}},
}}}
const firstAttack={type:'response',kind:'normal_attack_result',turn:1,battle:1,data:{status:{turn:2},scenario:[
 {cmd:'attack',from:'player',num:0,pos:0,total_attack_num:2,concurrent_attack_flag:true,damage:[[hit(1000,0,0),hit(700,0,1)]]},
]}}
const buffs={type:'response',kind:'ability_result',turn:1,battle:1,data:{status:{turn:1},scenario:[
 {cmd:'condition',to:'player',pos:0,condition:{buff:[{status:'9001'},{status:'9003'},{status:'9003'},{status:'9003'},{status:'9003'},{status:'9005_5'}]}},
 {cmd:'condition',to:'player',pos:1,condition:{buff:[{status:'9002'},{status:'9002'},{status:'9002'},{status:'9001'},{status:'9003'},{status:'9003'},{status:'9003'},{status:'9003'}]}},
]}}
const secondAttack={type:'response',kind:'normal_attack_result',turn:2,battle:1,data:{status:{turn:3},scenario:[
 {cmd:'condition',to:'boss',pos:0,condition:{debuff:[{status:'9009'}]}},
 {cmd:'attack',from:'player',num:1,pos:1,total_attack_num:3,concurrent_attack_flag:true,damage:{'0':[hit(2000,0,0),hit(800,0,1),hit(800,0,1),hit(500,0,2),hit(500,0,2)],'1':[hit(600,0,0),hit(300,0,1)]}},
 {cmd:'condition',to:'player',pos:1,condition:{buff:[{status:'9002'},{status:'9001'}]}},
 {cmd:'attack',from:'player',num:1,pos:1,total_attack_num:3,concurrent_attack_flag:true,damage:{'2':[hit(2100,0,0),hit(700,0,1)]}},
 {cmd:'condition',to:'player',pos:0,condition:{buff:[]}},
 {cmd:'attack',from:'player',num:0,pos:0,total_attack_num:1,damage:[[hit(900,0,0)]]},
]}}
const rows=[start,firstAttack,buffs,secondAttack]
const before=JSON.stringify(rows),evidence=context.buildPursuitEvidence(rows)
assert.equal(JSON.stringify(rows),before,'raw rows stay untouched')
assert.equal(evidence.attacks.length,4)
const catalog=id=>evidence.catalogs.find(c=>c.status===id)
assert.equal(catalog('9002').entries.length,3)
assert.equal(catalog('9002').entries.filter(e=>e.pursuit).length,1)
assert.equal(catalog('9004').entries.some(e=>e.pursuit),false)
const [first,...rest]=evidence.attacks
assert.equal(first.kind,'normal_attack_result')
assert.equal(first.buffSnapshotId,evidence.snapshots.find(s=>s.source==='start'&&s.pos===0).id)
assert.deepEqual(plain(first.candidateCounts),{9001:1})
assert.equal(evidence.snapshots[first.buffSnapshotId].counts['9005_5'],1)
assert.equal(evidence.snapshots[first.buffSnapshotId].source,'start')
const second=rest[0]
assert.deepEqual(plain(second.candidateCounts),{9002:3,9001:1,9003:4})
assert.equal(evidence.snapshots[second.buffSnapshotId].counts['9002'],3)
assert.equal(second.hits.length,7)
assert.deepEqual(plain(second.hits.map(h=>h.concurrentCount)),[0,1,1,2,2,0,1])
assert.equal(second.hits[0].attackCount,0)
assert.equal(second.totalAttackNum,3)
assert.equal(evidence.snapshots[second.buffSnapshotId].source,'condition')
assert.deepEqual(plain(rest[1].hits.map(h=>h.concurrentCount)),[0,1])
assert.deepEqual(plain(rest[1].candidateCounts),{9002:1,9001:1})
assert.equal(evidence.snapshots[rest[1].buffSnapshotId].counts['9003'],undefined)
assert.equal(rest[2].buffSnapshotId!==first.buffSnapshotId,true)
assert.deepEqual(plain(evidence.snapshots[rest[2].buffSnapshotId].counts),{})
const report=context.pursuitReport(rows)
for(const value of ['角色增益 × 普攻命中证据','追伤候选状态（仅凭技能说明文字，不是归因结论）','9002　技能 乙技','同 ID 说明 1 条追伤文字 / 共 3 条','追伤候选状态的原始计数：9001×1，9002×3，9003×4','concurrent_attack_count 序列：0,1,1,2,2,0,1','尚未证明','重复次数不等于追伤来源数量'])assert(report.includes(value),value)
const noStart=context.pursuitReport(rows.slice(1))
assert(noStart.includes('未捕获 start 技能定义'))
assert(noStart.includes('未捕获当时状态快照'))
console.log('PASS 增益快照与普攻对齐，重复状态不合并')
