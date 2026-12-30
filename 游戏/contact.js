'use strict'
// 六个座位的局部相机锁在双耳中点。坐标使用厘米，输出和原桌一致的 1672×941 像素。
// 同一投影也用于反求牌角与筹码的三维目标；角色不会访问底牌。
const PokerContact=(()=>{
  const figure=()=>typeof PokerFigure==='undefined'?require('./figure.js'):PokerFigure
  const cameras=[[668,145,5.24,4.34,.02,.095],[74,295,16.1,10.65,.979,.07],
    [348,171,5.82,4.39,.538,.103],[1003,143,5.55,4.16,-.049,.103],
    [1334,182,6.15,4.49,-.569,.119],[1605,312,15.62,10.4,-.982,.081]]
  const near=id=>id===1||id===5
  const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v))
  const ease=t=>{t=clamp(t);return t*t*(3-2*t)}
  const mix=(p,q,t)=>p.map((x,k)=>x+(q[k]-x)*t)
  const move=(p,q)=>p.map((x,k)=>x+q[k])
  function project(id,[x,y,z]){
    const [,,kx,ky,s,t]=cameras[id],c=Math.sqrt(1-s*s)
    return [(c*x+s*z)*kx,(-y*Math.sqrt(1-t*t)+t*(c*z-s*x))*ky]
  }
  function screen(m,p){
    const [x,y,kx,ky,s]=cameras[m.id],r=p.map((v,i)=>v-m.b.head[i])
    let [u,v]=project(m.id,r)
    if(near(m.id)){
      const d=Math.sign(s)
      u-=d*Math.max(0,d*u-15*kx)*.50
    }
    return [x+u,y+v*(1+(Math.abs(kx/ky)-1)*ease((r[1]+17)/10))]
  }
  function surface(m,x,y,depth){
    const [cx,cy,kx,ky,s,t]=cameras[m.id],c=Math.sqrt(1-s*s),a=Math.sqrt(1-t*t)
    let u=(x-cx)/kx
    if(near(m.id))u+=Math.sign(s)*Math.max(0,Math.sign(s)*u-15)
    const v=(cy-y)/ky
    return move(m.b.head,[c*u-s*(a*depth-t*v),a*v+t*depth,s*u+c*(a*depth-t*v)])
  }
  // 托牌的左手和出牌的右手分别到位。相邻两张之间用同一静止位置和零速度衔接。
  function deal(phase=-1,aim=0){
    const u=clamp(phase+.55),f=Math.sin(Math.PI*u)**2
    const release=ease((u-.23)/.33)*(1-ease((u-.56)/.4))
    // 左手掌心朝上托底。右手拇指、食指从牌顶抽走一张，回程从牌堆上方绕过。
    const right=[-9.2-2.6*f+aim*5*release,17.6+2.94*f+2.25*Math.sin(Math.PI*clamp((u-.52)/.48))**2,
      34+7.2*release]
    return {R:{point:right,angle:[-.08+.19*f,.54*(1-f)+.17*aim*release,-.1],curl:.12+.09*f},
      L:{point:[13.2,13.22,34.7],angle:[.26,-1.17,-3.5],curl:.04}}
  }
  function prop(hand,offset){
    const {point,angle}=hand
    return move(point,figure().turn(figure().euler(...angle),offset))
  }
  function cards(phase,aim){
    const {R}=deal(phase,aim)
    return {deck:[2,13.35,42.4],card:prop(R,[5.4,-3.85,12.6]),visible:phase>-.51&&phase<0}
  }
  function start(phase,aim){
    const m=figure().skeleton(0)
    const [x,y]=screen(m,cards(phase,aim).card)
    return {x:512*(x-501.6)/331.056,y:512*(y-63.047)/343.465,angle:90+aim*9}
  }
  function rest(id,arm){
    const s=arm==='L'?1:-1
    if(!id)return deal()[arm]
    if(near(id)){
      const inFront=id===1?s<0:s>0
      const sign=id===1?1:-1
      // 近座前手放在皮垫上，后手稍高，手指收拢。后侧肘部向外退，避开桌心。
      return inFront?
        {point:[s*8.4,id===1?23.7:23.4,18.45],angle:[-.29,sign*1.31,sign*.61],curl:1.08}:
        {point:[s*7.6,id===1?29.7:28.4,17.12],angle:[-.21,-sign*1.39,sign*.22],curl:.98,pole:[s*26,20,2.1]}
    }
    if(id===2)return s>0?
      {point:[8.4,15.2,31.35],angle:[-.21,-1.04,.34],curl:.45}:
      {point:[-12.2,12.3,35.2],angle:[-.31,.74,-.83],curl:.39}
    if(id===3)return s>0?
      {point:[9.4,16.28,40.2],angle:[-.28,-.93,-.59],curl:.72}:
      {point:[-10.9,18.1,37.6],angle:[-.03,1.01,-.85],curl:.42}
    return s>0?
      {point:[14.6,18.87,31.8],angle:[-.25,-1.05,-.46],curl:.67}:
      {point:[-4.7,20.55,30.4],angle:[-.11,1.075,-.43],curl:.58}
  }
  function targets(m,input,hand){
    if(!m.id)return deal(hand?.phase,hand?.aim)
    const id=m.id,side=figure().arms[id],s=side==='L'?1:-1
    const out={R:rest(id,'R'),L:rest(id,'L')},base=out[side]
    if(hand?.tip){
      const u=hand.reach,drive=hand.push||0
      const endAngle=[.37+.13*drive,-s*(near(id)?.03:.02),s*.10]
      const angle=mix(base.angle,endAngle,u)
      // 解算手指与物体的接触点，避免一伸手就把整件衣物拖到桌面。
      const end=surface(m,hand.tip.x,hand.tip.y,near(id)?12:39)
      const vector=figure().turn(figure().euler(...angle),[-s*6.7,-4.1,13.8])
      const point=end.map((x,i)=>x-vector[i])
      const k=ease(u/.98)
      const wrist=mix(base.point,point,k)
      wrist[1]+=3*Math.sin(Math.PI*u)
      out[side]={point:wrist,angle,curl:base.curl*(1-u)+.07*u+hand.pinch*.23}
    }
    return out
  }
  return {cameras,near,screen,project,deal,targets,cards,start}
})()
if(typeof module!=='undefined')module.exports=PokerContact
