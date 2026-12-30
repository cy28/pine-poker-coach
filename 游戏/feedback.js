'use strict'
// 只接收玩家视角。行动说明在扣筹码、发下一张牌或结算之前生成。
const PokerFeedback = (H=>{
  function choice(v){
    const {check,call,due}=v.legal
    if(check)return ['可以免费过牌，保留 '+v.stack,'过牌仍能争夺底池，弃牌则退出本手。']
    const title=(call===v.stack?'全下跟注 ':'跟注 ')+call+'，还剩 '+(v.stack-call)
    if(call<due)return [title,'跟齐需要 '+due+' 枚，弃牌可保留 '+v.stack+' 枚。']
    return [title,'弃牌保留 '+v.stack+(v.paid?'，已投 '+v.paid+' 留在底池。':'，本手不能再赢。')]
  }

  // 输入框是本轮总额。全下按钮与跟注按钮一样，只标本次实际扣除的金额。
  function wager(v,to){
    const cost=to-v.bet, left=v.stack-cost
    const label=left===0?'全下 '+cost:(v.target?'加注至 ':'下注 ')+to
    const why=!v.target?'定下本轮跟注额':v.legal.call?'先跟 '+v.legal.call+'，再加 '+(to-v.target):'比原注多 '+(to-v.target)
    const note=v.bet?'本轮已投 '+v.bet+'，确认后共投 '+to+'。':why+'。取消不扣筹码。'
    return {label,cost,left,why,note}
  }

  function receipt(v,move,to){
    const {call,due,check}=v.legal
    const explain=(action,why)=>({street:H.STREETS[v.street],action,why})
    if(move==='fold')return explain('弃牌','保留 '+v.stack+'，退出本手')
    if(move==='raise'){
      const {label,left,why}=wager(v,to)
      return explain(label,left?why:'本手无需再下注')
    }
    if(check)return explain('过牌','不花筹码，继续留在局中')
    if(call===v.stack)return explain('全下跟注 '+call,call<due?'只争投入覆盖的部分':'已跟齐，无需再下注')
    return explain('跟注 '+call+' 枚筹码','补齐本轮下注')
  }

  function hand(v){
    if(v.seats[v.id].fold)return {name:'已弃牌',detail:'本手不再投入',made:[]}
    const [a,b]=v.cards
    if(!v.board.length){
      if(a[0]===b[0])return {name:'口袋对子',detail:'一对 '+H.label(H.rank(a)),made:[a,b]}
      return {name:a[1]===b[1]?'同花起手':'起手牌',made:[]}
    }
    const cards=[...v.cards,...v.board], h=H.evaluate(cards)
    const detail=h.type===6?'三张 '+H.label(h.key[0])+' 带一对 '+H.label(h.key[1]):H.describe(h)
    // 用已翻开的牌还原上一轮。开关面板、快进或重复渲染都不会抹掉变化。
    let change=''
    if(v.board.length>3){
      const prior=H.evaluate(cards.slice(0,-1))
      change=prior.type===h.type?'仍是':prior.name+' →'
    }
    return {type:h.type,name:h.name,detail,made:h.made,change}
  }
  return {choice,wager,receipt,hand}
})(typeof module==='undefined'?Holdem:require('./holdem.js'))
if(typeof module!=='undefined')module.exports=PokerFeedback
