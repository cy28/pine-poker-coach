'use strict'
// 只移动已公布的牌面。逐池动画由推筹时钟驱动，摊牌窗口可以独立重看。
const PokerPickFlight=(()=>{
  const deal=940,select=1080,step=720,start=deal+select,duration=start+5*step
  const clamp=x=>Math.min(1,Math.max(0,x))
  const ease=t=>t*t*(3-2*t)
  function at(ms){
    if(ms<start)return {phase:ms<deal?'deal':'select',placed:0,progress:0}
    if(ms>=duration)return {phase:'done',placed:5,progress:0}
    const n=(ms-start)/step,placed=Math.floor(n)
    return {phase:'move',placed,progress:n-placed}
  }
  // 一行里的牌必须按完整的点数和花色对应。相同公共牌在不同玩家那里可能落入不同格。
  function create(root,motion,caption){
    const rows=[...root.querySelectorAll('.original-cards')].map(strip=>{
      const row=strip.closest('.solo')||strip.closest('article')
      const cards=new Map([...strip.querySelectorAll('.picked')].map(el=>[el.dataset.card,el]))
      const label=row.querySelector('.source-count')
      return [...row.querySelectorAll('.pick-slot')].map(slot=>({
        from:cards.get(slot.dataset.face),slot,face:slot.firstElementChild,label
      }))
    })
    if(!rows.length||rows.some(row=>row.length!==5||row.some(c=>!c.from)))return null
    const count=root.querySelector('.original-cards').querySelectorAll('.original-card').length
    const line=root.querySelector('.pick-instruction')
    const result=caption?.textContent
    let phase,placed=-1,done=false
    function finish(){
      if(done)return
      done=true
      delete root.dataset.pick
      delete root.dataset.placed
      root.style.removeProperty('--select')
      if(caption)caption.textContent=result
      if(line)line.textContent=''
      for(const row of rows)delete row[0].label.dataset.moving
      for(const row of rows)for(const {from,slot,face} of row){
        from.classList.remove('lifting','traced')
        slot.classList.remove('filled','moving')
        face.style.removeProperty('transform')
      }
    }
    function enter(state){
      phase=state.phase
      placed=state.placed
      root.dataset.pick=phase
      root.dataset.placed=placed
      const moving=phase==='move'
      const title=phase==='deal'?'看原牌':phase==='select'?'选出五张':'排成牌型'
      const hint=phase==='deal'?'两张底牌 ＋ '+(count-2)+' 张公共牌':
        phase==='select'?(count===5?'这五张牌全部用上':'亮起的五张入选，暗下的牌留在原位'):
        '移入第 '+(placed+1)+' 张　·　共 5 张'
      if(caption)caption.textContent=title
      if(line)line.textContent=hint
      for(const row of rows)row.forEach(({from,slot,face,label},i)=>{
        const active=moving&&i===placed
        from.classList.toggle('lifting',active)
        from.classList.toggle('traced',i<placed)
        slot.classList.toggle('filled',i<placed)
        slot.classList.toggle('moving',active)
        if(active)label.dataset.moving=from.textContent+' · '+slot.nextElementSibling.textContent
        else face.style.removeProperty('transform')
      })
    }
    function draw(ms){
      if(done)return
      const state=at(ms)
      if(state.phase==='done')return finish()
      if(phase!==state.phase||placed!==state.placed)enter(state)
      if(phase==='select')root.style.setProperty('--select',ease(clamp((ms-deal)/320)))
      if(phase!=='move')return
      // 从原牌中心起飞，前后各留一点时间提牌和落定。实际牌面移动，标签留在格子里。
      const t=ease(clamp((state.progress-.09)/.82)),u=1-t,arc=motion()?Math.sin(t*Math.PI):0
      const paths=rows.map(row=>{
        const {from,slot,face}=row[placed],a=from.getBoundingClientRect(),b=slot.getBoundingClientRect()
        const x=(a.left+a.width/2-b.left-b.width/2)*u
        const y=(a.top+a.height/2-b.top-b.height/2)*u-Math.min(a.height*.22,b.height*.23)*arc
        const sx=1+(a.width/b.width-1)*u+.08*arc,sy=1+(a.height/b.height-1)*u+.08*arc
        return {face,transform:'translate('+x+'px,'+y+'px) scale('+sx+','+sy+')'}
      })
      for(const {face,transform} of paths)face.style.transform=transform
    }
    draw(0)
    return {draw,finish}
  }
  // 摊牌窗口不锁操作。关窗、换人或换池时，立刻释放上一次的动画。
  function panel(root,motion,autoplay){
    if(!root.querySelector('.original-cards'))return null
    const button=document.createElement('button')
    button.type='button'
    button.className='pick-control'
    const title=root.querySelector('.title')
    title.insertBefore(button,title.lastElementChild)
    let scene,frame,last,paused=false,elapsed=0
    const resize=typeof ResizeObserver==='function'?new ResizeObserver(()=>scene?.draw(elapsed)):null
    function stop(){
      cancelAnimationFrame(frame)
      resize?.disconnect()
      scene?.finish()
      scene=null
      button.textContent='重看选牌'
    }
    function tick(now){
      if(!paused&&!document.hidden&&last!==undefined)elapsed+=Math.min(80,now-last)
      last=now
      if(elapsed>=duration)return stop()
      if(!paused&&!document.hidden)scene.draw(elapsed)
      frame=requestAnimationFrame(tick)
    }
    function play(){
      scene=create(root,motion)
      if(!scene)return button.remove()
      elapsed=0
      last=undefined
      paused=false
      button.textContent='暂停选牌'
      resize?.observe(root)
      frame=requestAnimationFrame(tick)
    }
    button.onclick=()=>{
      if(!scene)return play()
      paused=!paused
      last=undefined
      button.textContent=paused?'继续选牌':'暂停选牌'
    }
    if(autoplay)play()
    else button.textContent='重看选牌'
    return ()=>{stop();button.remove()}
  }
  return {at,duration,create,panel}
})()
if(typeof module!=='undefined')module.exports=PokerPickFlight
