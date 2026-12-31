// 在假页面里跑 response-observer.js：该收的收到，隐私字段去掉，停止后不留东西；数据都是手写的
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path')
let handler;const got=[],timers=[],listening=new Map(),hooks=new Set()
const document={addEventListener(k,f){listening.set(k,f)},removeEventListener(k,f){if(listening.get(k)===f)listening.delete(k)},dispatchEvent(e){if(e.detail)got.push(JSON.parse(e.detail));else listening.get(e.type)?.(e)}}
const jQuery=()=>({ajaxSuccess(f){handler=f;hooks.add(f)},off(k,f){hooks.delete(f)}});jQuery.call=Function.prototype.call
const window={jQuery,stage:{gGameStatus:{turn:3,player:{param:[]}},pJsnData:{battle:{count:1}}}}
const box={window,document,location:{href:'https://game.example/',origin:'https://game.example'},URL,Event:class{constructor(t){this.type=t}},CustomEvent:class{constructor(t,o){this.type=t;this.detail=o?.detail}},setInterval:f=>timers.push(f),clearInterval(n){timers[n-1]=null}}
jQuery.prototype={};vm.createContext(box)
const source=fs.readFileSync(path.join(__dirname,'..','extension','response-observer.js'),'utf8'),names=Object.keys(window)
const start=()=>vm.runInContext(source,box),stop=()=>document.dispatchEvent(new box.Event('gbf-recorder-response-stop'))
// 注入就开始；停止后监听、定时器全拆掉，页面里不留变量，之后的响应不再读
start();assert.deepEqual(got.map(g=>g.status),['active']);assert.equal(hooks.size,1)
stop();got.length=0
assert.equal(hooks.size,0);assert.equal(listening.size,0);assert(timers.every(t=>t===null));assert.deepEqual(Object.keys(window),names)
handler({}, {}, {url:'/party/deck/81'},{deck:{priority:81,pc:{}}});assert.equal(got.length,0)
// 重新开始；没有正常停下又注入一份时，只剩新的那份
start();start();assert.equal(hooks.size,1);assert.equal(timers.filter(Boolean).length,1);got.length=0
// 编成页开着却没有新响应: 读页面里已加载的队伍，同一份不重复
const tick=()=>{got.length=0;timers.at(-1)();return got.map(g=>g.data.deck.priority)}
box.location.hash='#party/index/0/npc/0';window.Game={view:{deck_model:{attributes:{deck:{priority:81,pc:{x:1}}}}}}
assert.deepEqual(tick(),[81]);assert.deepEqual(tick(),[])
box.location.hash='#mypage';window.Game.view.deck_model.attributes.deck={priority:83,pc:{}};assert.deepEqual(tick(),[]);delete window.Game
const send=(url,data,body)=>{got.length=0;handler({}, {}, {url,data:body},data);return got[0]}
const s=send('/rest/multiraid/start.json',{turn:1,nickname:'X',raid_id:9,quest_id:'7',boss:{param:[]},scenario:[{cmd:'super',name:{ja:'開幕'},list:[{damage:[{pos:0,value:5}]}]}],status:{formation:['0','2'],special_skill_indicate:[{interrupt_display_text:['a']}]}})
assert.equal(s.kind,'start');assert.equal(s.data.scenario[0].list[0].damage[0].value,5);assert.deepEqual(s.data.formation,['0','2']);assert.equal(s.data.special_skill_indicate[0].interrupt_display_text[0],'a')
assert(!JSON.stringify(s).includes('nickname')&&!JSON.stringify(s).includes('raid_id'))
assert.deepEqual(send('/quest/content/supporter_raid/1/2',{option:{auto_select:{decks_info:{supporter:{suppoter_nick_name:'X',last_login:'1',summon_id:'5'}}}}}).data.supporter,{summon_id:'5'})
assert.deepEqual(send('/rest/raid/start.json',{turn:1,summon:[{name:'石',recast:'9',is_quick_summon:true}],supporter:{recast:'0'}}).data.summon,[{name:'石',recast:'9',is_quick_summon:true}])
assert.deepEqual(send('/rest/raid/summon_result.json',{scenario:[],status:{summon:[{recast:12}],supporter:{recast:0}}}).data.status.summon,[{recast:12}])
assert.equal(send('/rest/raid/guard_setting.json',{guard_status:{0:{target_num:1,is_guard_status:1}}}).data.guard_status[0].target_num,1)
for(const k of ['temporary_item_result','event_temporary_item_result','user_recovery'])assert.equal(send('/rest/raid/'+k+'.json',{scenario:[],status:{turn:1}}).kind,k)
assert.deepEqual(send('/rest/raid/normal_attack_result.json',{scenario:[],status:{turn:2,formation:['1']}}).data.status.formation,['1'])
assert.equal(send('/rest/raid/chat.json',{x:1}),undefined)
// 自己的昵称换成「主角」，增益归属不留编号，没收下的字段只记名字
window.Game={userId:42}
const named=send('/rest/raid/start.json',{turn:1,timer:60,special_skill_flag:1,extra_thing:{a:1},user_id:42,player:{param:[{name:'角色',leader:0},{name:'真名',leader:1}]},boss:{param:[{condition:{buff:[{status:'1',personal_buff_user_id:'42'},{status:'2',personal_buff_user_id:'7'}]}}]}})
assert.equal(named.data.player.param[1].name,'主角');assert.equal(named.data.player.param[0].name,'角色')
assert.deepEqual(named.data.boss.param[0].condition.buff.map(b=>b.personal_buff_is_mine),[true,false])
assert.equal(named.data.special_skill_flag,1);assert.equal(named.data.timer,60);assert.deepEqual(named.data.other_fields,['extra_thing'])
assert.equal(send('/rest/raid/normal_attack_result.json',{scenario:[{cmd:'message',body:'真名は無差別攻撃をした'}],status:{}}).data.scenario[0].body,'主角は無差別攻撃をした')
assert(!JSON.stringify(named).includes('真名')&&!JSON.stringify(named).includes('user_id'))
assert.equal(send('/rest/multiraid/special_skill_setting.json',{success:true},JSON.stringify({value:1,raid_id:5})).request.value,1)
assert.equal(send('/rest/raid/temporary_item_result.json',{scenario:[],status:{}},'{"item_id":"9"}').request.item_id,'9')
assert.deepEqual(send('/rest/raid/get_select_if.json',{select_ability_info:[{action_id:'3',index:1}]},'{"ability_id":"8"}').data.select_ability_info,[{action_id:'3',index:1}])
const bag=send('/weapon/list/1/0',{list:[{master:{id:'1',name:'剑',series_id:'2'},param:{id:9,level:'150',augment_skill_info:[[{skill_id:5}]],junk:'x'}}]})
assert.equal(bag.kind,'weaponList');assert.deepEqual(bag.data.list[0].param,{id:9,level:'150',augment_skill_info:[[{skill_id:5}]]})
assert.deepEqual(send('/party/calculate_setting/8/1',{summon_id:'5',image_id:'5_04',x:1}).data,{summon_id:'5',image_id:'5_04'})
// 其它页面只记一次打码后的地址
const page=send('/zenith/content/123456',{data:'secret',option:1});assert.equal(page.kind,'page');assert.equal(page.path,'/zenith/content/N');assert.deepEqual(page.data,{fields:['data','option']})
assert.equal(send('/zenith/content/999',{data:'secret'}),undefined)
assert.deepEqual(send('/rest/raid/start.json',{turn:1,hp_trigger_action_list:[{hp:50}],viewer_id:9}).data.hp_trigger_action_list,[{hp:50}])
// 技能选择列表: 只收名字和图标编号，每个一次；没收到时只留结构
const pickSkills=()=>send('/party/content/job/1/2',{data:'x',option:{user_id:3,abilities:{1:[{action_id:1001,name:'子技',class_name:'12_1',icon_type:'1',comment:'说明'},{name:'没有图标'}]},nickname:'真名'}})
const icons=pickSkills();assert.equal(icons.kind,'skillIcons');assert.equal(icons.path,'/party/content/job/N/N')
assert.deepEqual(icons.data.list,[{name:'子技',class_name:'12_1',action_id:1001,icon_type:'1'}]);assert.deepEqual(got.map(g=>g.kind),['skillIcons','page'])
assert.equal(pickSkills(),undefined)
const shape=send('/party/ability_list/5',{data:encodeURIComponent('<div class="btn-x">真名</div><i class="ico70-18_1" data-ability-name="午技" data-user-id="9"></i>'+' '.repeat(200)),option:{user_id:3,mode:7}})
assert.equal(shape,got[0]);assert.equal(shape.kind,'skillIcons');assert.deepEqual(shape.data.list,[{name:'午技',class_name:'18_1',from:'html'}])
// 下面的 HTML 都是合成的，不是真实页面；覆盖几种可能的写法
const enc=html=>({data:encodeURIComponent(html),option:{user_id:3,langMsg:{pop_1:{msg:'x'}}}})
const list=(url,data)=>{send(url,data);return got.find(g=>g.kind==='skillIcons')?.data.list.map(x=>[x.name,x.class_name,...(x.guess?['推测']:[])])}
const img=id=>`<img class="img-ability" src="https://cdn.example/assets/img/sp/ui/icon/ability/m/${id}.png?token=abc">`
// 图片路径 + 名字的类名；职业名、玩家名、说明文字不会被当成技能名
const cards=[['13_3','丑技IV＋'],['14_4','寅技']].map(([id,n])=>`<div class="lis-ability"><div class="prt-user-name">真名</div><div class="txt-job-name">某ジョブ</div><div class="prt-icon">${img(id)}<span>NEW</span></div><div class="prt-info"><div class="txt-ability-name">${n}</div><div class="txt-comment">使用間隔 6ターン。</div></div></div>`).join('\n')
const jobHtml='<!-- x --><style>.a{}</style><div class="prt-user-name">真名</div><div class="prt-ability-contents">'+cards+'</div>'
assert.deepEqual(list('/party/content/job/3/4',enc(jobHtml)),[['丑技IV＋','13_3'],['寅技','14_4']]);assert(!JSON.stringify(got).includes('真名'))
// 再开同一页、换一页、换一种写法都不重复记
assert.equal(list('/party/content/job/3/4',enc(jobHtml)),undefined);assert.equal(list('/party/ability_list/9',{data:jobHtml}),undefined);assert.equal(list('/party/ability_list/9',[{name:'寅技',class_name:'14_4'}]),undefined)
// 整个响应就是 HTML；响应是 JSON 文字；'+' 当空格的编码；个别坏掉的百分号
assert.deepEqual(list('/job/list/1',`<li class="btn-ability"><i class="ico-ability15_3"></i><p class='name'>卯技</p></li><li class=btn-ability><i class=ico70-16_3></i><p class=name>辰&#38463;技 &amp; x</p></li>`),[['卯技','15_3'],['辰阿技 & x','16_3']])
assert.deepEqual(list('/job/list/2',JSON.stringify({list:[{'ability-name':{ja:'巳技'},class:'ico-ability17_3 x'}]})),[['巳技','17_3']])
assert.deepEqual(list('/party/ability_list/1',{data:encodeURIComponent(`<b><i class="ico-ability1_1"></i><u class="ability-name">甲技 一</u></b>`).replace(/%20/g,'+')}),[['甲技 一','1_1']])
assert.deepEqual(list('/party/ability_list/1',{data:encodeURIComponent(`<b><i class="ico-ability1_2"></i><u class="ability-name">乙技</u></b>`)+'100%'}),[['乙技','1_2']])
// 属性、图片说明、没有外层的并排写法、模板脚本里的内容、脚本里的 JSON
assert.deepEqual(list('/party/ability_list/1',enc(`<div data-ability-name="丙技"><div style="background:url(/sp/ui/icon/ability/s/3_1.png)"></div></div><div><img alt="丁技" src="/ui/icon/ability/m/3_2.png"></div>`)),[['丙技','3_1'],['丁技','3_2']])
assert.deepEqual(list('/party/ability_list/1',enc(`<div><i class="ico-ability4_1"></i><p class="txt-name">戊技</p><i class="ico-ability4_2"></i><p class="txt-name">己技</p></div>`)),[['戊技','4_1'],['己技','4_2']])
assert.deepEqual(list('/party/ability_list/1',enc(`<script type="text/template"><div><i class="ico-ability5_1"></i><p class="txt-name">庚技</p></div></script><script>var a={"list":[{"name":"辛技","class_name":"5_2"}]};throw 1</script>`)),[['庚技','5_1'],['辛技','5_2']])
// 没写明哪里是名字: 只在技能块里取，并标成推测；名字在前的并排写法分不清归谁，不猜
assert.deepEqual(list('/party/ability_list/1',enc(`<div class="lis-ability"><i class="ico-ability6_1"></i><p>使用間隔 5ターン</p><p>壬技</p></div>`)),[['壬技','6_1','推测']])
assert.equal(list('/party/ability_list/1',enc(`<div><p class="txt-name">甲</p><i class="ico-ability7_1"></i><p class="txt-name">乙</p><i class="ico-ability7_2"></i></div>`)),undefined)
// 许多图标都配同一段文字: 是按钮或标题，不记
assert.equal(list('/party/ability_list/1',enc([1,2,3,4].map(i=>`<div class="lis-ability"><i class="ico-ability8_${i}"></i><p>ボタン</p></div>`).join(''))),undefined)
// 角色、武器页的 HTML 不读
assert.equal(list('/party/candidate_npc/1',{data:cards.replaceAll('_','0_')}),undefined)
// 没认出来: 留下标签结构，带技能图标的排最前，不含文字、编号、参数；同一种情况只记一次
const lostHtml='<div class="ico-job a"></div>'.repeat(3)+Array.from({length:50},(_,i)=>`<div class="ico-x${'abcdefghij'[i%10]}${'abcde'[i/10|0]}"></div>`).join('')+`<div class="cell" data-user-id="99" title="真名"><div class="pic" data-nickname="真名">${img('9_1')}</div><p>真名</p><p class="t">说明。</p></div><script type="text/template"><img src="<%= Game.imgUri %>/sp/ui/icon/ability/m/<%= d.class_name %>.png"></script>`
const lostRow=send('/job/content/ability/77',enc(lostHtml));assert.equal(lostRow.kind,'page');const lost=lostRow.data.shape
assert.deepEqual([lost.icons,lost.named,lost.keys],[1,0,['data','option','option.langMsg']])
assert.deepEqual(lost.html.slice(0,2),['img class=img-ability src=/assets/img/sp/ui/icon/ability/m/N_N.png','img src={Game.imgUri}/sp/ui/icon/ability/m/{d.class_name}.png'])
assert.equal(lost.card,'<div class=cell title>(<div class=pic>(<img class=img-ability src=/assets/img/sp/ui/icon/ability/m/N_N.png>)<p>(#)<p class=t>(#))')
assert(lost.html.length<=40&&!/真名|99|9_1|token|abc\b|说明|nickname/.test(JSON.stringify(lost)))
assert.equal(send('/job/content/ability/78',enc(lostHtml)),undefined)
// 职业页什么都没有时也留结构；之后打开列表照样能收
const none=send('/job/index/5',enc('<div class="btn-ability-list"></div>'));assert.deepEqual(none.data.shape.html,['div class=btn-ability-list']);assert.equal(none.data.shape.icons,0)
assert.deepEqual(list('/job/index/5',enc('<div><i class="ico-ability10_1"></i><p class="name">癸技</p></div>')),[['癸技','10_1']])
// 大页面、坏掉的 HTML 不卡
for(const html of [cards.repeat(2000),'<div class="ico-ability11_1'.repeat(20000),'<!-- 1_1 '.repeat(20000),'<div class=ico-ability11_1>'.repeat(20000),'<script>1_1'.repeat(20000),'<% ability 1_1'.repeat(20000)]){const t=Date.now();list('/party/ability_list/'+t,{data:html});assert(Date.now()-t<3000,html.slice(0,20)+' 用时 '+(Date.now()-t)+' ms')}
// 角色 LB 页: 觉醒等级取得到，别的内容不留；HTML 是合成的，不是真实页面
const awake=send('/npczenith/content/index/88',{option:{npc:{npc_arousal_level:'9',user_id:3,nickname:'真名'}},data:encodeURIComponent('<div class="btn-arousal tab">覚醒<span>Lv</span><b>9</b></div><p>真名</p>')})
assert.equal(awake.kind,'npcArousal');assert.deepEqual(awake.data,{id:'88',level:9,shown:9,found:[['npc.npc_arousal_level','9']],tags:['btn-arousal tab']});assert.equal(send('/npczenith/content/index/89',{option:{},data:'%'}),undefined)
const awakeOf=(option,html='')=>{got.length=0;send('/npczenith/content/index/90',{option,data:encodeURIComponent(html)});return got.find(g=>g.kind==='npcArousal')?.data}
assert.equal(awakeOf({arousal:{level:7,max_level:10}}).level,7);assert.equal(awakeOf({a:{npc_arousal_level:3},b:{npc_arousal_level:8}}).level,undefined)
assert.equal(awakeOf({},'覚醒Lv10で解放<br>覚醒<i>Lv</i>7').shown,7);assert.equal(awakeOf({},'覚醒 3/20'),undefined);assert.equal(awakeOf({},'覚醒 攻撃 Lv7/10').shown,7);assert.equal(awakeOf({},'覚醒Lv3 覚醒Lv5'),undefined)
{const t=Date.now();awakeOf({},'覚醒'+' '.repeat(50000)+'<b>'.repeat(50000)+'<'.repeat(100000)+'覚醒 '.repeat(50000));assert(Date.now()-t<1500,'觉醒页用时 '+(Date.now()-t))}
{got.length=0;send('/rest/npc/arousal/npc_arousal/12/34',{user_npc_id:56,npc_name:'真名',npc_arousal_level:6,open_arousal_level:10,max_openable_arousal_level:10});const d=got.find(g=>g.kind==='npcArousal').data;assert.equal(d.id,'56');assert.equal(d.level,6);assert(!JSON.stringify(d).includes('真名'))}
const lb=send('/npczenith/bonus_list/77',{bonus_list:[{id:1,level:3}],current_cost:5,max_cost:10,x:1});assert.equal(lb.kind,'zenithBonus');assert.deepEqual(lb.data,{npc:true,id:'77',bonus_list:[{id:1,level:3}],current_cost:5,max_cost:10})
// FA 技能开关、点救援不收，最多记一次地址
for(const p of ['/npc/full_auto_ability_setting','/job/fullautosetting/pc_full_auto_setting','/rest/multiraid/assist_check']){const r=send(p,{success:true},JSON.stringify({ability_id:7,auto_execute_flag:1}));assert(!r||r.kind==='page'&&!r.request?.ability_id&&!JSON.stringify(r).includes('auto_execute_flag'),p+JSON.stringify(r))}
// 结算页: 留字段结构和伤害统计，别的玩家和文字内容不收
const end=send('/resultmulti/content/index/123456',{data:encodeURIComponent('<div class="prt-damage-total">真名 99</div>'),option:{langMsg:Object.fromEntries(Array.from({length:700},(_,i)=>['m'+i,{msg:'x'}])),result_data:{exp:5,title:'真名の戦い',mvp:[{user_name:'别人',point:9}],member_damage:[{user_id:7,damage:3}],damage_log:{0:{name:'真名',attack:10,ability:20}}}}})
assert.deepEqual([end.kind,end.path],['result','/resultmulti/content/index/N']);assert.deepEqual(end.data.kept['result_data.damage_log'],{0:{name:'主角',attack:10,ability:20}})
assert.deepEqual(end.data.html,['prt-damage-total']);assert(end.data.fields.includes('result_data.exp:number')&&!/别人|真名|user_id|langMsg/.test(JSON.stringify(end)))
assert.deepEqual(send('/rest/multiraid/user_battle_log/5',{list:[{pos:1,value:3}]}).data.kept.battle_log,{list:[{pos:1,value:3}]})
// 多人本: 页面里的 Boss 变了才记一次；单人本不记
const live=()=>{got.length=0;timers.at(-1)();return got.filter(g=>g.kind==='bossLive')}
window.stage.gGameStatus.boss={param:[{hp:90,hpmax:100,name:'真名',condition:{buff:[{status:'5',personal_buff_user_id:'7'}],debuff:[]}}]}
assert.deepEqual(live(),[]);window.stage.pJsnData.limit_number='30'
assert.deepEqual(live().map(g=>g.data.boss),[[{hp:90,hpmax:100,buff:['5'],debuff:[]}]]);assert.deepEqual(live(),[])
window.stage.gGameStatus.boss.param[0].hp=80;assert.equal(live()[0].data.boss[0].hp,80)
delete window.stage.gGameStatus.boss;delete window.stage.pJsnData.limit_number;assert.deepEqual(live(),[])
// 请求里的字段原样留下，数字还是数字、字符串还是字符串：模拟器靠 ability_character_num 的类型区分 Full Auto 和手点
for(const [key,value] of [['ability_character_num',2],['ability_character_num','2'],['ability_aim_num',0],['ability_aim_num','0'],['ability_id','55'],['ability_id',55]])
  assert.strictEqual(send('/rest/raid/ability_result.json',{scenario:[],status:{}},JSON.stringify({[key]:value,token:'x'})).request[key],value)
assert.strictEqual(send('/rest/raid/ability_result.json',{scenario:[],status:{}},{ability_character_num:'3'}).request.ability_character_num,'3')
console.log('PASS 响应监听：收录范围、隐私、请求字段类型、停止后拆净')
