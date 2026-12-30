'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const H=require('../游戏/holdem.js')
const fx=require('../游戏/effects.js')
const dealing=require('../游戏/dealing.js')

function step(g,move,to,fast=false){
  const before=fx.snapshot(g)
  if(g.runningOut)g.dealStreet()
  else g.act(move,to)
  return fx.cues(before,g,move,fast)
}

function display(g,move,to,speed=3000,skip=false){
  const before=fx.snapshot(g)
  const label=g.act(move,to)
  return fx.actionDisplay(before,fx.cues(before,g,move,skip),move,to,label,speed,skip)
}

test('行动后先读本人的跟注、弃牌和加注金额，换轮发牌只发生在第二段',()=>{
  const g=new H.Game({tutorial:false,firstButton:3})
  const open=display(g,'raise',30)
  assert.deepEqual([open.kind,open.title,open.hold,open.action.actor,open.cost,open.pot],['raise','加注至 30',2100,0,30,45])
  assert.equal(open.after.delta,0)
  for(let i=1;i<=4;i++){
    const d=display(g,'fold',0,5000)
    assert.deepEqual([d.kind,d.title,d.hold,d.action.actor],['fold','弃牌',3200,i])
  }
  const r=display(g,'raise',50)
  assert.deepEqual([r.action.actor,r.title,r.cost,r.stack,r.pot],[5,'加注至 50',40,950,85])
  const c=display(g,'call')
  assert.deepEqual([c.kind,c.title,c.action.added,c.action.sound,c.pot],['call','跟注 20',0,'chips',105])
  assert.deepEqual([c.after.added,c.after.sound,c.after.actor,c.after.delta],[3,'deal',undefined,0])
  const k=display(g,'call',0,240)
  assert.deepEqual([k.kind,k.title,k.cost,k.hold],['check','过牌',0,750])
  const b=display(g,'raise',15)
  assert.deepEqual([b.kind,b.title,b.pot],['bet','下注 15',120])
  assert.equal(display(g,'call',0,3000,true),null)
})

test('名牌累计本轮已投，先跟 10 再跟 35，最后一人停留时仍显示 45，换轮才归零',()=>{
  const g=new H.Game({tutorial:false,firstButton:3})
  const bets=()=>g.players.map(p=>p.bet)
  assert.deepEqual(bets(),[0,0,0,0,5,10])
  assert.equal(display(g,'call').bet,10)
  assert.equal(display(g,'call').bet,10)
  assert.equal(display(g,'raise',45).bet,45)
  assert.equal(display(g,'fold').bet,0)
  assert.equal(display(g,'fold').bet,5)
  assert.equal(display(g,'fold').bet,10)
  const me=display(g,'call')
  assert.deepEqual([me.title,me.cost,me.bet,me.stack],['跟注 35',35,45,955])
  assert.deepEqual(bets(),[45,10,45,0,5,10])
  const last=display(g,'call')
  assert.deepEqual([last.title,last.bet,last.pot,last.after.added],['跟注 35',45,150,3])
  assert.deepEqual(bets(),[0,0,0,0,0,0])
  assert.equal(display(g,'check').bet,0)
  assert.equal(display(g,'raise',20).bet,20)
  assert.equal(g.players[1].paid,65)
})

test('盲注计入本轮累计，按加注后的总额和全下实付计算',()=>{
  const g=new H.Game({tutorial:false,firstButton:3})
  for(let i=0;i<4;i++)display(g,'call')
  const small=display(g,'call'),big=display(g,'raise',50)
  assert.deepEqual([small.cost,small.bet,big.cost,big.bet],[5,10,40,50])
  const all=display(g,'raise',1000)
  assert.deepEqual([all.cost,all.bet,all.stack,all.all],[990,1000,0,true])
})

test('弃牌后先看动作再亮赢家，退回的未跟注部分和全下亮牌不能提前展示',()=>{
  const g=new H.Game({tutorial:false,firstButton:3})
  g.act('raise',50)
  for(let i=1;i<=4;i++)g.act('fold')
  const last=display(g,'fold')
  assert.equal(g.done,true)
  assert.deepEqual([last.title,last.pot,last.action.winners,last.action.refund,last.action.sound],['弃牌',65,[],null,'fold'])
  assert.deepEqual([last.after.winners,last.after.delta,last.after.sound],[[0],-40,'settle'])
  const h=new H.Game({tutorial:false,firstButton:3})
  const shove=display(h,'raise',1000)
  assert.deepEqual([shove.all,shove.stack,shove.title],[true,0,'加注至 1000'])
  for(let i=1;i<=4;i++)h.act('fold')
  const all=display(h,'call')
  assert.deepEqual([all.all,all.title,all.cost,all.action.reveal,all.after.reveal],[true,'跟注 990',990,false,true])
  assert.equal(fx.actionDisplay(fx.snapshot(h),{},undefined),null)
})

