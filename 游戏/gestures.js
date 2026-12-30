'use strict'
// 桌面坐标与人物图集相同。输入只有席位、公开动作和桌上物件的位置。
const PokerGestures=(()=>{
  const clamp=u=>Math.max(0,Math.min(u,1))
  const ease=u=>{const v=clamp(u);return v*v*(3-2*v)}
  const mix=(a,b,t)=>a+(b-a)*t
  // 同样的到达时刻，可让手先快后慢或略晚发力。两端的速度都为零。
  function glide(t,bias){
    t=clamp(t)
    return ease(t)+bias*(t*(1-t))**2
  }
  const pulse=t=>Math.sin(Math.PI*clamp(t))**2
  const timing={
    peek:{duration:1100,contact:368},check:{duration:745,contact:260},
    call:{duration:940,contact:290},raise:{duration:1120,contact:375},
    fold:{duration:845,contact:235}
  }
  // 静止的肘、指尖和掌向。掌长用桌面上的投影长度，前排和后排透视不同。
  const seats=[null,
    {elbow:[244,811],tip:[304,662],angle:-.58,length:91,sign:1,bias:-.82,arc:18,roll:.86,tap:10},
    {elbow:[273,405],tip:[452,397],angle:-.05,length:98,sign:1,bias:.94,arc:13,roll:1.12,tap:7},
    {elbow:[1123,344],tip:[990,379],angle:2.74,length:76,sign:-1,bias:-.39,arc:9,roll:.76,tap:8},
    {elbow:[1199,379],tip:[1284,424],angle:.65,length:63,sign:-1,bias:1.17,arc:11,roll:.93,tap:11},
    {elbow:[1580,649],tip:[1360,698],angle:2.76,length:126,sign:-1,bias:.44,arc:21,roll:1.21,tap:12}
  ]
  // 离手之前，筹码或两张牌背和指尖用同一条轨迹。离手后手继续向前随动。
  function stroke(id,kind,u){
    const {duration,contact}=timing[kind],hit=contact/duration
    const end=kind==='raise'?.60:.54,{sign:side,bias}=seats[id]
    const drive=({raise:56,call:26,fold:38}[kind]||0)*glide((u-hit)/(end-hit),bias)*(1-glide((u-end)/(1-end),-bias))
    const dx=id===3?-.93:side*(id===1||id===5?.5:.98)
    const dy=kind==='fold'?-.61:id===1||id===5?-.8:id===3?.41:.21
    return {x:drive*dx,y:drive*dy,drive}
  }
  function sample(id,kind,u,target){
    const s=seats[id],{duration,contact}=timing[kind]
    const hit=contact/duration,side=s.sign
    const peek=kind==='peek',raise=kind==='raise',tap=kind==='check'
    const money=raise||kind==='call'
    const stop=peek?.63:tap?.64:raise?.60:.54
    const out=glide(u/hit,s.bias),back=glide((u-stop)/(1-stop),-s.bias),reach=out*(1-back)
    // 到达牌角后翻起再放下。加注时先拢筹，再比跟注多往前送一程。
    const after=clamp((u-hit)/(stop-hit))
    const pinch=peek?ease(after/.41)*(1-ease((after-.57)/.43)):0
    const gather=raise?pulse((u-.055)/(hit-.055)):0
    // 两次敲桌，第二下收力，时刻仍居中。以指关节转动为主，手腕只轻微起落。
    const knock=tap?s.tap*(pulse(after*2)+.63*pulse(after*2-1)):0
    const push=stroke(id,kind,u)
    const arc=Math.sin(Math.PI*out),returning=Math.sin(Math.PI*back)
    const recoil=money||kind==='fold'?pulse((u-stop+.045)/.255):0
    const lift=arc*s.arc*(tap?.6:1)+returning*s.arc*1.29+knock+pinch*13
    const tip={
      x:mix(s.tip[0],target.x,reach)+side*(pinch*5-8*gather+returning*s.roll*5)+push.x,
      y:mix(s.tip[1],target.y,reach)-lift+push.y
    }
    // 近座从桌沿内侧伸手，远座先屈肘再探腕。筹码和牌的接触点分别求解。
    const [ex,ey,angle,length]=[null,
      [239,789,money?-1.02:-.62,money?102:135],
      [money?254:278,392,money?1.37:.86,money?68:88],
      [money?1131:1124,money?317:324,money?1.28:tap?2.22:1.95,money?77:82],
      [1201,376,money?.83:tap?1.93:1.32,82],
      [1577,631,money?3.28:3.05,money?139:151]
    ][id]
    const elbowLead=glide(u/hit*1.17,s.bias)*(1-glide((u-stop+.04)/(1-stop+.04),-s.bias))
    const elbow={x:mix(s.elbow[0],ex,elbowLead)+push.x*.22,
      y:mix(s.elbow[1],ey,elbowLead)-6*(arc+returning)}
    // 手腕稍迟于肘部转向。离手后指节顺势伸展，掌根再带着指尖收回。
    const turnPhase=glide(u/hit,s.bias-.56)*(1-glide((u-stop)/(1-stop),-.5-s.bias))
    const turn=mix(s.angle,angle,turnPhase)+side*s.roll*(.067*arc-.09*pinch+.09*returning+.075*gather-.053*recoil)
    const span=mix(s.length,length,reach)+push.drive*.15-7*pinch
    const flex=side*s.roll*(.27*pinch+.18*gather-.12*arc+.15*returning-.00165*push.drive-.12*recoil)
    const joint=(p,a,d)=>({x:p.x-d*Math.cos(a),y:p.y-d*Math.sin(a)})
    const knuckle=joint(tip,turn+flex,span*.41)
    knuckle.y+=knock*.58
    const wrist=joint(knuckle,turn,span*.59)
    wrist.y+=knock*.27
    // 远座缩短前臂透视时仍需留出袖口和表带的宽度，软限位避免肘点瞬间反向。
    if(id===3||id===4){
      const ax=id===3?.66:-.9,ay=id===3?-.75:-.43
      const gap=(elbow.x-wrist.x)*ax+(elbow.y-wrist.y)*ay
      const need=(id===3?45:33)-gap
      const adjust=need>=5?need:need<=-5?0:(need+5)**2/20
      elbow.x+=ax*adjust
      elbow.y+=ay*adjust
    }
    const shoulder=id===2?{sx:3*elbowLead,sy:-2.2*arc+1.4*returning}:null
    return {tip,knuckle,wrist,elbow,pinch,reach,shoulder,lift}
  }

  // 解码页面里已有的图，裁一次即可反复使用。载入期间仍可使用原来的人物姿势。
  function create(scene,art){
    const stage=scene.parentElement,rigs=new Map()
    const foreground=document.createElement('div')
    foreground.className='handzone'
    foreground.setAttribute('aria-hidden','true')
    stage.append(foreground)
    async function source(node){
      const img=new Image()
      img.setAttribute('src',getComputedStyle(node).backgroundImage.slice(5,-2))
      await img.decode()
      return img
    }
    const images=[scene,...['startHand','reach','lift','glance'].map(name=>scene.querySelector('.'+name))]
    Promise.all(images.map(source)).then(([base,start,reach,lift,look])=>{
      for(let id=1;id<=5;id++){
        const [x,y,w,h]=art.boxes[id]
        function layer(parent){
          const c=document.createElement('canvas')
          c.width=w;c.height=h;c.hidden=true
          c.className='gesture gesture'+id
          c.setAttribute('aria-hidden','true')
          Object.assign(c.style,{left:x/16.72+'%',top:y/9.41+'%',width:w/16.72+'%',height:h/9.41+'%'})
          parent.append(c)
          return c.getContext('2d')
        }
        const arm=layer(scene),hand=layer(foreground)
        if(!arm||!hand)return
        arm.translate(-x,-y)
        hand.translate(-x,-y)
        rigs.set(id,{x,y,w,h,arm,hand,parts:art.rig(id,{base,start,reach,lift,look})})
      }
    }).catch(()=>rigs.clear())

    // 牌、筹码在实际座位内取坐标。换教练栏或重绘座位时重新定位。
    function prepare(id,kind){
      const rig=rigs.get(id)
      if(!rig)return
      const {arm,hand,parts,x,y,w,h}=rig,seat='.s'+id
      const money=kind==='raise'||kind==='call'
      const peek=kind==='peek'
      let target,limit,node,layout,cards=[],raf,fromX,toX
      function measure(){
        const current=stage.querySelector(seat+(money?' .hole .tower':' .backs'))
        if(!current)return false
        const view=stage.parentElement.classList.contains('coaching')
        if(node===current&&layout===view)return true
        node=current;layout=view
        const b=scene.getBoundingClientRect(),rect=node.getBoundingClientRect()
        const near=id===1||id===5,side=id<=2?1:-1
        const px=v=>(v-b.left)*1672/b.width,py=v=>(v-b.top)*941/b.height
        const dx=money?.5:id>3?.76:.24
        target={x:px(rect.left+rect.width*dx),y:py(rect.top+rect.height*(money?.37:.56))}
        if(kind==='check')target.x+=side*77
        // 手指压在牌角和筹码上方，手臂从名牌下方经过，文字不被挡住。
        const plate=stage.querySelector(seat+' .plate').getBoundingClientRect()
        limit=near?y:Math.ceil(py(plate.bottom))
        // 近座的筹码紧挨行动顺序圆标，只避让实际边界，避免一线筹码穿过手掌。
        const badge=near&&stage.querySelector(seat+' .order-badge')?.getBoundingClientRect()
        fromX=id===1?Math.ceil(px(Math.max(plate.right,badge?.right??plate.right)))+1:x
        toX=id===5?Math.floor(px(Math.min(plate.left,badge?.left??plate.left)))-1:x+w
        if(peek)cards=[...node.children]
        return true
      }
      if(!measure())return
      function restore(){
        cancelAnimationFrame(raf)
        arm.canvas.hidden=hand.canvas.hidden=true
        for(const card of cards){card.style.transform='';card.style.transformOrigin=''}
      }
      function draw(u){
        if(!measure())return restore()
        const pose=sample(id,kind,u,target)
        arm.clearRect(x,y,w,h)
        art.paint(arm,parts,pose)
        // 前景重画手掌、指尖与腕口，桌沿和上臂保持在牌、筹码和名牌下方。
        hand.clearRect(x,y,w,h)
        hand.save()
        hand.beginPath()
        hand.rect(fromX,limit,toX-fromX,y+h-limit)
        hand.clip()
        art.hand(hand,parts,pose)
        hand.restore()
        const opacity=ease(u/.115)*ease((1-u)/.15)
        for(const c of [arm.canvas,hand.canvas]){
          c.hidden=false
          c.style.opacity=opacity
        }
        if(peek)cards.forEach((c,i)=>{
          const k=pose.pinch*(i===(id>3?1:0)?1:.67)
          c.style.transformOrigin='50% 100%'
          c.style.transform='perspective(16cqw) translateY('+(-1.1*k)+'cqh) rotateX('+(-22*k)+'deg) rotate('+((i?1:-1)*9*k)+'deg)'
        })
      }
      function follow(animation,duration,delay){
        function tick(){
          const t=(animation.currentTime-delay)/duration
          if(t>=1)return restore()
          if(t>=0)draw(t)
          raf=requestAnimationFrame(tick)
        }
        raf=requestAnimationFrame(tick)
      }
      return {draw,follow,restore}
    }
    return {prepare}
  }

  return {sample,timing,stroke,create}
})()
if(typeof module!=='undefined')module.exports=PokerGestures
