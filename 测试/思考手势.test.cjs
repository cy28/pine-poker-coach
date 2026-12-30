'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const vm=require('node:vm')
const {sample}=require('../游戏/expression.js')

// 只记录关节变换。腕部最后一次平移把原图手腕送回原点，之前的平移给出投影位置。
function prepare(id,trace){
  let tiles=0,masks=0
  const poses=[],scales=[],angles=[],stack=[]
  const noop=()=>{}
  const context={
    globalAlpha:1,
    translate(x,y){poses.push([x,y])},
    save(){stack.push(this.globalAlpha)},restore(){this.globalAlpha=stack.pop()},
    scale(x){scales.push(x)},
    rotate(a){angles.push(a)},
    beginPath:noop,arc:noop,clip:noop,drawImage:noop
  }
  const document={createElement(){
    tiles++
    return {getContext:()=>({
      save:noop,restore:noop,translate:noop,clip:noop,drawImage:noop,stroke:noop,
      getImageData(x,y,w,h){return {data:new Uint8ClampedArray(w*h*4).fill(255)}},
      putImageData({data}){
        assert.ok(data.some((n,i)=>i%4===3&&n>0&&n<255),'接缝要有半透明过渡')
        masks++
      }
    })}
  }}
  const source=fs.readFileSync(require.resolve('../游戏/thought.js'),'utf8')
  const {rig}=vm.runInNewContext(source+'\nPokerThought',{document,Path2D:class{}})
  const paint=rig(id,{base:{},ponder:{},look:{}}),initial=tiles
  const cached=masks
  assert.ok(cached>=2,'每席的前臂和手掌应分别处理接缝')
  return (t,dx,dy)=>{
    poses.length=scales.length=angles.length=0
    paint(context,t,dx,dy)
    assert.equal(tiles,initial,'不应逐帧创建新图层')
    assert.equal(masks,cached,'手势不应逐帧处理遮罩')
    assert.equal(stack.length,0)
    assert.equal(context.globalAlpha,1,'袖褶透明度不应影响后面的手掌或下一帧')
    if(!t){
      assert.equal(poses.length,0)
      return
    }
    assert.equal(scales.length,id===2?2:1,'交握手势需要单独驱动另一侧前臂')
    assert.ok(scales.every(s=>s>0&&Number.isFinite(s)))
    const [x,y]=poses.at(-2),[ox,oy]=poses.at(-1)
    // 手掌的角度减去前臂的总转角，得到腕部相对袖口的转动。
    const turn=angles.at(-1)-angles.at(-2)-angles.at(-3)
    trace?.({x,y,scale:scales.at(-1),elbow:poses.at(-4),sleeve:poses[0],turn})
    return [x+ox,y+oy]
  }
}

test('四席托腮和交握时肘部不离桌，手腕接近面部时与袖口保持同向',()=>{
  for(const [id,anchor] of [[1,[254,797]],[2,[315,394]],[3,[869,337]],[5,[1310,785]]]){
    const frames=[],draw=prepare(id,frame=>frames.push(frame))
    for(const dx of [-7,0,7])for(const dy of [-5,0,5]){
      // 抬起到 65% 以后，近席的袖口也已越过前景衣袖。
      for(let i=130;i<=200;i++)draw(i/200,dx,dy)
    }
    for(const f of frames){
      assert.deepEqual(f.elbow,anchor)
      assert.ok(f.scale>.59&&f.scale<1.16,'前臂过度伸缩，座位 '+id)
      assert.ok(Math.abs(f.turn)<.42,'手腕与袖口角度相差过大，座位 '+id)
    }
  }
})

test('Daniel 扶镜时肘尖不离桌，抬腕带动袖褶，放手时回到同一位置',()=>{
  const frames=[],draw=prepare(4,frame=>frames.push(frame))
  for(let i=1;i<=200;i++)draw(i/200,0,0)
  for(let i=199;i>=1;i--)draw(i/200,0,0)
  for(const [i,f] of frames.entries()){
    assert.deepEqual(f.elbow,[1197,362])
    assert.ok(f.scale>.30&&f.scale<1.04,'前臂不应在抬腕时缩成一团')
    assert.deepEqual(f,frames[frames.length-1-i])
  }
  assert.ok(Math.max(...frames.map(f=>f.x))>1236,'手先向面颊外侧抬起')
  assert.ok(frames[0].sleeve[1]>-.1&&frames[50].sleeve[1]<-3)
  assert.deepEqual([frames[199].x,frames[199].y],[1209,254])
})

test('五席思考时手掌贴合面部追踪点，离开支点后平稳收回，两端不留手影',()=>{
  for(let id=1;id<=5;id++){
    const draw=prepare(id)
    assert.deepEqual(draw(1,6,-4),[6,-4])
    assert.deepEqual(draw(1.001,-7,3),[-7,3])
    let previous
    for(let i=0;i<=480;i++){
      const {hand}=sample(id,'ponder',i/480)
      const now=draw(hand,6,-4)
      if(now&&previous){
        assert.ok(Math.hypot(now[0]-previous[0],now[1]-previous[1])<5,'手腕轨迹突变，座位 '+id)
      }
      previous=now
    }
  }
})
