'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const vm=require('node:vm')
const expression=require('../游戏/expression.js')
const ids=[1,2,3,4,5]
const source=name=>fs.readFileSync(require.resolve('../游戏/'+name+'.js'),'utf8')

test('旁观者依次抬眼、转头并保持注视，轮到本人时五个座位都看向玩家',t=>{
  t.mock.method(Math,'random',()=>assert.fail('表情不应改变牌序'))
  for(const actor of [0,...ids])for(const fast of [true,false]){
    const delays=new Set()
    for(const id of ids){
      if(id===actor)continue
      const path=expression.turn(id,actor,null,fast,1)
      const first=path.at(path.delay),eyes=path.at(path.delay+32)
      assert.ok(first.eyeY===0)
      assert.ok(eyes.eyeY<0)
      assert.ok(eyes.yaw===0)
      const end=path.at(path.duration+1000)
      assert.ok(end.pitch<0&&end.eyeY<0)
      assert.deepEqual(end,expression.aim(id,actor))
      assert.ok(path.duration<(fast?515:1040))
      delays.add(path.delay)
      const side=actor===0?(id<3?-1:1):Math.sign(actor-id)
      assert.ok(end.yaw*side>0&&end.eyeX*side>0)
    }
    assert.equal(delays.size,actor?4:5)
  }
})

test('相邻座位、跨座及中途改看另一人都从前一帧继续，收回视线回到静止',()=>{
  for(const id of ids){
    let last
    for(const actor of [0,1,5,3,2,4,0,-1]){
      if(actor===id)continue
      const path=expression.turn(id,actor,last,false,3)
      if(last)assert.deepEqual(path.at(0),last)
      const stop=actor<0?path.duration:550
      last=path.at(0)
      for(let ms=2;ms<stop;ms+=2){
        const frame=path.at(ms)
        for(const k of ['pitch','yaw','roll','eyeX','eyeY','brow']){
          assert.ok(Number.isFinite(frame[k]))
          assert.ok(Math.abs(frame[k]-last[k])<.06,'座位 '+id+' '+k+' 跳变')
        }
        last=frame
      }
      last=path.at(stop)
    }
    assert.ok(Object.values(last).every(v=>v===0))
  }
})

test('换人时在场旁观者同步更新目标，重绘不会重播，关闭后清空再打开可恢复',()=>{
  const people=[],changes=[],eliminated=new Set([5])
  const stage={querySelector:s=>!eliminated.has(+s[2])}
  const scene={parentElement:stage,append:p=>people.push(p),classList:{toggle(){}}}
  const reactions=vm.runInNewContext(source('reactions')+'\nPokerReactions',{
    document:{createElement:()=>({style:{},dataset:{},setAttribute(){},append(){}})},
    setTimeout(){},clearTimeout(){}
  })
  const r=reactions.create(scene,null,null,{create:()=>({attend:(...args)=>changes.push(args)})})
  const targets=()=>people.map(p=>p.dataset.lookingAt??'-').join('')
  r.enable(true)
  r.attend(1,3000)
  assert.equal(targets(),'-111-')
  r.attend(1,3000)
  assert.equal(changes.length,3)
  r.attend(4,240)
  assert.equal(targets(),'444--')
  assert.ok(changes.slice(3).every(change=>change[2]))
  eliminated.clear()
  r.attend(0,3000)
  assert.equal(targets(),'00000')
  r.enable(false)
  assert.equal(targets(),'-----')
  r.enable(true)
  assert.equal(targets(),'00000')
  r.attend(-1,3000)
  assert.equal(targets(),'-----')
  r.attend(2,3000)
  r.clear()
  assert.equal(targets(),'-----')
})

test('持续看人时驱动同一个头模，静止不重画，托腮、报数和眨眼结束后仍保持目标',async()=>{
  const jobs=new Map(),listeners=[],drawn=[],canvases=[]
  let clock=0,key=0
  const frame=ms=>{
    clock=ms
    const queue=Array.from(jobs.values())
    jobs.clear()
    for(const f of queue)f()
  }
  const scene={append:c=>canvases.push(c),querySelector:()=>({
    parentElement:{dataset:{}},append(){},classList:{add(){}},addEventListener(_,f){listeners.push(f)}
  })}
  const heads=vm.runInNewContext(source('faces')+'\nPokerFaces',{
    document:{createElement:()=>({style:{},setAttribute(){},getContext(){
      return {canvas:this,translate(){},clearRect(){}}
    }})},
    Image:class {setAttribute(){}async decode(){}},getComputedStyle:()=>({backgroundImage:'url("base")'}),
    performance:{now:()=>clock},requestAnimationFrame:f=>{jobs.set(++key,f);return key},cancelAnimationFrame:id=>jobs.delete(id),
    PokerHead:{box:()=>[0,0,1,1],rig:id=>({idleEyes(){},draw(f,lips){drawn.push({id,f,lips});return [0,0]}})},
    PokerThought:{rig:()=>()=>{}},PokerExpression:expression
  }).create(scene,ids.map(()=>[0,0,1,1]))
  heads.attend(3,1,false,1)
  await new Promise(resolve=>setImmediate(resolve))
  const settled=()=>assert.deepEqual({...drawn.at(-1).f},expression.aim(3,1))
  frame(1200)
  settled()
  assert.equal(jobs.size,0)
  const pose=heads.prepare(3,'ponder',1)
  const animation={currentTime:470}
  pose.follow(animation,1000,0)
  assert.ok(drawn.at(-1).f.hand>.98)
  animation.currentTime=1000
  frame(1730)
  settled()
  listeners[2]()
  frame(1810)
  assert.ok(drawn.at(-1).f.blink>.9)
  frame(2000)
  settled()
  heads.notice(3,700,50)
  frame(2300)
  assert.ok(drawn.at(-1).f.eyeY>-.1)
  frame(2800)
  settled()
  heads.speak(3,{duration:600,elapsed:()=>clock-2700,lips:()=>({open:.6,wide:.1,jaw:.5})})
  assert.equal(drawn.at(-1).lips.open,.6)
  frame(3400)
  settled()
  assert.equal(jobs.size,0)
  heads.clear()
  assert.equal(canvases.length,10)
  assert.ok(canvases.every(c=>c.hidden))
})
