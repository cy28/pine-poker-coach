'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const H=require('../游戏/holdem.js')
const lesson=require('../游戏/lesson.js')
const replay=require('../游戏/replay.js')
const showdown=require('../游戏/showdown.js')
const hand=text=>H.evaluate(text.split(' '))
function play(g,...moves){
  for(const m of moves)typeof m==='number'?g.act('raise',m):g.act(m)
}

test('本轮先手和起始座次独立于当前顺序，电脑先行动时留出看牌时间',()=>{
  const g=lesson.create()
  assert.deepEqual(g.roundStarts,[[0,1,2,3,4,5]])
  g.act('call')
  assert.equal(lesson.actionDelay(g,3000),3000)
  while(!g.street)g.act(...lesson.reply(g))
  assert.deepEqual(g.roundStarts,[[0,1,2,3,4,5],[5,0]])
  assert.deepEqual([240,3000,5000].map(speed=>lesson.actionDelay(g,speed)),[1400,5000,7000])
  assert.equal(lesson.actionDelay(g,3000,false,true),680)
  g.act('call')
  assert.deepEqual(lesson.turnOrder(g),[0])
  assert.deepEqual(g.roundStarts[1],[5,0])
  g.act('raise',10)
  assert.deepEqual(lesson.turnOrder(g),[5])
  assert.equal(lesson.actionDelay(g,3000),3000)
  g.act('call')
  assert.deepEqual(g.roundStarts[2],[5,0])
})

test('连续快进沿用初版节奏，跨四轮和下一手，关闭后恢复原来的首位等待',()=>{
  const g=lesson.create()
  const wait=(fast=true)=>lesson.actionDelay(g,5000,false,fast)
  for(let s=0;s<4;s++){
    for(let n=0;n<6;n++){
      assert.equal(g.street,s)
      assert.equal(wait(),680)
      assert.equal(wait(false),n?5000:7000)
      g.act('call')
    }
  }
  assert.ok(g.done)
  g.start()
  assert.equal(g.actor,1)
  assert.equal(wait(),680)
  assert.equal(wait(false),7000)
  g.act('raise',g.legal().max)
  while(g.actor>=0)g.act('call')
  assert.equal(g.runningOut,true)
  assert.equal(wait(),680)
})

test('行动步数保留已经走过的座位，大小盲不占步，换轮重置并能看到上一轮最后一位',()=>{
  const g=lesson.create(),track=()=>lesson.timeline(g)
  assert.equal(track().last,null)
  assert.deepEqual(track().badges.map(b=>b.number),[1,2,3,4,5,6])
  play(g,'call','fold')
  assert.deepEqual(track().badges.map(b=>b.state),['past','past','now','next','later','later'])
  assert.deepEqual(track().last,{id:1,number:2,street:0,action:'弃牌'})
  play(g,'fold','fold','fold','call')
  assert.deepEqual(track().last,{id:5,number:6,street:0,action:'过牌'})
  assert.equal(track().badges[5].number,1)
  assert.equal(track().badges[0].number,2)
  assert.ok(!track().badges[1])
  g.act('check')
  assert.equal(track().badges[0].number,2)
  assert.deepEqual(track().last,{id:5,number:1,street:1,action:'过牌'})
  g.act('raise',15)
  assert.deepEqual(track().badges[5],{number:3,state:'now'})
  assert.deepEqual(track().played,[{id:5,action:'过牌'},{id:0,action:'下注 15'}])
})

test('再加注按实际步骤排到第七步，弃牌结束后能查最后一步，下一手不串记录',()=>{
  const g=lesson.create()
  play(g,30,'fold','fold','fold','fold',50)
  const t=lesson.timeline(g)
  assert.deepEqual(t.badges[0],{number:7,state:'now'})
  assert.deepEqual(t.played[0],{id:0,action:'加注至 30'})
  assert.deepEqual(t.last,{id:5,number:6,street:0,action:'加注至 50'})
  g.act('fold')
  assert.equal(lesson.timeline(g).last.number,7)
  assert.deepEqual(lesson.timeline(g).order,[])
  g.start()
  assert.equal(lesson.timeline(g).last,null)
  assert.deepEqual(g.roundActions,[[]])
})

