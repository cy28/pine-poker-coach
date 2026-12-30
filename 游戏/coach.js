'use strict'
const PokerCoach=((AI,H)=>{
  const percent=x=>Math.round(100*x)+'%'
  const face=c=>H.label(H.rank(c))+({s:'♠',h:'♥',d:'♦',c:'♣'})[c[1]]
  const row=(title,text)=>({title,text})

  // 只采用本轮公开的动作及座位编号。出过手的人若尚未跟齐，仍然要再表态。
  function position(v,actions,behind){
    const {target,street,bb,seats,id,legal:l}=v
    const opening=!street&&target<=bb
    const acted=new Set(actions?.map(a=>a.id))
    const waiting=seats.flatMap((p,i)=>i!==id&&!p.fold&&p.stack&&(p.bet<target||actions&&!acted.has(i))?[i]:[])
    const left=(actions||!opening&&target)?waiting.length:behind
    const raises=actions?.filter(a=>/^(下注|加注至) \d+$/.test(a.action))||[]
    const last=raises.at(-1),previous=raises.at(-2)
    let table
    if(last&&H.NAMES[last.id]&&seats[last.id].bet===target){
      const from=previous?Number(previous.action.split(' ')[1]):null
      table=H.NAMES[last.id]+' '+(last.all?'全下':'')+
        (from?'把 '+from+' 加到 '+target:last.action.startsWith('下注')?'下注 '+target:'加到 '+target)+'。'
    }else if(opening){
      const callers=seats.filter((p,i)=>i!==v.big&&i!==id&&!p.fold&&p.bet===bb).length
      table=(id===v.big?'你是大盲。':'大盲是 '+bb+'。')+
        (callers?'已有 '+callers+' 人跟到 '+bb+'。':actions?.length===0?'你先行动。':'还没人加注。')
    }else if(!target){
      const checks=actions?.filter(a=>a.action==='过牌').length||0
      table=checks?'前面已有 '+checks+' 人过牌。':'本轮还没人下注。'
    }else table='本轮已投最高 '+target+' 枚。'
    const passive=l.check?'过牌':'跟注'
    if(left){
      const more=left===1&&actions?H.NAMES[waiting[0]]+' 还要表态。':'还有 '+left+' 人要表态。'
      return row('还有谁要行动',table+'你若'+passive+'，'+more+
        (l.call===v.stack?'你全下后不用再做选择。':'若有人提高金额，还会轮到你。'))
    }
    const noBets=l.call===v.stack||seats.every((p,i)=>i===id||p.fold||!p.stack)
    const next=street===3?'直接摊牌':noBets?'等待发完公共牌':'进入'+H.STREETS[street+1]
    return row('你最后行动',table+'你若'+passive+'，本轮就结束，'+next+'。')
  }

  function priceAnalysis(v,odds,unbeatable){
    const {share,exact,count}=odds
    const {seats,target,opponents,legal:l}=v
    const {call,contest,ratio}=AI.price(v)
    if(!call)return row('目前有多大优势','若 '+opponents+' 位对手随机拿牌，'+(exact?'遍历 '+count+' 种组合后':count+' 次模拟中')+'你平均分到约 '+
      percent(share)+'，均分是 '+percent(1/(opponents+1))+'。'+
      (!unbeatable&&share>=.995?'样本有限，仍可能输牌。':'过牌不必再投。'))
    const math='补 '+call+' 争 '+contest+'，回本要分到约 '+percent(ratio)+'。'
    if(call<l.due||contest<v.pot+call)return row('全下能争多少',math+
      '对手超出你投入的部分你赢不到，算门槛时已扣除。')
    if(!v.street&&target===v.bb&&seats.every(p=>p.fold||p.bet+p.stack>=target)){
      const total=seats.reduce((sum,p)=>sum+(p.fold?p.paid:target),0)
      if(total>contest)return row('跟注的代价','只算眼下，'+math+'若在局的人都跟到 '+target+'，门槛降到 '+
        call+' ÷ '+total+' ≈ '+percent(call/total)+'，但争底池的人也更多。')
    }
    const note=unbeatable?'目前能争的底池里也有你先前放进去的筹码，弃牌就一枚都拿不回。':
      '若对手随机拿牌，平均分到约 '+percent(share)+'。主动下注的人可能更强。'
    return row('跟注的代价','算上这次跟注，回本门槛为 '+call+' ÷ '+contest+' ≈ '+percent(ratio)+'。'+note)
  }

  function alternatives(v,{move:[action,to]},unbeatable){
    const {bb,bet,target,pot,stack,legal:l}=v
    if(action==='raise'){
      const wager=v.target?'加到':'下注'
      if(to===l.max){
        const extra=to-target
        return row('全下的取舍','比'+(l.check?'过牌':'只跟')+'多投 '+extra+' 枚。'+
          (to<l.full?'你的余额不够完成最低'+(target?'加注':'下注')+'，只能用全下来提高金额。':
          '现在就要用完手里的筹码。如果对手跟进，你无法再根据后面的动作调整。'))
      }
      if(!v.street&&target<=bb){
        const big=v.seats[v.big],due=to-big.bet
        const explain=v.big!==v.id&&big.stack>=due&&big.bet===target?
          '只跟且没人再加，大盲能免费过牌。加到 '+to+'，大盲要补 '+due+' 才能继续。':
          '如果'+(l.check?'过牌':'只跟')+'，已跟齐的对手不用再补。加到 '+to+'，跟齐就要再补 '+(to-target)+'。'
        return row('为什么提高金额',explain+'比最低额 '+l.min+' 多 '+(to-l.min)+' 枚，给弱牌一点压力。')
      }
      const base=pot+l.call,extra=to-target
      const offer=l.check?(v.street===3?'过牌可能直接摊牌，失去让弱牌再跟一次的机会。':
        '若只过牌，想凑顺子或同花的人就可能免费看下一张。'):'只跟能控制投入，主动加注有机会从稍弱的牌多赢一些。'
      return row('为什么'+wager+' '+to,(target?'跟齐后底池是 '+base+'，再加 '+extra+'，':'底池 '+base+'，下注 '+to+'，')+
        '约占 '+percent(extra/base)+'。'+offer)
    }
    if(!l.canRaise){
      const why=stack===l.call?'跟注就要把余下的 '+stack+' 枚全投进去。':
        v.seats.every((p,i)=>i===v.id||p.fold||!p.stack)?'其他在局的人都已全下，没人能再跟你的加注。':
        '对手这次全下没加够，规则还不允许你再次加注。'
      return row('还可以怎么选',why+(action==='fold'?'弃牌保留 '+stack+' 枚，避免再承担风险。':'如果弃牌，就放弃了争夺底池的机会。'))
    }
    if(action==='fold'){
      return row('为什么不追',(v.paid?'已投的 '+v.paid+' 枚已经在池里了。':'')+
        '跟注还要补 '+l.call+'，加注至少再投 '+(l.min-bet)+'。弃牌能保留 '+stack+' 枚，约 '+Math.round(10*stack/bb)/10+' 个大盲。')
    }
    if(unbeatable)return row(l.check?'为什么不下注':'为什么不再加','对手如果弃牌就不会再投入。'+
      (H.evaluate(v.board).value===H.evaluate([...v.cards,...v.board]).value?
        '如果都跟，大家会平分底池，再加也很难多赢。':'只需留到摊牌，就能分到自己有份的底池。'))
    if(l.check)return row('为什么不主动投','若想'+(target?'加注':'下注')+'，至少还要投 '+(l.min-bet)+' 枚。'+
      (v.street?'先过牌能控制底池大小，代价是对手也能选择不再投入。':'起手还没有足够优势让我主动把底池做大。'))
    const extra=l.min-target
    return row('为什么不再加',(l.min===l.max?'要加只能全下到 ':'再加最低要到 ')+l.min+'，比只跟多投 '+extra+' 枚。'+
      (v.street?'再加可能只留下更强的对手，先跟能控制风险。':'对方已经主动加注，先跟可以控制翻牌前的投入。'))
  }

  function boardRisk(board,h){
    const suits={s:'黑桃',h:'红桃',d:'方块',c:'梅花'}
    for(const [suit,name] of Object.entries(suits)){
      const n=board.filter(c=>c[1]===suit).length
      if(h.type<5&&n>=3)return '桌上已有 '+n+' 张'+name+'，留意对手可能已有同花。'
      if(h.type<5&&n===2)return '若再来一张'+name+'，要防对手凑成同花。'
    }
    const pair=board.find(c=>board.filter(k=>k[0]===c[0]).length===2)
    if(pair&&h.type<3)return '公共牌已有一对 '+H.label(H.rank(pair))+'，留意对手可能已有三条。'
    return '对手也能用这张公共牌，成牌不保证获胜。'
  }
  function outlook(v,{move:[action,to],evidence},threat){
    const {need,raised,drawing,share}=evidence
    const {legal:l,stack,street,cards,board}=v
    const all=action==='raise'?to===l.max:l.call===stack
    if(street===3){
      if(!threat)return row('摊牌怎么看','用所有未知牌逐对检查，没有任何两张能击败你。'+
        (H.evaluate(board).value===H.evaluate([...board,...cards]).value?'公共牌本身已是最强组合，留到摊牌的人会平分。':'除非对手能组成同样强的五张牌，否则你能独赢。'))
      const h=threat.hand
      const hand=h.type===6?'三张 '+H.label(h.key[0])+' 带一对 '+H.label(h.key[1]):h.type===2?'两对 '+H.describe(h):H.describe(h)
      return row('河牌要防什么','已经没有下一张公共牌。假如对手拿着 '+threat.cards.map(face).join('、')+'，'+
        '就能靠 '+hand+' 赢你。这只是举例。')
    }
    if(action==='fold'){
      if(need)return row('这手的风险','考虑'+(raised?'你已投过又遇到加注':'对手的下注力度')+'，我会给跟注留些余量。'+
        (need<1?'我希望模拟份额至少约 '+percent(need)+'，目前约 '+percent(share)+'。':'这次要承担的风险太大。'))
      if(street)return row('这手的风险','对手的下注可能代表更强的牌。模拟按随机手牌估算，我会给跟注留些余量，避免为追牌付得太多。')
      const [hi,lo]=cards.map(H.rank).sort((a,b)=>b-a)
      if(hi===14&&lo===13)return row('这手的风险','A 和 K 还没配成对子。面对很大的加注，若对手已经有一对，就需要翻牌帮忙。')
      return row('这手的风险',hi===lo?'一对 '+H.label(hi)+' 碰到更大的对子会落后。想在翻牌凑成三条，只剩两张 '+H.label(hi)+' 能帮忙。':
        '翻牌即使配上 '+H.label(hi)+'，也可能被同样一对 '+H.label(hi)+' 配更大的单牌压过。现在放弃，不用等到翻牌后再做更贵的选择。')
    }
    if(all)return row('全下以后','这手不再需要你下注。之后即使其他人继续加注，你也只争夺自己投入能覆盖的部分。')
    if(!street){
      const [hi,lo]=cards.map(H.rank).sort((a,b)=>b-a)
      const above=hi>=11?Array.from({length:14-hi},(_,i)=>H.label(i+1+hi)).join('、'):'更大的点数'
      if(hi===lo&&hi<14)return row('翻牌留意什么','你有一对 '+H.label(hi)+'。翻牌若出现 '+above+'，对手只要配上它就可能反超。碰到大额下注，先重新算跟注代价。')
      if(hi===lo)return row('翻牌留意什么','一对 A 也可能输给两对、三条或更强的牌。翻牌若有三张同花色，留意对手是否突然加大下注。')
      return row('翻牌留意什么','留意能否配上 '+H.label(hi)+' 或 '+H.label(lo)+'，以及有没有机会凑顺子或同花。若翻牌完全没帮上忙，遇到大注别勉强追。')
    }
    const known=[...cards,...board],h=H.evaluate(known)
    const pool=H.DECK.filter(c=>!known.includes(c))
    const wanted=drawing==='同花'?5:drawing==='顺子'?4:null
    const draw=wanted&&h.type<4
    const future=pool.map(c=>H.evaluate([...known,c]))
    const hits=future.filter(f=>draw?f.type===wanted||f.type>=8:f.type>h.type)
    const count=hits.length
    const next=street===1?'转牌':'河牌'
    if(!count)return row(next+'留意什么','当前牌型已经很强。下一张牌若让公共牌本身也变强，对手也能利用它。有人再加注时要重新判断。')
    const names=[...new Set(hits.map(f=>f.name))]
    const result=draw?'凑成'+drawing:names.length<=2?'升到'+names.join('或'):'升到更高牌型'
    return row(next+'的机会',pool.length+' 张未知牌中，有 '+count+' 张能让你'+result+
      '，约占 '+percent(count/pool.length)+'。'+boardRisk(board,h))
  }

  function analysis(v,advice,actions,odds){
    const {evidence}=advice
    const threat=v.street===3?AI.riverThreat(v):null
    const unbeatable=v.street===3&&!threat
    return [position(v,actions,evidence.behind),priceAnalysis(v,odds,unbeatable),
      alternatives(v,advice,unbeatable),outlook(v,advice,threat)]
  }
  // 策略里的 call 包含过牌，raise 的金额是本轮目标。显示时拆开本次投入和本轮总额。
  function demonstrate(v,level,context={}){
    const odds=context.odds??AI.odds(v)
    const advice=AI.suggest(v,level,odds)
    if(!advice)return null
    const {move:[move,to],reasons}=advice
    const cost=move==='fold'?0:move==='raise'?to-v.bet:v.legal.call
    const label=move==='fold'?'弃牌':move==='raise'?(v.target?'加注至 ':'下注 ')+to:
      cost?'跟注 '+cost:'过牌'
    let detail
    if(move==='fold')detail=v.paid?'已投 '+v.paid+' 枚不退，保留 '+v.stack+' 枚。':'放弃这手，保留 '+v.stack+' 枚。'
    else if(!cost)detail='不用补筹码，继续留在牌局里。'
    else if(move==='raise'&&v.target){
      const split=v.legal.call?'先跟 '+v.legal.call+'，再加 '+(to-v.target):'已投 '+v.bet+'，再加 '+cost
      detail=split+'。这次投 '+cost+' 枚。'
    }else if(v.bet)detail='本轮已投 '+v.bet+'，再投 '+cost+'，共 '+(v.bet+cost)+' 枚。'
    else detail='这次投 '+cost+' 枚，手里还剩 '+(v.stack-cost)+' 枚。'
    if(cost&&cost===v.stack)detail='全下 All-in · '+detail
    return {label,detail,reasons,analysis:analysis(v,advice,context.actions,odds)}
  }
  // 只从当下的玩家视角投影。百分比复用面板上那一次模拟，不再抽牌。
  function snapshot(v,estimate){
    if(v.id!==0||!v.legal)throw Error('请在自己行动时提问')
    const {cards,board,button,target,legal}=v
    return {
      cards:cards.slice(),board:board.slice(),button,target,
      seats:v.seats.map(({bet,paid,stack,fold})=>({bet,paid,stack,fold})),
      minRaiseTo:legal.canRaise?legal.min:null,sharePercent:Math.round(100*estimate)
    }
  }

  function explain(v){
    const {check,call,due}=v.legal
    if(check)return (v.bet?'你已投 '+v.bet+' 枚，没人再加注。':'本轮还没人下注。')+'你不需要补筹码，过牌就能留在局中。'
    const price=AI.price(v)
    const cost=call<due?'你只剩 '+call+' 枚，全下也只能争夺自己投入覆盖的部分。':
      v.bet?'本轮要跟到 '+v.target+' 枚，减去已投的 '+v.bet+' 枚，还差 '+call+' 枚。':
      '这次跟注要补 '+call+' 枚，跟注后可争夺 '+price.contest+' 枚。'
    return cost+'只算这次投入，回本门槛是 '+call+' ÷ '+price.contest+' ≈ '+Math.round(100*price.ratio)+'%。'
  }

  // 同一决策收起再打开沿用回答。行动、跳过或重开后，迟到的结果作废。
  function session(enabled,update){
    let current={}
    function reset(){
      current.controller?.abort()
      current={}
    }
    async function ask(v,estimate){
      if(current.controller||(current.answer&&!current.error)||!v.legal||v.id!==0)return
      if(!enabled){
        current.answer=explain(v)
        return update()
      }
      const controller=new AbortController()
      const turn={controller}
      current=turn
      update()
      const timer=setTimeout(()=>controller.abort(),10000)
      try{
        const res=await fetch('/api/coach',{
          method:'POST',mode:'same-origin',redirect:'error',signal:controller.signal,
          headers:{'Content-Type':'application/json'},body:JSON.stringify(snapshot(v,estimate))
        })
        if(!res.ok){
          if(res.status===504)controller.abort()
          throw Error()
        }
        const {answer}=await res.json()
        if(typeof answer!=='string'||!answer.trim()||answer.length>600)throw Error()
        turn.answer=answer
      }catch{
        turn.error=controller.signal.aborted?'模型回答超时':'模型暂时不可用'
        turn.answer=explain(v)
      }finally{
        clearTimeout(timer)
        delete turn.controller
        if(turn===current)update()
      }
    }
    return {ask,reset,get state(){return current}}
  }
  return {snapshot,explain,demonstrate,session}
})(typeof module==='undefined'?LocalPoker:require('./strategy.js'),
   typeof module==='undefined'?Holdem:require('./holdem.js'))
if(typeof module!=='undefined')module.exports=PokerCoach
