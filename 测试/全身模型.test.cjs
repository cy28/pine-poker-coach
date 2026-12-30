'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const F=require('../游戏/figure.js')
const C=require('../游戏/ensemble.js')
const S=require('../游戏/spotlight.js')
const E=require('../游戏/expression.js')
const D=require('../游戏/dealer.js')
const skull=require('../游戏/skull.js')
const lips=require('../游戏/mouth.js')
const distance=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]))
const models=F.names.map((_,id)=>F.skeleton(id))
const delta=(a,b)=>a.map((v,i)=>v-b[i])

test('六个全身模型从头到脚可蒙皮，骨骼均有绑定，静止时不偏离原位',()=>{
  for(let id=0;id<6;id++){
    const m=F.build(id),rest=F.pose(m),points=F.skin(m,rest)
    assert.equal(m.bones.length,22)
    assert.ok(m.indices.length>3*30000)
    const y=points.filter((_,i)=>i%3===1)
    assert.ok(Math.max(...y)>68&&Math.min(...y)<-41)
    const bound=new Set(m.joints.filter((_,i)=>m.weights[i]>0))
    assert.equal(bound.size,m.bones.length)
    assert.ok(points.every((v,i)=>Math.abs(v-m.positions[i])<.00002))
    for(const kind of ['look','reach','talk']){
      const posed=F.skin(m,F.pose(m,F.demo(id,kind,.42)))
      assert.ok(posed.every(Number.isFinite))
      assert.ok(posed.some((v,i)=>Math.abs(v-m.positions[i])>.3))
    }
  }
})
test('三组动作保持骨长和坐姿，手臂接近伸直时平滑过渡，空闲手腕留在桌上',()=>{
  for(const m of models)for(const [kind,seconds] of [['look',3.6],['talk',2.8],['reach',2.2]]){
    const frames=60*seconds,arm=F.arms[m.id],other=arm==='R'?'L':'R'
    let old,maxStep=0,travel=0
    for(let k=0;k<=frames;k++){
      const frame=F.pose(m,F.demo(m.id,kind,k/frames)),p=frame.points
      for(const {point,name,parent} of m.bones){
        if(parent>=0){
          const start=m.bones[parent]
          assert.ok(Math.abs(distance(p[name],p[start.name])-distance(point,start.point))<1e-7)
        }
        if(k===0||k===frames||/^(pelvis|foot)/.test(name))assert.ok(distance(p[name],point)<1e-6)
      }
      assert.ok(distance(p['hand'+other],m.b['hand'+other])<.00001)
      const elbow=p['fore'+arm]
      if(old)maxStep=Math.max(maxStep,distance(elbow,old))
      old=elbow
      travel=Math.max(travel,distance(p['hand'+arm],m.b['hand'+arm]))
    }
    if(kind==='reach'){
      assert.ok(maxStep<1.05,'肘尖跳变 '+m.id+' '+maxStep)
      assert.ok(travel>13)
    }
  }
})
test('真人视角的旁观、说话和推筹会分别带动肩胛、胸和头，口型不驱动整身抖动',()=>{
  for(const m of models){
    const f=m.id?E.aim(m.id,m.id===1?0:1):D.look([{at:240,aim:1},{at:450,aim:.6}],344,210)
    const first={},goal=C.cues(m.id,f)
    assert.ok(C.advance(first,goal,16))
    assert.ok(Math.abs(first.yaw)<Math.abs(goal.yaw))
    const shoulder='upper'+F.arms[m.id]
    const look=F.pose(m,goal)
    assert.ok(distance(look.points[shoulder],m.b[shoulder])>.06)
    const shut=F.pose(m,C.cues(m.id,null,{jaw:0,stress:.96}))
    const open=F.pose(m,C.cues(m.id,null,{jaw:.89,stress:.96}))
    assert.notDeepEqual(shut.local[m.index.jaw],open.local[m.index.jaw])
    assert.deepEqual(shut.points[shoulder],open.points[shoulder])
    assert.ok(distance(open.points.head,m.b.head)>.45)
    const reach=F.pose(m,C.cues(m.id,null,null,{kind:'raise',reach:1,push:1}))
    const d=S.project(m.id,delta(reach.points[shoulder],m.b[shoulder]))
    assert.ok(Math.hypot(...d)>.5)
    const stop=C.cues(m.id)
    for(let j=0;j<60;j++)C.advance(first,stop,16)
    assert.deepEqual(first,stop)
  }
})
test('上身带动头部平移时，六人的脸部网格保持正向，肩线过渡不会牵扯五官',()=>{
  function area(a,b,c){return (b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x)}
  for(const m of models){
    const id=m.id,{surface,pose}=skull.bind(id)
    const {vertices,triangles}=surface(lips.rig(id,skull.models[id]))
    for(const sign of [-1,1]){
      const near=id===1||id===5
      const f={...E.sample(1,'watch',0),yaw:sign*.26,pitch:-.15,smile:.8,anchor:{dx:sign*(near?7:4.8),dy:near?7:5}}
      const apply=pose(f)
      for(const p of vertices)apply(p)
      let lowest=1e6
      for(let k=0;k<triangles.length;k+=6){
        const a=triangles[k],b=triangles[k+1],c=triangles[k+2],d=triangles[k+5]
        lowest=Math.min(lowest,area(a,b,c),area(d,c,b))
      }
      assert.ok(lowest>0,'座位 '+id+' 存在折返 '+lowest)
    }
  }
})
