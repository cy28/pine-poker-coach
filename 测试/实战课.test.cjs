'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const H=require('../游戏/holdem.js')
const AI=require('../游戏/strategy.js')
const lesson=require('../游戏/lesson.js')
const {study,size,callEV,examples}=require('../游戏/theory.js')

const table=(firstButton=3,match=true)=>new H.Game({firstButton,match,tutorial:false,rng:()=>.4})
const context=(g,level='strong')=>({bb:g.bb,big:g.big,level,
  pending:lesson.turnOrder(g).length-1,preflop:g.roundActions[0]})
function play(g,...moves){
  for(const m of moves)typeof m==='number'?g.act('raise',m):g.act(m)
}
// 给短筹码局设定开手余额，保留已经交出的盲注和全桌筹码总数。
function short(g,id,total,recipient){
  const p=g.players[id],transfer=p.stack+p.bet-total
  p.stack-=transfer
  g.players[recipient].stack+=transfer
}
test('假想对手只用未知牌，展示两对比踢脚牌、公共牌平分以及没有更强牌的情况',()=>{
  assert.equal(examples(['Jh','Kc'],[]),null)
  const cards=['Js','Kc'],board=['6d','6h','5h','Ks','2h']
  const {weaker,stronger}=examples(cards,board)
  assert.match(weaker.text,/踢脚牌.*J 大于 10/)
  assert.match(stronger.text,/踢脚牌.*J 小于 Q/)
  for(const p of [weaker,stronger])assert.equal(new Set([...cards,...board,...p.pair]).size,9)
  const shared=examples(cards,['Ah','Kh','Qh','Jh','Th'])
  assert.ok(shared.tied&&!shared.weaker&&!shared.stronger)
  const nuts=examples(['Ah','Kh'],['Qh','Jh','Th'])
  assert.ok(!nuts.stronger&&!nuts.tied&&nuts.weaker)
})

test('补 41 争 163，只按这次补款试算期望值，平分按实际份额计',()=>{
  const g=table(3,false)
  play(g,'call','fold','fold','call',51,'call')
  const d=study(g.view(0),context(g))
  assert.deepEqual(d.price,{call:41,contest:163,ratio:41/163})
  assert.equal(callEV(d.price,d.price.ratio),0)
  assert.equal(callEV(d.price,.5),40.5)
  assert.equal(callEV(d.price,0),-41)
  assert.equal(callEV(d.price,1),122)
  assert.equal(d.spr,null)
  assert.match(d.prompt,/Daniel 加到 51/)
  assert.match(d.tip,/25.2%/)
})

test('单挑 SPR 用跟齐后较少的余额，河牌和多人局不混用该数字',()=>{
  const g=table(3,false)
  short(g,5,400,2)
  play(g,25,'fold','fold','fold','fold','call',30)
  const d=study(g.view(0),context(g))
  assert.equal(d.price.contest,115)
  assert.equal(d.spr,345/115)
  play(g,'call','call')
  assert.equal(study(g.view(0),context(g)).spr,3)
  play(g,'call','call')
  assert.equal(study(g.view(0),context(g)).spr,null)
  play(g,55,'call')
  assert.ok(g.done)
})

test('顺子同花双听去重，转牌后排除仅由五张公共牌组成的顺子',()=>{
  const g=table(3,false)
  play(g,25,'fold','fold','fold','fold','call','call')
  const flop={...g.view(0),cards:['9h','8h'],board:['7h','6h','Ks']}
  const d=study(flop,context(g))
  assert.match(d.prompt,/47 张未知牌，15 张/)
  assert.match(d.lessonText,/31.9%/)
  play(g,'call','call')
  const turn={...g.view(0),cards:['As','Qd'],board:['7h','6c','5h','4d']}
  assert.equal(study(turn,context(g)).topic,'转牌与极强牌')
  const flush={...turn,cards:['Ah','Qh']}
  assert.match(study(flush,context(g)).prompt,/46 张未知牌，9 张/)
})

test('高牌干燥翻牌只在单挑且翻前有加注时讲范围优势，河牌区分下注和抓诈唬',()=>{
  const g=table(3,false)
  play(g,25,'fold','fold','fold','fold','call','call')
  const v={...g.view(0),cards:['Ah','8h'],board:['As','7d','2c']}
  assert.equal(study(v,context(g)).topic,'范围优势')
  assert.equal(study(v,{...context(g),preflop:[]}).topic,'牌面与下注尺度')
  assert.equal(study({...v,board:['As','7s','2c']},context(g)).topic,'牌面与下注尺度')
  play(g,'call','call','call')
  play(g,50)
  assert.equal(study(g.view(0),context(g)).topic,'河牌抓诈唬')
  const river=table(3,false)
  play(river,25,'fold','fold','fold','fold','call','call','call','call','call','call')
  assert.equal(study(river.view(0),context(river)).topic,'价值下注与两极化')
})

test('只在本人能行动时讲解，练习桌按实际大盲和所选难度复用本地打法',()=>{
  for(const match of [false,true]){
    const g=table(3,match)
    const v={...g.view(0),cards:['As','Ah']}
    for(const level of ['strong','standard']){
      const {move,reference}=study(v,context(g,level))
      assert.deepEqual(move,['raise',level==='strong'?26:30])
      assert.ok(size(v,reference))
    }
    g.act('call')
    assert.equal(study(g.view(0),context(g)),null)
    assert.equal(study(g.view(g.actor),context(g)),null)
    while(!g.done)g.act('fold')
    assert.equal(study(g.view(0),context(g)),null)
  }
})

