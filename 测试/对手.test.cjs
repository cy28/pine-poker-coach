'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const H=require('../游戏/holdem.js')
const AI=require('../游戏/strategy.js')

function random(seed){
  return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
}
const ids=[1,2,3,4,5]
test('加强档会在后位放宽起手牌，面对全下时区分强对子和弱牌',()=>{
  const early=new H.Game({tutorial:false,firstButton:4})
  const late=new H.Game({tutorial:false,firstButton:1})
  while(late.actor!==1)late.act('fold')
  const opening=g=>({...g.view(1),cards:['Ac','6d']})
  assert.equal(AI.choose(opening(early),random(26))[0],'fold')
  assert.notEqual(AI.choose(opening(late),random(26))[0],'fold')
  const g=new H.Game({tutorial:false,firstButton:3})
  g.act('raise',1000)
  const v=g.view(1)
  assert.equal(AI.choose({...v,cards:['Ah','As']},random(26))[0],'call')
  assert.equal(AI.choose({...v,cards:['7c','2d']},random(26))[0],'fold')
})
test('切换本地难度只改变本地决策，保留五人视角和合法行动',()=>{
  const session=require('../游戏/opponents.js').session(''),rng=random(84)
  for(const difficulty of ['strong','standard']){
    const g=new H.Game({tutorial:false,firstButton:3,rng})
    for(let n=0;n<12;n++){
      if(n)g.start()
      while(!g.done){
        if(g.runningOut){g.dealStreet();continue}
        if(g.actor===0){g.act('call');continue}
        const v=g.view(g.actor),before=structuredClone(v)
        const a=AI.choose(v,rng,difficulty)
        assert.deepEqual(v,before)
        session.begin(v,()=>{})
        const {move,source}=session.take(v,difficulty)
        assert.equal(source,'本地')
        for(const [op,to] of [a,move]){
          assert.ok(['fold','raise','call'].includes(op))
          if(op==='raise')assert.ok(v.legal.canRaise&&to>=v.legal.min&&to<=v.legal.max)
          if(v.legal.check)assert.notEqual(op,'fold')
        }
        g.act(...a)
      }
      assert.equal(H.chips(g.players),g.initial)
    }
  }
})
// 只轮换庄位，不改变洗牌顺序。每位对手依次坐在大盲后第一位，拿到相同起手牌。
function firstToAct(id,seed){
  const shuffle=random(seed)
  let button=true
  const g=new H.Game({tutorial:false,rng:()=>{
    if(!button)return shuffle()
    button=false
    return ((id+2)%6+.5)/6
  }})
  assert.equal(g.actor,id)
  return g
}
test('相同的 200 组起手牌，五人都有跟注、加注与弃牌，松紧和主动性有差别',()=>{
  assert.deepEqual(ids.map(i=>[H.NAMES[i],AI.profiles[i].name]),[
    ['James','稳健型'],['Sophia','谨慎型'],['Ethan','进攻型'],['Daniel','灵活型'],['Isabella','跟注型']
  ])
  const stats=ids.map(id=>{
    const counts={fold:0,call:0,raise:0}
    for(let n=0;n<200;n++){
      const g=firstToAct(id,n*3249), v=g.view(id)
      assert.equal(AI.price(v).ratio,10/25)
      const action=AI.choose(v,random(n*7777))
      counts[action[0]]++
      g.act(...action)
    }
    // 防止又按眼前两笔盲注的代价，筛掉几乎所有前位起手牌。
    assert.ok(counts.fold<180&&counts.fold>0&&counts.call>0&&counts.raise>0,H.NAMES[id])
    return counts
  })
  const [james,sophia,ethan,daniel,isabella]=stats
  assert.ok(sophia.fold>james.fold&&james.fold>daniel.fold&&daniel.fold>ethan.fold&&ethan.fold>isabella.fold)
  assert.equal(Math.max(...stats.map(s=>s.call)),isabella.call)
  assert.equal(Math.max(...stats.map(s=>s.raise)),ethan.raise)
})

// 庄在 5 号位，玩家在河牌先行动。保留真实投入与行动权，仅给策略代入待测牌面。
function river(id,shove){
  const g=new H.Game({tutorial:false,rng:()=>.75})
  while(g.street<3)g.act(shove&&g.actor!==0&&g.actor!==id?'fold':'call')
  if(shove)g.act('raise',g.legal().max)
  else while(g.actor!==id)g.act('check')
  assert.equal(g.actor,id)
  return g.view(id)
}
test('六人过牌到自己，强牌主动下注的频率和金额随打法改变',()=>{
  const stats=ids.map(id=>{
    const v={...river(id,false),cards:['Ah','Kh'],board:['Qh','Jh','Th','2s','3s']}
    let count=0,total=0
    for(let n=0;n<200;n++){
      const [move,amount]=AI.choose(v,random(n*7777))
      if(move==='raise'){
        assert.ok(amount>=v.legal.min&&amount<=v.legal.max)
        count++;total+=amount
      }else assert.equal(move,'call') // 无需补差时即过牌
    }
    assert.ok(count>0&&count<200)
    return {count,average:total/count}
  })
  const [james,sophia,ethan,daniel,isabella]=stats
  assert.ok(ethan.count>daniel.count&&daniel.count>james.count&&james.count>Math.max(sophia.count,isabella.count))
  assert.ok(ethan.average>daniel.average&&james.average>sophia.average&&james.average>isabella.average)
})
test('面对河牌全下，公共牌锁定平分时都跟注，可能输掉时仍会弃牌',()=>{
  for(const id of ids){
    const v={...river(id,true),cards:['2s','3s']}
    assert.equal(v.legal.canRaise,false)
    for(const board of [['Ah','Kh','Qh','Jh','Th'],['Ac','Kd','Qs','Jh','Tc']]){
      assert.deepEqual(AI.choose({...v,board},random(71)),['call'])
    }
    assert.deepEqual(AI.choose({...v,board:['Qh','Jc','Th','8d','6s']},random(71)),['fold'])
  }
})

