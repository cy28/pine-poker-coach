'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {once}=require('node:events')
const {randomUUID}=require('node:crypto')
const H=require('../游戏/holdem.js')
const AI=require('../游戏/strategy.js')
const coach=require('../游戏/coach.js')
const {createModel}=require('../后端/model.cjs')
const {coachMessages}=require('../后端/coach.cjs')
const {createTable}=require('../后端/启动.cjs')
const {mockServer,example}=require('./模拟教练.cjs')

const opening=new H.Game().view(0)
const input=coach.snapshot(opening,.731)
test('标准赛教练区分加到、本次支付、跟注差额和全下，不替玩家出手',()=>{
  const g=new H.Game({match:true,firstButton:3})
  const preview=cards=>coach.demonstrate({...g.view(0),cards})
  assert.equal(coach.demonstrate(opening),null)
  const aa=['As','Ac']
  const start=preview(aa)
  assert.equal(start.label,'加注至 26')
  assert.match(start.detail,/先跟 10，再加 16。.*投 26/)
  assert.equal(preview(['7s','2d']).label,'弃牌')
  assert.equal(g.actor,0)
  assert.equal(g.pot,15)
  g.act('raise',30)
  assert.equal(coach.demonstrate(g.view(0)),null)
  g.act('raise',90)
  while(g.actor!==0)g.act('fold')
  const call=preview(['9s','9c']),raise=preview(aa)
  assert.equal(call.label,'跟注 60')
  assert.match(call.detail,/已投 30，再投 60，共 90/)
  const target=AI.suggest({...g.view(0),cards:aa}).move[1]
  assert.equal(raise.label,'加注至 '+target)
  assert.ok(raise.detail.includes('先跟 60，再加 '+(target-90)+'。这次投 '+(target-30)))
  assert.equal(g.players[0].bet,30)
  const short=coach.demonstrate({...g.view(0),cards:aa,stack:12,
    legal:{...g.legal(),max:42,canRaise:false,call:12}})
  assert.equal(short.label,'跟注 12')
  assert.match(short.detail,/全下 All-in.*再投 12，共 42/)
})

async function listen(t,server){
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{server.close();server.closeAllConnections()})
  return 'http://127.0.0.1:'+server.address().port
}
async function setup(t,reply,timeoutMs){
  const key=randomUUID(),calls=[]
  const mock=mockServer((data,res,req)=>{
    calls.push({data,auth:req.headers.authorization,path:req.url})
    ;(reply||example)(data,res,req)
  })
  const url=await listen(t,mock)+'/chat/completions'
  const complete=createModel({url,model:'demo',key,timeoutMs})
  const origin=await listen(t,createTable(complete))
  return {origin,key,url,calls}
}
function post(origin,data=input,headers={}){
  return fetch(origin+'/api/coach',{
    method:'POST',headers:{origin,'content-type':'application/json',...headers},
    body:typeof data==='string'?data:JSON.stringify(data)
  })
}

test('四轮逐一替换暗牌、弃牌者底牌、烧牌和牌堆，两端发出的内容都不变',()=>{
  const g=new H.Game({tutorial:false,rng:()=>.4})
  for(let street=0;street<4;street++){
    while(g.street!==street||g.actor!==0)g.act(g.actor===1?'fold':'call')
    const v=g.view(0)
    const read=()=>{
      const now=g.view(0)
      now.log=g.log
      now.seats[1].cards=g.players[1].cards
      return coach.snapshot(now,AI.equity(now,320,()=>.3))
    }
    const expected=read(), messages=coachMessages(expected)
    assert.deepEqual(expected,coach.snapshot(v,AI.equity(v,320,()=>.3)))
    assert.deepEqual(JSON.parse(messages[1].content).board,v.board)
    let k=0
    for(const cards of [g.burn,...g.players.slice(1).map(p=>p.cards)]){
      for(let j=0;j<cards.length;j++,k++) [cards[j],g.deck[k]]=[g.deck[k],cards[j]]
    }
    g.deck.reverse()
    assert.deepEqual(read(),expected)
    assert.deepEqual(coachMessages(read()),messages)
    assert.throws(()=>coach.snapshot(g.view(1),.4))
    g.act('call')
    if(!g.done)assert.throws(()=>coach.snapshot(g.view(0),.4))
  }
})

