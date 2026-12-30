'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const H=require('../游戏/holdem.js')
const L=require('../游戏/lesson.js')
const R=require('../游戏/replay.js')
const S=require('../游戏/showdown.js')

const ids=seats=>seats.slice().sort((a,b)=>a-b)
const row=(pool,id)=>pool.rows.find(r=>r.id===id)
function play(game,...moves){
  for(const move of moves)typeof move==='number'?game.act('raise',move):game.act(move)
  while(game.runningOut)game.dealStreet()
}
function audit(game){
  const before=JSON.stringify(game)
  const list=S.poolHands(game)
  const pots=game.result.pots.filter(p=>!p.refund)
  assert.equal(list.length,pots.length)
  for(const [i,pool] of list.entries()){
    const {rows,eligible,headline,why}=pool
    assert.ok(typeof headline==='string'&&headline.trim())
    assert.ok(typeof why==='string'&&why.trim())
    assert.deepEqual(ids(rows.map(r=>r.id)),ids(eligible))
    assert.deepEqual(ids(rows.filter(r=>r.winner).map(r=>r.id)),ids(pots[i].winners))
    if(game.layers)assert.deepEqual(ids(eligible),game.layers[i].eligible)
    for(const {id,hand,marks,winner} of rows){
      const seat=game.players[id]
      assert.ok(!seat.fold&&!seat.out)
      assert.equal(winner,pots[i].winners.includes(id))
      const expected=game.result.show?game.result.hands[id]:
        seat.cards.length===2&&game.board.length>=3?H.evaluate([...seat.cards,...game.board]):null
      assert.deepEqual(hand,expected)
      assert.ok(Array.isArray(marks))
      assert.ok(marks.every(card=>typeof card==='string'&&hand?.best.includes(card)))
    }
  }
  assert.equal(JSON.stringify(game),before)
  return list
}

test('第七课摊牌前不亮牌，主池三席比较，边池排除全下 30 的最大一对 A',()=>{
  const frames=R.frames(L.poolExample)
  for(const frame of frames.slice(0,-1))assert.deepEqual(S.poolHands(frame.table),[])
  const [main,side]=audit(frames.at(-1).table)
  assert.deepEqual(ids(main.eligible),[0,1,2])
  assert.deepEqual(ids(side.eligible),[1,2])
  assert.equal(row(main,0).winner,true)
  assert.equal(row(main,1).winner,false)
  assert.equal(row(side,1).winner,true)
  assert.deepEqual(row(main,0).hand.best,['As','Ah','Js','9c','7d'])
  assert.deepEqual(row(side,1).marks,['Kc','Kd'])
  assert.deepEqual(row(side,2).marks,['Qh','Qc'])
})

test('同一对 A 比到第三张踢脚牌，只有 10 和 9 分出胜负',()=>{
  const data={...L.poolExample,button:3,stacks:[30,30,1000,1000,1000,1000],
    moves:[30,'call','fold','fold','fold','fold'],board:['As','Ah','Ks','Qs','2d'],
    cards:['Tc','4d'],shown:[['9c','3c'],null,null,null,null]}
  const [main]=audit(R.frames(data).at(-1).table)
  assert.deepEqual(row(main,0).marks,['Tc'])
  assert.deepEqual(row(main,1).marks,['9c'])
  assert.match(main.headline+' '+main.why,/踢脚|单牌/)
})

test('两个奇数池均有两人平分，零头不影响并列资格，第二个边池再单独比',()=>{
  const data={...L.poolExample,button:3,stacks:[30,51,100,100,1000,1000],
    moves:[30,51,100,'call','fold','fold'],cards:['Kc','Kd'],
    shown:[['As','Ah'],['Qc','Qh'],['Ac','Ad'],null,null]}
  const list=audit(R.frames(data).at(-1).table)
  assert.deepEqual(list.map(p=>ids(p.eligible)),[[0,1,2,3],[1,2,3],[2,3]])
  assert.deepEqual(list.map(p=>ids(p.rows.filter(r=>r.winner).map(r=>r.id))),[[1,3],[1,3],[3]])
  for(const p of list.slice(0,2))assert.match(p.headline+' '+p.why,/平手|并列|平分/)
})

test('投入又弃牌的席位和退款不参加比牌，只有一人有资格的边池只展示他',()=>{
  const data={...L.poolExample,button:3,stacks:[30,70,200,200,1000,1000],
    moves:[30,70,110,'call','fold','fold',20,'fold']}
  const end=R.frames(data).at(-1).table
  assert.equal(end.result.refunds[2],20)
  assert.equal(end.result.paid[3],110)
  const list=audit(end)
  assert.deepEqual(list.map(p=>ids(p.eligible)),[[0,1,2],[1,2],[2]])
  assert.equal(list[2].rows[0].winner,true)
})

test('翻牌前直接获胜没有最佳五张，翻牌后仅用当时的牌，旧局缺少底牌时不补牌',()=>{
  const start=()=>new R.Game({tutorial:false,firstButton:3,rng:()=>.45})
  const pre=start()
  assert.deepEqual(S.poolHands(pre),[])
  play(pre,1000,'fold','fold','fold','fold','fold')
  const [first]=audit(pre)
  assert.deepEqual(first.eligible,[0])
  assert.equal(first.rows[0].hand,null)
  const post=start()
  play(post,'call','fold','fold','fold','fold','call',15,'fold')
  const [flop]=audit(post)
  assert.deepEqual(flop.eligible,[5])
  assert.equal(flop.rows[0].hand.best.length,5)
  const record=R.record(post)
  assert.deepEqual(audit(R.frames(record).at(-1).table),[flop])
  record.shown[4]=null
  const [old]=audit(R.frames(record).at(-1).table)
  assert.deepEqual(old.eligible,[5])
  assert.equal(old.rows[0].hand,null)
  assert.deepEqual(old.rows[0].marks,[])
})

test('多人全下实战逐池核对规则引擎，回放没有 layers 仍能重现相同亮牌和胜负说明',()=>{
  let seed=431
  const g=new R.Game({tutorial:false,rng:()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)})
  play(g,950,'fold','call','fold','call','fold','check',15,'call','fold',10,'fold')
  g.start()
  play(g,30,35,'call',50,'fold','call','call','fold',2875,'call')
  const live=audit(g)
  const replay=R.frames(R.record(g)).at(-1).table
  assert.equal(replay.layers,undefined)
  assert.deepEqual(audit(replay),live)
  assert.deepEqual(live.map(p=>ids(p.eligible)),[[0,1,2,4],[0,1,4],[0,1]])
})