test('出手停留按可见时间计，切到后台不跳过，快速结束也只交接一次',()=>{
  let frame,done=0
  const doc={hidden:false},bar={style:{}}
  const effects=require('node:vm').runInNewContext(
    fs.readFileSync(path.resolve(__dirname,'../游戏/effects.js'),'utf8')+'\nPokerEffects',
    {Holdem:H,document:doc,requestAnimationFrame:f=>{frame=f},cancelAnimationFrame:()=>{frame=null}})
  const skip=effects.holdAction(2100,bar,()=>done++)
  for(let time=0;time<=1000;time+=50)frame(time)
  const midway=bar.style.transform
  doc.hidden=true
  for(let time=1050;time<=5000;time+=50)frame(time)
  assert.equal(bar.style.transform,midway)
  doc.hidden=false
  for(let time=5050;time<=6050;time+=50)frame(time)
  assert.equal(done,0)
  frame(6100)
  skip()
  assert.equal(done,1)
  assert.equal(frame,null)
  const early=effects.holdAction(2100,null,()=>done++)
  early();early()
  assert.equal(done,2)
})

test('开场与换手不混算底池，后续只给新发的牌入场，过牌和弃牌不添筹码',()=>{
  const g=new H.Game()
  const start=fx.cues(null,g)
  assert.deepEqual([start.start,start.round,start.added,start.delta],[true,'翻牌圈',3,0])
  const call=step(g,'call')
  assert.deepEqual([call.actor,call.sound,call.delta,call.added],[0,'chips',20,0])
  const fold=step(g,'fold')
  assert.deepEqual([fold.actor,fold.sound,fold.delta,fold.reveal],[1,'fold',0,false])
  step(g,'fold')
  const turn=step(g,'fold')
  assert.deepEqual([turn.round,turn.added,turn.sound,turn.reveal],['转牌圈',1,'deal',false])
  const check=step(g,'call')
  assert.deepEqual([check.action,check.sound,check.delta,check.added],['check','check',0,0])
  const river=step(g,'call')
  assert.deepEqual([river.round,river.added,river.delta],['河牌圈',1,0])
  step(g,'raise',55)
  const raise=step(g,'raise',180)
  assert.equal(raise.delta,180)
  const end=step(g,'call')
  assert.deepEqual([end.round,end.delta,end.sound,end.reveal],['摊牌',125,'settle',true])
  assert.equal(g.pot,500)
  assert.deepEqual(end.winners,g.result.winners)
  g.start()
  const next=fx.cues(null,g)
  assert.deepEqual([next.start,next.round,next.added,next.delta,next.winners],[true,'翻牌前',0,0,[]])
  for(let i=0;i<5;i++)step(g,'call')
  const flop=step(g,'call')
  assert.deepEqual([flop.round,flop.added,flop.sound],['翻牌圈',3,'deal'])
})

test('重复加注只突出新投入，其他人弃牌时区分退回与收池，不翻暗牌',()=>{
  const g=new H.Game()
  step(g,'raise',90)
  step(g,'raise',160)
  while(g.actor!==0)step(g,'fold')
  assert.equal(step(g,'raise',980).delta,890)
  const end=step(g,'fold')
  assert.equal(end.delta,-820)
  assert.deepEqual(end.refund,{seat:0,amount:820})
  assert.deepEqual([end.round,end.reveal,end.winners],['收池',false,[0]])
  assert.equal(g.result.refunds[0],end.refund.amount)
})

test('全下后只亮牌一次，未跟注部分不随余下的公共牌重复提示',()=>{
  const g=new H.Game()
  while(!g.done)step(g,'fold')
  g.start()
  step(g,'raise',1000)
  while(g.actor!==0)step(g,'fold')
  step(g,'call')
  const run=step(g,'fold')
  assert.deepEqual(run.refund,{seat:2,amount:20})
  assert.equal(run.reveal,true)
  for(const n of [3,1,1]){
    const deal=step(g)
    assert.deepEqual([deal.added,deal.reveal,deal.refund,deal.delta],[n,false,null,0])
  }
  assert.equal(g.done,true)
  assert.equal(g.pot,1970)
})

