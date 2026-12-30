'use strict'
// 坐标以荷官的 512 × 512 图格为准。前臂和指尖共用出牌时钟，不另起定时器。
const PokerDealer=(()=>{
  const shoulder={x:148,y:258}
  const rotate=(p,dx,dy,a)=>({x:p.x+dx*Math.cos(a)-dy*Math.sin(a),
    y:p.y+dx*Math.sin(a)+dy*Math.cos(a)})
  const clamp=u=>Math.max(0,Math.min(u,1))

  // phase=0 为松手。手肘先引导，手腕转动后手指顺势跟出，再沿另一侧弧线回来。
  // 不同座位共用起点和切线，连续两张之间不用复位或切换整个人的姿势。
  function sample(phase,aim=0){
    const a=Math.PI*clamp(phase+.55),reach=Math.sin(a)**2,wave=Math.sin(2*a)
    const lead=Math.sin(a+.27*reach)**2
    const roll=Math.sin(a-.39*reach)**2
    const flick=Math.sin(a-.51*reach)**2
    // 放牌后立即放松手指，从外侧带回掌根。回程分摊到整个收手段，
    // 避免短时间内同时翻腕、抬肘和屈指。
    const lift=Math.sin(Math.PI*clamp(phase/.45))**2
    const relax=Math.sin(Math.PI*clamp((phase-.032)/.418))**2
    const grip=Math.sin(Math.PI*clamp((phase+.55)/.48))**2
    const elbow={x:93-(19-aim*2)*lead,y:404-(11+3*wave)*lead-6*lift}
    const wrist={x:185-(41-aim*8)*reach,y:421-(16+10*wave)*reach-12*lift}
    const turn=(.29-.074*aim)*roll-.078*lift
    // 手掌朝镜头旋出时，沿掌骨的投影变短。弯指绕掌指关节，不能绕袖口转。
    const projection=Math.cos((.61-.14*aim)*roll)
    const flex=.14*flick-.10*reach-.128*relax+.038*grip
    const knuckle=rotate(wrist,59*projection,-12,turn)
    const tip=rotate(knuckle,47*projection,37,turn+flex)
    const slip=clamp((phase+.30)/.30)**2
    const pick=clamp((phase+.55)/.45)
    const card={x:tip.x+2+aim*12*slip,y:tip.y+4+12*slip,angle:(7-aim*10)*slip,
      tilt:.51+.22*pick*pick*(3-2*pick)}
    return {elbow,wrist,turn,projection,knuckle,flex,tip,card}
  }

  // 按桌上 .sleeve 的比例、描边与菱格生成一次牌背，缩放时保留细线。
  function cardBack(){
    const c=document.createElement('canvas')
    c.width=200;c.height=288
    const g=c.getContext('2d')
    g.scale(4,4)
    g.translate(25,36)
    g.fillStyle='#f4ead4'
    if(g.roundRect)g.roundRect(-25,-36,50,72,4)
    else g.rect(-25,-36,50,72)
    g.fill()
    g.fillStyle='#122036'
    g.fillRect(-23.3,-34.3,46.6,68.6)
    g.fillStyle='#dbbf86'
    g.fillRect(-21.8,-32.8,43.6,65.6)
    g.beginPath()
    g.rect(-21,-32,42,64)
    g.clip()
    const blue=g.createLinearGradient(-22,-15,22,15)
    blue.addColorStop(0,'#34496b')
    blue.addColorStop(1,'#0e1d31')
    g.fillStyle=blue
    g.fill()
    g.strokeStyle='#d2c29b66'
    g.lineWidth=.5
    g.beginPath()
    for(let i=-12;i<=12;i++){
      g.moveTo(-21,i*4.5-21);g.lineTo(21,i*4.5+21)
      g.moveTo(-21,i*4.5+21);g.lineTo(21,i*4.5-21)
    }
    g.stroke()
    g.beginPath()
    g.arc(0,0,9.5,0,2*Math.PI)
    g.fillStyle='#14253f'
    g.fill()
    g.strokeStyle='#cda969'
    g.stroke()
    g.font='14px Georgia,serif'
    g.textAlign='center'
    g.fillStyle='#efcd92'
    g.fillText('♠',0,5)
    return c
  }

  // 在素材解码时一次性分出各部分。裁切线藏在袖褶、袖口、指根的重叠部分内。
  function parts(atlas){
    function piece(cell,x,y,w,h,outline,ox,oy){
      const c=document.createElement('canvas')
      c.width=w;c.height=h
      const g=c.getContext('2d')
      g.translate(-x,-y)
      g.clip(new Path2D(outline))
      g.drawImage(atlas,512*(cell%3)+x,512*Math.floor(cell/3)+y,w,h,x,y,w,h)
      if(cell===4){
        const fade=g.createLinearGradient(0,489,0,499)
        fade.addColorStop(0,'black')
        fade.addColorStop(1,'transparent')
        g.globalCompositeOperation='destination-in'
        g.fillStyle=fade
        g.fillRect(x,y,w,h)
      }
      return ctx=>ctx.drawImage(c,x-ox,y-oy)
    }
    return {
      back:cardBack(),
      body:piece(4,150,218,320,287,'M163 351 Q194 288 169 226 L470 218 V505 H150 Q194 440 163 351Z',0,0),
      upper:piece(0,60,223,135,220,'M60 223 H180 Q207 289 172 346 L145 403 Q105 468 62 423Z',172,258),
      sleeve:piece(0,60,365,160,106,'M60 418 Q77 361 113 372 L152 391 Q171 392 215 401 L217 439 Q208 456 193 456 L199 470 H60Z',109,404),
      palm:piece(0,184,381,97,76,'M188 450 Q187 409 209 401 Q226 403 247 394 C264 386 268 382 274 383 L280 407 265 429 Q251 430 222 440 L217 439 Q202 462 188 450Z',201,421),
      fingers:piece(0,246,378,80,77,'M246 395 Q266 382 273 383 Q277 382 305 405 Q320 424 322 435 L319 441 Q317 447 310 445 Q306 452 298 444 Q294 449 289 445 Q270 427 254 429Z',260,409)
    }
  }

  // 由两个关节确定骨段的方向和投影长度，衣袖横向厚度不随伸缩一起变化。
  function bone(ctx,draw,start,end,dx,dy){
    const x=end.x-start.x,y=end.y-start.y,a=Math.atan2(dy,dx)
    ctx.save()
    ctx.translate(start.x,start.y)
    ctx.rotate(Math.atan2(y,x))
    ctx.scale(Math.hypot(x,y)/Math.hypot(dx,dy),1)
    ctx.rotate(-a)
    draw(ctx)
    ctx.restore()
  }

  function render(ctx,rig,phase,aim){
    const {elbow,wrist,turn,projection,knuckle,flex,card}=sample(phase,aim)
    ctx.clearRect(0,0,512,512)
    rig.body(ctx)
    bone(ctx,rig.upper,shoulder,elbow,-63,146)
    bone(ctx,rig.sleeve,elbow,wrist,92,17)
    if(phase>-.55&&phase<0){
      // 牌在指下抽出。松手后交给桌上的飞牌层，位置、转角和俯视角保持一致。
      ctx.save()
      ctx.translate(card.x,card.y)
      ctx.scale(1,card.tilt)
      ctx.rotate((card.angle-90)*Math.PI/180)
      ctx.globalAlpha=clamp((phase+.55)/.10)
      ctx.imageSmoothingQuality='high'
      ctx.drawImage(rig.back,-25,-36,50,72)
      ctx.restore()
    }
    for(const [draw,joint,angle] of [[rig.palm,wrist,turn],[rig.fingers,knuckle,turn+flex]]){
      ctx.save()
      ctx.translate(joint.x,joint.y)
      ctx.rotate(angle)
      ctx.scale(projection,1)
      draw(ctx)
      ctx.restore()
    }
  }

  // 手指按单张牌做动作，视线和头颈则沿整圈的落点移动。权重跨越相邻的发牌，
  // 换手和换圈时无需猛然回正。眼神先行，头部约晚 90 毫秒跟到。
  function look(shots,t,interval){
    if(!shots.length||!Number.isFinite(t))return null
    const first=shots[0].at,last=shots.at(-1).at
    const fade=a=>{const x=clamp(a);return x*x*(3-2*x)}
    const visible=fade((t-first+.55*interval)/(.93*interval))*fade((last+interval-t)/interval)
    if(!visible)return null
    function aim(offset,span){
      let sum=0,total=0
      for(const p of shots){
        const u=(t+offset-p.at)/span
        if(Math.abs(u)>=1)continue
        const k=(1-u*u)**3
        total+=k
        sum+=p.aim*k
      }
      return sum/Math.max(total,.0001)
    }
    const gaze=aim(38,interval*1.4),head=aim(-52,interval*2)
    return {pitch:-.038*visible,yaw:.096*head*visible,roll:0,
      eyeX:.60*gaze*visible,eyeY:-.29*visible,blink:0,smile:0,brow:.07*visible,press:0,hand:0}
  }
  const painters=new WeakMap(),heads=new WeakMap()
  function bindHead(el,draw){heads.set(el,draw)}
  function follow(el,shots,t,interval){
    const draw=heads.get(el)
    if(draw)draw(look(shots,t,interval))
  }
  function mount(el){
    const canvas=document.createElement('canvas')
    canvas.width=canvas.height=512
    const ctx=canvas.getContext('2d')
    if(!ctx)return
    const atlas=new Image()
    atlas.onload=()=>{
      const rig=parts(atlas)
      const paint=(phase,aim)=>render(ctx,rig,phase,aim)
      paint(-1,0)
      painters.set(el,paint)
      el.append(canvas)
      el.classList.add('ready')
    }
    // 复用样式中已有的图，单文件和源码入口均无需额外资源。
    atlas.setAttribute('src',getComputedStyle(el,'::before').backgroundImage.slice(5,-2))
  }
  function paint(el,phase=-1,aim=0){
    painters.get(el)?.(phase,aim)
  }
  return {mount,paint,sample,look,bindHead,follow}
})()
if(typeof module!=='undefined')module.exports=PokerDealer
