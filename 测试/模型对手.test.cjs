'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {once}=require('node:events')
const {randomUUID}=require('node:crypto')
const H=require('../游戏/holdem.js')
const AI=require('../游戏/strategy.js')
const policy=require('../游戏/policy.js')
const decide=require('../游戏/example.js')
const opponents=require('../游戏/opponents.js')
const {createTable}=require('../后端/启动.cjs')
const {createOpponent,opponentMessages}=require('../后端/opponent.cjs')
const {mockServer}=require('./模拟教练.cjs')
const {example}=require('./模拟对手.cjs')

function opening(){
  const g=new H.Game({rng:()=>.31})
  g.act('call')
  return g.view(1)
}
const v=opening(),input=policy.snapshot(v)
function random(seed){
  return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
}

test('无密钥示例策略只看当前对手局面，五位都能独立切换并走完四轮',async t=>{
  const session=opponents.session(''),g=new H.Game({tutorial:false,rng:random(223)})
  const network=t.mock.method(globalThis,'fetch',()=>{throw Error('不应联网')})
  assert.throws(()=>policy.snapshot(new H.Game().view(0)))
  assert.throws(()=>policy.snapshot(g.view(g.actor===1?2:1)))
  for(let i=1;i<6;i++){
    session.select(i,'model')
    assert.equal(session.kind(i),'local')
    session.select(i,'example')
    if(i<5)assert.equal(session.kind(i+1),'local')
  }
  const turns=new Set()
  while(!g.done){
    if(!g.actor){g.act('call');continue}
    const view=g.view(g.actor)
    turns.add([view.id,view.street].join())
    const state=policy.snapshot(view)
    assert.ok(policy.validPosition(state))
    await session.begin(view,()=>{})
    const {move,source}=session.take(view)
    assert.deepEqual(move,policy.action(decide(state),state.legal))
    assert.equal(source,'示例策略')
    assert.ok(opponents.phrase(view.id,move[0]))
    g.act(...move)
  }
  assert.equal(turns.size,20)
  assert.equal(H.chips(g.players),6000)
  assert.equal(session.status.used,0)
  assert.equal(network.mock.callCount(),0)
  assert.deepEqual(decide({legal:{check:false,call:21}}),{move:'fold'})
  assert.deepEqual(decide(input),{move:'call'})
  assert.deepEqual(v.cards,['Ac','3h'])
  assert.deepEqual(v.legal,{due:20,call:20,check:false,full:40,min:40,max:980,canRaise:true})
})

test('五席逐轮交换玩家、其他对手、已弃底牌、烧牌和未来牌，示例策略与模型输入逐字相同',()=>{
  for(let id=1;id<=5;id++){
    const g=new H.Game({tutorial:false,rng:random(id)}),folded=id%5+1
    for(let street=0;street<4;street++){
      while(g.street!==street||g.actor!==id)g.act(g.actor===folded?'fold':'call')
      const view=g.view(id)
      const position=policy.snapshot(view)
      const messages=opponentMessages(position)
      assert.deepEqual(position,{
        id,cards:g.players[id].cards,board:g.board,button:g.button,street,pot:g.pot,target:g.target,
        seats:g.players.map(({bet,paid,stack,fold})=>({bet,paid,stack,fold})),
        legal:{check:view.legal.check,call:view.legal.call,full:view.legal.full,raiseTo:[view.legal.min,view.legal.max]}
      })
      assert.deepEqual(JSON.parse(messages[1].content),position)
      let n=0
      for(const cards of [g.burn,...g.players.filter(p=>p.id!==id).map(p=>p.cards)]){
        for(let j=0;j<cards.length;j++,n++) [cards[j],g.deck[n]]=[g.deck[n],cards[j]]
      }
      g.deck.reverse()
      const extra=g.view(id)
      extra.coach='玩家问答';extra.log=g.log;extra.seats[0].cards=g.players[0].cards
      extra.legal.deck=g.deck
      const after=policy.snapshot(extra)
      assert.deepEqual(after,position)
      assert.deepEqual(opponentMessages(after),messages)
      assert.deepEqual(decide(after),decide(position))
      after.seats[0].stack=-1;after.cards.pop();after.board.push('??')
      assert.deepEqual(g.view(id),view)
      g.act('call')
    }
  }
})

