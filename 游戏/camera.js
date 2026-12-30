'use strict'
// 按座位取景。后排的头部较小，镜头推得更近。只取公开的行动席和时间。
const PokerCamera=(()=>{
  // 倍率、光心（场景宽高百分比）、各名牌位移（牌桌宽高百分比）。
  // 名牌保持原字号，在桌沿排开，避开固定的公共牌、底池和玩家手牌。
  // null 表示该席离开画面，先淡出，拉回时原位显现。
  const views=[null,
    [1.13,  1,27, [[1,4],[3,3],[7,2],[9,3],null]],
    [1.37,  5, 7, [[.6,5.6],[6.3,9],[20,10],null,null]],
    [1.46, 48, 5, [null,[-11,12],[8,12.5],[11,12],null]],
    [1.37, 95, 7, [null,null,[-13,-5.5],[-6.3,9],[-.6,5.6]]],
    [1.13, 99,27, [null,[-9,3],[0,-1],[-3,3],[-1,4]]]
  ]
  // 转牌和河牌会占到两侧。改用更靠外的机位，把 Ethan 的牌留在公共牌上方。
  function compose(id,wide){
    const [zoom,x,y,offsets]=views[id]
    if(!wide)return views[id]
    const origin=id===2?18:id===4?82:x
    const clear=offsets.map((delta,i)=>{
      if(!delta)return null
      const [dx,dy]=delta
      if(i===2)return [id===2?15:dx,Math.min(0,dy)]
      if((i===1&&dx>0)||(i===3&&dx<0))return [-Math.sign(dx)*.8,Math.min(7,dy)]
      return delta
    })
    return [zoom,origin,y,clear]
  }
  function ease(p){
    const t=Math.max(0,Math.min(1,p))
    return t*t*(3-2*t)
  }
  // 直接在画面平移量和倍率之间插值。两段近景衔接时不经过全景，
  // 也不会因同时改变光心和倍率而先往反方向移动。
  const mix=(a,b,t)=>a+(b-a)*t
  const home={zoom:1,x:0,y:0,seats:views.slice(1).map(()=>({x:0,y:0,opacity:1,hole:1}))}
  function shot(id,wide,quick){
    const [zoom,x,y,offsets]=compose(id,wide)
    const amount=quick?.55:1,z=(zoom-1)*amount
    const seats=offsets.map((delta,i)=>({
      x:delta?delta[0]*amount:0,y:delta?delta[1]*amount:0,
      opacity:delta?1:0,hole:id===4&&i===2?0:1
    }))
    return {zoom:1+z,x:(50-x)*z,y:(50-y)*z,seats}
  }
  function blend(from,to,t){
    if(t<=0)return from
    if(t>=1)return to
    const seats=from.seats.map((a,i)=>{
      const b=to.seats[i]
      // 进出画面的名牌在边缘淡入淡出，避免横穿相邻座位。
      if(!b.opacity)return {...a,opacity:a.opacity*(1-ease(t*3))}
      if(!a.opacity)return {...b,opacity:ease((t-.5)*2)}
      // Ethan 的名牌从底池右侧绕到上方时先升再移，返回时相反。
      const rising=i===2&&a.hole>b.hole,falling=i===2&&a.hole<b.hole
      const tx=rising?t*t:falling?1-(1-t)**2:t
      const ty=rising?1-(1-t)**3:falling?t**3:t
      return {x:mix(a.x,b.x,tx),y:mix(a.y,b.y,ty),opacity:mix(a.opacity,b.opacity,t),
        hole:mix(a.hole,b.hole,rising?ease(t*4):falling?1-ease((1-t)*4):t)}
    })
    return {zoom:mix(from.zoom,to.zoom,t),x:mix(from.x,to.x,t),y:mix(from.y,to.y,t),seats}
  }
  function create(stage){
    const layers=[stage.querySelector('.scene'),stage.querySelector('.handzone')].filter(Boolean)
    const arrow=stage.querySelector('#turnArrow')
    const position=({x,y})=>x+'cqw '+y+'cqh'
    let actor=0,frame,current=home,seats=[],wide=false,quick=false
    const isWide=()=>!!stage.querySelector('#board .card:nth-child(4)')||stage.classList.contains('separated')
    function bind(){
      seats=Array.from(stage.querySelectorAll('#seats .seat'),el=>({el,hole:el.querySelector('.hole')}))
    }
    function draw(view,marker){
      current=view
      const transform='translate('+view.x+'%,'+view.y+'%) scale('+view.zoom+')'
      for(const el of layers)el.style.transform=transform
      for(const [i,{el,hole}] of seats.entries()){
        const place=view.seats[i]
        el.style.translate=position(place)
        el.style.opacity=place.opacity===1?'':place.opacity
        if(i===2)hole?.style.setProperty('opacity',place.hole)
      }
      arrow.style.translate=position(marker||view.seats[actor-1])
    }
    function stop(){
      cancelAnimationFrame(frame)
      frame=null
    }
    function reset(){
      if(!actor)return
      stop()
      for(const el of layers)el.style.transform=''
      for(const {el,hole} of seats){
        el.style.translate=el.style.opacity=''
        hole?.style.removeProperty('opacity')
      }
      arrow.style.translate=''
      actor=0
      current=home
      seats=[]
    }
    function move(to,duration,delay=0,previous=0){
      stop()
      const start=performance.now(),from=current
      const origin=previous&&from.seats[previous-1]
      // 箭头的基础位置由 point 移动，这里只同步两个座位各自的镜头偏移。
      const arrowMs=origin&&arrow.getAnimations?.()[0]?.effect?.getTiming().duration
      function tick(now){
        const elapsed=Math.max(0,now-start)
        const t=ease((elapsed-delay)/duration)
        const view=blend(from,to,t)
        let marker
        if(arrowMs&&elapsed<arrowMs){
          const p=ease(elapsed/arrowMs),end=view.seats[actor-1]
          marker={x:mix(origin.x,end.x,p),y:mix(origin.y,end.y,p)}
        }
        draw(view,marker)
        frame=t<1?requestAnimationFrame(tick):null
      }
      // 换人会重建整排座位，首帧就要恢复上一帧的几何位置。
      tick(start)
    }
    function focus(id,fast,step=false){
      if(!views[id])return reset()
      bind()
      const previous=actor,layout=isWide()
      if(actor===id&&wide===layout&&quick===fast){
        draw(current)
        if(!step||frame==null)return
      }
      actor=id
      wide=layout
      quick=fast
      const target=shot(id,wide,quick)
      // 连续行动不另加等待。跨越空席时多留一点平移时间。
      const distance=Math.abs(current.x-target.x)
      const duration=fast||step?205:previous?Math.min(1180,760+distance*12):810
      move(target,duration,previous||fast||step?0:145,previous)
    }
    function serve(){
      if(!actor)return
      // 飞牌从荷官手中出发，落桌前保持机位。转牌时只让名牌给牌面腾位。
      bind()
      const layout=isWide()
      if(layout===wide)return draw(current)
      move({...current,seats:shot(actor,layout,quick).seats},340)
    }
    function hold(display,voiceMs,followNext=false){
      if(!actor)return
      stop()
      if(followNext){
        // 保持出手者的构图直到行动条结束，下一位从同一个画面接手。
        if(voiceMs)display.hold=Math.max(display.hold,Math.ceil(voiceMs)+80)
        return
      }
      const peak=current
      const back=display.hold<1100||quick?250:610
      const wait=Math.max(display.hold-back,voiceMs||0)
      display.hold=wait+back
      return elapsed=>{
        if(actor&&elapsed>wait)draw(blend(peak,home,ease((elapsed-wait)/back)))
      }
    }
    return {focus,hold,serve,reset}
  }
  return {create}
})()
if(typeof module!=='undefined')module.exports=PokerCamera