test('名牌保留本轮每席最近的决定，重新排队不覆盖，换轮与结算才清空',()=>{
  const g=lesson.create(),track=()=>lesson.timeline(g)
  assert.deepEqual(track().latest,[]) // 大小盲还未行动
  play(g,'call','call',45,'fold','fold','fold')
  const first=track()
  assert.equal(g.actor,0)
  assert.deepEqual(first.latest.map(e=>e.action),['跟注 10','跟注 10','加注至 45','弃牌','弃牌','弃牌'])
  assert.equal(first.badges[0].number,7)
  g.act('call')
  assert.equal(track().latest[0].action,'跟注 35')
  assert.equal(track().latest[1].action,'跟注 10')
  assert.equal(track().played[0].action,'跟注 10')
  g.act('call')
  assert.equal(g.street,1)
  assert.deepEqual(track().latest,[])
  assert.equal(g.roundActions[0].length,8)
  play(g,'check',25,'fold')
  assert.equal(track().latest[0].action,'过牌')
  assert.equal(track().latest[1].action,'下注 25')
  assert.equal(track().latest[2].action,'弃牌')
  assert.equal(track().latest[3],undefined)
  g.act('fold')
  assert.ok(g.done)
  assert.deepEqual(track().latest,[])
  assert.equal(track().last.action,'弃牌')
})

test('全下保留真实加注总额或跟注差额，自动发牌前清空名牌，回放同样记录',()=>{
  const g=new replay.Game({tutorial:false,firstButton:3})
  play(g,1000,'fold','fold','fold','call')
  const {latest}=lesson.timeline(g)
  assert.deepEqual(latest[0],{id:0,action:'加注至 1000',all:true})
  assert.deepEqual(latest[4],{id:4,action:'跟注 995',all:true})
  assert.equal(g.act('call'),'全下 1000')
  assert.deepEqual(g.roundActions[0][5],{id:5,action:'跟注 990',all:true})
  assert.deepEqual(lesson.timeline(g).latest,[])
  while(g.runningOut)g.dealStreet()
  const frames=replay.frames(replay.record(g))
  assert.deepEqual(frames.at(-1).table.roundActions,g.roundActions)
})

test('行动与盲注的中英文对照不受金额影响',()=>{
  assert.deepEqual(['过牌','跟注 35','下注 20','加注','加注至 10000','弃牌','全下 990','小盲 SB','大盲 BB','庄位 D','半池','满池'].map(lesson.english),
    ['Check','Call','Bet','Raise','Raise','Fold','All-in','Small Blind','Big Blind','Dealer','Half Pot','Pot'])
})

test('加到 30 后被加到 50，最低总额 70、再投 40，换轮后从大盲重新计算',()=>{
  const g=lesson.create(),limits=()=>lesson.limits(g.view(g.actor),g.lastFull)
  assert.equal(limits().min,20)
  play(g,30,'fold','fold','fold','fold',50)
  assert.deepEqual(g.lastFull,{from:30,to:50})
  const a=limits()
  assert.deepEqual([a.step,a.min,a.max,a.cost],[20,70,1000,40])
  assert.equal(a.equation,'50 ＋ 20 = 70')
  assert.match(a.source,/从 30 加到 50/)
  assert.deepEqual(g.roundStarts[0],[0,1,2,3,4,5])
  g.act('call')
  assert.equal(g.lastFull,null)
  assert.deepEqual([limits().min,limits().max],[10,950])
  g.act('raise',15)
  assert.deepEqual([limits().step,limits().min,limits().cost],[15,30,30])
})

test('不足额全下单独解释，沿用上次完整加幅，不能再加时不展示虚假范围',()=>{
  const g=lesson.create()
  g.players[1].stack=35
  play(g,30,35)
  const a=lesson.limits(g.view(g.actor),g.lastFull)
  assert.deepEqual([a.step,a.min,a.max],[20,55,1000])
  assert.match(a.source,/不足额全下/)
  play(g,'fold','fold','fold','call')
  assert.match(lesson.limits(g.view(0),g.lastFull).why,/涨幅不足/)
  const h=lesson.create()
  play(h,995,'fold','fold','fold','fold','call')
  const b=lesson.limits(h.view(h.actor),h.lastFull)
  assert.deepEqual([b.short,b.max,b.min,b.full],[true,5,5,10])
  h.act('raise',5)
  assert.equal(lesson.limits(h.view(0),h.lastFull).canRaise,false)
})