test('逐人逐轮更换玩家、其余对手、弃牌者、烧牌与未来牌，决策视角和行动不变',()=>{
  for(const id of ids){
    const g=firstToAct(id,123), folded=id%5+1
    for(let street=0;street<4;street++){
      while(g.street!==street||g.actor!==id)g.act(g.actor===folded?'fold':'call')
      const v=g.view(id),p=g.players[id]
      assert.deepEqual(v,{
        id,cards:p.cards,board:g.board,pot:g.pot,target:g.target,bet:p.bet,paid:p.paid,
        stack:p.stack,street,button:g.button,opponents:street?4:5,legal:g.legal(),
        seats:g.players.map(({bet,paid,fold,stack})=>({bet,paid,fold,stack}))
      })
      const before=structuredClone(v), move=AI.choose(v,random(53))
      let k=0
      for(const cards of [g.burn,...g.players.filter(q=>q.id!==id).map(q=>q.cards)]){
        for(let j=0;j<cards.length;j++){
          ;[cards[j],g.deck[k]]=[g.deck[k],cards[j]]
          k++
        }
      }
      g.deck.reverse()
      assert.deepEqual(g.view(id),before)
      assert.deepEqual(AI.choose(g.view(id),random(53)),move)
      v.legal.call=-1;v.cards.pop();v.board.push('??');v.seats[0].stack=-1
      assert.deepEqual(g.view(id),before)
    }
  }
})

test('连续 72 手交替弃牌、跟注、加注和全下，换庄、补筹、行动权与摊牌一致',()=>{
  const rng=random(681),g=new H.Game({rng})
  const events=new Set()
  for(let n=0;n<72;n++){
    if(n){
      const button=g.button, balances=g.players.map(p=>p.stack||H.BUY)
      if(g.players.some(p=>!p.stack))events.add('补筹')
      g.start()
      assert.equal(g.button,(button+1)%6)
      assert.equal(g.tutorial,false)
      assert.deepEqual(g.players.map(p=>p.stack+p.paid),balances)
    }
    let turns=0,watching=false
    while(!g.done){
      assert.ok(++turns<250)
      if(g.runningOut){
        events.add('自动发牌')
        g.dealStreet()
      }else if(g.actor===0){
        assert.ok(!watching)
        const l=g.legal()
        if(n%4===0)g.act('fold')
        else if(n%4>=2&&l.canRaise)g.act('raise',n%4===2?l.min:l.max)
        else g.act('call')
        watching=g.players[0].fold||!g.players[0].stack
      }else{
        const v=g.view(g.actor)
        const action=AI.choose(v,rng)
        if(v.legal.check)assert.notEqual(action[0],'fold')
        g.act(...action)
      }
      assert.equal(H.chips(g.players),g.initial)
    }
    events.add(g.result.show?'摊牌':'直接获胜')
    for(const p of g.players)assert.equal(!!g.result.hands[p.id],g.result.show&&!p.fold)
  }
  assert.deepEqual(events,new Set(['补筹','自动发牌','摊牌','直接获胜']))
})

test('多人跟小注时会留下能成顺或同花的牌，遇到反加、大注或短筹码会收紧',()=>{
  for(const match of [true,false]){
    const start=()=>new H.Game({match,tutorial:false,firstButton:3,rng:random(31)})
    const decide=(g,cards=['8s','6s'])=>AI.choose({...g.view(g.actor),cards},random(10))[0]
    const cheap=start()
    cheap.act('call')
    assert.equal(decide(cheap),'call')
    assert.equal(decide(cheap,['7s','2d']),'fold')
    assert.equal(decide(cheap,['Ac','Ad']),'raise')
    const raised=start()
    raised.act('raise',50)
    assert.equal(decide(raised),'fold')
    const reraised=start()
    reraised.act('raise',20)
    reraised.act('raise',30)
    assert.equal(decide(reraised),'fold')
    cheap.players[1].stack=50
    assert.equal(decide(cheap),'fold')
  }
})

test('六人随机开局中有足够多四人以上看翻牌的牌局，也保留单挑和翻牌前获胜',()=>{
  for(const level of ['strong','standard']){
    const count=300
    const sizes=Array(7).fill(0)
    for(let i=0;i<count;i++){
      const g=new H.Game({rng:random(10751+7919*i),match:true,firstButton:i%6})
      const brain=random(23765+184129*i)
      while(!g.street&&!g.done&&!g.runningOut)g.act(...AI.choose(g.view(g.actor),brain,level))
      sizes[g.alive.length]++
    }
    const multi=sizes[4]+sizes[5]+sizes[6]
    assert.ok(multi>=count*.2&&multi<count*.75,level+' '+sizes)
    assert.ok(sizes[2]>0&&sizes[1]>0,level+' '+sizes)
  }
})