test('行动协议区分过牌和跟注，校验最低加注、封顶、短码全下及额外字段',()=>{
  const {legal}=input
  for(const bad of [null,'call',[],{},['call'],{move:'check'},{move:'allin'},{move:'raise'},
    {move:'fold',to:0},{move:'call',say:'<img>'},{move:'raise',to:40,cards:[]},
    ...[20,39,981,40.1,'45',null,true,Infinity,NaN].map(to=>({move:'raise',to}))]){
    assert.equal(policy.action(bad,legal),null)
  }
  for(const to of [40,260,980])assert.deepEqual(policy.action({move:'raise',to},legal),['raise',to])
  const check={check:true,call:0,raiseTo:null}
  assert.deepEqual(policy.action({move:'check'},check),['check'])
  assert.equal(policy.action({move:'call'},check),null)
  assert.deepEqual(policy.action({move:'fold'},legal),['fold'])
  assert.equal(policy.action({move:'raise',to:980},check),null)
  const short={check:false,call:20,raiseTo:[28,28]}
  assert.equal(policy.action({move:'raise',to:27},short),null)
  assert.deepEqual(policy.action({move:'raise',to:28},short),['raise',28])
})

async function listen(t,server){
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{server.close();server.closeAllConnections()})
  return 'http://127.0.0.1:'+server.address().port
}
async function setup(t,reply=example,options){
  const key=randomUUID(),calls=[]
  const mock=mockServer((data,res,req)=>{
    calls.push({data,auth:req.headers.authorization})
    reply(data,res)
  })
  const url=await listen(t,mock)+'/chat/completions'
  const config={url,model:'demo',key}
  const opponent=createOpponent(config,options)
  const origin=await listen(t,createTable(null,opponent))
  function post(data=input,headers={},path='/api/opponent'){
    return fetch(origin+path,{
      method:'POST',headers:{origin,'content-type':'application/json','x-table-mode':opponent.mode,...headers},
      body:typeof data==='string'?data:JSON.stringify(data)
    })
  }
  return {key,calls,url,origin,post,opponent}
}
function answer(res,content){
  res.end(JSON.stringify({choices:[{message:{content},finish_reason:'stop'}]}))
}

test('本机模拟服务逐席收到准确的 20 个决策，教练入口与模型对手独立，网页不含密钥',async t=>{
  const {key,calls,url,origin,post,opponent}=await setup(t,example,{simulated:true})
  const page=await (await fetch(origin)).text()
  assert.ok(page.includes('<html lang="zh-CN" data-opponent="mock" data-calls-left="30">'))
  for(const text of [key,url,'POKER_API_KEY','Bearer '])assert.ok(!page.includes(text))
  assert.equal((await post(input,{},'/api/coach')).status,503)
  assert.equal(calls.length,0)
  const g=new H.Game({tutorial:false,rng:random(7788)})
  while(!g.done){
    if(!g.actor){g.act('call');continue}
    const position=policy.snapshot(g.view(g.actor))
    const res=await post(position)
    assert.equal(res.status,200)
    const reply=await res.json()
    assert.deepEqual(reply,decide(position))
    const {data,auth}=calls.at(-1)
    assert.ok(auth==='Bearer '+key&&!JSON.stringify(data).includes(key))
    assert.deepEqual(Object.keys(data),['model','messages','max_tokens','stream'])
    assert.equal(data.max_tokens,64)
    assert.equal(data.stream,false)
    assert.deepEqual(data.messages.map(m=>m.role),['system','user'])
    assert.ok(data.messages[0].content.includes(H.NAMES[g.actor]))
    assert.ok(data.messages[0].content.includes(AI.profiles[g.actor].name))
    assert.deepEqual(JSON.parse(data.messages[1].content),position)
    g.act(...policy.action(reply,position.legal))
  }
  assert.equal(calls.length,20)
  assert.equal(opponent.remaining,10)
})

