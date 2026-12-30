'use strict'
// 每席只显示该人物的局部姿势，原图坐标按 1672 × 941 标记。动作不读取任何底牌。
const PokerReactions=(()=>{
  // 抬手和停留时用同一块范围，保留手肘到手指的完整动作。
  const arms=[[0,176,396,941],[206,73,517,472],[818,56,1164,431],[1155,52,1474,482],[1206,154,1672,941]]
  const glance=[[0,54,301,520],[264,61,512,355],[838,49,1163,315],[1163,65,1435,348],[1402,71,1672,540]]
  const reach=[[0,518,649,941],[230,243,524,517],[831,204,1133,476],[1132,252,1440,501],[1115,511,1672,786]]
  const lips=[[155,351,254,486],[359,194,430,259],[953,165,1049,232],[1240,206,1340,286],[1418,364,1528,486]]
  // 同一次动作的后续姿势盖在前一层上。收手时逆序露出前一层。
  const regions={
    dip:glance,glance,startHand:reach,extend:reach,loose:reach,reach,
    wristUp:arms,lift:arms,nearFace:arms,ponder:arms,
    roundLip:lips,openLip:lips,
    smile:[[0,53,275,488],[265,61,476,288],[917,45,1117,254],[1203,63,1419,313],[1411,65,1672,514]],
    blink:[[164,249,242,325],[349,148,429,203],[958,120,1052,179],[1231,158,1343,226],[1452,267,1528,352]],
    watch:[[0,68,285,502],[264,60,477,297],[913,48,1115,256],[1193,56,1429,296],[1415,64,1672,515]]
  }
  function create(scene,gestures,art,faces){
    const seats=new Map()
    for(let id=1;id<=5;id++){
      const person=document.createElement('div'),poses={}
      person.className='person person'+id
      person.setAttribute('aria-hidden','true')
      for(const [name,rects] of Object.entries(regions)){
        const [l,t,r,b]=rects[id-1],part=document.createElement('i')
        part.className=name
        Object.assign(part.style,{left:l/16.72+'%',top:t/9.41+'%',width:(r-l)/16.72+'%',height:(b-t)/9.41+'%',
          backgroundPosition:-l/16.72+'cqw '+(-t/9.41)+'cqh'})
        poses[name]=part
        person.append(part)
      }
      scene.append(person)
      seats.set(id,{person,poses,tracks:[],mouth:[]})
    }
    const stage=scene.parentElement
    const hands=gestures?.create(scene,art)
    const heads=faces?.create(scene,regions.blink)
    let active=false,idleTimer,turn=0,beat=0
    let attention=-1,pace,round=0
    function reset(tracks){
      for(const a of tracks)a.cancel()
      tracks.length=0
    }
    function cancel(s){
      s.face?.restore()
      s.face=null
      s.gesture?.restore()
      s.gesture=null
      reset(s.tracks)
      s.animation=null
      delete s.person.dataset.pose
    }
    function silence(){for(const s of seats.values())reset(s.mouth)}
    function speak(id,voice){
      silence()
      const s=seats.get(id)
      if(!active||!s||!s.person.animate)return
      const speech=heads?.speak?.(id,voice)
      if(speech){s.mouth.push(speech);return}
      // 无法读取画布时仍保留原有的音量口型。
      const rounded=['call','all','fold'].includes(voice.kind)
      const opening=voice.envelope.map(x=>Math.min(1,Math.max(0,(x-.22)*1.52))*(rounded?.66:1))
      const closing=voice.envelope.map(x=>Math.min(1,x*2.25)*(rounded?1:.62))
      for(const [name,opacity] of [['roundLip',closing],['openLip',opening]]){
        s.mouth.push(s.poses[name].animate({opacity},{duration:voice.duration}))
      }
    }
    const stepsByPose={
      ponder:[['wristUp',86],['lift',79],['nearFace',80],['ponder',105]],
      reach:[['startHand',80],['extend',61],['loose',59],['reach',90]],
      glance:[['dip',112],['glance',127]]
    }
    function play(id,pose,duration,delay=0,tempo=1,kind,actor=0){
      const s=seats.get(id)
      if(!active||!s||!s.person.animate)return
      const from=s.face?.current()
      cancel(s)
      s.face=heads?.prepare(id,pose,actor,from,kind)
      const action=pose==='glance'?'peek':kind
      if(action)s.gesture=hands?.prepare(id,action)
      let steps=stepsByPose[pose]||[[pose,235]]
      if(pose==='ponder'){
        if(id===1)steps=[['startHand',69],...steps]
        if(id===5)steps=steps.slice(1) // 这一席从近桌一侧的手臂起势。
      }
      if(pose==='reach'?s.gesture:s.face){
        // 空轨只提供与筹码、弃牌一致的浏览器动画时钟，关节由画布逐帧绘制。
        steps=[]
        s.tracks.push(s.person.animate([],{duration,delay}))
      }
      const travel=steps.reduce((t,[,ms])=>t+ms,0)
      const scale=travel?Math.min(tempo,duration*.415/travel)/duration:0
      let time=0
      for(const [name,ms] of steps){
        const start=time*scale,end=(time+=ms)*scale
        // 动作中段略快，回程比伸手多留两成时间。底层保持实色，避免露出初始姿势。
        const frames=[{offset:start,opacity:0},{offset:end,opacity:1},
          {offset:1-end*1.2,opacity:1},{offset:1-start*1.2,opacity:0}]
        if(start)frames.unshift({offset:0,opacity:0})
        if(start)frames.push({offset:1,opacity:0})
        s.tracks.push(s.poses[name].animate(frames,{duration,delay}))
      }
      const a=s.animation=s.tracks.at(-1)
      s.person.dataset.pose=pose
      s.face?.follow(a,duration,delay)
      s.gesture?.follow(a,duration,delay)
      a.onfinish=()=>{if(s.animation===a)cancel(s)}
    }
    // 跟随画面上的行动者。弃牌后仍可旁观，淘汰席不再参与。
    // 与独立的手势和口型并行，重绘同一行动席不会重启眼神或取消出手。
    function attend(next,speed){
      if(next!==attention)round++
      attention=next
      pace=speed
      if(!active)return
      for(const [id,{person}] of seats){
        const target=next>=0&&next!==id&&stage.querySelector('.s'+id+':not(.eliminated)')?next:-1
        if(target===Number(person.dataset.lookingAt??-1))continue
        if(target<0)delete person.dataset.lookingAt
        else person.dataset.lookingAt=String(target)
        heads?.attend?.(id,target,speed===240,round)
      }
    }
    // 额外的小动作每次只挑一个空闲的在局座位，跳过弃牌与淘汰的座位。
    function observer(actor,pose,duration,delay=0){
      const pool=pose!=='watch'||!actor?[4,1,3,5,2]:actor<=2?[4,5]:actor===3?[2,4,1,5]:[1,2,3]
      const start=turn++%pool.length
      for(let j=0;j<pool.length;j++){
        const id=pool[(start+j)%pool.length]
        if(id===actor||seats.get(id).animation||
          !stage.querySelector('.s'+id+':not(.folded,.focus)'))continue
        if(pose==='watch'&&heads?.notice?.(id,duration,delay))return
        play(id,pose,duration,delay,1,undefined,actor)
        return
      }
    }
    function wait(ms){
      clearTimeout(idleTimer)
      if(active)idleTimer=setTimeout(idle,ms)
    }
    // 玩家读提示时也有人整理姿势。节奏独立于洗牌、对手策略和网络等待时间。
    function idle(){
      if(!document.hidden&&!stage.matches('.dealing,.serving,.watching,.end,.reading,.briefing')&&
        !stage.querySelector('.seat.focus')){
        const pose=stage.matches('.waiting')&&turn%3===1?'smile':['ponder','glance','watch','ponder','glance','ponder','watch'][beat++%7]
        observer(0,pose,pose==='ponder'?1740+turn%4*170:1020+turn%3*170)
      }
      wait(2270+beat%4*360)
    }
    function clear(){
      silence()
      attention=-1
      for(const s of seats.values()){
        cancel(s)
        delete s.person.dataset.lookingAt
      }
      heads?.clear?.()
    }
    function enable(on){
      if(active===on)return
      active=on
      scene.classList.toggle('lively',on)
      clearTimeout(idleTimer)
      if(on){
        attend(attention,pace)
        wait(1700)
      }else{
        const next=attention
        clear()
        attention=next
      }
    }
    function action(cue,speed){
      if(!cue||cue.quick||!active)return
      if(cue.actor>0){
        const tempo=speed===240?.52:1
        const kind=cue.kind==='bet'?'raise':cue.kind||(cue.action==='chips'?'call':cue.action)
        const length=gestures?.timing[kind]?.duration||{check:745,fold:845,chips:940}[cue.action]
        if(length){
          // 推牌在手指开始伸展时放开，推筹码到伸直时才脱手。
          const approach=cue.action==='fold'?.81:cue.action==='check'?.9:1
          play(cue.actor,'reach',length*tempo,0,approach*tempo,kind)
        }
      }
      if(cue.action==='chips'&&!cue.winners.length)
        observer(cue.actor,'watch',speed===240?520:960+turn%3*120,speed===240?100:270)
      if(cue.winners.length){
        const winner=cue.winners.find(i=>i>0)
        // 玩家获胜时，安排一位旁观者向玩家微笑致意。
        play(winner||2,'smile',2300,680)
      }
    }
    // 换轮时等公共牌落下再看牌，避免连续行动的同一席刚伸手就被打断。
    function think(cue,next,delay){
      if(!active||!cue||cue.winners.length||stage.matches('.watching'))return
      if(next===0){
        // 第一轮首先有人抬手，轮到玩家后不用等一整个间隔。
        if(cue.start)beat=0
        wait(cue.start?2020:1680)
      }
      if(cue.quick)return
      if(cue.added)observer(next,'glance',1040,180)
      if(next>0&&delay>=1000&&!seats.get(next).animation){
        const ponder=delay>=2050&&beat++%3!==2
        play(next,ponder?'ponder':'glance',ponder?Math.min(delay-600,1570+next*105):Math.min(delay-310,940+next*58),220,1,undefined,cue.actor)
      }
    }
    function receive(id,pair){
      // 第二张落桌后改由原座位的两张牌背接手，抬角时不露出底牌。
      if(active&&hands&&pair){
        const backs=stage.querySelector('.s'+id+' .backs')
        if(backs){
          backs.classList.add('received')
          pair.forEach(el=>el.style.visibility='hidden')
        }
      }
      play(id,'glance',950+id*90)
    }
    return {enable,clear,speak,silence,action,think,receive,attend}
  }
  return {create}
})()
