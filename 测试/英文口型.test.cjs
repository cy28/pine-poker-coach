'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const speech=require('../游戏/speech.js')
const lines=require('../游戏/lines.js')
const spoken=require('../游戏/spoken.js')

const seats=[1,2,3,4,5]
const channels=['open','wide','round','teeth','bite']
function desk(){
  const sources=[]
  const context={
    currentTime:17.5,state:'running',
    createBuffer(channels,n,sampleRate){
      const samples=new Float32Array(n)
      return {duration:n/sampleRate,sampleRate,length:n,getChannelData:()=>samples}
    },
    createBufferSource(){
      return {connect(){},disconnect(){},start(){sources.push(this)},stop(){this.stopped=true}}
    }
  }
  const output={context,gain:{value:.6}}
  return {context,sources,...speech.create({output})}
}

function atRest(voice,ms){
  const lips=voice.lips(ms)
  for(const k of channels)assert.ok(Math.abs(lips[k])<1e-6,k+' 未在 '+ms+' 毫秒复位')
}

// 每两毫秒检查一次，避免只在整帧位置采样而漏掉音节交界处的跳变。
function inspect(voice,label){
  atRest(voice,0)
  const last=channels.map(()=>0)
  const peak={open:0,wide:0,round:0,teeth:0,bite:0}
  for(let t=2;t<voice.duration+2;t+=2){
    const ms=Math.min(t,voice.duration),lips=voice.lips(ms)
    for(let i=0;i<channels.length;i++){
      const key=channels[i],x=lips[key]
      if(!Number.isFinite(x)||x<0||x>1)assert.fail(label+' '+key+' 超出范围 '+x)
      if(Math.abs(x-last[i])>.35)assert.fail(label+' '+key+' 在 '+ms+' 毫秒跳变')
      peak[key]=Math.max(peak[key],x)
      last[i]=x
    }
  }
  atRest(voice,voice.duration)
  assert.ok(peak.open>.05,label+' 未开口')
  return peak
}

test('语音进度跟随音频时钟，替换、停止或自然结束都让对应口型复位',()=>{
  const {say,stop,context,sources}=desk()
  const first=say(1,{kind:'call',amount:20})
  assert.equal(first.elapsed(),0)
  context.currentTime+=.125
  assert.ok(Math.abs(first.elapsed()-125)<1e-6)
  const second=say(2,{kind:'raise',amount:70})
  assert.equal(first.elapsed(),first.duration)
  atRest(first,first.elapsed())
  assert.equal(second.elapsed(),0)
  sources[0].onended()
  context.currentTime+=.0625
  assert.ok(Math.abs(second.elapsed()-62.5)<1e-6)
  stop()
  assert.equal(second.elapsed(),second.duration)
  atRest(second,second.elapsed())
  const third=say(3,{kind:'check'})
  sources[2].onended()
  assert.equal(third.elapsed(),third.duration)
  atRest(third,third.elapsed())
})

test('五位对手的长短动作和整句金额连续，Fold、Call twenty、Raise to seventy 有不同唇形',()=>{
  const {say}=desk()
  for(const id of seats)for(const short of [false,true]){
    for(const kind of ['check','fold','call','bet','raise','all']){
      const voice=say(id,kind==='all'?{kind:'raise',all:true}:{kind},short)
      const peak=inspect(voice,id+' '+kind+' short='+short)
      if(kind==='fold')assert.ok(peak.bite>.05,'Fold 的 F 缺少唇齿接触')
    }
    for(const key of ['call20','raise70',...Object.keys(spoken[id].phrases)]){
      const [,kind,amount]=/^(call|raise|bet)(\d+)$/.exec(key)
      const voice=say(id,{kind,amount:Number(amount)},short)
      const peak=inspect(voice,id+' '+key+' short='+short)
      if(key==='call20')assert.ok(peak.round>.05,'Call twenty 缺少圆唇')
      if(key==='raise70')assert.ok(peak.wide>.05,'Raise to seventy 缺少展唇')
    }
  }
})

test('拼接金额的末尾数字也有对应发音，关闭金额后只读动作',()=>{
  const {say}=desk()
  for(const id of seats)for(const short of [false,true]){
    const act={kind:'call',amount:55}
    const withNumber=say(id,act,short)
    inspect(withNumber,id+' call55')
    // 末尾 five 的 F 和 V 应有唇齿接触，单独的 call 没有这两个辅音。
    let bite=0
    for(let t=withNumber.duration*.5;t<withNumber.duration;t+=5)
      bite=Math.max(bite,withNumber.lips(t).bite)
    const plain=inspect(say(id,act,short,false),id+' call')
    assert.ok(bite>plain.bite+.05,'座位 '+id+' 的 five 没有区别于 call')
    inspect(say(id,{kind:'raise',amount:17599},short),id+' raise17599')
  }
})

test('整句和拼接金额全下时，100 毫秒静音中间收口，随后重新说 All in',()=>{
  const {say,sources}=desk()
  for(const id of seats)for(const amount of [35,237]){
    const voice=say(id,{kind:'raise',amount,all:true})
    inspect(voice,id+' all '+amount)
    const audio=sources.at(-1).buffer
    // All in 追加的是本席短句，按实际录音长度反推静音区间。
    const tail=audio.length-Buffer.from(lines[id][11],'base64').length/2
    const ms=tail*1000/audio.sampleRate
    assert.ok(audio.getChannelData(0).subarray(tail-2400,tail).every(x=>x===0))
    for(const offset of [40,50,60]){
      const lips=voice.lips(ms-offset)
      assert.ok(channels.every(k=>lips[k]<.15),'座位 '+id+' 在停顿时仍在说话')
    }
    let open=0
    for(let t=ms;t<voice.duration;t+=5)open=Math.max(open,voice.lips(t).open)
    assert.ok(open>.05,'座位 '+id+' 的 All in 缺少再次开口')
  }
})

