'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const H=require('../游戏/holdem.js')
const S=require('../游戏/showdown.js')
const R=require('../游戏/replay.js')
const L=require('../游戏/lesson.js')

function verify(hand,pocket,board){
  const before=structuredClone({hand,pocket})
  const sources=S.cardSources(hand,pocket)
  assert.deepEqual({hand,pocket},before)
  if(!hand){
    assert.equal(sources,null)
    return null
  }
  assert.deepEqual(sources.cards.map(item=>item.card),hand.best)
  assert.equal(sources.cards.length,5)
  assert.equal(sources.used,hand.best.filter(card=>pocket.includes(card)).length)
  assert.equal(sources.shared,5-sources.used)
  assert.match(sources.summary,/[\u4e00-\u9fff]/)
  for(const {card,personal} of sources.cards){
    assert.equal(personal,pocket.includes(card))
    assert.equal(!personal,board.includes(card))
  }
  return sources
}
function audit(game){
  const pools=S.poolHands(game)
  for(const pool of pools)for(const row of pool.rows){
    const player=game.players[row.id]
    assert.ok(!player.fold)
    assert.deepEqual(row.sources,verify(row.hand,player.cards,game.board))
  }
  return pools
}
const end=data=>R.frames(data).at(-1).table
const get=(pool,id)=>pool.rows.find(row=>row.id===id)

test('保持最佳五张顺序，同点不同花逐张判断，底牌可能用零、一或两张',()=>{
  for(const [hole,publicCards,personal] of [
    ['Ac Kd','As Ks Qs Js Ts',[]],
    ['Ah 3d','As Ks Qh 9c 6d',['Ah']],
    ['Ah 4s','5s 3d 2d Js Kc',['4s','Ah']]
  ]){
    const pocket=hole.split(' '),board=publicCards.split(' ')
    const hand=H.evaluate([...pocket,...board])
    const s=verify(hand,pocket,board)
    assert.deepEqual(s.cards.filter(item=>item.personal).map(item=>item.card),personal)
  }
})

test('同一手主池三人分别用两张、一张和零张底牌，边池仍逐席使用本人的底牌',()=>{
  const g=end({...L.poolExample,board:['As','Ah','Kd','Qd','9s'],cards:['Ac','Ad'],
    shown:[['Kh','7h'],['4s','2s'],null,null,null]})
  const [main,side]=audit(g)
  assert.deepEqual([0,1,2].map(id=>get(main,id).sources.used),[2,1,0])
  assert.equal(get(side,0),undefined)
  for(const id of [1,2])assert.deepEqual(get(main,id).sources,get(side,id).sources)
  const cards=get(side,1).sources.cards
  assert.deepEqual(cards.find(x=>x.card==='Kd'),{card:'Kd',personal:false})
  assert.deepEqual(cards.find(x=>x.card==='Kh'),{card:'Kh',personal:true})
})

test('同为一对 A，决定胜负的第三张踢脚牌来自各自底牌，公共对子不标成底牌',()=>{
  const g=end({...L.poolExample,button:3,stacks:[30,30,1000,1000,1000,1000],
    moves:[30,'call','fold','fold','fold','fold'],board:['As','Ah','Ks','Qs','2d'],
    cards:['Tc','4d'],shown:[['9c','3c'],null,null,null,null]})
  const [pool]=audit(g)
  for(const [id,card] of [[0,'Tc'],[1,'9c']]){
    const row=get(pool,id)
    assert.deepEqual(row.marks,[card])
    assert.deepEqual(row.sources.cards.map(x=>x.personal),[false,false,false,false,true])
    assert.equal(row.sources.cards.at(-1).card,card)
  }
})

test('公共牌皇家同花顺平分主池和边池，所有赢家的最佳五张都来自牌面',()=>{
  const g=end({...L.poolExample,board:['As','Ks','Qs','Js','Ts'],cards:['Ac','Ad'],
    shown:[['Kh','Kd'],['Qh','Qc'],null,null,null]})
  const pools=audit(g)
  assert.deepEqual(pools.map(pool=>pool.rows.length),[3,2])
  for(const pool of pools)for(const row of pool.rows){
    assert.equal(row.winner,true)
    assert.equal(row.sources.used,0)
    assert.equal(row.sources.shared,5)
    assert.ok(row.sources.cards.every(c=>!c.personal))
  }
})

test('没有最佳五张就没有来源。翻牌后直接收池只使用已发出的牌，旧局缺底牌不臆造来源',()=>{
  assert.equal(S.cardSources(null,['As','Ah']),null)
  const start=()=>new R.Game({tutorial:false,firstButton:3,rng:()=>.45})
  const pre=start()
  pre.act('raise',1000)
  for(let i=0;i<5;i++)pre.act('fold')
  assert.equal(audit(pre)[0].rows[0].sources,null)
  const flop=start()
  flop.act('call')
  for(let i=0;i<4;i++)flop.act('fold')
  flop.act('call')
  flop.act('raise',15)
  flop.act('fold')
  const [pool]=audit(flop)
  assert.equal(get(pool,5).sources.used,2)
  assert.equal(get(pool,5).sources.shared,3)
  const record=R.record(flop)
  assert.deepEqual(audit(end(record)),[pool])
  record.shown[4]=null
  assert.equal(audit(end(record))[0].rows[0].sources,null)
})

test('多人全下实战和本地复盘的底牌来源一致，结束前任何一帧都不提前展示',()=>{
  let seed=431
  const g=new R.Game({tutorial:false,rng:()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)})
  function play(...moves){
    for(const m of moves)typeof m==='number'?g.act('raise',m):g.act(m)
    while(g.runningOut)g.dealStreet()
  }
  play(950,'fold','call','fold','call','fold','check',15,'call','fold',10,'fold')
  g.start()
  play(30,35,'call',50,'fold','call','call','fold',2875,'call')
  const frames=R.frames(R.record(g))
  for(const {table} of frames.slice(0,-1))assert.deepEqual(S.poolHands(table),[])
  assert.equal(audit(g).length,3)
  assert.deepEqual(audit(frames.at(-1).table),audit(g))
})
