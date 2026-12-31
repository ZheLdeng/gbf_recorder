// 侧边栏每名角色的打勾状态和 Quick 位置；数据都是手写的
const assert=require('node:assert/strict'),{load}=require('./helpers.cjs')
const box=load('party-summary.js','party-view.js')
const marks=(...a)=>JSON.parse(JSON.stringify(box.memberMarks(...a))).map(m=>m.label+(m.text?m.text:'')+':'+m.state).join(' ')
const member={param:{id:9,npc_arousal_form:4}},rings={type:'EXリミットボーナス',bonus:[{name:'攻撃力'}]},ear={type:'エーテリアルプラス',bonus:[{name:'渾身'}]}
assert.equal(marks({param:{id:9}}),'类型:miss 戒指:miss 耳环:miss AF:miss')
assert.equal(marks(member,{artifact:{artifact_id:1}},{groups:[rings,ear]}),'类型连击:ok 戒指:ok 耳环:ok AF:ok')
assert.equal(marks(member,{npc_arousal_form:2,artifact:[]},{groups:[rings]}),'类型攻击:ok 戒指:ok 耳环:none AF:none')
const pc={quick_user_summon_id:'77',summons:{1:{param:{id:76}},2:{param:{id:77}},3:null}}
assert.equal(box.quickSlot(pc),'2');assert.equal(box.quickSlot({...pc,quick_user_summon_id:0}),null);assert.equal(box.quickSlot(undefined),null)
const s={group:8,priority:1,supporter:{summon_id:'5',summon_name:'石'}}
assert.equal(box.friendOf({priority:'81'},s).master.name,'石');assert.equal(box.friendOf({priority:'82'},s),null);assert.equal(box.friendOf(null,null),null)
assert.equal(box.chosenSkill({master:{series_id:'3'},skill2:{name:'乙'},skill3:{name:'丙'}}),'丙');assert.equal(box.chosenSkill({master:{series_id:'27'},skill2:{name:'乙'}}),'乙');assert.equal(box.chosenSkill({master:{series_id:'2'},skill3:{name:'丙'}}),'')
const plug=p=>[...box.augmentTexts(p)]
assert.deepEqual(plug({augment_skill_info:[]}),[]);assert.deepEqual(plug(undefined),[])
assert.deepEqual(plug({augment_skill_info:{0:[{name:'攻击',show_value:'+7%'},{skill_id:3}]},odiant:{is_odiant_weapon:true,exorcision_level:2,max_exorcision_level:5}}),['攻击 +7%','编号 3','禁祸 2/5'])
const kept=box.summarizeParty([{type:'response',kind:'deck',data:{deck:{pc:{familiar_id:8,shield_id:4001,weapons:{}}}}}]).join('\n')
assert(kept.includes('精灵 ウロボロス・ミニステル 编号 8　盾牌 编号 4001'),kept)
console.log('PASS 侧边栏打勾、Quick 召唤、好友召')
