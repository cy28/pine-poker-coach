'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const vm=require('node:vm')
const {sample,timing,stroke}=require('../游戏/gestures.js')

// 1672 × 941 整桌画面，各席靠手一侧的牌角、筹码和桌面高度。
const seats=[[385,310,605],[385,310,495],[1041,1135,440],[1287,1340,495],[1287,1340,605]]
const joints=['elbow','wrist','knuckle','tip']
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)

test('跟注和加注时，袖口和表带贴着手腕转动，两层使用相同的位置且不逐帧裁片',()=>{
  const noop=()=>{}
  let tiles=0,masks=0
  const document={createElement(){
    tiles++
    return {getContext:()=>({
      save:noop,restore:noop,translate:noop,clip:noop,drawImage:noop,stroke:noop,fillRect:noop,
      createLinearGradient(...coords){
        assert.ok(coords.every(Number.isFinite))
        masks++
        return {addColorStop:noop}
      }
    })}
  }}
  const src=fs.readFileSync(require.resolve('../游戏/armart.js'),'utf8')
  const art=vm.runInNewContext(src+'\nPokerArmArt',{document,Path2D:class{}})
  for(const id of [1,2,3,4,5]){
    const [,x,y]=seats[id-1]
    const target={x,y}
    const parts=art.rig(id,{})
    const cached=[tiles,masks]
    // Daniel 的衬衫卷在肘部，其余四席的袖口或手表随腕移动。
    assert.equal(!!parts.cuff,id!==4)
    const ctx={
      save:noop,restore:noop,translate:noop,rotate:noop,scale:noop,transform:noop,
      clip:noop,drawImage:noop,fillRect:noop,createRadialGradient:()=>({addColorStop:noop})
    }
    const draws=[]
    if(parts.cuff){
      const cuff=parts.cuff
      parts.cuff=(g,pose)=>{
        const translations=[],rotations=[]
        cuff({...g,translate:(x,y)=>translations.push({x,y}),rotate:a=>rotations.push(a),
          scale:()=>assert.fail('腕表和袖口不可跟着前臂拉长')},pose)
        draws.push({...translations[0],angle:rotations[0]})
      }
    }
    for(const kind of ['call','raise']){
      let prev
      for(let i=0;i<=300;i++){
        const pose=sample(id,kind,i/300,target)
        draws.length=0
        art.paint(ctx,parts,pose)
        art.hand(ctx,parts,pose)
        if(!parts.cuff)continue
        assert.equal(draws.length,2)
        const [a,b]=draws
        assert.deepEqual(a,b)
        const slip=distance(a,pose.wrist)
        assert.ok(slip<3&&Number.isFinite(a.angle))
        if(!i||i===300)assert.ok(slip<1e-6)
        if(i===150)assert.ok(distance(a,pose.elbow)<distance(pose.wrist,pose.elbow))
        if(prev)assert.ok(Math.abs(a.angle-prev.angle)<.12,'袖口突然反转，座位 '+id)
        prev=a
      }
    }
    assert.deepEqual([tiles,masks],cached)
  }
  assert.ok(masks>0)
})

test('五席伸手和收手全程连续，动作完成后关节回到原位',t=>{
  t.mock.method(Math,'random',()=>assert.fail('手势不应消耗牌局随机数'))
  for(const [i,[card,chip,y]] of seats.entries()){
    for(const kind of ['peek','call','raise','fold','check']){
      const label='座位 '+(i+1)+' '+kind
      const target=Object.freeze({x:kind==='call'||kind==='raise'?chip:card,y})
      const at=u=>sample(i+1,kind,u,target)
      const first=at(0)
      let prev=first,nearest=Infinity
      for(let n=1;n<=1000;n++){
        const pose=at(n/1000)
        for(const joint of joints){
          assert.ok(distance(prev[joint],pose[joint])<4,label+' '+joint+' 在 '+n+'/1000 处跳动')
        }
        nearest=Math.min(nearest,distance(pose.tip,target))
        prev=pose
      }
      for(const joint of joints)assert.ok(distance(first[joint],prev[joint])<1,label+' 没有收回 '+joint)
      // 过牌只需轻敲桌面，不要求碰到牌或筹码。
      if(kind!=='check')assert.ok(nearest<28,label+' 指尖离目标最近仍有 '+nearest+' 像素')
    }
  }
})

test('同一席面对同一堆筹码，跟注和加注的手势能区分',()=>{
  for(const [i,[,x,y]] of seats.entries()){
    const target=Object.freeze({x,y})
    let difference=0
    for(let n=1;n<100;n++){
      const call=sample(i+1,'call',n/100,target),raise=sample(i+1,'raise',n/100,target)
      difference=Math.max(difference,distance(call.wrist,raise.wrist),distance(call.tip,raise.tip))
    }
    assert.ok(difference>4,'座位 '+(i+1)+' 跟注和加注动作过于相似')
  }
})

test('到达牌角和筹码时刻不变，离手前物件与指尖同步',()=>{
  const phases={peek:[1100,368,0],check:[745,260,0],fold:[845,235,117],call:[940,290,122],raise:[1120,375,170]}
  for(const [kind,[duration,contact,release]] of Object.entries(phases)){
    assert.deepEqual(timing[kind],{duration,contact})
    for(const [i,[card,chip,y]] of seats.entries()){
      const id=i+1,x=kind==='call'||kind==='raise'?chip:card
      for(let ms=0;ms<=release;ms++){
        const u=(contact+ms)/duration
        const p=sample(id,kind,u,{x,y}),d=stroke(id,kind,u)
        assert.ok(distance(p.tip,{x:x+d.x,y:y+d.y})<1e-7)
      }
    }
  }
})

test('过牌时指尖敲两次，第二下轻些，掌根不跟着整只手上下跳',()=>{
  const start=timing.check.contact/timing.check.duration
  for(const [i,[card,,y]] of seats.entries()){
    const x=card+(i<2?77:-77)
    const at=t=>sample(i+1,'check',start+t*(.64-start),{x,y})
    const first=at(.25),second=at(.75)
    assert.ok(first.tip.y<second.tip.y&&second.tip.y<y)
    assert.ok(Math.abs(at(.5).tip.y-y)<1e-7)
    assert.ok(distance(first.wrist,at(0).wrist)<.25*(y-first.tip.y))
  }
})

test('远座收手时仍留有袖口宽度，分池时调整牌的位置也不折腕',()=>{
  for(const [id,min] of [[3,44],[4,32]]){
    const [card,chip,y]=seats[id-1]
    for(const kind of Object.keys(timing))for(const dy of [0,-35,12]){
      const x=kind==='check'?card-77:kind==='call'||kind==='raise'?chip:card
      for(let i=0;i<=250;i++){
        const {wrist,elbow}=sample(id,kind,i/250,{x,y:y+dy})
        assert.ok(distance(wrist,elbow)>=min)
      }
    }
  }
})
