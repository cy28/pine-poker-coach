'use strict'
// 同一帧可能先后收到姿态、语音、手部三个采样，统一在绘制前求解，结束时平滑卸力。
const PokerEnsemble=(()=>{
  const casts=new WeakMap()
  const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v))
  const bound=(v,k)=>k*Math.tanh(v/k)
  function cues(id,face,voice,hand){
    const near=id===1||id===5,f=face||{},h=hand||{}
    const reach=h.reach||0,effort=(id===0?.32:near?.28:.62)
    const action=h.kind==='peek'?.57:h.kind==='check'?.48:h.kind==='raise'?1:.84
    return {yaw:bound((f.yaw||0)*(near?.72:.94),near?.15:.25),pitch:bound((f.pitch||0)*.87,.20),
      roll:f.roll||0,jaw:voice?.jaw||0,stress:voice?.stress||0,
      reach:effort*reach*action,push:effort*action*(h.push||0),lift:h.lift||0,
      pinch:h.pinch||0,aim:h.aim||0,think:f.hand||0}
  }
  // 脊柱、锁骨在视线和手势之后到位。语音强弱驱动胸肩，音素只作用于嘴。
  function advance(now,wanted,dt){
    let pending=false
    for(const key in wanted){
      const lag=key==='jaw'?0:key==='stress'?89:key==='yaw'?69:key==='pitch'?60:key==='reach'?42:33
      const old=now[key]||0,gap=wanted[key]-old
      if(Math.abs(gap)<.0004||!lag)now[key]=wanted[key]
      else{now[key]=old+gap*(1-Math.exp(-dt/lag));pending=true}
    }
    return pending
  }
  // 荷官手里的牌和整叠牌是独立实体。牌离开手以后才交给牌桌上的飞牌轨迹。
  function prop(renderer,thickness){
    const F=PokerFigure,g=F.geometry(F.skeleton(0))
    const w=4.6,d=3.23,h=thickness/2
    const square=y=>[-w,y,-d,w,y,-d,w,y,d,-w,y,d]
    g.mesh('Edge','#dfd2b7',[...square(-h),...square(h)],
      [0,1,2,0,2,3,0,4,5,0,5,1,1,5,6,1,6,2,2,6,7,2,7,3,3,7,4,3,4,0],'pelvis')
    g.mesh('Back','#768095',square(h),[0,2,1,0,3,2],'pelvis')
    const m=g.finish()
    m.kind=new Float32Array(12);m.kind.fill(9,8)
    m.uv=new Float32Array(24);m.uv.set([0,0,1,0,1,1,0,1],16)
    const draw=renderer.attach(m),frame=F.pose(m)
    return (center,angle)=>{
      const q=F.euler(angle,.05,0)
      frame.matrices[0]=[...F.turn(q,[1,0,0]),...F.turn(q,[0,1,0]),...F.turn(q,[0,0,1]),...center]
      draw(frame)
    }
  }
  function create(scene){
    const gpu=document.createElement('canvas')
    let canvas=gpu
    const cpu=document.createElement('canvas')
    canvas.width=1672;canvas.height=941
    canvas.className='ensemble'
    cpu.width=1672;cpu.height=941;cpu.className=canvas.className;cpu.hidden=true;cpu.setAttribute('aria-hidden','true')
    canvas.setAttribute('aria-hidden','true')
    canvas.hidden=true
    const F=PokerFigure
    let renderer,deck,card,raf=0,enabled=false,last=0,lost=false,restTimer=0
    const entries=F.names.map((_,id)=>({id,current:{},model:null,face:null,hand:null,voice:null}))
    function setup(software=false){
      renderer=null
      if(!software){
        try{renderer=PokerSpotlight.create(gpu,true)}
        catch(e){console.warn('切换到兼容绘制',e)}
      }
      canvas=renderer?gpu:cpu
      if(!renderer)renderer=PokerSoftware.create(cpu)
      if(!renderer)return
      canvas.dataset.renderer=canvas===gpu?'webgl2':'canvas2d'
      for(const item of entries){
        item.model??=F.build(item.id)
        item.render=renderer.attach(item.model)
      }
      deck=prop(renderer,1.86)
      card=prop(renderer,.1)
      canvas.dataset.figures=String(entries.length)
    }
    setup()
    if(!renderer)return null
    const shade=document.createElement('canvas')
    shade.className='feltShadow'
    shade.width=836;shade.height=471
    shade.setAttribute('aria-hidden','true')
    const ctx=shade.getContext('2d')
    ctx.scale(.5,.5)
    function shadow(x,y,w,h,power){
      ctx.save()
      ctx.translate(x,y)
      ctx.scale(w,h)
      const dark=ctx.createRadialGradient(0,0,.08,0,0,1)
      dark.addColorStop(0,'rgba(9,4,1,'+power+')')
      dark.addColorStop(1,'rgba(9,4,1,0)')
      ctx.fillStyle=dark
      ctx.fillRect(-1,-1,2,2)
      ctx.restore()
    }
    scene.prepend(shade,canvas)
    function refresh(){
      if(!raf&&!lost)raf=requestAnimationFrame(frame)
    }
    function frame(time){
      raf=0
      if(lost)return
      const dt=clamp(time-last,1,68)
      last=time
      let next=false
      clearTimeout(restTimer)
      const breathe=enabled&&!document.hidden&&scene.closest('.motion')
      renderer.clear()
      ctx.clearRect(0,0,1672,942)
      for(const actor of entries){
        const {id,current,face,voice,hand,model}=actor
        const desired=cues(id,face,voice,hand)
        if(advance(current,desired,dt))next=true
        const tick=time*.001*[1.47,1.26,1.59,1.38,1.54,1.33][id]+id*2.4
        const breath=breathe?.54*Math.sin(tick):0
        const rest=breathe?(1-current.reach)*(1-.55*current.stress):0
        const gaze=rest*.021*(Math.sin(.64*tick)+.45*Math.sin(1.39*tick))
        const nod=rest*.017*Math.sin(.84*tick+.38)+breath*.009
        const targets=PokerContact.targets(model,current,hand)
        const pose=F.pose(model,{...current,breath,targets,yaw:current.yaw+gaze+(id===1?-.058:id===5?.062:0),
          pitch:current.pitch+nod+[.18,.093,.092,.145,.126,.105][id]})
        const t=(time+id*1707)%(3811+id*147)
        const blink=breathe&&!face&&t<179?Math.sin(Math.PI*t/179)**2:0
        pose.face={...face,eyeX:gaze*4+(face?.eyeX||0),eyeY:.32+nod*5+(face?.eyeY||0),blink:Math.max(blink,face?.blink||0)}
        pose.voice=voice
        for(const side of ['R','L']){
          const near=PokerContact.near(id)
          const [x,y]=PokerContact.screen(model,pose.points['digits'+side])
          const lifting=(id===0?.29:current.lift+current.think)
          shadow(x,y+(near?45:25),near?92:59,near?53:19,.69-.29*clamp(lifting))
          const [a,b]=PokerContact.screen(model,pose.points['fore'+side])
          shadow(a,b+(near?61:21),near?154:78,near?129:24,.62)
        }
        actor.render(pose)
      }
      const deal=entries[0].hand,at=PokerContact.cards(deal?.phase,deal?.aim)
      deck(at.deck,.39)
      if(at.visible)card(at.card,.33)
      renderer.finish?.()
      if(!canvas.parentNode)(canvas===gpu?cpu:gpu).replaceWith(canvas)
      canvas.hidden=false
      if(!scene.classList.contains('live3d'))scene.classList.add('live3d')
      if(next&&canvas===gpu)refresh()
      else if(breathe)restTimer=setTimeout(refresh,46)
    }
    function enable(on){
      enabled=on
      if(!enabled){
        clearTimeout(restTimer)
        for(const a of entries){a.current={};a.face=a.hand=a.voice=null}
      }
      refresh()
    }
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()})
    gpu.addEventListener('webglcontextlost',e=>{
      e.preventDefault()
      setup(true);lost=!renderer;refresh()
    })
    gpu.addEventListener('webglcontextrestored',()=>{
      setup();lost=!renderer;refresh()
    })
    const api={
      enable,
      face(id,pose,speech){
        if(!enabled||lost)return false
        Object.assign(entries[id],{face:pose||null,voice:speech})
        refresh();return true
      },
      hand(id,data){
        if(!enabled||lost)return
        entries[id].hand=data
        refresh()
      },
      get active(){return enabled&&!lost}
    }
    casts.set(scene,api)
    enable(scene.classList.contains('lively'))
    return api
  }
  return {create,cues,advance,get:scene=>casts.get(scene)}
})()
if(typeof module!=='undefined')module.exports=PokerEnsemble
