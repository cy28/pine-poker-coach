'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const H=require('../游戏/holdem.js')
const R=require('../游戏/replay.js')
const AI=require('../游戏/strategy.js')
const tips=require('../游戏/feedback.js')
const fs=require('node:fs')
const path=require('node:path')

function random(seed){
  return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
}
function play(g,...moves){
  for(const move of moves)typeof move==='number'?g.act('raise',move):g.act(move)
}
function finish(g,move='call'){
  while(!g.done)g.runningOut?g.dealStreet():g.act(move)
  return g
}
function teaching(){
  const rng=random(292),g=new R.Game({rng})
  for(const choice of ['call','check',180]){
    assert.equal(g.actor,0)
    play(g,choice)
    // 复现原先标准档的样局，保持每个历史决策点的投入不变。
    while(!g.done&&g.actor!==0)g.act(...AI.choose(g.view(g.actor),rng,'standard'))
  }
  assert.equal(g.players[0].gain,280)
  return g
}
const decisions=steps=>steps.filter(s=>s.decision!==undefined)
function storage(){
  const map=new Map()
  return {getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)}
}
function audit(g,prefix=[]){
  const steps=R.frames(R.record(g)),end=steps.at(-1).table
  assert.deepEqual(steps.flatMap(s=>s.lines),[...prefix,...g.log.map(e=>e.text)])
  assert.deepEqual(end.result,g.result)
  assert.deepEqual(end.view(0),g.view(0))
  assert.deepEqual(end.players.map(p=>p.gain),g.players.map(p=>p.gain))
  for(const {table} of steps){
    assert.equal(H.chips(table.players),g.initial)
    assert.ok(!('deck' in table||'burn' in table||'rng' in table||'shown' in table))
    assert.deepEqual(table.board,g.board.slice(0,table.board.length))
    for(const p of table.players.slice(1)){
      const visible=!p.fold&&(table.done?table.result.show||table.result.winners.includes(p.id):table.runningOut||table.street===3&&table.actor===-1&&steps.some(s=>s.table.runningOut))
      assert.deepEqual(p.cards,visible?g.players[p.id].cards:[])
    }
  }
  return steps
}

test('教学九步拆开交盲、行动和发牌，三个手动决策仅显示当时的牌和代价',()=>{
  const g=teaching(),steps=audit(g),choices=decisions(steps)
  assert.deepEqual(steps.slice(0,10).map(s=>s.table.pot),[5,15,35,35,55,75,90,100,100,120])
  assert.deepEqual(steps[0].table.players[0].cards,[])
  assert.deepEqual(steps[1].table.players[0].cards,['As','Kh'])
  assert.deepEqual(steps[7].table.board,[])
  assert.deepEqual(steps[8].table.board,['Ad','Kc','7s'])
  assert.deepEqual(choices.map(s=>s.table.board.length),[3,4,5])
  assert.deepEqual(choices.map(s=>s.table.pot),[120,140,195])
  assert.deepEqual(choices.map(s=>s.table.legal().call),[20,0,55])
  assert.deepEqual(choices.map(s=>tips.hand(s.table.view(0)).name),['两对','两对','葫芦'])
  assert.deepEqual(steps.filter(s=>s.played!==undefined).map(s=>s.played),['call','call',180])
  assert.deepEqual(steps.at(-2).table.players[5].cards,[])
  assert.deepEqual(steps.at(-1).table.players[5].cards,['7h','7c'])
  assert.equal(steps.at(-1).table.pot,500)
  assert.throws(()=>R.retry(steps[6],R.record(g)))
})

test('替换原局未来牌和摊牌，当时画面与同随机数的重试逐字一致',()=>{
  const data=R.record(teaching()),other=structuredClone(data)
  other.shown[4]=['3h','4d']
  other.board.splice(3,2,'9c','8s')
  const left=R.frames(data),right=R.frames(other)
  assert.deepEqual(left.slice(0,10),right.slice(0,10))
  const a=R.retry(left[9],data,random(123)),b=R.retry(right[9],other,random(123))
  assert.equal(JSON.stringify(a),JSON.stringify(b))
  assert.deepEqual(a.view(0),left[9].table.view(0))
  const cards=[...a.players.flatMap(p=>p.cards),...a.board,...a.burn,...a.deck]
  assert.deepEqual(cards.sort(),[...H.DECK].sort())
  a.act('raise',90)
  finish(a,'fold')
  assert.equal(left[9].table.pot,120)
  assert.equal(left.at(-1).table.players[0].gain,280)
  assert.equal(a.moves[7],90)
  assert.equal(data.moves[7],'call')
  audit(a,left.slice(0,10).flatMap(s=>s.lines))
})