test('五席的时标覆盖每条内置录音，长度与解码样本相符',()=>{
  const phones=require('../游戏/phonemes.js'),amounts=require('../游戏/amounts.js')
  let seen=0
  for(const id of seats){
    const clips=[
      ...lines[id].map((data,n)=>['line'+n,data,2]),
      ...Object.entries(amounts[id]).map(([k,data])=>[k,data,2]),
      ...Object.entries(spoken[id].phrases).map(([k,data])=>[k,data,1]),
      ...Object.entries(spoken[id].units).map(([k,data])=>['unit'+k,data,1])
    ]
    for(const [key,data,bytes] of clips){
      const [phonesHere,...end]=phones[id][key]
      assert.equal(phonesHere.length,end.length)
      assert.ok(end.every((value,j)=>Number.isInteger(value)&&value>=(end[j-1]||0)))
      assert.ok(Math.abs(end.at(-1)*240-Buffer.byteLength(data,'base64')/bytes)<=120,id+' '+key)
      seen++
    }
  }
  assert.equal(seen,610)
})

test('五句设置试听按录音中的实际时刻闭唇、张口和碰齿',()=>{
  const {say}=desk()
  const james=say(1,{kind:'raise',amount:148})
  assert.ok(james.lips(710).round>.6) // to
  assert.ok(james.lips(1250).bite>.6) // forty
  const sophia=say(2,{kind:'call',amount:26})
  assert.ok(sophia.lips(470).open>.5)
  assert.ok(sophia.lips(710).open<.1)
  assert.ok(sophia.lips(1330).teeth>.5) // six 末尾
  const ethan=say(3,{kind:'bet',amount:40})
  assert.ok(ethan.lips(170).seal>.8&&ethan.lips(170).open<.1) // b
  assert.ok(ethan.lips(253).open>.45&&ethan.lips(405).bite>.4)
  const daniel=say(4,{kind:'raise',amount:87})
  assert.ok(daniel.lips(1030).teeth>.6&&daniel.lips(1220).bite>.55) // seven
  const isabella=say(5,{kind:'call',amount:61})
  assert.ok(isabella.lips(715).wide>.45&&isabella.lips(1176).round>.55) // sixty one
})

test('音频输出落后、停顿或时标回退时嘴部不抢先、不倒放',()=>{
  const {say,context}=desk()
  let output=context.currentTime
  context.getOutputTimestamp=()=>({contextTime:output})
  const voice=say(4,{kind:'call',amount:26})
  context.currentTime+=.1
  assert.equal(voice.elapsed(),0)
  output+=.065
  assert.ok(Math.abs(voice.elapsed()-65)<.01)
  output-=.005
  assert.ok(Math.abs(voice.elapsed()-65)<.01)
})

const skull=require('../游戏/skull.js')
const mouthMotion=require('../游戏/mouth.js')
const expression=require('../游戏/expression.js')
function movingMouth(id){
  const head=skull.bind(id),model=skull.models[id],mouth=mouthMotion.rig(id,model)
  const {edges}=head.surface(mouth),n=edges.length/2,left=model[0][0]
  const project=head.pose(expression.aim(id,0))
  return shape=>{
    mouth.update(shape)
    for(const {point:p} of edges){
      if(p.lip)mouth.move(p,shape)
      project(p)
    }
    let gap=0,outside=0,slide=0,peak
    for(let i=0;i<n;i++){
      const a=edges[i].point,b=edges[i+n].point,x=a.u+left
      const d=Math.hypot(a.x-b.x,a.y-b.y)
      if(x<=mouth.lo||x>=mouth.hi)outside=Math.max(outside,d)
      if(d>gap){gap=d;peak=(x-mouth.lo)/(mouth.hi-mouth.lo)}
      slide=Math.max(slide,Math.abs(a.mx||0),Math.abs(b.mx||0))
    }
    return {gap,outside,slide,peak}
  }
}

test('五席说 Bet forty 时，B 的闭唇不受相邻元音与下颌滞后影响',()=>{
  const {say}=desk()
  for(const id of seats){
    const draw=movingMouth(id),voice=say(id,{kind:'bet',amount:40})
    let closure=false,opened=0
    for(let t=0;t<=voice.duration;t+=10){
      const m=voice.lips(t),{gap,outside}=draw(m)
      assert.ok(outside<1e-6)
      if(m.seal>=.72){
        assert.ok(gap<1e-6)
        if(m.jaw>.12&&m.open>.05)closure=true
      }
      opened=Math.max(opened,gap)
    }
    assert.ok(closure)
    assert.ok(opened>1.3)
  }
})
test('近座的开口集中在唇尖内侧，圆唇时口角不扯动脸颊',()=>{
  for(const id of [1,5]){
    const draw=movingMouth(id),rest={jaw:0,open:0,wide:0,round:0,bite:0,seal:0,teeth:0,tongue:0}
    const {gap,outside,peak}=draw({...rest,jaw:.96,open:.96,wide:.23,teeth:.42})
    assert.ok(gap>6&&outside<1e-6)
    const t=id===1?peak:1-peak
    assert.ok(t>.45&&t<.86)
    const round=draw({...rest,jaw:.28,open:.28,round:1,teeth:.06})
    assert.ok(round.slide<2&&round.outside<1e-6&&round.gap>1)
    assert.equal(draw(rest).gap,0)
  }
})
