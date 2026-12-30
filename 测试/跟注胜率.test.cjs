'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const H=require('../游戏/holdem.js')
const A=require('../游戏/strategy.js')
const T=require('../游戏/theory.js')

const game=()=>new H.Game({firstButton:3,tutorial:false,rng:()=>.4})
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,a+' ≠ '+b)
function priceSpot(){
  const g=game()
  for(const m of ['call','fold','fold','call',51,'call'])typeof m==='number'?g.act('raise',m):g.act(m)
  return {...g.view(0),cards:['Js','Kc']}
}
function river(cards,board,paid){
  const seats=paid.map((n,i)=>({paid:n,bet:i===0?0:Math.max(0,n-50),fold:false,stack:i===0?1000:0}))
  return {id:0,cards,board,opponents:seats.length-1,street:3,paid:paid[0],seats,
    legal:{call:50},pot:paid.reduce((s,n)=>s+n)}
}
test('补 41 争 163，三位对手的独赢和二到四人平分逐项折算，与同样的随机抽样一致',()=>{
  const v=priceSpot(),d=T.study(v,{pending:1}),o=d.odds
  assert.equal(o.exact,false)
  assert.equal(o.opponents,3)
  assert.equal(o.won+o.tied+o.lost,o.count)
  assert.deepEqual(o.splits,[1314,634,43,2,7])
  near(o.share,(634+43/2+2/3+7/4)/2000)
  near(o.share,A.estimate(v,o.count))
  assert.equal(T.pct(o.share),'32.9%')
  assert.equal(T.pct(d.price.ratio),'25.2%')
  assert.match(d.tip,/32.9%.*25.2%/)
  assert.equal(d.share,o.share)
  assert.equal(d.move[0],'fold')
})
test('所有人用公共牌平分，独赢率为零，三人平分的权益为三分之一',()=>{
  const board=['Ah','Kh','Qh','Jh','Th']
  const v=river(['2d','4c'],board,[50,100,100])
  const o=A.odds(v)
  assert.deepEqual([o.won,o.tied,o.lost],[0,2000,0])
  near(o.share,1/3)
  assert.equal(o.pots.length,1)
})
test('单挑河牌逐一比较全部 990 种对手底牌，包含必胜和只能平分两端',()=>{
  const board=['Ah','Kh','Qh','Jh','Th']
  for(const [cards,b,won,tied] of [[['2s','3s'],board,0,990],[['Th','Ah'],['Kh','Qh','Jh','4c','3d'],990,0]]){
    const o=A.odds(river(cards,b,[50,100]))
    assert.equal(o.exact,true)
    assert.deepEqual([o.count,o.won,o.tied,o.lost],[990,won,tied,0])
    assert.equal(o.share,won?1:.5)
  }
  const v=river(['As','Jd'],['Ad','Kc','4d','8h','9c'],[50,100])
  const pool=H.DECK.filter(c=>![...v.cards,...v.board].includes(c))
  const me=H.evaluate([...v.cards,...v.board]).value
  let won=0,tied=0
  for(const a of pool)for(const b of pool)if(a<b){
    const score=H.evaluate([a,b,...v.board]).value
    if(me===score)tied++
    else if(me>score)won++
  }
  const o=A.odds(v)
  assert.deepEqual([o.won,o.tied],[won,tied])
  near(o.share,(won+tied/2)/990)
})
test('主池三人分、边池两人分，以可争金额加权，短码跟注不计争不到的筹码',()=>{
  const v=river(['2s','3s'],['Ah','Kh','Qh','Jh','Th'],[50,20,100])
  const o=A.odds(v)
  assert.deepEqual(o.pots.map(p=>[p.amount,p.opponents]),[[60,2],[160,1]])
  near(o.share,(60/3+160/2)/220)
  const short=river(v.cards,v.board,[50,100,300])
  assert.equal(A.price(short).contest,300)
  near(A.odds(short).share,1/3)
})
test('大盲过牌不显示零回本线，翻牌后重新估算，实际隐藏牌与全局随机源不会参与',()=>{
  const g=new H.Game({firstButton:4,tutorial:false,rng:()=>.4})
  while(g.actor!==0)g.act('call')
  const bb=T.study(g.view(0))
  assert.match(bb.tip,/胜率.*免费过牌/)
  assert.doesNotMatch(bb.tip,/回本/)
  g.act('call')
  while(g.actor!==0)g.act('call')
  const v=g.view(0),before=structuredClone(v),original=Math.random
  try{
    Math.random=()=>assert.fail('不得抽用实际发牌或全局随机数')
    const o=A.odds(v)
    assert.notEqual(o.share,bb.share)
    assert.deepEqual(A.odds({...v,deck:g.deck,burn:g.burn,seats:v.seats.map((s,i)=>({...s,cards:g.players[i].cards}))}),o)
    assert.deepEqual(v,before)
    assert.equal(A.odds({...v,id:2}),null)
    assert.equal(A.odds({...v,legal:null}),null)
  }finally{Math.random=original}
})