test('无密钥、缺配置或不安全地址均保留本地讲解，网页不提供配置和目录',async t=>{
  const config={url:'http://127.0.0.1:9000/test',model:'demo',key:randomUUID()}
  for(const bad of [{key:''},{model:''},{url:''},{url:'http://example.invalid'},{url:'https://example.invalid/?key=x'}]){
    assert.equal(createModel({...config,...bad}),null)
  }
  const origin=await listen(t,createTable())
  const page=await (await fetch(origin)).text()
  assert.ok(page.startsWith('<!doctype html>')&&page.includes('<html lang="zh-CN">'))
  assert.equal((await post(origin)).status,503)
  for(const file of ['/.env.coach','/后端/启动.cjs','/api/coach','/README.md']){
    assert.equal((await fetch(origin+file)).status,404)
  }
  const local=coach.session(false,()=>{})
  await local.ask(opening,.73)
  assert.match(local.state.answer,/20 枚.*140 枚.*14%/)
})

test('过牌、补差与短码全下的本地解释和模型数据使用相同口径',()=>{
  const g=new H.Game()
  const read=game=>{
    const view=game.view(0)
    const data=JSON.parse(coachMessages(coach.snapshot(view,.5))[1].content)
    return {text:coach.explain(view),data}
  }
  g.act('raise',90)
  g.act('raise',160)
  while(g.actor!==0)g.act('fold')
  const more=read(g)
  assert.match(more.text,/已投的 90 枚，还差 70 枚/)
  assert.equal(more.data.call,70)
  g.act('call')
  const free=read(g)
  assert.match(free.text,/过牌/)
  assert.equal(free.data.check,true)
  const short=new H.Game()
  while(!short.done)short.act('fold')
  short.start()
  short.act('raise',1000)
  while(short.actor!==0)short.act('fold')
  const {text,data:{due,call,contest,raiseTo}}=read(short)
  assert.deepEqual([due,call,contest,raiseTo],[995,975,1970,null])
  assert.match(text,/975 枚.*975 ÷ 1970/)
})

test('从网页到本机模拟模型仅传递允许的公开局势、手牌、计算结果与固定问题',async t=>{
  const {origin,key,url,calls}=await setup(t)
  const page=await (await fetch(origin)).text()
  assert.ok(page.includes('<html lang="zh-CN" data-model-coach>'))
  for(const text of [key,url,'POKER_API_KEY','Bearer '])assert.ok(!page.includes(text))
  assert.equal(calls.length,0)
  const res=await post(origin)
  assert.equal(res.status,200)
  const body=await res.json()
  assert.deepEqual(Object.keys(body),['answer'])
  assert.match(body.answer,/两对.*20 枚.*140 枚.*14%/)
  assert.equal(calls.length,1)
  const [{data,auth,path}]=calls
  assert.ok(auth==='Bearer '+key&&!JSON.stringify(data).includes(key))
  assert.equal(path,'/chat/completions')
  assert.equal(data.model,'demo')
  assert.deepEqual(data.messages.map(m=>m.role),['system','user'])
  assert.match(data.messages[0].content,/为什么/)
  assert.deepEqual(JSON.parse(data.messages[1].content),{
    street:'翻牌圈',button:4,seats:opening.seats,pot:120,target:20,opponents:4,
    cards:['As','Kh'],board:['Ad','Kc','7s'],hand:'两对',detail:'A 和 K',
    stack:980,due:20,call:20,left:960,check:false,raiseTo:[40,980],
    contest:140,breakEvenPercent:14,sharePercent:73
  })
})

