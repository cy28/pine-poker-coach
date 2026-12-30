'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const skull=require('../游戏/skull.js')
const expression=require('../游戏/expression.js')
const dealer=require('../游戏/dealer.js')
const lips=require('../游戏/mouth.js')
const seats=[0,1,2,3,4,5]
const still=expression.sample(1,'watch',0)
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
const shots=[-.92,-.38,.51,.98,.64,.03].map((aim,i)=>({at:250+i*210,aim}))
function poses(id){
  if(!id)return Array.from({length:97},(_,i)=>dealer.look(shots,132+i*15,210)||still)
  const options=seats.filter(i=>i!==id).map(i=>expression.aim(id,i))
  for(const kind of ['ponder','glance','watch','smile'])for(const actor of [1,5])
    for(let i=0;i<=10;i++)options.push(expression.sample(id,kind,i/10,actor))
  return options
}
function area(a,b,c){
  return (b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x)
}

function mesh(id){
  const {pose,surface}=skull.bind(id)
  const mouth=lips.rig(id,skull.models[id])
  const {vertices,triangles}=surface(mouth)
  function check(face,speech){
    const project=pose(face)
    if(speech)mouth.update(speech)
    for(const p of vertices){
      if(p.lip){
        if(speech)mouth.move(p,speech)
        else p.mx=p.my=p.mz=0
      }
      project(p)
    }
    // 每格两片按相反顺序排列。口腔两排顶点闭合时，检查各自皮肤的方向。
    for(let i=0;i<triangles.length;i+=6){
      const a=triangles[i],b=triangles[i+1],c=triangles[i+2],d=triangles[i+5]
      if(!(area(a,b,c)>0&&area(d,c,b)>0))assert.fail('头模 '+id+' 面片翻转或重合 '+a.u+','+a.v)
    }
  }
  return {check,vertices}
}

test('荷官和五席的面部网格从发际到下巴都保持朝向，原位准确复原',()=>{
  for(const id of seats){
    const {check,vertices}=mesh(id)
    for(const f of poses(id))check(f)
    check(still)
    for(const p of vertices)assert.ok(Math.abs(p.x-p.u)+Math.abs(p.y-p.v)<1e-7)
  }
})

test('五席向不同方向报金额时，张口、展唇、圆唇、咬唇与闭唇不扯翻脸部网格',()=>{
  const sounds=[
    {jaw:.96,open:.96,wide:.23,teeth:.42},
    {jaw:.31,open:.31,wide:.87,teeth:.78},
    {jaw:.28,open:.28,round:1,teeth:.06},
    {jaw:.15,open:.15,wide:.18,bite:1,teeth:.68},
    {seal:1,round:.06}
  ]
  for(const id of seats.slice(1)){
    const {check,vertices}=mesh(id)
    for(const target of [-1,...seats])if(target!==id){
      const f=expression.aim(id,target)
      for(const shape of sounds)check(f,{jaw:0,open:0,wide:0,teeth:0,round:0,seal:0,bite:0,tongue:0,...shape})
    }
    check(still)
    for(const p of vertices)assert.ok(Math.abs(p.x-p.u)+Math.abs(p.y-p.v)<1e-7)
  }
})

test('六个头模的眼眶、鼻尖和唇角不受衣领牵制，镜框稳定，微笑不会夸张地扯宽嘴',()=>{
  for(const id of seats){
    const [,,,,nose,[x,y,r,b],eyes]=skull.models[id]
    const {vertex,pose}=skull.bind(id)
    const landmarks=[...eyes.map(e=>e.slice(0,2)),nose,[x,y],[r,b]]
    if(id===4)landmarks.push([1246,196],[1268,196],[1277,193],[1302,193])
    const points=landmarks.map(p=>vertex(...p))
    for(const p of points)assert.equal(p.weight,1,'头模 '+id+' 五官落入颈部或边缘过渡区')
    const widths=[[0,eyes.length,.94,1.06],[eyes.length+1,eyes.length+2,.89,1.11]]
    if(eyes.length===2)widths.push([0,1,.97,1.03])
    if(id===4)widths.push([5,6,.95,1.05],[7,8,.95,1.05])
    for(const f of poses(id)){
      points.forEach(pose(f))
      for(const [a,b,min,max] of widths){
        const before=Math.hypot(landmarks[a][0]-landmarks[b][0],landmarks[a][1]-landmarks[b][1])
        const ratio=distance(points[a],points[b])/before
        assert.ok(ratio>=min&&ratio<=max,'头模 '+id+' 标志点 '+a+' 到 '+b+' 的比例 '+ratio)
      }
    }
  }
})

test('荷官视线先于头部转向，连续出牌时平滑换向，跳过动画后归位',()=>{
  assert.equal(dealer.look(shots,0,210),null)
  assert.equal(dealer.look(shots,Infinity,210),null)
  let before=still,firstEye,firstHead
  for(let t=0;t<1650;t+=2){
    const f=dealer.look(shots,t,210)||still
    if(f.eyeX>0)firstEye??=t
    if(f.yaw>0)firstHead??=t
    assert.ok(Math.abs(f.eyeX-before.eyeX)<.025&&Math.abs(f.yaw-before.yaw)<.003)
    before=f
  }
  assert.ok(firstEye<firstHead)
  assert.equal(before,still)
})

test('逐席转头时眼鼻连线偏角在 2.2 度内，双眼间距变化小于 1%，仍有可见位移',()=>{
  for(const id of seats.slice(1)){
    const {pose,vertex}=skull.bind(id)
    const [,,,,nose,,eyes]=skull.models[id]
    const points=eyes.map(([x,y])=>vertex(x,y))
    const a=points[0],b=vertex(...nose)
    const direction=Math.atan2(b.v-a.v,b.u-a.u)
    const rest=p=>Math.hypot(p.u-a.u,p.v-a.v)
    let travel=0
    for(const actor of seats)if(actor!==id){
      const path=expression.turn(id,actor,null)
      for(let i=0;i<=100;i++){
        const project=pose(path.at(path.duration*i/100))
        points.forEach(project)
        project(b)
        const tilt=Math.abs(Math.atan2(b.y-a.y,b.x-a.x)-direction)*180/Math.PI
        assert.ok(tilt<2.2,'座位 '+id+' 眼鼻连线倾斜 '+tilt)
        assert.ok(Math.abs(distance(a,b)/rest(b)-1)<.012)
        if(points[1])assert.ok(Math.abs(distance(a,points[1])/rest(points[1])-1)<.01)
        travel=Math.max(travel,Math.hypot(a.x-a.u,a.y-a.v))
      }
    }
    assert.ok(travel>3&&travel<8,'座位 '+id+' 转头位移 '+travel)
  }
})
