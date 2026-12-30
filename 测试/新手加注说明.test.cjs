'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const H=require('../游戏/holdem.js')
const lesson=require('../游戏/lesson.js')
const read=g=>lesson.limits(g.view(g.actor),g.lastFull,g.roundActions[g.street])
function play(g,...moves){
  for(const move of moves)typeof move==='number'?g.act('raise',move):g.act(move)
}

test('盲注是本轮已投。底池 15、单人最高 10、最低加到 20 和全下上限各自独立',()=>{
  const g=lesson.create(),a=read(g)
  assert.equal(g.pot,15)
  assert.match(a.high,/Isabella 本轮已投 10.*最高/)
  assert.equal(a.stepMath,'一个大盲 = 10')
  assert.equal(a.equation,'10 ＋ 10 = 20')
  assert.deepEqual([a.min,a.cost,a.max],[20,20,1000])
  play(g,'call','call','call','call')
  assert.match(read(g).high,/Isabella 本轮已投 10.*并列最高/)
  assert.equal(read(g).cost,15)
  g.act('call')
  assert.equal(read(g).cost,10)
  assert.equal(g.legal().check,true)
})

test('多人并列时指出实际加注人。已投 26，再加到 148 实付 122，只跟需补 61',()=>{
  const g=lesson.create()
  play(g,26,'call','fold','fold','fold',87)
  const original=JSON.stringify(g)
  const a=read(g)
  assert.match(a.high,/Isabella 本轮已投 87/)
  assert.equal(a.stepMath,'87 − 26 = 61')
  assert.equal(a.equation,'87 ＋ 61 = 148')
  assert.equal(a.cost,122)
  assert.equal(g.legal().call,61)
  assert.equal(JSON.stringify(g),original)
  g.act('call')
  assert.match(read(g).high,/Isabella 本轮已投 87.*并列最高/)
  assert.equal(read(g).stepMath,a.stepMath)
})

test('同轮再加使用上次涨幅，换轮首注改按大盲，已有首注时用首注金额',()=>{
  const g=lesson.create()
  play(g,30,'fold','fold','fold','fold',50)
  assert.deepEqual([read(g).stepMath,read(g).equation,read(g).cost],['50 − 30 = 20','50 ＋ 20 = 70',40])
  assert.match(read(g).hint,/50 − 30 = 20，至少再加 20/)
  g.act('call')
  assert.match(read(g).high,/没人下注/)
  assert.equal(read(g).equation,'一个大盲 = 10')
  g.act('raise',15)
  assert.match(read(g).high,/Isabella 本轮已投 15/)
  assert.equal(read(g).stepMath,'15 − 0 = 15')
  assert.equal(read(g).equation,'15 ＋ 15 = 30')
})

test('不足额全下更新跟注目标但保留完整加幅，自己短筹码时说明唯一可提高的总额',()=>{
  const g=lesson.create()
  g.players[1].stack=35
  g.players[2].stack=42
  play(g,30,35)
  const a=read(g)
  assert.match(a.high,/James 本轮已投 35/)
  assert.match(a.reason,/全下.*35.*最小加幅仍是 20/)
  assert.equal(a.stepMath,'30 − 10 = 20')
  assert.equal(a.equation,'35 ＋ 20 = 55')
  assert.equal(a.short,true)
  assert.equal(a.min,42)
  assert.match(a.hint,/只有全下/)
  assert.equal(lesson.wagerInfo(g.view(g.actor),42).nextMin,null)
})

test('标准赛大盲未交足，讲清规定金额并避免给未投满的座位标上足额',()=>{
  const g=new H.Game({match:true,firstButton:2})
  while(!g.done)g.act('fold')
  g.players[5].stack=3
  g.hand=6
  g.start()
  assert.equal(g.big,5)
  assert.equal(g.bb,20)
  assert.equal(g.players[5].bet,3)
  assert.equal(read(g).shortBlind,true)
  assert.match(read(g).high,/大盲不足额，仍需跟到 20/)
  assert.equal(read(g).equation,'20 ＋ 20 = 40')
  g.act('call')
  assert.equal(read(g).shortBlind,false)
  assert.match(read(g).high,/我 本轮已投 20/)
})
