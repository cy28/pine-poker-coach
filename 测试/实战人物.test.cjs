'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const F=require('../游戏/figure.js')
const contact=require('../游戏/contact.js')
const software=require('../游戏/softtable.js')
const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]))

test('六席均有成对的卡通眼睛、眉毛、表情和自己的服装配色，网格不依赖贴图',()=>{
  const tones=new Set()
  for(let id=0;id<6;id++){
    const model=F.build(id)
    assert.equal(model.uv,undefined)
    assert.equal(model.positions.length/3,model.kind.length)
    for(const name of ['Iris','Pupil','Sclera','Brow','Lash']){
      const list=model.parts.filter(p=>p.name===name)
      assert.equal(list.length,name==='Lash'&&[0,2,5].includes(id)?6:2)
      for(const p of list)assert.ok(p.count>0)
      assert.ok(model.positions[3*list[0].start]<0&&model.positions[3*list.at(-1).start]>0)
    }
    const sleeve=model.parts.find(p=>p.name.startsWith('Sleeve '))
    tones.add(model.colors.slice(3*sleeve.start,3*sleeve.start+3).join(','))
    assert.ok(model.parts.some(p=>p.name==='Smile'))
    for(const k of [1,2,3,4,5,6,7,8,10,11,12,13,14,15,16,17])assert.ok(model.kind.includes(k))
  }
  assert.equal(tones.size,6)
})
test('禁用图形加速时能在同一张画布上画六个角色，手部和下颌随骨架变化，桌心无遮挡',()=>{
  let frame
  const target={getContext:()=>({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData:i=>frame=i.data})}
  const r=software.create(target)
  const actors=F.names.map((_,i)=>{const m=F.build(i);return {m,render:r.attach(m)}})
  function draw(jaw){
    r.clear()
    for(const {m,render} of actors)render(F.pose(m,{targets:contact.targets(m,{},null),jaw}))
    r.finish()
    return frame.slice()
  }
  const closed=draw(0),opened=draw(.86),w=target.width
  const index=(x,y)=>4*(Math.floor(y*target.height/941)*w+Math.floor(x*w/1672))
  assert.equal(closed[index(833,550)+3],0)
  for(const [x,y,a] of contact.cameras){
    assert.equal(closed[index(x,y)+3],255)
    let changed=0
    for(let dy=1;dy<10;dy+=.3)for(let dx=-12;dx<=12;dx+=.25){
      if(x+dx*a<0||x+dx*a>=1672)continue
      const k=index(x+dx*a,y+dy*a)
      if(closed[k]!==opened[k])changed++
    }
    assert.ok(changed>2)
  }
})
test('荷官松手点与实体牌重合，收手与下一张起手在相反方向仍连续',()=>{
  const dealer=F.skeleton(0)
  for(const aim of [-1,-.42,0,.48,1]){
    assert.deepEqual(contact.deal(-.55,aim),contact.deal(.45,-aim))
    assert.equal(contact.cards(-.1,aim).visible,true)
    assert.equal(contact.cards(0,aim).visible,false)
    for(const phase of [-.01,0]){
      const {x,y}=contact.start(phase,aim)
      const expected=contact.screen(dealer,contact.cards(phase,aim).card)
      assert.ok(distance([501.6+x/512*331.056,63.047+y/512*343.465],expected)<1e-6)
    }
    let prior
    for(let j=0;j<=120;j++){
      const targets=contact.deal(j/120-.55,aim)
      const p=F.pose(dealer,{targets}).points
      if(prior)assert.ok(distance(prior,p.handR)<.7)
      assert.ok(distance(p.handL,targets.L.point)<.05)
      prior=p.handR
    }
  }
})
test('五位对手每次从自己的桌边坐姿伸手，手肘与肩膀相连，空闲手腕稳定',()=>{
  for(let id=1;id<=5;id++){
    const m=F.skeleton(id),side=F.arms[id],other=side==='L'?'R':'L'
    const targets=contact.targets(m,{},null)
    const rest=F.pose(m,{targets}).points
    const [cx,cy]=contact.cameras[id]
    const tip={x:cx+(id<3?1:-1)*(contact.near(id)?271:78),y:cy+(contact.near(id)?292:267)}
    for(const reach of [0,.12,.5,.9,1]){
      const pose=F.pose(m,{reach:reach*.33,targets:contact.targets(m,{}, {tip,reach,push:reach*.5,pinch:0})})
      const p=pose.points,hand='hand'+side,elbow='fore'+side
      assert.ok(distance(p['hand'+other],rest['hand'+other])<.05)
      assert.ok(Math.abs(distance(p[hand],p[elbow])-distance(m.b[hand],m.b[elbow]))<1e-6)
      if(!reach)assert.ok(distance(p[hand],rest[hand])<1e-6)
      if(reach===1)assert.ok(distance(p[hand],rest[hand])>4)
    }
  }
})
