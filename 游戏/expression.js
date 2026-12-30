'use strict'
// 时间按一次动作归一化。只用座位和公开行动者，既不取底牌，也不影响策略和发牌。
const PokerExpression=(()=>{
  const smooth=t=>t<=0?0:t>=1?1:Math.min(1,t*t*t*(10+t*(6*t-15)))
  // 视线走在头颈之前，回看时先松开手指。每一段的速度、加速度都平滑接续。
  function sample(id,pose,u,actor=0,kind){
    const pulse=(a,b,c,d)=>smooth((u-a)/(b-a))*smooth((d-u)/(d-c))
    const blink=(at,len)=>pulse(at,at+len*.38,at+len*.46,at+len)
    const side=[0,1,.52,-.12,-.57,-1][id]
    const phase=[0,.02,.04,0,.03,.01][id]
    const near=id===1||id===5
    const down=[0,.113,.164,.178,.144,.124][id]
    const f={pitch:0,yaw:0,roll:0,eyeX:0,eyeY:0,blink:0,smile:0,hand:0,brow:0,press:0}
    const eyes=pulse(0,.15+phase,.61+phase,.83)
    const head=pulse(.065+phase,.40+phase,.625+phase,1)
    const settle=pulse(.32,.51,.61,.84)
    if(pose==='reach'){
      // 视线落到手指要碰的地方，眼睛在松手后先抬起，头再回到原位。
      // 两侧近座只垂眼，避免说话时同时做一个很大的低头动作。
      const end=kind==='raise'?.60:kind==='check'?.64:.54
      const glance=pulse(0,.16+phase,end-.09,end+.23)
      const lean=pulse(.07,.39+phase,end,.97)
      const follow=pulse(.27,.47,end,.81)
      const chips=kind==='raise'||kind==='call'
      const dir=(chips?[0,-.38,-.58,.31,.53,.38]:[0,-.23,-.40,.18,.38,.24])[id]
      f.eyeX=dir*glance+side*.13*follow
      f.eyeY=(kind==='check'?.32:.51)*glance
      f.pitch=down*(near?.16:.21)*lean
      f.yaw=dir*.039*lean
      f.brow=-.21*lean
    }else if(pose==='glance'){
      const scan=pulse(.36+phase,.49+phase,.56,.72)
      f.eyeY=eyes*.9-.11*scan
      f.eyeX=([0,-.36,-.56,.24,.42,.36][id]*eyes+(id<3?.39:-.39)*scan)
      f.pitch=down*(head-.09*settle)
      f.yaw=([0,-.033,-.083,.034,.068,.043][id]*head+.015*side*scan)
      f.roll=.018*side*settle
      f.brow=-.48*settle
      f.blink=[0,.45,.93,.60,.94,.52][id]*blink(.61+phase,.164)
    }else if(pose==='watch'){
      // 近座侧脸的转动范围较小。对面三席可以向左右两个方向转头。
      const target=[0,-1,-.72,.28,.76,1][actor]
      const dir=Math.max(-1,Math.min(1,target-side*.64))
      const lift=actor===0?.58:actor===1||actor===5?.8:1
      const refocus=pulse(.405,.53,.57,.74)
      f.eyeX=dir*(eyes-.17*refocus)
      f.eyeY=-lift*(eyes-.19*refocus)
      f.pitch=-(near?.115:.143)*lift*(head-.075*settle)
      f.yaw=dir*(near?.083:.182)*(head-.08*settle)
      f.roll=-.035*dir*settle
      f.brow=.71*pulse(.046,.30+phase,.44,.85)
      f.blink=.95*blink(.69+phase,.17)
    }else if(pose==='ponder'){
      // 先看桌面，手靠近时头向支点略偏，再回望上一个行动者。
      const study=pulse(0,.132+phase,.34+phase,.53+phase)
      const nod=pulse(.045,.29+phase,.38+phase,.71)
      const look=pulse(.42+phase,.54+phase,.71,.90)
      const turn=pulse(.48+phase,.69+phase,.745+phase,1)
      const support=pulse(.073+phase,.39+phase,.63+phase,.963)
      const dir=actor&&actor!==id?Math.sign(actor-id):[0,.58,1,-.8,-.86,-.65][id]
      f.hand=support
      f.eyeY=.6*study-.68*look
      f.eyeX=-.27*side*study+.84*dir*look
      f.pitch=down*(.46*nod-.34*turn)
      f.yaw=(near?.033:.078)*dir*turn-side*.022*nod
      f.roll=[0,-.011,.046,-.05,.036,.014][id]*support
      f.brow=-.93*pulse(.075,.26,.43,.645)+.39*turn
      f.press=pulse(.19,.437,.49,.79)
      f.blink=blink(.365+phase,.112)
    }else if(pose==='smile'){
      const lift=pulse(.074,.30,.49,.88)
      const nod=pulse(.38,.536,.553,.78)
      f.eyeX=-side*.57*eyes
      f.eyeY=-.63*eyes
      f.pitch=down*(.41*nod-.52*lift)
      f.yaw=-side*(near?.062:.16)*head
      f.roll=side*.054*settle
      f.brow=.67*pulse(.025,.19,.28,.49)
      f.smile=pulse(.104+phase,.42,.64+phase,1)
      f.blink=blink(.425+phase,.103)
    }
    return f
  }
  // 每行是一位观察者，每列是玩家、James、Sophia、Ethan、Daniel、Isabella。
  // 数值相对各自原来的头朝向。两端是侧脸，看向第一人称镜头要向外回转。
  const turns=[null,
    [-.152,0,.091,.075,.049,.022],
    [-.201,-.268,0,.183,.116,.062],
    [.072,-.172,-.238,0,.244,.177],
    [.208,-.061,-.119,-.181,0,.267],
    [.154,-.023,-.052,-.081,-.096,0]]
  function aim(id,actor){
    const f=sample(id,'watch',0)
    if(actor<0||id===actor)return f
    const near=id===1||id===5
    const yaw=turns[id][actor]
    const lift=actor===0?1.08:actor===1||actor===5?.73:1
    f.yaw=yaw
    f.pitch=-[0,.089,.133,.139,.124,.096][id]*lift
    f.roll=-.049*yaw
    f.eyeX=actor===0?[0,-.78,-.59,.045,.62,.84][id]:yaw*(near?9:3.65)
    f.eyeY=-lift*[0,.79,.91,.87,.93,.76][id]
    f.brow=.14*lift
    return f
  }

  // 从正在显示的那一帧继续转。眼睛先找人，头稍后跟进，落点有很小的回收。
  // 依席位错开起步和转速，即便同一圈再次加注也不会每次都按同一顺序抬头。
  function turn(id,actor,from,fast=false,round=0){
    const start=from||aim(id,-1),end=aim(id,actor)
    const rank=(id*3+round*2+actor+5)%5
    const delay=actor<0?0:(fast?18:68)+rank*(fast?19:48)
    const lag=fast?34:[0,84,62,69,73,78][id],eyes=fast?104:150+7*id
    const head=actor<0?278:(fast?307:510+22*id)+Math.abs(end.yaw-start.yaw)*115
    const duration=delay+lag+head
    function at(ms){
      const t=ms-delay
      if(t<=0)return start
      if(ms>=duration)return end
      const s=(t-lag)/head
      const neck=smooth(s/.91)+.011*smooth((s-.54)/.35)*smooth((1-s)/.11)
      const gaze=smooth(t/eyes)
      const f={}
      for(const k in end){
        const p=k==='eyeX'||k==='eyeY'?gaze:neck
        f[k]=start[k]+(end[k]-start[k])*p
      }
      const accent=smooth(s/.43)*smooth((1-s)/.57)
      f.brow+=accent*.22
      f.roll+=accent*(start.yaw-end.yaw)*.017
      // 只在视线横跨牌桌时伴随一次短眨眼。停下、转回或改看邻座时不重复。
      if(!fast&&actor>=0&&Math.abs(end.eyeX-start.eyeX)>1.32){
        const shut=smooth(t/74)*smooth((185-t)/94)
        f.blink=Math.max(f.blink,.91*shut)
      }
      // 转头以后眼球小幅反向调整，避免头和瞳孔一块匀速滑动。
      f.eyeX+=.065*(end.eyeX-start.eyeX)*gaze*(1-smooth(s/.83))
      return f
    }
    return {delay,duration,at}
  }
  // 先从整句录音找出重心。每句话只做一次轻微的强调，单个音素只驱动口型。
  function speech(id,voice){
    const weights=voice.envelope||[]
    let time=0,mass=0
    for(let i=0;i<weights.length;i++){
      mass+=weights[i]
      time+=weights[i]*i
    }
    const center=mass&&weights.length>1?time/(mass*(weights.length-1)):.5
    const peak=Math.max(.35,Math.min(.62,center+.025))
    const size=Math.min(1,voice.duration/710)
    const nod=[0,.012,.018,.021,.015,.013][id]*size
    const interest=[0,.17,.22,.13,.16,.19][id]*size
    return (f,ms)=>{
      const u=ms/voice.duration
      const beat=smooth(u/peak)*smooth((1-u)/(1-peak))
      const lift=smooth(u/(peak*.64))*smooth((.92-u)/(.92-peak*.64))
      f.pitch+=nod*(beat-.32*lift)
      f.eyeY-=interest*lift
      f.brow+=interest*.86*lift
      f.press*=1-smooth(u/.12)*smooth((1-u)/.18)
    }
  }
  return {sample,aim,turn,speech}
})()
if(typeof module!=='undefined')module.exports=PokerExpression
