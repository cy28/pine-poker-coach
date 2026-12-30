'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const R=require('../游戏/replay.js')
const L=require('../游戏/lesson.js')
const V=require('../游戏/potview.js')
const F=require('../游戏/potflight.js')
const fx=require('../游戏/effects.js')

const balances=game=>game.players.map(p=>p.stack)
function verifyPlan(game){
  const pools=V.pools(game)
  const before=structuredClone({players:game.players,result:game.result,pools})
  const steps=F.plan(game,pools)
  assert.deepEqual(steps,F.plan(game,pools))
  assert.deepEqual({players:game.players,result:game.result,pools},before)
  const stack=balances(game).map((n,id)=>n-game.result.wins[id])
  for(const [i,step] of steps.entries()){
    assert.equal(step.amount,step.awards.reduce((sum,a)=>sum+a.n,0))
    assert.deepEqual(step.awards.map(a=>[a.id,a.n]),pools[i].shares)
    for(const a of step.awards){
      assert.equal(stack[a.id],a.before)
      stack[a.id]+=a.n
      assert.equal(stack[a.id],a.after)
    }
  }
  assert.deepEqual(stack,balances(game))
  return steps
}

test('第七课先把主池 90 推给你，再把边池 80 推给 James。重播不写入玩家余额或结算数据',()=>{
  const game=R.frames(L.poolExample).at(-1).table
  assert.deepEqual(verifyPlan(game),[
    {label:'主池',amount:90,awards:[{id:0,n:90,before:0,after:90}]},
    {label:'边池 1',amount:80,awards:[{id:1,n:80,before:0,after:80}]}
  ])
})

test('两次平分和最后的独得按池顺序累加入账，获池者顺序与奇数零头保持不变',()=>{
  const game=R.frames({...L.poolExample,button:3,
    stacks:[30,51,100,100,1000,1000],moves:[30,51,100,'call','fold','fold'],
    cards:['Kc','Kd'],shown:[['As','Ah'],['Qc','Qh'],['Ac','Ad'],null,null]
  }).at(-1).table
  const steps=verifyPlan(game)
  assert.deepEqual(steps.map(p=>p.awards),[
    [{id:1,n:68,before:0,after:68},{id:3,n:67,before:0,after:67}],
    [{id:1,n:32,before:68,after:100},{id:3,n:31,before:67,after:98}],
    [{id:3,n:98,before:98,after:196}]
  ])
})

test('最后一人弃牌立即结算时，行动画面还原全下投入，推池起点已包含退回额',()=>{
  const game=new R.Game({firstButton:3,tutorial:false,rng:()=>.45})
  game.act('raise',1000)
  for(let i=0;i<4;i++)game.act('fold')
  const before=fx.snapshot(game)
  game.act('fold')
  assert.equal(game.done,true)
  const {refund}=fx.cues(before,game,'fold')
  assert.deepEqual(refund,{seat:0,amount:990})
  const action=F.atAction(game,refund)
  assert.equal(action.pot,1015)
  assert.deepEqual(action.players.map(p=>p.paid),[1000,0,0,0,5,10])
  assert.equal(action.players[0].stack,0)
  assert.equal(V.pending(action),990)
  assert.equal(action.players[5].fold,true)
  assert.deepEqual(verifyPlan(game),[
    {label:'主池',amount:25,awards:[{id:0,n:25,before:990,after:1015}]}
  ])
  assert.equal(game.players[0].stack,1015)
})

test('尚未摊牌但刚退回 40 时，停留画面仍显示待跟 40，不提前亮出获池者',()=>{
  const frames=R.frames({...L.poolExample,button:3,stacks:[30,70,110,1000,1000,1000],
    moves:[30,70,110,'fold','fold','fold']})
  const game=frames.find(f=>f.table.runningOut).table
  assert.equal(game.done,false)
  assert.equal(game.players[2].stack,40)
  const action=F.atAction(game,{seat:2,amount:40})
  assert.equal(action.pot,225)
  assert.equal(action.players[2].stack,0)
  assert.equal(action.players[2].paid,110)
  assert.deepEqual(V.view(action),{
    split:true,pending:40,pools:[{label:'主池',amount:105,shares:[]},{label:'边池 1',amount:80,shares:[]}]
  })
  assert.equal(F.atAction(game,null),game)
  assert.equal(game.pot,185)
  assert.equal(game.players[2].stack,40)
  assert.equal(game.players[2].paid,70)
  const settled=frames.at(-1).table
  assert.deepEqual(balances(F.atAction(settled,null)),balances(action))
  assert.deepEqual(verifyPlan(settled).map(p=>p.amount),[105,80])
})

test('六席滑行的起点和终点与传入的实际位置一致，途中坐标连续且有限',()=>{
  const targets=[[39.1,88.5],[9,70],[22,53],[57,47.7],[79,53],[91,70]]
  for(const [id,to] of targets.entries()){
    const from=[42.3+id*3.2,41.2]
    assert.deepEqual(F.path(id,from,to,0),from)
    assert.deepEqual(F.path(id,from,to,1),to)
    let prev=from
    for(let i=1;i<=100;i++){
      const [x,y]=F.path(id,from,to,i/100)
      assert.ok(Number.isFinite(x)&&Number.isFinite(y))
      assert.ok(Math.hypot(x-prev[0],y-prev[1])<2)
      prev=[x,y]
    }
  }
})