test('玩家直接收池，弃牌者、烧牌、模型内容及私人字段均不进存档',()=>{
  const g=new R.Game()
  assert.throws(()=>R.record(g))
  g.act('raise',980)
  finish(g,'fold')
  const steps=audit(g)
  assert.ok(steps.some(s=>s.lines.some(line=>line.includes('退回未跟注筹码'))))
  assert.equal(steps.at(-1).table.result.refunds[0],960)
  const clean=R.record(g)
  assert.deepEqual(clean.shown,Array(5).fill(null))
  g.players[1].cards=['2d','4d']
  g.log.push({text:'PRIVATE-FREE-TEXT'})
  g.apiKey=g.players[0].phone=g.result.modelReply='PRIVATE-KEY'
  g.deck.reverse()
  assert.deepEqual(R.record(g),clean)
  const store=storage(),book=R.library(store)
  book.finish(g)
  assert.doesNotMatch(store.getItem(R.key),/PRIVATE|deck|burn|rng|model|phone|apiKey|notes|log/)
})

test('多人全下在停止下注时才亮牌，区分烧牌、退回、两层边池和平分零头',()=>{
  const g=new R.Game({tutorial:false,rng:random(431)})
  play(g,950,'fold','call','fold','call','fold','check',15,'call','fold',10,'fold')
  audit(g)
  g.start()
  play(g,30,35,'call',50,'fold','call','call','fold',2875,'call')
  finish(g)
  const steps=audit(g),reveal=steps.findIndex(s=>s.table.runningOut)
  assert.deepEqual(steps[reveal-1].table.players[1].cards,[])
  assert.deepEqual(steps[reveal].table.players[1].cards,g.players[1].cards)
  assert.deepEqual(steps[reveal].table.players[3].cards,[])
  assert.deepEqual(steps.slice(reveal).map(s=>s.table.board.length),[3,4,5,5])
  assert.equal(g.result.refunds[0],1925)
  assert.deepEqual(g.result.pots[1].shares,[[0,23],[4,22]])
  g.start()
  finish(g)
  assert.match(audit(g)[0].lines.join(' '),/补充/)
})

test('连续随机 300 手，逐项对照玩家行动前视角、加注权、重试和结算',()=>{
  const rng=random(712),g=new R.Game({tutorial:false,rng})
  const streets=new Set()
  for(let i=0;i<300;i++){
    if(i)g.start()
    const expected=[]
    while(!g.done){
      if(g.runningOut){g.dealStreet();continue}
      const l=g.legal(),r=rng()
      if(g.actor===0)expected.push(g.view(0))
      if(r<.15&&l.canRaise)g.act('raise',rng()<.25?l.max:l.min)
      else g.act(r<.31&&!l.check?'fold':'call')
    }
    const choices=decisions(audit(g))
    assert.deepEqual(choices.map(s=>s.table.view(0)),expected)
    for(const frame of choices){
      const branch=R.retry(frame,R.record(g),rng)
      streets.add(branch.street)
      assert.deepEqual(branch.view(0),frame.table.view(0))
      assert.equal(branch.burn.length,branch.street)
      finish(branch)
      assert.equal(H.chips(branch.players),g.initial)
      assert.deepEqual(R.frames(R.record(branch)).at(-1).table.result,branch.result)
    }
  }
  assert.equal(streets.size,4)
})

