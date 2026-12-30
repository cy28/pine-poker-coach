'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const lines=require('../游戏/lines.js')
const speech=require('../游戏/speech.js')
const fx=require('../游戏/effects.js')
const kinds=['check','call','bet','raise','fold','all']

function desk(){
  const plays=[],pans=[]
  let decoded=0
  const context={
    createBuffer(channels,n,rate){
      assert.equal(channels,1)
      assert.equal(rate,24000)
      const samples=new Float32Array(n)
      decoded++
      return {duration:n/rate,getChannelData:()=>samples}
    },
    createBufferSource(){
      return {connect(node){this.node=node},start(){plays.push(this)},stop(){this.stopped=true},disconnect(){}}
    },
    createStereoPanner(){
      const pan={value:0}
      pans.push(pan)
      return {pan,connect(){},disconnect(){}}
    }
  }
  const output={context,gain:{value:.55}}
  return {plays,pans,output,get decoded(){return decoded},...speech.create({output})}
}

test('六个座位的六种行动各有长短版，实际解码出声，口型按该句起落，快进留有间隙',()=>{
  assert.equal(lines.length,6)
  assert.equal(new Set(lines.flat()).size,72)
  const d=desk()
  for(let id=0;id<6;id++){
    assert.equal(lines[id].length,12)
    for(let i=0;i<12;i++){
      const kind=kinds[i%6],voice=d.say(id,{kind:kind==='all'?'raise':kind,all:kind==='all'},i>=6)
      assert.equal(voice.kind,kind)
      assert.ok(voice.duration>=250&&voice.duration<=(i>=6?620:1000))
      assert.equal(voice.envelope[0],0)
      assert.equal(voice.envelope.at(-1),0)
      assert.ok(voice.envelope.some(x=>x>.4))
      assert.ok(voice.envelope.every(x=>x>=0&&x<=1))
      const pcm=d.plays.at(-1).buffer.getChannelData(0)
      const file=Buffer.from(lines[id][i],'base64')
      assert.equal(file.length,pcm.length*2)
      for(let j=0;j<pcm.length;j+=79)assert.equal(pcm[j],file.readInt16LE(j*2)/32768)
      assert.equal(Math.sign(d.pans.at(-1).value),id===0?0:id<=2?-1:1)
    }
  }
  assert.equal(d.plays.length,72)
  assert.equal(d.decoded,72)
})

test('过牌、跟注、首注、加注、弃牌与全下共用行动判定。发公共牌和无行动时不发声',()=>{
  const initial={actor:1,stack:80,bet:10,call:20,target:30}
  const d=desk()
  for(const [state,move,to,want] of [
    [{call:0},'call',null,'check'],[{},'call',null,'call'],[{},'fold',null,'fold'],
    [{bet:0,call:0,target:0},'raise',15,'bet'],[{},'raise',50,'raise'],
    [{stack:20},'call',null,'all'],[{},'raise',90,'all']
  ]){
    const before={...initial,...state}
    const act=fx.decision(before,move,to)
    assert.equal(d.say(before.actor,act).kind,want)
    const display=fx.actionDisplay(before,{},move,to,'',3000,false)
    assert.equal(display.kind,act.kind)
    assert.equal(display.all,act.all)
    assert.equal(display.cost,act.cost)
    assert.equal(d.say(before.actor,act,true).kind,want)
  }
  assert.equal(d.say(0,fx.decision({actor:-1},'call')),undefined)
  assert.equal(d.say(1,fx.decision(initial)),undefined)
  assert.equal(d.plays.length,14)
})

