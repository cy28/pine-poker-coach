'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const vm=require('node:vm')
const fs=require('node:fs')

function table(wide=false){
  let pending,serial=0
  const clock={performance:{now:()=>0},requestAnimationFrame(f){pending=f;return ++serial},cancelAnimationFrame(){pending=null}}
  const camera=vm.runInNewContext(fs.readFileSync(require.resolve('../游戏/camera.js'),'utf8')+'\nPokerCamera',clock)
  const node=()=>({style:{setProperty(k,v){this[k]=v},removeProperty(k){delete this[k]}}})
  const scene=node(),hand=node(),arrow=node()
  const places=()=>Array.from({length:5},()=>{
    const pocket=node()
    return {...node(),querySelector:()=>pocket}
  })
  const seats=places()
  const stage={
    querySelector:s=>({'.scene':scene,'.handzone':hand,'#turnArrow':arrow,'#board .card:nth-child(4)':wide})[s],
    querySelectorAll:()=>seats,classList:{contains:()=>false}
  }
  const zoom=()=>Number(scene.style.transform?.match(/scale\((.*?)\)/)?.[1]||1)
  const tick=ms=>{const f=pending;pending=null;f?.(ms)}
  const rebind=(next=wide)=>{wide=next;seats.splice(0,5,...places())}
  return {...camera.create(stage),scene,hand,arrow,seats,zoom,tick,rebind}
}

test('对面三席比近座推得更近，箭头、手掌和人物同步，复位不留偏移',()=>{
  const c=table()
  for(let id=1;id<=5;id++){
    c.focus(id,false)
    c.tick(100)
    assert.equal(c.zoom(),1)
    c.tick(510)
    const half=c.zoom()
    c.tick(1000)
    assert.ok(half>1&&c.zoom()>half)
    if(id===1||id===5)assert.ok(c.zoom()<1.2)
    else assert.ok(c.zoom()>1.3)
    assert.equal(c.scene.style.transform,c.hand.style.transform)
    assert.equal(c.seats[id-1].style.translate,c.arrow.style.translate)
    c.reset()
    assert.equal(c.zoom(),1)
    assert.ok(!c.hand.style.transform&&!c.arrow.style.translate)
    for(const s of c.seats)assert.ok(!s.style.translate&&!s.style.opacity&&s.querySelector('.hole').style.opacity===undefined)
  }
})

test('报完较长金额才退镜头，普通出手不增加标准档停留',()=>{
  const c=table()
  c.focus(4,false)
  c.tick(1100)
  const peak=c.zoom(),short={hold:2100}
  c.hold(short,980)
  assert.equal(short.hold,2100)
  const speech={hold:2540},draw=c.hold(speech,2460)
  draw(2460)
  assert.equal(c.zoom(),peak)
  draw((2460+speech.hold)/2)
  assert.ok(c.zoom()>1&&c.zoom()<peak)
  draw(speech.hold)
  assert.equal(c.zoom(),1)
})

test('快速档缩短行程，切换快进、结束或本人行动会取消未完成的推近',()=>{
  const c=table()
  c.focus(2,true)
  c.tick(210)
  assert.ok(c.zoom()>1&&c.zoom()<1.25)
  c.focus(3,false)
  c.tick(420)
  c.reset()
  c.tick(1000)
  assert.equal(c.zoom(),1)
  for(const id of [0,-1]){
    c.focus(5,false)
    c.focus(id,false)
    c.tick(1000)
    assert.equal(c.zoom(),1)
  }
})

test('转牌、河牌两端留给公共牌，中座牌背不向下穿过牌面',()=>{
  for(const id of [1,2,3,4,5]){
    const c=table(true)
    c.focus(id,false)
    for(const ms of [400,710,1050]){
      c.tick(ms)
      const shift=i=>(c.seats[i-1].style.translate||'0 0').split(' ').map(parseFloat)
      assert.ok(shift(2)[0]<=0)
      assert.ok(shift(4)[0]>=0)
      assert.ok(shift(3)[1]<=0)
    }
  }
})

test('逐个看立即点名时也能看清，等到推近后点名则保持原倍率',()=>{
  const c=table()
  c.focus(2,false)
  c.tick(90)
  c.focus(2,false,true)
  c.tick(210)
  assert.ok(c.zoom()>1.18)
  c.focus(4,false)
  c.tick(1000)
  const peak=c.zoom()
  c.focus(4,false,true)
  c.tick(200)
  assert.equal(c.zoom(),peak)
})

test('连续行动和跳过空席都从当前构图直接过渡，倍率与平移没有回摆',()=>{
  for(const quick of [false,true]){
    const c=table()
    const coords=()=>c.scene.style.transform.match(/-?[\d.]+/g).map(Number)
    c.focus(1,quick)
    c.tick(1300)
    for(const id of [2,3,4,5,2,4,1,3,5]){
      const before=c.scene.style.transform
      const seats=c.seats.map(s=>s.style.translate)
      const display={hold:2100}
      assert.equal(c.hold(display,2330,true),undefined)
      assert.equal(display.hold,2410)
      c.rebind()
      c.focus(id,quick)
      assert.equal(c.scene.style.transform,before)
      assert.deepEqual(c.seats.map(s=>s.style.translate),seats)
      const samples=[coords()]
      for(let time=16;time<=1280;time+=16){
        c.tick(time)
        assert.ok(c.zoom()>1.05)
        assert.equal(c.scene.style.transform,c.hand.style.transform)
        samples.push(coords())
      }
      for(const [axis,start] of samples[0].entries()){
        const end=samples.at(-1)[axis],sign=Math.sign(end-start)
        for(let i=1;i<samples.length;i++){
          const delta=samples[i][axis]-samples[i-1][axis]
          assert.ok(sign?delta*sign>=-1e-8:Math.abs(delta)<1e-8)
        }
      }
      assert.equal(c.arrow.style.translate,c.seats[id-1].style.translate)
    }
    const display={hold:2100},back=c.hold(display,950,false)
    back(display.hold)
    assert.equal(c.zoom(),1)
  }
})

test('发公共牌期间保持机位，转牌先给牌面腾位，发完才转向下一席',()=>{
  const c=table()
  c.focus(2,false)
  c.tick(1200)
  const before=c.scene.style.transform
  c.hold({hold:2100},1100,true)
  c.rebind(true)
  c.serve()
  for(let t=0;t<=900;t+=20){
    c.tick(t)
    assert.equal(c.scene.style.transform,before)
    assert.equal(c.hand.style.transform,before)
  }
  assert.ok(parseFloat(c.seats[1].style.translate)<=0)
  c.focus(4,false)
  assert.equal(c.scene.style.transform,before)
  c.tick(1200)
  assert.notEqual(c.scene.style.transform,before)
  assert.equal(c.zoom(),1.37)
})

test('同一人跨轮继续行动时画面不动，平移中途切快进立即还原',()=>{
  const c=table()
  c.focus(3,false)
  c.tick(1100)
  const before=c.scene.style.transform
  c.hold({hold:2100},900,true)
  c.rebind()
  c.serve()
  c.focus(3,false)
  c.tick(450)
  assert.equal(c.scene.style.transform,before)
  c.focus(5,false)
  c.tick(320)
  const partial=c.scene.style.transform
  c.rebind()
  c.focus(5,false,true)
  assert.equal(c.scene.style.transform,partial)
  c.tick(120)
  c.reset()
  c.tick(900)
  assert.equal(c.zoom(),1)
  assert.equal(c.arrow.style.translate,'')
})
