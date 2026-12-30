'use strict'
;(() => {
  const H=Holdem, AI=LocalPoker, tips=PokerFeedback, fx=PokerEffects, $=id=>document.getElementById(id)
  const ico=id=>'<svg aria-hidden="true"><use href="#'+id+'"/></svg>'
  const sign=n=>(n>0?'+':'')+n
  const suit={s:'♠',h:'♥',d:'♦',c:'♣'}
  const face=c=>(c[0]==='T'?'10':c[0])+suit[c[1]]
  const red=c=>'dh'.includes(c[1])?' red':''
  const card=(c,lit=false)=>'<div role="img" aria-label="'+face(c)+(lit?'，组成当前牌型':'')+'" class="card'+red(c)+(lit?' made':'')+'">'+(c[0]==='T'?'10':c[0])+'<span>'+suit[c[1]]+'</span></div>'
  const miniCard=c=>'<i class="'+red(c)+'">'+face(c)+'</i>'
  const tiny=(cs,sources)=>sources?fiveCards(sources,'sample'):'<div class="sample">'+cs.map(miniCard).join('')+'</div>'
  const btn=(op,name,cls='',attr='')=>'<button type="button" data-do="'+op+'" class="'+cls+'" '+attr+'>'+name+'</button>'
  const guide=[
    ['As Ks Qs Js Ts','同花色的 10、J、Q、K、A。'],
    ['9h 8h 7h 6h 5h','同花色且点数连续的五张牌。'],
    ['Ac Ah Ad As 5d','四张同点数的牌，外加一张。'],
    ['Th Tc Ts 3d 3h','三条带一对，先比三条。'],
    ['Ad Jd 8d 4d 2d','五张同花色的牌，按点数从大到小比较。'],
    ['5c 4s 3s 2d Ah','连续五张。A 能接在 2 前或 K 后。'],
    ['9c 9d 9h Qh 2s','三张点数相同的牌。'],
    ['As Ad Kc Kh 7s','两组对子。先比大对，再比小对，最后比第五张。'],
    ['Jc Js Ah 8s 5c','一组对子，再比剩下的三张单牌。'],
    ['Ah Tc 9d 6d 3c','以上都没组成时，依次比较最大单牌。']
  ]
  const defaults={sound:true,voices:'all',amounts:'normal',volume:55,speed:3000,manual:false,hints:true,motion:true,showPicks:true,talk:true,people:true,camera:true,cameraReduced:false,strength:'strong'}
  const pref={...defaults}
  try {Object.assign(pref,JSON.parse(localStorage.getItem('pine-holdem-prefs')||'{}'))} catch {}
  if(!Number.isInteger(pref.volume)||pref.volume<1||pref.volume>100)pref.volume=defaults.volume
  // 沿用旧设置的快、标准、慢三档，按新版的动作间隔展示。
  if([1100,2400].includes(pref.speed))pref.speed=5000
  if(![5000,3000,240].includes(pref.speed))pref.speed=defaults.speed
  if(!['all','others','off'].includes(pref.voices))pref.voices='all'
  if(!['normal','always','off'].includes(pref.amounts))pref.amounts='normal'
  pref.manual=pref.manual===true
  if(pref.strength!=='standard')pref.strength='strong'
  const replay=PokerReplay, library=replay.library()
  let game=null,opening=null,timer,tipTimer,fast=false,dialog='',previous='',lastFocused=null
  let distributing=null,stopSelection=null,single=false
  let review=null,archived=null,lesson=null,boardFlight=null,reading=null
  const watching=()=>review&&!review.practice
  let lastAction=null,raiseContext=null,coaching=false
  let estimate=0,exampleKey='',exampleAdvice=null
  let fieldKey='',fieldData=null,learning=false
  const modelEnabled=location.protocol!=='file:'&&document.documentElement.hasAttribute('data-model-coach')
  const followup=PokerCoach.session(modelEnabled,()=>showAnswer(true))
  const mode=location.protocol==='file:'?'':document.documentElement.dataset.opponent
  const opponents=PokerOpponents.session(mode,{remaining:mode?Number(document.documentElement.dataset.callsLeft):null})
  const notes=new Map(),spoken=new Set(),alerts=new Set()
  const desktop=matchMedia('(min-width: 960px) and (min-height: 510px)')
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  const motion=()=>pref.motion&&!reduced.matches
  // 减弱动效时默认固定镜头。只在用户明确勾选后单独启用，两个模式分别记忆。
  const cameraKey=()=>motion()?'camera':'cameraReduced'
  const cameraHint=()=>motion()?'对手连续行动时，镜头平滑移到下一位。轮到你或本手结束时回到全桌。快进保持全景。':
    '已减弱动效。勾选后只开行动镜头，其他动效仍减弱。快进时保持全景。'
  const reactions=PokerReactions.create(document.querySelector(".scene"),PokerGestures,PokerArmArt,PokerFaces)
  const camera=PokerCamera.create($('stage'))
  PokerDealer.mount($('dealer'))
  const audio=fx.soundTable(),level=()=>pref.sound?pref.volume:0
  const speech=PokerSpeech.create(audio)
  let sampleSeat=1
  function stopVoice(){
    speech.stop()
    reactions.silence()
  }
  function announce(id,decision,skipping){
    if(!decision||watching()||document.hidden||!level()||pref.voices==='off'||!id&&pref.voices==='others')return
    const withAmount=pref.amounts==='always'||pref.amounts==='normal'&&!skipping
    const voice=speech.say(id,decision,skipping||pref.speed===240,withAmount)
    if(voice)reactions.speak(id,voice)
    return voice
  }
  const hero=()=>game.players[0]
  const mine=()=>!!game&&!opening&&!reading&&!game.done&&game.actor===0
  // 快进属于当前牌桌。逐个看暂时接管节奏，恢复自动时继续之前的速度。
  const fastForwarding=()=>fast&&!pref.manual
  function fastButton(header=false){
    if(lesson||pref.manual)return ''
    const label=fast?(header?'快进中 · 关闭':'正常速度'):'快进 ››'
    const help=fast?'关闭持续快进，恢复设置中的速度':'每位电脑约 0.68 秒，若选择快进报金额会等读完。换轮和下一手继续，轮到你会等你选择'
    return btn('fast',label,'','aria-pressed="'+fast+'" title="'+help+'"')
  }
  function syncMotion(){
    $('layout').classList.toggle('motion',motion())
    if(!pref[cameraKey()])camera.reset()
    reactions.enable(pref.people)
    if(!motion())$('stage').getAnimations?.({subtree:true}).forEach(a=>{
      if(!a.effect?.target?.closest('.person'))a.cancel()
    })
    if($('reduce')){
      $('panel').querySelector('[data-setting=camera]').checked=pref[cameraKey()]
      $('cameraHint').textContent=cameraHint()
      $('reduce').checked=!motion()
      $('reduce').disabled=reduced.matches
      $('systemMotion').hidden=!reduced.matches
    }
  }
  reduced.addEventListener('change',syncMotion)
  function syncSound(n){
    $('sound').innerHTML=ico(n?'speaker':'muted')
    $('sound').setAttribute('aria-label',n?'关闭音效':'开启音效')
    $('sound').title=$('sound').getAttribute('aria-label')
    if(!n)stopVoice()
    audio.volume(n)
    if($('volume')){
      $('volume').value=n
      $('volume').setAttribute('aria-valuetext',n+'%')
      $('volumeValue').textContent=n+'%'
      $('panel').querySelector('[data-setting="sound"]').checked=!!n
    }
  }
  function save(){
    try{localStorage.setItem('pine-holdem-prefs',JSON.stringify(pref))}catch{}
    syncSound(level())
    syncMotion()
  }
  const cueTimers={}
  function flash(id,text,ms){
    clearTimeout(cueTimers[id])
    const el=$(id)
    el.textContent=text
    if(!text)return
    if(motion())el.animate?.([{opacity:.3,translate:'0 .4cqh'},{opacity:1,translate:'0 0'}],150)
    cueTimers[id]=setTimeout(()=>el.textContent='',ms)
  }
  function present(cue){
    const {delta,refund,quick,round}=cue
    if(!reading&&(game.done||game.actor<0))flash('roundCue',round,1500)
    const change=refund?'退回 '+refund.amount:delta?sign(delta):''
    $('potChange').classList.toggle('refund',!!refund)
    flash('potChange',quick&&!game.done&&!mine()?'':change,1100)
    if(motion())fx.animate($('stage'),cue,pref.speed,pref.people?PokerGestures:null)
    const contact=cue.actor>0&&pref.people&&motion()&&reading?cue.contact||0:0
    audio.play(cue.sound,contact*(pref.speed===240?.52:1))
  }
  function toast(str){
    clearTimeout(tipTimer);$('toast').hidden=false;$('toast').textContent=str
    tipTimer=setTimeout(()=>$('toast').hidden=true,1800)
  }
  const isFullscreen=()=>!!(document.fullscreenElement||document.webkitFullscreenElement)
  function syncFullscreen(){
    const button=$('fullscreen'),active=isFullscreen()
    button.title=active?'退出全屏':'进入全屏'
    button.setAttribute('aria-label',button.title)
    button.innerHTML=ico(active?'shrink':'expand')
  }
  async function toggleFullscreen(){
    // 整页进入全屏，让牌桌、右侧教练和弹层继续共享原有布局。
    const root=document.documentElement,active=isFullscreen()
    const change=active?(document.exitFullscreen||document.webkitExitFullscreen):
      (root.requestFullscreen||root.webkitRequestFullscreen)
    if(!change)return toast('当前窗口不支持全屏，请用浏览器打开')
    try{await change.call(active?document:root)}
    catch{toast(active?'请按 Esc 退出全屏':'当前窗口未允许全屏，请用浏览器打开')}
  }
  document.addEventListener('fullscreenchange',syncFullscreen)
  document.addEventListener('webkitfullscreenchange',syncFullscreen)
  const M=PokerMatch,matchBook=M.history()
  let stats=null,finalReport=null
  const competing=()=>!!game?.match&&!review
  const busted=()=>!hero().stack&&!hero().reserve
  const fmt=n=>n.toLocaleString('en-US')
  const delta=n=>(n>0?'+':'')+fmt(n)
  const who=id=>id?H.NAMES[id]:'你'
  const blinds=n=>(n/2)+' / '+n
  const rankLabel=(rows,r)=>r.total===0?'已淘汰':(rows.filter(x=>x.rank===r.rank).length>1?'并列':'')+'第 '+r.rank+' 名'
  function nextLevel(){
    const hand=Math.ceil(game.hand/M.level)*M.level+1
    return hand>M.hands?(game.hand===M.hands?'最后一手':'最后一级'):'第 '+hand+' 手升至 '+blinds(H.bigBlind(hand))
  }
  function matchHeader(street){
    const rows=M.standings(game.players),you=rows.find(r=>!r.id)
    const label=finalReport?'最终排名':rankLabel(rows,you)
    const state=finalReport?'已结束':game.done&&busted()?'你已淘汰':nextLevel()
    return '<strong>标准赛 '+game.hand+' / '+M.hands+'</strong><b>'+street+'</b>'+
      '<span>盲注 '+blinds(game.bb)+'</span><span class="rise">'+state+'</span>'+
      btn('ranking',ico('cup')+label,'rank-link','aria-label="比赛排名，'+label+'"')+
      '<span>备用 '+fmt(you.reserve)+'</span>'
  }
  function levelStrip(current=0){
    return '<div class="levels">'+Array.from({length:M.hands/M.level},(_,i)=>{
      const first=i*M.level+1,last=first+M.level-1
      return '<div class="'+(current>=first&&current<=last?'current':'')+'"><small>第 '+first+'–'+last+' 手</small><b>'+blinds(H.bigBlind(first))+'</b></div>'
    }).join('')+'</div>'
  }
  function rules(){
    return '<div class="podium"><small>六人桌　·　思考不限时</small><h3>'+M.hands+' 手，谁的筹码最多？</h3>'+
      '<p>你和五位对手各有 <strong>'+fmt(M.capital)+'</strong> 枚虚拟筹码。<br>打满 '+M.hands+' 手按总资产排名，只剩一人就提前夺冠。</p></div>'+
      '<div class="match-rules"><div><b>'+fmt(M.buy)+' 上桌</b>可用来下注，赢到的留在桌上。</div>'+
      '<div><b>'+fmt(M.reserve)+' 备用</b>输光后下一手补一次，再输光就淘汰。</div></div>'+
      '<div class="level-title">小盲 / 大盲 <span>每 '+M.level+' 手翻倍</span></div>'+levelStrip(1)+
      '<p>总资产 = 桌上筹码 ＋ 未用备用。资产相同并列。点奖杯看排名。轮到你时，点左下角「<strong>AI 会怎么打？</strong>」看示范和理由。</p>'+
      '<footer><small>刷新或关闭页面会结束当前比赛</small>'+btn('close','返回')+btn('tournament','洗牌开赛','gold')+'</footer>'
  }
  function scoreTable(rows){
    return '<table class="scores"><thead><tr><th>名次</th><th>玩家</th><th>桌上</th><th>备用</th><th>总资产</th><th>净变化</th></tr></thead><tbody>'+
      rows.map(r=>'<tr class="'+(r.id?'':'you ')+(r.total?'':'gone')+'"><td>'+(r.total?r.rank===1?ico('cup')+' 1':r.rank:r.rank+' · 淘汰')+'</td>'+
        '<td>'+who(r.id)+'</td><td>'+fmt(r.table)+'</td><td>'+fmt(r.reserve)+'</td><td>'+fmt(r.total)+'</td>'+
        '<td class="'+(r.net>0?'gain':'')+'">'+delta(r.net)+'</td></tr>').join('')+'</tbody></table>'
  }
  function ranking(){
    const rows=M.standings(game.players),you=rows.find(r=>!r.id)
    return '<div class="podium"><h3>'+rankLabel(rows,you)+'　·　'+fmt(you.total)+' 枚</h3>'+
      '<p>第 '+game.hand+' / '+M.hands+' 手　·　'+rows.filter(r=>r.total).length+' 人在赛　·　'+nextLevel()+'</p></div>'+
      scoreTable(rows)+levelStrip(game.hand)+
      '<p>总资产含未用备用。按每手结算后的余额排名，起始各 '+fmt(M.capital)+'。</p>'+
      '<footer>'+btn('reset','换模式')+btn('close','回到牌桌','gold')+'</footer>'
  }
  function reportView(report,old=false){
    const rows=M.standings(report.players),you=rows.find(r=>!r.id),s=report.stats
    const winners=rows.filter(x=>x.rank===1)
    const headline=winners.length>3?winners.length+' 人并列第一':winners.map(r=>who(r.id)).join('、')+(winners.length>1?' 并列夺冠':' 夺冠')
    const rules=M.reportFormat(report)
    const end=report.hand===rules.hands?'打满 '+rules.hands+' 手':'只剩一人，第 '+report.hand+' 手提前结束'
    const skip=s.played<report.hand?'　·　你在第 '+s.played+' 手出局，余局由本地对手完成':''
    const coach=s.loss?'第 '+s.lossHand+' 手损失最多，净输 '+fmt(s.loss)+'。'+
      (s.loss>=H.bigBlind(s.lossHand,rules)*20?'建议复盘投入最多的那一步，看看当时的底池和手牌。':'可以对照当时的牌力，回看继续跟注的代价。'):
      '这场没有出现净亏损的单手。可以回看大底池里自己的下注金额。'
    return '<div class="podium"><small>'+end+skip+(old?'　·　起始各 '+fmt(rules.capital):'')+'</small><h3>'+headline+'</h3>'+
      '<p>你的成绩　'+rankLabel(rows,you)+'　·　总资产 '+fmt(you.total)+'　·　净变化 '+delta(you.net)+'</p></div>'+
      scoreTable(rows)+'<div class="highlights"><span>获池手数 <b>'+s.wins+' / '+s.played+'（'+Math.round(100*s.wins/s.played)+'%）</b></span>'+
      '<span>单手最多收下 <b>'+fmt(s.largest)+'</b></span><span>最佳摊牌 <b>'+(H.HANDS[s.best]||'未摊牌')+'</b></span></div>'+
      '<p class="summary"><strong>教练建议　</strong>'+coach+'</p>'+
      '<footer>'+(old?btn('matches','返回比赛记录','gold'):'<small>'+(matchBook.temporary?'战绩仅在本页保留':'本场已记入比赛记录')+'</small>'+
        btn('home','回首页')+btn('start','自由练习')+btn('tournament','再赛一场','gold'))+'</footer>'
  }
  function matchHistory(){
    matchBook.load()
    return '<p>'+(matchBook.temporary?'浏览器未允许保存，记录只在本页有效。':'本机保留最近 '+M.limit+' 场已完成的标准赛。')+'</p>'+
      (matchBook.rows.map((report,i)=>{
        const rows=M.standings(report.players),me=rows.find(r=>!r.id)
        return btn('past','<span>'+new Date(report.time).toLocaleDateString('zh-CN')+' · '+report.hand+' 手</span>'+
          '<b>'+rankLabel(rows,me)+'</b><strong>'+delta(me.net)+'</strong>'+ico('chevron'),'wide past','data-index="'+i+'"')
      }).join('')+ (matchBook.rows.length?btn('wipeMatches','清空比赛记录','wide'):'<p>完成第一场标准赛后，在这里查看排名和个人表现。</p>'))+
      btn('close','返回首页','wide green')
  }
  function finishMatch(){
    if(finalReport)return
    finalReport=M.finish(game,stats,pref.strength)
    matchBook.save(finalReport)
  }
  function nextButton(cls='gold'){
    if(!competing())return btn('next',hero().stack?'下一手':'补充 1000 · 下一手',cls)
    if(finalReport)return btn('final','查看总排名',cls)
    if(busted())return btn('finish','快进至终场',cls)
    return btn('next',hero().stack?'下一手':'启用备用 · 下一手',cls)
  }
  function matchChanges(compact){
    const ps=game.players.filter(p=>!p.stack&&!p.out)
    const names=list=>list.length>2?list.length+' 人':list.map(p=>who(p.id)).join('、')
    const refill=ps.filter(p=>p.reserve),out=ps.filter(p=>!p.reserve)
    const changes=[]
    if(refill.length&&!game.complete&&!finalReport)changes.push(names(refill)+'下一手启用备用 '+fmt(M.reserve))
    if(out.length)changes.push(names(out)+'已淘汰')
    if(!finalReport&&busted()&&!compact)changes.push('快进后由本地对手打完余局')
    if(finalReport&&!game.complete)changes.push('余局已结束')
    if(game.complete)changes.push(game.hand===M.hands?'已打满 '+M.hands+' 手':'只剩一人，比赛结束')
    if(compact&&changes.length>1)return changes.at(-1)
    return changes.join('　·　')
  }
  const en=text=>'<span class="en" lang="en">'+text+'</span>'
  const bilingual=label=>label+' '+en(PokerLesson.english(label))
  function marker(i) {
    if(!game)return ''
    if(i===game.button&&i===game.small)return '<span class="token" title="单挑时庄位兼小盲，翻牌前先行动"><b>庄兼小盲</b>'+en('D + SB')+'</span>'
    const label=i===game.button?'庄位 D':i===game.small?'小盲 SB':i===game.big?'大盲 BB':''
    if(!label)return ''
    const dealer=i===game.button
    const help=dealer?'庄家位置 · Dealer Button (BTN)，决定行动顺序':label+' · '+PokerLesson.english(label)
    return '<span class="token'+(dealer?'':' blind')+'" title="'+help+'"><b>'+label+'</b>'+en(PokerLesson.english(label))+'</span>'
  }
  function actionTag(entry,heroSeat=false){
    if(!entry)return ''
    const {action,all}=entry
    const term=PokerLesson.english(action)
    const wide=/\d{4}$/.test(action)&&(heroSeat||term==='Raise')
    return '<div class="move decision'+(heroSeat?' hero-action':'')+(wide?' long':'')+'" data-move="'+term+'" title="本轮最近一次行动 · '+action+' '+term+(all?' · 全下 All-in':'')+'">'+
      bilingual(action)+(all?'<span class="all-in">'+bilingual('全下')+'</span>':'')+'</div>'
  }
  function playerLabel(p,example=false){
    const name=p.name+' <strong title="剩余筹码">'+p.stack+'</strong>'
    if(!example&&(!game||game.done||p.out))return name
    // bet 是当前下注轮的实际投入，含盲注。paid 还含前面各轮的筹码。
    return '<span class="player-label"><span class="player-line">'+name+'</span>'+
      '<span class="round-bet" title="本轮累计投入，包含盲注，换轮从 0 算">本轮已投 <b>'+p.bet+'</b></span></span>'
  }
  const pile=(colors)=>'<span class="pile" aria-hidden="true">'+colors.map(c=>'<i class="tower" style="--c:'+c+'"></i>').join('')+'</span>'
  function orderBadge(badge){
    if(!badge)return ''
    const {number,state}=badge
    const label='本轮第 '+number+' 步 · '+({past:'已行动',now:'现在行动',next:'下一位',later:'等待行动'})[state]
    return '<span class="order-badge '+state+'" data-turn="'+number+'" title="'+label+'" aria-label="'+label+'">'+number+'</span>'
  }
  function refillSummary(compact=false){
    if(!game?.done||lesson||review)return ''
    if(competing())return matchChanges(compact)
    const names=game.players.filter(p=>!p.stack).map(p=>p.id?p.name:'你')
    if(!names.length)return ''
    const who=compact&&names.length>2?names.length+' 位玩家':names.join('、')
    const plural=names.length>1?'各':''
    if(compact)return who+'下一手免费'+plural+'补 1,000 枚。'
    return who+'的筹码已用完。下一手交盲注前，免费'+plural+'补 1,000 枚虚拟筹码。'
  }
  function seat(p,badge,latest) {
    const i=p.id, active=!opening&&game?.actor===i, winner=game?.result?.winners.includes(i)
    if(p.out)return '<div class="seat folded s'+i+' eliminated"><div class="plate">'+p.name+' <strong>淘汰</strong></div></div>'
    const reveal=!opening&&game&&!p.fold&&p.cards.length===2&&(watching()||game.done||game.runningOut)
    const thinking=watching()?'轮到此席':pref.manual&&!single?'等待下一步':!lesson&&!review&&opponents.kind(i)==='model'&&!opponents.blocked(i)?'模型思考中…':'思考中…'
    const action=winner?'赢得 '+game.result.wins[i]:active?thinking:p.fold?'':reveal&&game.result?.hands[i]?game.result.hands[i].name:
      !game?.street&&!p.stack&&/^[大小]盲/.test(p.action)?bilingual('全下'):''
    const hole=!game||p.fold||!hero().cards.length?'':reveal?'<div class="revealed">'+p.cards.map(c=>card(c)).join('')+'</div>':'<div class="backs"><i class="back"></i><i class="back"></i></div>'
    const empty=game?.done&&!lesson&&!review&&!p.stack
    return '<div class="seat s'+i+(p.fold?' folded':'')+(active?' focus':'')+(winner?' won':'')+'">'+
      '<div class="plate'+(empty?' empty':'')+'">'+marker(i)+playerLabel(p)+orderBadge(badge)+'</div>'+
      (latest?actionTag(latest):action?'<div class="move">'+action+'</div>':'')+
      '<div class="hole">'+hole+(!p.fold&&!reveal&&p.stack?pile([p.bet?'#a52d22':'#cfaa6f','#086154']):'')+'</div></div>'
  }
  function settlementButton(cls=''){
    return PokerShowdown.hadAllIn(game)?btn('details','筹码怎么分',cls):btn('result',game.result.show?'摊牌对比':'赢家亮牌',cls)
  }
  function outcome(){
    const r=game.result, names=r.winners.map(i=>game.players[i].name).join('、')
    const draw=r.pots.some(p=>p.winners.length>1)
    return (r.show?names+(r.winners.length>1&&r.pots.filter(p=>!p.refund).length>1?' 分得底池':draw?' 平分底池':' 获胜'):names+' 直接获胜')
  }
  function currentStudy(){
    if(!mine()||review||lesson)return null
    const view=game.view(0),preflop=game.roundActions[0],pending=PokerLesson.turnOrder(game).length-1
    const key=JSON.stringify([view,game.hand,preflop,pending,pref.strength])
    if(key!==fieldKey){
      fieldData=PokerTheory.study(view,{bb:game.bb,big:game.big,level:pref.strength,pending,preflop})
      fieldKey=key
    }
    return fieldData
  }
  function studyLink(){
    const d=currentStudy()
    if(!d)return ''
    const tip=d.tip+' · 建议'+(d.label.startsWith('全下')?'全下':d.label)
    return btn('learn','<b>实战课</b><span>'+tip+'</span>'+ico('chevron'),'learn-tip')
  }
  function displayFeedback(msg,sub,rule=''){
    // 过牌可能立即换轮，跟注可能立即结算。保留当时的解释，直到下一次操作。
    const previousAction=rule?'<div class="receipt">'+rule+'</div>':pref.hints&&lastAction&&(mine()||game.done)
      ?'<div class="receipt">'+lastAction.street+' · '+lastAction.action+'，'+lastAction.why+'</div>':''
    const refill=refillSummary(true)
    const content=msg?(pref.hints?studyLink():'')+'<strong>'+msg+'</strong><div>'+sub+'</div>'+
      (refill?'<div class="top-up">'+refill+'</div>':previousAction):''
    if($('feedback').innerHTML!==content)$('feedback').innerHTML=content
  }
  function turnHint(v){
    const [msg,sub]=tips.choice(v),{call,due}=v.legal
    if(v.bet>0&&hero().actedAt!==null&&due&&call===due)
      return ['对手提高到 '+v.target+'，又轮到你','本轮已投 '+v.bet+'，只跟需补 '+call+'。'+(v.legal.canRaise?'你也能弃牌或加注。':'也可以弃牌。')]
    return [msg,call&&call===due?'跟到 '+v.target+' − 已投 '+v.bet+' = 还需补 '+call+'。':sub]
  }
  function waitingRoom(){
    coaching=false
    updateDock()
    stopVoice()
    reactions.clear()
    $('stage').className='waiting'
    $('actionNote').hidden=true
    $('guide').hidden=$('brief').hidden=true
    $('guide').replaceChildren()
    $('tableInfo').innerHTML='<strong>♠　松影会所</strong>'
    const clock=$('stage').querySelector('[data-do="history"]')
    clock.title='学习记录'
    clock.setAttribute('aria-label',clock.title)
    $('seats').innerHTML=H.NAMES.map((name,id)=>id?seat({name,id,stack:H.BUY}):'').join('')
    for(const id of ['buttons','feedback','heroCards','heroInfo','board','potValue'])$(id).replaceChildren()
  }
  function previewPrice(index){
    const example=PokerLesson.examples[index]
    const {target,bet,detail}=example
    const price=PokerLesson.price(target,bet,H.BUY-bet)
    for(const b of $('briefText').querySelectorAll('[data-sample]')){
      b.setAttribute('aria-pressed',String(Number(b.dataset.sample)===index))
    }
    // 让第 3 课里最高的金额也出现在对应名牌上。试算不会改动牌局。
    for(let id=1;id<=5;id++){
      const seat=$('seats').querySelector('.s'+id)
      const paid=id===5?H.BB:id===4?H.SB:id===1&&target>H.BB?target:0
      seat.classList.toggle('focus',paid===target)
      seat.querySelector('.plate').innerHTML=playerLabel({name:H.NAMES[id],stack:H.BUY-paid,bet:paid},true)
    }
    $('callPreview').innerHTML='<div class="math"><span>本轮最高 <b>'+target+'</b></span> − <span>你已投 <b>'+bet+'</b></span> = <strong>'+price.due+' 枚</strong></div>'+
      '<p>'+detail+'</p>'
  }
  function previewChoice(index){
    const [,rule,example,reason]=PokerLesson.choices[index]
    for(const b of $('briefText').querySelectorAll('[data-choice]'))
      b.setAttribute('aria-pressed',String(Number(b.dataset.choice)===index))
    $('choicePreview').innerHTML='<b>'+rule+'</b><br>'+example+'<br>'+reason
  }
  function previewWager(index){
    const {intro,math:[label,op,result],note}=PokerLesson.wagers[index]
    for(const b of $('briefText').querySelectorAll('[data-wager]'))
      b.setAttribute('aria-pressed',String(Number(b.dataset.wager)===index))
    $('wagerPreview').innerHTML='<p>'+intro+'</p><div class="math"><span>'+label+'</span><b>'+op+'</b>'+
      (index===2?' → ':' = ')+'<strong>'+result+'</strong></div><p>'+note+'</p>'
  }
  function sizeCards(v){
    return '<div class="size-cards">'+['half','pot'].map(mode=>{
      const s=PokerLesson.potSize(v,mode)
      const formula=(v.target?v.target+' ＋ ':'')+(mode==='half'?s.base+' ÷ 2':v.target?s.base:'整个底池 '+s.base)
      const calculated=!v.target&&mode==='pot'?formula:formula+(s.base%2&&mode==='half'?' ≈ ':' = ')+s.raw
      const tip=s.cap||(mode==='half'?'想让弱牌也跟，少投一些':'强牌，对手愿跟大注')
      return '<article><strong>'+s.label+' · '+(v.target?'加到 ':'下注 ')+s.to+'</strong>'+
        '<div>'+calculated+'</div><small>'+tip+'</small></article>'
    }).join('')+'</div>'
  }
  function previewSize(index){
    const v=PokerLesson.potExamples[index]
    for(const b of $('briefText').querySelectorAll('[data-size]'))
      b.setAttribute('aria-pressed',String(Number(b.dataset.size)===index))
    const call=v.target-v.bet
    const line=call?'底池已有 '+v.pot+'，先算跟齐后的底池 '+v.pot+' ＋ '+call+' = '+(v.pot+call)+'。':
      '底池有 '+v.pot+'。没人下注，可免费过牌，也可按底池选金额。'
    $('sizePreview').innerHTML='<p>'+line+'</p>'+sizeCards({...v,legal:{call,min:v.min,max:H.BUY}})+
      '<p>'+(index===2?'25 的一半是 12.5，取整为 13。加到 23 只在确认后扣筹码。':
      '满池可能让弱牌弃牌，落后时也会多输。两个金额都能自己改。')+'</p>'
  }
  function previewResponse(index){
    for(const b of $('briefText').querySelectorAll('[data-response]'))
      b.setAttribute('aria-pressed',String(Number(b.dataset.response)===index))
    $('responsePreview').textContent=PokerLesson.responses[index]?.[1]||'仍在同一轮。你已经投了 30，现在会怎么选？点上面试试。'
  }
  function previewOrder(index){
    const {ids,steps,rule,note}=PokerLesson.orders[index]
    for(const b of $('briefText').querySelectorAll('[data-order]'))
      b.setAttribute('aria-pressed',String(Number(b.dataset.order)===index))
    const roles=['','','','庄位 D','小盲 SB','大盲 BB']
    for(let id=1;id<H.NAMES.length;id++){
      const seat=$('seats').querySelector('.s'+id),n=ids.indexOf(id)
      seat.classList.toggle('folded',n<0)
      seat.classList.toggle('focus',n===0)
      seat.querySelector('.plate strong').hidden=true
      const badge=seat.querySelector('.move')||document.createElement('div')
      badge.className='move'+(n<0?' out':'')
      badge.textContent=n<0?(roles[id]?roles[id]+' · ':'')+'弃牌':'第 '+(n+1)+' 位'+(roles[id]?' · '+roles[id]:'')
      seat.append(badge)
    }
    const route=ids.map((id,i)=>'<span><i>'+(i+1)+'</i>'+(steps?steps[i]:id?H.NAMES[id]:'你')+'</span>').join(' → ')
    $('orderPreview').innerHTML='<p>'+rule+'</p><div class="route">'+route+'</div><p>'+note+'</p>'
  }
  const courses=PokerLesson.courses,practiced=new Set()
  const lessonNumber=index=>String(index+1).padStart(2,'0')
  const pageButton=(page,label,cls='')=>btn('learnPage',label,cls,'data-page="'+page+'"')
  function catalog(){
    const list=courses.map(({title,pages,topics,questions},i)=>{
      const count=questions.filter((_,n)=>practiced.has(i+'-'+n)).length
      return pageButton(pages[0],'<i>'+lessonNumber(i)+'</i><span><b>'+title+'</b><small>'+topics+
        '</small></span><em>'+(count===questions.length?'✓':count?count+'/'+questions.length:'›')+'</em>',count?'tried':'')
    })
    const total=courses.reduce((sum,c)=>sum+c.questions.length,0)
    $('briefText').innerHTML='<div class="catalog"><small>新手教程　·　本次已练 '+practiced.size+' / '+total+' 题</small>'+
      '<h2>今天想练什么？</h2><nav>'+list.join('')+'</nav><footer>'+btn('home','返回首页')+
      btn('dealLesson','直接上桌练习','gold')+'</footer></div>'
  }
  function quiz(i,n){
    const {title,pages,questions}=courses[i],q=questions[n]
    const cards=q.cards?'<div class="example">你的底牌'+tiny(q.cards.slice(0,2))+'公共牌'+tiny(q.cards.slice(2))+'</div>':''
    const next=i===5?btn('dealChallenge','上桌练再加注','gold'):i+1<courses.length?
      pageButton(courses[i+1].pages[0],'下一课','gold'):btn('dealLesson','上桌练习','gold')
    $('briefText').innerHTML='<div class="quiz" data-course="'+i+'" data-task="'+n+'"><small>第 '+lessonNumber(i)+' 课　·　'+title+'　·　练习 '+(n+1)+' / '+questions.length+'</small>'+
      '<h2>'+q.ask+'</h2>'+cards+'<div class="try-price">'+q.answers.map(([label],a)=>btn('answer',label,'','data-a="'+a+'"')).join('')+'</div>'+
      '<div id="answerText">先选一个，再看讲解。随时可以换个选择。</div><footer>'+pageButton(pages.at(-1),'看讲解')+
      btn('tryQuestion','换一题','green','data-page="'+pages.at(-1)+'" data-question="'+((n+1)%questions.length)+'"')+next+'</footer></div>'
  }
  function answer(index){
    const box=$('briefText').querySelector('.quiz'),{course,task}=box.dataset
    practiced.add(course+'-'+task)
    for(const b of box.querySelectorAll('[data-a]'))b.setAttribute('aria-pressed',String(Number(b.dataset.a)===index))
    const [label,why]=courses[course].questions[task].answers[index]
    $('answerText').innerHTML='<b>'+label+'</b>　'+why
  }
  function previewAllIn(index){
    const examples=[
      ['可以主动全下','你已投 10，剩 90。对手加到 30，你有加注权。','补 20 就能跟。也能点「加注 → 全下」，预览本轮共投 100。点确认后才投入 90。'],
      ['跟不够也能比牌','对手要你再补 50，你只剩 30。','可以弃牌保留 30，也能点「全下 30」直接跟注。此后这手不用再出筹码，仍能比牌。'],
      ['没人能再跟你','只剩一个对手，她已全下。你补 20 就能跟齐，手里有 100。','只能跟 20 或弃牌。没有人能跟上你额外投的筹码。'],
      ['还没轮到你再加','你加到 30，最小加幅是 20。有人全下到 35，其他人只跟。','只涨了 5。回到你时还没到 50，不能再加。如果你还有 100，只能补 5 或弃牌。'],
      ['三个人都没弃牌','假设整手你投完 30，另两人各投 70。','三人各出 30，主池 90 你能争。另两人各多出 40，边池 80 只在他们之间分。']
    ]
    const [title,scene,note]=examples[index]
    for(const el of $('briefText').querySelectorAll('[data-allin]'))el.setAttribute('aria-pressed',String(Number(el.dataset.allin)===index))
    $('allInPreview').innerHTML='<b>'+title+'</b><p>'+scene+'</p>'+note
  }
  function brief(page,question){
    cleanTable()
    followup.reset()
    opponents.newHand()
    game=archived=lesson=stats=finalReport=null
    waitingRoom()
    if(!page)return
    $('stage').classList.add('briefing')
    $('brief').hidden=false
    if(page==='catalog')return catalog()
    const i=courses.findIndex(c=>c.pages.includes(page)),course=courses[i]
    const at=course.pages.indexOf(page),last=at===course.pages.length-1
    $('tableInfo').innerHTML='<strong>新手教程</strong>'+btn('teaching','课程目录')+(i===0?btn('book','牌型表'):'')+
      (page===9?btn('dealChallenge','上桌练再加注'):btn('dealLesson','上桌练习'))+btn('home','返回首页')
    if(question!==undefined)return quiz(i,question)
    const pages=[
      ['怎样赢下一手？','<p>每人有 1,000 枚虚拟筹码。<br>大家放到桌子中间的筹码叫<b>底池</b>，赢了就能拿走。</p>'+
        '<p>如果其他人都<b>弃牌</b>退出，你直接赢。<br>还有人留下，就在最后<b>摊牌</b>，比谁的五张牌更强。</p>'],
      ['两张底牌，五张公共牌','<p>底牌只有你能看。公共牌大家共用。<br>先发三张，再分两次各发一张。每次发完轮流决定要不要投筹码。</p>'+
        '<div class="example">你的底牌'+tiny(['Qs','Qh'])+'公共牌'+tiny(['8h','8d','5c','3d','2s'])+'</div>'+
        '<p>七张里挑最强的五张。<br>这里选两张 Q、两张 8 和一张 5，叫<b>两对</b>。</p>'],
      ['为什么庄家不用先投？','<p>黑马甲荷官负责发牌。Ethan 面前的 <b>D</b> 代表庄位。<br>庄位标记叫 <b>Dealer Button</b>（BTN），用来定顺序。后两席先交盲注。</p>'+
        '<div class="math"><span>庄位 <b>0</b></span> ＋ <span>小盲 SB <b>'+H.SB+'</b></span> ＋ <span>大盲 BB <b>'+H.BB+'</b></span> = <strong>底池 '+(H.SB+H.BB)+'</strong></div>'+
        '<p>小盲是 Small Blind，大盲是 Big Blind。D 每手顺时针移一席。<br>没人加注时，Ethan 想继续也得<b>跟 '+H.BB+'</b>，弃牌就不用投。</p>'],
      ['顺时针下注，谁先行动？','<p>翻牌前看<b>大盲</b>，翻牌后看<b>庄位 D</b>。点下方例子对照座位。</p>'+
        '<div class="try-price">'+PokerLesson.orders.map(({label},i)=>btn('sampleOrder',label,'','data-order="'+i+'"')).join('')+'</div>'+
        '<div id="orderPreview" aria-live="polite"></div>'],
      ['跟注到底要补多少？','<p>看每张名牌上的「<b>本轮已投</b>」，最大的数就是<b>本轮最高额</b>。<br>跟注 Call 只补到这个数。换轮后，每个人的已投都从 0 算。</p>'+
        '<div class="try-price">'+PokerLesson.examples.map((e,i)=>btn('samplePrice',e.label,'','data-sample="'+i+'"')).join('')+'</div>'+
        '<div id="callPreview" aria-live="polite"></div>'],
      ['加注最少要加到多少？','<p><b>最低加到 = 本轮最高额 ＋ 最小加幅</b><br>最小加幅就是要在跟齐的基础上，至少再多加多少。</p>'+
        '<div class="try-price">'+PokerLesson.wagers.map(({label},i)=>btn('sampleWager',label,'','data-wager="'+i+'"')).join('')+'</div>'+
        '<div id="wagerPreview" aria-live="polite"></div>'],
      ['什么时候跟，什么时候加？','<p>没人下注，可以免费<b>过牌 Check</b>，也能先<b>下注 Bet</b>。<br>有人下注后，你可以自己选，出手后再看讲解。</p>'+
        '<div class="try-price">'+PokerLesson.choices.map(([title],i)=>btn('sampleChoice',bilingual(title),'','data-choice="'+i+'"')).join('')+'</div>'+
        '<div id="choicePreview" aria-live="polite"></div>'],
      ['半池、满池，怎么选？','<p><b>半池 Half Pot</b> 用底池的一半，<b>满池 Pot</b> 用整个底池。有人下注时，先算跟齐再加。</p>'+
        '<div class="try-price">'+PokerLesson.potExamples.map(({name},i)=>btn('sampleSize',name,'','data-size="'+i+'"')).join('')+'</div>'+
        '<div id="sizePreview" aria-live="polite"></div>'],
      ['我加了，她又加，怎么办？','<p>她把你加过的金额再提高，叫<b>再加注 Re-raise</b>。假设只剩你们两人。</p>'+
        '<div class="route"><span>大盲 10</span> → <span>你加到 30</span> → <span>她再加到 50</span> → <b>又轮到你</b></div>'+
        '<div class="try-price">'+PokerLesson.responses.map(([label],i)=>btn('sampleResponse',label,'','data-response="'+i+'"')).join('')+'</div>'+
        '<div id="responsePreview" aria-live="polite"></div>'+
        '<p>点「上桌练再加注」，试着加到 30，再点「怎么算？」看最低金额。</p>'],
      ['什么时候可以全下？','<p>全下 <b>All-in</b> 是把手里剩下的筹码一次投完。<br>轮到你能下注或加注时可以全下。跟注要用光筹码时也可以。</p>'+
        '<div class="try-price">'+['主动全下','全下跟注','没人能跟','加幅不足','主池和边池'].map((label,i)=>btn('sampleAllIn',label,'','data-allin="'+i+'"')).join('')+'</div>'+
        '<div id="allInPreview" aria-live="polite"></div>'],
      ['全下值得吗？','<div class="size-cards allin-examples">'+
        '<article><strong>主动全下，谁愿意跟？</strong><p>河牌你拿到最强的牌，底池 100，只剩 40。对手可能拿两对跟你，全下能多赢。</p><small>如果还剩 500，押完可能吓跑较弱的牌。可以下小一点。</small></article>'+
        '<article><strong>全下跟注，值得补吗？</strong><p>河牌对手下注后底池 90。你只剩 30，正好能跟齐。跟完共 120，你要拿回约四分之一才回本。</p><small>30 ÷ 120 = 25%。如果你判断自己赢面很低，可以弃牌。</small></article></div>'+
        '<p>别因为前面投了很多就追到底。只考虑这次再投值不值。</p>']
    ]
    const [title,body]=pages[page-1]
    const back=at?pageButton(course.pages[at-1],'上一步'):btn('teaching','课程目录')
    const startQuiz=btn('tryQuestion','试一题',page===9?'green':'gold','data-page="'+page+'" data-question="0"')
    const onward=page===9?btn('dealChallenge','上桌练再加注','gold')+pageButton(10,'下一课'):
      last?(courses[i+1]?pageButton(courses[i+1].pages[0],'下一课'):btn('dealLesson','上桌练习')):''
    const intro='第 '+lessonNumber(i)+' 课　·　'+course.title+(course.pages.length>1?'　·　'+(at+1)+' / '+course.pages.length:'')
    $('briefText').innerHTML='<small>'+intro+'</small><h2>'+title+'</h2>'+body+
      '<footer>'+back+(page===10?btn('showPoolExample','看分池示例','green'):'')+(last?startQuiz:pageButton(course.pages[at+1],'下一步','gold'))+onward+'</footer>'
    // 教程预览只标示座位，点击发牌才开局。
    if(page===3||page===5){
      for(const [i,label,paid] of [[3,'庄位 D · 0',0],[4,'小盲 SB · '+H.SB,H.SB],[5,'大盲 BB · '+H.BB,H.BB]]){
        const el=$('seats').querySelector('.s'+i)
        el.classList.add('focus')
        el.querySelector('.plate strong').textContent=H.BUY-paid
        el.insertAdjacentHTML('beforeend','<div class="move">'+label+'</div>')
      }
    }
    if(page===4)previewOrder(0)
    if(page===5)previewPrice(0)
    if(page===6)previewWager(0)
    if(page===7)previewChoice(0)
    if(page===8)previewSize(0)
    if(page===9)previewResponse(-1)
    if(page===10)previewAllIn(0)
  }
  function stepLine(kind,label,number,id,detail){
    return '<span class="step-line '+kind+'"><small>'+label+'</small><i>'+number+'</i><b>'+who(id)+'</b><em>'+detail+'</em></span>'
  }
  function roundGuide({order,played,last}){
    const cue=$('roundCue'),note=$('actionNote')
    note.hidden=true
    note.replaceChildren()
    const first=game.roundStarts[game.street]?.[0]
    const finished=game.actor<0||game.done||first===undefined
    if(!finished){
      clearTimeout(cueTimers.roundCue)
      cue.innerHTML='<span>'+H.STREETS[game.street]+'</span><b>'+who(first)+' 先行动</b>'
    }else if(watching())cue.replaceChildren()
    if(watching()||finished&&!last)return
    note.hidden=false
    const prev=last&&stepLine('previous',finished?'最后':last.street!==game.street?'上轮末':'刚才',last.number,last.id,bilingual(last.action)+(last.all?' · 全下':''))
    const number=played.length+1
    if(finished){
      note.innerHTML=btn('turns',prev+'<em>查看本手行动顺序 ›</em>','sequence')
      return
    }
    if(!mine()){
      const current=stepLine('present','现在',number,game.actor,single?'正在行动':pref.manual?'已暂停':fast?'快进中':'行动中')
      const next=order.length>1?stepLine('upcoming','接着',number+1,order[1],order[1]?'':'轮到你'):
        '<span class="last-in-line">如果无人加注，本轮就结束</span>'
      note.innerHTML=btn('turns',(prev||'<span>'+H.STREETS[game.street]+' · '+who(first)+' 先行动</span>')+current+next,'sequence')
      return
    }
    // 交回操作权后仍保留上一人的决定，金额试算独立可点。
    if(prev)note.innerHTML=btn('turns',prev,'previous-action')
    const v=game.view(0),a=PokerLesson.limits(v,game.lastFull,played)
    if(!a.canRaise){
      note.innerHTML+=btn('allInGuide','<span><b>'+(v.legal.call===v.stack?'跟注就会全下':'现在不能加注')+'</b><em>全下规则？</em></span><span>'+a.why+'</span>','locked')
      return
    }
    const title=a.label+' '+fmt(a.min)
    const cap=a.short?'未满 '+fmt(a.full):'全下到 '+fmt(a.max)
    const math=a.short?'只有全下能低于最低额':v.target?
      '跟到 '+v.target+' ＋ 至少加 '+a.step:'一个大盲 = '+a.step
    note.innerHTML+='<button class="bounds" data-do="wagerMath" title="查看下注和加注上下限的计算方法">'+
      '<span><b>'+title+'</b><strong>'+cap+'</strong></span>'+
      '<span>'+a.high+'</span><span>'+math+'<em>怎么算？</em></span></button>'
  }
  function roundSummary(){
    return '<div class="street-list">'+game.roundStarts.map((ids,s)=>
      '<div><span>'+H.STREETS[s]+'</span><b>'+who(ids[0])+' 先行动</b></div>').join('')+'</div>'
  }
  function allInPanel(){
    const v=game.view(0),guide=PokerAllIn.guide(v)
    if(!guide)return ''
    const {title,summary,steps}=guide
    const l=v.legal
    let advice
    if(l.call===v.stack){
      const {contest,ratio}=AI.price(v)
      advice='按现在的投入，你用 '+l.call+' 枚争夺 '+contest+' 枚，回本需要平均分到约 '+Math.round(100*ratio)+'%。还要看你能击败哪些愿意下注的牌。'
    }else if(!l.canRaise)advice='现在只考虑补 '+l.call+' 枚值不值。即使之前投了很多，觉得自己很难赢也可以弃牌。'
    else {
      const extra=v.stack-l.call,base=v.pot+l.call
      advice=(l.call?'只跟之后底池有 '+base+' 枚。全下要再多投 '+extra+' 枚。':
        '你可以免费过牌。现在底池 '+base+' 枚，全下要投 '+extra+' 枚。')+
        (extra>base?'这超过了整个底池。想多赢筹码，先想哪些比你弱的牌还会跟，小一点会不会更好？':
          '有强牌且较弱的牌也愿意跟时，可以考虑全下。只有更强的牌会跟时要谨慎。')
    }
    return '<section class="allin-summary"><small>'+H.STREETS[v.street]+' · 全下 All-in</small><h3>'+title+'</h3><p>'+summary+'</p>'+
      '<div class="stats"><div>手里还剩<b>'+v.stack+'</b></div><div>本轮已投<b>'+v.bet+'</b></div><div>'+(l.due>l.call?'跟齐需补':'跟注需补')+'<b>'+l.due+'</b></div></div></section>'+
      steps.map(s=>'<section><h3>'+s.title+'</h3><p>'+s.text+'</p></section>').join('')+
      '<section><h3>这手值得吗？</h3><p>'+advice+'</p><small>全下仍能比牌。其他人超出你投入的部分，你不能赢。</small></section>'+
      btn('close',raiseContext?'返回调整金额':'返回牌桌','green wide')
  }
  function wagerPanel(){
    const v=raiseContext||game.view(0),to=raiseContext?Number($('amount').value):v.legal.min
    const a=PokerLesson.limits(v,game.lastFull,game.roundActions[v.street])
    const {before,valid,others,cost,nextMin}=PokerLesson.wagerInfo(v,to)
    const {min,max,call}=v.legal
    const change=v.street?'上轮结束时的 '+before+' 留在底池，换轮后重新算。':'翻牌前，大小盲也算本轮已投。'
    const option=call?'只跟注要补 '+v.target+' − '+v.bet+' = '+call+' 枚。':'你现在可以免费过牌。'
    const rows=others.map(p=>'<li><b>'+H.NAMES[p.id]+'</b><small>已投 '+p.bet+'</small><span>'+
      (p.short?'仅能全下 '+p.call:p.all?'全下补 '+p.call:'补 '+p.call)+' → 共 '+(p.bet+p.call)+'</span></li>').join('')
    const again=nextMin?'<p>'+(v.target?'你把 '+v.target+' 加到 '+to+'，提高了 '+(to-v.target):'你先下 '+to)+
      '。同一轮里，对手若想加注，通常至少要加到 <strong>'+to+' ＋ '+(to-v.target)+' = '+nextMin+'</strong>。</p>':''
    const preview=valid?'<section><h3>你想'+(v.target?'加到 ':'下注 ')+to+'，谁要补多少？</h3>'+
      '<p>你本轮已投 '+v.bet+'，确认后再投 <strong>'+cost+'</strong>。若没人再加注，想跟的人只补各自的差额。</p>'+
      '<ul class="turn-list match-list">'+rows+'</ul>'+again+'<small>对手也可以弃牌。筹码不足可全下，只争夺自己有份的底池。</small></section>':
      '<section>请输入 '+min+' 到 '+max+' 的整数，再看各人需要补多少。</section>'
    const sizes='<section><h3>半池与满池怎么选？</h3><p>'+(call?'跟齐后底池 '+v.pot+' ＋ '+call+' = '+(v.pot+call)+'。在跟到的 '+v.target+' 上再加一半或整池。':
      '当前底池 '+v.pot+'，按一半或整池算。')+'</p>'+sizeCards(v)+
      '<p>满池给对手的压力更大，也可能让弱牌弃牌，落后时损失更多。'+(v.bet?'你本轮已投 '+v.bet+'，实际再投要减掉这笔。':'')+'</p>'+
      '<small>半枚向上取整。低于最低额会调高，超过手头筹码时只到全下。满池按底池算，全下才是投完手头的筹码。</small></section>'
    const amount=valid?to:min
    const step=(n,title,value)=>'<div><i>'+n+'</i><span>'+title+'</span><b>'+value+'</b></div>'
    const highest=a.shortBlind?'大盲的筹码不够。翻牌前即使还没人交够大盲，仍按本手的大盲 '+v.target+' 跟齐。':
      '看每张名牌的「本轮已投」，最大的数就是<strong>本轮最高额</strong>。'+a.high+'。底池 '+v.pot+' 是所有人这手的投入总和。'
    const minimum=v.target?
      step(1,'要跟到多少？',v.target)+
      '<p>'+highest+'</p>'+
      step(2,'最小加幅',a.stepMath)+'<p>'+a.reason+'跟注不会改变加幅。</p>'+
      step(3,'最低加到',a.equation)+'<p>'+(a.shortBlind?'规定大盲':'本轮最高额')+' ＋ 最小加幅。'+
        (a.short?'这是完整加注需要的总额。':'也可以加得更多，输入框填你本轮想投到的<strong>总额</strong>。')+'</p>':
      step(1,'最低下注',a.equation)+'<p>'+a.reason+'</p>'
    const overview='<section class="wager-summary"><h3>'+H.STREETS[v.street]+' · '+a.label+' '+min+'</h3>'+
      minimum+(a.short?'<p>你最多只能到 '+max+'。若想提高金额，只能全下。</p>':'')+
      step(v.target?4:2,'这次再投',amount+' − '+v.bet+' = '+(amount-v.bet))+
      '<p>'+(valid&&to!==min?'你选了 ':a.short?'只能全下到 ':'按最低总额 ')+amount+'，减去你本轮已投的 '+v.bet+'。'+option+'</p>'+
      '<small>'+change+'你的全下总额是已投 '+v.bet+' ＋ 剩余 '+v.stack+' = '+max+'。</small></section>'
    return overview+btn('allInGuide','这手能全下吗？','wide')+preview+sizes+btn('close',raiseContext?'返回调整金额':'返回牌桌','wide green')
  }
  function actionList(played){
    return '<ol class="played-list">'+played.map(({id,action,all},i)=>
      '<li><i>'+(i+1)+'</i><b>'+who(id)+'</b><span>'+bilingual(action)+(all?' · '+bilingual('全下'):'')+'</span></li>').join('')+'</ol>'
  }
  function turnPanel(){
    const {order,played}=PokerLesson.timeline(game)
    const s=game.street,first=game.roundStarts[s]?.[0],anchor=s?game.button:game.big
    const start=s?'从庄位 D':'从大盲'
    const list=order.map((id,i)=>{
      const p=game.players[id],due=game.target-p.bet
      const cost=due<=0?'可过牌':due>=p.stack?'全下跟 '+p.stack:'跟注补 '+due
      return '<li><i>'+(played.length+i+1)+'</i><b>'+who(id)+'</b><small>'+
        (i===0?'现在':i===1?'接着':'')+'</small><span>'+cost+'</span></li>'
    }).join('')
    const now=game.players[game.actor]
    const again=now&&now.actedAt!==null&&now.bet<game.target?
      '<p>又轮到'+who(now.id)+'了。有人提高了本轮金额，已投 '+now.bet+'，还差 '+(game.target-now.bet)+'。</p>':''
    const previous=game.roundActions.slice(0,s).map((steps,i)=>
      '<details class="past-round"><summary>'+H.STREETS[i]+' · '+who(steps[0].id)+' 先行动 · 共 '+steps.length+' 步</summary>'+
      actionList(steps)+'</details>').reverse().join('')
    const current=first===undefined?'<p>已无人需要行动，剩余公共牌由荷官发完。</p>':
      '<section><h3>'+H.STREETS[s]+' · '+who(first)+' 先行动</h3>'+
      '<p>'+start+'（'+who(anchor)+'）后面开始，顺时针走。跳过弃牌、全下或淘汰的人。</p>'+
      (game.small===game.button?'<p>只剩两人，庄位兼小盲。翻牌前庄位先行动，翻牌后大盲先行动。</p>':'')+
      (played.length?'<h3>已经行动</h3>'+actionList(played):'')+
      (list?'<h3>第 '+(played.length+1)+' 步 · 现在轮到'+who(game.actor)+'</h3>'+again+
        '<ol class="turn-list">'+list+'</ol><p>金色是现在，浅绿是接着，灰色是走过的步数。有人加注后，需要回应的人接着往下排。换轮才从 1 开始。</p>':'')+'</section>'
    return current+(previous?'<section><h3>前几轮怎么走的？</h3>'+previous+'</section>':'')+
      '<section><h3>怎么看名牌？</h3><p>名字旁的金色数字是剩余筹码。下方「本轮已投」包括盲注，换轮从 0 算。箭头指向当前行动者，名牌上方保留最近一次决定。</p>'+
      '<p>跟注 Call 显示这次补的数量。先跟 10，再跟 35，就会看到「跟注 35」和「本轮已投 45」。加注至 Raise 显示本轮总额，已投 10 再加到 45 也只需补 35。</p>'+
      '<p>庄位 D 是庄家位置（Dealer Button，也写作 BTN），荷官负责发牌。小盲 SB 是 Small Blind，大盲 BB 是 Big Blind。交盲注不占行动步数。</p></section>'+
      '<section><h3>什么时候结束这一轮？</h3><p>能行动的人都已过牌或跟齐，就发下一批公共牌。河牌后亮牌比大小。只剩一人没弃牌，他直接获胜。</p></section>'+
      btn('close','回到牌桌','wide green')
  }
  function tactics(){
    const note=lesson.notes[lesson.index]
    const tabs=lesson.notes.map((n,i)=>btn('seeChoice',n.street+' · '+n.action,'',
      'data-index="'+i+'" aria-pressed="'+(i===lesson.index)+'"')).join('')
    const options=[...note.options].sort((a,b)=>Number(b.id===note.kind)-Number(a.id===note.kind))
    return '<nav class="recap">'+tabs+'</nav><div class="tactic-intro"><div><h3>你选择了'+note.action+'</h3>'+
      tiny(note.cards)+'</div><p>'+note.context+'</p></div>'+
      '<div class="options">'+options.map(({label,goal,text},i)=>
        '<article><span>'+(i===0?'你的选择':'如果当时选择')+'</span><b>'+label+'</b><strong>'+goal+'</strong><p>'+text+'</p></article>'
      ).join('')+'</div><footer><span>只按决定时能看到的牌讲解。练习牌序固定，输赢不代表选择好坏。</span>'+
      btn(game.result?.show?'result':'close',game.result?.show?'返回摊牌对比':'回到牌桌','gold')+'</footer>'
  }
  function showGuide(){
    $('guide').hidden=!lesson
    if(!lesson)return
    let [title,body,hint,phase]=PokerLesson.instruction(game,raiseContext?Number($("amount").value):undefined)
    const last=lesson.notes.at(-1)
    const responding=phase==='choose'&&!game.street&&hero().bet>0
    if(last&&phase!=='preview'&&!responding){
      const action='你'+last.action+(last.cost?'，余 '+last.left:'')+'。'
      if(phase==='choose'||phase==='finish'){
        title=phase==='choose'?'轮到你决定':title
        body='上一步'+action+last.why
      }else if(game.actor===1||hero().fold||game.runningOut||(game.target>0&&game.street>0)){
        title='刚才的选择'
        body=action+last.why
      }else if(game.actor===game.big&&game.street>0){
        title='刚才的选择'
        body=action+last.why
      }
    }
    let rule=''
    if(phase==='preview'&&$('raise').dataset.size){
      const s=PokerLesson.potSize(raiseContext,$('raise').dataset.size)
      title=s.label+' · '+title
      body=s.formula+(s.cap?s.cap+'。':'')+'再投 '+s.cost+'，余 '+(raiseContext.stack-s.cost)+'。'
      rule=s.advice
    }else if(phase==='preview'&&raiseContext){
      rule=PokerLesson.limits(raiseContext,game.lastFull).hint
    }else if(responding){
      const info=PokerLesson.wagerInfo(game.view(0))
      rule=info?info.basis+'。若跟齐就看翻牌。':'她已全下，跟齐后直接发完公共牌。'
    }else if(phase==='choose'&&game.street){
      const info=PokerLesson.wagerInfo(game.view(0))
      if(info){
        const total=hero().paid
        const paid=total>H.BB&&!lesson.practiceRaise?'大盲补 '+(total-H.BB)+'，双方各投 '+total:'双方各投 '+total
        rule=game.target?'本轮她下 '+game.target+'。'+info.basis+'。':
          '上轮'+paid+'，底池 '+info.before+' 保留。<br>本轮从 0 算。'+(info.short?info.basis:'最低下注 '+game.legal().min)+'。'
      }
    }else if(phase==='choose'&&lesson.practiceRaise)rule='再加注练习已开。翻牌前你加注，她会尝试再加一次。'
    $('guide').innerHTML='<header>'+(last?btn('tactics','选择回顾'):'')+btn('book','牌型表')+'</header>'+
      '<h2>'+title+'</h2><p>'+body+'</p><strong>'+hint+'</strong>'+(rule?'<div class="round-price">'+rule+'</div>':'')
  }
  function drawPots(table,paying=false){
    const view=PokerPotView.view(table)
    const separated=view.split||table.done
    $('stage').classList.toggle('separated',separated)
    if(separated)PokerPotFlight.paint($('stage'),view,{pile,fmt},table.done&&!paying)
    else{
      $('potValue').removeAttribute('data-count')
      const count=table.street?table.alive.length:0
      const label=count>=3?'<small class="contenders">'+count+' 人争池</small>':''
      $('potValue').innerHTML=pile(['#e4c08b','#08705e','#a62a27'])+'<div class="potlabel">底池 <b>'+table.pot+'</b>'+label+'</div>'
    }
    return view
  }
  function cancelPots(){
    distributing?.cancel()
    distributing=null
    $('stage').classList.remove('paying')
    lockAction(false)
  }
  function poolMatchup({rows,headline,why},label){
    const tie=rows.filter(r=>r.winner).length>1
    const line=({id,hand,winner,marks,sources,selection})=>{
      const rank=hand.type===9?hand.name:([2,6].includes(hand.type)?hand.name+' ':'')+H.describe(hand)
      const status=winner?'<b>'+(tie?'平分':rows.length===1?'收池':'胜出')+'</b>':''
      return '<article data-seat="'+id+'" class="'+(winner?'leading':'')+'"><header><strong>'+who(id)+'</strong>'+status+
        '<span class="'+(rank.length>6?'long':'')+'">'+rank+'</span></header>'+
        originalCards(selection)+'<i class="pick-arrow" aria-hidden="true">→</i>'+fiveCards(sources,'duel-cards',marks)+'</article>'
    }
    const legend=rows.some(r=>r.marks.length)?'金框标出决胜牌':''
    return '<header><strong>'+label+' · 选出最佳五张</strong><em>亮起的牌入选，暗下的牌没用到</em><span>'+legend+'</span></header>'+
      '<div class="duel-labels" aria-hidden="true"><b>玩家与牌型</b><div><b>底牌</b><b>公共牌</b></div><i></i><div><b>最佳五张</b><b>用牌张数</b></div></div>'+
      '<div class="duel-grid">'+rows.map(line).join('')+'</div>'+
      '<footer><b>'+headline.replaceAll(' > ',' ＞ ')+'</b><span>'+why+'</span><span class="pick-instruction"></span></footer>'
  }
  function pushPots(view,mode){
    clearTimeout(timer)
    lockAction(true)
    const pause=$('poolControls').querySelector('[data-do=pausePots]')
    pause.textContent='暂停'
    pause.setAttribute('aria-pressed','false')
    const steps=PokerPotFlight.plan(game,view.pools)
    distributing=PokerPotFlight.play($('stage'),steps,{
      contests:PokerShowdown.poolHands(game),renderHands:poolMatchup,
      fmt,who,pile,motion,showPicks:pref.showPicks,quick:mode==='live'&&fastForwarding(),
      sound:kind=>{if(!watching())audio.play(kind)},
      arrive:winners=>{if(!watching())reactions.action({winners},pref.speed)},
      finish:skipped=>{
        cancelPots()
        if(mode==='example'){
          brief(10)
          previewAllIn(4)
          return open('poolExample')
        }
        render()
        // 桌上已完整演示过，或玩家选了直接结算，弹窗都直接显示最终牌型。
        if(mode!=='watch'||skipped)open(mode==='repeat'||view.split?'details':'result',0,undefined,false)
      }
    })
  }
  function render(cue,playMode=''){
    if(!game)return waitingRoom()
    if(reading||distributing)return
    const stage=$('stage')
    stage.classList.remove('waiting','dealing')
    const payout=game.done&&(playMode||cue&&!watching()&&'live')
    stage.classList.toggle('paying',!!payout)
    stage.classList.toggle('guided',!!lesson)
    stage.classList.toggle('competing',competing())
    const me=hero(), v=game.view(0), l=v.legal
    const {name,detail,made,change}=currentHand(v)
    const street=H.STREETS[game.street]
    $('stage').classList.toggle('end',game.done)
    const mode='第 '+game.hand+' 手 · '+(pref.strength==='strong'?'加强':'标准')
    $('stage').classList.toggle('watching',!!watching())
    $('stage').classList.toggle('practice',!!review?.practice)
    const historyButton=$('stage').querySelector('[data-do="history"]')
    historyButton.title=review?'学习记录':'本手记录与学习回放'
    historyButton.setAttribute('aria-label',historyButton.title)
    $('tableInfo').innerHTML=lesson?'<strong>新手教程</strong><b>'+street+'</b><span>'+(lesson.practiceRaise?'再加注练习':'自主练习')+'</span>'+btn('teaching','课程目录')+btn('home','退出教程'):
      review?reviewTitle(street):competing()?matchHeader(street):'<strong>自由练习</strong><b>'+street+'</b><span>'+mode+'</span>'
    const timeline=PokerLesson.timeline(game)
    roundGuide(timeline)
    const badges=watching()||!timeline.order.length?[]:timeline.badges
    if(!review&&timeline.order.length)$('tableInfo').insertAdjacentHTML('beforeend',
      btn('turns','行动顺序 <span class="order-key">第 '+(timeline.played.length+1)+' 步</span>')+
      (mine()?btn('pause',pref.manual?'✓ 逐个看':'逐个看','','aria-pressed="'+pref.manual+'" title="'+
        (pref.manual?(fast?'恢复快进':'切回自动行动'):'让对手等你点名再行动')+'"')+fastButton(true):''))
    $('seats').innerHTML=game.players.slice(1).map(p=>seat(p,badges[p.id],timeline.latest[p.id])).join('')
    const view=drawPots(game,!!payout)
    const lit=(lesson||pref.hints)&&!me.fold
    $('board').innerHTML=game.board.map(c=>card(c,lit&&made.includes(c))).join('')||'<i class="placeholder"></i>'.repeat(3)
    $('heroCards').innerHTML=me.cards.map(c=>card(c,lit&&made.includes(c))).join('')
    $('heroCards').classList.toggle('out',me.fold)
    const prior=lit&&change?'<small>'+change+'</small> ':''
    $('heroInfo').innerHTML='<div class="wallet '+(mine()?'focus':'')+(game.done&&!lesson&&!review&&!me.stack?' empty':'')+'">'+marker(0)+playerLabel(me)+orderBadge(badges[0])+'</div>'+
      actionTag(timeline.latest[0],true)+'<div class="rank-tag"><b>'+prior+name+'</b><span>'+(detail||v.cards.map(face).join(' '))+'</span></div>'
    let buttons='',msg='',sub=''
    if(watching()){
      ;[buttons,msg,sub]=reviewControls()
    }else if(game.done){
      buttons=settlementButton()+(review?
        (review.saved?btn('seeBranch','回放分支','green'):'')+btn('origin','回到原局','gold'):
        (archived?btn('study','复盘本手','green'):'')+nextButton())
      msg=game.result.winners.length>2?'多人分得底池':outcome()
      const best=game.result.hands[game.result.winners[0]],refund=game.result.refunds[0]
      sub=(best&&game.result.winners.length===1?best.name+' · ':'')+
        (refund?'未跟注部分退回 '+refund+' · ':'')+'我的净变化 '+sign(me.gain)
    }else if(mine()){
      const callLabel=l.check?'过牌':l.call===me.stack?'全下 '+l.call:'跟注 '+l.call
      const following=timeline.order[1]
      const after=following===undefined?'第 '+(timeline.played.length+1)+' 步':'接着 '+who(following)
      buttons='<span class="now your-step">轮到你了<small>'+after+'</small></span>'+btn('fold',bilingual('弃牌'))+btn('call',bilingual(callLabel),'green')+
        btn('raise',bilingual(game.target?'加注':'下注'),'gold',l.canRaise?'':'disabled')
      if(pref.hints)[msg,sub]=turnHint(v)
    }else {
      if(game.runningOut)buttons='<span class="now small">发公共牌</span>'+fastButton()
      else if(pref.manual){
        buttons=btn('pause',fast?'恢复快进':'恢复自动')+btn('step',single?'正在行动…':'看 '+who(game.actor)+' 行动 ›','gold',single?'disabled':'')
      }else buttons=btn('pause','暂停 · 逐个看','green')+fastButton()
      if(pref.hints){
        if(pref.manual&&!game.runningOut)msg='逐个看 · 每点一次只走一步'
        else if(me.fold)msg=fast?'已弃牌，正在快进':'已弃牌，可以快进'
        else if(lastAction)msg=lastAction.street+' · 已'+lastAction.action
        else msg=game.runningOut?'自动发完公共牌':'观察其他人的动作'
        const note=lastAction?lastAction.why:'本轮已投 '+me.bet
        sub=note+(game.runningOut?' · 等待摊牌':' · 本手共投 '+me.paid)
      }
    }
    if(lesson&&game.done)buttons=settlementButton()+btn('dealLesson','再练一次','green')+btn('start','自由练习','gold')
    $('buttons').innerHTML=buttons
    displayFeedback(msg,sub)
    if(payout){
      // 引擎已结算。先只显示退回后的余额，再按每个池的实际分配逐步加回。
      $('tableInfo').innerHTML='<strong>'+(payout==='example'?'第 7 课 · 分池示例':watching()?'回放 · 分配筹码':'第 '+game.hand+' 手 · 分配筹码')+
        '</strong><b>'+view.pools.length+' 个池</b>'
      for(const p of game.players){
        if(!p.out)stage.querySelector(p.id?'.s'+p.id+' .plate strong':'.wallet strong').textContent=p.stack-game.result.wins[p.id]
      }
      stage.querySelectorAll('.won,.empty').forEach(el=>el.classList.remove('won','empty'))
      if(cue)cue={...cue,winners:[],round:'',sound:''}
      if(coaching)$('liveTips').innerHTML='<section><h3>分配筹码</h3><p>先分主池，再按顺序分边池。每个池只比较有资格的玩家。无人跟上的筹码已退回。</p></section>'
    }
    const ready=()=>{
      boardFlight=null
      stage.classList.remove('serving')
      fx.point($('turnArrow'),watching()||game.done?-1:game.actor,motion()&&!cue?.start&&!cue?.quick&&!fastForwarding(),pref.speed===240&&!pref.manual?205:360)
      reactions.attend(watching()||game.done||game.runningOut||(fastForwarding()&&game.actor>0)?-1:game.actor,pref.speed)
      if(cue)reactions.think(cue,game.actor,PokerLesson.actionDelay(game,pref.speed,!!lesson,fastForwarding()))
      if(cue)present(cue)
      if(payout)return pushPots(view,payout)
      showGuide()
      updateDock()
      schedule()
    }
    reactions.action(cue,pref.speed)
    if(cue?.added&&!cue.start){
      stage.classList.add('serving')
      camera.serve()
      boardFlight=PokerDealing.boardDeal(stage,cue.added,audio.play,ready)
    }else ready()
  }
  function readingControls(){
    $('buttons').innerHTML=pref.manual?'<span class="now small">逐个看 · 已行动</span>':
      btn('pause','暂停 · 逐个看','green')+fastButton()
  }
  function lockAction(locked){
    for(const node of document.querySelectorAll('#tableInfo,.floating-actions,#guide,#dock,#stage .head-right [data-do=settings],#stage .head-right [data-do=history]'))node.inert=locked
  }
  const followOpponent=()=>game&&game.actor>0&&!game.done&&!game.runningOut&&!watching()&&
    !opening&&!distributing&&!dialog&&pref[cameraKey()]&&!fastForwarding()
  function releaseAction(){
    if(!followOpponent())camera.reset()
    reading=null
    $('stage').classList.remove('reading')
    delete $('stage').dataset.action
    lockAction(false)
  }
  function showAction(display,before,voiceMs){
    // 引擎已完成这一手动作。画面仍停在刚行动的人，公共牌、下一席和结算等停留结束才更新。
    const pullBack=camera.hold(display,voiceMs,followOpponent())
    const {actor,street}=before,{title,all,kind,action,after,hold,cost}=display
    const stage=$('stage'),note=$('actionNote')
    reading=display
    $('feedback').querySelector('.learn-tip')?.remove()
    updateCoachButton()
    stage.classList.add('reading')
    stage.dataset.action=kind
    lockAction(true)
    $('turnArrow').getAnimations?.().forEach(a=>a.cancel())
    const steps=game.roundActions[street],entry=steps.at(-1)
    // 最后一人出手时引擎可能已换轮或分池。停留结束前保持出手当时的金额。
    const place=actor?stage.querySelector('.s'+actor):$('heroInfo')
    place.querySelector('.player-line strong').textContent=display.stack
    place.querySelector('.round-bet b').textContent=display.bet
    if(actor){
      place.querySelector('.move').outerHTML=actionTag(entry)
    }else{
      place.querySelector('.hero-action')?.remove()
      place.insertAdjacentHTML('beforeend',actionTag(entry,true))
      if(kind==='fold')$('heroCards').classList.add('out')
    }
    if(PokerPotView.split(game)||after.refund)drawPots(PokerPotFlight.atAction(game,after.refund))
    else{
      $('potValue').querySelector('b').textContent=display.pot
      if(kind==='fold'){
        const label=$('potValue').querySelector('.contenders')
        if(label){
          const count=game.alive.length
          if(count<3)label.remove()
          else label.textContent=count+' 人争池'
        }
      }
    }
    const step=steps.length
    const result=kind==='fold'?'退出本手':kind==='check'?'不投筹码':(all?'全下 All-in · ':'')+'本次投入 '+cost
    const next=game.done?'本手结束':game.runningOut?'继续发公共牌':after.added?'本轮结束':'接着 '+who(game.actor)
    if(coaching)$('liveTips').innerHTML='<section><h3>'+H.STREETS[street]+' · 第 '+step+' 步</h3>'+
      '<p class="big">'+who(actor)+' · '+bilingual(title)+'</p><p>'+result+'，还剩 '+display.stack+' 枚。</p><p>'+next+'</p></section>'
    note.hidden=false
    note.innerHTML='<div class="action-result"><span><b>第 '+step+' 步 · '+who(actor)+'</b><strong>'+bilingual(title)+'</strong></span>'+
      '<span><small>'+result+'</small><small>'+next+'</small></span><i aria-hidden="true"></i></div>'
    readingControls()
    if(actor)action.contact=PokerGestures.timing[kind==='bet'?'raise':kind].contact
    reactions.action(action,pref.speed)
    present(action)
    display.finish=fx.holdAction(hold,motion()?note.querySelector('i'):null,()=>{
      if(reading!==display)return
      releaseAction()
      render(after)
    },pullBack)
  }
  function advance(move,n){
    single=false
    const before=fx.snapshot(game),skipping=fastForwarding()
    let label
    if(game.runningOut)game.dealStreet()
    else label=game.act(move,n)
    if(game.done&&!lesson){
      if(competing()){
        M.track(stats,game)
        if(game.complete)finishMatch()
      }
      if(review)review.saved=library.finish(game,review.row,review.at)
      else archived=library.finish(game)
      if(!(review?review.saved:archived))toast('本次记录未保存')
    }
    const cue=fx.cues(before,game,move,skipping)
    const voice=announce(before.actor,fx.decision(before,move,n),skipping)
    // 快进默认保持 680 毫秒。主动选了快进报金额时，只在读数字时保留该席的行动条。
    const display=fx.actionDisplay(before,cue,move,n,label,skipping?240:pref.speed,skipping&&!voice?.amount)
    if(display){
      if(voice?.amount)display.hold=Math.max(display.hold,Math.ceil(voice.duration)+80)
      showAction(display,before,voice?.duration)
    }else render(cue)
  }
  const paused=()=>!game||opening||boardFlight||distributing||reading||(pref.manual&&game.actor>0&&!single)||dialog||watching()||game.done||mine()||document.hidden
  function playDecision(){
    if(review||paused()||!opponents.ready)return
    const id=game.actor,v=game.view(id),name=H.NAMES[id]
    const {source,reason,move}=opponents.take(v,pref.strength)
    const action=move[0]==='call'&&v.legal.check?'check':move[0]
    const line=pref.talk&&!fastForwarding()&&!spoken.has(id)&&!$('tableTalk').textContent?PokerOpponents.phrase(id,action):''
    if(line){
      spoken.add(id)
      flash('tableTalk',name+'  「'+line+'」',2300)
    }
    const detail=reason?reason+'，本地接管':source
    notes.set(game.log.length,detail+(line?' · 「'+line+'」':''))
    const alertKey=reason.includes('次数')||reason==='模型已暂停'?reason:id+reason
    if(reason&&reason!=='本手暂停'&&!alerts.has(alertKey)){
      alerts.add(alertKey)
      toast(name+' · '+detail)
    }
    advance(...move)
  }
  function schedule(){
    clearTimeout(timer)
    if(reading||boardFlight)return
    if(followOpponent()&&!document.hidden)camera.focus(game.actor,pref.speed===240&&!pref.manual,single)
    else camera.reset()
    const current=$('actionNote').querySelector('.present')
    current?.getAnimations?.().forEach(a=>a.cancel())
    if(paused())return
    if(!review&&opponents.pending){
      if(opponents.ready)timer=setTimeout(playDecision,0)
      return
    }
    const delay=single?220:PokerLesson.actionDelay(game,pref.speed,!!lesson,fastForwarding())
    if(current&&motion()&&!single&&!fastForwarding())current.animate?.(
      [{backgroundSize:'100% 3px'},{backgroundSize:'0% 3px'}],{duration:delay,fill:'forwards'})
    timer=setTimeout(()=>{
      if(paused())return
      if(game.runningOut)advance()
      else if(lesson)advance(...PokerLesson.reply(game,lesson.practiceRaise))
      else if(review)advance(...AI.choose(game.view(game.actor),game.rng,pref.strength))
      else opponents.begin(game.view(game.actor),()=>{
        if(dialog==='settings')showUsage()
        playDecision()
      })
    },delay)
  }
  function closeBet(){
    const previous=raiseContext,refresh=lesson&&previous
    $('raise').hidden=true;raiseContext=null
    if(previous&&pref.hints&&mine())displayFeedback(...turnHint(previous))
    if(previous&&coaching&&learning)refreshStudy()
    if(refresh)showGuide()
  }
  function act(move,n) {
    if(watching()||!mine()||dialog)return
    if(!review)followup.reset()
    const before=game.view(0),preset=raiseContext?$('raise').dataset.size:''
    lastAction=tips.receipt(before,move,n)
    closeBet()
    if(lesson)lesson.notes.push(PokerLesson.explain(before,move,n,preset))
    advance(move,n)
  }
  function restart(which){
    if(opening||boardFlight||distributing)return
    camera.reset()
    clearTimeout(timer)
    archived=null;single=false
    followup.reset()
    opponents.newHand()
    notes.clear();spoken.clear();alerts.clear()
    for(const id of ['tableTalk','roundCue','potChange'])flash(id,'',0)
    closeBet();clearTimeout(tipTimer);$('toast').hidden=true;lastAction=null
    if(which!=='next')fast=false
    lesson=which==='dealChallenge'||which==='dealLesson'?{notes:[],practiceRaise:which==='dealChallenge'||!!lesson?.practiceRaise}:null
    $('brief').hidden=$('guide').hidden=true
    $('briefText').replaceChildren()
    $('guide').replaceChildren()
    if(which==='next')game.start()
    else {
      const match=which==='tournament'
      stats=match?M.fresh():null
      finalReport=null
      game=lesson?PokerLesson.create():new replay.Game({match,tutorial:false,firstButton:3})
    }

    // 开局动画结束以前，页面不渲染手牌正面、不接受下注，也不调度对手。
    const stage=$('stage'),resumeCoach=coaching
    coaching=false
    updateDock()
    stopVoice()
    reactions.clear()
    $('actionNote').hidden=true
    opening={skip:null}
    stage.className='dealing'
    const locked=stage.querySelectorAll('.head-right [data-do="history"],.head-right [data-do="settings"]')
    locked.forEach(b=>b.disabled=true)
    $('opening').hidden=false
    $('tableInfo').innerHTML='<strong>'+(lesson?'新手教程':game.match?'标准比赛':'自由练习')+'</strong><b>第 '+game.hand+(game.match?' / '+M.hands:'')+' 手</b><span>盲注 '+blinds(game.bb)+'</span>'+
      (game.match&&game.hand>1&&(game.hand-1)%M.level===0?'<span class="refilled">盲注翻倍</span>':'')
    if(which==='next'){
      const refilled=game.players.filter(p=>!game.stacks[p.id]&&!p.out).map(p=>p.id?p.name:'你')
      if(refilled.length)$('tableInfo').insertAdjacentHTML('beforeend','<span class="refilled">'+(refilled.length>2?refilled.length+' 人':refilled.join('、'))+
        ' 已'+(refilled.length>1?'各':'')+(game.match?'启用备用 '+fmt(M.reserve):'补 1,000')+'</span>')
    }
    $('seats').innerHTML=game.players.slice(1).map(p=>seat(p)).join('')
    $('heroInfo').innerHTML='<div class="wallet">'+marker(0)+playerLabel(hero())+'</div>'
    for(const id of ['buttons','feedback','heroCards','board','potValue'])$(id).replaceChildren()
    const reveal=flip=>{
      opening=null
      locked.forEach(b=>b.disabled=false)
      $('opening').hidden=true
      $('pack').replaceChildren()
      coaching=resumeCoach&&desktop.matches
      render(fx.cues(null,game))
      if(motion())PokerDealing.liftHand(stage,flip)
    }
    // 最后一张落桌后自动翻开玩家底牌，跳过动画也只触发一次。
    const speed=lesson?680:fastForwarding()?240:pref.speed
    opening.skip=PokerDealing.deal(stage,game.button,speed,audio.play,reveal,reactions.receive,game.dealOrder)
  }
  function showBet(){
    if(!$('raise').hidden){closeBet();return}
    const l=game.legal()
    if(!mine()||!l.canRaise)return
    const name=game.target?'加注至':'下注'
    raiseContext=game.view(0)
    const a=PokerLesson.limits(raiseContext,game.lastFull,game.roundActions[game.street])
    const rule=(a.short?'完整额 ':game.target?'最低加到 ':'最低下注 ')+a.equation
    $('raise').innerHTML='<header><b>'+name+' · 本轮总额</b>'+btn('allInGuide','何时全下？','allin-link')+'<input id="amount" type="number" aria-label="本轮总额" min="'+l.min+'" max="'+l.max+'" value="'+l.min+'">'+btn('cancelBet','取消')+'</header>'+
      btn('wagerMath','<span>'+a.high+'<b>怎么算？</b></span><span>'+rule+'<small>'+(a.short?'仅全下到 ':'上限 ')+a.max+'</small></span>','min-rule')+
      '<input type="range" id="slider" aria-label="调整下注额" min="'+l.min+'" max="'+l.max+'" value="'+l.min+'">'+
      '<div class="quick">'+btn('minimum',bilingual('最小'))+btn('half',bilingual('半池'))+btn('pot',bilingual('满池'))+btn('all',bilingual('全下'))+'</div>'+
      '<div class="row"><span id="cost" role="status"></span>'+btn('confirm','确认','gold','id="confirm"')+'</div>'
    $('raise').hidden=false;updateBet(l.min)
  }
  function updateBet(to,typed=false,mode=''){
    if(!raiseContext)return
    $('raise').dataset.size=mode
    for(const b of $('raise').querySelectorAll('[data-do=half],[data-do=pot]'))b.setAttribute('aria-pressed',String(b.dataset.do===mode))
    const {min,max}=raiseContext.legal
    if(!typed)$('amount').value=Math.min(max,Math.max(min,to))
    const n=Number($('amount').value),ok=Number.isInteger(n)&&n>=min&&n<=max
    if(learning&&coaching)refreshStudy(mode==='half'||mode==='pot'?mode:n)
    $('slider').value=n
    $('confirm').disabled=!ok
    if(lesson)showGuide()
    if(!ok){
      $('confirm').textContent='确认'
      $('cost').textContent='请输入整数 '+min+' 至 '+max
      if(pref.hints)displayFeedback('还没扣筹码',$('cost').textContent)
      return
    }
    const {label,cost,left,note}=tips.wager(raiseContext,n)
    $('confirm').textContent=label
    $('cost').textContent=n+' − 已投 '+raiseContext.bet+' = 再投 '+cost
    if(pref.hints){
      const size=mode?PokerLesson.potSize(raiseContext,mode):null
      const a=PokerLesson.limits(raiseContext,game.lastFull,game.roundActions[game.street])
      displayFeedback('确认后再投 '+cost+'，还剩 '+left,size?size.formula+size.cap:note,a.hint)
    }
  }
  function updateCoachButton(){
    const button=$('openCoach'),demo=competing()&&mine()&&!coaching
    button.classList.toggle('ask-play',demo)
    button.innerHTML=ico('cap')+(demo?'AI 会怎么打？'+ico('chevron'):coaching?'收起 AI 教练':'AI 教练')
    button.title=demo?'看 AI 拿到你这手牌时的选择和原因':coaching?'收起 AI 教练':'打开 AI 教练'
    button.setAttribute('aria-expanded',String(coaching||dialog==='coach'))
  }
  function updateDock(){
    $('layout').classList.toggle('coaching',coaching)
    $('dock').hidden=!coaching
    updateCoachButton()
    if(!coaching)return
    if(!$('dock').firstChild)$('dock').innerHTML='<div class="title line"><h2>'+ico('cap')+'AI 教练</h2>'+btn('dockClose',ico('close'),'plain','aria-label="收起教练"')+'</div><div id="liveTips"></div>'
    $('liveTips').innerHTML=coach(true)
    if((competing()||learning)&&mine())$('dock').scrollTop=0
    showAnswer()
  }
  desktop.addEventListener('change',()=>{
    if(!desktop.matches&&coaching){coaching=false;updateDock()}
  })
  function showAnswer(fresh=false){
    if(review)return
    const box=(dialog==='coach'?$('panel'):coaching?$('dock'):null)?.querySelector('.why')
    if(!box||!mine())return
    const {controller,answer,error}=followup.state
    const ask=box.querySelector('button'),note=box.querySelector('small'),reply=box.querySelector('p')
    ask.hidden=!!answer&&!error
    ask.disabled=!!controller
    ask.textContent=controller?'正在提问，可继续行动…':error?'重新提问':modelEnabled?'问模型 · 为什么？':competing()?'看本轮筹码怎么算':'为什么？'
    note.textContent=error?error+'，已显示本地讲解。':!modelEnabled?'本地讲解':
      answer?'模型回答 · 仅供参考':controller?'正在等待模型回答':'点击会将你的底牌、公开局势和本地估算发给模型，可能计费。'
    reply.hidden=!answer
    reply.textContent=answer||''
    if(fresh&&answer)box.scrollIntoView({block:'nearest'})
  }
  function demonstration(v,data){
    if(!competing()||!data)return ''
    const actions=game.roundActions[v.street]
    const key=JSON.stringify([v,pref.strength,actions,estimate])
    if(exampleKey!==key){
      exampleAdvice=PokerCoach.demonstrate(v,pref.strength,{actions,odds:data.odds})
      exampleKey=key
    }
    if(!exampleAdvice)return ''
    const {label,detail,reasons,analysis=[]}=exampleAdvice
    return '<section class="demo-play" aria-live="polite" aria-atomic="true">'+
      '<header><h3>AI 会怎么打？</h3><small>稳健型 · '+(pref.strength==='strong'?'加强':'标准')+'</small></header>'+
      '<div class="demo-move"><b>'+bilingual(label)+'</b>'+tiny(v.cards)+'</div>'+
      '<p>'+detail+'</p><h3>为什么这样打</h3><ol>'+reasons.map(s=>'<li>'+s+'</li>').join('')+'</ol>'+
      '<small>只看你的底牌和公开信息，由你决定。</small></section>'+
      PokerField.projection(data)+
      '<div class="read-play"><header><h3>这手怎么想</h3>'+btn('allInGuide','能全下吗？','allin-link')+'</header>'+
      analysis.map(({title,text})=>'<article><b>'+title+'</b><p>'+text+'</p></article>').join('')+
      '<small>假设对手随机拿牌，未计入后续下注。</small></div>'
  }
  function refreshStudy(selection){
    const area=(dialog==='coach'?$('panel'):$('dock')).querySelector('.size-study')
    const d=currentStudy()
    if(!area||!d)return
    const host=area.parentElement,expanded=area.querySelector('details[open]')
    area.outerHTML=PokerField.comparison(d,selection)
    if(expanded)host.querySelector('.size-study details')?.setAttribute('open','')
    if(typeof selection==='string')host.querySelector('.size-result')?.classList.add('changed')
  }
  function switchCoach(study){
    learning=study
    if(dialog==='coach'){
      open('coach')
    }else if(desktop.matches){
      coaching=true
      updateDock()
      $('dock').scrollTop=0
    }else open('coach')
  }
  function coach(docked=false){
    const v=game.view(0),l=v.legal,h=currentHand(v)
    const data=currentStudy()
    const tabs=data?'<div class="coach-tabs">'+
      btn('coachTab',competing()?'AI 会怎么打？':'行动分析','','aria-pressed="'+!learning+'"')+
      btn('learn','实战课','','aria-pressed="'+learning+'"')+'</div>':''
    if(data&&learning){
      const selected=raiseContext?Number($('amount').value):undefined
      return tabs+PokerField.render(data,tiny,selected)+(docked?'':btn('close','返回牌桌行动','wide green'))
    }
    const {name,detail}=h
    let tip='',money='',more=''
    if(!v.cards.length)tip='先交盲注，再开始行动。'
    else if(game.done)tip=outcome()+'。这一手你的净变化为 '+sign(hero().gain)+' 枚筹码。'
    else if(hero().fold)tip='本手已弃牌。后续公共牌不会改变你弃牌时的选择。'
    else if(game.runningOut)tip='下注已经结束。发完剩余公共牌后，大家亮牌比大小。'
    else if(watching()&&game.actor<0)tip='本轮行动结束。可以先看一下各席剩余的筹码。'
    else if(review&&l)tip=PokerCoach.explain(v)+' '+tips.choice(v)[1]
    else if(!l)tip=hero().stack?'轮到其他玩家行动。留意他们的下注金额和剩余筹码。':'你已经全下，后面不用再投入筹码。'
    else {
      const price=AI.price(v)
      const [costLabel,leftLabel]=l.check?['过牌花费','过牌后剩']:l.call===v.stack?['全下投入','全下后剩']:['需跟注','跟注后剩']
      money='<div class="stats"><div>底池<b>'+v.pot+'</b></div><div>'+costLabel+'<b>'+l.call+'</b></div><div>'+leftLabel+'<b>'+(v.stack-l.call)+'</b></div></div>'
      if(l.check)tip='现在可以免费过牌，仍有机会赢下底池。如果后面有人下注，你还可以再做选择。'
      else if(l.call<l.due)tip='跟齐还需 '+l.due+' 枚。你可以弃牌或全下 '+l.call+' 枚。按目前的投入，全下后可争夺 '+price.contest+' 枚。'
      else tip='跟注需投入 '+l.call+' 枚。'+(v.stack===l.call?'这会让你全下。':'弃牌后不能赢得本手底池。')
      estimate=data?.share??AI.estimate(v)
      more='<div class="why"><div role="status"><small></small><p hidden></p></div>'+btn('why','为什么？','wide green')+'</div>'
      if(!competing()){
        more+='<section><h3>如何看这一手</h3><p>'
        if(h.type===2)more+='你有两对。三条及更强的牌都能击败你。'
        else if(h.type>=3)more+='目前是'+name+'。相同牌型还要比较点数。'
        else if(!v.board.length)more+='还没发公共牌。起手两张牌只决定当前起点。'
        else more+='目前是'+name+'。注意公共牌能否让对手组成顺子或同花。'
        more+='</p></section>'
      }
    }
    const demo=demonstration(v,data)
    const hand=demo?'<section class="demo-hand"><h3>当前牌型　<strong>'+name+'</strong></h3>'+
      (v.board.length?tiny([...v.cards,...v.board])+'<p>'+detail+'</p>':'')+'</section>':
      '<section><h3>当前牌型</h3><b class="big">'+name+'</b><p>'+(detail||v.cards.map(face).join(' '))+'</p>'+tiny([...v.cards,...v.board])+'</section>'
    const heading=demo?(l.check?'如果选择过牌':'如果选择跟注'):review?'本地复盘':'行动提示'
    const allInHelp=!demo&&mine()&&!watching()?btn('allInGuide','这手能全下吗？','wide'):''
    return tabs+(demo||(data?PokerField.projection(data):''))+hand+'<section><h3>'+heading+'</h3>'+money+'<p>'+tip+'</p></section>'+allInHelp+more+btn('book','查看牌型表','wide')+(docked?'':btn('close',watching()?'返回回放':mine()?'返回牌桌行动':'返回牌桌','wide green'))
  }
  function book(){
    const current=game&&(lesson||pref.hints)?currentHand(game.view(0)).type:undefined
    return '<p>由强到弱，从两张手牌与五张公共牌中任选最佳五张。花色没有大小。</p>'+guide.map(([cards,desc],i)=>'<div class="guide '+(current===9-i?'chosen':'')+'"><b>'+(i+1)+'　'+H.HANDS[9-i]+'</b>'+(current===9-i?' <strong>· 当前</strong>':'')+tiny(cards.split(' '))+'<small>'+desc+'</small></div>').join('')+btn(['coach','result'].includes(previous)?previous:'close','返回','wide')
  }
  function currentHand(v){
    return v.cards.length?tips.hand(v):{name:'等待发牌',made:[]}
  }
  function reviewTitle(street){
    const {row,steps,index,branch,practice,saved}=review
    const base='原局 #'+row.id
    const title=practice?(game.done?(saved?'分支 '+saved.no+' 已保存':'分支未保存'):'分支练习'):(branch?'分支 '+branch.no+' 回放':'原局回放')
    const status=practice?'未知牌重抽 · 本地对手':('第 '+(index+1)+' 步')
    const at=steps[index].decision
    const marked=row.marks.includes(at)
    const star=!practice&&!branch&&at!==undefined?
      btn('mark',marked?'★ 已标记':'☆ 标记复习','','aria-pressed="'+marked+'"'):''
    return '<strong>'+title+'</strong><b>'+street+'</b><span>'+base+' · '+status+'</span>'+star+
      (practice&&!game.done?btn('origin','退出练习'):branch?btn('origin','回到原局'):'')+btn('live',review.live.game?'返回实战':'返回首页')
  }
  function reviewControls(){
    const {steps,index,branch}=review,step=steps[index],v=game.view(0)
    const canTry=!branch&&step.decision!==undefined
    const buttons=btn('back','上一步','',index?'':'disabled')+
      (game.done?settlementButton('green'):btn('forward','下一步','green'))+
      btn('decision',review.marked?'下一标记':'我的决策')+
      (canTry?btn('retry','从此重试','gold'):'')
    let title=step.lines[0],sub=step.lines.slice(1).join(' · ')
    if(game.done){
      title=outcome()
      sub='我的净变化 '+sign(hero().gain)+' · 底池 '+v.pot
    }else if(step.decision!==undefined){
      sub=branch&&branch.at===step.decision?'分支起点 · ':'轮到你 · '
      sub+=tips.choice(v)[0]
    }else if(step.played!==undefined){
      const m=step.played,prior=steps[index-1].table.view(0)
      const receipt=tips.receipt(prior,typeof m==='number'?'raise':m,m)
      sub=sub||receipt.why
    }else if(!sub){
      sub=game.runningOut?'已亮牌，等待剩余公共牌':!v.cards.length?'等待交完盲注':
        mine()?'教学局自动行动':game.actor<0?'本轮行动结束':'接下来轮到 '+H.NAMES[game.actor]
    }
    return [buttons,title,sub]
  }
  function shelf(){
    const saved=library.temporary?'浏览器未能保存，新增记录仅在本页可用。':'仅存于此浏览器。'
    let s='<p>'+saved+'保留最近 '+replay.limit+' 手已结算原局，每手保留最近 '+replay.branchLimit+' 个练习分支。</p>'+
      '<small>“我的决策”会跳到你行动前。可在原局标记复习或重试，未知牌重新抽取，对手只用本地打法。练习不影响实战筹码。</small>'
    if(library.invalid)s+='<p>旧记录无法读取，可清空后重新记录。</p>'
    if(library.clearFailed)s+='<p>本页记录已清空。浏览器拒绝访问，请在浏览器中检查本地数据。</p>'
    if(!library.rows.length)s+='<p>还没有记录。完成一手后就能在这里复盘。</p>'
    for(const row of library.rows){
      const {id,original,marks,branches}=row
      const link=(label,action='',cls='',no=0)=>btn('watch',label,cls,'data-record="'+id+'" data-jump="'+action+'" data-branch="'+no+'"')
      s+='<section class="study-row"><div class="line"><b>原局 #'+id+' · '+(original.tutorial?'教学局':(original.reserves?'标准赛':'')+'第 '+original.hand+' 手')+'</b>'+tiny(original.cards)+'</div>'+
        '<div class="study-links">'+link('从头回放')+link('我的决策','first','green')+
        (marks.length?link('★ 复习 '+marks.length+' 处','marked'):'')+'</div>'
      if(branches.length){
        const steps=replay.frames(original)
        for(const b of branches){
          const i=steps.findIndex(step=>step.decision===b.at)
          s+=link('分支 '+b.no+' · 第 '+(i+1)+' 步（'+H.STREETS[steps[i].table.street]+'）回放','branch','wide',b.no)
        }
      }
      s+='</section>'
    }
    return s+(library.rows.length||library.invalid?btn('wipe','清空学习记录','wide'):'')+
      btn('close',review?'返回回放':'返回牌桌','wide green')
  }
  function cleanTable(){
    cancelPots()
    if(reading)releaseAction()
    if(dialog)close()
    camera.reset()
    stopVoice()
    reactions.clear()
    clearTimeout(timer)
    closeBet()
    $('raise').replaceChildren()
    $('panel').replaceChildren()
    $('dock').replaceChildren()
    for(const id of ['tableTalk','roundCue','potChange'])flash(id,'',0)
    clearTimeout(tipTimer)
    $('toast').hidden=true
    $('toast').textContent=''
    lastAction=null
    fast=false;single=false
  }
  function watch(row,branch=null,jump='',at=null){
    const steps=replay.frames(branch?branch.data:row.original)
    const live=review?.live||{game,lastAction,fast}
    let index=0
    if(jump==='first')index=steps.findIndex(s=>s.decision!==undefined)
    if(jump==='marked')index=steps.findIndex(s=>row.marks.includes(s.decision))
    if(jump==='branch'||jump==='origin')index=steps.findIndex(s=>s.decision===(branch?branch.at:at))
    cleanTable()
    review={live,row,branch,steps,index:Math.max(0,index),marked:jump==='marked'}
    seek(review.index)
    if(index<0)toast('本手没有需要你操作的步骤，已从头回放')
  }
  function seek(index){
    if(!review.steps[index])return
    const forward=index>review.index
    cancelPots()
    review.index=index
    game=review.steps[index].table
    if(!coaching)$('dock').replaceChildren()
    render(null,forward&&game.done?'watch':'')
  }
  function returnLive(){
    cleanTable()
    ;({game,lastAction,fast}=review.live)
    review=null
    render()
  }
  function studyAction(op,b){
    if(op==='study'&&archived){watch(archived,null,'first');return true}
    if(op==='watch'){
      const row=library.rows.find(r=>r.id===Number(b.dataset.record))
      if(row)watch(row,row.branches.find(br=>br.no===Number(b.dataset.branch)),b.dataset.jump)
      return true
    }
    if(op==='erase'){
      library.clear()
      archived=null
      if(review)returnLive()
      else render()
      open('library')
      return true
    }
    if(!review)return false
    const {steps,index,row,branch,saved}=review,step=steps[index]
    if(op==='live')returnLive()
    else if(op==='origin')watch(row,null,'origin',branch?.at??review.at)
    else if(op==='seeBranch'&&saved)watch(row,saved,'branch')
    else if(op==='back')seek(index-1)
    else if(op==='forward')seek(index+1)
    else if(op==='decision'){
      const targets=steps.map((s,i)=>s.decision!==undefined&&(!review.marked||row.marks.includes(s.decision))?i:-1).filter(i=>i>=0)
      const next=targets.find(i=>i>index)??targets[0]
      if(next===undefined)toast('本手没有需要你操作的步骤')
      else if(next===index)toast(review.marked?'仅这一处标记':'本手只有这一次决策')
      else seek(next)
    }else if(op==='mark'){
      library.toggle(row,step.decision)
      if(!row.marks.length)review.marked=false
      render()
    }else if(op==='retry'&&!branch&&step.decision!==undefined){
      cleanTable()
      review.at=step.decision
      review.practice=true
      game=replay.retry(step,row.original)
      render()
    }else return false
    return true
  }
  function history(){
    let s=btn('library','学习记录 · '+library.rows.length+' 手','wide green')+
      (archived?btn('study','复盘本手','wide'):'')+
      '<p>第 '+game.hand+' 手　·　小盲 '+game.sb+' / 大盲 '+game.bb+'</p>'+tiny([...hero().cards,...game.board])+roundSummary(),street=-1
    for(const [i,e] of game.log.entries()){
      if(street!==e.street){street=e.street;s+='<h3 class="topic">'+H.STREETS[street]+'</h3>'}
      const note=notes.has(i)?'<small>'+notes.get(i)+'</small>':''
      s+='<div class="history-row '+(e.text.startsWith('我 ')?'mine':'')+'">'+e.text+note+'</div>'
    }
    return s+btn('close','回到牌桌','wide')
  }
  function compareChoices(){
    const branch=review?.branch||review?.saved
    if(!branch||!game.done)return ''
    const {at,data,no}=branch
    const frame=review.steps.find(s=>s.decision===at)
    const v=frame.table.view(0)
    const explain=move=>{
      const raise=typeof move==='number'
      const cost=raise?move-v.bet:move==='call'?v.legal.call:0
      const {action}=tips.receipt(v,raise?'raise':move,move)
      return {action,cost}
    }
    const a=explain(review.row.original.moves[at]),b=explain(data.moves[at])
    const delta=b.cost-a.cost
    const row=(label,item)=>'<div class="line"><b>'+label+'</b><span>'+item.action+'</span><strong>余 '+(v.stack-item.cost)+'</strong></div>'
    return '<section class="comparison"><h3>'+H.STREETS[v.street]+' · 重试对照</h3><p>行动前底池 '+v.pot+'，你还剩 '+v.stack+' 枚。</p>'+
      row('原局',a)+row('分支 '+no,b)+'<p>'+(delta?'这次比原局'+(delta>0?'多':'少')+'投入 '+Math.abs(delta)+' 枚。':'两次投入相同。')+
      '</p><small>只比较这一步的投入。未知牌已重抽，单次输赢不能判断哪种选择更好。</small></section>'
  }
  function pip(c){
    return '<i class="pip'+red(c)+'">'+face(c).slice(0,-1)+'<span>'+suit[c[1]]+'</span></i>'
  }
  // 左边按实发顺序保留原牌。下方（或右边）的最佳五张仍按牌力排列。
  function originalCards(selection){
    if(!selection)return ''
    const group=(kind,label)=>'<div class="original-'+kind+'" role="group" aria-label="'+label+'"><small>'+label+'</small>'+
      selection[kind].map(({card:c,selected})=>{
        const desc=label+' '+face(c)+'，'+(selected?'入选':'未用')
        return '<i role="img" class="original-card '+(selected?'picked':'unused')+red(c)+'" data-card="'+c+
          '" aria-label="'+desc+'" title="'+desc+'">'+face(c).slice(0,-1)+'<span>'+suit[c[1]]+'</span></i>'
      }).join('')+'</div>'
    return '<div class="original-cards" data-board="'+selection.board.length+'">'+group('pocket','底牌')+group('board','公共牌')+'</div>'
  }
  // 牌面保留比牌的先后顺序。来源标签与金框分开，决胜牌也可以是一张公共牌。
  function fiveCards(sources,style,marks=[]){
    const tiles=sources.cards.map(({card:c,personal},index)=>{
      const key=marks.includes(c)
      const tile=style==='duel-cards'?card(c,key):style==='best'?pip(c):miniCard(c)
      const label=personal?'底牌':'公共牌'
      const slot=style==='sample'?tile:'<div class="pick-slot" data-face="'+c+'" data-place="'+(index+1)+'">'+tile+'</div>'
      return '<div class="source-card'+(key?' key':'')+'" data-source="'+(personal?'pocket':'board')+
        '" title="'+face(c)+' · '+label+'">'+slot+'<small class="source-tag">'+label+'</small></div>'
    })
    const count=style!=='duel-cards'?sources.summary:sources.used?
      sources.used+' 张底牌<br>＋ '+sources.shared+' 张公共牌':'5 张全是<br>公共牌'
    return '<div class="sourced-five"><div class="'+style+'">'+tiles.join('')+
      '</div><div class="source-count">'+count+'</div></div>'
  }
  function handLadder(left,right){
    const ranks=H.HANDS.slice().reverse().map((hand,i)=>
      '<span class="'+(left.type===9-i?'higher':right?.type===9-i?'lower':'')+'">'+hand+'</span>').join('')
    return '<div class="ladder"><b>强</b>'+ranks+'<b>弱</b></div>'
  }
  function winnerReveal(){
    const {id,pocket,hand,won,refund}=PokerShowdown.uncontested(game)
    const street=H.STREETS[game.street]
    const summary='<div class="verdict"><div class="pick-instruction"></div><div>'+street+'　·　其他人都已弃牌</div>'+
      '<h3>'+who(id)+' 赢得底池 '+fmt(won)+'</h3>'+
      '<p>最后一位留在牌局的人直接获胜，无需比牌。'+(refund?'另退回无人跟注的 '+fmt(refund)+' 枚。':'')+'</p></div>'
    if(!pocket.length)return summary+'<p class="legend">这手旧记录没有保存赢家的底牌，无法还原。</p>'+resultFooter()
    const cards='<article class="five pocket"><header><b>'+who(id)+'的底牌</b></header>'+
      '<div class="best">'+pocket.map(c=>'<div>'+pip(c)+'</div>').join('')+'</div></article>'
    let body
    if(hand){
      body='<div class="matchup solo"><article class="five dealt"><header><b>'+who(id)+'的原牌</b></header>'+
        originalCards(PokerShowdown.selection(hand,pocket,game.board))+'<div class="legend">'+
        (game.board.length===3?'只发了三张公共牌，五张牌全部用上':'亮起的牌入选，暗下的牌没用到')+'</div></article>'+
        '<b>→</b><article class="five awarded"><header><b>最佳五张</b><em>'+
        H.describe(hand)+'</em><span>'+hand.name+'</span></header>'+fiveCards(PokerShowdown.cardSources(hand,pocket),'best',hand.made)+'</article></div>'+
        handLadder(hand)
    }else{
      const [a,b]=pocket
      const start=a[0]===b[0]?'口袋对子 · '+H.label(H.rank(a)):a[1]===b[1]?'同花起手':'不同花色的起手牌'
      body='<div class="matchup solo">'+cards+'<article class="five short-hand"><header><b>'+start+'</b></header>'+
        '<p>这一手在翻牌前结束，公共牌还没发。只有两张底牌，暂时凑不出最佳五张。</p></article></div>'
    }
    return summary+body+resultFooter()
  }
  function resultFooter(){
    const r=game.result
    const paid=r.paid[0]-r.refunds[0],net=hero().gain
    const numbers='你实投 '+paid+'，共收下 '+r.wins[0]+'，'+(net>0?'净赢 '+net:net<0?'净输 '+(-net):'不赚不赔')
    const play=review?'':lesson?btn('dealLesson','再练一次','green')+btn('start','自由练习','gold'):nextButton()
    const refill=refillSummary()
    return (lesson?'<div class="last-lesson">'+btn('tactics','选择回顾')+'<span>你'+lesson.notes.at(-1).action+'。'+lesson.notes.at(-1).why+'</span>'+btn('teaching','课程目录')+'</div>':'')+
      (refill?'<div class="top-up">'+refill+'</div>':'')+
      '<footer><strong>'+numbers+'</strong>'+btn('book','牌型表')+btn('details','筹码怎么分？','green')+
      btn('close',review?'返回回放':'回到牌桌')+play+'</footer>'
  }
  function showdown(poolIndex,opponent,table=game){
    const example=table!==game
    const r=table.result,pools=PokerShowdown.pots(r),pool=pools[poolIndex]
    const first=pool.winners.includes(0)?0:pool.winners[0]
    const others=pool.eligible.filter(id=>id!==first)
    const second=others.includes(opponent)?opponent:others.includes(0)?0:others[0]
    const name=id=>id===0?'你':H.NAMES[id]
    const left=r.hands[first],right=r.hands[second]
    const tie=pool.winners.length>1
    const {headline,why,marks}=right?PokerShowdown.compare(left,right):
      {headline:'直接收池',why:'其他玩家已弃牌或没有参与这个边池，无需比牌。',marks:[[]]}
    const selector=(op,label,current,attr)=>btn(op,label,'','aria-pressed="'+current+'" '+attr)
    const poolsBar=pools.length>1?'<nav>'+pools.map((p,i)=>selector(example?'examplePool':'selectPool',p.label+' · '+p.amount,i===poolIndex,'data-pool="'+i+'"')).join('')+'</nav>':''
    const peopleBar=others.length>1?'<nav><span>与 '+name(first)+' 比牌</span>'+others.map(id=>
      selector(example?'exampleSeat':'selectSeat',name(id)+' · '+r.hands[id].name,id===second,'data-pool="'+poolIndex+'" data-seat-id="'+id+'"')).join('')+'</nav>':''
    const row=(id,i)=>{
      const h=r.hands[id],win=pool.winners.includes(id)
      const pocket=table.players[id].cards
      return '<article class="five'+(win?' awarded':'')+'"><header><b>'+name(id)+'</b><em>'+h.name+'</em>'+
        (win?'<span>'+(tie?'平分':'胜出')+'</span>':'')+'</header>'+
        originalCards(PokerShowdown.selection(h,pocket,table.board))+'<i class="pick-arrow" aria-hidden="true">→</i>'+
        fiveCards(PokerShowdown.cardSources(h,pocket),'best',marks[i])+'</article>'
    }
    const payout=pool.shares.map(([id,n])=>name(id)+(tie?' 分到 ':' 赢得 ')+n).join('，')
    const odd=tie&&pool.amount%pool.winners.length?'零头从庄位后按顺时针分给并列赢家。':''
    return poolsBar+'<div class="verdict"><div class="pick-instruction"></div><div>'+(pools.length>1?pool.label+' 共':'底池')+' '+pool.amount+'　·　'+payout+'</div>'+
      '<h3>'+headline+'</h3><p>'+why+odd+'</p></div>'+peopleBar+
      '<div class="matchup pick-rows">'+row(first,0)+(right?row(second,1):'')+'</div>'+
      '<div class="legend">左边亮起的牌组成右边的最佳五张，暗下的牌没用到'+(marks[0].length?'　·　金框标出决胜牌':'')+'</div>'+
      handLadder(left,right)+(example?
        '<footer>'+btn('poolExample','返回分池示例','green')+btn('close','返回第 7 课')+'</footer>':resultFooter())
  }

  function exampleTable(){
    return replay.frames(PokerLesson.poolExample).at(-1).table
  }
  function result(example=false){
    const table=example?exampleTable():game
    const body=PokerPayout.render(table,{btn,who,fmt,tiny,originalCards,example})
    if(example)return body+'<footer><strong>你的一对 A 最大，但只投了 30，所以只能赢主池。</strong>'+
      btn('showPoolExample','重看推筹')+btn('close','返回第 7 课','green')+'</footer>'
    const refill=refillSummary(true)
    const verdict=btn('result',table.result.show?'摊牌对比':'赢家亮牌','green')
    const back=btn('close',review?watching()?'返回回放':'返回分支':lesson?'返回教程':'回到牌桌')
    const extra=review?'':lesson?btn('tactics','选择回顾'):btn('history','看行动记录')
    const next=review?'':lesson?btn('dealLesson','再练一次','gold'):nextButton()
    return body+compareChoices()+(refill?'<div class="top-up">'+refill+'</div>':'')+
      '<footer>'+verdict+btn('repeatPots','重看推筹')+extra+back+next+'</footer>'
  }
  function showUsage(){
    if(!$('usage'))return
    const {used,limit,remaining}=opponents.status
    const left=Math.max(0,Math.min(remaining,limit-used))
    $('usage').textContent='本手已请求 '+used+' 次，还可用 '+left+' 次。服务上次报告剩余 '+remaining+
      ' 次，五席和多个页面共用。失败也计数，用完自动转本地。'
  }
  const samples=[{kind:'raise',amount:148},{kind:'call',amount:26},{kind:'bet',amount:40},{kind:'raise',amount:87},{kind:'call',amount:61}]
  function sampleLabel(){
    const {kind,amount}=samples[sampleSeat-1]
    return '试听 · '+H.NAMES[sampleSeat]+' '+({raise:'加注',call:'跟注',bet:'下注'})[kind]+
      (pref.amounts==='off'?'':(kind==='raise'?'到 ':' ')+amount)
  }
  function settings(){
    const flag=(k,n,checked=pref[k])=>'<label class="line setting">'+n+'<input data-setting="'+k+'" type="checkbox" '+(checked?'checked':'')+'></label>'
    const amountOptions=[['normal','快进时省略'],['always','所有速度'],['off','不报金额']].map(([v,n])=>'<option value="'+v+'" '+(v===pref.amounts?'selected':'')+'>'+n+'</option>').join('')
    const voiceOptions=[['all','全部六人'],['others','只听对手'],['off','关闭']].map(([v,n])=>'<option value="'+v+'" '+(v===pref.voices?'selected':'')+'>'+n+'</option>').join('')
    const model=mode==='mock'?'模拟模型':'模型'
    const styles=H.NAMES.slice(1).map((name,index)=>{
      const id=index+1
      const option=(key,text,off=false)=>'<option value="'+key+'" '+(opponents.kind(id)===key?'selected ':'')+(off?'disabled':'')+'>'+text+'</option>'
      return '<label class="line opponent"><b>'+name+'</b><small>'+AI.profiles[id].name+'</small>'+
        '<select data-seat="'+id+'" aria-label="'+name+' 的策略">'+option('local','本地')+option('example','示例策略')+
        option('model',opponents.enabled?model:'模型未启用',!opponents.enabled)+'</select></label>'
    }).join('')
    const info=mode==='model'?'选择模型后，该席行动时自动发送自己的底牌和公开局势，可能计费。':
      mode==='mock'?'模拟模型只访问本机测试服务，不计费。':'模型需单独启动后端。示例策略可离线试用。'
    const budget=opponents.enabled?'<label class="line setting">每手模型次数上限<select id="limit">'+
      PokerOpponents.limits.map(n=>'<option value="'+n+'" '+(n===opponents.status.limit?'selected':'')+'>'+(n?n+' 次':'暂停')+'</option>').join('')+
      '</select></label><small class="opponent-note" id="usage" role="status"></small>':''
    return '<section><h3>五位对手</h3><label class="line setting">本地对手难度<select id="strength">'+
      '<option value="strong" '+(pref.strength==='strong'?'selected':'')+'>加强</option>'+
      '<option value="standard" '+(pref.strength==='standard'?'selected':'')+'>标准</option></select></label>'+
      '<small class="opponent-note">加强档会根据位置、下注压力和成牌机会调整打法。难度只影响本地对手，下一次行动生效。</small>'+
      '<small class="opponent-note">'+info+'</small>'+styles+
      '<small class="opponent-note">只用各自的底牌和公开信息。示例策略按固定规则行动，未训练。刷新后全员恢复本地打法。</small>'+
      budget+flag('people','人物动作与表情')+btn('sculptures','查看卡通 3D 展厅','wide')+flag('camera','对手行动时拉近镜头',pref[cameraKey()])+
      '<small id="cameraHint" class="opponent-note">'+cameraHint()+'</small>'+
      flag('talk','牌桌短句')+'</section><section>'+flag('sound','牌桌音效')+
      '<div class="line volume"><label for="volume">音量</label><input id="volume" type="range" min="0" max="100" value="'+level()+'" aria-valuetext="'+level()+'%"><output id="volumeValue" for="volume">'+level()+'%</output></div>'+
      '<label class="line setting">英文行动语音<select id="voices">'+voiceOptions+'</select></label>'+
      '<label class="line setting">英文报金额<select id="amounts">'+amountOptions+'</select></label>'+
      '<small class="opponent-note">跟注报这次补多少，下注报投多少，加注报本轮加到多少。选「所有速度」时，快进也会等金额读完。</small>'+
      btn('hearVoice',sampleLabel(),'wide')+'</section>'+
      '<section>'+flag('hints','新手提示与牌型高亮')+
      flag('showPicks','七选五 · 逐张演示选牌')+
      '<small class="opponent-note">关闭后直接看最佳五张。减弱动效时，牌沿直线移动。</small>'+
      '<label class="line setting"><span>减弱界面动效 <small id="systemMotion" '+(reduced.matches?'':'hidden')+'>（跟随系统）</small></span><input id="reduce" type="checkbox" '+(motion()?'':'checked ')+(reduced.matches?'disabled':'')+'></label>'+
      '<label class="line setting">对手行动速度<select id="speed">'+[[5000,'慢速 · 5 秒'],[3000,'标准 · 3 秒'],[240,'快速 · 0.24 秒']].map(([v,n])=>'<option value="'+v+'" '+(v===pref.speed?'selected':'')+'>'+n+'</option>').join('')+'</select></label>'+
      flag('manual','逐个看 · 每次只让一人行动')+
      '<small class="opponent-note">自动时，电脑先行动的轮次标准档先等 5 秒，慢速 7 秒，快速 1.4 秒。快进时每人约 0.68 秒，换轮和下一手继续。改选速度会关闭快进。逐个看时每点一次只走一步。</small></section>'+
      (competing()?'<section><h3>标准比赛</h3><p>盲注 '+blinds(game.bb)+'，每 '+M.level+' 手翻倍。本手结算后桌上归零的人，下一手自动启用唯一的 '+fmt(M.reserve)+' 枚备用。再次输光淘汰。按桌上和备用合计排名。</p>'+btn('ranking','查看比赛排名','wide'):
      '<section><h3>自由练习规则</h3><p>每人起始 1,000 枚虚拟筹码。荷官只发牌。庄位 D 每手顺时针移动一席，只有后两席自动交小盲 5、大盲 10。庄位想继续也要跟齐或加注。</p>'+
      '<h3>筹码输光怎么办？</h3><p>全下后仍可赢得自己参与的底池。本手结算后余额为 0 的人，下一手交盲注前免费补 1,000 枚。你和对手一样，其他人的余额保留。</p>')+
      '<p>关闭或刷新页面会回到开始画面，当前牌桌不续存。</p>'+btn('book','查看牌型表','wide')+(game&&!review?btn('reset','换模式或重新开桌','wide'):'')+'</section>'+btn('close','回到牌桌','wide green')
  }
  function clearSelection(){
    stopSelection?.()
    stopSelection=null
  }
  function open(which,poolIndex=0,opponent,animateSelection=true){
    clearSelection()
    camera.reset()
    if(!dialog)lastFocused=document.activeElement
    clearTimeout(timer)
    if(!['coach','book','turns','tactics','wagerMath','allInGuide','ranking'].includes(which))closeBet()
    previous=dialog;dialog=which
    const defs={
      rules:['标准比赛','cup',rules],ranking:['比赛排名','cup',ranking],
      final:['比赛结束','cup',()=>reportView(finalReport)],
      matches:['比赛记录','cup',matchHistory],past:['比赛回顾','cup',()=>reportView(matchBook.rows[poolIndex],true)],
      wipeMatches:['清空比赛记录','cup',()=>'<p>删除本机的所有标准赛成绩，保留单手学习记录。</p>'+btn('matches','保留记录','wide green')+btn('eraseMatches','确认清空','wide')],
      coach:['AI 教练','cap',coach],settings:['牌桌设置','gear',settings],
      history:['本手记录','history',history],book:['牌型表','book',book],
      library:['学习记录','history',shelf],
      wipe:['清空学习记录','history',()=>'<p>永久删除本浏览器里的原局、复习标记和练习分支。实战牌桌、当前手的行动和设置都会保留。</p>'+btn('library','取消','wide green')+btn('erase','确认清空','wide')],
      tactics:['选择回顾','cap',tactics],
      turns:['行动顺序','history',turnPanel],
      wagerMath:['这笔筹码怎么算？','cap',wagerPanel],
      allInGuide:['这手能全下吗？','cap',allInPanel],
      result:game?.result?.show?['摊牌对比','book',()=>showdown(poolIndex,opponent)]:['赢家亮牌','cup',winnerReveal],
      details:['本手结算 · 筹码怎么分','history',result],
      poolExample:['第 7 课 · 分池示例','history',()=>result(true)],
      exampleShowdown:['第 7 课 · 摊牌对比','book',()=>showdown(poolIndex,opponent,exampleTable())],
      reset:['换模式或重新开桌','gear',()=>'<p>选择新模式或回首页会结束当前牌桌。未完成的比赛不计入比赛记录。</p>'+btn('rules','标准比赛 · '+M.hands+' 手','wide gold')+btn('start','自由练习 · 无限补筹','wide green')+btn('teaching','新手教程','wide')+btn('home','返回首页','wide')+btn('close','保留当前牌局','wide')]
    }
    const [title,icon,content]=defs[which]
    $('panel').dataset.screen=which==='result'||which==='exampleShowdown'?'showdown':which==='poolExample'?'details':which
    $('panel').innerHTML='<div class="title line"><h2>'+ico(icon)+title+'</h2>'+btn('close',ico('close'),'plain','aria-label="收起面板"')+'</div>'+content()
    if(which==='coach')showAnswer()
    if(which==='settings')showUsage()
    $('panel').setAttribute('aria-label',title)
    $('panel').hidden=$('shade').hidden=false;$('panel').scrollTop=0
    if($('panel').dataset.screen==='showdown'&&pref.showPicks)stopSelection=PokerPickFlight.panel($('panel'),motion,animateSelection)
    $('openCoach').setAttribute('aria-expanded',String(coaching||which==='coach'))
    $('panel').querySelector('button').focus({preventScroll:true})
  }
  function close(){
    clearSelection()
    dialog='';$('panel').hidden=$('shade').hidden=true
    delete $('panel').dataset.screen
    $('panel').replaceChildren()
    $('openCoach').setAttribute('aria-expanded',String(coaching))
    if(lastFocused?.isConnected)lastFocused.focus({preventScroll:true})
    lastFocused=null;schedule()
  }
  $('panel').addEventListener('toggle',e=>{
    if(e.target.matches('details.payout-hands[open]'))e.target.scrollIntoView({block:'nearest'})
  },true)
  $('panel').addEventListener('input',e=>{
    if(e.target.id==='volume')syncSound(Number(e.target.value))
  })
  $('panel').addEventListener('change',e=>{
    const {id,checked,dataset,value}=e.target,k=dataset.setting
    if(dataset.seat||id==='limit'){
      if(dataset.seat)opponents.select(Number(dataset.seat),value)
      else opponents.setLimit(Number(value))
      showUsage()
      return render()
    }
    if(k)pref[k==='camera'?cameraKey():k]=checked
    else if(id==='voices'||id==='amounts'){
      stopVoice()
      pref[id]=value
      $('panel').querySelector('[data-do="hearVoice"]').textContent=sampleLabel()
    }
    else if(id==='strength')pref.strength=value
    else if(id==='speed'){pref.speed=Number(value);fast=false}
    else if(id==='reduce')pref.motion=!checked
    else if(id==='volume'){
      // 拖到零时记住拖动前的音量，松手后才保存。
      pref.sound=Number(value)>0
      if(pref.sound)pref.volume=Number(value)
    }
    else return
    save()
    if(k==='sound'||id==='volume'){audio.enable(level());audio.play('chips')}
    if(k==='manual')single=false
    if(k==='hints'||game&&(id==='strength'||id==='speed'||k==='manual'))render()
    if(k==='talk'&&!checked)flash('tableTalk','',0)
  })
  $('raise').addEventListener('input',e=>updateBet(Number(e.target.value),e.target.id==='amount'))
  document.addEventListener('toggle',e=>{
    if(e.target.matches?.('.odds-explain[open]'))e.target.scrollIntoView({block:'nearest'})
  },true)
  document.addEventListener('input',e=>{
    if(!e.target.matches('.share-test'))return
    const d=currentStudy()
    if(d)e.target.closest('.ev-lab').querySelector('output').textContent=PokerField.evText(d.price,Number(e.target.value))
  })
  $('shade').onclick=close
  document.addEventListener('click',e=>{
    const b=e.target.closest('[data-do]')
    if(!b||b.disabled)return
    const op=b.dataset.do
    if(dialog&&!$('panel').contains(b))return
    if(op==='fullscreen')return toggleFullscreen()
    if(op==='sound'){
      pref.sound=!pref.sound;save()
      audio.enable(level());audio.play('chips')
      return toast(pref.sound?'音效已开启 · '+level()+'%':'音效已关闭')
    }
    if(opening)return
    if(boardFlight)return
    if(distributing){
      if(op==='pausePots'){
        const paused=distributing.pause()
        b.textContent=paused?'继续':'暂停'
        b.setAttribute('aria-pressed',String(paused))
      }
      if(op==='skipPots')distributing.skip()
      return
    }
    if(reading){
      if(op==='pause'){
        pref.manual=!pref.manual
        save()
        readingControls()
      }else if(op==='fast'){
        // 即便这次停留之后就轮到本人、发公共牌或结算，仍记住快进。
        if(fast){
          fast=false
          readingControls()
        }else{
          fast=true
          reading.finish()
        }
      }
      return
    }
    audio.enable(level())
    if(op==='sculptures')return PokerGallery.open()
    if(op==='hearVoice'){
      if(!level())return toast('请先开启牌桌音效')
      const sample=samples[sampleSeat-1]
      const voice=speech.say(sampleSeat,sample,false,pref.amounts!=='off')
      if(!voice)return toast('当前浏览器无法播放语音')
      reactions.speak(sampleSeat,voice)
      sampleSeat=sampleSeat%5+1
      b.textContent=sampleLabel()
      return
    }
    if(op==='rules'||op==='matches'||op==='wipeMatches')return open(op)
    if(op==='past')return open(op,Number(b.dataset.index))
    if(op==='eraseMatches'){matchBook.save(null);return open('matches')}
    if(op==='ranking'||op==='final')return open(finalReport?'final':'ranking')
    if(op==='finish'&&competing()&&game.done&&busted()){
      finishMatch()
      render()
      return open('final')
    }
    if(op==='teaching')return brief('catalog')
    if(op==='learnPage')return brief(Number(b.dataset.page))
    if(op==='tryQuestion')return brief(Number(b.dataset.page),Number(b.dataset.question))
    if(op==='answer')return answer(Number(b.dataset.a))
    if(op==='sampleOrder')return previewOrder(Number(b.dataset.order))
    if(op==='sampleAllIn')return previewAllIn(Number(b.dataset.allin))
    if(op==='samplePrice')return previewPrice(Number(b.dataset.sample))
    if(op==='home')return brief(0)
    if(op==='sampleWager')return previewWager(Number(b.dataset.wager))
    if(op==='sampleChoice')return previewChoice(Number(b.dataset.choice))
    if(op==='sampleSize')return previewSize(Number(b.dataset.size))
    if(op==='sampleResponse')return previewResponse(Number(b.dataset.response))
    if(op==='dealLesson'||op==='dealChallenge'||op==='start'||op==='tournament'){if(dialog)close();return restart(op)}
    if(op==='tactics'||op==='seeChoice'){
      lesson.index=op==='seeChoice'?Number(b.dataset.index):lesson.notes.length-1
      return open('tactics')
    }
    if(op==='turns')return open('turns')
    if(op==='wagerMath'&&mine()&&game.legal().canRaise)return open('wagerMath')
    if(op==='allInGuide'&&mine()&&!watching())return open('allInGuide')
    if(op==='showPoolExample'){
      if(dialog)close()
      $('brief').hidden=true
      game=exampleTable()
      return render(null,'example')
    }
    if(op==='repeatPots'&&game?.done){
      close()
      return render(null,'repeat')
    }
    if(op==='poolExample')return open('poolExample')
    if(op==='examplePool'||op==='exampleSeat')return open('exampleShowdown',Number(b.dataset.pool),op==='exampleSeat'?Number(b.dataset.seatId):undefined)
    if(op==='traceSeat'){
      for(const el of $('panel').querySelectorAll('[data-trace]'))el.setAttribute('aria-pressed',String(el===b))
      for(const row of $('seatBreakdown').children)row.hidden=row.dataset.receipt!==b.dataset.trace
      return
    }
    if(op==='selectPool'||op==='selectSeat'){
      const index=Number(b.dataset.pool)
      return open('result',index,op==='selectSeat'?Number(b.dataset.seatId):undefined)
    }
    if(studyAction(op,b))return
    if(op==='learn'||op==='coachTab'||op==='sizeStudy'||op==='fillStudy'){
      const d=currentStudy()
      if(!d)return
      if(op==='learn'||op==='coachTab')return switchCoach(op==='learn')
      if(op==='sizeStudy'){
        const host=b.closest('.live-study'),mode=b.dataset.option
        refreshStudy(mode)
        host.querySelector('[data-option="'+mode+'"]')?.focus({preventScroll:true})
        return
      }
      const amount=Number(b.dataset.total)
      if(!PokerTheory.size(d.v,amount))return
      if(dialog)close()
      if(!raiseContext)showBet()
      updateBet(amount)
      $('amount').focus({preventScroll:true})
      return
    }
    if((review||!game)&&op==='history')return open('library')
    if(op==='coach'&&!dialog&&!coaching)learning=false
    if(op==='dockClose'||(op==='coach'&&!dialog&&desktop.matches)){
      coaching=!coaching;updateDock();$('dock').scrollTop=0
      if(!coaching)$('openCoach').focus({preventScroll:true})
      return
    }
    if(['coach','book','history','settings','result','details','reset','library','wipe'].includes(op))return open(op)
    if(op==='close')return close()
    if(op==='next'&&game?.done&&!review&&!(competing()&&(busted()||finalReport))){if(dialog)close();return restart(op)}
    if(op==='pause'&&game?.actor>=0&&!watching()){
      pref.manual=!pref.manual
      single=false;save();render()
      return
    }
    if(op==='step'&&pref.manual&&!single&&game?.actor>0&&!watching()){
      // 只放行眼前这一席。对手回复尚未到达时锁住按钮，执行一次后自动停住。
      single=true
      return render()
    }
    if(op==='fast'){fast=!fast;return render()}
    if(!mine())return
    if(op==='why'&&!review)return followup.ask(game.view(0),estimate)
    if(op==='fold'||op==='call')return act(op)
    if(op==='raise')return showBet()
    if(op==='cancelBet')return closeBet()
    if(!raiseContext)return
    if(op==='confirm')return act('raise',Number($('amount').value))
    if(op==='half'||op==='pot')return updateBet(PokerLesson.potSize(raiseContext,op).to,false,op)
    if(op==='minimum'||op==='all')updateBet(op==='minimum'?raiseContext.legal.min:raiseContext.legal.max)
  })
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&isFullscreen())return toggleFullscreen()
    if(opening&&e.key==='Escape'){opening.skip();return}
    if(boardFlight&&e.key==='Escape'){boardFlight();return}
    if(distributing&&e.key==='Escape'){distributing.skip();return}
    if(watching()&&!dialog&&['ArrowLeft','ArrowRight'].includes(e.key)){
      e.preventDefault()
      return seek(review.index+(e.key==='ArrowLeft'?-1:1))
    }
    if(e.key==='Escape'){if(dialog)close();else if(raiseContext)closeBet();else if(coaching){coaching=false;updateDock()}}
    if(e.key==='Enter'&&e.target.id==='amount'){$('confirm').click();e.preventDefault()}
    if(dialog&&e.key==='Tab'){
      const a=[...$('panel').querySelectorAll('button:enabled:not([hidden]),input:enabled,select,summary')]
      if(e.shiftKey&&document.activeElement===a[0]){a.at(-1).focus();e.preventDefault()}
      else if(!e.shiftKey&&document.activeElement===a.at(-1)){a[0].focus();e.preventDefault()}
    }
  })
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stopVoice();schedule()})
  window.addEventListener('storage',e=>{
    if(e.key!==replay.key&&e.key!==null)return
    library.refresh()
    const match=row=>row&&library.rows.find(r=>r.id===row.id&&JSON.stringify(r.original)===JSON.stringify(row.original))
    archived=match(archived)
    if(review){
      const updated=match(review.row)
      if(!updated){
        returnLive()
        return toast('此记录已从其他页面清除')
      }
      review.row=updated
    }
    if(dialog==='library'||dialog==='wipe')open('library')
    if(!boardFlight&&!lesson&&(watching()||(!review&&game?.done)))render()
  })
  save();render()
})()
