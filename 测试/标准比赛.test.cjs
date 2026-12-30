'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const H=require('../游戏/holdem.js'),M=require('../游戏/match.js'),R=require('../游戏/replay.js')
const lesson=require('../游戏/lesson.js')
const AI=require('../游戏/strategy.js'),policy=require('../游戏/policy.js'),dealing=require('../游戏/dealing.js')
function rng(seed){return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)}
const start=(seed=23)=>new R.Game({firstButton:3,rng:rng(seed),match:true})
function checkdown(g){while(!g.done)g.runningOut?g.dealStreet():g.act('call')}
function totals(g){
  const standings=M.standings(g.players)
  assert.equal(standings.reduce((n,r)=>n+r.total,0),13500)
  assert.equal(standings.reduce((n,r)=>n+r.net,0),0)
  for(const row of standings)assert.equal(row.rank,1+standings.filter(r=>r.total>row.total).length)
}
function replay(g){
  const data=R.record(g),steps=R.frames(data)
  const end=steps.at(-1).table
  assert.deepEqual(end.view(0),g.view(0))
  assert.deepEqual(end.result,g.result)
  assert.deepEqual(end.roundStarts,g.roundStarts)
  assert.deepEqual(end.roundActions,g.roundActions)
  assert.deepEqual(end.lastFull,g.lastFull)
  assert.deepEqual(M.standings(end.players),M.standings(g.players))
  return steps
}
test('标准赛 20 手，每四手涨盲，合法首注和再加门槛同步，未动用的备用金计入名次',()=>{
  const g=start(1),s=M.fresh()
  assert.deepEqual(M.standings(g.players).map(r=>r.total),Array(6).fill(2250))
  assert.throws(()=>M.finish(g,s))
  for(let n=1;n<=20;n++){
    const bb=[10,20,40,80,160][Math.floor((n-1)/4)]
    assert.equal(g.hand,n)
    assert.equal(g.button,(n+2)%6)
    assert.deepEqual([g.sb,g.bb,g.minStep,g.target,g.pot,g.legal().min],[bb/2,bb,bb,bb,bb*1.5,bb*2])
    assert.equal(g.actor,(g.big+1)%6)
    assert.equal(g.roundStarts[0][0],g.actor)
    assert.equal(lesson.limits(g.view(g.actor),g.lastFull).min,bb*2)
    totals(g)
    while(!g.street){
      if(g.actor>0)assert.ok(policy.validPosition(policy.snapshot(g.view(g.actor))))
      g.act('call')
    }
    assert.equal(g.legal().min,bb)
    assert.equal(lesson.limits(g.view(g.actor),g.lastFull).min,bb)
    if(g.actor>0)assert.ok(policy.validPosition(policy.snapshot(g.view(g.actor))))
    checkdown(g);M.track(s,g);totals(g)
    replay(g)
    assert.equal(g.complete,n===20)
    if(n<20){assert.throws(()=>M.finish(g,s));g.start()}
  }
  assert.throws(()=>g.start(),/比赛已经结束/)
  const report=M.finish(g,s)
  assert.equal(report.hand,20)
  assert.equal(report.maxHands,20)
  assert.equal(report.stats.played,20)
  assert.equal(report.players.every(p=>p.reserve===750),true)
  assert.ok(s.best>=0)
  const map=new Map(),storage={setItem:(k,x)=>map.set(k,x),getItem:k=>map.get(k),removeItem:k=>map.delete(k)}
  const book=M.history(storage)
  book.save(report)
  assert.deepEqual(M.history(storage).rows,[report])
  book.save(null)
  assert.equal(M.history(storage).rows.length,0)
})
test('筹码不足时全下仍争池，归零仅转入一次备用，独赢或第 20 手结束才封桌',()=>{
  const g=start(85),s=M.fresh()
  for(let i=1;i<=2;i++){
    assert.equal(g.players[g.actor].reserve,i===1?750:0)
    g.act('raise',g.legal().max)
    while(g.actor>=0)g.act('call')
    assert.equal(g.runningOut,true)
    assert.equal(g.players.filter(p=>!p.fold).length,6)
    assert.equal(g.complete,false)
    checkdown(g);M.track(s,g);totals(g);replay(g)
    assert.equal(g.roundStarts.length,1,'只剩发公共牌时，不再指定先手')
    if(i===1){
      const winners=g.result.winners.slice()
      assert.equal(winners.length,1)
      assert.equal(g.complete,false)
      g.start()
      assert.equal(g.log.filter(e=>e.text.includes('启用备用')).length,5)
      for(const p of g.players){
        assert.equal(p.reserve,winners.includes(p.id)?750:0)
        assert.equal(p.stack+p.paid,winners.includes(p.id)?9000:750)
      }
    }
  }
})
function resume(g,stacks,prevBB,hand=16){
  g.hand=hand;g.done=true;g.big=prevBB
  g.players.forEach((p,i)=>{p.stack=stacks[i];p.reserve=0;p.paid=0})
  g.start()
}
test('跳过淘汰席，单挑庄位兼小盲，翻牌前先行动，翻牌后大盲先行动，发牌和重试都跳空位',()=>{
  const g=start()
  resume(g,[10000,0,0,3500,0,0],0)
  assert.deepEqual([g.button,g.small,g.big,g.actor],[0,0,3,0])
  assert.deepEqual(g.roundStarts,[[0,3]])
  assert.deepEqual(g.dealOrder,[3,0])
  assert.deepEqual(dealing.openingPlan(g.button,240,g.dealOrder).cards.map(t=>t.seat),[3,0,3,0])
  assert.equal(g.deck.length,48)
  assert.equal(g.legal().min,320)
  assert.deepEqual([lesson.limits(g.view(0),g.lastFull).cost,lesson.limits(g.view(0),g.lastFull).max],[240,10000])
  g.act('call');g.act('check')
  assert.equal(g.actor,3)
  assert.deepEqual(g.roundStarts[1],[3,0])
  assert.equal(lesson.limits(g.view(3),g.lastFull).min,160)
  checkdown(g);totals(g)
  const step=replay(g).find(x=>x.decision===0),branch=R.retry(step,R.record(g),rng(12))
  assert.equal(branch.bb,160)
  assert.equal(branch.deck.length,48)
  assert.ok(branch.players.every(p=>p.cards.length===(p.out?0:2)))
  branch.act('raise',320);checkdown(branch);replay(branch)
  g.start()
  assert.deepEqual([g.button,g.small,g.big,g.actor],[3,3,0,3])
})
test('已无备用的最后两人比完自动结束，禁止开第 21 手或复活出局者',()=>{
  const g=start()
  resume(g,[6750,0,0,6750,0,0],0,7)
  g.act('raise',6750);checkdown(g);totals(g)
  assert.equal(g.complete,true)
  assert.equal(M.standings(g.players)[0].total,13500)
  assert.throws(()=>g.start())
  replay(g)
})
test('玩家淘汰后按本地打法结算余局，不动最后一手，资产与排名准确',()=>{
  const g=start()
  resume(g,[1,0,0,12500,999,0],3)
  g.players[0].cards=['2c','7d']
  for(const p of g.players.slice(1))if(!p.out)p.cards=p.id===3?['Ac','Ad']:['Ks','Kh']
  g.deck=['6d','7c','8h','Jh','3s','4d','9s','9h'].reverse()
  checkdown(g)
  assert.equal(g.players[0].stack,0)
  assert.equal(g.complete,false)
  const s=M.fresh();s.played=16;M.track(s,g)
  const before=R.record(g)
  const report=M.finish(g,s,'strong')
  assert.deepEqual(R.record(g),before)
  assert.equal(report.players[0].stack,0)
  assert.ok(report.hand===20||report.players.filter(p=>p.stack).length===1)
  totals(report)
})
test('随机比赛中检查涨盲、丢牌、短码全下、边池、人数变化、历史回放一致',()=>{
  const r=rng(7601)
  let out=0,short=0
  for(let i=0;i<60;i++){
    const g=start(i*19034+1)
    do{
      if(g.done)g.start()
      const seats=g.dealOrder
      if(seats.length<6)out++
      if(g.players[g.big].bet<g.bb)short++
      assert.equal(seats.length,new Set(seats).size)
      assert.ok(g.players.every(p=>p.out===!seats.includes(p.id)))
      assert.equal(g.players.flatMap(p=>p.cards).length,2*seats.length)
      let k=0
      while(!g.done){
        assert.ok(++k<350)
        totals(g)
        if(g.runningOut){g.dealStreet();continue}
        const v=g.view(g.actor),l=v.legal
        assert.ok(!g.players[g.actor].out)
        if(g.actor)assert.ok(policy.validPosition(policy.snapshot(v)))
        if(l.canRaise&&r()<.12)g.act('raise',r()<.55?l.min:l.max)
        else if(r()<.17)g.act('fold')
        else if(i%12===0)g.act(...AI.choose(v,r))
        else g.act('call')
      }
      totals(g)
      if(!g.players[0].out)replay(g)
    }while(!g.complete)
    assert.ok(g.hand<=20)
  }
  assert.ok(out>0&&short>0)
})
test('单挑交盲即全下，直接发公共牌，无需玩家操作，回放保留已亮的牌',()=>{
  const g=start()
  resume(g,[1,0,0,13499,0,0],0)
  assert.equal(g.runningOut,true)
  assert.equal(g.legal(),null)
  assert.deepEqual(g.moves,[])
  assert.equal(g.pot,2)
  const visible=g.players[3].cards.slice()
  checkdown(g)
  const frames=replay(g)
  const first=frames.find(f=>f.table.runningOut)
  assert.deepEqual(first.table.players[3].cards,visible)
  assert.equal(g.result.refunds[3],159)
  totals(g)
})
test('比赛战绩和自由练习分开，未用备用纳入总资产，相同资产并列，浏览器禁用存储时仍可结算',()=>{
  const free=new R.Game({tutorial:false,firstButton:3,rng:rng(12)})
  for(let n=1;n<=33;n++){
    if(free.done)free.start()
    assert.equal(free.complete,false)
    assert.equal(free.bb,10)
    assert.ok(free.players.every(p=>p.reserve===0&&!p.out))
    checkdown(free)
    assert.equal(R.record(free).reserves,undefined)
  }
  const rs=M.standings([{id:0,stack:3000,paid:0,reserve:0},{id:1,stack:2250,paid:0,reserve:750},{id:2,stack:2150,paid:0,reserve:750}])
  assert.deepEqual(rs.map(r=>r.rank),[1,1,3])
  const book=M.history({getItem:()=>{throw Error('disabled')}})
  const g=start(1),s=M.fresh()
  while(!g.complete){
    if(g.done)g.start()
    checkdown(g);M.track(s,g)
  }
  for(let i=0;i<11;i++)book.save(M.finish(g,s))
  assert.equal(book.temporary,true)
  assert.equal(book.rows.length,10)
  assert.equal(book.rows[0].stats.played,20)
  assert.deepEqual(Object.keys(book.rows[0].players[0]).sort(),['id','paid','reserve','stack'])
})

