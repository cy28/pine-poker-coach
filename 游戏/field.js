'use strict'
// 面板里的金额只用于比较。只有「试填」能写入下注框，且仍要由玩家确认。
const PokerField=((T,L)=>{
  const pct=T.pct
  const note=text=>'<small>'+text+'</small>'
  function evText(price,percent){
    const result=Number(T.callEV(price,percent/100).toFixed(1))
    return '假设能分到 '+percent+'%，每次跟注平均'+(result>0?'赚 '+result:result<0?'亏 '+(-result):'不赚不亏')+(result?' 枚':'')+'。'
  }
  function calculation({odds:o,v,price}){
    const {exact,count,opponents,won,tied,lost,points,pots,share}=o
    const missing=5-v.board.length
    const method=exact?'河牌已发完，只剩一位对手。未知的 45 张牌里任选两张，45 × 44 ÷ 2 = 990 种。逐一比较，每种可能性相同。':
      '从 52 张里拿掉你的两张牌'+(v.board.length?'和 '+v.board.length+' 张公共牌':'')+'，还剩 '+(45+missing)+' 张未知牌。每次随机给 '+opponents+' 位未弃牌对手各发两张'+
      (missing?'，再补 '+missing+' 张公共牌':'')+'，同一次不发重复牌。这样模拟 '+count+' 次，叫蒙特卡洛模拟。'
    const outcome=(name,n)=>'<div><span>'+name+'</span><b>'+n+'</b><small>'+pct(n/count)+'</small></div>'
    const rounded=x=>Number(x.toFixed(2))
    const splits=o.splits.flatMap((n,k)=>k>=2&&n?[{n,k}]:[])
    const formula=pots.length===1?
      '<p>独赢算 1 份，输算 0 份。'+(tied?'平局按人数分。'+splits.map(({n,k})=>n+' 次由 '+k+' 人分').join('，')+'。':'这次没有平局。')+'</p>'+
      (splits.length?'<div class="odds-math">'+won+' ＋ '+splits.map(({n,k})=>n+' ÷ '+k).join(' ＋ ')+' ≈ '+rounded(points)+' 份</div>':'')+
      '<div class="odds-math">'+rounded(points)+' ÷ '+count+' ≈ <b>'+pct(share)+'</b></div>':
      '<p>上面数的是你和所有人比牌的结果。输掉主池也可能赢边池。各池只和有资格的人比，平分按人数折算。</p>'+
      pots.map((p,i)=>'<div class="odds-math">'+(i?'边池 '+i:'主池')+' · '+p.amount+' 枚 · 对手 '+p.opponents+' 人<br>平均拿到 '+pct(p.share)+'，约 '+rounded(p.amount*p.share)+' 枚</div>').join('')+
      '<p>把各池平均拿到的筹码相加，再除以可争的总额。</p><div class="odds-math">'+rounded(share*price.contest)+' ÷ '+price.contest+' ≈ <b>'+pct(share)+'</b></div>'
    return '<details class="odds-explain"><summary>胜率怎么算的？</summary><p>'+method+
      ' 每人从七张里选最强的五张比大小。</p>'+
      '<div class="odds-record">'+outcome('独赢',won)+outcome('平局',tied)+outcome('输',lost)+'</div>'+formula+
      note('不读取对手底牌，不计后续下注。'+(exact?'所有组合等可能，实际对手会挑牌。':'同一局面复用同一批样本，换一批可能有差异。')+'平分按比例算，忽略零头。')+'</details>'
  }
  function projection(d){
    const {odds:o,price,v,pending}=d
    const {call,ratio,contest}=price
    const {share,exact,count,pots,opponents}=o
    const gap=share-ratio
    const close=Math.abs(gap)<.0005
    const comparison=close?'接近回本线':(gap>0?'高于':'低于')+'回本线约 '+Number(Math.abs(100*gap).toFixed(1))+' 个百分点'
    const matched=v.seats.reduce((sum,p)=>sum+(!p.fold?Math.min(p.stack,Math.max(0,v.target-p.bet)):0),v.pot)
    const caution=!call?'过牌不花筹码。是否下注还要看哪些更弱的牌会跟。':
      !v.street&&v.target<=v.bb&&pending&&matched>contest&&call===v.legal.due&&contest===v.pot+call?
        '只按眼下的底池算。若其他人都跟齐，门槛降到 '+call+' ÷ '+matched+' ≈ '+pct(call/matched)+'。加注还可能让人弃牌。':
      !exact&&Math.abs(gap)<.025?'两个数很接近，抽样误差就可能改变结果。':
      d.move[0]==='fold'&&gap>0?'为什么仍建议弃牌？主动加价的人可能拿着比随机牌更强的牌。':
      pending?'还有 '+pending+' 人要表态。若有人加价，要按新金额再算。':
      '对方会挑牌下注，实际胜率可能更低。'
    const capped=contest<v.pot+call
    return '<section class="equity-box">'+
      '<header><b>'+opponents+' 位对手 · 随机手牌</b><span>'+(exact?'遍历 '+count+' 种':count+' 次模拟')+'</span></header>'+
      '<div class="odds-pair"><div>'+(pots.length>1?'分池权益':'估算胜率')+'<b>'+pct(share)+'</b></div><div>'+(call?'跟注回本线<b>'+pct(ratio):'过牌费用<b>0 枚')+'</b></div></div>'+
      (call?'<div class="odds-meter" aria-hidden="true"><i style="width:'+pct(share)+'"></i><b style="left:'+pct(ratio)+'"></b></div>'+
        '<div class="odds-gap">'+comparison+'</div>':'')+
      '<div class="odds-sub">含平分的平均底池份额 · 独赢 '+pct(o.won/count)+'</div>'+
      (call?'<div class="price-formula"><span>补 <b>'+call+'</b></span><i>÷</i><span>可争 <b>'+contest+'</b></span><i>≈</i><strong>'+pct(ratio)+'</strong></div>':'')+
      '<p>'+(capped?'已扣除你争不到的 '+(v.pot+call-contest)+' 枚。':'')+caution+'</p>'+
      calculation(d)+'</section>'
  }
  function priceBlock({v,price,pending,spr,odds}){
    const {call,contest,ratio}=price
    const pressure=spr==null?'':'<p class="spr">'+(call?'假如你跟注，':'')+'双方较少的剩余筹码约是底池的 <b>'+Number(spr.toFixed(2))+'</b> 倍。这个比值叫 SPR。'+
      (spr<2?'再下一注可能很快打到全下。':'还有继续下注的空间，别只为一对轻易打光筹码。')+'</p>'
    if(!call)return '<section><h3>免费过牌还是主动投？</h3><p>'+
      (pending?'过牌不花筹码。身后还有 '+pending+' 人要表态，有人下注你还可以重新决定。':
        '过牌就能结束本轮，'+(v.street===3?'直接摊牌。':!v.street?'免费看翻牌。':'免费看下一张牌。'))+
      '想主动投，先想清楚是让差牌跟，还是让更好的牌弃掉。</p>'+pressure+'</section>'
    const capped=contest<v.pot+call
    const share=Number((odds.share*100).toFixed(1))
    const detail=capped?'已扣除你赢不到的 '+(v.pot+call-contest)+' 枚。':
      call===v.stack?'你跟注就全下了，后面不用再投。':pending?'身后还有 '+pending+' 人，后面再加价就要重算。':
      v.street===3?'这是最后一次选择。':'这次跟注能结束本轮，之后还可能有人下注。'
    const lab=v.seats.some((p,i)=>i!==v.id&&!p.fold&&!p.stack)||capped?'':
      '<details class="ev-lab"><summary>拖动试算跟注期望值（EV）</summary><p>把弃牌当作 0。假设之后无人再投，平均分得的份额包含平分。金色三角指向回本线。</p>'+
      '<div class="share-track" style="--break-even:'+pct(ratio)+'"><input type="range" class="share-test" min="0" max="100" step="0.1" value="'+share+'" aria-label="假设平均分得底池的百分比"></div>'+
      '<output>'+evText(price,share)+'</output>'+note('期望值 = 份额 × '+contest+' − '+call+'。起点是估算值 '+share+'%，滑动只作假设。')+'</details>'
    return '<section class="price-study"><h3>跟注以后还要花钱吗？</h3>'+
      '<p>只算这次投入，平均要分到约 '+pct(ratio)+' 才回本。'+detail+'</p>'+pressure+lab+'</section>'
  }
  function sizes(d){
    const {v,reference,move}=d
    if(!reference)return []
    const option=(mode,title)=>{
      const {to,cap}=L.potSize(v,mode)
      return {mode,title,to,cap}
    }
    const first={mode:'idea',title:move[0]==='raise'?'示范':'参考',to:reference}
    const half=option('half','半池'),pot=option('pot','满池')
    if(move[0]!=='raise'&&reference===half.to)Object.assign(first,{title:'最低',to:v.legal.min})
    return [first,half,pot].filter((o,i,all)=>all.findIndex(a=>a.to===o.to)===i)
  }
  function comparison(d,selection){
    const {v,reference,move,reason}=d
    if(!reference){
      const why=v.stack<=v.legal.call?'跟注会投完剩余筹码，不能再加。':
        v.seats.every((s,i)=>i===v.id||s.fold||!s.stack)?'其余在局者已经全下，没人能跟你的加注。':'上次有人短筹码全下，加幅不足，你的加注权还没重新打开。'
      return '<section><h3>为什么不能加？</h3><p>'+why+'</p></section>'
    }
    const options=sizes(d)
    const initial=typeof selection==='number'?selection:reference
    const selected=typeof selection==='string'?options.find(a=>a.mode===selection)||
      options.find(a=>a.to===L.potSize(v,selection).to):options.find(a=>a.to===initial)
    const s=T.size(v,selected?.to??initial)
    const buttons=options.map(o=>'<button type="button" data-do="sizeStudy" data-option="'+o.mode+'" aria-pressed="'+(selected===o)+'">'+o.title+'<b>'+o.to+'</b></button>').join('')
    const raise=!!v.target
    const title=raise?'加到多少合适？':'下注多少合适？'
    const prompt=move[0]==='raise'?reason:'这手建议'+d.label+'。下面只比较主动投入的代价。'
    let body='<h3>'+title+'</h3><p>'+prompt+'</p><div class="size-options">'+buttons+'</div>'
    if(!s)return '<section class="size-study">'+body+note('输入本轮总额 '+v.legal.min+' 至 '+v.legal.max+' 后再比较。')+'</section>'
    const {to,cost,extra,base,fraction,reply,foldRate}=s
    const cap=selected?.cap?selected.cap+'。':selected?.mode==='half'&&base%2?'半池取整。':''
    const breakdown=raise?(v.legal.call?'先补 '+v.legal.call+'，':'已跟齐，')+'再加 '+extra+'。'+v.target+' ＋ '+extra+' = '+to+'。':'本轮还没人下注。'
    const risk=foldRate==null?(s.committed?'有人已经全下，不能靠让其他人弃牌直接赢下整个底池。':'没有对手能跟满，超出可匹配的部分会退回。'):
      '假设被跟就输，相对现在放弃，所有对手都弃牌的概率要达到 '+cost+' ÷（'+v.pot+' ＋ '+cost+'）≈ '+pct(foldRate)+' 才回本。这里算的是要求，不是对手实际弃牌率。'
    const answer=reply?'<p>假如只有 '+reply.name+' 跟，对方要补 '+reply.call+' 枚，回本约需分到 '+pct(reply.price)+'。</p>':''
    body+='<div class="size-result"><b>'+T.wager(v,to)+' · 本次投 '+cost+'</b><p>'+breakdown+(raise?'加幅':'下注')+'占'+(v.legal.call?'跟齐后':'当前')+'底池 '+base+' 的 '+pct(fraction)+'。</p>'+
      '<p>'+cap+s.message+'</p>'+answer+'</div>'+
      '<button class="fill-study green" type="button" data-do="fillStudy" data-total="'+to+'">试填'+(to===v.legal.max?'全下 · ':'')+T.wager(v,to)+'　›</button>'+
      note('只填金额，点牌桌上的确认才会投入。')+
      '<details><summary>纯诈唬要多常成功？</summary><p>'+risk+'</p></details>'
    return '<section class="size-study">'+body+'</section>'
  }
  function compareHands(d,tiny){
    if(!d.examples)return ''
    const {weaker,stronger,tied}=d.examples
    const demo=(p,title)=>p?'<div class="hypothesis">'+tiny(p.pair)+'<div><b>'+title+'</b><p>'+p.text+'</p></div></div>':''
    const prompt=!weaker?'没有更弱的组合。若要下注，想想能否让较好的牌弃掉。':
      d.v.legal.call?'对方会拿落后的这手牌也下注吗？如果他只用领先的牌这样打，跟注就要更谨慎。':
      '你下注后，落后的这手牌愿意跟多少？如果只有领先的牌会跟，大注就可能适得其反。'
    return '<section class="rivals"><h3>换两张底牌，谁领先？</h3>'+
      note('对手底牌是假设。只和一人比，公共牌不变。'+(d.v.street<3?'后续发牌仍可能反超。':''))+
      demo(weaker,'你领先')+demo(tied,'一样大')+demo(stronger,'对方领先')+
      '<p>'+(!stronger?weaker?'眼下没有比你更大的组合。想想较弱的牌最多肯跟多少。':'所有组合都平手。':prompt)+'</p></section>'
  }
  function render(d,tiny,selection){
    const {v,topic,label,why,lessonText}=d
    const priceFirst=d.price.call>0&&(v.street||v.target>v.bb)&&d.move[0]!=='raise'
    return '<div class="live-study">'+projection(d)+'<div class="lesson-intro"><div><small>'+topic+'</small>'+tiny(v.cards)+'</div>'+
      '<h3>建议 <strong'+(label.startsWith('全下')?' class="all-target"':'')+'>'+label+'</strong></h3><p>'+d.hand+'</p><p>'+why+'</p></div>'+
      '<section class="lesson-spot"><h3>'+d.prompt+'</h3><p>'+lessonText+'</p></section>'+
      (priceFirst?priceBlock(d)+comparison(d,selection):comparison(d,selection)+priceBlock(d))+
      compareHands(d,tiny)+
      note('只用你的底牌和公开信息。本地策略用随机对手牌估算，实际下注者可能更强。示范没有求解博弈均衡。')+'</div>'
  }
  return {render,comparison,evText,projection}
})(PokerTheory,PokerLesson)
