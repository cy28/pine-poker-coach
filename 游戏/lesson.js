'use strict'
// 教程单独使用一副示例牌和本地动作，所有投入、发公共牌和比牌均走实战引擎。
const PokerLesson=(H=>{
  function create(){
    const game=new H.Game({tutorial:false,firstButton:3})
    const hands=[['As','Kh'],['Jc','4s'],['8s','3h'],['Qd','6h'],['5c','2s'],['7h','7c']]
    const runout=['2c','Ad','Kc','7s','3c','9d','4c','Ah']
    const used=new Set([...hands.flat(),...runout])
    game.players.forEach((p,i)=>p.cards=hands[i])
    game.deck=H.DECK.filter(c=>!used.has(c)).concat(runout.reverse())
    return game
  }
  function reply(game,practiceRaise=false){
    if(game.actor<=0)throw Error('等玩家操作')
    if(game.actor!==5)return ['fold']
    const l=game.legal()
    // 对手只在翻牌前第一次面对加注时尝试再加一次。玩家仍可自由选择。
    if(practiceRaise&&game.street===0&&game.target>H.BB&&
      game.players[game.actor].actedAt===null&&l.canRaise)return ['raise',l.min]
    if(game.street>=2&&game.target===0&&l.canRaise)return ['raise',Math.min(l.max,game.street===2?10:20)]
    return ['call']
  }
  // 跟注只补本轮的差额。实战、教学与试算共用金额口径，筹码不足时只扣剩余筹码。
  function price(target,bet,stack){
    const due=Math.max(0,target-bet),call=Math.min(stack,due)
    const label=!due?'可过牌':call===stack?'全下 '+call:'跟注 '+call
    const formula=target+' − '+bet+' = '+due
    return {due,call,label,formula,left:stack-call}
  }
  const examples=[
    {label:'你',target:H.BB,bet:0,detail:'小盲和大盲合起来是底池 15。大盲投得最多，你只需跟到 10。'},
    {label:'小盲',target:H.BB,bet:H.SB,detail:'交过的小盲也算。点「跟注 5」，只补差额。'},
    {label:'大盲',target:H.BB,bet:H.BB,detail:'没人加注，你已经跟齐。点「过牌」，不用再投。'},
    {label:'有人加注',target:30,bet:10,detail:'James 本轮已投 30，其他人都没超过他。你已投 10，只补 20。'}
  ]
  const wagers=[
    {label:'第一次加注',intro:'大盲已投 10，本轮还没人加注。第一次至少多加一个大盲。',
      math:['最低加到','10 ＋ 10','20'],note:'也能加得更多。你若加到 30，大盲想跟只需再投 30 − 10 = 20。'},
    {label:'她再加注',intro:'你从 10 加到 30，增加了 20。她想再加，至少也要增加 20。',
      math:['最低加到','30 ＋ 20','50'],note:'她已投 10，加到 50 只需再投 40。你已投 30，想跟只需补 20。'},
    {label:'换到第二轮',intro:'假设她只跟到 30，其余人弃牌。加上小盲的 5，底池是 65。',
      math:['底池保留 65','翻出三张牌','双方已投 0'],note:'这轮没人下注，可以过牌。想先下注，最低是大盲金额 10。'},
    {label:'第二轮加注',intro:'假设她在第二轮先下 15。你能跟 15，想加至少再加 15。',
      math:['最低加到','15 ＋ 15','30'],note:'你本轮投 30，她只需再补 15。第一轮投多少都不影响。'}
  ]
  // 教程例子、快捷键、金额解释共用同一算法。基数含跟注，按钮填本轮总额。
  const potExamples=[
    {name:'无人下注',pot:40,target:0,bet:0,min:10},
    {name:'对方下 10',pot:50,target:10,bet:0,min:20},
    {name:'开局盲注',pot:15,target:10,bet:0,min:20}
  ]
  function potSize(v,mode){
    const {pot,target,bet,legal:{call,min,max}}=v
    const half=mode==='half',label=half?'半池':'满池',base=pot+call
    const add=half?Math.round(base/2):base
    const raw=target+add,to=Math.max(min,Math.min(max,raw))
    const cap=raw>max?'筹码只够到 '+max:raw<min?'最低要到 '+min:''
    const formula=(call?'底池 '+pot+' ＋ 跟 '+call+' = '+base:'底池 '+pot)+'，'+label+
      (half&&base%2?'取整':'')+' '+add+'。'
    const advice=cap?'已按可用金额调整，确认前可以改。':half?'想让较弱的牌也跟，可以少投一些。':
      '牌很强又觉得对方愿跟大注时可用，风险也更高。'
    return {label,base,add,raw,to,cap,cost:to-bet,formula,advice}
  }
  const responses=[
    ['弃牌','保留剩下的筹码。已投的 30 留在底池，放弃这手。'],
    ['跟注 20','你已投 30，再补 20 就到 50。双方跟齐，发三张公共牌。'],
    ['再加到 70','她从 30 加到 50，加了 20。最低加到 50 ＋ 20 = 70。你已投 30，再投 40。']
  ]
  // 短练习互相独立。只在选择之后显示对应解释，不给策略题指定唯一答案。
  const courses=[
    {title:'看牌与比大小',pages:[1,2],topics:'底牌、公共牌、谁赢',questions:[
      {ask:'这七张牌里，你最大是什么牌？',cards:['As','Kd','Ah','Kc','7s','9d','2c'],answers:[
        ['一对','除了两张 A，还有两张 K。取 A、A、K、K、9，能组成两对。'],
        ['两对','对，两张 A 和两张 K 是两对。剩下选最大的 9，刚好五张。'],
        ['三条','三条要有三张同点数的牌。这里 A、K 各两张，最大是两对。']]},
      {ask:'你有三张 A 和一对 K。对手有三张 7 和一对 A。谁赢？',answers:[
        ['你赢','两个葫芦先比三张相同的牌。三张 A 大于三张 7，你赢。'],
        ['对手赢','她的一对 A 虽大，但葫芦先比三张相同的牌。你的三张 A 赢。'],
        ['平分','同是葫芦还要比点数。三张 A 大于三张 7，你赢。']]}]},
    {title:'盲注与行动顺序',pages:[3,4],topics:'庄位、大小盲、谁先行动',questions:[
      {ask:'发完底牌，你坐在大盲的下一位。谁先行动？',answers:[
        ['小盲','小盲先交盲注。翻牌前从大盲后面开始，这一手你先。'],
        ['你','对。翻牌前从大盲后面的第一位开始，顺时针行动。'],
        ['庄位','庄位用来确定座次。翻牌前轮到大盲后面的人先行动，也就是你。']]},
      {ask:'刚翻出三张牌。小盲已弃牌，只剩大盲和你。谁先行动？',answers:[
        ['大盲','对。从庄位后面找，跳过已弃牌的小盲，就轮到大盲。'],
        ['你','翻牌前你先。翻牌后从庄位后面找，小盲已弃牌，所以大盲先。'],
        ['小盲','弃牌后不能再行动。这一轮跳过小盲，由大盲先行动。']]}]},
    {title:'跟注与加注金额',pages:[5,6],topics:'补多少、换轮怎么算',questions:[
      {ask:'你已交小盲 5，别人加到 30。想跟要再投多少？',answers:[
        ['补 5','补 5 只够到大盲的 10。现在最高是 30，需补 30 − 5 = 25。'],
        ['补 25','对，已交的小盲也算。这次投 25，本轮共投 30。'],
        ['补 30','30 是本轮总额。你已经投了 5，补 25 就够了。']]},
      {ask:'上轮各投 30，翻牌后她先下 15。你想跟，要投多少？',answers:[
        ['过牌','她已经下注，不能免费过牌。上轮投入留在底池，这轮要跟 15。'],
        ['跟 15','对。换轮后从 0 算，她下多少，你补到多少。'],
        ['投 30','投 30 就变成加注。只想跟，补到本轮最高的 15 就够了。']]}]},
    {title:'过牌、跟注还是加注',pages:[7],topics:'比较继续和退出这手的代价',questions:[
      {ask:'你有两对，对方过牌了。底池 40，你怎么选？',answers:[
        ['过牌','免费继续，但她也能免费看牌。若她拿一对愿意跟，你少了一次多赢的机会。'],
        ['下注 20','让她付 20 才能继续。这样一对也可能愿意跟，你的投入比下 40 少。'],
        ['下注 40','愿意跟的人要付 40。弱牌可能弃牌，碰到三条时你也会多输。']]},
      {ask:'最后一张牌发完，你只有高牌。对方往 40 的底池下了 40。',answers:[
        ['弃牌','不再投 40。已经投的留在底池，放弃这手可以保留剩余筹码。'],
        ['跟 40','跟齐马上摊牌。你的高牌会输给任何对子，要考虑她有多大可能在诈唬。'],
        ['加到 80','加注到 80 是在尝试让更强的牌弃牌。若她跟或再加，你承担的风险更大。']]}]},
    {title:'半池和满池',pages:[8],topics:'算出金额，选择下注大小',questions:[
      {ask:'底池 40，她过牌。你有两对，希望她拿一对也愿跟。',answers:[
        ['过牌','你没多投，但也没让她付筹码。她能免费看下一张，有机会反超。'],
        ['半池 20','40 的一半是 20。想让一对也跟，半池值得试，投入也比满池少。'],
        ['满池 40','她想继续就要投 40。若她只愿意跟小注，满池可能让她直接弃牌。']]},
      {ask:'河牌你有葫芦。她刚下 10，底池现有 50。你判断她愿跟大注。',answers:[
        ['跟 10','直接摊牌，投入最少。若她拿三条也愿意跟加注，你可能少赢一些。'],
        ['半池加到 40','跟齐后底池 60，再加一半 30，共投 40。她只补 30，较容易跟。'],
        ['满池加到 70','跟齐后底池 60，再加 60，共投 70。若判断对了能多赢，判断错也可能多输。']]}]},
    {title:'对手再加注',pages:[9],topics:'又轮到我，跟、弃还是再加',questions:[
      {ask:'你加到 25，她再加到 40。只剩你们两个，想跟还要投多少？',answers:[
        ['补 15','对，40 减去已经投的 25，还差 15。跟齐后这轮结束。'],
        ['再投 40','40 是要跟到的总数。再投 40 就会加到 65，只跟要补 15。'],
        ['过牌','她又提高了金额，你还差 15。还想继续就要跟注或继续加注。']]},
      {ask:'你加到 40，她再加到 80。你们筹码都够，想继续怎么办？',answers:[
        ['弃牌','省下还要补的 40，但已经投的 40 留在底池。这手到此结束。'],
        ['跟 40','你已投 40，补 40 就到 80。双方跟齐，这一轮结束。'],
        ['再加到 120','她从 40 提高到 80，增加了 40。再加至少到 120，你还要投 80。']]}]},
    {title:'全下 All-in',pages:[10,11],topics:'筹码不够怎么办、对手全下怎么跟',questions:[
      {ask:'只剩你和她。你本轮已投 10，她加到 60。你只剩 30，怎么选？',answers:[
        ['弃牌','能保留手里的 30。已投的 10 留在底池，你放弃这手。'],
        ['全下 30','你共投 10 ＋ 30 = 40，仍能比牌。她多投的 60 − 40 = 20 会退给她。'],
        ['跟注 50','跟齐确实还差 60 − 10 = 50。你只有 30，想继续就点「全下 30」，不用补足 50。']]},
      {ask:'河牌只剩你和她。她全下 20，你手里有 100。想比牌要投多少？',answers:[
        ['跟注 20','补 20 就能摊牌。你还留着 100 − 20 = 80 枚，即使输了这手也能保留。'],
        ['全下 100','她已经用完筹码，没有人能再跟你的加注。你只需跟 20，余下 80 留在手里。'],
        ['弃牌','你可以保留全部 100，但会放弃底池。想摊牌比大小，就要跟 20。']]}]}
  ]
  // 从名牌的公开投入找跟注目标。多人跟平时优先指出把金额提到这里的人。
  function targetLine(v,actions){
    if(!v.target)return '这轮还没人下注'
    const high=id=>v.seats[id]?.bet===v.target
    const big=v.big??(v.button+2)%6
    let leader=!v.street&&high(big)?big:v.seats.findIndex((_,id)=>high(id))
    for(let i=actions.length-1;i>=0;i--){
      const {id,action}=actions[i]
      if(high(id)&&/^(下注|加注至) /.test(action)){leader=id;break}
    }
    if(leader<0)return '大盲不足额，仍需跟到 '+v.target
    const who=leader===v.id?'你':H.NAMES[leader]
    const tied=v.seats.some((p,id)=>id!==leader&&high(id))
    return who+' 本轮已投 '+v.target+(tied?'（并列最高）':'（最高）')
  }
  // 规则引擎给出最低完整金额和上限。上一次完整加注保留原数字，避免把短码全下当作新加幅。
  function limits(v,lastFull,actions=[]){
    const {bet,stack,target,street,legal:l}=v
    if(!l)return null
    const {min,max,full}=l,step=full-target,bb=v.bb||H.BB
    if(!l.canRaise){
      const why=max<=target?'可投完剩下的 '+stack+' 枚继续比牌，或弃牌。':
        v.seats.every((s,i)=>i===v.id||s.fold||!s.stack)?'其他在局的人都已全下，没人能再跟注。':
        '上次行动后涨幅不足 '+step+'，还不能再加注。'
      return {why,canRaise:false}
    }
    const short=max<full,shortBlind=!street&&!v.seats.some(p=>p.bet===target)
    const high=targetLine(v,actions)
    let source,reason,stepMath
    if(!target){
      source='换轮从 0 算，可免费过牌'
      reason='换轮后每个人的「本轮已投」都从 0 开始。现在可以免费过牌，若先下注，至少下一个大盲。'
    }else if(lastFull?.from){
      source='从 '+lastFull.from+' 加到 '+lastFull.to+'，加了 '+step
      stepMath=lastFull.to+' − '+lastFull.from+' = '+step
      reason='上次'+source+'。这次想再加，至少也要多加 '+step+'。'
    }else if(lastFull){
      source='本轮首注 '+lastFull.to+'，至少再加 '+step
      stepMath=lastFull.to+' − 0 = '+step
      reason='这轮第一笔完整下注把金额从 0 提到 '+step+'。想加注，至少也要多加 '+step+'。'
    }else{
      source=street?'还没下满一个大盲，按 '+bb+' 计算':'大盲 '+bb+'，至少再加 '+step
      stepMath='一个大盲 = '+bb
      reason=street?'这轮还没人下满一个大盲。':'翻牌前第一次加注，至少要多加一个大盲，也就是 '+bb+'。'
    }
    if(target>(lastFull?.to??(street?0:bb))){
      source='有人不足额全下，最小加幅仍是 '+step
      reason+='有人全下只把跟注目标提到了 '+target+'，未加够 '+step+'，最小加幅仍是 '+step+'。'
    }
    const equation=target?target+' ＋ '+step+' = '+full:'一个大盲 = '+bb
    const label=short?'只能全下到':target?'最低加到':'最低下注'
    const hint=short?'筹码不够，只有全下能低于最低额。':
      lastFull?.from&&lastFull.to===target?'上次 '+stepMath+'，至少再加 '+step+'。':source+'。'
    return {canRaise:true,short,shortBlind,high,source,hint,reason,stepMath,equation,label,step,min,max,full,cost:min-bet}
  }
  // 只读规则引擎给出的合法金额和公开投入。金额是本轮总额，预览不扣筹码。
  function wagerInfo(v,to){
    const {target,bet,street,pot,legal:{min,max,full,canRaise}}=v
    if(!canRaise)return null
    const step=full-target,short=max<full
    const basis=short?'若想提高金额，只能全下到 '+max+'，不足 '+full:
      target?'最低加到 '+target+' ＋ '+step+' = '+full:'最低下注 '+min+'，等于大盲'
    const rule=short?'你的筹码不足以完成最低'+(target?'加注':'下注')+'。仍可全下到 '+max+'。':
      !target?'这轮还没人下注。你可以过牌，或从一个大盲的金额 '+min+' 开始下注。':
      target===step?(street?'本轮第一笔下注是 ':'大盲是 ')+target+'。要加注，至少再加 '+step+'。':
      '本轮最高是 '+target+'。按上一次完整下注或加注的幅度，这次至少再加 '+step+'。'
    const before=pot-v.seats.reduce((sum,p)=>sum+p.bet,0)
    const valid=Number.isInteger(to)&&to>=min&&to<=max
    const others=[]
    if(valid)for(const [id,p] of v.seats.entries()){
      if(id===v.id||p.fold||!p.stack)continue
      const {due,call}=price(to,p.bet,p.stack)
      others.push({id,bet:p.bet,due,call,short:call<due,all:call===p.stack})
    }
    // 完整加注才会使所有未弃牌且有余量的对手重新获得加注机会。
    const next=to+(to-target)
    const canReraise=valid&&!short&&(to<max||others.length>1)&&
      others.some(p=>v.seats[p.id].stack+p.bet>=next)
    return {basis,rule,short,before,valid,others,cost:valid?to-bet:null,nextMin:canReraise?next:null}
  }
  // 开局前的四个独立例子采用首手座位，编号从玩家开始顺时针递增。
  const orders=[
    {label:'翻牌前',ids:[0,1,2,3,4,5],
      rule:'发完两张底牌，从大盲后面开始。这手你先行动。',
      note:'交盲注不算行动。没人加注，大盲最后能过牌或加注。'},
    {label:'翻牌后',ids:[4,5,0,1,2,3],
      rule:'翻牌、转牌、河牌都从庄位 D 后面开始。',
      note:'假如六人都还在，小盲 Daniel 先，庄位 Ethan 最后。'},
    {label:'有人弃牌',ids:[5,0],
      rule:'翻牌后，从 D 往后找。跳过已弃牌或已全下的人。',
      note:'小盲 Daniel 已弃牌，只剩 Isabella 和你。她先，你后。'},
    {label:'有人加注',ids:[0,1,0],steps:['你跟 10','James 加到 30','又轮到你'],
      rule:'假如你跟了 10，James 加到 30，其他四人都弃牌。',
      note:'你还差 20，可以补齐、再加注或弃牌。跟齐才换轮。'}
  ]
  // 仅按公开行动列出未完成本轮的座位。加注后重新计算，不预测任何对手的选择。
  function turnOrder(game){
    if(game.done||game.actor<0)return []
    const seats=game.players
    return seats.map((_,i)=>seats[(game.actor+i)%seats.length])
      .filter(p=>!p.fold&&p.stack>0&&(p.actedAt===null||p.bet<game.target))
      .map(p=>p.id)
  }
  // 已经走过的步骤按实际动作编号。加注后再次入队会得到新步数，之前的动作仍留在记录中。
  function timeline(game){
    const order=turnOrder(game),street=game.street
    const played=game.roundActions[street]||[]
    const badges=[],latest=[]
    // 再次排队只更新步号。上次的决定留到该席重新出手或本轮结束。
    played.forEach((entry,i)=>{
      badges[entry.id]={number:i+1,state:'past'}
      if(!game.done&&!game.runningOut)latest[entry.id]=entry
    })
    order.forEach((id,i)=>{
      badges[id]={number:played.length+i+1,state:i===0?'now':i===1?'next':'later'}
    })
    let last=null
    for(let s=street;s>=0;s--){
      const entries=game.roundActions[s]
      if(entries?.length){
        last={...entries.at(-1),street:s,number:entries.length}
        break
      }
    }
    return {order,played,badges,last,latest}
  }
  const terms={过牌:'Check',跟注:'Call',下注:'Bet',加注:'Raise',加注至:'Raise',弃牌:'Fold',全下:'All-in',
    庄位:'Dealer',小盲:'Small Blind',大盲:'Big Blind',半池:'Half Pot',满池:'Pot',最小:'Min'}
  function english(label){
    return terms[label.split(' ')[0]]||''
  }
  // 开局前可以切换打法。例子各自独立，实际牌局只在点击发牌后开始。
  const choices=[
    ['跟注','值得继续，但不想多投','你有两对，对方下注 10，可能也有三条。','跟注 10，先看下一张。再有人加注，你还要重新决定。'],
    ['加注','牌很强，希望较弱的牌也跟进','你有葫芦，对方下注 10，拿着三条也可能愿意跟。','加到 20，对方想跟还要补 10。加太多也可能把对方吓走。'],
    ['弃牌','赢面小，跟注又贵','最后一张已发完，你只有高牌，对方下注 100。','放弃这手，保留 100。之前投的筹码不会退回。']
  ]

  // 只在行动前保存玩家当时可见的牌与金额，后续发出的牌不能反过来影响讲解。
  function explain(v,move,to,preset){
    const {street,pot,stack,bet,paid,target}=v
    const {min,max,canRaise,call,check}=v.legal
    const cost=move==='fold'?0:move==='raise'?to-bet:call
    const kind=move==='fold'?'fold':move==='raise'?'raise':'call'
    const pick=kind==='raise'?to:min
    const callName=check?'过牌':(call===stack?'全下跟注 ':'跟注 ')+call
    const raiseName=pick===max?'全下 '+(pick-bet):(target?'加到 ':'下注 ')+pick
    const hand=['A♠ 和 K♥ 都是大牌，但还没成对。','你有 A 和 K 两对。','你仍有两对，能赢一对，也可能输给三条。','你有三张 A 和一对 K，组成葫芦。'][street]
    const facing=street===0&&bet>0&&target>bet
    const passive=check?'她已过牌。你也过牌，双方都能免费看下一张。你保留了筹码，她也有机会反超。':
      call===stack?'跟齐要用完剩余的 '+call+'。对手也已全下，双方都不能再加注，最终按牌力比大小。':
      facing?'面对再加注，补 '+call+' 就能跟到 '+target+' 看翻牌。A、K 还没有成对，跟注能控制投入。':
      '补 '+call+'，底池从 '+pot+' 变成 '+(pot+call)+'。'+
      (street===0?'先保留看翻牌的机会。后面有人加注，你还要再决定。':
      street===3?'跟齐后直接比大小。如果较弱的牌也愿意跟加注，你就少了一次多赢的机会。':
      '只跟就能看最后一张。若对方只有一对，你可能少赢一些。')
    const aggressive=facing?'她愿意再加，可能拿着强牌。你继续加注能让她做决定，自己投入的筹码也更多。':
      street===0?'两张大牌有潜力。提高跟注代价，可能减少对手，但没配成对子时投入也更多。':
      street===1?'拿两对先下注，能让想继续看牌的人付筹码。她可能用一对跟，也可能已经有三条。':
      street===2?'手握两对，加注可能让一对多付筹码。若她已有三条，你也会承担更大的损失。':
      '葫芦很强，拿三条的对手也可能愿意再跟。加得越大，对手越可能弃牌。'
    const folding=check?'弃牌会失去争夺底池的机会。这次可以免费过牌，既不用多投，也能继续。':
      '可以省下这次要补的 '+call+'，但也放弃了赢得底池的机会。'+(paid?'之前投的 '+paid+' 留在底池。':'这手不会损失筹码。')
    const options=[
      {id:'fold',label:'弃牌',goal:'退出这手',text:folding},
      {id:'call',label:callName,goal:check?'免费继续':'补齐差额',text:passive}
    ]
    const info=wagerInfo(v,pick)
    if(canRaise){
      const other=info.others.find(p=>p.id===5)
      options.push({id:'raise',label:raiseName,goal:target?'提高跟注额':'率先下注',
        text:aggressive+(street?' 她':' 大盲')+'已投 '+other.bet+'，跟到 '+pick+' 需补 '+other.call+'。'+(pick===max?' 全下后不能再行动。':'')})
    }
    const selected=options.find(o=>o.id===kind)
    const why=kind==='fold'?(check?'本可免费过牌，弃牌会放弃这手。':'省下 '+call+'，也放弃了底池。'):
      cost===stack?(kind==='call'?'双方全下，直接等摊牌。':'用完了剩余筹码，本手不再行动。'):
      facing?(kind==='call'?'补齐差额，看翻牌再决定。':'你再次提高金额，她要重新决定。'):
      kind==='call'?(check?'双方免费看下一张，对手也有机会变强。':street===0?'用两张大牌跟齐，保留看翻牌的机会。':street===3?'跟齐就摊牌，少了让弱牌再跟的机会。':'两对只跟，看最后一张也能控制投入。'):
      ['两张大牌加注，可能减少对手，风险也更高。','两对先下注，让对手付筹码才能继续。','两对加注可能多赢，碰到三条也会多输。','用葫芦加注，争取让较弱的牌再跟。'][street]
    const size=kind==='raise'&&preset?potSize(v,preset):null
    const math=size?size.formula+(size.cap?size.cap+'。':''):kind==='raise'&&target?'先跟 '+call+'，再加 '+(to-target)+'。':''
    return {street:H.STREETS[street],cards:[...v.cards,...v.board],kind,options,
      action:selected.label,why,cost,left:stack-cost,
      context:(facing?'你已投 '+bet+'，她再加到 '+target+'。':hand)+(size?'':'行动前底池 '+pot+'。')+math+
        '这次投入 '+cost+'，余 '+(stack-cost)+'。'+(size?size.advice:info?' '+info.basis+'。':'')}
  }
  function thinkTime(game){
    if(game.players[0].fold||game.runningOut)return 600
    if(game.street===0&&(game.actor===game.button||game.actor===game.small))return 2600
    return game.actor===game.big?1750:1050
  }
  function actionDelay(game,speed,lesson=false,fast=false){
    // 快进沿用初版标准自动节奏，首位和后续座位相同。逐个看仍由点名放行。
    if(fast)return 680
    if(game.runningOut)return lesson?600:Math.min(2400,Math.max(430,speed))
    const first=!game.roundActions[game.street]?.length
    const normal=lesson?Math.max(thinkTime(game),speed):speed
    return first?Math.max(normal,speed===240?1400:speed>=5000?7000:5000):normal
  }
  function instruction(game,amount){
    const me=game.players[0],target=game.target,pot=game.pot
    if(game.done){
      const {wins,paid,show,refunds}=game.result
      const net=me.gain>0?'净赢 '+me.gain:me.gain<0?'净输 '+(-me.gain):'不输不赢'
      return [show?'摊牌结算':'本手结束',me.fold?'弃牌后不能赢得底池。':show?'比较各自最强的五张牌。':'其他人已弃牌，直接收池。',
        '收下 '+wins[0]+'，实投 '+(paid[0]-refunds[0])+'，'+net+'。','finish']
    }
    if(game.runningOut)return ['全下后发牌','双方已无需再下注。','荷官发完剩余公共牌后比大小。','wait']
    if(game.actor!==0){
      const other=game.players[game.actor],due=game.legal().call
      if(me.fold)return ['已退出本手','不再投入筹码。','等待其他人结束本手。','wait']
      if(game.street===0){
        if(game.actor===game.button)return ['轮到庄位 '+other.name,'庄位不用先交盲注，想继续就要跟 '+due+(game.legal().canRaise?' 或加注。':'。'),
          '也可以弃牌，不花筹码就退出这手。','wait']
        if(game.actor===game.small&&game.players[game.button].fold)return ['庄位弃牌了','Ethan 没交盲注，弃牌也没花筹码。',
          '小盲 '+other.name+' 已投 '+other.bet+'，需补 '+due+' 才能跟齐。','wait']
        if(game.actor===game.big)return due?['轮到大盲','大盲已'+(other.actedAt===null?'交 ':'投 ')+other.bet+'。','本轮已加到 '+target+'，她要补 '+due+' 才能跟齐。','wait']:
          ['轮到大盲','大盲也有行动机会。','没人加注，她已经跟齐，可以过牌。','wait']
        return ['底池 '+pot,'接下来轮到 '+other.name+'。','按顺时针行动，弃牌或全下的人跳过。','wait']
      }
      if(target)return ['等待对手回应','本轮最高 '+target+'，她已投 '+other.bet+'。','她还要补 '+due+' 才能跟齐。','wait']
      return ['为什么她先行动？','翻牌后从庄位 D 后面开始，跳过已弃牌的小盲。','Isabella 先，再轮到你。','wait']
    }
    const cost=price(target,me.bet,me.stack)
    const {min,max,canRaise}=game.legal()
    if(amount!==undefined){
      if(!Number.isInteger(amount)||amount<min||amount>max)return ['金额超出范围','本轮总额最少 '+min+'，最多 '+max+'。','请输入范围内的整数。','preview']
      const breakdown=target?'先跟 '+cost.call+'，再加 '+(amount-target)+'。':'本轮还没人下注。'
      const other=wagerInfo(game.view(0),amount).others.find(p=>p.id===5)
      const match=(game.street?'她':'大盲')+'已投 '+other.bet+'，想跟只需补 '+other.call+'。'
      return [(target?'加到 ':'下注 ')+amount,breakdown+'这次扣 '+(amount-me.bet)+'，剩 '+(me.stack-amount+me.bet)+'。',match,'preview']
    }
    const scene=['翻牌前大盲后面先行动。你先，接着是 James。','她已过牌，你有 A 和 K 两对。','她下注 '+target+'。你有两对。','她下注 '+target+'。你有葫芦。'][game.street]
    const hint=target?'需补 '+cost.formula+'。可弃牌、'+cost.label+(canRaise?' 或加注。':'。对手已全下。'):
      '她已过牌，无需补筹码。可过牌、下注或弃牌。'
    if(!game.street&&me.bet&&target>me.bet)
      return ['对手再加注','你加到 '+me.bet+'，她又加到 '+target+'。还在同一轮，又轮到你。',hint,'choose']
    return ['轮到你决定',scene,hint,'choose']
  }
  // 第七课的只读牌例，用回放引擎按真实行动结算，不写入学习记录。
  const poolExample={
    hand:1,button:0,tutorial:false,scripted:0,stacks:[30,70,70,1000,1000,1000],
    cards:['As','Ah'],board:['2s','4h','7d','9c','Js'],shown:[['Kc','Kd'],['Qh','Qc'],null,null,null],
    moves:['fold','fold','fold',30,'call','call',40,'call']
  }
  return {create,reply,price,examples,wagers,wagerInfo,limits,potSize,potExamples,responses,courses,orders,turnOrder,timeline,english,choices,explain,thinkTime,actionDelay,instruction,poolExample}
})(typeof module==='undefined'?Holdem:require('./holdem.js'))
if(typeof module!=='undefined')module.exports=PokerLesson