test('新赛制每人 1,500 上桌与 750 备用，旧赛果和复盘沿用当场本金，拒绝混用两种备用额',()=>{
  assert.deepEqual([M.buy,M.reserve,M.capital,H.MATCH.total],[1500,750,2250,13500])
  const g=start()
  assert.ok(g.players.every(p=>p.stack+p.paid===1500&&p.reserve===750))
  checkdown(g)
  const original=R.record(g)
  const legacy={...original,stacks:Array(6).fill(2000),reserves:Array(6).fill(2000)}
  delete legacy.maxHands
  const steps=R.frames(legacy)
  const branch=R.retry(steps.find(s=>s.decision===0),legacy,rng(55))
  checkdown(branch)
  for(const hand of [steps.at(-1).table,branch]){
    assert.equal(hand.format.total,24000)
    assert.equal(M.standings(hand.players).reduce((n,p)=>n+p.net,0),0)
  }
  const mixed=structuredClone(legacy)
  mixed.stacks[0]+=1250
  mixed.reserves[0]=750
  assert.throws(()=>R.frames(mixed),/记录无效/)
  const report=({stacks,reserves})=>({hand:30,time:23,stats:{...M.fresh(),played:30},
    players:stacks.map((stack,id)=>({id,stack,paid:0,reserve:reserves[id]}))})
  const valid=[report(legacy),report(original)]
  const book=M.history({getItem:()=>JSON.stringify([...valid,report(mixed)])})
  assert.deepEqual(book.rows,valid)
  for(const row of book.rows)assert.ok(M.standings(row.players).every(r=>r.net===0))
})