test('快进跳过对手连续操作声，保留轮到玩家、亲自操作和结算反馈',()=>{
  const g=new H.Game(),quick=move=>step(g,move,undefined,true)
  assert.equal(quick('call').sound,'chips')
  for(let i=0;i<3;i++)assert.equal(quick('fold').sound,'')
  const mine=quick('call')
  assert.deepEqual([mine.sound,mine.round],['turn','转牌圈'])
  assert.equal(quick('call').sound,'deal')
  assert.equal(quick('fold').sound,'settle')
})

test('第一手从翻牌前开始，仅交盲注，玩家首个行动能回放和重试',()=>{
  const replay=require('../游戏/replay.js')
  const g=new replay.Game({tutorial:false,firstButton:3})
  assert.deepEqual([g.hand,g.button,g.small,g.big,g.pot,g.actor,g.scripted],[1,3,4,5,15,0,0])
  assert.deepEqual(g.players.map(p=>p.stack),[1000,1000,1000,1000,995,990])
  assert.equal(g.log.length,2)
  assert.deepEqual(g.board,[])
  assert.equal(g.deck.length,40)
  assert.equal(g.legal().call,10)
  assert.equal(g.legal().min,20)
  while(!g.done)g.act('fold')
  const data=replay.record(g),frame=replay.frames(data).find(f=>f.decision===0)
  assert.deepEqual(frame.table.board,[])
  const retry=replay.retry(frame,data)
  assert.equal(retry.actor,0)
  assert.deepEqual(retry.view(0).cards,g.view(0).cards)
  retry.act('call')
  assert.equal(retry.pot,25)
  g.start()
  assert.deepEqual([g.hand,g.button,g.small,g.big,g.actor],[2,4,5,0,1])
})

test('洗牌后从小盲起分两轮逐张发牌，动画次序与六种庄位的真实牌序一致',()=>{
  for(let button=0;button<6;button++){
    const g=new H.Game({tutorial:false,firstButton:button,rng:()=>.32})
    const deck=H.shuffle(H.DECK,()=>.32)
    const plan=dealing.openingPlan(button).cards
    assert.equal(plan.length,12)
    assert.equal(plan[0].seat,g.small)
    assert.equal(plan.at(-1).seat,button)
    let previous=0
    for(const [k,{seat,round,at}] of plan.entries()){
      assert.ok(at>previous)
      previous=at
      assert.equal(round,k<6?0:1)
      assert.equal(g.players[seat].cards[round],deck.pop())
    }
  }
})

test('每手自动完成洗牌和十二次发牌，第二张到位才通知各席看牌，后台暂停后不丢牌',()=>{
  for(const [button,speed] of [[3,680],[4,240]]){
    const cards=new Set(),events=[],pairs=[],status={}
    const area={getBoundingClientRect:()=>({left:0,top:0,width:1280,height:720})}
    const dealer={...area,dataset:{},style:{setProperty(){}}}
    const pack={append:el=>cards.add(el),style:{}}
    const stage={...area,querySelector:q=>({'#pack':pack,'#dealStatus':status,'#dealer':dealer})[q]||
      {querySelectorAll:()=>[area,area]}}
    let frame,finished=0,elapsed=0
    const plan=dealing.openingPlan(button,speed)
    const doc={hidden:false,createElement:()=>({style:{},dataset:{},remove(){cards.delete(this)}})}
    const player=require('node:vm').runInNewContext(
      ['effects.js','dealer.js','dealing.js'].map(f=>fs.readFileSync(path.resolve(__dirname,'../游戏',f),'utf8')).join('\n;')+'\nPokerDealing',
      {Holdem:H,document:doc,requestAnimationFrame:f=>{frame=f},cancelAnimationFrame:()=>{frame=null}})
    const skip=player.deal(stage,button,speed,kind=>events.push(kind),flip=>{
      assert.equal(flip,plan.flip)
      assert.ok(elapsed>=plan.duration&&elapsed<plan.duration+40)
      finished++
    },id=>{
      const second=plan.cards.find(c=>c.round===1&&c.seat===id)
      assert.ok(elapsed>=second.land&&elapsed<second.land+40)
      pairs.push(id)
    })
    assert.equal(cards.size,52+12)
    assert.equal(status.textContent,'正在洗牌')
    for(let now=0;now<=12000&&frame;now+=40){
      doc.hidden=now>400&&now<1800
      if(now&&!doc.hidden)elapsed+=40
      frame(now)
      if(doc.hidden)assert.equal(status.textContent,'正在洗牌')
    }
    assert.equal(finished,1)
    skip()
    assert.equal(finished,1)
    assert.equal(events[0],'shuffle')
    assert.equal(events.filter(e=>e==='shuffle').length,5)
    assert.equal(events.filter(e=>e==='slide').length,12)
    assert.deepEqual(pairs,plan.cards.slice(6).map(p=>p.seat).filter(Boolean))
    assert.equal(cards.size,12)
    assert.equal([...cards].filter(el=>el.dataset.do==='reveal').length,0)
    assert.equal(status.textContent,'发牌完成，翻开你的底牌')
    assert.ok([...cards].every(el=>!el.hidden))
  }
})

