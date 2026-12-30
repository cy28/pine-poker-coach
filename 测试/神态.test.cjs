'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {sample,speech}=require('../游戏/expression.js')

const seats=[1,2,3,4,5]
const track=(id,pose,actor=0)=>Array.from({length:1201},(_,i)=>sample(id,pose,i/1200,actor))

test('五席神态从静止起步、连续变化并复位，不消耗牌局随机数',t=>{
  t.mock.method(Math,'random',()=>assert.fail('神态不应使用牌局随机数'))
  for(const id of seats)for(const pose of ['glance','watch','ponder','smile']){
    const frames=track(id,pose)
    for(const key of ['pitch','yaw','roll','eyeX','eyeY','blink','smile','hand']){
      const label='座位 '+id+' '+pose+' '+key
      const values=frames.map(f=>f[key])
      assert.ok(values.every(Number.isFinite),label+' 缺少有效数值')
      if(['blink','smile','hand'].includes(key))
        assert.ok(values.every(v=>v>=0&&v<=1),label+' 超出范围')
      assert.ok(Math.abs(values[0])+Math.abs(values.at(-1))<1e-6,label+' 未回到静止')
      // 用各自的变化范围衡量相邻采样的跳动，允许眨眼比转头更快。
      const span=Math.max(...values)-Math.min(...values)
      assert.ok(values.every((v,i)=>!i||Math.abs(v-values[i-1])<=span*.12+1e-6),label+' 突然跳变')
    }
  }
})

test('看牌时先垂眸再低头，思考时抬手，微笑时嘴角有变化',()=>{
  for(const id of seats){
    const look=track(id,'glance')
    const onset=key=>{
      const peak=Math.max(...look.map(f=>f[key]))
      assert.ok(peak>0,'座位 '+id+' 没有向下看 '+key)
      return look.findIndex(f=>f[key]>=peak*.2)
    }
    assert.ok(onset('eyeY')<onset('pitch'),'座位 '+id+' 视线应先于头部下移')
    assert.ok(track(id,'ponder').some(f=>f.hand>0),'座位 '+id+' 思考时未抬手')
    assert.ok(track(id,'smile').some(f=>f.smile>0),'座位 '+id+' 未微笑')
  }
})

test('Ethan 观察左右两侧的行动者时，眼神和头部都朝相应方向',()=>{
  for(const [actor,side] of [[1,-1],[5,1]]){
    const frames=track(3,'watch',actor)
    assert.ok(frames.some(f=>f.eyeX*side>0&&f.yaw*side>0),'没有朝座位 '+actor+' 看')
  }
})

test('抬眼时先移视线，托腮或扶镜期间眼睛和头颈仍有动作',()=>{
  for(const id of seats){
    const actor=id<3?5:1
    const observe=u=>sample(id,'watch',u,actor)
    assert.ok(Math.abs(observe(.13).eyeY)>.4)
    assert.ok(Math.abs(observe(.13).pitch)<.01)
    const holding=[.44,.54,.65].map(u=>sample(id,'ponder',u,actor))
    assert.ok(holding.every(f=>f.hand>.97))
    assert.ok(holding[0].pitch>holding[2].pitch)
    assert.ok(holding[0].eyeY>holding[2].eyeY)
    assert.ok(holding[0].brow<holding[2].brow)
  }
})

test('跟注等手势先垂眼再探头，报金额整句只有一次轻微点头，句尾收回原姿',()=>{
  const voice={duration:1400,envelope:[0,.15,.93,0,1,.1,.68,.12,.96,.35,.9,0]}
  for(const id of seats){
    const accent=speech(id,voice)
    for(const kind of ['call','raise','check','fold']){
      const early=sample(id,'reach',.06,0,kind)
      assert.ok(early.eyeY>0&&early.pitch===0)
      assert.ok(sample(id,'reach',.41,0,kind).pitch>0)
      const pitch=[]
      for(let i=0;i<=140;i++){
        const f=sample(id,'reach',i/140,0,kind),rest={...f}
        accent(f,i*10)
        if(!i||i===140)assert.ok(Object.keys(rest).every(k=>rest[k]===f[k]))
        assert.equal(f.yaw,rest.yaw)
        assert.equal(f.roll,rest.roll)
        pitch.push(f.pitch-rest.pitch)
      }
      assert.ok(Math.max(...pitch)>.006&&Math.max(...pitch)<.022)
      assert.equal(pitch.filter((x,i)=>x>pitch[i-1]&&x>=pitch[i+1]).length,1)
    }
  }
})

test('使用头部画布时，旧整脸姿势不再叠加，看牌继续共用手部时钟，提前操作承接上一帧',()=>{
  const fs=require('node:fs'),vm=require('node:vm')
  const drawn=[],timelines=[],hands=[]
  const make=()=>({style:{},dataset:{},setAttribute(){},append(){},animate(frames){
    assert.ok(this.className.startsWith('person'))
    assert.equal(frames.length,0)
    const clock={cancel(){this.cancelled=true}}
    timelines.push(clock)
    return clock
  }})
  const scene={append(){},parentElement:{querySelector:()=>true,matches:()=>false},classList:{toggle(){}}}
  const reactions=vm.runInNewContext(fs.readFileSync(require.resolve('../游戏/reactions.js'),'utf8')+'\nPokerReactions',
    {document:{createElement:make},setTimeout(){},clearTimeout(){}})
  const faces={create:()=>({prepare(id,pose,actor,from){
    const record={id,pose,actor,from}
    drawn.push(record)
    return {follow(clock){record.clock=clock},current:()=>record,restore(){record.stopped=true}}
  }})}
  const arms={timing:{},create:()=>({prepare(id,action){
    return {follow(clock){hands.push({id,action,clock})},restore(){}}
  }})}
  const game=reactions.create(scene,arms,null,faces)
  game.enable(true)
  game.receive(1)
  assert.deepEqual(hands[0],{id:1,action:'peek',clock:drawn[0].clock})
  game.action({actor:1,action:'chips',kind:'call',winners:[]},3000)
  assert.equal(drawn[1].from,drawn[0])
  assert.equal(drawn[0].stopped,true)
  assert.equal(drawn[2].pose,'watch')
  assert.equal(drawn[2].actor,1)
  assert.notEqual(drawn[2].id,1)
  game.enable(false)
  assert.ok(timelines.every(t=>t.cancelled))
  assert.ok(drawn.every(d=>d.stopped))
})
