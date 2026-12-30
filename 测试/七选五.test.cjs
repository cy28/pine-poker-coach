'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const H=require('../游戏/holdem.js')
const R=require('../游戏/replay.js')
const L=require('../游戏/lesson.js')
const S=require('../游戏/showdown.js')

const bits=cards=>cards.map(item=>Number(item.selected)).join('')
const mask=selection=>[bits(selection.pocket),bits(selection.board)]
const end=data=>R.frames(data).at(-1).table
function check(hand,pocket,board,selection){
  assert.deepEqual(selection.pocket.map(x=>x.card),pocket)
  assert.deepEqual(selection.board.map(x=>x.card),board)
  const all=[...selection.pocket,...selection.board]
  assert.ok(all.every(x=>typeof x.selected==='boolean'))
  assert.deepEqual(all.filter(x=>x.selected).map(x=>x.card).sort(),[...hand.best].sort())
}
function audit(game){
  const pools=S.poolHands(game)
  for(const {rows} of pools)for(const {id,hand,selection} of rows){
    const {cards,fold}=game.players[id]
    assert.equal(fold,false)
    if(hand)check(hand,cards,game.board,selection)
    else assert.equal(selection,null)
  }
  return pools.map(p=>Object.fromEntries(p.rows.map(r=>[r.id,r.selection&&mask(r.selection)])))
}

test('翻牌、转牌、河牌的顺子依次换掉两张底牌，原始牌列只追加已发的公共牌',()=>{
  const pocket=['2c','3d'],runout=['5c','4s','6d','7h','8c']
  const expected=[['11','111'],['01','1111'],['00','11111']]
  for(let count=3;count<=5;count++){
    const board=runout.slice(0,count)
    const hand=H.evaluate([...pocket,...board])
    const before=structuredClone({pocket,board,hand})
    const selected=S.selection(hand,pocket,board)
    assert.deepEqual({pocket,board,hand},before)
    check(hand,pocket,board,selected)
    assert.deepEqual(mask(selected),expected[count-3])
  }
})

test('黑桃同花只点亮黑桃 K，留在原位的方块 K 和未用的河牌都熄灭',()=>{
  const pocket=['Kd','As'],board=['Ks','5s','4s','2s','Jh']
  const hand=H.evaluate([...pocket,...board])
  const selected=S.selection(hand,pocket,board)
  check(hand,pocket,board,selected)
  assert.deepEqual(mask(selected),['01','11110'])
  assert.equal(S.selection(null,pocket,board),null)
  for(const missing of [[],['As'],null,undefined])assert.equal(S.selection(hand,missing,board),null)
})

test('主池和边池逐席独立选牌，同一张公共牌可以对一人亮、对另一人暗',()=>{
  const game=end({...L.poolExample,board:['2h','9h','Th','4c','Qd'],cards:['Ah','Kh'],
    shown:[['Qc','Qs'],['4d','4s'],null,null,null]})
  const [main,side]=audit(game)
  assert.deepEqual(main,{0:['11','11100'],1:['11','01101'],2:['11','00111']})
  assert.deepEqual(side,{1:main[1],2:main[2]})
})

test('三人同大顺子平分，按各自实际入选的牌标亮，不把同点的替代牌一起选中',()=>{
  const game=end({...L.poolExample,board:['8d','9h','Tc','Js','Qd'],cards:['8s','2d'],
    shown:[['3s','Qc'],['2s','3c'],null,null,null]})
  const [main,side]=audit(game)
  assert.deepEqual(main,{0:['10','01111'],1:['01','11110'],2:['00','11111']})
  assert.deepEqual(side,{1:main[1],2:main[2]})
})

test('转牌圈直接收池只列六张牌，未摊牌的旧记录缺赢家底牌时不猜测',()=>{
  const g=new R.Game({tutorial:false,firstButton:3,rng:()=>.45})
  for(const move of ['call','fold','fold','fold','fold','call','call','call'])g.act(move)
  g.act('raise',15)
  assert.deepEqual(S.poolHands(g),[])
  g.act('fold')
  assert.equal(g.board.length,4)
  assert.equal(g.result.show,false)
  const record=R.record(g)
  const live=audit(g)
  assert.ok(live[0][5])
  assert.deepEqual(audit(end(record)),live)
  record.shown[4]=null
  assert.deepEqual(audit(end(record)),[{5:null}])
})

test('实战六席一起摊牌，逐步回放保留底牌和公共牌的原序与全部未选牌',()=>{
  let seed=725
  const g=new R.Game({tutorial:false,rng:()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)})
  while(!g.done)g.act('call')
  const live=audit(g)
  assert.equal(Object.keys(live[0]).length,6)
  const frames=R.frames(R.record(g))
  for(const frame of frames.slice(0,-1))assert.deepEqual(S.poolHands(frame.table),[])
  assert.deepEqual(audit(frames.at(-1).table),live)
})