test('跨来源、超长、非法牌码、额外字段或自由文本均不触发模型',async t=>{
  const {origin,calls}=await setup(t)
  for(const other of ['null','','http://127.0.0.1:1']){
    assert.equal((await post(origin,input,{origin:other})).status,403)
  }
  assert.equal((await post(origin,input,{'content-type':'text/plain'})).status,415)
  assert.equal((await post(origin,' '.repeat(4097))).status,413)
  for(const data of ['{',null,{...input,deck:[]},{...input,question:'替我加注'},
    {...input,board:['As','2d','3c']},{...input,cards:['As','??']},
    {...input,sharePercent:'hello'},{...input,sharePercent:101},
    {...input,seats:input.seats.map(p=>({...p,cards:[]}))}]){
    assert.equal((await post(origin,data)).status,400)
  }
  assert.equal(calls.length,0)
})

test('上游拒绝、断连、重定向、坏格式、截断及回显凭证都不向页面或日志泄露内容',async t=>{
  const log=[]
  for(const f of ['log','warn','error'])t.mock.method(console,f,(...args)=>log.push(args))
  const replies=[
    res=>res.writeHead(401).end(key),
    res=>res.destroy(),
    res=>res.writeHead(307,{Location:url}).end(),
    res=>res.end('bad json'),res=>res.end(' '.repeat(65537)),
    ...[{},[],{content:'  '},{content:'过'.repeat(601)},{content:'回显',finish:'length'},{echo:true}].map(
      x=>res=>res.end(JSON.stringify({choices:[{message:{content:x.echo?key:x.content},finish_reason:x.finish}]}))
    )
  ]
  const {origin,key,url,calls}=await setup(t,(_,res)=>replies.shift()(res))
  const count=replies.length
  for(let i=0;i<count;i++){
    const res=await post(origin)
    assert.equal(res.status,502)
    assert.equal(await res.text(),'')
  }
  assert.equal(calls.length,count)
  assert.equal(log.length,0)
})

test('收到响应头后正文停滞也能超时，下一次手动请求可以成功',async t=>{
  let first=true
  const {origin,calls}=await setup(t,(data,res)=>{
    if(!first)return example(data,res)
    first=false
    res.write('{"choices":')
  },250)
  assert.equal((await post(origin)).status,504)
  assert.equal((await post(origin)).status,200)
  assert.equal(calls.length,2)
})

test('连续点击不重复请求，换手中止旧请求，迟到的结果不能覆盖新一手',async t=>{
  let resolve
  const pending=new Promise(r=>{resolve=r})
  const requests=[]
  t.mock.method(globalThis,'fetch',async(path,opts)=>{
    requests.push({path,...opts})
    if(requests.length===1)return pending
    if(requests.length===2)return new Response(null,{status:504})
    if(requests.length===3)throw Error('模拟断网')
    return Response.json({answer:'当前回答'})
  })
  const session=coach.session(true,()=>{})
  const old=session.ask(opening,.731)
  await session.ask(opening,.731)
  assert.equal(requests.length,1)
  assert.equal(requests[0].path,'/api/coach')
  assert.deepEqual(JSON.parse(requests[0].body),input)
  session.reset()
  assert.equal(requests[0].signal.aborted,true)
  await session.ask(opening,.731)
  assert.match(session.state.error,/超时/)
  await session.ask(opening,.731)
  assert.match(session.state.error,/不可用/)
  await session.ask(opening,.731)
  resolve(Response.json({answer:'旧回答'}))
  await old
  await session.ask(opening,.731)
  assert.equal(requests.length,4)
  assert.equal(session.state.answer,'当前回答')
})

test('本地服务失去响应时，网页独立停止等待并给出本地解释',async t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  t.mock.method(globalThis,'fetch',(_,opts)=>new Promise((resolve,reject)=>{
    opts.signal.addEventListener('abort',()=>reject(Error('模拟无响应')))
  }))
  const session=coach.session(true,()=>{})
  const pending=session.ask(opening,.731)
  t.mock.timers.tick(10000)
  await pending
  assert.match(session.state.error,/超时/)
  assert.match(session.state.answer,/20 ÷ 140 ≈ 14%/)
})