test('四轮由玩家选择，事后讲解只用行动前视角，不读暗牌，比较当时可选的打法',()=>{
  const g=lesson.create()
  const expected=[['跟注 10','加到 20'],['过牌','下注 10'],['跟注 10','加到 20'],['跟注 20','加到 40']]
  for(let i=0;i<4;i++){
    assert.equal(g.actor,0)
    const before=JSON.stringify(g)
    const move=i===3?'raise':'call'
    const view=g.view(0),note=lesson.explain(view,move,40)
    assert.deepEqual(note.options.map(a=>a.label),['弃牌',...expected[i]])
    assert.deepEqual(note.cards,[...view.cards,...view.board])
    assert.deepEqual([note.cost,note.left],[[10,990],[0,990],[10,980],[40,940]][i])
    assert.equal(JSON.stringify(g),before)
    g.act(move,40)
    while(!g.done&&g.actor!==0)g.act(...lesson.reply(g))
    assert.deepEqual(lesson.explain(view,move,40),note)
  }
  assert.equal(g.players[0].gain,65)
  const [mine,,,,,other]=g.result.hands
  const view=showdown.compare(mine,other)
  assert.equal(view.headline,'三张 A > 三张 7')
  assert.deepEqual(view.marks,[['As','Ad','Ah'],['7h','7c','7s']])
  assert.deepEqual(showdown.pots(g.result)[0].eligible,[0,5])
})

test('不同牌型先比类别，同类按关键点数标牌，葫芦也能由对子决定胜负',()=>{
  const cases=[
    ['As Ah Ac Js Jh','Ks Qs 9s 8s 7s','葫芦 > 同花','AAAJJ','KQ987'],
    ['Ac Ad Ah 9c 9s','As Ad Ah 8s 8h','一对 9 > 一对 8','99','88'],
    ['Qc Qd Qh Qs 9s','Qc Qd Qh Qs 7s','9 > 7','9','7'],
    ['Ac Ah 6d 6s 5d','As Ad 5h 5s Kc','一对 6 > 一对 5','66','55'],
    ['Kc Kd 6s 6h Qc','Kh Ks 6c 6d 9d','Q > 9','Q','9'],
    ['As Ah Ks Qs Tc','Ac Ad Kh Qd 9c','10 > 9','T','9'],
    ['As Ks Js 8s 5s','Ah Kh Jh 8h 4h','5 > 4','5','4'],
    ['6d 5c 4d 3c 2d','Ac 2d 3c 4h 5d','6 > 5','6','5'],
    ['Tc 9c 8c 7c 6c','9s 8s 7s 6s 5s','10 > 9','T','9'],
    ['Ah Kd Qc Ts 4d','Ac Ks Jd Th 8c','Q > J','Q','J'],
    ['9h 9s 9d 4d 3c','8s 8h 8d As Qd','三张 9 > 三张 8','999','888']
  ]
  for(const [a,b,title,x,y] of cases){
    const result=showdown.compare(hand(a),hand(b))
    assert.equal(result.headline,title)
    assert.deepEqual(result.marks.map(cards=>cards.map(c=>c[0]).join('')),[x,y])
  }
})

test('同点不同花色平分，皇家同花顺也不比花色。无人跟注不进入多人比牌',()=>{
  for(const [a,b] of [['As Ks Qs Js Ts','Ah Kh Qh Jh Th'],['As Ac 9h 6h 4c','Ah Ad 9s 6c 4s']]){
    const result=showdown.compare(hand(a),hand(b))
    assert.equal(result.headline,'平手')
    assert.deepEqual(result.marks,[[],[]])
  }
  const g=new H.Game({tutorial:false,firstButton:3})
  play(g,100,'fold','fold','fold','fold','fold')
  assert.equal(g.result.show,false)
  assert.deepEqual(showdown.pots(g.result),[])
})