test('静音、切人、重用音频和无声回退不影响牌局，也不叠读上一步',()=>{
  const d=desk(),fold={kind:'fold'}
  assert.equal(d.decoded,0)
  d.say(1,fold)
  d.say(1,fold)
  assert.equal(d.decoded,1)
  assert.equal(d.plays[0].stopped,true)
  d.plays[0].onended()
  d.stop()
  assert.equal(d.plays[1].stopped,true)
  d.output.gain.value=0
  d.say(3,fold)
  assert.equal(d.plays.length,2)
  d.output.gain.value=.25
  delete d.output.context.createStereoPanner
  d.say(4,fold)
  assert.equal(d.plays.at(-1).node,d.output)
  d.output.context.state='closed'
  assert.equal(d.say(1,fold),undefined)
  assert.equal(speech.create({}).say(3,fold),undefined)
  assert.equal(d.plays.length,3)
})

const lesson=require('../游戏/lesson.js')
const amounts=require('../游戏/amounts.js')
const spoken=require('../游戏/spoken.js')
function phrase(id,key){
  const samples=Buffer.from(spoken[id].phrases[key],'base64')
  const result=Buffer.alloc(samples.length*2)
  for(let i=0;i<samples.length;i++){
    const n=samples.readInt8(i)/127
    const sample=Math.sign(n)*(256**Math.abs(n)-1)/255
    result.writeInt16LE(Math.fround(sample)*32768,i*2)
  }
  return result
}

function pcm(d){
  const samples=d.plays.at(-1).buffer.getChannelData(0)
  const bytes=Buffer.alloc(2*samples.length)
  samples.forEach((s,i)=>bytes.writeInt16LE(s*32768,2*i))
  return bytes
}
const join=(...clips)=>Buffer.concat(clips.map(s=>typeof s==='string'?Buffer.from(s,'base64'):s))

test('第六课从加到 30、50、70 到跟 20，核对实际音频，换轮、首注、结算不改写数字',()=>{
  const d=desk(),g=lesson.create()
  function act(move,to){
    const b=fx.snapshot(g),label=g.act(move,to)
    const a=fx.decision(b,move,to)
    const display=fx.actionDisplay(b,fx.cues(b,g,move),move,to,label,3000,false)
    const sent=d.say(b.actor,a)
    assert.equal(sent.amount,display.amount)
    return [sent.kind,sent.amount,display.cost]
  }
  assert.deepEqual(act('raise',30),['raise',30,30])
  assert.deepEqual(pcm(d),phrase(0,'raise30'))
  for(let i=1;i<=4;i++)assert.deepEqual(act(...lesson.reply(g,true)),['fold',0,0])
  assert.deepEqual(act(...lesson.reply(g,true)),['raise',50,40])
  assert.deepEqual(pcm(d),phrase(5,'raise50'))
  assert.deepEqual(act('raise',70),['raise',70,40])
  assert.deepEqual(pcm(d),join(amounts[0].raise70))
  assert.deepEqual(act(...lesson.reply(g,true)),['call',20,20])
  assert.deepEqual(pcm(d),join(amounts[5].call20))
  assert.equal(g.target,0)
  assert.deepEqual(act(...lesson.reply(g,true)),['check',0,0])
  assert.deepEqual(act('raise',15),['bet',15,15])
  assert.deepEqual(pcm(d),phrase(0,'bet15'))
  assert.deepEqual(act(...lesson.reply(g,true)),['call',15,15])
  for(const n of [10,20]){
    assert.deepEqual(act(...lesson.reply(g,true)),['bet',n,n])
    assert.deepEqual(act('call'),['call',n,n])
  }
  assert.equal(g.done,true)
  assert.deepEqual(pcm(d),join(amounts[0].call20))
})