test('未启用、旧模拟页、跨来源、越界输入、教练数据及非法牌码均无法发起模型调用',async t=>{
  assert.equal(createOpponent({url:'https://example.invalid',model:'demo',key:''}),null)
  const local=await listen(t,createTable(()=>{}))
  const disabled=await fetch(local+'/api/opponent',{method:'POST',headers:{origin:local,'content-type':'application/json'}})
  assert.equal(disabled.status,503)
  const {post,calls,opponent}=await setup(t)
  assert.equal((await post(input,{origin:'null'})).status,403)
  assert.equal((await post(input,{'x-table-mode':'mock'})).status,409)
  assert.equal((await post(input,{'content-type':'text/plain'})).status,415)
  assert.equal((await post(' '.repeat(4097))).status,413)
  for(const data of ['{',null,{...input,id:0},{...input,id:2},{...input,id:6},{...input,pot:100},
    {...input,target:0},{...input,street:3},{...input,cards:['Ac','Ac']},{...input,cards:['XX','2s']},
    {...input,board:['Ac','4h','4c']},{...input,log:[]},{...input,sharePercent:40},{...input,answer:'手牌'},
    {...input,seats:input.seats.map(p=>({...p,cards:[]}))},
    ...[{extra:1},{call:21},{check:true},{full:41},{raiseTo:[30,980]},{raiseTo:[40,999]}].map(p=>({...input,legal:{...input.legal,...p}}))]){
    assert.equal((await post(data)).status,400)
  }
  assert.equal(calls.length,0)
  assert.equal(opponent.remaining,30)
})

test('上游非 JSON、越权加注、自由文本、回显、断连和超时只返回错误码，失败计次',async t=>{
  const replies=['不是动作','[]','{"move":"check"}','{"move":"raise","to":39}',
    '{"move":"call","talk":"未公开的牌"}','{"move":"raise","to":"40"}']
  const n=replies.length
  const queue=[...replies.map(text=>res=>answer(res,text)),res=>answer(res,key),
    res=>res.destroy(),res=>res.write('{"choices":'),res=>answer(res,'{"move":"raise","to":40}')]
  const {post,key,opponent}=await setup(t,(_,res)=>queue.shift()(res))
  for(const expected of [...Array(n).fill(422),502,502,504]){
    const res=await post()
    assert.equal(res.status,expected)
    assert.equal(await res.text(),'')
  }
  assert.deepEqual(await (await post()).json(),{move:'raise',to:40})
  assert.equal(opponent.remaining,30-n-4)
})

test('后端跨页面共享次数，在并发发出前扣减，刷新不会恢复',async t=>{
  const {post,calls,origin}=await setup(t,example,{limit:2})
  const responses=await Promise.all(Array.from({length:6},()=>post()))
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,200,429,429,429,429])
  assert.ok((await (await fetch(origin)).text()).includes('data-calls-left="0"'))
  const exhausted=await post()
  assert.equal(exhausted.status,429)
  assert.equal(exhausted.headers.get('X-Calls-Left'),'0')
  assert.equal(calls.length,2)
})

test('每手额度按五席合计，失败也计次，调低后不再发送，换手与服务耗尽分别处理',async t=>{
  const s=opponents.session('mock'),requests=[]
  const g=new H.Game()
  g.act('call')
  t.mock.method(globalThis,'fetch',async(path,opt)=>{
    const state=JSON.parse(opt.body)
    requests.push(state)
    assert.equal(path,'/api/opponent')
    assert.equal(opt.headers['X-Table-Mode'],'mock')
    assert.equal(opt.mode,'same-origin')
    return Response.json(decide(state),{headers:{'X-Calls-Left':String(3-requests.length)}})
  })
  for(let i=1;i<=5;i++)s.select(i,'model')
  for(let n=0;n<3;n++){
    const view=g.view(g.actor)
    if(n===2)s.setLimit(1)
    await s.begin(view,()=>{})
    const result=s.take(view)
    if(n===2)assert.equal(result.reason,'本手次数用完')
    else assert.deepEqual(result,{source:'模拟模型',reason:'',move:['call']})
    g.act(...result.move)
  }
  assert.deepEqual(requests.map(p=>p.id),[1,3])
  assert.equal(s.status.used,2)
  s.newHand()
  assert.equal(s.status.used,0)
  assert.equal(s.kind(1),'model')
  await s.begin(v,()=>{})
  assert.equal(s.take(v).source,'模拟模型')
  s.newHand()
  await s.begin(v,()=>{})
  assert.equal(s.take(v).reason,'服务次数用完')
  assert.equal(requests.length,3)
})