test('已投 26 遇到再加至 87，区分跟注价、本轮总额、实付和额外加幅',()=>{
  const g=table()
  play(g,26,'call','fold','fold','fold',87)
  const v={...g.view(0),cards:['As','Ah']}
  const {move,price}=study(v,context(g))
  assert.deepEqual(move,['raise',282])
  assert.deepEqual([price.call,price.contest,price.ratio],[61,205,61/205])
  for(const [mode,to,cost,extra] of [['half',190,164,103],['pot',292,266,205]]){
    assert.equal(lesson.potSize(v,mode).to,to)
    const s=size(v,to)
    assert.deepEqual([s.to,s.cost,s.extra,s.base,s.fraction],[to,cost,extra,205,extra/205])
    assert.equal(s.foldRate,cost/(cost+144))
  }
  for(const bad of [147,148.5,2001,NaN])assert.equal(size(v,bad),null)
  assert.equal(size(v,148).cost,122)
})

test('大盲可免费过牌但仍有加注目标，翻牌后同样大小的底池改为从零下注',()=>{
  const g=table(4)
  play(g,'fold','fold','fold','fold','call')
  const bb=g.view(0)
  assert.ok(bb.legal.check)
  assert.equal(study(bb,context(g)).price.call,0)
  assert.equal(size(bb,10),null)
  const raise=size(bb,20)
  assert.deepEqual([raise.to,raise.cost,raise.extra,raise.base],[20,10,10,20])
  play(g,'call','call')
  const flop=g.view(0)
  assert.equal(flop.target,0)
  const half=size(flop,10),pot=size(flop,20)
  assert.deepEqual([half.cost,half.extra,half.fraction,half.foldRate],[10,10,.5,1/3])
  assert.deepEqual([pot.fraction,pot.foldRate],[1,.5])
  // 投 10 赢 20 的纯诈唬门槛是三分之一，对方跟 10 争 40 的门槛是四分之一。
  g.act('raise',10)
  assert.equal(AI.price(g.view(g.actor)).ratio,.25)
})

test('本人筹码只够跟一部分时扣除争不到的筹码，能略超目标时仅允许不足额全下',()=>{
  const g=table(2)
  short(g,0,12,1)
  play(g,120)
  const v=g.view(0),{price,reference}=study(v,context(g))
  assert.deepEqual([price.call,price.contest,price.ratio],[12,39,12/39])
  assert.equal(reference,null)
  assert.equal(size(v,12),null)
  const other=table(2)
  short(other,0,23,1)
  play(other,20)
  const left={...other.view(0),cards:['As','Ac']}
  assert.deepEqual(study(left,context(other)).move,['raise',23])
  assert.equal(size(left,22),null)
  assert.equal(size(left,30),null)
  assert.equal(size(left,23).extra,3)
})

test('他人不足额全下未重开加注权，不能按看似足够的余额推荐再加',()=>{
  const g=table()
  short(g,1,35,2)
  play(g,30,35,'call','fold','fold','fold')
  const v=g.view(0)
  assert.equal(v.legal.call,5)
  assert.ok(v.legal.max>v.legal.full&&!v.legal.canRaise)
  assert.equal(study(v,context(g)).reference,null)
  assert.equal(size(v,v.legal.full),null)
})

test('对手已经全下或无人能跟满时，不给出全桌弃牌的简单回本率',()=>{
  const g=table()
  short(g,1,30,2)
  play(g,'call',30,'call','fold','fold','fold')
  assert.equal(size(g.view(0),50).foldRate,null)
  const heads=table()
  short(heads,5,40,2)
  play(heads,'call','fold','fold','fold','fold',25)
  const v=heads.view(0)
  assert.equal(size(v,40).foldRate,30/70)
  assert.equal(size(v,60).foldRate,null)
})

test('四轮重复查看只用本人底牌和公开局势，不消耗牌局随机数或更改输入',()=>{
  const g=table(3,false),random=Math.random
  g.rng=Math.random=()=>assert.fail('不应消耗发牌、对手或全局随机数')
  try{
    for(let street=0;street<4;street++){
      while(g.street!==street||g.actor!==0)g.act('call')
      const v=g.view(0),ctx=context(g)
      const before=structuredClone({v,ctx})
      const report=study(v,ctx)
      assert.deepEqual(report.move,AI.suggest({...v,bb:g.bb,big:g.big}).move)
      if(report.reference!==null)assert.ok(size(v,report.reference))
      const polluted={...v,deck:g.deck,burn:g.burn,log:'隐藏信息',
        seats:v.seats.map((p,i)=>({...p,cards:g.players[i].cards}))}
      assert.deepEqual(study(polluted,ctx),report)
      assert.deepEqual(study(v,ctx),report)
      assert.deepEqual({v,ctx},before)
      assert.doesNotMatch(JSON.stringify(report),/隐藏信息|undefined|NaN|Infinity/)
    }
  }finally{Math.random=random}
})
