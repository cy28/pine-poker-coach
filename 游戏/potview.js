'use strict'
// 桌面的池子只根据整手已投入的筹码划分。摊牌前不读底牌，也不推测谁会赢。
const PokerPotView=(showdown=>{
  const pool=(index,amount,shares=[])=>({label:index?'边池 '+index:'主池',amount,shares})
  // 退回发生在结算前。盲注不记为行动，此时名牌仍保留盲注全下标志。
  const allIn=p=>!p.fold&&!p.out&&p.paid>0&&(p.stack===0||p.action?.includes('全下'))
  function split(game){
    if(!game)return false
    if(game.done)return showdown.hadAllIn(game)
    // 最高的一家可能已经收回没人跟的部分，余额重新大于零。
    return game.players.some(allIn)||game.roundActions?.some(round=>round.some(a=>a.all))||false
  }
  function view(game){
    const state={split:split(game),pending:0,pools:[]}
    if(!game)return state
    if(game.done){
      // 退款已回到原座位，不能再推一次。零头顺序和金额沿用结算结果。
      state.pools=game.result.pots.filter(p=>!p.refund).map((p,i)=>
        pool(i,p.amount,p.shares.map(([id,n])=>[id,n])))
      return state
    }
    if(!state.split){
      state.pools.push(pool(0,game.pot))
      return state
    }
    const paid=game.players.map(p=>p.paid).sort((a,b)=>b-a)
    const matched=paid[1]||0
    state.pending=paid[0]-matched
    // 只在真正全下的席位处切分。弃牌者留下已投的筹码，尚未行动的玩家
    // 还可能补齐，两者的当前投入都不应形成新的边池。
    const caps=new Set(game.players.filter(allIn).map(p=>Math.min(matched,p.paid)))
    caps.add(matched)
    let included=0
    for(const cap of [...caps].sort((a,b)=>a-b)){
      const total=paid.reduce((n,value)=>n+Math.min(cap,value),0)
      if(total>included)state.pools.push(pool(state.pools.length,total-included))
      included=total
    }
    return state
  }
  return {view,split,pools:game=>view(game).pools,pending:game=>view(game).pending}
})(typeof module==='undefined'?PokerShowdown:require('./showdown.js'))
if(typeof module!=='undefined')module.exports=PokerPotView
