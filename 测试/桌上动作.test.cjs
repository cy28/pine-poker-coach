'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const fx=require('../游戏/effects.js')
const arms=require('../游戏/gestures.js')

// 模拟一个有左右黑边和顶边的横屏牌桌，记录交给浏览器的关键帧。
function table(actor){
  const chips=[]
  function part(x,y,width=20,height=12){
    return {style:{},setAttribute(){},cloneNode:()=>part(x,y),
      getBoundingClientRect:()=>({left:x+70-width/2,top:y+40-height/2,right:x+70+width/2,width,height}),
      animate(frames,opts){return this.animation={frames,opts}},
      remove(){chips.splice(chips.indexOf(this),1)}}
  }
  const source=[[470,480],[182,390],[182,320],[688,285],[800,320],[800,390]][actor]
  const cards=[part(source[0]-13,source[1],24),part(source[0]+13,source[1],24)]
  const selectors={
    '.scene':part(500,300,1000,600),
    '#seats':{append:el=>chips.push(el)},
    '#centerPot .pile':{firstElementChild:part(450,252),lastElementChild:part(490,252)},
    '#heroCards .card':part(470,480,80,130),
    '#board .card':part(328,354,76,88),
    '#dealer':part(400,153,198,220),
    ['.s'+actor+' .hole .tower']:part(...source)
  }
  const stage={...part(500,300,1000,600),dataset:{},
    querySelector:s=>selectors[s],
    querySelectorAll:s=>s==='.s'+actor+'.focus .backs .back'?cards:[]}
  const run=(action,delta=0,speed=3000,quick=false)=>{
    stage.dataset.action=action
    fx.animate(stage,{actor,action,delta,quick,winners:[]},speed)
  }
  return {run,chips,cards,source,stage}
}
const point=frame=>frame.translate.split(' ').map(parseFloat)

test('五席跟注和加注先随手指移动再滑入池中，快速档同步缩短接触时间',()=>{
  for(const id of [1,2,3,4,5])for(const kind of ['call','raise']){
    const {stage,chips,source}=table(id)
    const {contact,duration}=arms.timing[kind]
    fx.animate(stage,{actor:id,action:'chips',kind,contact,delta:30,winners:[]},240,arms)
    const {frames,opts}=chips[0].animation
    assert.equal(opts.delay,contact*.52)
    assert.ok(opts.delay+opts.duration<750)
    const i=3,elapsed=i*opts.duration/.52/(frames.length-1)
    const offset=arms.stroke(id,kind,(contact+elapsed)/duration)
    const [x,y]=point(frames[i])
    assert.ok(Math.abs(x-source[0]/10-offset.x/16.72)<1e-6)
    assert.ok(Math.abs(y-source[1]/6-offset.y/9.41)<1e-6)
    assert.deepEqual(point(frames.at(-1)),[id>2?49:45,42])
  }
})

test('五席弃牌时从两张原始牌背起步，先收拢再滑走，最终隐去',()=>{
  for(const actor of [1,2,3,4,5]){
    const {stage,cards}=table(actor)
    const {contact}=arms.timing.fold
    stage.dataset.action='fold'
    fx.animate(stage,{actor,action:'fold',kind:'fold',contact,winners:[]},3000,arms)
    const [a,b]=cards.map(c=>{
      const {frames,opts}=c.animation
      assert.equal(opts.delay,contact)
      assert.deepEqual(point(frames[0]),[0,0])
      assert.equal(frames.at(-1).opacity,0)
      assert.ok(point(frames.at(-1))[1]<0)
      return point(frames[3])[0]
    })
    assert.ok(a>b)
  }
})

test('六席投入时按实际座位推筹，读动作结束或中途取消后没有多余筹码',()=>{
  for(let id=0;id<6;id++){
    const {run,chips,source}=table(id)
    run('chips',10)
    assert.equal(chips.length,1)
    const {frames,opts,onfinish,oncancel}=chips[0].animation
    const [x,y]=point(frames[0])
    if(id)assert.deepEqual([x,y],[source[0]/10,source[1]/6])
    else assert.ok(x<29&&y>69)
    assert.deepEqual(point(frames.at(-1)),[id>2?49:45,42])
    assert.ok(frames.every(f=>point(f).every(n=>n>0&&n<100)))
    assert.equal(opts.fill,'backwards')
    assert.ok(opts.delay>=250&&opts.delay+opts.duration<2100)
    if(id%2)onfinish()
    else oncancel()
    assert.equal(chips.length,0)
    run('chips',25,240)
    const fast=chips[0].animation.opts
    assert.ok(fast.delay+fast.duration<750)
  }
})

test('电脑弃牌时收拢两张原牌背，快进、过牌、零投入和缺少原牌背时不补造动作',()=>{
  for(let actor=1;actor<=5;actor++){
    const {run,cards,chips}=table(actor)
    run('check')
    run('chips',0)
    run('chips',10,3000,true)
    run('fold',0,3000,true)
    assert.equal(chips.length,0)
    assert.ok(cards.every(c=>!c.animation))
    run('fold')
    const [left,right]=cards.map(c=>{
      const {frames,opts}=c.animation
      assert.equal(frames[0].visibility,'visible')
      assert.equal(frames.at(-1).opacity,0)
      assert.equal(opts.fill,'backwards')
      const [dx,dy]=point(frames.at(-1))
      assert.ok(actor<=2?dx>0:dx<0)
      assert.ok(dy<0)
      return dx
    })
    assert.ok(left>right)
    cards.pop()
    delete cards[0].animation
    run('fold')
    assert.equal(cards[0].animation,undefined)
  }
})
