'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const H=require('../游戏/holdem.js')
const AI=require('../游戏/strategy.js')

function match(firstButton=3){
  let seed=23
  return new H.Game({match:true,firstButton,rng:()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)})
}
const levels=['strong','standard']
function suggest(g,cards,board,level){
  const v=g.view(0)
  return AI.suggest({...v,cards,board:board||v.board},level)
}

test('标准赛仅本人可行动时有建议，自由练习、教学、他人回合与结束后均无建议',()=>{
  assert.equal(AI.suggest(new H.Game().view(0)),null)
  assert.equal(AI.suggest(new H.Game({tutorial:false,firstButton:3}).view(0)),null)
  const g=match()
  assert.ok(AI.suggest(g.view(0)))
  while(!g.done){
    g.act('fold')
    assert.equal(AI.suggest(g.view(0)),null)
    if(!g.done)assert.equal(AI.suggest(g.view(g.actor)),null)
  }
})

test('起手理由对应对子、花色与位置，并跟随难度给出实际加注总额',()=>{
  const g=match()
  for(const level of levels){
    const strong=suggest(g,['Ah','As'],null,level)
    assert.deepEqual(strong.move,['raise',level==='strong'?26:30])
    assert.match(strong.reasons[0],/一对 A/)
    assert.match(strong.reasons[1],/大盲/)
    const weak=suggest(g,['7s','2d'],null,level)
    assert.deepEqual(weak.move,['fold'])
    assert.match(weak.reasons[0],/7 和 2.*不同花色/)
    assert.match(weak.reasons[1],/5 人.*10 枚/)
  }
  const big=match(4)
  while(big.actor!==0)big.act('call')
  const free=suggest(big,['7s','2d'])
  assert.deepEqual(free.move,['call'])
  assert.match(free.reasons[1],/大盲.*过牌/)
})

test('再加注与短筹码全下遵守实际投入上限，跟注只算能争夺的部分',()=>{
  const g=match(2)
  g.players[0].stack=23
  g.players[1].stack+=H.MATCH.buy-23
  g.act('raise',20)
  const shortRaise=suggest(g,['As','Ac'])
  assert.deepEqual(shortRaise.move,['raise',23])
  assert.match(shortRaise.reasons[1],/全下/)
  g.act(...shortRaise.move)
  assert.equal(g.players[0].stack,0)

  const short=match(2)
  short.players[0].stack=12
  short.players[1].stack+=H.MATCH.buy-12
  short.act('raise',120)
  const shortCall=suggest(short,['Ah','Ac'])
  assert.deepEqual(shortCall.move,['call'])
  assert.match(shortCall.reasons[1],/12 枚.*39 枚.*全下/)
  short.act(...shortCall.move)
  assert.equal(short.players[0].stack,0)

  const reraised=match()
  reraised.act('raise',30)
  reraised.act('raise',90)
  while(reraised.actor!==0)reraised.act('fold')
  assert.match(suggest(reraised,['5s','4d']).reasons[1],/已投 30 枚.*补 60 枚/)
  const premium=suggest(reraised,['Ah','As'])
  assert.equal(premium.move[0],'raise')
  assert.ok(premium.reasons[1].includes('再加 '+(premium.move[1]-90)+' 枚'))
  reraised.act(...premium.move)
})

test('公共牌变化能解释听牌、主动下注、免费过牌和河牌保底平分',()=>{
  const g=match(5)
  while(g.street<1)g.act('call')
  assert.match(suggest(g,['As','Ks'],['2s','5s','9d']).reasons[0],/差一张.*同花/)
  assert.match(suggest(g,['8s','7d'],['6s','5s','Ad']).reasons[0],/差一张.*顺子/)
  for(const level of levels){
    const bet=suggest(g,['Ah','Kh'],['Qh','Jh','Th'],level)
    assert.equal(bet.move[0],'raise')
    assert.match(bet.reasons[0],/皇家同花顺/)
    assert.match(bet.reasons[1],/下注约底池/)
    const free=suggest(g,['2s','3c'],['7h','Jd','Ac'],level)
    assert.deepEqual(free.move,['call'])
    assert.match(free.reasons[1],/过牌/)
  }
  const river=match(5)
  while(river.street<3)river.act(river.actor>=2?'fold':'call')
  river.act('call')
  river.act('raise',river.legal().max)
  for(const level of levels){
    const tied=suggest(river,['2s','3c'],['Ah','Kh','Qh','Jh','Th'],level)
    assert.deepEqual(tied.move,['call'])
    assert.match(tied.reasons[1],/平分/)
    const weak=suggest(river,['2s','3c'],['Qh','Jc','Th','8d','6s'],level)
    assert.deepEqual(weak.move,['fold'])
    assert.match(weak.reasons[1],/1490 枚/)
  }
})

test('四轮重看不会动用牌局随机数，交换对手底牌、烧牌和未发牌也不影响结果',()=>{
  const g=match(),original=Math.random
  g.rng=Math.random=()=>assert.fail('不应消耗游戏或全局随机数')
  try{
    for(let street=0;street<4;street++){
      while(g.street!==street||g.actor!==0)g.act('call')
      const v=g.view(0),before=structuredClone(v)
      const advice=levels.map(level=>AI.suggest(v,level)),share=AI.estimate(v)
      assert.deepEqual(v,before)
      for(const {move,reasons} of advice){
        assert.equal(reasons.length,2)
        assert.ok(reasons.every(s=>typeof s==='string'&&s.length>5&&!/undefined|NaN/.test(s)))
        if(v.legal.check)assert.notEqual(move[0],'fold')
        if(move[0]==='raise')assert.ok(v.legal.canRaise&&move[1]>=v.legal.min&&move[1]<=v.legal.max)
      }
      let k=0
      for(const cards of [g.burn,...g.players.slice(1).map(p=>p.cards)]){
        for(let i=0;i<cards.length;i++,k++)[cards[i],g.deck[k]]=[g.deck[k],cards[i]]
      }
      g.deck.reverse()
      assert.deepEqual(g.view(0),before)
      assert.equal(AI.estimate(g.view(0),320),share)
      assert.deepEqual(levels.map(level=>AI.suggest(g.view(0),level)),advice)
    }
  }finally{Math.random=original}
})
