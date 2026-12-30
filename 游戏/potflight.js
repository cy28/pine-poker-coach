'use strict'
// 桌上各池与结算单的色标一致。只驱动画面，不向引擎写入余额或分配。
const PokerPotFlight=(()=>{
  const colors=[
    ['#c99137','#9a321f','#e7b94e'],['#07755f','#4ebba3','#058371'],
    ['#29629c','#87b8e4','#245895'],['#835ba8','#c49fea','#8453aa'],
    ['#cc5527','#f2a371','#b04921'],['#827b68','#9c9487','#847960']
  ]
  // 动作停留时恢复刚出手的桌面，退款和派彩都留给下一个画面。
  function atAction(game,refund){
    if(!game.done&&!refund)return game
    const r=game.result
    const players=game.players.map((p,i)=>{
      const back=r?r.refunds[i]:i===refund.seat?refund.amount:0
      return {paid:r?r.paid[i]:p.paid+back,stack:p.stack-(r?r.wins[i]:0)-back,fold:p.fold,out:p.out}
    })
    return {players,roundActions:game.roundActions,pot:players.reduce((n,p)=>n+p.paid,0)}
  }
  function paint(stage,view,{pile,fmt},finished=false){
    const group=stage.querySelector('#potValue')
    const parts=view.pools.slice()
    if(view.pending)parts.push({label:'待跟',amount:view.pending,pending:true})
    const old=[...group.children].map(p=>Number(p.dataset.amount||0))
    let target=0
    group.dataset.count=parts.length
    group.innerHTML=parts.map(({label,amount,pending},i)=>{
      if(amount>(old[i]||0))target=i
      const kind=pending?'returned waiting-call':'part'+i
      const hint=pending?'只有一人多投的 '+fmt(amount)+' 枚，若无人跟上就退回。':label+' · '+fmt(amount)+' 枚'
      return '<div class="pot-spot '+kind+(finished?' delivered':'')+'" data-pot="'+i+'" data-amount="'+amount+'" title="'+hint+'">'+
        pile(colors[pending?5:i])+'<div class="potlabel"><span>'+label+'</span> <b>'+fmt(amount)+'</b></div></div>'
    }).join('')
    group.children[target]?.classList.add('receiving')
    const total=parts.reduce((n,p)=>n+p.amount,0)
    stage.querySelector('#potTotal').textContent=finished?'已分 '+fmt(total):'合计 '+fmt(total)
  }
  // 分给同一池的并列赢家要同时抵达。金额和余数沿用每个池的 shares。
  function plan(game,pools){
    const balance=game.players.map((p,id)=>p.stack-game.result.wins[id])
    return pools.map(({label,amount,shares})=>({
      label,amount,
      awards:shares.map(([id,n])=>{
        const before=balance[id]
        balance[id]+=n
        return {id,n,before,after:balance[id]}
      })
    }))
  }
  // 用桌面百分比描述滑行路径，绕开中间的公共牌，从近侧走到自己的名牌。
  function path(id,from,to,t){
    const [x,y]=from,[a,b]=to
    const near=id===1||id===5,side=id<3?-1:1
    let c=[x+(a-x)*.42,y-1],d=[a,b-2.5]
    if(!id){c=[80,y-3];d=[81,b-6]}
    else if(near){c=[x+side*17,y-1.6];d=[a+side*2,b-15]}
    else if(id===3){c=[x+4,y-4];d=[a-2,b-8]}
    const u=1-t
    const bezier=(p,q,r,s)=>u*u*u*p+3*u*u*t*q+3*u*t*t*r+t*t*t*s
    return [bezier(x,c[0],d[0],a),bezier(y,c[1],d[1],b)]
  }
  function play(stage,steps,{contests,renderHands,fmt,who,pile,motion,showPicks,quick,sound,arrive,finish}){
    const layer=stage.querySelector('#chipFlight'),caption=stage.querySelector('#poolCaption')
    const duel=stage.querySelector('#poolDuel')
    const spots=stage.querySelectorAll('.pot-spot')
    const plate=id=>stage.querySelector(id?'.s'+id+' .plate':'.wallet')
    const center=el=>{
      const box=stage.getBoundingClientRect(),p=el.getBoundingClientRect()
      return [(p.left+p.width/2-box.left)*100/box.width,(p.top+p.height/2-box.top)*100/box.height]
    }
    // 足够的停留让人能看清哪一笔刚刚入账。快进只压缩时间，不跳池。
    const rate=quick?.58:1
    const single=steps.length===1
    const total=stage.querySelector('#potTotal')
    let remaining=steps.reduce((sum,s)=>sum+s.amount,0)
    const banked=new Map()
    let paused=false,ended=false,frame,last,clock=0,index=-1,phase,packets=[]
    let picking=null
    function setPhase(name){
      phase=name
      clock=0
      stage.dataset.potPhase=name
    }
    function point(el,x,y){
      el.style.left=x+'%'
      el.style.top=y+'%'
    }
    function clearContest(){
      picking?.finish()
      picking=null
      duel.hidden=true
      duel.replaceChildren()
      for(const el of stage.querySelectorAll('[data-contender],.collecting')){
        delete el.dataset.contender
        el.classList.remove('collecting')
        el.style.removeProperty('--ink')
      }
    }
    function begin(){
      clearContest()
      if(index>=0)spots[index].classList.remove('paying-now')
      // 已经推过去的筹码留在赢家面前，直到最后一个池分完。
      for(const {id,el,tag} of packets){
        tag.remove()
        el.classList.add('banked')
        banked.set(id,el)
      }
      index++
      if(index===steps.length)return stop(true)
      const {label,amount,awards}=steps[index]
      const {eligible,from}=contests[index]
      stage.dataset.payingPool=index
      const spot=spots[index]
      spot.classList.add('paying-now')
      setPhase('focus')
      const ink=getComputedStyle(spot).getPropertyValue('--ink')
      for(const id of eligible){
        const target=plate(id)
        target.dataset.contender='可争'+label
        target.style.setProperty('--ink',ink)
      }
      caption.className='part'+index
      const rule=from?'投入超过 '+fmt(from)+' 且没弃牌':'看亮起的名牌'
      caption.innerHTML='<span>第 '+(index+1)+' / '+steps.length+' 池　·　'+label+'（'+fmt(amount)+' 枚）</span>'+
        '<strong>'+(eligible.length===1?'只有 '+who(eligible[0])+' 能收池':eligible.length+' 人可争 · '+rule)+'</strong>'
      packets=awards.map(({id,n})=>{
        const el=document.createElement('div')
        el.className='chip-packet part'+index
        el.dataset.to=id
        el.hidden=true
        el.innerHTML=pile(awards.length===1?colors[index]:colors[index].slice(0,2))
        const tag=document.createElement('div')
        tag.className='chip-credit part'+index
        tag.textContent=label+' +'+fmt(n)
        tag.hidden=true
        layer.append(el,tag)
        return {id,el,tag}
      })
      position()
    }
    function compareHands(){
      const contest=contests[index]
      // 翻牌前就收池或旧记录缺底牌时没有五张可排，不从牌堆补牌。
      if(!contest.rows[0].hand)return send()
      setPhase('compare')
      duel.className='part'+index
      duel.dataset.count=contest.rows.length
      duel.innerHTML=renderHands(contest,steps[index].label)
      duel.hidden=false
      const winners=steps[index].awards
      caption.querySelector('strong').textContent=winners.length>1?winners.length+' 人并列第一':
        who(winners[0].id)+(contest.rows.length===1?' 直接收池':' 胜出')
      if(showPicks)picking=PokerPickFlight.create(duel,motion,caption.querySelector('strong'))
    }
    function position(){
      if(ended)return
      picking?.draw(clock/rate)
      const start=center(spots[index].querySelector('.pile'))
      for(const packet of packets){
        const {id,tag}=packet
        const [x,y]=center(plate(id))
        packet.from=start
        const near=id===1||id===5
        const edge=near?22.7:17.5
        packet.to=id===0?[62,y-7.5]:id===3?[69.2,y+10.8]:[id<3?edge:100-edge,y+(near?10:6.8)]
        point(tag,id?x:62,id?y-6.2:y)
      }
    }
    function receipt(awards,received){
      // 多人并列时每席各有金额标签，避免长名单挡住桌面。
      if(awards.length>2){
        const equal=awards.every(a=>a.n===awards[0].n)
        return awards.length+' 人平分 · '+(equal?'每人 '+fmt(awards[0].n):'零头按庄位后顺序分')
      }
      const names=awards.map(({id,n})=>who(id)+(received?' 收到 ':' +')+fmt(n)).join('　')
      return received?names:(awards.length>1?'平分给 ':'推给 ')+names
    }
    function send(){
      clearContest()
      setPhase('slide')
      const {awards}=steps[index]
      caption.querySelector('strong').textContent=receipt(awards,false)
      spots[index].classList.add('departed')
      for(const {el} of packets)el.hidden=!motion()
      if(motion())sound('chips')
    }
    function glide(fraction){
      for(const {id,el,from,to} of packets){
        const t=fraction*fraction*(3-2*fraction)
        const [x,y]=path(id,from,to,t)
        point(el,x,y)
        const scale=1+Math.max(0,y-from[1])*.004
        el.style.transform='translate(-50%,-50%) scale('+scale+')'
        // 稍晚跟上的两摞在滑行中散开少许，保留筹码贴着台面的接触感。
        const drift=Math.sin(Math.PI*fraction)
        el.style.setProperty('--drift',drift+'em')
      }
    }
    function land(){
      setPhase('land')
      const step=steps[index]
      spots[index].classList.add('delivered')
      remaining-=step.amount
      total.textContent=remaining?'待分 '+fmt(remaining):'已分完'
      for(const {id,after} of step.awards){
        banked.get(id)?.remove()
        banked.delete(id)
        const target=plate(id)
        target.querySelector('strong').textContent=after
        target.classList.add('collecting')
        target.style.setProperty('--ink',getComputedStyle(spots[index]).getPropertyValue('--ink'))
      }
      for(const {tag} of packets)tag.hidden=false
      caption.querySelector('strong').textContent=receipt(step.awards,true)
      sound('settle')
      arrive(step.awards.map(a=>a.id))
    }
    function stop(done=false,skipped=false){
      if(ended)return
      ended=true
      cancelAnimationFrame(frame)
      observer?.disconnect()
      layer.replaceChildren()
      caption.replaceChildren()
      clearContest()
      delete stage.dataset.payingPool
      delete stage.dataset.potPhase
      if(done)finish(skipped)
    }
    const observer=typeof ResizeObserver==='function'?new ResizeObserver(position):null
    observer?.observe(stage)
    const slide=(single?900:1160)*rate,hold=(single?950:1390)*rate
    function tick(now){
      if(ended)return
      if(last!==undefined&&!paused&&!document.hidden)clock+=Math.min(80,now-last)
      last=now
      if(!paused&&!document.hidden){
        const count=contests[index].rows.length
        const focus=count===1?980:single?1300:1850
        if(phase==='focus'&&clock>=focus*rate)compareHands()
        if(phase==='compare'){
          // 选牌与推筹共用暂停、快进和后台停表。最后一张落定后再留时间读牌。
          const read=count===1?2450:(single?3650:4550)+(count-2)*520
          const compare=picking?PokerPickFlight.duration+read*.74:read
          picking?.draw(clock/rate)
          if(clock>=compare*rate)send()
        }
        if(phase==='slide'){
          if(motion())glide(Math.min(1,clock/slide))
          else{
            for(const {el} of packets)el.hidden=true
            clock=slide
          }
          if(clock>=slide)land()
        }
        if(phase==='land'&&clock>=hold)begin()
      }
      if(!ended)frame=requestAnimationFrame(tick)
    }
    begin()
    if(!ended)frame=requestAnimationFrame(tick)
    return {pause(){last=undefined;return paused=!paused},cancel:()=>stop(),skip:()=>stop(true,true)}
  }
  return {atAction,paint,plan,path,play}
})()
if(typeof module!=='undefined')module.exports=PokerPotFlight
