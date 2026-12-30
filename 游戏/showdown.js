'use strict'
// 结算画面只解释引擎已公布的结果，沿用 best 的牌序和 key 的比较顺序。
const PokerShowdown=(H=>{
  // 每个比较项在最佳五张里占几张、该怎样称呼。
  const extra=[1,'单牌'],single=[1,'点数'],pair=[2,'对子'],trips=[3,'三条']
  const groups=[
    Array(5).fill(single),[pair,extra,extra,extra],[[2,'大对子'],[2,'小对子'],extra],
    [trips,extra,extra],[[1,'顺子顶张']],Array(5).fill(single),[trips,pair],
    [[4,'四条'],extra],[[1,'顺子顶张']],[[1,'顺子顶张']]
  ]
  const order=['第一','第二','第三','第四','第五']
  function compare(a,b){
    if(a.value===b.value)return {headline:'平手',why:'最佳五张的牌型和点数都相同。花色不分大小，平分这个底池。',marks:[[],[]]}
    if(a.type!==b.type)return {headline:a.name+' > '+b.name,
      why:'先比牌型。'+a.name+'排在'+b.name+'前面，不必再比点数。',marks:[a.made,b.made]}
    const i=a.key.findIndex((v,j)=>v!==b.key[j])
    const parts=groups[a.type],offset=parts.slice(0,i).reduce((n,p)=>n+p[0],0)
    const [count,part]=parts[i],from=h=>h.best.slice(offset,offset+count)
    const prefix=['','','一对 ','三张 ','四张 '][count]
    const describe=h=>prefix+H.label(h.key[i])
    let why
    if(part==='单牌')why='前面的牌相同，比较剩余单牌（踢脚牌）。第'+(i-parts.findIndex(p=>p[1]==='单牌')+1)+'张单牌分出胜负。'
    else if(part==='点数')why='同为'+a.name+'，从大到小逐张比较。'+order[i]+'张分出胜负。'
    else if(a.type===6)why=i?'双方的三条相同，再比较剩下的一对。':'同为葫芦，先比三条。三条已经分出胜负，不用再比对子。'
    else if(a.type===2)why=i?'双方的大对子相同，再比小对子。':'同为两对，先比各自较大的对子。'
    else if(a.type===4||a.type===8)why='同为'+a.name+'，比顺子里最大的一张。A、2、3、4、5 中最大的是 5。'
    else why='同为'+a.name+'，先比'+part+'的点数。'
    return {headline:describe(a)+' > '+describe(b),why,marks:[from(a),from(b)]}
  }
  // 回放只保留结算结果。按实付金额逐池排除已达到投入上限的座位，无需读取任何暗牌。
  function pots(r){
    if(!r?.show)return []
    let seats=r.hands.map((h,i)=>h?i:-1).filter(i=>i>=0).sort((a,b)=>r.hands[b].value-r.hands[a].value)
    const paid=r.paid.map((n,i)=>n-r.refunds[i])
    return r.pots.filter(p=>!p.refund).map((p,index)=>{
      const eligible=seats
      const cap=Math.min(...eligible.map(i=>paid[i]))
      seats=eligible.filter(i=>paid[i]>cap)
      return {...p,eligible,label:index?'边池 '+index:'主池'}
    })
  }
  // 结算后 stack 已包含分得的筹码和退款，盲注直接全下也要识别。
  function hadAllIn(game){
    if(!game?.done)return false
    const r=game.result
    return game.players.some((p,i)=>r.paid[i]>0&&p.stack===r.wins[i]+r.refunds[i])
  }
  // 实战和回放共用已公布的结算。按有资格的玩家划分上限，弃牌者仍出钱，
  // 但他们投入的档位不能单独拆出新池。分配及零头沿用规则引擎的原始结果。
  function settlement(game){
    if(!game?.done)return null
    const r=game.result
    const rows=game.players.map((p,id)=>{
      const paid=r.paid[id],refund=r.refunds[id],won=r.wins[id],cost=paid-refund
      const all=paid>0&&p.stack===won+refund
      const state=p.out?'未参赛':p.fold?'弃牌':all?'全下':r.show?'摊牌':'收池'
      return {id,paid,refund,cost,won,net:won-cost,state}
    })
    const contested=r.show?pots(r):r.pots.filter(p=>!p.refund).map(p=>({...p,eligible:p.winners,label:'主池'}))
    let cap=0
    const pools=contested.map(p=>{
      const from=cap
      cap=Math.min(...p.eligible.map(id=>rows[id].cost))
      const contributions=rows.map(row=>Math.max(0,Math.min(row.cost,cap)-from))
      const odd=p.amount%p.shares.length
      return {...p,from,cap,contributions,oddTo:p.shares.slice(0,odd).map(([id])=>id)}
    })
    const refund=r.refunds.reduce((a,b)=>a+b,0)
    return {total:r.total,refund,distributed:r.total-refund,pools,rows}
  }
  // 无人跟注时，收池结果已经确定。只用当时的明牌展示牌型，不从牌堆补牌。
  function uncontested(game){
    if(!game.done||game.result.show)return null
    const {winners,wins,refunds}=game.result,id=winners[0]
    const pocket=game.players[id].cards.slice()
    const hand=pocket.length===2&&game.board.length>=3?H.evaluate([...pocket,...game.board]):null
    return {id,pocket,hand,won:wins[id],refund:refunds[id]}
  }
  // 保留引擎选出的五张和比牌顺序。点数相同时也要按整张牌（含花色）认来源。
  function cardSources(hand,pocket){
    if(!hand)return null
    const cards=hand.best.map(card=>({card,personal:pocket.includes(card)}))
    const used=cards.filter(c=>c.personal).length,shared=cards.length-used
    const summary=used?used+' 张底牌 ＋ '+shared+' 张公共牌':'5 张全是公共牌'
    return {cards,used,shared,summary}
  }
  // 选牌对照保持发牌顺序，五张的高亮与结算选出的点数、花色逐张对应。
  function selection(hand,pocket,board){
    if(!hand||pocket?.length!==2||!board||board.length<3)return null
    const mark=card=>({card,selected:hand.best.includes(card)})
    return {pocket:pocket.map(mark),board:board.map(mark)}
  }
  // 只在结算后按各池的资格名单取牌。回放也走同一条路径，不读取弃牌者的手牌。
  function poolHands(game){
    if(!game?.done)return []
    const solo=uncontested(game)
    return settlement(game).pools.map(({eligible,winners,from,oddTo})=>{
      const rows=eligible.map(id=>{
        const hand=solo?solo.hand:game.result.hands[id]
        const pocket=game.players[id].cards
        return {id,hand,winner:winners.includes(id),marks:[],sources:cardSources(hand,pocket),
          selection:selection(hand,pocket,game.board)}
      })
      const view={eligible,rows,from}
      if(rows.length===1)return {...view,headline:'直接收池',
        why:solo?'其他人都已弃牌，无需比牌。':'只有一人有资格争这个池，无需比牌。'}

      // pots 已按牌力降序排好。赢家与最强的落败者比，其他人各自与赢家比。
      const best=rows[0].hand,runner=rows.find(row=>!row.winner)
      const closest=runner&&compare(best,runner.hand)
      if(runner)for(const row of rows){
        if(row.hand===best)row.marks=closest.marks[0]
        else if(row===runner)row.marks=closest.marks[1]
        else row.marks=row.winner?compare(row.hand,runner.hand).marks[0]:compare(best,row.hand).marks[1]
      }
      if(winners.length>1){
        const odd=oddTo.length?'零头按庄位后的顺序分。':'花色不分大小。'
        return {...view,headline:winners.length+' 人平分',
          why:'并列第一的最佳五张同大。'+odd}
      }
      // 三人拿到不同点数的同类牌时，直接展示完整的点数顺序。
      const chain=rows.length===3&&rows.every(row=>row.hand.type===best.type)&&
        [1,3,4,7,8].includes(best.type)&&new Set(rows.map(row=>row.hand.key[0])).size===rows.length
      return {...view,headline:chain?rows.map(row=>H.describe(row.hand)).join(' > '):closest.headline,why:closest.why}
    })
  }
  return {compare,pots,uncontested,hadAllIn,settlement,poolHands,cardSources,selection}
})(typeof module==='undefined'?Holdem:require('./holdem.js'))
if(typeof module!=='undefined')module.exports=PokerShowdown
