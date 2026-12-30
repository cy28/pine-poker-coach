'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const R=require('../游戏/replay.js')
const L=require('../游戏/lesson.js')
const V=require('../游戏/potview.js')

const sums=ps=>ps.map(p=>p.amount)
const frames=data=>R.frames({...L.poolExample,button:3,...data}).map(f=>f.table)
function check(g,amounts,pending=0){
  const view=V.view(g)
  assert.equal(view.split,true)
  assert.deepEqual(sums(view.pools),amounts)
  assert.equal(view.pending,pending)
  assert.equal(amounts.reduce((a,b)=>a+b,0)+pending,g.pot)
  if(!g.done)assert.ok(view.pools.every(p=>!p.shares.length))
  return view.pools
}

test('第七课的全下先显示待跟，有两人投入差额后才形成边池，换轮和回放金额不变',()=>{
  const list=frames(L.poolExample)
  const pre=list.find(g=>g.actor===0)
  assert.equal(V.split(pre),false)
  assert.deepEqual(V.pools(pre),[{label:'主池',amount:15,shares:[]}])
  check(list.find(g=>g.actor===1&&!g.street),[25],20)
  check(list.find(g=>g.actor===2&&!g.street),[70])
  check(list.find(g=>g.street===1&&g.actor===1),[90])
  check(list.find(g=>g.street===1&&g.actor===2),[90],40)
  for(const g of list.filter(g=>g.runningOut)){
    assert.equal(g.layers,undefined)
    check(g,[90,80])
  }
  assert.deepEqual(check(list.at(-1),[90,80]),[
    {label:'主池',amount:90,shares:[[0,90]]},
    {label:'边池 1',amount:80,shares:[[1,80]]}
  ])
})

test('有未行动者时不提前退钱。弃牌的大小盲留在主池，退回的 40 不再分配',()=>{
  const list=frames({stacks:[30,70,110,1000,1000,1000],moves:[30,70,110,'fold','fold','fold']})
  const waiting=list.find(g=>g.actor===3)
  check(waiting,[105,80],40)
  assert.equal(waiting.players[2].stack,0)
  const run=list.find(g=>g.runningOut)
  check(run,[105,80])
  assert.equal(run.players[2].stack,40)
  const g=list.at(-1)
  assert.equal(g.result.refunds[2],40)
  assert.deepEqual(check(g,[105,80]).map(p=>p.shares),[[[0,105]],[[1,80]]])
})

test('两层边池独立推筹码，两个奇数池分别沿用庄位后的零头顺序',()=>{
  const list=frames({
    stacks:[30,51,100,100,1000,1000],moves:[30,51,100,'call','fold','fold'],
    cards:['Kc','Kd'],shown:[['As','Ah'],['Qc','Qh'],['Ac','Ad'],null,null]
  })
  const waiting=list.find(g=>g.actor===4)
  check(waiting,[135,63,98])
  const end=list.at(-1)
  const pools=check(end,[135,63,98])
  assert.deepEqual(pools.map(p=>p.label),['主池','边池 1','边池 2'])
  assert.deepEqual(pools.map(p=>p.shares),[[[1,68],[3,67]],[[1,32],[3,31]],[[3,98]]])
  pools[1].shares[0][1]=0
  assert.equal(end.result.pots[1].shares[0][1],32)
})

test('先跟后弃的投入留在对应边池，只有一人有资格时也照常分给他',()=>{
  const list=frames({stacks:[30,70,200,200,1000,1000],moves:[30,70,110,'call','fold','fold',20,'fold']})
  const before=list.find(g=>g.street===1&&g.actor===3)
  check(before,[135,120,80],20)
  const end=list.at(-1)
  assert.equal(end.result.refunds[2],20)
  assert.deepEqual(check(end,[135,120,80]).at(-1).shares,[[2,80]])
})

test('盲注全下、只剩一人收池、退回后余额为正，也能识别全下。淘汰席位不触发分池',()=>{
  const list=frames({stacks:[1000,1000,1000,1000,1000,10],moves:Array(5).fill('fold'),board:[],
    shown:[null,null,null,null,['Kd','Ks']]})
  check(list.find(g=>g.actor===0),[10],5)
  check(list.at(-2),[10])
  assert.deepEqual(check(list.at(-1),[10])[0].shares,[[5,10]])
  const match=frames({button:0,stacks:[30,70,70,15830,0,0],reserves:[2000,2000,2000,2000,0,0],
    moves:['fold',30,70,'call']})
  assert.equal(V.split(match.find(g=>g.actor===3)),false)
  check(match.at(-1),[90,80])
})

test('实战 200 手每次行动后核对筹码总额，发完牌前和结算后各池均与引擎一致',()=>{
  let state=487
  const rng=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296)
  const game=new R.Game({tutorial:false,rng})
  let multi=0
  for(let hand=0;hand<200;hand++){
    if(hand)game.start()
    while(!game.done){
      const {pools,pending}=V.view(game)
      assert.equal(pools.reduce((sum,p)=>sum+p.amount,pending),game.pot)
      assert.ok(pools.every(p=>!p.shares.length))
      if(game.runningOut){
        assert.equal(V.pending(game),0)
        assert.deepEqual(sums(pools),sums(game.layers.filter(p=>!p.refund)))
        game.dealStreet()
        continue
      }
      const legal=game.legal(),x=rng()
      if(legal.canRaise&&x<.32)game.act('raise',x<.15?legal.max:Math.min(legal.max,legal.min+Math.floor(rng()*33)))
      else game.act(x>.78&&legal.call?'fold':'call')
    }
    const expected=game.result.pots.filter(p=>!p.refund)
    const pools=V.pools(game)
    if(pools.length>1)multi++
    assert.deepEqual(sums(pools),sums(expected))
    assert.deepEqual(pools.map(p=>p.shares),expected.map(p=>p.shares))
    assert.equal(V.pending(game),0)
  }
  assert.ok(multi>20)
})
