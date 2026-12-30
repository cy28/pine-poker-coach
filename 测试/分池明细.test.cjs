'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const H=require('../游戏/holdem.js')
const lesson=require('../游戏/lesson.js')
const R=require('../游戏/replay.js')
const S=require('../游戏/showdown.js')
const payout=require('../游戏/payout.js')

const sum=xs=>xs.reduce((a,b)=>a+b,0)
const end=data=>R.frames(data).at(-1).table
const render=table=>payout.render(table,{
  who:id=>H.NAMES[id],fmt:String,tiny:cards=>cards.join(' '),btn:(key,text)=>text
})
function audit(game){
  const r=game.result
  const b=S.settlement(game)
  assert.equal(b.total,sum(r.paid))
  assert.equal(b.refund,sum(r.refunds))
  assert.equal(b.distributed,sum(r.wins))
  assert.equal(b.distributed+b.refund,b.total)
  assert.equal(sum(b.rows.map(x=>x.net)),0)
  for(const row of b.rows){
    const i=row.id
    assert.equal(sum(b.pools.map(p=>p.contributions[i])),row.cost)
    assert.equal(row.paid,row.cost+row.refund)
    assert.equal(row.net,game.players[i].gain)
    assert.equal(sum(b.pools.map(p=>p.shares.find(([seat])=>seat===i)?.[1]||0)),row.won)
  }
  for(const [i,p] of b.pools.entries()){
    assert.equal(p.amount,sum(p.contributions))
    assert.equal(p.amount,sum(p.shares.map(([,n])=>n)))
    assert.ok(p.winners.every(id=>p.eligible.includes(id)))
    assert.ok(p.eligible.every(id=>p.contributions[id]>0&&!game.players[id].fold))
    if(game.layers)assert.deepEqual([...p.eligible].sort(),game.layers[i].eligible)
  }
  return b
}

test('第七课的三个投入 30、70、70 分成主池 90 和边池 80，最大的一对 A 只能拿主池',()=>{
  const g=end(lesson.poolExample)
  assert.equal(S.hadAllIn(g),true)
  const b=audit(g)
  assert.deepEqual(b.pools.map(p=>p.contributions),[[30,30,30,0,0,0],[0,40,40,0,0,0]])
  assert.deepEqual(b.pools.map(p=>p.eligible),[[0,1,2],[1,2]])
  assert.deepEqual(b.pools.map(p=>p.shares),[[[0,90]],[[1,80]]])
  assert.deepEqual(b.rows.map(p=>p.net),[60,10,-70,0,0,0])
  assert.deepEqual(b.rows.map(p=>p.state),['全下','全下','全下','弃牌','弃牌','弃牌'])
  assert.match(render(g),/2 人 × 40 ＝ 80/)
})

test('盲注弃牌仍进主池，不生成额外的边池。全下后退回 40 不计获池',()=>{
  const g=end({...lesson.poolExample,button:3,stacks:[30,70,110,1000,1000,1000],moves:[30,70,110,'fold','fold','fold']})
  const b=audit(g)
  assert.equal(b.total,225)
  assert.equal(b.distributed,185)
  assert.deepEqual(b.pools.map(p=>p.contributions),[[30,30,30,0,5,10],[0,40,40,0,0,0]])
  assert.deepEqual(b.rows[2],{id:2,state:'全下',paid:110,refund:40,cost:70,won:0,net:-70})
  assert.equal(b.rows[4].net,-5)
  assert.match(render(g),/退回 Sophia 40/)
})

test('两层边池、平分零头与退款逐笔复算，回放只用已公布结果',()=>{
  let seed=431
  const g=new R.Game({tutorial:false,rng:()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)})
  function play(...moves){
    for(const m of moves)typeof m==='number'?g.act('raise',m):g.act(m)
    while(g.runningOut)g.dealStreet()
  }
  assert.equal(S.settlement(g),null)
  assert.equal(render(g),'')
  play(950,'fold','call','fold','call','fold','check',15,'call','fold',10,'fold')
  g.start()
  play(30,35,'call',50,'fold','call','call','fold',2875,'call')
  const b=audit(g)
  assert.equal(b.refund,1925)
  assert.deepEqual(b.pools.map(p=>p.oddTo),[[],[0],[]])
  assert.deepEqual(b.pools[1].shares,[[0,23],[4,22]])
  assert.deepEqual(audit(end(R.record(g))),b)
  assert.match(render(g),/各分 22.*多得 1 枚/)
})

test('无摊牌时能列出唯一获池者。旧局没保存赢家底牌时也能对账',()=>{
  const g=end({...lesson.poolExample,button:3,board:[],stacks:Array(6).fill(1000),
    shown:Array(5).fill(null),moves:['fold','fold','fold','fold','fold']})
  const b=audit(g)
  assert.equal(S.hadAllIn(g),false)
  assert.deepEqual(b.pools[0].eligible,[5])
  assert.deepEqual(b.pools[0].contributions,[0,0,0,0,5,5])
  assert.equal(b.rows[5].refund,5)
  assert.doesNotMatch(render(g),/底牌|As Ah|undefined/)
})

test('比赛中之前淘汰、当手全下、当手弃牌分开标记，未启用的备用不计投入',()=>{
  const g=end({...lesson.poolExample,stacks:[30,70,70,15830,0,0],reserves:[2000,2000,2000,2000,0,0],moves:['fold',30,70,'call']})
  const b=audit(g)
  assert.equal(b.total,170)
  assert.deepEqual(b.rows.map(p=>p.state),['全下','全下','全下','弃牌','未参赛','未参赛'])
})

test('连续 400 手对照引擎的可争席位、分池金额、个人收支和回放数据',()=>{
  let seed=343
  const rng=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const g=new R.Game({tutorial:false,rng})
  let multi=0
  for(let n=0;n<400;n++){
    if(n)g.start()
    while(!g.done){
      if(g.runningOut){g.dealStreet();continue}
      const l=g.legal(),x=rng()
      if(l.canRaise&&x<.28)g.act('raise',x<.13?l.max:Math.min(l.max,l.min+Math.floor(30*rng())))
      else g.act(x>.73&&l.call?'fold':'call')
    }
    const b=audit(g)
    if(b.pools.length>1)multi++
    assert.deepEqual(S.settlement(end(R.record(g))),b)
  }
  assert.ok(multi>60)
})