test('分支、标记与原局各自保存，刷新仍可读，按手数淘汰，清空只删除学习记录',()=>{
  const store=storage(),book=R.library(store),g=teaching()
  store.setItem('pine-holdem-prefs','保留')
  const row=book.finish(g),saved=JSON.stringify(row.original)
  const frame=decisions(R.frames(row.original))[0]
  book.toggle(row,frame.decision)
  for(let i=0;i<5;i++){
    const b=R.retry(frame,row.original,random(i))
    b.act('raise',90+i)
    finish(b,'fold')
    book.finish(b,row,frame.decision)
  }
  assert.equal(JSON.stringify(row.original),saved)
  const restored=R.library(store)
  assert.equal(restored.invalid,false)
  assert.deepEqual(restored.rows[0].marks,[7])
  assert.deepEqual(restored.rows[0].branches.map(b=>[b.no,b.at,b.data.moves[7]]),[[5,7,94],[4,7,93],[3,7,92]])
  restored.toggle(restored.rows[0],7)
  assert.deepEqual(restored.rows[0].marks,[])
  for(let i=0;i<23;i++){
    g.start()
    restored.finish(finish(g,'fold'))
  }
  assert.equal(restored.rows.length,20)
  assert.equal(restored.rows.at(-1).id,5)
  assert.equal(R.library(store).rows.length,20)
  restored.clear()
  assert.equal(restored.rows.length,0)
  assert.equal(store.getItem(R.key),undefined)
  assert.equal(store.getItem('pine-holdem-prefs'),'保留')
})

test('拒绝损坏、额外字段、伪造牌张和非法行动，存储被禁或写满时仍可在内存复盘',()=>{
  const g=teaching(),store=storage(),row=R.library(store).finish(g)
  for(const change of [
    o=>o.shown[1]=['Jd','7d'],o=>o.cards[0]='<img>',o=>o.moves[7]=3,
    o=>o.answer='PRIVATE-ANSWER',o=>o.board[4]=o.cards[0],o=>o.moves.length=8
  ]){
    const corrupt=structuredClone(row)
    change(corrupt.original)
    store.setItem(R.key,JSON.stringify([corrupt]))
    const book=R.library(store)
    assert.ok(book.invalid)
    assert.equal(book.rows.length,0)
  }
  store.setItem(R.key,'{')
  assert.ok(R.library(store).invalid)
  const denied=()=>{throw Error('disabled')}
  for(const api of [{getItem:denied,removeItem:denied},{getItem:()=>null,setItem:denied,removeItem:()=>{}}]){
    const book=R.library(api)
    book.finish(g)
    assert.equal(book.temporary,true)
    assert.equal(decisions(R.frames(book.rows[0].original)).length,3)
    book.clear()
    assert.equal(book.rows.length,0)
  }
})

test('离线单文件同步内嵌回放与牌桌，回放代码没有模型或网络依赖',()=>{
  const html=fs.readFileSync(path.join(__dirname,'../开始游戏.html'),'utf8')
  for(const file of ['replay.js','table.js']){
    const src=fs.readFileSync(path.join(__dirname,'../游戏',file),'utf8')
    assert.ok(html.includes('<script>\n'+src+'\n</script>'))
    if(file==='replay.js')assert.doesNotMatch(src,/fetch\(|XMLHttpRequest|PokerOpponents|PokerCoach|https?:/)
  }
})

test('对手直接收池只在最后一帧亮牌，兼容没有赢家底牌的旧记录，拒绝混入弃牌者的牌',()=>{
  const show=require('../游戏/showdown.js')
  for(const match of [false,true]){
    const g=new R.Game({tutorial:false,firstButton:3,rng:random(198),match})
    play(g,'call','fold','fold','fold','fold','call','call','fold')
    assert.equal(g.done,true)
    assert.equal(g.result.show,false)
    const data=R.record(g),steps=audit(g)
    assert.deepEqual(data.shown,[null,null,null,null,g.players[5].cards])
    assert.ok(steps.slice(0,-1).every(s=>!s.table.players[5].cards.length&&show.uncontested(s.table)===null))
    assert.deepEqual(show.uncontested(steps.at(-1).table),show.uncontested(g))
    const legacy={...data,shown:Array(5).fill(null)}
    const last=R.frames(legacy).at(-1).table
    assert.deepEqual(last.result,g.result)
    assert.deepEqual(show.uncontested(last).pocket,[])
    assert.equal(show.uncontested(last).hand,null)
    const book=R.library(storage())
    const row=book.finish(g)
    assert.deepEqual(R.frames(row.original).at(-1).table.players[5].cards,g.players[5].cards)
    data.shown[1]=g.players[2].cards
    assert.throws(()=>R.frames(data),/牌局记录无效/)
  }
})