test('多池分别比牌，退回不计入边池，回放对照结果和实战相同',()=>{
  let seed=431
  const g=new replay.Game({tutorial:false,rng:()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)})
  play(g,950,'fold','call','fold','call','fold','check',15,'call','fold',10,'fold')
  g.start()
  play(g,30,35,'call',50,'fold','call','call','fold',2875,'call')
  while(g.runningOut)g.dealStreet()
  const pools=showdown.pots(g.result)
  assert.deepEqual(pools.map(p=>p.eligible.slice().sort()),[[0,1,2,4],[0,1,4],[0,1]])
  assert.deepEqual(pools.map(p=>p.shares),[[[2,180]],[[0,23],[4,22]],[[0,1900]]])
  assert.deepEqual(showdown.pots(replay.frames(replay.record(g)).at(-1).table.result),pools)
})

test('首手顺序示例与引擎一致，庄位轮转后跟着大盲或庄位顺时针行动',()=>{
  const {orders,turnOrder}=lesson
  for(let button=0;button<6;button++){
    const g=new H.Game({tutorial:false,firstButton:button})
    for(let round=0;round<4;round++){
      const first=((round===0?g.big:g.button)+1)%6
      const seats=Array.from({length:6},(_,i)=>(first+i)%6)
      if(button===3)assert.deepEqual(seats,orders[round?1:0].ids)
      for(let i=0;i<6;i++){
        assert.deepEqual(turnOrder(g),seats.slice(i))
        assert.equal(g.actor,seats[i])
        g.act('call')
      }
    }
    assert.deepEqual(turnOrder(g),[])
  }
  const g=lesson.create()
  play(g,'call','fold','fold','fold','fold','call')
  assert.deepEqual(turnOrder(g),orders[2].ids)
  const r=lesson.create()
  play(r,'call',30)
  assert.deepEqual(turnOrder(r),[2,3,4,5,0])
  play(r,'fold','fold','fold','fold')
  assert.deepEqual(turnOrder(r),[0])
  assert.equal(r.legal().call,20)
  assert.deepEqual([0,1,r.actor],orders[3].ids)
})

test('七个课程可分别进入，各有两道独立练习，每个选择都有自己的讲解',()=>{
  const {courses}=lesson
  assert.equal(courses.length,7)
  assert.deepEqual(courses.flatMap(c=>c.pages),[1,2,3,4,5,6,7,8,9,10,11])
  for(const c of courses){
    assert.equal(c.questions.length,2)
    for(const q of c.questions){
      assert.equal(new Set(q.answers.map(a=>a[0])).size,3)
      assert.equal(new Set(q.answers.map(a=>a[1])).size,3)
      for(const [label,note] of q.answers)assert.ok(label&&note.length>8)
    }
  }
  assert.equal(H.evaluate(courses[0].questions[0].cards).name,'两对')
})

test('第七课全下练习按实际牌局核对未跟齐的退款与河牌对手全下后的跟注额',()=>{
  const course=lesson.courses[6]
  assert.equal(course.title,'全下 All-in')
  assert.deepEqual(course.pages,[10,11])
  const [short,river]=course.questions.map(q=>Object.fromEntries(q.answers))
  const a=lesson.create()
  a.players[0].stack=40
  a.players[1].stack+=960
  play(a,'call','fold','fold','fold','fold',60)
  assert.deepEqual([a.actor,a.players[0].bet,a.legal().due,a.legal().call],[0,10,50,30])
  assert.equal(a.legal().canRaise,false)
  a.act('call')
  assert.equal(a.players[0].paid,40)
  assert.deepEqual(a.layers.at(-1),{amount:20,eligible:[5],refund:true})
  assert.match(short['全下 30'],/10 ＋ 30 = 40.*60 − 40 = 20.*退/)
  assert.match(short['跟注 50'],/60 − 10 = 50.*全下 30/)
  assert.match(short['弃牌'],/保留.*30/)

  const b=lesson.create()
  b.players[0].stack=110
  b.players[5].stack=20
  b.players[1].stack+=890+970
  play(b,'call','fold','fold','fold','fold','check','check','check','check','check',20)
  assert.deepEqual([b.street,b.actor,b.alive.length,b.players[5].stack],[3,0,2,0])
  assert.deepEqual([b.players[0].stack,b.legal().call,b.legal().canRaise],[100,20,false])
  b.act('call')
  assert.ok(b.done&&b.result.show)
  assert.equal(b.players[0].stack-b.result.wins[0],80)
  assert.match(river['跟注 20'],/摊牌.*100 − 20 = 80/)
  assert.match(river['全下 100'],/没有人.*跟 20/)
  assert.match(river['弃牌'],/保留.*100.*放弃底池/)
})

