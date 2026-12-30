'use strict'
// 只在行动和发牌时比较公开状态。刷新设置、预览加注和展开教练都不重播。
const PokerEffects = (H=>{
  function snapshot(game){
    const p=game.players[game.actor],legal=game.legal()
    return {actor:game.actor,pot:game.pot,count:game.board.length,
      stack:p?.stack,bet:p?.bet,target:game.target,call:legal?.call,street:game.street,
      check:legal?.check,revealed:game.runningOut}
  }

  // 规则可能一次就换轮或完成分池。第一段只展示该席刚作出的决定和实际投入，
  // 第二段才展示退回、发公共牌或结算，避免提前露牌和重复播放动作。
  function decision(before,move,to){
    if(before.actor<0||!move)return null
    const cost=move==='raise'?to-before.bet:move==='fold'?0:before.call
    const kind=move==='fold'?'fold':move==='raise'?(before.target?'raise':'bet'):cost?'call':'check'
    const all=cost>0&&cost===before.stack
    // 采用行动当时的数字。跟注报差额，加注报本轮总额，避免换轮归零、收池和退款影响播报。
    return {kind,all,cost,amount:kind==='raise'?to:cost}
  }
  function actionDisplay(before,cue,move,to,label,speed,fast){
    if(fast||before.actor<0||!move)return null
    const {kind,all,cost,amount}=decision(before,move,to)
    const title=all?({call:'跟注',raise:'加注至',bet:'下注'})[kind]+' '+(kind==='call'?cost:to):label
    const hold=speed===240?750:speed===5000?3200:2100
    const action={...cue,kind,reveal:false,winners:[],refund:null,added:0,round:'',delta:cost,sound:cue.action}
    const after={...cue,actor:undefined,action:'',delta:cue.delta-cost,sound:cue.round?cue.sound:''}
    return {hold,kind,title,all,cost,amount,bet:before.bet+cost,stack:before.stack-cost,pot:before.pot+cost,action,after}
  }

  function holdAction(ms,bar,finish,onFrame){
    return playFrames(t=>{
      if(bar)bar.style.transform='scaleX('+Math.max(0,1-t/ms)+')'
      onFrame?.(t)
      return t>=ms
    },finish)
  }

  // 只在换人时移动箭头。窗口尺寸或教练栏变化时直接跟随名牌，避免落后半拍。
  function point(arrow,id,animate,duration=360){
    if(id<0){
      arrow.setAttribute('hidden','')
      arrow.removeAttribute('data-actor')
      return
    }
    if(arrow.dataset.actor===String(id))return
    const position=()=>{
      const {left,top,transform}=getComputedStyle(arrow)
      return {left,top,transform}
    }
    const from=animate&&!arrow.hasAttribute('hidden')&&position()
    arrow.getAnimations?.().forEach(a=>a.cancel())
    arrow.dataset.actor=id
    arrow.removeAttribute('hidden')
    if(from)arrow.animate?.([from,position()],{duration,easing:'ease-in-out'})
  }
  function cues(before,game,move,fast=false){
    const start=!before, actor=before?.actor
    const added=game.board.length-(before?.count||0)
    const delta=start?0:game.pot-before.pot
    const reveal=!before?.revealed&&(game.runningOut||!!game.result?.show||game.result?.winners[0]>0)
    const action=!move?'':move==='fold'?'fold':before.check&&move!=='raise'?'check':'chips'
    // 未跟注的筹码只在停止下注时退一次。后面自动发牌时不再提示退回。
    const top=game.layers?.at(-1)
    const refund=top?.refund&&!before?.revealed?{seat:top.eligible[0],amount:top.amount}:null
    // 快进只在交还操作权、结算时出声。玩家自己点击的动作仍有反馈。
    const quick=fast&&actor!==0
    let round=start||added?H.STREETS[game.street]:'',sound=round?'deal':action
    if(game.done){
      round=game.result.show?'摊牌':'收池'
      sound='settle'
    }else if(quick){
      round=game.actor===0?H.STREETS[game.street]:''
      sound=game.actor===0?'turn':''
    }
    return {start,actor,added,delta,refund,reveal,action,round,sound,quick,
      button:game.button,winners:game.result?.winners||[]}
  }

  // 为飞牌和推筹生成接触段。以手腕的时间为准，到松手时才交给物件自己的滑行轨迹。
  function touch(stage,cue,gestures){
    if(!gestures||!cue.actor||!cue.contact||!['chips','fold'].includes(cue.action))return
    const kind=cue.kind==='bet'?'raise':cue.kind
    const scene=stage.querySelector('.scene').getBoundingClientRect(),table=stage.getBoundingClientRect()
    const height=scene.height/table.height,width=scene.width/table.width||1
    const {duration,contact}=gestures.timing[kind]
    const release={fold:117,call:122,raise:170}[kind]
    const point=ms=>{
      const p=gestures.stroke(cue.actor,kind,(contact+ms)/duration)
      return {x:p.x*width/16.72,y:p.y*height/9.41}
    }
    const start=point(release),last=point(release-1)
    // 三次曲线首个控制点沿松手方向延伸，手收回时物件保持向前的速度。
    return (t,ms,x1,y1,x2,y2)=>{
      if(t*ms<=release)return point(t*ms)
      const v=(t*ms-release)/(ms-release),u=1-v
      const axis=(a,b,c,d)=>u*u*u*a+3*u*u*v*(a+(a-b)*(ms-release)/3)+3*u*v*v*c+v*v*v*d
      return {x:axis(start.x,last.x,x1,x2),y:axis(start.y,last.y,y1,y2)}
    }
  }

  // 发牌后原牌背仍在座位内，弃牌停留时整组被隐藏。只在滑动期间显示这两张，
  // 用各自的起点向荷官收拢，动画结束后交还给原有的隐藏规则。
  function discard(stage,id,play,contact=235,follow){
    if(!id||stage.dataset.action!=='fold')return
    const cards=stage.querySelectorAll('.s'+id+'.focus .backs .back')
    if(cards.length!==2)return
    const table=stage.getBoundingClientRect(),dealer=hands(stage,stage.querySelector('#dealer'))
    const rects=[...cards].map(c=>c.getBoundingClientRect())
    const x=100*((rects[0].left+rects[1].right)/2-table.left)/table.width
    const y=100*(rects[0].top+rects[0].height/2-table.top)/table.height
    const dx=dealer.deckX-x,dy=dealer.deckY-y
    const distance=Math.min(.42,8/Math.hypot(dx,dy*table.height/table.width))
    cards.forEach((card,i)=>{
      const vx=dx*distance+(i?-1:1),vy=dy*distance+(i?.42:-.42)
      if(follow){
        const frames=Array.from({length:25},(_,j)=>{
          const t=j/24,p=follow(t,535,vx*.88,vy*.88,vx,vy)
          const tuck=(i?-1:1)*.65*Math.sin(Math.PI*Math.min(t*1.8,1))
          return {visibility:'visible',opacity:Math.min(1,(1-t)*2.6),
            translate:(p.x+tuck)+'cqw '+p.y+'cqh',rotate:(Math.sign(dx)*23+(i?6:-6))*t+'deg',scale:1-.14*t}
        })
        play(card,frames,535,contact,'linear')
        return
      }
      const frames=[0,.36,.68,1].map(t=>({
        offset:t,visibility:'visible',opacity:t<.68?1:t===1?0:.82,
        translate:vx*t+'cqw '+vy*t+'cqh',rotate:(Math.sign(dx)*23+(i?6:-6))*t+'deg',
        scale:1-.14*t
      }))
      play(card,frames,535,contact+i*24,'cubic-bezier(.25,.24,.36,1)')
    })
  }

  // 筹码层在名牌、牌面和底池文字之下，跟随座位重绘清掉。轨迹用桌面宽高
  // 换算，展开教练时也从实际的筹码堆出发。玩家从左手旁的空桌面推入。
  function pushChips(stage,actor,play,contact=290,follow){
    const layer=stage.querySelector('#seats')
    const pile=stage.querySelector('#centerPot .receiving .pile')||stage.querySelector('#centerPot .pile')
    const source=stage.querySelector(actor?'.s'+actor+' .hole .tower':'#heroCards .card')
    if(!layer||!pile||!source)return
    const table=stage.getBoundingClientRect()
    const x=px=>100*(px-table.left)/table.width,y=px=>100*(px-table.top)/table.height
    const target=actor>2?pile.lastElementChild:pile.firstElementChild
    const start=source.getBoundingClientRect(),end=target.getBoundingClientRect()
    const board=stage.querySelector('#board .card')?.getBoundingClientRect()
    const ax=actor?x(start.left+start.width/2):Math.min(x(start.left)-8,board?x(board.left)-2:100)
    const ay=actor?y(start.top+start.height/2):y(start.top)+5
    const bx=x(end.left+end.width/2),by=y(end.top+end.height/2)
    // 沿桌面空隙推向底池。近座先往前推，远座贴着自己名牌的下缘横向推。
    const dir=Math.sign(bx-ax),far=actor===2||actor===4
    const [dx,dy]=!actor?[-6,-17]:actor===3?[-4,7]:far?[dir*15,3]:[dir*6,-12]
    const cx=bx+(!actor?-18:actor===3?6:-dir*13),cy=by+(actor===3?4:-6)
    const chip=(actor?source:target).cloneNode()
    chip.setAttribute('aria-hidden','true')
    Object.assign(chip.style,{position:'absolute',top:0,left:0,margin:0,opacity:0,transform:'translate(-50%,-50%)',
      pointerEvents:'none',fontSize:actor?'1.18cqw':'1.4cqw',zIndex:2})
    layer.append(chip)
    const frames=Array.from({length:21},(_,i)=>{
      const t=i/20,u=1-t
      const curve=(a,d,c,b)=>u**3*a+3*u*u*t*(a+d)+3*u*t*t*c+t**3*b
      const p=follow?.(t,565,cx-ax,cy-ay,bx-ax,by-ay)
      const px=p?ax+p.x:curve(ax,dx,cx,bx),py=p?ay+p.y:curve(ay,dy,cy,by)
      return {translate:px+'cqw '+py+'cqh',opacity:i===0?0:1,scale:1+u*(actor?0:.12)}
    })
    const travel=play(chip,frames,565,contact,follow?'linear':'cubic-bezier(.25,.25,.4,1)')
    travel.onfinish=travel.oncancel=()=>chip.remove()
  }

  function animate(stage,cue,speed,gestures){
    if(!stage.animate||cue.quick)return
    const tempo=speed===240 ? .52 : 1
    const play=(el,frames,ms,delay=0,easing='cubic-bezier(.2,.72,.32,1)')=>el?.animate(frames,{
      duration:ms*tempo,delay:delay*tempo,fill:'backwards',easing
    })
    const find=selector=>stage.querySelector(selector)
    const follow=touch(stage,cue,gestures)
    const plate=i=>find(i?'.s'+i+' .plate':'.wallet')
    const lift=[{translate:'0 0'},{translate:'0 -.45cqh'},{translate:'0 0'}]
    const turn=[{opacity:0,translate:'0 -1.5cqh',rotate:'y 78deg'},
      {opacity:1,translate:'0 0',rotate:'y 0deg'}]
    if(cue.added)[...stage.querySelectorAll('#board .card')].slice(-cue.added)
      .forEach((el,i)=>play(el,turn,230,60*i))
    if(cue.reveal)stage.querySelectorAll('.revealed .card').forEach(el=>play(el,turn,220))
    if(cue.actor>=0){
      if(cue.action==='check')play(plate(cue.actor),[{translate:'0 0'},{translate:'0 .45cqh'},{translate:'0 0'}],210)
      if(cue.action==='fold'){
        discard(stage,cue.actor,play,cue.contact,follow)
        play(cue.actor?plate(cue.actor):find('#heroCards'),[{opacity:1},{opacity:.55},{opacity:1}],250)
      }
      if(cue.action==='chips')play(plate(cue.actor),lift,265)
    }
    if(cue.action==='chips'&&cue.delta>0)pushChips(stage,cue.actor,play,cue.contact,follow)
    // 分池时未跟金额在灰色待跟区，退回后不能再从主池取筹码。
    if(cue.delta<0&&!find('#centerPot .pot-spot')){
      const right=cue.refund?.seat>=4
      const pile=find('#centerPot .pile')
      const chips=(right?pile.lastElementChild:pile.firstElementChild).cloneNode()
      chips.style.position='absolute'
      chips.style.bottom='0'
      chips.style[right?'right':'left']='0'
      pile.append(chips)
      const slide=[{opacity:0,translate:(right?'2.6':'-6')+'cqw .7cqh'},
        {opacity:1,translate:(right?'1.3':'-3')+'cqw -.5cqh'},{opacity:1,translate:'0 0'}]
      const travel=play(chips,slide.reverse(),340,0,'ease-in-out')
      travel.onfinish=travel.oncancel=()=>chips.remove()
    }
    if(cue.delta)play(find('.receiving .potlabel b')||find('.potlabel b'),[{color:'#90ffcc',scale:'1.13'},{color:'inherit',scale:1}],350)
    for(const i of cue.winners)play(plate(i),lift,420,cue.added?220:80)
  }

  // 荷官在左侧最靠近中间的席位，收起或展开教练时都按实际图格换算出牌坐标。
  function hands(stage,dealer){
    const table=stage.getBoundingClientRect(),pose=dealer.getBoundingClientRect()
    const x=u=>100*(pose.left-table.left+pose.width*u)/table.width
    const y=v=>100*(pose.top-table.top+pose.height*v)/table.height
    return {point:card=>({x:x(card.x/512),y:y(card.y/512),angle:card.angle-90}),
      deckX:x(.57),deckY:y(.88)}
  }
  // 后台标签页不追赶遗漏的动画，重新切回仍能看清出牌。
  function playFrames(draw,finish){
    let id,previous,time=0,stopped=false
    function stop(){
      if(stopped)return
      stopped=true
      cancelAnimationFrame(id)
      finish()
    }
    function tick(now){
      if(stopped)return
      if(previous!==undefined&&!document.hidden)time+=Math.min(80,now-previous)
      previous=now
      if(draw(time))return stop()
      id=requestAnimationFrame(tick)
    }
    id=requestAnimationFrame(tick)
    return stop
  }

  // 短音均在本机合成。纸牌摩擦声使用独立的固定噪声序列，不取用发牌随机数。
  function synth(kind,rate){
    const out=new Float32Array(Math.ceil(rate*(kind==='settle' ? .41 : .22)))
    function tap(start,hz,duration,level,noise=0){
      let seed=31,previous=0
      const offset=Math.round(rate*start)
      for(let i=0;i<duration*rate;i++){
        const t=i/rate,phase=2*Math.PI*hz*t
        const wave=Math.sin(phase)+.32*Math.sin(phase*1.53)
        seed=(Math.imul(seed,1664525)+1013904223)>>>0
        const n=seed/2147483648-1
        const envelope=Math.min(1,t/.002)*Math.exp(-6*t/duration)
        out[offset+i]+=level*envelope*((1-noise)*wave+noise*(n-previous))
        previous=n
      }
    }
    switch(kind){
      case 'chips':tap(0,1720,.064,.29,.26);tap(.042,2240,.078,.2,.3);break
      case 'check':tap(0,245,.09,.31,.1);tap(.082,221,.1,.21,.1);break
      case 'fold':tap(0,180,.18,.12,.83);break
      case 'deal':tap(0,350,.13,.16,.86);tap(.078,470,.13,.17,.78);break
      case 'slide':tap(0,430,.16,.135,.91);tap(.133,260,.065,.09,.51);break
      case 'shuffle':
        for(let i=0;i<8;i++)tap(i*.019,290+i*41,.052,.125+(i%3)*.018,.79)
        break
      case 'turn':tap(0,587,.21,.16);break
      case 'settle':tap(0,392,.29,.17);tap(.095,587,.31,.14);break
    }
    return out
  }
  function soundTable(){
    let context,master
    const buffers=new Map()
    function volume(level){
      if(master)master.gain.value=level/100
    }
    function enable(level){
      if(!level||!window.AudioContext)return
      try{
        if(!context){
          context=new AudioContext()
          master=context.createGain()
          master.connect(context.destination)
        }
        volume(level)
        if(context.state==='suspended')context.resume().catch(()=>{})
      }catch{} // 浏览器限制音频时仍可继续打牌。
    }
    function play(kind,delay=0){
      if(!kind||!master||!master.gain.value||context.state==='closed')return
      try{
        if(!buffers.has(kind)){
          const pcm=synth(kind,context.sampleRate)
          const buffer=context.createBuffer(1,pcm.length,context.sampleRate)
          buffer.copyToChannel(pcm,0)
          buffers.set(kind,buffer)
        }
        const source=context.createBufferSource()
        source.buffer=buffers.get(kind)
        source.connect(master)
        source.start(context.currentTime+delay/1000)
      }catch{}
    }
    // 人声和筹码音效共用浏览器已解锁的音频上下文及总音量。
    return {enable,volume,play,get output(){return master}}
  }
  return {snapshot,cues,decision,actionDisplay,holdAction,point,animate,hands,playFrames,synth,soundTable}
})(typeof module==='undefined'?Holdem:require('./holdem.js'))
if(typeof module!=='undefined')module.exports=PokerEffects
