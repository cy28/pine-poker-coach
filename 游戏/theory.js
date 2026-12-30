'use strict'
// 实战课只接收自己的视角、公开行动和盲注。策略给一个示范，试算不触碰牌局。
const PokerTheory=((H,AI,lesson)=>{
  const pct=x=>Number((100*x).toFixed(1))+'%'
  const decimal=x=>Number(x.toFixed(1))
  const wager=(v,n)=>(v.target?'加到 ':'下注 ')+n
  function size(v,to){
    if(!v?.legal?.canRaise||!Number.isInteger(to)||to<v.legal.min||to>v.legal.max)return null
    const {cost,others}=lesson.wagerInfo(v,to)
    const extra=to-v.target,base=v.pot+v.legal.call
    const committed=v.seats.some((p,i)=>i!==v.id&&!p.fold&&!p.stack)
    const cover=others.filter(p=>!p.short).sort((a,b)=>b.bet-a.bet)
    // 零摊牌价值的简化模型，比较弃牌（或过牌后放弃）与这次投入。
    // 只要有人已全下，或没人能跟满，就不能把全池当作直接可赢的奖励。
    const foldRate=committed||!cover.length?null:cost/(cost+v.pot)
    const rival=cover[0]
    const reply=foldRate===null?null:{name:H.NAMES[rival.id],call:rival.call,
      price:rival.call/(v.pot+cost+rival.call)}
    const message=!cover.length?'没人能跟到这个数。超出所有对手能匹配的部分会退回。':
      to===v.legal.max?'会用完手里所有筹码，先看对方能跟多少。':
      to===v.legal.min?'这是规则允许的最低额。想让更多弱牌跟进，可以比较这个小尺度。':
      !v.street&&v.target<=(v.bb||H.BB)?'这是 '+decimal(to/(v.bb||H.BB))+' 个大盲。'+
        (to>=3.5*(v.bb||H.BB)?'对方更难跟，但被再次加注时，你放弃的代价也更大。':'如果遇到再加注，先重新估计对手会用哪些牌这样打。'):
      extra/base<.4?'小注给对手较便宜的跟注价，较弱的牌也容易留下。':
      extra/base<=.65?'中等尺度。想靠跟注获利，先想出一手更弱却愿意跟的牌。':
      '大注让对手更难跟，也可能只留下强牌。先想好被反加怎么办。'
    return {to,cost,extra,base,fraction:extra/base,foldRate,reply,message,
      unmatched:!cover.length,committed}
  }
  // 只比较一次跟注且此后无人再投入。份额已包括平分，已投部分是沉没成本。
  function callEV(price,share){
    return price.contest*share-price.call
  }
  function texture(board){
    const ranks=[...new Set(board.map(H.rank))].sort((a,b)=>a-b)
    if(ranks.at(-1)===14)ranks.unshift(1)
    const connected=ranks.some((x,i)=>ranks[i+2]-x<=4)
    const suits=Math.max(...board.map(c=>board.filter(k=>k[1]===c[1]).length))
    return {connected,suits,high:Math.max(...ranks)}
  }
  function draw(v){
    if(v.street!==1&&v.street!==2)return null
    const known=[...v.cards,...v.board],hand=H.evaluate(known)
    if(hand.type>=4)return null
    const pool=H.DECK.filter(c=>!known.includes(c))
    const hits=pool.filter(c=>{
      const made=H.evaluate([...known,c])
      if(![4,5,8,9].includes(made.type))return false
      return v.board.length!==4||made.value>H.evaluate([...v.board,c]).value
    })
    return hits.length?{count:hits.length,total:pool.length}:null
  }
  // 在可见牌以外找两张假想底牌，演示最接近的输赢分界。不按组合数推测真实对手。
  function examples(cards,board){
    if(board.length<3)return null
    const hero=H.evaluate([...cards,...board])
    const pool=H.DECK.filter(c=>!cards.includes(c)&&!board.includes(c))
    let lower=null,higher=null,tie=null
    for(let i=0;i<pool.length;i++)for(let j=i+1;j<pool.length;j++){
      const a=pool[i],b=pool[j],rival=H.evaluate([a,b,...board])
      if(rival.value<hero.value){
        if(!lower||lower.rival.value<rival.value)lower={pair:[b,a],rival}
      }else if(rival.value>hero.value){
        if(!higher||higher.rival.value>rival.value)higher={pair:[b,a],rival}
      }else if(!tie)tie={pair:[b,a],rival}
    }
    function compare({pair,rival}){
      const ahead=hero.value>rival.value
      let text
      if(hero.value===rival.value)text='双方最佳五张一样大。'
      else if(hero.type!==rival.type)text='你的'+hero.name+(ahead?'胜过':'输给')+'对方的'+rival.name+'。'
      else{
        const k=hero.key.findIndex((n,i)=>n!==rival.key[i])
        const kicker=k>0&&[1,2,3,7].includes(hero.type)&&!(hero.type===2&&k===1)
        text='同是'+hero.name+'，'+(kicker?'比踢脚牌，':'')+'你的 '+H.label(hero.key[k])+(ahead?' 大于 ':' 小于 ')+H.label(rival.key[k])+'。'
      }
      return {pair:pair.sort((a,b)=>H.rank(b)-H.rank(a)),text}
    }
    return {weaker:lower&&compare(lower),stronger:higher&&compare(higher),
      tied:(!lower||!higher)&&tie?compare(tie):null}
  }
  function lessonSpot(v,actions,pending,opening){
    const {street,board,legal:l,opponents}=v
    const last=actions.filter(a=>a.action.startsWith('加注至')).at(-1)
    if(!street){
      if(opening)return ['位置与起手范围',pending?'身后还有 '+pending+' 人要行动':'你可以结束这轮下注',
        '范围是你愿意用同一种打法玩的那一组牌。'+
        (pending?'身后还有 '+pending+' 人可能抬价，先用更强的起手牌入池。换到后位，前面都弃牌时，可以多考虑同花连张。':
          '你已经交了大盲，能免费过牌。加注前先想想，哪些更差的牌还会跟你。')]
      return ['面对加注看范围',last?H.NAMES[last.id]+' 加到 '+v.target+'，可能拿着什么？':'加注后，先重估对手的牌',
        '先列出两类牌。大对子、A K 可能想让你跟，较弱的同花 A 也可能想让你弃牌。'+
        (pending?'你跟注后还有 '+pending+' 人要表态，价格可能再涨。':'你跟注就能结束本轮，不必再防身后加价。')]
    }
    if(street===3){
      if(l.call)return ['河牌抓诈唬','河牌已发完，数能赢的牌',
        '如果你只能赢诈唬，碰到价值牌必输，单挑时就比较对方诈唬的比例和跟注回本线。'+
        (opponents>1?'这里还有多位对手，即使有人在诈唬，也可能输给另一家。':'想想落空的听牌有多少。你自己拿着的牌会减少对手能组成的组合。')]
      return ['价值下注与两极化','哪手更差的牌愿意跟？',
        '河牌没有下一张牌。中等强度可以过牌摊牌。很强的牌想让稍弱的牌付钱，诈唬则希望更好的牌弃掉。大注常集中在这两端，这叫两极化。']
    }
    const outs=draw(v)
    if(outs)return ['听牌与胜率实现',outs.total+' 张未知牌，'+outs.count+' 张可成顺或花',
      '下一张有 '+outs.count+' ÷ '+outs.total+' ≈ '+pct(outs.count/outs.total)+' 的机会成顺子、同花或同花顺。成牌也可能输。'+
      (street===1?'如果转牌还要付钱，就不能把两次抽牌的机会都算进这次跟注。':'只剩一张河牌。没有成牌时，也要考虑手上已有的摊牌价值。')]
    const {suits,connected,high}=texture(board)
    const wet=suits>=2||connected
    const lead=last?(last.id===0?'你':H.NAMES[last.id])+'翻牌前最后加注。':'翻牌前没人加注。'
    if(street===1&&last&&!wet&&high>=13&&opponents===1)
      return ['范围优势',H.label(high)+' 高牌面，谁更常有顶对？',
        lead+'这种高牌、花色分散的翻牌，翻牌前加注者常有更多强高牌。整组牌整体更强，叫范围优势。小额持续下注能用较低代价施压，仍要考虑对手会怎么跟。']
    if(street===2)return ['转牌与极强牌','这张转牌帮到了谁？',
      '转牌是 '+H.label(H.rank(board[3]))+'。'+(suits>=3?'桌上有至少三张同花色，重新看谁能组成同花。':connected?'公共牌点数接近，重新看哪些顺子能成立。':'回想谁愿意在翻牌圈继续跟注。')+
      '能组成更多最强牌的一方更有理由下大注。只拿一对时，先想想被跟后还能赢谁。']
    return ['牌面与下注尺度',opponents>1?'多人争池，别轻易诈唬':'先看对手有哪些强牌',
      lead+(suits>=3?'桌上已有三张同花色，对方可能已经成花。':connected?'三张牌点数接近，跟注者也可能有顺子或很强的听牌。':suits===2?'两张同花色，听花的对手可能愿意跟注。':'牌面较分散，可以考虑用小注让弱牌留下。')+
      (opponents>1?'诈唬要让每个人都弃牌。':'大注前先想，哪些更弱的牌仍愿意跟。')]
  }
  function study(view,{bb,big,level='strong',pending=0,preflop=[]}={}){
    if(!view?.legal||view.id!==0)return null
    const {id,cards,board,pot,target,bet,paid,stack,street,button,opponents,legal}=view
    const v={id,cards,board,pot,target,bet,paid,stack,street,button,opponents,legal,
      seats:view.seats.map(({bet,paid,fold,stack})=>({bet,paid,fold,stack})),
      bb:view.bb||bb||H.BB,big:view.big??big??(button+2)%6}
    const odds=AI.odds(v)
    if(!odds)return null
    const {move,reasons}=AI.suggest(v,level,odds),[kind,to]=move
    const l=v.legal,price=AI.price(v)
    const opening=!v.street&&v.target<=v.bb
    const label=kind==='fold'?'弃牌':kind==='raise'?wager(v,to):l.check?'过牌':'跟注 '+l.call
    const all=kind==='raise'?to===l.max:kind==='call'&&l.call===v.stack
    const other=v.seats.filter((p,i)=>i!==v.id&&!p.fold)
    // SPR 是双方剩余有效筹码除以底池。多人局各家不同，不能只取最短的一家。
    const spr=v.street&&v.street<3&&other.length===1&&l.call===l.due&&other[0].stack&&v.stack>l.call?
      Math.min(v.stack-l.call,other[0].stack)/price.contest:null
    const [topic,prompt,lessonText]=lessonSpot(v,preflop,pending,opening)
    const tip=(odds.pots.length>1?'权益 ':'胜率 ')+pct(odds.share)+(price.call?' · 回本 '+pct(price.ratio):' · 可免费过牌')
    let reference=null,reason=''
    if(l.canRaise){
      const limpers=v.seats.filter((p,i)=>i!==v.id&&i!==v.big&&!p.fold&&p.bet===v.bb).length
      const example=opening?Math.round((2.5+limpers)*v.bb):lesson.potSize(v,'half').to
      reference=kind==='raise'?to:Math.max(l.min,Math.min(l.max,example))
      if(l.max<l.full)reason=(v.target?'完整加注至少要到 ':'通常最低要下 ')+l.full+'，你最多到 '+l.max+'。只有全下才允许少于这个数。'
      else if(reference===l.max)reason='这个数会用完手里的筹码。'+(v.street?'这次'+(v.target?'加幅':'下注')+'占'+(l.call?'跟齐后':'当前')+'底池的 '+pct((l.max-v.target)/(v.pot+l.call))+'。':'')
      else if(opening)reason='最低加到 '+l.min+'。'+(limpers?'已有 '+limpers+' 人跟入，可以加大一些，减少多人一起看翻牌的机会。':
        '示范比最低额多 '+(reference-l.min)+' 枚，让盲位多付一些，又不必直接押到满池。')
      else if(kind==='raise')reason=(v.target?'最低加到 ':'最低下注 ')+l.min+'。'+
        (v.street===3?'如果更弱的牌只能付小注，继续加大可能少赚。':l.call?'对手已经主动下注，先确认有更差的牌会跟。':'较小的下注更易留下弱牌，大注让对手追牌更贵。')
      else reason='用半池作比较。'+(example===l.min?'若低于最低额，按规则向上调整。':'')+'这手仍优先考虑'+label+'。'
    }
    let why=reasons[1]
    if(opening&&kind==='raise'&&!all)why=l.check?'过牌可以免费看翻牌。主动加注，争取让较弱的起手牌多付一次。':
      '只跟会给大盲免费过牌的机会。这里加到 '+decimal(to/v.bb)+' 个大盲，希望减少一起看翻牌的人数。'
    if(!v.street&&!opening&&kind==='fold'){
      const [hi,lo]=cards.map(H.rank).sort((a,b)=>b-a)
      const danger=hi===lo?'面对更大的对子，翻牌需要帮忙。':hi<=13?
        '即使配到 '+H.label(hi)+'，对方拿 A '+H.label(hi)+' 时也可能靠更大的单牌赢你。':
        '同样配到 A，旁边这张 '+H.label(lo)+' 可能小于对手的另一张。'
      why='再补 '+l.call+' 枚才有机会争池。'+danger
    }
    if(kind==='call'&&l.call&&v.street&&v.street!==3)
      why='先补 '+l.call+' 控制投入。'+(pending?'后面还有 '+pending+' 人能行动，遇到加注要再算一次。':'你能结束这轮下注，再看下一张牌。')+
        (l.canRaise?'加注可能把较弱的牌赶走。':'')
    if(kind==='call'&&l.call===v.stack)why='跟注会投完剩下的 '+l.call+' 枚，只能争自己投入所覆盖的底池。'
    if(kind==='raise'&&v.street===3)why='河牌已经发完。希望用这手牌从仍愿意跟注的较弱成牌中多赢一些。'
    if(kind==='raise'&&v.street&&all&&l.call)
      why='跟齐 '+l.call+' 后只剩 '+(v.stack-l.call)+' 枚。若有较弱的牌愿意再付这部分，可以一起投入。'
    return {v,move,price,reference,reason,topic,prompt,lessonText,tip,spr,why,hand:reasons[0],pending,examples:examples(cards,board),
      label:(all?'全下 · ':'')+label,share:odds.share,odds}
  }
  return {study,size,pct,callEV,wager,examples}
})(typeof module==='undefined'?Holdem:require('./holdem.js'),
   typeof module==='undefined'?LocalPoker:require('./strategy.js'),
   typeof module==='undefined'?PokerLesson:require('./lesson.js'))
if(typeof module!=='undefined')module.exports=PokerTheory
