'use strict'
// 发牌动作只读取席位和落点，不读牌面，不使用牌局随机数。
const PokerDealing=((H,{hands,playFrames},hand)=>{
  // 底牌和公共牌都以松手时刻为锚点。预先把指下的牌换算到牌桌坐标，
  // 即使某个刷新帧跨过松手时刻，也从同一落点、角度继续飞行。
  function throwsFor(dealer,from,targets,interval,flight,start){
    const shots=targets.map((dest,i)=>{
      const aim=Math.max(-1,Math.min((dest.x-from.deckX)/40,1))
      const origin=from.point(hand.sample(0,aim).card)
      // 用离手前 1 毫秒的位移估算切线，转换为一次飞行时长内的速度。
      const before=from.point(hand.sample(-1/interval,aim).card)
      origin.vx=(origin.x-before.x)*flight
      origin.vy=(origin.y-before.y)*flight
      return {aim,origin,at:start(i)}
    })
    let active=false
    function pitch(t){
      hand.follow?.(dealer,shots,t,interval)
      const shot=shots.find(({at})=>t>=at-.55*interval&&t<at+.45*interval)
      if(shot)hand.paint(dealer,(t-shot.at)/interval,shot.aim)
      else if(active)hand.paint(dealer)
      active=!!shot
    }
    return {shots,pitch}
  }
  function slide(el,x,y,angle,scale,tilt=0){
    el.style.transform='translate('+x+'cqw,'+y+'cqh) perspective(45cqw) rotateX('+tilt+
      'deg) rotate('+angle+'deg) scale('+scale+')'
  }
  const clamp=x=>Math.max(0,Math.min(x,1))
  const smooth=x=>{const v=clamp(x);return v*v*(3-2*v)}
  function fly(el,from,dest,u,reverse){
    const p=1-(1-u)**2,arc=Math.sin(Math.PI*p)
    // 先越过桌沿，再向两侧分牌，留出名牌和底池的位置。
    const dy=dest.y-from.y,height=dest.y<65?7:-1.5
    // 只修正出手段的速度，落点、落桌速度和飞行用时都不变。
    const push=u*(1-u)**6
    const x=from.x+(dest.x-from.x)*p**1.55+push*from.vx
    const y=from.y+dy*p+arc*height+push*(from.vy-2*(dy+Math.PI*height))
    slide(el,x,y,from.angle+(dest.angle-from.angle)*p+arc*(reverse?21:-17),
      .30+(dest.scale-.30)*p+.10*arc,43*(1-p))
  }
  function back(container){
    const el=document.createElement('i')
    el.className='sleeve'
    container.append(el)
    return el
  }
  // 先按实际在座顺序排好两圈。所有数值以毫秒计，飞牌时长可以大于发牌间隔。
  const normal={shuffle:930,first:1070,interval:210,gap:120,flight:310,settle:90,flip:225}
  const quick={shuffle:795,first:910,interval:165,gap:95,flight:275,settle:80,flip:200}
  function openingPlan(button,speed,order=H.NAMES.map((_,i)=>(button+1+i)%H.NAMES.length)){
    const timing=speed===240?quick:normal
    const cards=[...order,...order].map((seat,i)=>{
      const round=i<order.length?0:1
      const at=timing.first+i*timing.interval+round*timing.gap
      return {seat,round,at,land:at+timing.flight}
    })
    return {...timing,cards,duration:cards.at(-1).land+timing.settle}
  }

  // 洗牌动作和纸牌声共用归一化进度。分成两叠，交错落下，再收齐到荷官左手。
  const rustles=[.09,.36,.49,.6,.78]
  function shuffle(stack,from,u){
    const appear=smooth(u/.10),split=smooth((u-.09)/.23)
    const join=smooth((u-.32)/.19),square=smooth((u-.73)/.27)
    const spread=split*(1-square)
    for(let i=0;i<stack.length;i++){
      const side=i%2?1:-1,drop=smooth((u-.34-i*.0057)/.14)
      const x=side*(9.4*split-5.8*join-1.65*drop)*(1-square)
      const y=60+6*(1-appear)-i*.041+spread*(i*.02-2.7*(1-drop))
      slide(stack[i],50+x+(from.deckX-50)*square,y+(from.deckY-59)*square,
        side*spread*(18-13*drop)-83*square,(.78+.22*appear)*(1-.68*square),32+11*spread*(1-drop))
    }
    return appear
  }

  function deal(stage,button,speed,sound,finish,onPair=()=>{},order){
    const pack=stage.querySelector('#pack'),status=stage.querySelector('#dealStatus')
    const dealer=stage.querySelector('#dealer')
    const plan=openingPlan(button,speed,order)
    const bounds=stage.getBoundingClientRect()
    const targets=plan.cards.map(({seat,round})=>{
      if(!seat)return {x:round?53.8:46.2,y:79,angle:0,scale:1.06}
      const place=stage.querySelector('.s'+seat)
      const rect=place.querySelectorAll('.back')[round].getBoundingClientRect()
      return {x:(rect.left+rect.width/2-bounds.left)*100/bounds.width,
        y:(rect.top+rect.height/2-bounds.top)*100/bounds.height,
        angle:0,scale:.373}
    })
    const stack=Array.from({length:52},()=>back(pack))
    const cards=plan.cards.map(()=>{const el=back(pack);el.hidden=true;return el})
    const from=hands(stage,dealer)
    const {shots,pitch}=throwsFor(dealer,from,targets,plan.interval,plan.flight,i=>plan.cards[i].at)
    let rustle=0,sent=0,landed=0
    status.textContent='正在洗牌'
    function draw(t){
      if(t<plan.shuffle){
        const u=t/plan.shuffle
        pack.style.opacity=String(shuffle(stack,from,u))
        while(rustles[rustle]<=u){sound('shuffle');rustle++}
        return false
      }
      if(stack.length){
        stack.splice(0).forEach(el=>el.remove())
        status.textContent='荷官准备发牌'
      }
      // 出手和落桌分开计数。上一张仍在滑行时就能抽下一张，已落桌的牌不再重绘。
      while(sent<cards.length&&t>=plan.cards[sent].at){
        const {seat,round}=plan.cards[sent]
        cards[sent++].hidden=false
        sound('slide')
        status.textContent='第'+(round?'二':'一')+'轮 · 发给'+(seat?H.NAMES[seat]:'你')+'  '+sent+' / '+cards.length
      }
      pitch(t)
      for(let i=landed;i<sent;i++){
        const {at,land,seat,round}=plan.cards[i]
        fly(cards[i],shots[i].origin,targets[i],clamp((t-at)/plan.flight),round)
        if(t>=land){
          landed++
          if(round&&seat)onPair(seat,[cards[i-cards.length/2],cards[i]])
        }
      }
      return t>=plan.duration
    }
    return playFrames(draw,()=>{
      stack.forEach(el=>el.remove())
      pack.style.opacity='1'
      pitch(Infinity)
      for(let i=landed;i<cards.length;i++){
        cards[i].hidden=false
        fly(cards[i],shots[i].origin,targets[i],1,false)
      }
      status.textContent='发牌完成，翻开你的底牌'
      finish(plan.flip)
    })
  }

  // 翻牌、转牌、河牌也从荷官手里发出，全部落桌后才展示牌面。
  function boardDeal(stage,n,sound,finish){
    const dealer=stage.querySelector('#dealer'),layer=stage.querySelector('#delivery')
    const from=hands(stage,dealer)
    const rect=stage.getBoundingClientRect()
    const targets=[...stage.querySelectorAll('#board .card')].slice(-n).map(el=>{
      const b=el.getBoundingClientRect()
      el.style.visibility='hidden'
      return {x:(b.left+b.width/2-rect.left)*100/rect.width,y:(b.top+b.height/2-rect.top)*100/rect.height,
        angle:0,scale:1.02,el}
    })
    const backs=targets.map(()=>{const el=back(layer);el.hidden=true;return el})
    const interval=365,start=360,flight=360
    const {shots,pitch}=throwsFor(dealer,from,targets,interval,flight,i=>start+i*interval)
    layer.hidden=false
    return playFrames(t=>{
      pitch(t)
      for(let i=0;i<n;i++){
        const dt=t-shots[i].at
        if(dt<0)break
        if(backs[i].hidden){sound('slide');backs[i].hidden=false}
        fly(backs[i],shots[i].origin,targets[i],clamp(dt/flight),false)
      }
      return t>=start+520+(n-1)*interval
    },()=>{
      targets.forEach(({el})=>el.style.visibility='')
      layer.replaceChildren()
      pitch(Infinity)
      layer.hidden=true
      finish()
    })
  }

  function liftHand(stage,duration=normal.flip){
    if(!stage.animate)return
    for(const el of stage.querySelectorAll('.wrist,.fingers,#heroCards .card')){
      const face=el.classList.contains('card')
      el.animate([{translate:face?'0 1.2cqh':'0 9cqh',rotate:face?'y -90deg':'none',opacity:face?1:0},
        {translate:'0 0',rotate:'y 0deg',opacity:1}],{duration,easing:'cubic-bezier(.18,.65,.3,1)'})
    }
  }

  return {openingPlan,deal,boardDeal,liftHand}
})(typeof module==='undefined'?Holdem:require('./holdem.js'),
   typeof module==='undefined'?PokerEffects:require('./effects.js'),
   typeof module==='undefined'?PokerDealer:require('./dealer.js'))
if(typeof module!=='undefined')module.exports=PokerDealing
