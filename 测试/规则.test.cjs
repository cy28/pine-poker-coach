'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const H=require('../游戏/holdem.js')
const AI=require('../游戏/strategy.js')
const hand=s=>H.evaluate(s.split(' '))
const sum=xs=>xs.reduce((n,x)=>n+x,0)
const fullDeck=new Set([...'23456789TJQKA'].flatMap(r=>[...'cdhs'].map(s=>r+s)))
function random(seed){
  return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
}
function audit(g){
  const cards=[...g.players.flatMap(p=>p.cards),...g.board,...g.burn,...g.deck,...g.fixedFlop]
  assert.equal(cards.length,52)
  assert.deepEqual(new Set(cards),fullDeck)
  assert.equal(g.players.length,6)
  assert.ok(g.players.every(p=>p.cards.length===2))
  assert.equal(g.board.length,[0,3,4,5][g.street])
  assert.equal(g.burn.length,g.street)
  assert.equal(H.chips(g.players),g.initial)
  for(const p of g.players)assert.ok(Number.isInteger(p.stack)&&p.stack>=0&&p.paid>=p.bet&&p.bet>=0)
  if(g.done){
    assert.equal(sum(g.players.map(p=>p.gain)),0)
    assert.equal(sum(g.result.pots.map(p=>p.amount)),g.result.total)
    const {paid,wins,refunds,total}=g.result
    assert.equal(sum(paid),total)
    assert.equal(sum(wins),g.pot)
    assert.equal(g.pot+sum(refunds),total)
    for(const p of g.players){
      assert.equal(p.gain,wins[p.id]+refunds[p.id]-paid[p.id])
      assert.equal(p.paid,0)
      assert.equal(p.bet,0)
    }
    assert.ok(g.result.winners.length)
    if(g.result.show)assert.equal(g.board.length,5)
    for(const pot of g.result.pots) {
      assert.equal(sum(pot.shares.map(s=>s[1])),pot.amount)
      for(const id of pot.winners)assert.ok(!g.players[id].fold)
    }
  }
}
test('洗牌保留全部 52 张标准牌，不改变原牌组',()=>{
  const original=H.DECK.slice()
  const shuffled=H.shuffle(H.DECK,random(51))
  assert.deepEqual(H.DECK,original)
  assert.notDeepEqual(shuffled,original)
  for(const deck of [original,shuffled]){
    assert.equal(deck.length,52)
    assert.deepEqual(new Set(deck),fullDeck)
  }
})
test('从庄位左侧分两轮发底牌，翻牌、转牌、河牌各先烧一张',()=>{
  // 让每次洗牌交换都选中原位，按牌堆末端起算发牌次序。
  const g=new H.Game({tutorial:false,rng:()=>0.999})
  const draw=H.DECK.slice().reverse()
  for(let i=0;i<6;i++){
    assert.deepEqual(g.players[(g.button+1+i)%6].cards,[draw[i],draw[i+6]])
  }
  audit(g)
  assert.throws(()=>g.dealStreet())
  g.act('raise',g.legal().max)
  for(let i=0;i<5;i++)g.act('call')
  const burn=[],board=[]
  for(const [index,count] of [[12,3],[16,1],[18,1]]){
    burn.push(draw[index])
    board.push(...draw.slice(index+1,index+1+count))
    g.dealStreet()
    assert.deepEqual(g.burn,burn)
    assert.deepEqual(g.board,board)
    audit(g)
  }
  assert.ok(g.done)
  assert.throws(()=>g.dealStreet())
})
test('十种牌型顺序、A 作低牌、踢脚、双三条和三对',()=>{
  const hands=[
    'Ac Kd 9s 8h 5c','Ah Ac Kc Qc 4s','As Kh Ad Kc 7s','Qc Qs Qh 3d 6c',
    '2s 3d 5c 4s Ah','Qc 9c 7c 6c 2c','Js Jh Jc 9c 9s',
    'As Ac Ad Ah 3s','Ac 2c 3c 4c 5c','Ts Js Qs Ks As'
  ].map(hand)
  assert.deepEqual(hands.map(h=>h.name),H.HANDS)
  for(let i=1;i<hands.length;i++)assert.ok(hands[i].value>hands[i-1].value)
  assert.ok(hand('2s 3c 4s 5d 6c').value>hands[4].value)
  assert.equal(hands[8].key[0],5)
  assert.ok(hand('Ah Ac Kc Qc 5s').value>hands[1].value)
  assert.deepEqual(hand('Kd Kh Ks Qd Qh Qs 2h').key,[13,12])
  assert.deepEqual(hand('Kd Kh Ad Ac 5s 5h 2h').key,[14,13,5])
  assert.equal(hand('2s 3s Th Jh Qh Kh Ah').value,hand('4h 8s Th Jh Qh Kh Ah').value)
})
test('顺子取最高连续五张，A 不能跨接 K 和 2，同花与顺子须分开判断',()=>{
  assert.deepEqual(hand('As 2d 3c 4h 5s 5d 6h').key,[6])
  assert.equal(hand('Qd Kh As 2s 3h 7d 9s').name,'高牌')
  assert.deepEqual(hand('As 2s 3s 4s 5s 6h 6d').best,['5s','4s','3s','2s','As'])
  assert.equal(hand('As 2s 3s 4s 5d 6h 9s').name,'同花')
})
test('同牌型按点数逐张比较，直至最后一张有效牌',()=>{
  for(const [board,win,lose,key] of [
    ['As Kh 9d 8c 2h','7d 3c','6s 5h',[14,13,9,8,7]],
    ['Ks Kc 8h 8s 4d','Ad 2h','Qd Jc',[13,8,14]],
    ['7s 7c 7h Ad 3s','Kd 2d','Qd 9c',[7,14,13]],
    ['Ah Kh 9h 8h 2c','7h 3d','6h Qs',[14,13,9,8,7]],
    ['Js Jc Jh 8d 3s','8s 2d','3d Ah',[11,8]],
    ['Ad Kc 7s 9d Ah','As Kh','7h 7c',[14,13]],
    ['5s 5h 5d 5c 9d','Ad 2c','Kh Qh',[5,14]]
  ]){
    const a=hand(board+' '+win),b=hand(board+' '+lose)
    assert.deepEqual(a.key,key)
    assert.equal(a.type,b.type)
    assert.ok(a.value>b.value,board+' 上 '+win+' 应胜 '+lose)
  }
  // 公共牌四条只取一张踢脚牌，两人都有 A 后不能继续比 K 和 Q。
  assert.equal(hand('5s 5h 5d 5c 9d Ad Kh').value,hand('5s 5h 5d 5c 9d As Qh').value)
})
function showdown(seed){
  const g=new H.Game({tutorial:false,rng:random(seed)})
  for(let i=0;i<g.players.length*H.STREETS.length;i++)g.act(g.legal().check?'check':'call')
  audit(g)
  assert.ok(g.result.show)
  return g
}
test('公共牌 Q 和 10 两对带 K，六人都用公共牌，底牌有对子也平局',()=>{
  const g=showdown(1547)
  assert.deepEqual(g.board,['Ts','Th','Qh','Qs','Kd'])
  assert.deepEqual(g.players[0].cards,['9s','9d'])
  for(const h of g.result.hands){
    assert.deepEqual(h.key,[12,10,13])
    assert.deepEqual(new Set(h.best),new Set(g.board))
  }
  assert.deepEqual(new Set(g.result.winners),new Set([0,1,2,3,4,5]))
})
test('一对 8 的第三张踢脚牌 Q 胜 J，两张 Q 不比花色或剩余底牌',()=>{
  const g=showdown(1766)
  assert.deepEqual(g.board,['Js','Kh','8s','Ac','8d'])
  assert.deepEqual(g.players[1].cards,['Qh','9c'])
  assert.deepEqual(g.players[3].cards,['3s','Qc'])
  for(const [i,h] of g.result.hands.entries()){
    assert.deepEqual(h.key,[8,14,13,i===1||i===3?12:11])
  }
  assert.deepEqual(new Set(g.result.winners),new Set([1,3]))
})
test('随机 600 组六张、七张牌与各自所有五张组合的最高分一致',()=>{
  const rng=random(817)
  for(let n=0;n<600;n++){
    const cards=H.shuffle(H.DECK,rng).slice(0,7)
    let best=0
    for(let i=0;i<7;i++)for(let j=i+1;j<7;j++){
      const score=H.evaluate(cards.filter((c,k)=>k!==i&&k!==j)).value
      best=Math.max(best,score)
    }
    const six=cards.slice(0,6)
    const bestSix=Math.max(...six.map((_,i)=>H.evaluate(six.filter((_,k)=>k!==i)).value))
    for(const [pool,expected] of [[six,bestSix],[cards,best]]){
      const h=H.evaluate(pool)
      assert.equal(h.value,expected)
      assert.equal(h.best.length,5)
      assert.equal(new Set(h.best).size,5)
      assert.ok(h.best.every(c=>pool.includes(c)))
      assert.equal(H.evaluate(h.best).value,expected)
    }
  }
})
test('教学局可直接行动，跟注代价、底池赔率与高亮牌正确',()=>{
  const g=new H.Game()
  audit(g)
  assert.equal(g.actor,0)
  assert.equal(g.pot,120)
  assert.equal(g.alive.length,5)
  const v=g.view(0)
  assert.deepEqual(v.cards,['As','Kh'])
  assert.deepEqual(v.board,['Ad','Kc','7s'])
  assert.deepEqual(AI.price(v),{call:20,contest:140,ratio:1/7})
  assert.equal(H.evaluate([...v.cards,...v.board]).made.length,4)
  assert.equal(v.legal.min,40)
  for(const n of [20,39,41.5,981,NaN])assert.throws(()=>g.act('raise',n))
  assert.throws(()=>g.act('check'))
  g.act('call')
  assert.equal(g.players[0].stack,960)
  assert.equal(g.pot,140)
  audit(g)
})
test('大小盲和庄位轮换，所有人跟注后大盲仍可加注',()=>{
  const g=new H.Game({tutorial:false})
  const d=g.button
  assert.equal(g.actor,(d+3)%6)
  assert.equal(g.pot,15)
  for(let j=0;j<5;j++)g.act('call')
  assert.equal(g.actor,g.big)
  assert.equal(g.legal().check,true)
  assert.equal(g.legal().canRaise,true)
  g.act('check')
  assert.equal(g.actor,g.small)
  assert.equal(g.street,1)
  while(!g.done)g.act('check')
  audit(g)
  g.start()
  assert.equal(g.button,(d+1)%6)
  assert.equal(g.pot,15)
  audit(g)
})
test('不足一次完整加注的全下不会重新开放加注，累计达到时会开放',()=>{
  for(const reopen of [true,false]){
    const g=new H.Game()
    g.players[1].stack=25
    if(reopen)g.players[3].stack=40
    g.initial=H.chips(g.players)
    g.act('call')
    g.act('raise',25)
    if(reopen)g.act('raise',40)
    else g.act('call')
    g.act('call');g.act('call')
    assert.equal(g.actor,0)
    assert.equal(g.legal().canRaise,reopen)
    if(!reopen)assert.throws(()=>g.act('raise',45))
    else assert.equal(g.legal().min,60)
    audit(g)
  }
})
test('多人全下后按街发完，只有一人还有筹码时不能再加注',()=>{
  const g=new H.Game()
  g.players[5].stack+=20
  g.initial+=20
  g.act('raise',980)
  for(let j=0;j<3;j++)g.act('call')
  assert.equal(g.actor,5)
  assert.equal(g.legal().canRaise,false)
  g.act('call')
  assert.ok(g.runningOut)
  assert.equal(g.legal(),null)
  g.dealStreet();assert.equal(g.board.length,4)
  g.dealStreet();assert.equal(g.board.length,5)
  audit(g)
  assert.equal(g.result.pots.length,1)
  assert.equal(g.result.total,5000)
  g.start()
  assert.ok(g.players.every(p=>p.stack+p.paid>0))
  audit(g)
})
test('无人跟注时退回额外投入，不翻弃牌者底牌',()=>{
  const g=new H.Game()
  g.act('raise',980)
  while(!g.done)g.act('fold')
  assert.deepEqual(g.result.winners,[0])
  assert.equal(g.pot,140)
  assert.equal(g.result.wins[0],140)
  assert.equal(g.result.refunds[0],960)
  assert.equal(g.players[0].gain,100)
  assert.ok(g.result.hands.every(h=>h===null))
  audit(g)
})
// 数字表示本轮下注或加注至多少。所有短码都由上一手的实际行动产生。
function play(g,...moves){
  for(const move of moves){
    if(typeof move==='number')g.act('raise',move)
    else g.act(move)
    audit(g)
  }
}
test('六手走完一圈庄盲，全部弃到大盲只赢匹配的 10，退 5，不摊牌',()=>{
  const g=new H.Game({tutorial:false,rng:random(364)})
  for(const d of [3,4,5,0,1,2]){
    if(g.done)g.start()
    const sb=(d+1)%6,bb=(d+2)%6
    assert.deepEqual([g.button,g.small,g.big],[d,sb,bb])
    assert.deepEqual(g.players.map(p=>p.bet),g.players.map(p=>p.id===sb?5:p.id===bb?10:0))
    assert.equal(g.pot,15)
    for(let k=3;k<=7;k++){
      assert.equal(g.actor,(d+k)%6)
      play(g,'fold')
    }
    assert.equal(g.board.length,0)
    assert.equal(g.result.show,false)
    assert.deepEqual(g.result.winners,[bb])
    assert.equal(g.result.wins[bb],10)
    assert.equal(g.result.refunds[bb],5)
    assert.equal(g.players[bb].gain,5)
    assert.equal(g.players[sb].gain,-5)
  }
  assert.deepEqual(g.players.map(p=>p.stack),[1000,1000,1000,1000,1000,1000])
})
test('四轮下注按顺序补差，每轮重置最低下注和行动权，非法操作不改变牌局',()=>{
  const g=new H.Game({tutorial:false,rng:random(364)})
  const turn=(street,actor,pot,call,min)=>{
    const l=g.legal()
    assert.deepEqual([g.street,g.actor,g.pot,l.call,l.min],[street,actor,pot,call,min])
    assert.equal(l.check,call===0)
    assert.ok(l.canRaise)
  }
  turn(0,0,15,10,20)
  play(g,25,'call',52,'fold')
  turn(0,4,117,47,79)
  const before=JSON.stringify(g)
  for(const move of [['check'],['raise',78],['raise',79.5],['raise',1001],['invalid']]){
    assert.throws(()=>g.act(...move))
    assert.equal(JSON.stringify(g),before)
  }
  assert.throws(()=>g.start())
  play(g,'call','call')
  turn(0,0,206,27,79)
  play(g,'call','fold')
  turn(1,4,233,0,10)
  play(g,'check',11,'fold',27)
  turn(1,4,271,27,43)
  play(g,'call','call')
  turn(2,4,314,0,10)
  play(g,'check','check',10,'fold','call')
  turn(3,5,334,0,10)
  play(g,15,40)
  turn(3,5,389,25,65)
  play(g,'call')
  assert.deepEqual(g.result.paid,[52,25,129,0,79,129])
  assert.deepEqual(g.result.wins,[0,0,414,0,0,0])
  assert.deepEqual(g.players.map(p=>p.stack),[948,975,1285,1000,921,871])
  assert.equal(g.legal(),null)
  assert.throws(()=>g.act('fold'))
  assert.throws(()=>g.settle())
  audit(g)
})
function shortBigBlind(left){
  const g=new H.Game({tutorial:false,rng:random(364)})
  play(g,1000-left,'call','fold','fold','fold','fold','check',left,'fold')
  assert.equal(g.players[0].stack,left)
  g.start()
  audit(g)
  assert.equal(g.big,0)
  assert.equal(g.players[0].paid,left)
  assert.equal(g.players[0].stack,0)
  assert.equal(g.legal().call,10)
  assert.equal(g.legal().min,20)
  play(g,'fold','fold','fold','fold')
  return g
}
test('短大盲开局仍按 10 跟注，仅剩小盲可行动时按实际投入补差或退回',()=>{
  const g=shortBigBlind(7)
  assert.equal(g.actor,5)
  assert.equal(g.legal().call,2)
  assert.equal(g.legal().canRaise,false)
  assert.throws(()=>g.act('raise',17))
  play(g,'call')
  const h=shortBigBlind(3)
  assert.equal(h.players[5].stack,987)
  assert.equal(h.pot,6)
  for(const hand of [g,h]){
    for(let street=1;street<=3;street++){
      assert.ok(hand.runningOut)
      assert.equal(hand.legal(),null)
      hand.dealStreet()
      audit(hand)
    }
    assert.ok(hand.done)
    assert.equal(hand.initial,6000)
  }
  assert.equal(g.pot,14)
  assert.equal(h.result.refunds[5],2)
})
test('两家盲注都只剩 3，保留交盲记录，最后一位只需匹配 3',()=>{
  const g=new H.Game({tutorial:false,rng:random(364)})
  play(g,997,'call','fold','fold','fold','call','check','check',3,'fold','fold')
  g.start()
  assert.deepEqual(g.log.map(e=>e.text),['Isabella 小盲 3（全下）','我 大盲 3（全下）'])
  assert.equal(g.legal().call,10)
  play(g,'fold','fold','fold')
  assert.equal(g.actor,4)
  assert.equal(g.legal().call,3)
  assert.equal(g.legal().canRaise,false)
  play(g,'call')
  while(g.runningOut)g.dealStreet()
  audit(g)
  assert.equal(g.pot,9)
  assert.equal(g.result.pots.length,1)
})
function twoShortRaises(seed){
  const g=new H.Game({tutorial:false,rng:random(seed)})
  play(g,950,'fold','call','fold','call','fold','check',15,'call','fold',10,'fold')
  assert.deepEqual(g.players.map(p=>p.stack),[2925,1000,35,1000,50,990])
  g.start()
  play(g,30)
  const {min,max,full}=g.legal()
  assert.deepEqual([min,max,full],[35,35,50])
  assert.throws(()=>g.act('raise',34))
  play(g,35)
  assert.equal(g.legal().min,55)
  play(g,'call',50,'fold','call')
  return g
}
test('30 → 35 → 50 两次短码全下，累计加注幅度按各自上次行动分别判断',()=>{
  for(const raise of [false,true]){
    const g=twoShortRaises(287)
    assert.equal(g.actor,1)
    assert.equal(g.legal().min,70)
    assert.ok(g.legal().canRaise)
    play(g,raise?70:'call')
    assert.equal(g.actor,3)
    assert.equal(g.legal().canRaise,raise)
    if(raise)play(g,90,'fold','fold')
    else{
      assert.throws(()=>g.act('raise',70))
      play(g,'call')
    }
    while(!g.done){
      if(g.runningOut)g.dealStreet()
      else play(g,'check')
    }
    audit(g)
  }
})
test('四人全下，先退 1925 再发转河牌，主池和两个边池独立比牌、分零头',()=>{
  for(const [seed,shares,balances] of [
    [287,[[[2,180]],[[4,45]],[[1,1900]]],[1925,1900,180,965,45,985]],
    [431,[[[2,180]],[[0,23],[4,22]],[[0,1900]]],[3848,0,180,965,22,985]],
    [393,[[[2,180]],[[4,45]],[[0,950],[1,950]]],[2875,950,180,965,45,985]]
  ]){
    const g=twoShortRaises(seed)
    play(g,'call','fold',2875)
    assert.equal(g.legal().due,2875)
    assert.equal(g.legal().call,950)
    assert.equal(g.legal().canRaise,false)
    play(g,'call')
    assert.ok(g.runningOut)
    assert.equal(g.players[0].stack,1925)
    assert.equal(g.players[0].paid,1000)
    assert.equal(g.pot,2125)
    assert.throws(()=>g.act('check'))
    assert.throws(()=>g.settle())
    for(let street=2;street<=3;street++){
      g.dealStreet()
      audit(g)
      assert.equal(g.pot,2125)
      assert.ok(g.log.some(e=>e.text===H.STREETS[street]+' · 底池 2125'))
    }
    assert.equal(g.log.filter(e=>e.text.includes('退回')).length,1)
    assert.deepEqual(g.result.paid,[2925,1000,35,35,50,5])
    assert.deepEqual(g.result.refunds,[1925,0,0,0,0,0])
    assert.deepEqual(g.result.pots.filter(p=>!p.refund).map(p=>p.shares),shares)
    assert.deepEqual(g.players.map(p=>p.stack),balances)
    if(seed===431){
      g.start()
      audit(g)
      assert.equal(g.initial,7000)
      assert.deepEqual(g.players.map(p=>p.stack),[3843,990,180,965,22,985])
    }
  }
})
test('两笔不同的弃牌投入并入同一主池，四人共用公共牌，三个零头从庄左依次分',()=>{
  const g=new H.Game({tutorial:false,rng:random(1547)})
  play(g,'call','call','call','call','fold',25,'fold','call','call','call')
  while(!g.done)play(g,'check')
  assert.deepEqual(g.result.paid,[25,5,25,10,25,25])
  assert.equal(g.result.pots.length,1)
  assert.deepEqual(g.result.pots[0].shares,[[2,29],[4,29],[5,29],[0,28]])
})
test('主池、边池、退回、平分、奇数筹码和弃牌投入',()=>{
  const ps=[20,60,60,100,17,0].map((paid,i)=>({paid,fold:i>=4}))
  const pots=H.splitPots(ps,1,[4,3,3,1,7,9])
  assert.deepEqual(pots.map(p=>p.amount),[97,120,40])
  assert.deepEqual(pots[0].winners,[0])
  assert.deepEqual(pots[1].shares,[[2,60],[1,60]])
  assert.ok(pots[2].refund)
  const tie=H.splitPots([{paid:7},{paid:7},{paid:1,fold:true},{paid:2,fold:true}],0,[4,4,9,8])
  assert.deepEqual(tie.map(p=>p.shares),[[[1,9],[0,8]]])
})
test('对手只获得自身手牌及公开信息，副本变动不会影响牌局',()=>{
  const g=new H.Game()
  g.act('call')
  const v=g.view(g.actor)
  assert.ok(!('deck' in v||'players' in v||'burn' in v))
  assert.ok(v.seats.every(p=>Object.keys(p).sort().join() === 'bet,fold,paid,stack'))
  v.cards.pop();v.board.pop();v.seats[0].stack=0
  audit(g)
  assert.ok(g.players[0].stack)
  assert.equal(AI.equity({cards:['3s','4c'],board:['Ah','Kh','Qh','Jh','Th'],opponents:3},40),.25)
})
test('3,000 手连续随机操作，每次行动后核对筹码、牌数和终止条件',()=>{
  const rng=random(4481),g=new H.Game({rng})
  for(let n=0;n<3000;n++){
    if(n)g.start()
    audit(g)
    let turns=0
    while(!g.done){
      assert.ok(++turns<250)
      if(g.runningOut)g.dealStreet()
      else{
        const l=g.legal(),r=rng()
        if(r<.25&&l.canRaise)g.act('raise',r<.12?l.max:l.min+Math.floor(rng()*(l.max-l.min+1)))
        else if(r<.48&&!l.check)g.act('fold')
        else g.act('call')
      }
      audit(g)
    }
  }
})
test('五位本地 AI 与模拟玩家连续完成 24 手',()=>{
  const rng=random(65714),g=new H.Game({rng})
  const seen=new Set()
  for(let n=0;n<24;n++){
    if(n)g.start()
    let turns=0
    while(!g.done){
      assert.ok(++turns<250)
      if(g.runningOut)g.dealStreet()
      else if(g.actor===0)g.act('call')
      else{
        seen.add(g.actor)
        g.act(...AI.choose(g.view(g.actor),rng))
      }
      audit(g)
    }
  }
  assert.equal(seen.size,5)
})
