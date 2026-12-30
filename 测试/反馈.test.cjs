'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const H=require('../游戏/holdem.js')
const AI=require('../游戏/strategy.js')
const tips=require('../游戏/feedback.js')

function random(seed){
  return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
}

test('教学开场的三种选择都能先看代价，预览不改动筹码或牌局',()=>{
  const g=new H.Game(),v=g.view(0),before=structuredClone(v)
  assert.deepEqual(tips.choice(v),['跟注 20，还剩 960','弃牌保留 980，已投 20 留在底池。'])
  assert.deepEqual(tips.receipt(v,'fold'),{street:'翻牌圈',action:'弃牌',why:'保留 980，退出本手'})
  assert.match(tips.wager(v,90).note,/先跟 20，再加 70。取消不扣筹码/)
  for(const [to,cost,left] of [[40,40,940],[90,90,890],[160,160,820],[980,980,0]]){
    const preview=tips.wager(v,to)
    assert.equal(preview.cost,cost)
    assert.equal(preview.left,left)
    assert.equal(preview.label,(left?'加注至 ':'全下 ')+to)
  }
  assert.deepEqual(v,before)
  assert.deepEqual(g.view(0),before)
})

test('同轮再次加注和全下，按钮、预览与实扣金额均扣除已投部分',()=>{
  for(const to of [230,980]){
    const g=new H.Game()
    g.act('raise',90)
    g.act('raise',160)
    while(g.actor!==0)g.act('fold')
    const v=g.view(0),preview=tips.wager(v,to)
    assert.equal(tips.choice(v)[0],'跟注 70，还剩 820')
    assert.equal(preview.label,to===230?'加注至 230':'全下 890')
    assert.equal(preview.note,'本轮已投 90，确认后共投 '+to+'。')
    const last=tips.receipt(v,'raise',to)
    assert.equal(last.action,preview.label)
    assert.equal(last.why,to===230?'先跟 70，再加 70':'本手无需再下注')
    g.act('raise',to)
    assert.equal(g.pot-v.pot,preview.cost)
    assert.equal(g.players[0].stack,preview.left)
    assert.equal(g.players[0].bet,to)
  }
})

test('交盲后不够跟齐和刚好跟齐，都按玩家能投入的金额解释全下',()=>{
  for(const target of [980,1000]){
    const g=new H.Game()
    while(!g.done)g.act('fold')
    g.start() // 玩家剩 980，交小盲 5
    g.act('raise',target)
    while(g.actor!==0)g.act('fold')
    const v=g.view(0),last=tips.receipt(v,'call')
    assert.equal(tips.choice(v)[0],'全下跟注 975，还剩 0')
    if(target>980)assert.match(tips.choice(v)[1],/跟齐需要 995 枚/)
    assert.equal(last.why,target>980?'只争投入覆盖的部分':'已跟齐，无需再下注')
    assert.equal(AI.price(v).contest,1970)
    g.act('call')
    assert.equal(g.players[0].stack,0)
    g.act('fold')
    assert.equal(g.pot,1970)
  }
})

test('示例跟注、免费过牌、河牌加注与结算，成牌从四张变五张',()=>{
  const rng=random(292),g=new H.Game({rng})
  function play(...move){
    const last=tips.receipt(g.view(0),...move)
    g.act(...move)
    // 这份固定样局的河牌下注 55 来自标准档，保留旧金额回归检查。
    while(!g.done&&g.actor!==0)g.act(...AI.choose(g.view(g.actor),rng,'standard'))
    return last
  }
  const flop=tips.hand(g.view(0))
  assert.equal(flop.name,'两对')
  assert.deepEqual(flop.made,['As','Ad','Kh','Kc'])
  const call=play('call')
  assert.equal(call.action,'跟注 20 枚筹码')
  assert.equal(call.why,'补齐本轮下注')
  const turn=g.view(0)
  assert.equal(turn.pot,140)
  assert.equal(tips.hand(turn).change,'仍是')
  assert.equal(tips.choice(turn)[0],'可以免费过牌，保留 960')
  assert.equal(tips.wager(turn,10).label,'下注 10')
  const check=play('call')
  assert.equal(check.street,'转牌圈')
  assert.equal(check.action,'过牌')
  const river=g.view(0),hand=tips.hand(river)
  assert.equal(hand.change,'两对 →')
  assert.equal(hand.name,'葫芦')
  assert.equal(hand.detail,'三张 A 带一对 K')
  assert.deepEqual(hand.made,['As','Ad','Ah','Kh','Kc'])
  assert.equal(tips.choice(river)[0],'跟注 55，还剩 905')
  assert.equal(tips.wager(river,180).left,780)
  const raise=play('raise',180)
  assert.equal(raise.why,'先跟 55，再加 125')
  assert.equal(g.pot,500)
  assert.equal(g.players[0].gain,280)
})

test('高亮只标记成牌，公共牌可独立成牌，弃牌后不再计算假想牌型',()=>{
  const v=new H.Game().view(0)
  const hand=(cards,board)=>tips.hand({...v,cards,board})
  assert.deepEqual(hand(['Ks','Kc'],[]).made,['Ks','Kc'])
  assert.deepEqual(hand(['As','Kh'],[]).made,[])
  assert.deepEqual(hand(['Ad','Ks'],['Ac','8s','7d','5s']).made,['Ad','Ac'])
  const board=['Ah','Kh','Qh','Jh','Th']
  assert.deepEqual(hand(['2c','3d'],board).made,board)
  v.seats[0].fold=true
  assert.deepEqual(hand(['2c','3d'],board),{name:'已弃牌',detail:'本手不再投入',made:[]})
})

test('同一决策换掉未知牌，提示不变，后续发牌不会改写之前的解释',()=>{
  const g=new H.Game({rng:random(292)})
  const read=v=>[tips.choice(v),tips.wager(v,90),tips.receipt(v,'call'),tips.receipt(v,'raise',90),tips.hand(v)]
  const feedback=read(g.view(0)),copy=structuredClone(feedback)
  let i=0
  for(const cards of [g.burn,...g.players.slice(1).map(p=>p.cards)]){
    for(let j=0;j<cards.length;j++,i++) [cards[j],g.deck[i]]=[g.deck[i],cards[j]]
  }
  g.deck.reverse()
  assert.deepEqual(read(g.view(0)),copy)
  while(!g.done)g.act('call')
  assert.deepEqual(feedback,copy)
  assert.equal(feedback[2].street,'翻牌圈')
  assert.equal(feedback[4].name,'两对')
})