test('同为 13,500 的旧 30 手与新 20 手分别涨盲，旧局仍能回放并重试到第 30 手',()=>{
  const g=start(22)
  checkdown(g)
  const data=R.record(g)
  assert.equal(data.maxHands,20)
  const old={...data}
  delete old.maxHands
  for(const [record,hand,bb,last] of [[old,5,10,false],[data,5,20,false],[old,20,80,false],[data,20,160,true],
    [old,25,160,false],[old,30,160,true]]){
    const row={...record,hand}
    const steps=R.frames(row)
    const first=steps.find(s=>s.decision===0)
    assert.equal(first.table.bb,bb)
    assert.equal(first.table.legal().call,bb)
    assert.equal(steps.at(-1).table.complete,last)
    const branch=R.retry(first,row,rng(120))
    checkdown(branch)
    const next=R.record(branch)
    assert.equal(next.maxHands,record===old?30:20)
    assert.equal(R.frames(next).at(-1).table.complete,last)
  }
  assert.throws(()=>R.frames({...data,hand:21}),/无效/)
  assert.throws(()=>R.frames({...data,maxHands:25}),/无效/)
  assert.throws(()=>R.frames({...old,hand:31}),/无效/)
  const current={maxHands:20,time:123,hand:20,stats:{...M.fresh(),played:20},
    players:data.stacks.map((stack,id)=>({id,stack,reserve:data.reserves[id],paid:0}))}
  const legacy={...current,hand:30,stats:{...M.fresh(),played:30}}
  delete legacy.maxHands
  const list=[current,legacy,{...legacy,maxHands:20},{...current,maxHands:30},{...legacy,maxHands:24}]
  const book=M.history({getItem:()=>JSON.stringify(list)})
  assert.deepEqual(book.rows,[current,legacy])
  assert.deepEqual(book.rows.map(r=>M.reportFormat(r).level),[4,6])
})