test('网页复核无效动作、超时和断网，按原座位本地接管，一手内不反复调用失败座位',async t=>{
  const s=opponents.session('model')
  s.select(1,'model')
  const queue=[()=>Response.json({move:'raise',to:981}),()=>new Response(null,{status:422}),
    ()=>new Response(null,{status:504}),()=>{throw Error('模拟断网')}]
  const request=t.mock.method(globalThis,'fetch',async()=>queue.shift()())
  const local=t.mock.method(AI,'choose',state=>{assert.deepEqual(state,v);return ['fold']})
  for(const expected of ['模型回复无效','模型回复无效','模型超时','模型不可用']){
    s.newHand()
    await s.begin(v,()=>{})
    assert.deepEqual(s.take(v),{source:'本地',move:['fold'],reason:expected})
    await s.begin(v,()=>{})
    assert.equal(s.take(v).reason,'本手暂停')
    assert.equal(s.status.used,1)
  }
  assert.equal(request.mock.callCount(),4)
  assert.equal(local.mock.callCount(),8)
})

test('等待中切速或打开设置不重复消费，换策略和重开丢弃迟到回复，网页有独立超时',async t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  const pending=[],s=opponents.session('mock')
  t.mock.method(globalThis,'fetch',(_,options)=>new Promise(resolve=>pending.push({resolve,signal:options.signal})))
  let ready=0
  const begin=()=>s.begin(v,()=>ready++)
  s.select(1,'model')
  const first=begin()
  await begin()
  assert.equal(pending.length,1)
  s.select(1,'local')
  assert.equal(pending[0].signal.aborted,true)
  s.select(1,'model')
  const second=begin()
  s.newHand()
  assert.equal(pending[1].signal.aborted,true)
  const last=begin()
  for(const item of pending.slice(0,2))item.resolve(Response.json({move:'raise',to:80}))
  await Promise.all([first,second])
  assert.equal(ready,0)
  t.mock.timers.tick(4000)
  await last
  assert.equal(ready,1)
  assert.equal(pending[2].signal.aborted,true)
  assert.equal(s.take(v).reason,'模拟模型超时')
  assert.equal(s.take(v),null)
})

test('自定义策略即使改写输入也不能扩张合法范围或改动牌桌',async()=>{
  const s=opponents.session('',{decide:state=>{
    state.cards.pop()
    state.seats[0].stack=1
    state.legal.raiseTo[1]=1000
    return {move:'raise',to:1000}
  }})
  s.select(1,'example')
  await s.begin(v,()=>{})
  assert.equal(s.take(v).reason,'示例策略回复无效')
  assert.deepEqual(v,opening())
})

test('无密钥异步策略可直接接入，目标同为 20 时区分翻牌首注和翻牌前加注',async()=>{
  const g=new H.Game({tutorial:false,rng:()=>.45})
  g.act('raise',20)
  const pre=g.view(g.actor)
  const s=opponents.session('',{decide:async(position,signal)=>{
    assert.ok(!signal.aborted)
    assert.equal(position.target,20)
    return {move:'raise',to:position.legal.raiseTo[0]}
  }})
  for(const [view,min] of [[pre,30],[v,40]]){
    const position=policy.snapshot(view)
    assert.ok(policy.validPosition(position))
    assert.equal(position.legal.full,min)
    s.select(view.id,'example')
    await s.begin(view,()=>{})
    assert.deepEqual(s.take(view).move,['raise',min])
  }
  assert.equal(s.status.used,0)
})
