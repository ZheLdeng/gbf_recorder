// 在真的 Chrome 里装上扩展，对着本机的假游戏页走一遍：小窗 → 录制 → 侧边栏 → 停止 → 记录页导出 → 删除。
// 需要 playwright-core（npm install --no-save playwright-core）和本机的 Chrome；用别的 Chromium 时设 CHROME_PATH。
// 只有临时副本把游戏地址改成 127.0.0.1，不访问游戏网站。
const {chromium}=require('playwright-core')
const fs=require('node:fs'),http=require('node:http'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict'),{root}=require('./helpers.cjs')
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'gbf-recorder-')),ext=path.join(tmp,'extension')
fs.cpSync(root,ext,{recursive:true})
const manifest=JSON.parse(fs.readFileSync(path.join(ext,'manifest.json')))
manifest.content_scripts[0].matches=['http://127.0.0.1/*']
fs.writeFileSync(path.join(ext,'manifest.json'),JSON.stringify(manifest))
fs.writeFileSync(path.join(ext,'game-page.js'),"const isGamePage=url=>(url||'').startsWith('http://127.0.0.1:')")

const member={param:{id:9,image_id_3:'3040000100_01',level:'80',has_npcaugment_constant:true,npc_arousal_form:4},master:{id:8,name:'角色甲',type:'5'}}
const answers={
  '/rest/multiraid/start.json':{turn:1,quest_id:'7',user_id:'PRIVATE',battle:{count:1,total:1},boss:{param:[{name:{ja:'敵'},enemy_id:'1',hp:'1000',hpmax:'1000'}]},player:{param:[{name:'ナナシ',leader:1,hp:'100',hpmax:'100'},{name:'角色甲',hp:'100',hpmax:'100'}]},scenario:[]},
  '/rest/multiraid/normal_attack_result.json':{scenario:[{cmd:'attack',from:'player',num:1,damage:[[{value:12345,attack_count:0,concurrent_attack_count:1,pos:0}]]},{cmd:'message',body:'ナナシの攻撃'},{cmd:'super',target:'player',pos:0,name:'敵技',list:[{damage:[{pos:1,value:30,hp:70}]}]}],status:{turn:2},token:'SECRET'},
  '/rest/multiraid/ability_result.json':{scenario:[{cmd:'ability',num:1,name:{ja:'子技'}},{cmd:'damage',to:'boss',list:[{value:9876}]}],status:{turn:2}},
  '/party/deck':{deck:{name:'测试配队',priority:'11',pc:{param:{image:'100001_01'},job:{master:{id:'77',name:'职业甲'},param:{level:50,master_level:2}},weapons:{1:{master:{id:12,name:'武器甲'},param:{image_id:'1040000100'}}},summons:{}},npc:{1:member},token:'SECRET'}},
  '/party/npc/9':{id:9,...member,artifact:{skill1_info:{name:'强化甲'}},user_id:'PRIVATE'}
}
// 只有 ajaxSuccess 和 ajax 的假 jQuery
const fakeJquery=`(()=>{const heard=[];const $=()=>({ajaxSuccess(f){heard.push(f)},off(k,f){const i=heard.indexOf(f);if(i>=0)heard.splice(i,1)}})
$.heard=heard;$.ajax=async s=>{const data=await(await fetch(s.url,{method:s.data?'POST':'GET',body:s.data})).json();for(const f of [...heard])f({},{},s,data)};window.jQuery=window.$=$})()`
const lbPage=`<div class="cnt-zenith npc" data-user-npc-id="9"><p class="txt-arousal">覚醒 Lv7</p><div id="prt-extra-lb-list">${[['EXリミットボーナス','攻撃力','+3000'],['エーテリアルプラス','渾身','+9']].map(([t,n,v])=>`<div class="prt-extra-lb-title">${t}</div><div class="prt-extra-lb-info"><div class="prt-bonus-detail"><span class="txt-bonus-name">${n}</span><span class="txt-current-bonus">${v}</span></div></div>`).join('')}</div></div>`
const asked=[]
const server=http.createServer((req,res)=>{
  asked.push(req.url)
  if(answers[req.url]){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(answers[req.url]))}
  if(req.url==='/jquery.js'){res.setHeader('Content-Type','text/javascript');return res.end(process.env.JQUERY_PATH?fs.readFileSync(process.env.JQUERY_PATH):fakeJquery)}
  res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><title>假游戏页</title><script src="/jquery.js"></script><div id="stage"></div>')
})
const until=async(what,test)=>{for(let i=0;i<80;i++){const v=await test();if(v)return v;await new Promise(r=>setTimeout(r,100))}throw Error('等不到：'+what)}
;(async()=>{
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
  const browser=process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}
  const ctx=await chromium.launchPersistentContext(path.join(tmp,'profile'),{...browser,headless:true,acceptDownloads:true,ignoreDefaultArgs:['--disable-extensions'],args:['--enable-unsafe-extension-debugging','--disable-background-networking']})
  try{
    const images=[],pixel=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+l7b8AAAAASUVORK5CYII=','base64')
    await ctx.route('https://**/*',route=>{images.push(route.request().url());return route.fulfill({contentType:'image/png',body:pixel})})
    const cdp=await ctx.browser().newBrowserCDPSession(),{id}=await cdp.send('Extensions.loadUnpacked',{path:ext}),url=f=>'chrome-extension://'+id+'/'+f
    const sw=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker'),recording=()=>sw.evaluate(async()=>(await chrome.storage.session.get('recording')).recording)
    const game=ctx.pages()[0],home='http://127.0.0.1:'+server.address().port+'/'
    await game.goto(home)
    const html=await game.content(),globals=await game.evaluate(()=>Object.keys(window))
    // 在游戏标签页上点扩展图标，等小窗第一项变成 label，再点它。小窗不算普通页面，要直接用调试协议操作
    const targets=async type=>(await cdp.send('Target.getTargets',{filter:[{type}]})).targetInfos
    const gameTab=(await targets('tab')).find(t=>t.url===home).targetId
    const clickPopup=async label=>{
      await sw.evaluate(async()=>{const [first]=await chrome.tabs.query({index:0});await chrome.tabs.update(first.id,{active:true})});await cdp.send('Extensions.triggerAction',{id,targetId:gameTab})
      const {targetId}=await until('小窗打开',async()=>(await targets('page')).find(t=>t.url===url('popup.html')))
      const {sessionId}=await cdp.send('Target.attachToTarget',{targetId,flatten:false});let n=0
      const run=expression=>new Promise(done=>{
        const mine=++n,hear=e=>{const m=JSON.parse(e.message);if(e.sessionId===sessionId&&m.id===mine){cdp.off('Target.receivedMessageFromTarget',hear);done(m.result?.result?.value)}}
        cdp.on('Target.receivedMessageFromTarget',hear)
        cdp.send('Target.sendMessageToTarget',{sessionId,message:JSON.stringify({id:mine,method:'Runtime.evaluate',params:{expression,userGesture:true}})}).catch(()=>done())
      })
      await until('小窗出现「'+label+'」',()=>run(`!record.disabled&&record.textContent===${JSON.stringify(label)}`))
      assert.equal(await run(`[...document.querySelectorAll('button')].map(b=>b.textContent).join()`),label+',查看记录');assert.equal(await run('why.hidden'),true)
      await run('record.click()')
    }
    // 不是游戏页（这里是小窗自己的标签页）：变灰并说明
    const other=await ctx.newPage();await other.goto(url('popup.html?tab'));await other.waitForSelector('#why:not([hidden])')
    assert.deepEqual(await other.locator('button').allInnerTexts(),['开始录制','查看记录']);assert(await other.locator('#record').isDisabled())
    // 没开始录制时，页面里没有监听
    assert.equal(await game.evaluate(()=>jQuery.heard?.length??0),0)
    await clickPopup('开始录制');const {id:session}=await until('开始录制',recording)
    await until('监听启动',()=>game.evaluate(()=>(jQuery.heard||jQuery._data(document,'events')?.ajaxSuccess)?.length===1))

    const call=(path,data)=>game.evaluate(([url,data])=>jQuery.ajax({url,data,...(data?{type:'POST'}:{}),dataType:'json'}).then(()=>{}),[path,data])
    await call('/party/deck');await call('/party/npc/9')
    // 侧边栏：录到的打勾，没录到的打叉
    const panel=await ctx.newPage();await panel.goto(url('panel.html'))
    await until('侧边栏出现队伍',async()=>(await panel.locator('body').innerText()).includes('Lv50 · ML2'))
    const marks=()=>panel.locator('.member').first().locator('.marks li').evaluateAll(l=>l.map(x=>x.className).join())
    assert.equal(await marks(),'ok,miss,miss,ok')
    await game.evaluate(html=>{document.querySelector('#stage').innerHTML=html},lbPage)
    await until('戒指和耳环打勾',async()=>await marks()==='ok,ok,ok,ok')
    await until('角色图片',()=>images.some(u=>u.endsWith('/npc/raid_normal/3040000100_01.jpg')))
    // 录制中刷新，接着录
    await game.reload();await until('刷新后监听启动',()=>game.evaluate(()=>(jQuery.heard||jQuery._data(document,'events')?.ajaxSuccess)?.length===1))
    await game.evaluate(()=>{window.stage={gGameStatus:{turn:1,player:{param:[{name:'ナナシ',leader:1},{name:'角色甲'}]}},pJsnData:{battle:{count:1}}}})
    await call('/rest/multiraid/start.json');await call('/rest/multiraid/normal_attack_result.json')
    await call('/rest/multiraid/ability_result.json',JSON.stringify({ability_id:'123',ability_character_num:1,token:'SECRET'}))
    await call('/rest/multiraid/ability_result.json',JSON.stringify({ability_id:'123',ability_character_num:'1',token:'SECRET'}))

    // 停止：小窗第一项变成「停止录制」，停下后打开这次的记录
    await other.reload();await other.waitForSelector('#record.on:enabled')
    const opened=ctx.waitForEvent('page');await clickPopup('停止录制')
    const records=await opened;await records.waitForSelector('#detail:not([hidden])')
    assert.equal(records.url(),url('records.html#'+session));assert.equal(await recording(),undefined)
    // 页面恢复原样：监听拆掉，没有多出变量和标签
    assert.equal(await game.evaluate(()=>(jQuery.heard||jQuery._data(document,'events')?.ajaxSuccess||[]).length),0)
    await game.evaluate(()=>{delete window.stage});assert.deepEqual(await game.evaluate(()=>Object.keys(window)),globals);assert.equal(await game.content(),html)

    const save=async button=>{const d=records.waitForEvent('download');await records.click(button);const f=await d;return [f.suggestedFilename(),fs.readFileSync(await f.path(),'utf8')]}
    const [name,text]=await save('#list li button.main'),data=JSON.parse(text)
    assert.equal(name,'GBF-'+session+'.json');assert(!/SECRET|PRIVATE|ナナシ/.test(text))
    assert.deepEqual(Object.keys(data),['session','rows','boss']);assert.equal(data.session.mode,'battle')
    const kinds=k=>data.rows.filter(r=>r.kind===k)
    assert.deepEqual(kinds('ability_result').map(r=>r.request.ability_character_num),[1,'1'])
    assert.equal(kinds('normal_attack_result')[0].data.scenario[1].body,'主角の攻撃')
    assert.deepEqual(kinds('zenith')[0].data.groups.map(g=>g.type),['EXリミットボーナス','エーテリアルプラス']);assert.equal(kinds('npcArousal')[0].data.shown,7)
    assert.equal(data.boss.battles[0].actions[0].name,'敵技')
    const [reportName,report]=await save('#saveReport');assert.equal(reportName,'GBF-'+session+'.txt')
    for(const x of ['测试配队','职业甲','12345','9876','子技','敵技'])assert(report.includes(x),x)
    const [bossName,boss]=await save('#saveBoss');assert.equal(bossName,'GBF-'+session+'.boss.json');assert.deepEqual(JSON.parse(boss).battles,data.boss.battles)
    const [evidenceName,evidence]=await save('#saveEvidence');assert.equal(evidenceName,'GBF-'+session+'.evidence.txt');assert(evidence.includes('concurrent_attack_count'))
    // 关掉游戏标签页时自动收尾
    await clickPopup('开始录制');await until('再次开始录制',recording)
    const again=ctx.waitForEvent('page');await game.close();await again;await until('自动停止',async()=>!await recording())
    // 删除
    await records.reload();assert.equal(await records.locator('#list li').count(),2)
    records.on('dialog',d=>d.accept());await records.locator('#list li button.delete').first().click();await until('删除',async()=>await records.locator('#list li').count()===1)
    await records.locator('#list li button.delete').click();await until('全部删除',async()=>await records.locator('#list li').count()===0)
    assert.equal(await records.evaluate(()=>transact('parts','count')),0)
    // 除了游戏页自己的请求，扩展没有多发一个
    assert.deepEqual([...new Set(asked)].filter(u=>!answers[u]).sort(),['/','/favicon.ico','/jquery.js'].filter(u=>asked.includes(u)))
    assert.deepEqual(Object.keys(answers).map(u=>asked.filter(x=>x===u).length),[1,1,2,1,1])
    console.log('PASS 真浏览器：小窗、录制、侧边栏、停止、导出、删除')
  }finally{await ctx.close()}
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{server.close();fs.rmSync(tmp,{recursive:true,force:true})})