test('八种本地音效互有区别，常见采样率下振幅有限且不影响牌局随机序列',t=>{
  const kinds=['chips','check','fold','deal','turn','settle','shuffle','slide']
  t.mock.method(Math,'random',()=>assert.fail('声音不可消耗游戏随机数'))
  for(const rate of [44100,48000]){
    const waves=kinds.map(kind=>fx.synth(kind,rate))
    waves.forEach((wave,i)=>{
      assert.ok(wave.length<=rate*.42)
      assert.equal(wave[0],0)
      assert.ok(wave.some(n=>Math.abs(n)>.08))
      assert.ok(wave.every(n=>Math.abs(n)<.5))
      assert.deepEqual(wave,fx.synth(kinds[i],rate))
      for(const other of waves.slice(0,i))assert.notDeepEqual(wave,other)
    })
  }
})

test('五席各自抬手和放下，旁观者只回应公开动作，快进和关闭时不叠加姿势',()=>{
  const events=[],people=[],timers=new Map()
  function createElement(){
    return {style:{},dataset:{},append(){},setAttribute(){},
      animate(frames,timing){
        const event={pose:this.className,frames,timing,cancel(){this.cancelled=true}}
        events.push(event)
        return event
      }}
  }
  const context={document:{createElement},Math:{min:Math.min,max:Math.max},
    setTimeout(fn,ms){timers.set(fn,ms);return fn},clearTimeout(fn){timers.delete(fn)}}
  const reactions=require('node:vm').runInNewContext(
    fs.readFileSync(path.resolve(__dirname,'../游戏/reactions.js'),'utf8')+'\nPokerReactions',context)
  const scene={classList:{toggle(){}},append(el){people.push(el)},
    parentElement:{matches:()=>false,querySelector:selector=>selector.startsWith('.s4:')}}
  const anim=reactions.create(scene),cue={winners:[],actor:1,action:'chips'}
  anim.enable(true)
  anim.think({...cue,start:true},0,3000)
  assert.equal(timers.size,1)
  timers.keys().next().value()
  assert.deepEqual(events.map(e=>e.pose),['wristUp','lift','nearFace','ponder'])
  assert.equal(people[3].dataset.pose,'ponder')
  assert.equal(events[0].timing.duration,events[1].timing.duration)
  for(const [i,event] of events.entries()){
    const frames=event.frames,high=frames.filter(f=>f.opacity===1)
    assert.equal(high.length,2)
    assert.equal(frames[0].opacity,0)
    assert.equal(frames.at(-1).opacity,0)
    if(i){
      const lower=events[i-1].frames.filter(f=>f.opacity===1)
      assert.equal(lower[0].offset,frames[1].offset)
      assert.equal(lower[1].offset,frames.at(-2).offset)
    }
  }
  anim.clear()
  assert.ok(events.every(e=>e.cancelled))
  anim.action(cue)
  assert.deepEqual(events.slice(4).map(e=>e.pose),['startHand','extend','loose','reach','watch'])
  assert.equal(people[3].dataset.pose,'watch')
  assert.equal(people[0].dataset.pose,'reach')
  anim.clear()
  anim.action({...cue,quick:true})
  anim.think({...cue,quick:true},2,680)
  assert.equal(events.length,9)
  anim.speak(2,{kind:'call',envelope:[0,.4,1,.2,0],duration:516})
  assert.deepEqual(events.slice(-2).map(e=>e.pose),['roundLip','openLip'])
  assert.equal(events.at(-1).timing.duration,516)
  assert.equal(events.at(-1).frames.opacity[0],0)
  assert.ok(events.at(-1).frames.opacity[2]>0)
  anim.silence()
  assert.ok(events.at(-1).cancelled)
  for(let id=1;id<=5;id++){
    anim.think(cue,id,3000)
    assert.ok(['ponder','glance'].includes(people[id-1].dataset.pose))
  }
  anim.enable(false)
  assert.equal(timers.size,0)
  assert.ok(people.every(el=>!el.dataset.pose))
  assert.ok(events.every(e=>e.cancelled))
  anim.action(cue)
  assert.ok(people.every(el=>!el.dataset.pose))
})