test('实战顺序跳过全下与弃牌，未结算不补筹，下一手只给余额为零的座位补足',()=>{
  const g=new replay.Game({tutorial:false,firstButton:3,rng:()=>.26})
  for(let i=0;i<6;i++){
    assert.deepEqual(lesson.turnOrder(g),Array.from({length:6-i},(_,k)=>i+k))
    g.act(i===0?'raise':i===1?'fold':'call',1000)
    assert.equal(g.players[0].stack,0)
  }
  assert.equal(g.runningOut,true)
  assert.deepEqual(lesson.turnOrder(g),[])
  while(!g.done)g.dealStreet()
  const prev=g.players.map(p=>p.stack)
  assert.ok(prev.some(n=>n===0))
  assert.equal(prev[1],1000)
  g.start()
  assert.deepEqual(g.stacks,prev)
  assert.deepEqual(g.players.map(p=>p.stack+p.bet),prev.map(n=>n||H.BUY))
  assert.equal(g.log.filter(e=>e.text.includes('补充')).length,prev.filter(n=>n===0).length)
  assert.deepEqual(lesson.turnOrder(g),[1,2,3,4,5,0])
})

test('半池和满池先算跟齐后的底池，快捷键区分本轮总额和这次再投',()=>{
  const size=(v,key)=>lesson.potSize(v,key)
  const both=v=>['half','pot'].map(k=>size(v,k).to)
  for(const [i,v] of lesson.potExamples.entries()){
    assert.deepEqual(both({...v,legal:{call:v.target-v.bet,min:v.min,max:H.BUY}}),[[20,40],[40,70],[23,35]][i])
  }
  const g=lesson.create(),snapshot=JSON.stringify(g)
  assert.deepEqual(both(g.view(0)),[23,35])
  assert.match(lesson.explain(g.view(0),'raise',23,'half').context,/半池取整 13.*投入 23/)
  assert.match(lesson.explain(g.view(0),'raise',35,'pot').context,/满池 25.*投入 35/)
  assert.equal(JSON.stringify(g),snapshot)
  play(g,30,'fold','fold','fold','fold',50)
  const s=size(g.view(0),'half')
  assert.deepEqual([s.base,s.add,s.to,s.cost],[105,53,103,73])
  assert.match(lesson.explain(g.view(0),'raise',103,'half').context,/已投 30.*再加到 50.*半池取整 53.*投入 73/)
  assert.deepEqual(both(g.view(0)),[103,155])
  play(g,70,'call','call')
  assert.deepEqual(both(g.view(0)),[73,145])
  const short=lesson.create()
  play(short,995,'fold','fold','fold','fold','call','call')
  assert.deepEqual(both(short.view(0)),[5,5])
  assert.match(size(short.view(0),'pot').cap,/只够到 5/)
})

