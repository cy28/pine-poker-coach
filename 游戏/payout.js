'use strict'
// 只读结算单。实战、教程示例和逐步回放展示同一份逐池明细。
const PokerPayout=((H,showdown)=>{
  function render(table,{btn,who,fmt,tiny,originalCards,example=false}){
    const bill=showdown.settlement(table)
    if(!bill)return ''
    const {rows,pools,total,distributed,refund}=bill
    const {hands,show}=table.result
    const names=ids=>ids.map(who).join('、')
    const subject=ids=>names(ids)+(ids.at(-1)?' ':'')
    const handName=h=>h.type===2?'两对（'+H.describe(h)+'）':H.describe(h)
    const bestCards=(id,hand)=>tiny(hand.best,showdown.cardSources(hand,table.players[id].cards))
    const dealt=(id,hand)=>originalCards?.(showdown.selection(hand,table.players[id].cards,table.board))||''
    const amount=n=>n?fmt(n):'—'
    const tone=n=>n>0?'plus':n<0?'minus':''
    const signed=n=>(n>0?'+':'')+fmt(n)
    const netTotal=rows.reduce((sum,row)=>sum+row.net,0)
    const active=rows[0].state==='未参赛'?rows.find(row=>row.paid>0).id:0
    const first=pools[0]
    const chips=(label,n,kind)=>'<span class="pool-chip '+kind+'">'+label+' · <b>'+fmt(n)+'</b></span>'
    const pieces=pools.map((p,i)=>chips(p.label,p.amount,'part'+i))
    if(refund)pieces.push(chips('退回',refund,'returned'))
    const totals='<div class="payout-total"><span>全桌投入 <b>'+fmt(total)+'</b></span><i>＝</i>'+pieces.join('<i>＋</i>')+'</div>'
    const capped=first.eligible.filter(id=>rows[id].cost===first.cap)
    const rule=pools.length>1?subject(capped)+'全下时共投了 '+fmt(first.cap)+'，只能争主池。多出的部分另算边池，只有往这个池里出过筹码、又没弃牌的人能赢。':
      refund?'没有人跟上的筹码先退给本人。其余筹码只组成一个主池，退回的部分不算赢。':
      show?'大家只争一个主池。弃牌的人留下已投的筹码，但不能再赢。':'其他人都弃牌了，最后留下的人收下主池。'
    const max=Math.max(...rows.map(r=>r.paid))
    const bar=(row)=>{
      const segments=pools.map((p,i)=>[p.contributions[row.id],'part'+i])
      segments.push([row.refund,'returned'])
      return '<span class="stake-bar" aria-hidden="true">'+segments.filter(([n])=>n).map(([n,cls])=>
        '<i class="'+cls+'" style="width:'+100*n/max+'%"></i>').join('')+'</span>'
    }
    const ledger=rows.map(row=>{
      const {id,paid,refund,won,net,state}=row
      const entry=btn('traceSeat',who(id)+'<span>'+state+'</span>'+bar(row),'seat-bill',
        'data-trace="'+id+'" aria-pressed="'+(active===id)+'" aria-controls="seatBreakdown"')
      return '<tr><th scope="row">'+entry+'</th><td>'+fmt(paid)+'</td><td>'+amount(refund)+'</td><td>'+amount(won)+
        '</td><td class="'+tone(net)+'">'+signed(net)+'</td></tr>'
    }).join('')
    function receipt(row){
      const {id,state,paid,won,refund,net}=row
      const path=pools.flatMap((p,i)=>p.contributions[id]?[chips(p.label,p.contributions[id],'part'+i)]:[])
      if(refund)path.push(chips('退回',refund,'returned'))
      const skipped=pools.filter(p=>!p.eligible.includes(id))
      const why=state==='未参赛'?'本手开始前已淘汰，没有投入。':state==='弃牌'?
        (paid?'已投的 '+fmt(paid)+' 枚留在池里。':'')+'弃牌后不能赢任何池。':
        skipped.length?'只投到 '+fmt(row.cost)+'，不能争'+namesOfPools(skipped)+'。':
        refund?'多投的 '+fmt(refund)+' 枚无人跟注，已退回。':''
      const line=paid?'<div>'+subject([id])+'投入 '+fmt(paid)+' ＝ '+path.join(' ＋ ')+'</div>':'<div>'+subject([id])+'本手投入 0</div>'
      const sum='分得 '+fmt(won)+' ＋ 退回 '+fmt(refund)+' − 投入 '+fmt(paid)+' ＝ <b class="'+tone(net)+'">'+
        (net>0?'净赢 '+fmt(net):net<0?'净输 '+fmt(-net):'持平')+'</b>'
      return '<div data-receipt="'+id+'"'+(id===active?'':' hidden')+'>'+line+'<div>'+sum+'</div>'+(why?'<p>'+why+'</p>':'')+'</div>'
    }
    const namesOfPools=ps=>ps.map(p=>p.label).join('、')
    const accounts='<div class="player-ledger"><h3>每个人投了多少？<small>点名字看这笔账</small></h3>'+
      '<table><thead><tr><th scope="col">玩家</th><th scope="col">投入</th><th scope="col">退回</th><th scope="col">分得</th><th scope="col">净变化</th></tr></thead>'+
      '<tbody>'+ledger+'</tbody><tfoot><tr><th scope="row">合计</th><td>'+fmt(total)+'</td><td>'+fmt(refund)+'</td><td>'+fmt(distributed)+'</td><td>'+signed(netTotal)+'</td></tr></tfoot></table>'+
      '<div id="seatBreakdown" aria-live="polite">'+rows.map(receipt).join('')+'</div></div>'
    function poolCard(p,i){
      const grouped=new Map()
      p.contributions.forEach((n,id)=>{
        if(!n)return
        if(!grouped.has(n))grouped.set(n,[])
        grouped.get(n).push(id)
      })
      const terms=[...grouped].sort(([a],[b])=>b-a).map(([n,ids])=>
        ids.length>1?ids.length+' 人 × '+fmt(n):who(ids[0])+' '+fmt(n))
      const cut=i?'每人最多再出 '+fmt(p.cap)+' − '+fmt(p.from)+' ＝ '+fmt(p.cap-p.from):
        pools.length>1?'每人最多出 '+fmt(p.cap):'所有人实际投入'
      const compare=show?btn(example?'examplePool':'selectPool','看比牌 ›','compare-pool','data-pool="'+i+'" aria-label="看'+p.label+'比牌"'):''
      const eligible=[...p.eligible].sort((a,b)=>a-b)
      const split=p.shares.length>1
      const shares=p.shares.map(([id,n])=>'<b>'+subject([id])+'得 '+fmt(n)+'</b>').join('、')
      const best=hands[p.winners[0]]
      const reason=!show?'其余人弃牌':eligible.length===1?'其他出资者已弃牌':handName(best)
      const five=show&&!split&&pools.length<=2?'<div class="pool-best"><span>最佳五张</span>'+bestCards(p.winners[0],best)+'</div>':''
      const odd=p.oddTo.length?'<p>并列者各分 '+fmt(Math.floor(p.amount/p.shares.length))+'。从庄位后顺时针分零头，'+subject(p.oddTo)+
        (p.oddTo.length>1?'各':'')+'多得 1 枚。</p>':''
      return '<article class="pool-card part'+i+'"><header><b>'+p.label+' · '+fmt(p.amount)+'</b><span>'+cut+'</span>'+compare+'</header>'+
        '<dl><dt>怎么凑</dt><dd>'+terms.join(' ＋ ')+' ＝ '+fmt(p.amount)+'</dd>'+
        '<dt>谁能赢</dt><dd>'+names(eligible)+'</dd>'+
        '<dt>'+(split?'平分':'分给谁')+'</dt><dd>'+shares+' <span>· '+reason+'</span></dd></dl>'+five+odd+'</article>'
    }
    const returned=rows.filter(row=>row.refund).map(row=>'<p class="refund-line"><b>退回 '+who(row.id)+' '+fmt(row.refund)+'</b>　投了 '+fmt(row.paid)+
      '，其他人最多跟到 '+fmt(row.cost)+'，差额退回本人。</p>').join('')
    const winner=showdown.uncontested(table)
    const pocket=winner?.pocket.length?'<div class="payout-pocket"><b>'+subject([winner.id])+(winner.hand?'的原牌':'的底牌')+'</b>'+
      (dealt(winner.id,winner.hand)||tiny(winner.pocket))+
      (winner.hand?'<b>最佳五张</b>'+bestCards(winner.id,winner.hand):'<span>公共牌还没发，暂时凑不出五张。</span>')+'</div>':''
    const pots='<div class="pool-list"><h3>每个池分给谁？</h3>'+pools.map(poolCard).join('')+returned+pocket+'</div>'
    const reveal=show?'<details class="payout-hands"><summary>查看所有摊牌者的原牌与最佳五张</summary>'+
      '<p>每人上排亮起的牌组成下排最佳五张，暗下的牌没用到。</p><div>'+
      hands.map((h,i)=>h?'<div><b>'+who(i)+'</b>'+dealt(i,h)+'<span>'+handName(h)+'</span>'+bestCards(i,h)+'</div>':'').join('')+'</div></details>':''
    return totals+'<p class="pool-rule">'+rule+'</p><div class="payout-body">'+accounts+pots+'</div>'+reveal
  }
  return {render}
})(typeof module==='undefined'?Holdem:require('./holdem.js'),
   typeof module==='undefined'?PokerShowdown:require('./showdown.js'))
if(typeof module!=='undefined')module.exports=PokerPayout