test('离线牌桌与源码同步，使用原画、持牌手和局部动作，卡通展厅不接管牌局',()=>{
  const read=file=>fs.readFileSync(path.resolve(__dirname,'..',file),'utf8')
  const html=read('开始游戏.html')
  const images=[...html.matchAll(/data:image\/(?:png|jpeg);base64,([A-Za-z0-9+/=]+)/g)]
  const files=['../素材/牌桌.png','左右三人整桌.png',
    '低头看牌.png','伸手行动.png','微笑回应.png','自然眨眼.png','抬手过渡.png','凝神思考.png','抬眼观察.png',
    '抬腕.jpg','近颊.jpg','松指.jpg','离沿.jpg','垂眸.jpg','开口.jpg','起手.jpg','含唇.jpg','荷官.png']
  assert.equal(images.length,files.length)
  const style=read('游戏/table.css')
  assert.match(style,/\.scene\{[^}]*url\("左右三人整桌\.png"\)/)
  const css=style.replace(/url\("([^"]+\.(?:png|jpg))"\)/g,(_,file)=>{
    const i=files.indexOf(file)
    assert.ok(i>=0,file)
    assert.ok(Buffer.from(images[i][1],'base64').equals(fs.readFileSync(path.resolve(__dirname,'../游戏',file))),file)
    return 'url("'+images[i][0]+'")'
  })
  let rest=html.replace(/url\("data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/=]+"\)/g,'')
  assert.ok(!/PokerEnsemble|PokerSoftTable|卡通会所\.png|live3d/.test(rest))
  const expected=read('游戏/index.html')
    .replace('<link rel="stylesheet" href="table.css">',()=>'<style>'+css+'</style>')
    .replace(/<script src="([a-z]+\.js)"><\/script>/g,(_,name)=>{
      const script=read('游戏/'+name)
      return '<script>\n'+script+'\n</script>'
    })
  assert.ok(html===expected,'请执行 node 游戏/打包.cjs')
  rest=rest.replace('http://www.w3.org/2000/svg','')
  assert.deepEqual(rest.match(/https?:|data:[\w-]+\/|\.glb|真人|人台|@font-face|\bsrc=|\bhref="(?!#)|url\((?!#)/ig),null)
})

const lesson=require('../游戏/lesson.js')
test('示范局庄位开局不交盲注，继续须跟到当前最高或加注，弃牌后小盲只补差额',()=>{
  for(const target of [10,30]){
    const g=lesson.create(),dealer=g.players[g.button]
    assert.deepEqual([dealer.name,dealer.bet,dealer.stack,g.pot],['Ethan',0,1000,15])
    target===10?g.act('call'):g.act('raise',target)
    while(g.actor!==g.button)g.act(...lesson.reply(g))
    assert.equal(g.legal().check,false)
    assert.equal(g.legal().call,target)
    assert.ok(lesson.instruction(g)[1].includes('跟 '+target+' 或加注'))
    if(target===10){
      g.act(...lesson.reply(g))
      assert.ok(dealer.fold)
      assert.equal(dealer.paid,0)
      assert.equal(g.actor,g.small)
      assert.match(lesson.instruction(g)[2],/已投 5，.*补 5/)
    }else{
      g.act('call')
      assert.equal(dealer.paid,30)
    }
  }
})