test('第六课大盲仅再加一次，面对再加可弃牌、跟齐、再加，其他练习保持原样',()=>{
  function scenario(amount,option){
    const g=lesson.create()
    play(g,amount)
    while(!g.done&&g.actor>0)g.act(...lesson.reply(g,option))
    return g
  }
  assert.equal(scenario(30,false).street,1)
  assert.equal(scenario('call',true).street,1)
  for(const pick of ['fold','call',70]){
    const g=scenario(30,true)
    assert.deepEqual([g.street,g.target,g.legal().call,g.legal().min],[0,50,20,70])
    assert.match(lesson.instruction(g)[0],/再加注/)
    const note=lesson.explain(g.view(0),pick===70?'raise':pick,70)
    assert.deepEqual(note.options.map(a=>a.label),['弃牌','跟注 20','加到 70'])
    assert.equal(note.cost,pick==='fold'?0:pick==='call'?20:40)
    play(g,pick)
    if(pick==='fold')assert.equal(g.players[0].gain,-30)
    else{
      if(pick===70){assert.deepEqual(lesson.reply(g,true),['call']);play(g,'call')}
      assert.deepEqual([g.street,g.pot],[1,pick===70?145:105])
    }
  }
  const capped=scenario(505,true)
  assert.deepEqual([capped.target,capped.legal().call,capped.legal().canRaise],[1000,495,false])
  assert.ok(scenario(1000,true).runningOut)
})

test('加到 30 时各席只补差额，同轮再加至少到 50，再轮到玩家只需跟 20',()=>{
  const g=lesson.create(),old=JSON.stringify(g)
  const info=lesson.wagerInfo(g.view(0),30)
  assert.equal(info.cost,30)
  assert.equal(info.nextMin,50)
  assert.equal(info.before,0)
  assert.match(info.basis,/10 ＋ 10 = 20/)
  assert.deepEqual(info.others.map(p=>p.call),[30,30,30,25,20])
  assert.match(lesson.instruction(g,30)[2],/大盲已投 10.*补 20/)
  assert.match(lesson.explain(g.view(0),'raise',30).options[2].text,/跟到 30 需补 20/)
  assert.equal(JSON.stringify(g),old)
  play(g,30,'fold','fold','fold','fold')
  assert.equal(g.actor,5)
  const re=lesson.wagerInfo(g.view(5),50)
  assert.equal(re.cost,40)
  assert.match(re.basis,/30 ＋ 20 = 50/)
  assert.deepEqual(re.others.map(p=>p.call),[20])
  play(g,50)
  assert.equal(g.legal().call,20)
  assert.equal(g.legal().min,70)
})

test('换轮保留底池 65，首注最低 10，若她先投 15 则跟 15 或加到至少 30',()=>{
  const g=lesson.create()
  play(g,30,'fold','fold','fold','fold','call')
  assert.deepEqual([g.street,g.actor,g.target,g.pot],[1,5,0,65])
  const opening=lesson.wagerInfo(g.view(5),15)
  assert.equal(opening.before,65)
  assert.equal(opening.nextMin,30)
  assert.match(opening.basis,/最低下注 10/)
  assert.deepEqual(opening.others.map(p=>[p.bet,p.call]),[[0,15]])
  g.act('raise',15)
  const now=lesson.wagerInfo(g.view(0),30)
  assert.deepEqual([g.legal().call,now.before,now.cost],[15,65,30])
  assert.match(now.basis,/15 ＋ 15 = 30/)
  assert.deepEqual(now.others.map(p=>[p.bet,p.call]),[[15,15]])
  play(g,30,'call')
  assert.deepEqual([g.street,g.pot,g.legal().min],[2,125,10])
})

test('筹码不够时按可投上限提示，金额无效不预报，不能加注时不显示最低额',()=>{
  const g=lesson.create()
  assert.deepEqual(lesson.wagerInfo(g.view(0),19).others,[])
  assert.equal(lesson.wagerInfo(g.view(0),20.5).valid,false)
  g.players[2].stack=12
  const p=lesson.wagerInfo(g.view(0),30).others.find(p=>p.id===2)
  assert.deepEqual([p.call,p.due,p.short,p.all],[12,30,true,true])
  const both=lesson.create()
  play(both,995,'fold','fold','fold','fold','call','call')
  const info=lesson.wagerInfo(both.view(0),5)
  assert.match(info.basis,/全下到 5，.*10/)
  assert.equal(info.nextMin,null)
  assert.deepEqual([info.others[0].call,info.others[0].all,info.others[0].short],[5,true,false])
  both.act('raise',5)
  assert.equal(lesson.wagerInfo(both.view(5),10),null)
})

