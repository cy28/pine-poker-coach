'use strict'
// 头颈、视线和思考手势与本席现有动画时钟同步。无动作时不绘制。
const PokerFaces=(()=>{
  const boxes=[null,[90,370,320,560],[206,200,310,260],[805,155,300,275],[1120,140,250,320],[1190,330,455,600]]
  function create(scene,eyeBoxes){
    const rigs=new Map(),pending=new Map()
    let dealerHead
    function layer(name,id,[x,y,w,h]){
      const c=document.createElement('canvas')
      c.width=w;c.height=h;c.hidden=true
      c.className=name+' '+name+id
      c.setAttribute('aria-hidden','true')
      Object.assign(c.style,{left:x/16.72+'%',top:y/9.41+'%',width:w/16.72+'%',height:h/9.41+'%'})
      scene.append(c)
      return c.getContext('2d',{willReadFrequently:name==='faceMotion'})
    }
    async function source(name){
      const img=new Image()
      const el=name==='base'?scene:scene.querySelector('.person .'+name)
      img.setAttribute('src',getComputedStyle(el).backgroundImage.slice(5,-2))
      await img.decode()
      return [name,img]
    }
    Promise.all(['base','ponder','glance','blink'].map(source)).then(entries=>{
      const images=Object.fromEntries(entries)
      const dealer=scene.querySelector('#dealer')
      if(dealer&&typeof PokerDealer!=='undefined'){
        const ctx=layer('dealerHead',0,PokerHead.box(0))
        const {draw}=PokerHead.rig(0,ctx,images)
        dealerHead=ctx.canvas
        PokerDealer.bindHead(dealer,face=>{
          dealerHead.hidden=!face||!scene.classList.contains('lively')
          if(!dealerHead.hidden)draw(face)
        })
      }
      for(let id=1;id<=5;id++){
        const ctx=layer('faceMotion',id,PokerHead.box(id))
        const {draw,idleEyes}=PokerHead.rig(id,ctx,images)
        const arm=layer('thoughtMotion',id,boxes[id])
        arm.translate(-boxes[id][0],-boxes[id][1])
        const hand=PokerThought.rig(id,{...images,look:images.glance})
        rigs.set(id,{ctx,arm,draw,hand,idleEyes})
      }
      for(const [id,rig] of rigs){
        const slot=scene.querySelector('.person'+id+' .blink')
        const c=document.createElement('canvas'),[l,t,r,b]=eyeBoxes[id-1]
        c.width=r-l;c.height=b-t;c.hidden=true
        const blink=rig.idleEyes(c,eyeBoxes[id-1])
        slot.append(c)
        slot.classList.add('eyelids')
        slot.addEventListener('animationiteration',()=>{
          if(document.hidden||slot.parentElement.dataset.pose)return
          const start=performance.now()
          // 转过头后眼睑已经不在原图的位置，跟随头部投影眨眼。
          if(rig.aim||rig.voice){
            rig.blink=start
            update(id,rig)
            return
          }
          function tick(now){
            const t=(now-start)/(170+id*8)
            if(t>=1||rig.aim||rig.voice||slot.parentElement.dataset.pose||!scene.classList.contains('lively')){
              c.hidden=true
              return
            }
            const u=Math.min(1,Math.max(0,Math.min(t/.37,(1-t)/.54)))
            blink(u*u*(3-2*u))
            c.hidden=false
            requestAnimationFrame(tick)
          }
          requestAnimationFrame(tick)
        })
      }
      for(const [id,args] of pending)attend(id,...args)
      pending.clear()
    }).catch(()=>rigs.clear()) // 无法读取本地纹理时沿用已有的分层动作。
    // 头部姿势和发音共用一次投影。伸手、收手或切换视线不会中止仍在播放的语句。
    function paint(id,rig,now){
      const {ctx,arm,draw,hand}=rig
      const current=rig.pose?.frame||rig.aim
      let face=current&&{...current},lips
      if(rig.blink!=null){
        const u=(now-rig.blink)/(170+id*8)
        if(u>=1)rig.blink=null
        else{
          face??=PokerExpression.sample(id,'watch',0)
          const v=Math.min(1,Math.max(0,Math.min(u/.37,(1-u)/.54)))
          face.blink=Math.max(face.blink,v*v*(3-2*v))
        }
      }
      if(rig.notice){
        const t=(now-rig.notice.start)/rig.notice.duration
        if(t>=1||!rig.aim)rig.notice=null
        else if(t>0){
          // 筹码推出时看一眼桌面，头只轻轻点一下。
          face.eyeY+=.82*Math.sin(Math.PI*Math.min(1,t*1.37))**2
          face.pitch+=.056*Math.sin(Math.PI*t)**2
        }
      }
      if(rig.voice){
        const {duration,lips:sample,elapsed}=rig.voice
        const ms=elapsed()
        if(ms>=duration)rig.voice=null
        else if(ms>0){
          lips=sample(ms)
          face??=PokerExpression.sample(id,'watch',0)
          rig.accent(face,ms)
        }
      }
      ctx.canvas.hidden=!face
      arm.canvas.hidden=!face?.hand
      if(!face)return
      const [dx,dy]=draw(face,lips)
      if(face.hand){
        arm.clearRect(...boxes[id])
        hand(arm,face.hand,dx,dy)
        // 扶镜先在桌沿内完成交接，手指抬高后不再叠着原位手影。
        if(id===4){
          const k=Math.min(1,face.hand/.062)
          arm.canvas.style.opacity=k*k*(3-2*k)
        }else arm.canvas.style.opacity=Math.min(1,face.hand/.12)
      }
    }
    function update(id,rig){
      cancelAnimationFrame(rig.raf)
      const now=performance.now()
      if(rig.turn){
        const {start,path,release}=rig.turn
        const ms=now-start
        rig.aim=path.at(ms)
        if(ms>=path.duration){
          rig.turn=null
          if(release)rig.aim=null
        }
      }
      const p=rig.pose
      if(p){
        const time=p.animation.currentTime||0
        const u=(time-p.delay)/p.duration
        if(u>=1)rig.pose=null
        else if(u>=0||p.from){
          const f=PokerExpression.sample(id,p.pose,Math.max(0,u),p.actor,p.kind)
          // 视线和主动动作共用同一套关节。眼睛先移开，颈部晚一点跟上。
          // 混合两个目标而非叠加两次转动，尤其是刚看完手牌又转向邻座时。
          if(rig.aim){
            for(const k of ['eyeX','eyeY','yaw','pitch','roll','brow']){
              const eye=k==='eyeX'||k==='eyeY'
              const t=Math.max(0,Math.min(1,u/(eye?.15:.25),(1-u)/(eye?.21:.29)))
              f[k]=rig.aim[k]+(f[k]-rig.aim[k])*t*t*(3-2*t)
            }
            f.blink=Math.max(f.blink,rig.aim.blink)
          }
          if(p.from&&time<p.blend){
            const t=time/p.blend,b=t*t*(3-2*t)
            for(const k in f)f[k]=p.from[k]*(1-b)+f[k]*b
          }
          p.frame=f
        }
      }
      // 等待错峰起步时沿用已投影的画布，避免每次换人五席都重复栅格化同一帧。
      const still=rig.aim&&!rig.pose&&!rig.voice&&rig.blink==null&&!rig.notice
      if(!still||rig.frozen!==rig.aim)paint(id,rig,now)
      rig.frozen=still?rig.aim:null
      // 到达视线落点后保留最后一帧，不让五个头模在等待玩家时持续重绘。
      if(rig.pose||rig.voice||rig.turn||rig.blink!=null||rig.notice)
        rig.raf=requestAnimationFrame(()=>update(id,rig))
    }
    function attend(id,actor,fast,round){
      const rig=rigs.get(id)
      if(!rig){
        pending.set(id,[actor,fast,round])
        return
      }
      if(actor<0&&!rig.aim)return
      const path=PokerExpression.turn(id,actor,rig.aim,fast,round)
      rig.turn={start:performance.now(),path,release:actor<0}
      update(id,rig)
    }
    function notice(id,duration,delay){
      const rig=rigs.get(id)
      if(!rig?.aim)return false
      rig.notice={start:performance.now()+delay,duration}
      update(id,rig)
      return true
    }
    function clear(){
      if(dealerHead)dealerHead.hidden=true
      pending.clear()
      for(const [id,rig] of rigs){
        rig.turn=rig.aim=rig.blink=rig.notice=rig.pose=rig.voice=null
        update(id,rig)
      }
    }
    function speak(id,voice){
      const rig=rigs.get(id)
      if(!rig||!voice.lips||!voice.elapsed)return
      rig.accent=PokerExpression.speech(id,voice)
      rig.voice=voice
      update(id,rig)
      return {cancel(){
        if(rig.voice!==voice)return
        rig.voice=null
        update(id,rig)
      }}
    }
    function prepare(id,pose,actor,from,kind){
      const rig=rigs.get(id)
      if(!rig)return
      const p={pose,actor,from,kind}
      function restore(){
        if(rig.pose!==p)return
        rig.pose=null
        update(id,rig)
      }
      function follow(animation,duration,delay){
        Object.assign(p,{animation,duration,delay,blend:Math.min(230,duration*.36)})
        rig.pose=p
        update(id,rig)
      }
      return {follow,restore,current:()=>rig.pose===p?p.frame:null}
    }
    return {prepare,speak,attend,notice,clear}
  }
  return {create}
})()