test('四种跟注试算与同桌实扣一致，小盲只补差额，大盲无人加注时可过牌',()=>{
  const examples=lesson.examples.map(({target,bet})=>lesson.price(target,bet,H.BUY-bet))
  assert.deepEqual(examples.map(p=>p.label),['跟注 10','跟注 5','可过牌','跟注 20'])
  const g=lesson.create()
  const pay=index=>{
    const player=g.players[g.actor],before=player.stack
    const p=lesson.price(g.target,player.bet,before)
    assert.deepEqual(p,examples[index])
    assert.equal(g.legal().call,p.call)
    g.act('call')
    assert.equal(before-player.stack,p.call)
    assert.equal(player.stack,p.left)
  }
  for(const i of [0,0,0,0,1,2])pay(i)
  assert.equal(g.street,1)
  assert.equal(g.target,0)
  const raised=lesson.create()
  raised.act('call')
  raised.act('raise',30)
  while(raised.actor!==0)raised.act('fold')
  assert.equal(raised.legal().call,examples[3].call)
  raised.act('call')
  assert.equal(raised.players[0].stack,examples[3].left)
  assert.equal(lesson.price(30,10,7).label,'全下 7')
})

test('新手从翻牌前亲自操作四轮，只有跟齐后才发 3、1、1 张公共牌',()=>{
  const g=lesson.create()
  assert.equal(g.actor,0)
  assert.equal(g.pot,15)
  assert.deepEqual(g.board,[])
  assert.deepEqual(g.players[0].cards,['As','Kh'])
  const pack=[...g.deck,...g.players.flatMap(p=>p.cards)]
  assert.equal(pack.length,52)
  assert.deepEqual(new Set(pack),new Set(H.DECK))
  const cue=amount=>lesson.instruction(g,amount)[3]
  assert.equal(cue(),'choose')
  const advanceOthers=()=>{
    const counts=[]
    while(!g.done&&g.actor!==0){
      assert.equal(cue(),'wait')
      const {added}=step(g,...lesson.reply(g))
      if(added)counts.push(added)
    }
    return counts
  }
  assert.equal(cue(),'choose')
  assert.match(lesson.instruction(g)[2],/10 − 0 = 10.*弃牌.*跟注 10.*加注/)
  assert.equal(step(g,'call').added,0)
  assert.deepEqual(advanceOthers(),[3])
  assert.deepEqual(g.board,['Ad','Kc','7s'])
  assert.equal(cue(),'choose')
  assert.match(lesson.instruction(g)[2],/无需补筹码.*过牌.*下注/)
  assert.equal(g.legal().check,true)
  assert.equal(step(g,'call').added,1)
  advanceOthers()
  assert.deepEqual([cue(),g.legal().call,g.pot,g.board[3]],['choose',10,35,'9d'])
  assert.match(lesson.instruction(g)[2],/10 − 0 = 10.*跟注 10/)
  assert.equal(step(g,'call').added,1)
  advanceOthers()
  assert.deepEqual([cue(),g.legal().min,g.pot,g.board[4]],['choose',40,65,'Ah'])
  assert.equal(cue(40),'preview')
  assert.match(lesson.instruction(g)[1],/葫芦/)
  assert.match(lesson.instruction(g)[2],/20 − 0 = 20/)
  assert.match(lesson.instruction(g,90)[1],/先跟 20，再加 70.*扣 90/)
  assert.match(lesson.instruction(g,39)[1],/最少 40，最多 980/)
  step(g,'raise',40)
  advanceOthers()
  assert.deepEqual([cue(),g.result.total,g.players[0].gain],['finish',125,65])
  assert.deepEqual(g.result.hands.filter(Boolean).map(h=>h.name),['葫芦','葫芦'])
  assert.deepEqual(g.result.winners,[0])
})

test('示范局改金额和全下仍能结算，提示引用真实投入和收益，不依赖网络或存档',()=>{
  for(const amount of [41,120,980]){
    const g=lesson.create()
    for(let i=0;i<24&&!g.done;i++){
      if(g.actor!==0)g.act(...lesson.reply(g))
      else if(g.street===3)g.act('raise',amount)
      else g.act('call')
    }
    assert.equal(g.done,true)
    assert.equal(g.result.paid[0],amount+20)
    assert.ok(lesson.instruction(g)[2].includes('净赢 '+(amount+25)+'。'))
    assert.equal(g.players.reduce((a,b)=>a+b.stack,0),6000)
  }
  assert.doesNotMatch(fs.readFileSync(path.resolve(__dirname,'../游戏/lesson.js'),'utf8'),
    /fetch\(|XMLHttpRequest|localStorage|PokerOpponents|PokerReplay|PokerCoach/)
})