test('全下跟注读实际补的 13，短码加到 35 读本轮总额，保留全下提示，退回额不混入',()=>{
  for(const [stack,move,to,amount] of [[13,'call',undefined,13],[25,'raise',35,35]]){
    const g=lesson.create(),d=desk()
    g.players[5].stack=stack
    g.players[4].stack+=990-stack
    g.act('raise',30)
    for(let i=1;i<=4;i++)g.act('fold')
    const before=fx.snapshot(g)
    g.act(move,to)
    const act=fx.decision(before,move,to)
    assert.equal(act.all,true)
    assert.equal(act.cost,stack)
    const voice=d.say(5,act)
    assert.equal(voice.amount,amount)
    const ending=join(Buffer.alloc(4800),lines[5][11])
    const raw=pcm(d)
    assert.ok(raw.subarray(-ending.length).equals(ending))
    const spokenAmount=raw.subarray(0,-ending.length)
    if(move==='raise')assert.ok(spokenAmount.equals(phrase(5,'raise35')))
    else assert.ok(spokenAmount.subarray(-6000).equals(join(amounts[5][13]).subarray(-6000)))
    if(move==='call')assert.equal(g.pot-before.pot,6)
  }
})

test('任意金额用同一座位的录音依英文顺序读出，省略金额时沿用原短句',()=>{
  const d=desk()
  assert.deepEqual(speech.numberParts(87),[80,7])
  assert.deepEqual(speech.numberParts(101),[1,100,1])
  assert.deepEqual(speech.numberParts(24000),[20,4,1000])
  assert.deepEqual(speech.numberParts(1000123456),[1,1e9,1,100,20,3,1000,4,100,50,6])
  for(let i=0;i<6;i++){
    const role=amounts[i]
    for(const key of [1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,30,40,50,60,70,80,90,100,1e3,1e6,1e9,'call','raise','shortRaise','bet','call20','raise70']){
      assert.ok(role[key]?.length>4000)
    }
    const a={kind:'raise',amount:148}
    const voice=d.say(i,a,true)
    assert.equal(voice.amount,148)
    assert.deepEqual(pcm(d),phrase(i,'raise148'))
    assert.equal(d.say(i,a,true,false).amount,0)
    assert.deepEqual(pcm(d),join(lines[i][9]))
    d.say(i,{kind:'call',amount:61})
    assert.deepEqual(pcm(d),phrase(i,'call61'))
    d.say(i,{kind:'call',amount:20},true)
    assert.deepEqual(pcm(d),join(role.call20))
  }
})

test('六个声线新增 216 条整句，逐条核对采样，快速报金额也保留整句及口型',()=>{
  const keys=Object.keys(spoken[0].phrases)
  assert.equal(keys.length,36)
  assert.equal(new Set(spoken.flatMap(v=>Object.values(v.phrases))).size,216)
  for(let id=0;id<6;id++){
    const d=desk()
    assert.deepEqual(Object.keys(spoken[id].phrases),keys)
    for(const key of keys){
      const [,kind,amount]=/^(raise|bet|call)([0-9]+)$/.exec(key)
      const expected=phrase(id,key)
      for(const short of [false,true]){
        const received=d.say(id,{kind,amount:Number(amount)},short)
        assert.equal(received.amount,Number(amount))
        assert.ok(received.duration>800&&received.duration<2200)
        assert.ok(received.envelope.some(n=>n>.45))
        assert.ok(pcm(d).equals(expected),id+' '+key)
      }
    }
  }
})

test('不常用的数字缩短中间音节，交叠接缝，保留同一声线的句尾，重复播放不损伤原始片段',()=>{
  for(let id=0;id<6;id++){
    const d=desk(),voice=amounts[id],units=spoken[id].units
    for(const [kind,amount] of [['call',122],['raise',237],['bet',1035],['raise',17599]]){
      const tokens=speech.numberParts(amount)
      const end=join(voice[tokens.pop()])
      const before=[kind,...tokens]
      const old=join(...before.map(k=>voice[k]),end)
      const lengths=before.map(k=>Buffer.from(units[k],'base64').length)
      const act={kind,amount}
      assert.equal(d.say(id,act).amount,amount)
      const result=pcm(d)
      assert.ok(result.length<old.length*.94)
      assert.ok(result.length<=end.length+2*lengths.reduce((n,x)=>n+x-480,0))
      assert.ok(result.subarray(-6000).equals(end.subarray(-6000)))
      d.say(id,act)
      assert.ok(pcm(d).equals(result))
    }
  }
})
