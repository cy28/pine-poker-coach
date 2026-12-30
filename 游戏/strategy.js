'use strict'
const LocalPoker = ((H)=>{
  // 松紧程度、主动下注倾向、诈唬倾向和下注大小。
  const profiles = [
    null,
    {name:'稳健型',loose:-.05,attack:.34,bluff:.025,size:.47},
    {name:'谨慎型',loose:-.085,attack:.28,bluff:.012,size:.43},
    {name:'进攻型',loose:.03,attack:.64,bluff:.085,size:.68},
    {name:'灵活型',loose:.01,attack:.46,bluff:.065,size:.52},
    {name:'跟注型',loose:.1,attack:.26,bluff:.018,size:.4}
  ]
  function unseen(view){
    const known = new Set([...view.cards,...view.board])
    return H.DECK.filter(c=>!known.has(c))
  }
  function dealUnknown(view,count,rng,visit){
    const pool = unseen(view)
    const missing=5-view.board.length
    for (let t=0;t<count;t++){
      for (let j=0;j<missing+view.opponents*2;j++){
        const n=j+Math.floor(rng()*(pool.length-j))
        ;[pool[j],pool[n]]=[pool[n],pool[j]]
      }
      const board=[...view.board,...pool.slice(0,missing)]
      visit(board,pool,missing)
    }
  }
  function equity(view,count,rng=Math.random){
    let points=0
    dealUnknown(view,count,rng,(board,pool,missing)=>{
      const rank=H.evaluate([...view.cards,...board]).value
      let share=1
      for(let j=0;j<view.opponents;j++){
        const off=missing+2*j
        const other=H.evaluate([pool[off],pool[off+1],...board]).value
        if (other>rank){share=0;break}
        if (other===rank)share++
      }
      if(share)points+=1/share
    })
    return points/count
  }
  // 单独的教学随机数，每次从头计算，查看面板不会改变实际牌序。
  function teachingRandom(){
    let seed=0x5316b
    return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  }
  function estimate(v,count=320){
    return equity(v,count,teachingRandom())
  }
  function price(v) {
    if(!v.legal)return null
    const call=v.legal.call
    const contest=v.seats.reduce((sum,p)=>sum+Math.min(p.paid,v.paid+call),call)
    return {call,contest,ratio:call/contest}
  }
  // 只按眼下能争的筹码计价。仍在行动的对手假设都留到摊牌，
  // 各自最多争到其总筹码覆盖的层，不预加他们将来可能投入的钱。
  function contestLayers(v,call,opponents){
    const cap=v.paid+call
    const ceilings=opponents.map(s=>s.paid+s.stack)
    const ends=[...new Set([cap,...ceilings.filter(n=>n>0&&n<cap)])].sort((a,b)=>a-b)
    const layers=[]
    let from=0
    for(const to of ends){
      const amount=v.seats.reduce((sum,p,i)=>sum+Math.max(0,Math.min(i===v.id?cap:p.paid,to)-from),0)
      const rivals=ceilings.flatMap((n,i)=>n>=to?[i]:[])
      if(amount)layers.push({amount,rivals,points:0})
      from=to
    }
    return layers
  }
  // 独赢率只算击败所有人的次数。可与跟注价格比较的是权益，平局按人数折算，
  // 另有边池时在每层单独比牌。平分按理论份额算，忽略零头筹码的座位顺序。
  function odds(v){
    if(!v?.legal||v.id!==0||v.cards.length!==2)return null
    const {call,contest}=price(v)
    const rivals=v.seats.filter((s,i)=>i!==v.id&&!s.fold)
    if(!rivals.length||!contest)return null
    const layers=contestLayers(v,call,rivals)
    const splits=Array(rivals.length+2).fill(0)
    const results=Array(rivals.length).fill(0)
    let count=0
    function tally(){
      count++
      let tied=1
      for(const r of results){
        if(r>0){tied=0;break}
        if(r===0)tied++
      }
      splits[tied]++
      if(layers.length===1)return
      for(const layer of layers){
        let winners=1
        for(const i of layer.rivals){
          if(results[i]>0){winners=0;break}
          if(results[i]===0)winners++
        }
        if(winners)layer.points+=1/winners
      }
    }
    const exact=v.board.length===5&&rivals.length===1
    if(exact){
      const left=unseen(v),me=H.evaluate([...v.cards,...v.board]).value
      for(let i=1;i<left.length;i++)for(let j=0;j<i;j++){
        results[0]=H.evaluate([left[i],left[j],...v.board]).value-me
        tally()
      }
    }else{
      dealUnknown({cards:v.cards,board:v.board,opponents:rivals.length},2000,teachingRandom(),(board,pool,start)=>{
        const me=H.evaluate([...v.cards,...board]).value
        for(let i=0;i<rivals.length;i++){
          const j=start+2*i
          results[i]=H.evaluate([pool[j],pool[j+1],...board]).value-me
          if(results[i]>0&&layers.length===1)break
        }
        tally()
      })
    }
    const lost=splits[0],won=splits[1],tied=count-won-lost
    const points=splits.reduce((sum,n,k)=>k?sum+n/k:sum,0)
    if(layers.length===1)layers[0].points=points
    const pots=layers.map(p=>({amount:p.amount,opponents:p.rivals.length,share:p.points/count}))
    const share=pots.length===1?points/count:pots.reduce((n,p)=>n+p.amount*p.share,0)/contest
    return {exact,count,won,tied,lost,splits,points,share,pots,opponents:rivals.length}
  }
  // 河牌准备弃牌时，排除自己至少能平分的情况。只枚举未知牌，不读取实际发牌。
  function riverThreat(v){
    const pool=unseen(v), best=H.evaluate([...v.cards,...v.board]).value
    for(let i=0;i<pool.length;i++)for(let j=0;j<i;j++){
      const other=H.evaluate([pool[i],pool[j],...v.board])
      if(other.value>best)return {cards:[pool[i],pool[j]],hand:other}
    }
    return null
  }
  const canLoseOnRiver=v=>!!riverThreat(v)
  function standard(v,rng,simulate){
    const profile=profiles[v.id]||profiles[1],l=v.legal
    const eq=simulate(v,54,rng)
    const players=v.opponents+1
    const confidence=eq*players
    const opening=v.street===0&&v.target<=(v.bb||H.BB)
    // 尚无人加注时，模拟假设所有在局者看翻牌，用同人数的均分比例作入池基准。
    // 小盲补差更便宜时取实际代价。松紧偏移按单挑标定，多人局按人数缩小。
    const ratio=price(v).ratio
    const cost=opening?Math.min(ratio,1/players):ratio
    const loose=opening?profile.loose*2/players:profile.loose
    const risk=l.call/(v.stack||1)
    const caution=risk*.14+(v.target>v.pot/3 ? .04 : 0)
    const strong=confidence>(v.street===0?1.36:1.62)&&eq>cost+.07
    const bluff= !l.call && rng()<profile.bluff/(1+.2*v.opponents)
    if (l.canRaise && ((strong && rng()<profile.attack && risk<.52) || bluff)){
      const size=Math.round((v.pot+l.call)*profile.size/5)*5
      const target=opening?3*(v.bb||H.BB):v.target+size
      return ['raise', Math.min(l.max,Math.max(l.min,target))]
    }
    if(l.call && eq+loose+(rng()-.5)*.09<cost+caution){
      if(!v.street&&multiway(v,profile))return ['call']
      if(v.street!==3||canLoseOnRiver(v))return ['fold']
    }
    return ['call']
  }
  // 加强档只接收座位自己的公开视角。位置按本手庄位计算，跳过身后已弃牌和全下者。
  function behind(v,pre){
    const last=pre?(v.big??(v.button+2)%6):v.button
    let n=0
    for(let i=v.id;i!==last;){
      i=(i+1)%6
      const p=v.seats[i]
      if(!p.fold&&p.stack)n++
    }
    return n
  }
  function raiseTo(v,total){
    return ['raise',Math.min(v.legal.max,Math.max(v.legal.min,Math.round(total)))]
  }
  // 小额多人底池优先跟进同花、相连和两张高牌。只用已公开的投入计算优惠。
  function multiway(v,p){
    const bb=v.bb||H.BB,l=v.legal,opening=v.target<=bb
    // 不追大注、反加或超出剩余筹码 14% 的跟注，不改变单挑策略。
    if(v.street||v.opponents<2||!l.call||v.target>3.6*bb||l.call>.14*v.stack||
       (!opening&&l.full-v.target<v.target-bb))return false
    const [hi,lo]=v.cards.map(H.rank).sort((a,b)=>b-a)
    if(hi===lo)return true
    const suited=v.cards[0][1]===v.cards[1][1],connected=hi-lo<=2||hi===14&&lo<=5
    const weakKicker=!suited&&hi-lo>5&&lo<=7
    const score=(hi+lo)*2.5+(suited?11:0)+(hi===14?5:0)+(connected?7:0)-(weakKicker?5:0)
    // 第一份是大盲或加注人。已有别家跟到目标时，同样的投入可争更大的池。
    const calls=v.seats.filter((s,i)=>i!==v.id&&!s.fold&&s.bet===v.target).length-1
    const discount=(calls>0?5:0)+(calls>1?3:0)+(v.bet?4:0)
    const cost=opening?43:50+Math.max(0,v.target/bb-2)*2
    return score+discount+p.loose*65>=cost+Math.max(0,behind(v,true)-2)*1.5
  }

  // 起手牌分数只用来划分决策范围，不当作胜率。后位可以放宽，面对反加则收紧。
  function preflop(v,p,rng){
    const bb=v.bb||H.BB
    const l=v.legal,[hi,lo]=v.cards.map(H.rank).sort((a,b)=>b-a)
    const suited=v.cards[0][1]===v.cards[1][1],gap=hi-lo
    const pair=!gap,ace=hi===14
    const score=pair?70+(hi-2)*2.35:
      15+hi*3+lo*2.4+(suited?5:0)+(ace?5:0)+(gap<=2?2:0)+(suited&&gap===1?Math.max(0,12-hi)*3:0)
    const premium=pair&&hi>=12||ace&&lo===13
    const left=behind(v,true)
    const callers=v.seats.filter((s,i)=>i!==v.id&&!s.fold&&s.bet===v.target).length
    const loose=p.loose*55
    const attack=p.attack*.83+.21
    if(v.target<=bb){
      const cutoff=76-loose-(p.attack-.4)*7-Math.max(0,4-left)*2.5-(v.bet?3:0)
      const speculative=suited&&(ace||gap<=2)&&hi>=6
      const play=score>=cutoff||pair||(speculative&&(left<=3||callers>=3))
      if(!play)return [l.check||multiway(v,p)?'call':'fold']
      // 已有人平跟时，非顶级牌少做大额隔离加注，留出多人看翻牌的机会。
      const aggression=v.opponents<2?attack:attack*(callers>=2?.59:.88)
      if(l.canRaise&&(premium||score>cutoff+2&&rng()<aggression+(score-78)*.014)){
        const extra=Math.min(1,Math.max(0,callers-1)*.4)+(v.bet?0.5:0)
        return raiseTo(v,bb*(2.1+p.size+extra))
      }
      return ['call']
    }
    const odds=price(v).ratio,depth=l.call/v.stack
    const big=v.target>=bb*10||depth>.34
    const strongPair=pair&&hi>=11
    const goodAce=ace&&lo>=12
    if(big){
      if(l.canRaise&&pair&&hi>=13)return raiseTo(v,v.target+v.pot+l.call)
      if(premium||strongPair&&v.opponents<=2)return ['call']
      const value=pair?(.29+hi*.02):goodAce?.49:score>82?.4:.25
      return [value+p.loose*.28>odds+.08+.06*(v.opponents-1)+depth*.08?'call':'fold']
    }
    if(l.canRaise&&(premium||((strongPair||goodAce)&&rng()<attack*.79))){
      const scale=left===0?.74:.95
      return raiseTo(v,v.target+scale*(v.pot+l.call))
    }
    const cheap=odds<.23||l.call<=bb
    const cutoff=81-loose*.55+Math.max(0,v.target/bb-3)*1.2-(cheap?6:0)-(v.bet?2:0)
    const implied=depth<.067&&(pair||suited&&(ace||gap===1&&hi>=7))
    return [score>=cutoff||implied||odds<.12||multiway(v,p)?'call':'fold']
  }
  function draw(v){
    if(v.street===3)return false
    const cards=[...v.board,...v.cards]
    if(v.cards.some(c=>cards.filter(k=>c[1]===k[1]).length===4))return '同花'
    const r=new Set(cards.map(H.rank))
    for(let i=2;i<=10;i++){
      if([0,1,2,3].every(k=>r.has(i+k))&&v.cards.some(c=>H.rank(c)>=i&&H.rank(c)<=i+3))return '顺子'
    }
    return false
  }
  function choose(v,rng=Math.random,level='strong'){
    return decide(v,rng,level,equity)
  }
  function decide(v,rng,level,simulate,evidence){
    if(level==='standard')return standard(v,rng,simulate)
    const p=profiles[v.id]||profiles[1],l=v.legal
    if(!v.street)return preflop(v,p,rng)
    const hand=H.evaluate([...v.board,...v.cards]),river=v.street===3
    const tiedBoard=river&&hand.value===H.evaluate(v.board).value
    const late=behind(v,false)===0,heads=v.opponents===1
    const ratio=price(v).ratio,pressure=l.call/Math.max(v.bb||H.BB,v.pot-l.call)
    const equityNow=simulate(v,l.call?(river?220:164):112,rng)
    const drawing=draw(v)
    // 随机底牌模拟会高估面对下注时的胜算。用公开的加注幅度、跟注代价与人数修正。
    const raised=v.bet>0&&l.call>0
    const margin=.035+.095*Math.min(1.6,pressure)+(raised?.095:0)+
      (river?.05:0)+.027*Math.min(3,v.opponents-1)+.105*l.call/v.stack
    const need=ratio+margin-p.loose*.45-(drawing?.055:0)
    if(evidence&&l.call)Object.assign(evidence,{need,raised})
    if(l.call&&equityNow<need&&(!river||canLoseOnRiver(v)))return ['fold']
    if(!l.canRaise||tiedBoard)return ['call']
    const edge=equityNow*(1+v.opponents)
    const strong=equityNow>(heads?.69:.50)&&edge>1.35
    const value=l.call?equityNow>Math.max(heads?.84:.71,need+.18)&&
      (hand.type>=2||!river&&equityNow>.89):strong||late&&heads&&equityNow>.60
    const rate=.52+p.attack*.63+(late?.045:0)-(l.call?.15:0)
    // 诈唬主要发生在少人、后位或仍有改善机会时。全下的对手无法被迫弃牌。
    const bluff=!l.call&&!strong&&v.opponents<=2&&v.seats.every(s=>s.fold||s.stack)&&
      rng()<p.bluff*(drawing?5:late?2.5:.55)*(heads?1:.55)
    if((value&&rng()<Math.min(.985,rate))||bluff){
      const share=p.size+(equityNow>.82?.22:0)+(l.call?.12:0)+(rng()-.5)*.21
      return raiseTo(v,v.target+Math.max(.32,share)*(v.pot+l.call))
    }
    return ['call']
  }
  function startingHand(cards){
    const [hi,lo]=cards.map(H.rank).sort((a,b)=>b-a),a=H.label(hi),b=H.label(lo)
    if(hi===lo)return '一对 '+a+(hi>=10?' 是大对子，起手就领先多数牌。':' 已经成牌，但翻牌可能出现更大的点数。')
    const suited=cards[0][1]===cards[1][1],both=a+' 和 '+b
    if(lo>=10)return both+' 都是大牌，'+(suited?'同花色还多了凑同花的机会。':'翻牌有机会配成大对子。')
    const close=hi-lo<=4||hi===14&&lo<=5
    if(suited)return both+' 同花色，'+(close?'两张牌既能一起凑顺子，也能凑同花。':'能一起凑同花，但不能一起凑顺子。')
    if(hi>=12)return a+' 配 '+b+' 不同花色，同样配到 '+a+' 时小牌可能吃亏。'
    return both+' 不同花色，'+(close?'能一起凑顺子，但还缺三张牌。':'也无法一起凑成顺子。')
  }
  function handReason(v){
    if(!v.street)return startingHand(v.cards)
    const h=H.evaluate([...v.board,...v.cards])
    const made=h.type===9?h.name:([2,6].includes(h.type)?h.name+' ':'')+H.describe(h)
    if(v.street===3&&h.value===H.evaluate(v.board).value)
      return '公共牌已经组成'+made+'，底牌没能让牌变大。'
    const drawing=draw(v)
    if(drawing&&h.type<4)return '目前是'+made+'，还差一张就能凑成'+drawing+'。'
    return '目前是'+made+'，'+(v.opponents===1?'只剩 1 位对手。':'还有 '+v.opponents+' 位对手在争底池。')
  }
  function actionReason(v,[move,to],share){
    const l=v.legal,pre=!v.street,opening=pre&&v.target<=v.bb
    const left=behind(v,pre),all=l.call===v.stack
    if(move==='raise'){
      if(to===l.max)return '我愿意用这手强牌主动全下，让对手决定是否跟进。'
      if(opening)return '加到约 '+Math.round(10*to/v.bb)/10+' 个大盲，让对手多付筹码看翻牌。'
      if(v.target)return '这手牌有优势，跟上再加 '+(to-v.target)+' 枚，争取让稍弱的牌跟注。'
      return '模拟中占优，下注约底池的 '+Math.round(100*to/v.pot)+'%，希望稍弱的牌也会跟。'
    }
    if(move==='fold'){
      if(all)return '跟注要押上剩下的 '+l.call+' 枚，这手牌不值得冒险。'
      if(opening&&left)return '身后还有 '+left+' 人能行动，补 '+l.call+' 枚也未必能看翻牌。'
      if(v.bet)return '本轮已投 '+v.bet+' 枚，还得再补 '+l.call+' 枚，这手牌不值得追。'
      if(!pre)return share<price(v).ratio?'跟注要分到约 '+Math.round(price(v).ratio*100)+'% 才回本，模拟只分到约 '+Math.round(share*100)+'%。':
        '敢下注的对手可能比随机手牌更强，不冒险跟 '+l.call+' 枚。'
      return '面对 '+v.opponents+' 位对手，这手牌不值得再投 '+l.call+' 枚。'
    }
    if(v.street===3&&!canLoseOnRiver(v))return '没有更大的牌能赢我，留到摊牌至少能平分。'
    if(l.check){
      if(pre)return '大盲已经付过，没人加注，过牌就能免费看翻牌。'
      if(left)return '不用补筹码，先过牌看看身后 '+left+' 人怎么打。'
      return '我最后行动，过牌就能'+(v.street===3?'直接摊牌比大小。':'不花筹码看下一张牌。')
    }
    if(all)return '用剩下 '+l.call+' 枚能争 '+price(v).contest+' 枚，我愿意全下跟注。'
    if(opening)return '补 '+l.call+' 枚就能跟到大盲，先控制投入，争取看翻牌。'
    if(pre)return '这手牌值得补 '+l.call+' 枚，跟注可以避免主动抬高代价。'
    return '跟注回本约需分到 '+Math.round(price(v).ratio*100)+'%，模拟能分到约 '+Math.round(share*100)+'%，值得跟。'
  }
  function suggest(v,level='strong',projection){
    if(!v?.legal||v.id!==0||!v.bb)return null
    // 0 号位沿用稳健型。固定选择常规打法，避免偶发诈唬。标准档主动率为 34%，
    // 取 1/4 分位，让强牌仍能示范下注。加强档取中点，也保留默认下注尺度。
    const evidence={behind:behind(v,!v.street),drawing:v.street?draw(v):false}
    const move=decide(v,()=>level==='standard'?.25:.5,level,()=>evidence.share=(projection??odds(v)).share,evidence)
    return {move,reasons:[handReason(v),actionReason(v,move,evidence.share)],evidence}
  }
  return {profiles,equity,estimate,price,odds,choose,suggest,riverThreat}
})(typeof module==='undefined'?Holdem:require('./holdem.js'))
if(typeof module!=='undefined')module.exports=LocalPoker
