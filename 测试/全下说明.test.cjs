'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {Game}=require('../游戏/holdem.js')
const {guide}=require('../游戏/allin.js')

const table=(firstButton=3)=>new Game({tutorial:false,firstButton})
function setStack(g,id,n){
  g.players[1].stack+=g.players[id].stack-n
  g.players[id].stack=n
}
function play(g,...actions){
  for(const a of actions)typeof a==='number'?g.act('raise',a):g.act(a)
}
function read(g){
  const view=g.view(0),copy=structuredClone(view)
  const info=guide(view)
  assert.deepEqual(view,copy)
  assert.ok(info.title&&info.summary&&info.steps.length>=2&&info.steps.length<=3)
  assert.ok(info.steps.every(s=>s.title&&s.text))
  assert.doesNotMatch(JSON.stringify(info),/undefined|null|NaN/)
  return [info.title,info.summary,...info.steps.map(s=>s.text)].join(' ')
}

test('仅在本人可行动时讲解，标准赛全下只用桌上筹码，已投部分与实际再投分开',()=>{
  const g=new Game({match:true,firstButton:3})
  assert.match(read(g),/可以全下加注.*手里全部 1500 枚.*备用/)
  g.act('raise',30)
  assert.equal(guide(g.view(0)),null)
  assert.equal(guide(g.view(g.actor)),null)
  play(g,'fold','fold','fold','fold',50)
  const info=read(g)
  assert.match(info,/已投 30 枚.*全部 1470 枚，共 1500 枚/)
  assert.match(info,/全下 1470.*跟注补 20 枚.*完整加注至少到 70 枚/)
  g.act('raise',1500)
  assert.equal(g.players[0].reserve,750)
  g.act('fold')
  assert.equal(guide(g.view(0)),null)
})

test('没人下注可免费过牌或主动全下，剩余低于首注时解释例外',()=>{
  const g=table(5)
  while(g.street===0)g.act('call')
  assert.match(read(g),/可以全下下注.*免费过牌.*首注至少 10 枚/)
  setStack(g,0,7)
  assert.match(read(g),/全下 7.*凑不到 10.*只有全下/)
  g.act('raise',7)
  assert.equal(g.target,7)
  assert.equal(g.players[0].stack,0)
})

test('不足额全下合法，但此前已跟到旧目标的人不能凭这一笔重新加注',()=>{
  const g=table(2)
  setStack(g,0,35)
  g.act('raise',30)
  assert.match(read(g),/从 30 加到 35，加了 5 枚.*凑不到 50/)
  g.act('raise',35)
  assert.equal(g.minStep,20)
  const h=table()
  setStack(h,2,35)
  play(h,30,'call',35,'fold','fold','fold')
  assert.match(read(h),/不能全下.*只涨了 5 枚.*最小加幅 20 枚.*还剩 965 枚/)
  assert.throws(()=>h.act('raise',1000),/加注金额无效/)
})

test('只剩一个还有余量的人时无需陪对手全下，刚好跟齐用完时则直接全下跟注',()=>{
  const g=table()
  setStack(g,5,20)
  play(g,'call','fold','fold','fold','fold',30)
  assert.match(read(g),/不能全下.*补 20 枚.*都已全下.*还剩 970 枚/)
  const h=table(2)
  setStack(h,0,30)
  play(h,30)
  assert.match(read(h),/跟注就会全下.*跟到 30.*全下 30.*直接跟注/)
  h.act('call')
  assert.equal(h.players[0].stack,0)
})

test('两位对手高于本人全下上限，分别核实主池、边池与最高一层退回',()=>{
  const g=table(1)
  setStack(g,0,50)
  setStack(g,4,80)
  play(g,80,150)
  const info=read(g)
  assert.match(info,/全下跟注.*差 150 枚.*剩下的 50 枚/)
  assert.match(info,/争夺 165 枚.*60 枚.*边池.*70 枚.*退回/)
  play(g,'call','fold','fold','fold')
  assert.deepEqual(g.layers.map(p=>[p.amount,p.eligible.includes(0),p.refund]),
    [[165,true,false],[60,false,false],[70,false,true]])
})

test('换轮后按整手累计投入算可争夺金额，单人多出的筹码退回',()=>{
  const g=table()
  play(g,'call','fold','fold','fold','fold','call')
  setStack(g,0,13)
  g.act('raise',100)
  const info=read(g)
  assert.match(info,/本轮共投 13 枚.*累计投到 23 枚.*争夺 51 枚.*87 枚.*退回/)
  g.act('call')
  assert.deepEqual(g.layers.map(p=>[p.amount,p.refund]),[[51,false],[87,true]])
})

test('筹码最多时按仍在局中对手的余额计算主动全下后至少退回多少',()=>{
  const g=table()
  play(g,'call','fold','fold','fold','fold',30)
  setStack(g,5,80)
  const info=read(g)
  assert.match(info,/就算都跟，至少 890 枚会退回/)
  play(g,1000,'call')
  assert.equal(g.layers.at(-1).amount,890)
  assert.equal(g.layers.at(-1).refund,true)
})

test('大盲不足额时跟注可能超过别人当前投入，扣除无人跟上的部分再算本手可争金额',()=>{
  const g=new Game({match:true,firstButton:2})
  while(!g.done)g.act('fold')
  setStack(g,5,3)
  setStack(g,0,8)
  g.start()
  assert.match(read(g),/差 10 枚.*累计投到 8 枚.*争夺 13 枚.*你出的 5 枚.*3 枚会退给你/)
  play(g,'call','fold','fold','fold','fold')
  assert.deepEqual(g.layers.map(p=>[p.amount,p.refund]),[[9,false],[4,false],[3,true]])
})