test('教学局允许任意轮弃牌、直接加注、翻牌下注、转牌再加注或河牌只跟，结算按实际投入',()=>{
  function train(moves){
    const g=lesson.create(),notes=[],remaining=moves.slice()
    for(let i=0;i<50&&!g.done;i++){
      assert.doesNotThrow(()=>lesson.instruction(g))
      if(g.runningOut){g.dealStreet();continue}
      if(g.actor){g.act(...lesson.reply(g));continue}
      const n=remaining.shift(),move=typeof n==='number'?'raise':n
      assert.equal(lesson.instruction(g)[3],'choose')
      const note=lesson.explain(g.view(0),move,n)
      notes.push(note)
      g.act(move,n)
      assert.equal(g.players[0].stack-(g.result?.wins[0]||0),note.left)
    }
    assert.equal(g.done,true)
    assert.deepEqual(remaining,[])
    assert.equal(g.players.reduce((n,p)=>n+p.stack,0),6000)
    assert.equal(lesson.instruction(g)[3],'finish')
    return {notes,g}
  }
  for(let i=0;i<4;i++){
    const {notes,g}=train([...Array(i).fill('call'),'fold'])
    assert.equal(g.result.show,false)
    assert.equal(notes.at(-1).kind,'fold')
    assert.equal(g.players[0].gain,[0,-10,-10,-20][i])
    assert.doesNotMatch(lesson.instruction(g).join(''),/你赢|净赢/)
  }
  const {notes,g}=train([30,45,35,'call'])
  assert.deepEqual(notes.map(n=>n.action),['加到 30','下注 45','加到 35','跟注 20'])
  assert.equal(g.players[0].gain,135)
  assert.equal(train(['call','call','call','call']).g.players[0].gain,45)
  for(const moves of [[1000],[995,'call','call'],['call',990],['call','call',990],['call',965,'call','call']]){
    const {g,notes}=train(moves)
    assert.equal(g.players[0].gain,1005)
    assert.equal(notes.at(-1).left,0)
    assert.match(notes.at(-1).action,/全下/)
  }
})

test('无人跟注展示赢家的两张底牌，翻牌前不补牌，翻牌到河牌只用当时的五至七张',()=>{
  for(let street=0;street<=3;street++){
    const g=lesson.create()
    assert.equal(showdown.uncontested(g),null)
    while(!g.done){
      if(g.actor===0)g.act(g.street===street?'fold':'call')
      else g.act(...lesson.reply(g))
    }
    const before=JSON.stringify(g),{id,pocket,hand,won,refund}=showdown.uncontested(g)
    assert.equal(id,5)
    assert.equal(won,g.pot)
    assert.equal(refund,g.result.refunds[id])
    assert.deepEqual(pocket,['7h','7c'])
    assert.equal(g.board.length,[0,3,4,5][street])
    assert.deepEqual(hand,street?H.evaluate([...pocket,...g.board]):null)
    if(street)assert.equal(hand.best.length,5)
    if(street===3)assert.equal(hand.name,'葫芦')
    assert.equal(JSON.stringify(g),before)
    g.deck.reverse()
    g.players[1].cards=[]
    assert.deepEqual(showdown.uncontested(g),{id,pocket,hand,won,refund})
  }
})
test('玩家直接收池也出示两张底牌，最佳五张可只用公共牌，正常摊牌仍走比牌',()=>{
  const g=new H.Game({tutorial:false,firstButton:3})
  g.players[0].cards=['2s','3d']
  g.deck=['2h','As','Ks','Qs','4h','Js','7d','Ts'].reverse()
  play(g,'call','fold','fold','fold','fold','call','call','call','call','call','call',50,'fold')
  const summary=showdown.uncontested(g)
  assert.equal(summary.id,0)
  assert.deepEqual(summary.pocket,['2s','3d'])
  assert.deepEqual(summary.hand.best,['As','Ks','Qs','Js','Ts'])
  assert.equal(summary.won,25)
  assert.equal(summary.refund,50)
  const other=lesson.create()
  while(!other.done)other.act('call')
  assert.equal(showdown.uncontested(other),null)
})
