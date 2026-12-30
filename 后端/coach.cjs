'use strict'
const H=require('../游戏/holdem.js')
const AI=require('../游戏/strategy.js')
const tips=require('../游戏/feedback.js')

const fields=(obj,keys)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&
  Object.keys(obj).length===keys.length&&keys.every(k=>Object.hasOwn(obj,k))
const chips=n=>Number.isSafeInteger(n)&&n>=0
const seat=p=>fields(p,['bet','paid','stack','fold'])&&[p.bet,p.paid,p.stack].every(chips)&&
  p.bet<=p.paid&&typeof p.fold==='boolean'
const byBoard=[0,3,4,5]

// 只接受固定问题所需的数值、布尔量和标准牌码。重新计算确定的牌型和代价。
function coachMessages(input){
  if(!fields(input,['cards','board','button','target','seats','minRaiseTo','sharePercent']))return null
  const {cards,board,button,target,seats,minRaiseTo,sharePercent}=input
  if(!Array.isArray(cards)||cards.length!==2||!Array.isArray(board)||!byBoard.includes(board.length)||
    !Array.isArray(seats)||seats.length!==6||!seats.every(seat)||
    !chips(button)||button>5||!chips(target)||!chips(sharePercent)||sharePercent>100)return null
  const known=cards.concat(board)
  if(!known.every(c=>H.DECK.includes(c))||new Set(known).size!==known.length)return null
  const {bet,paid,stack,fold}=seats[0]
  const opponents=seats.filter(s=>!s.fold).length-1
  const pot=seats.reduce((n,p)=>n+p.paid,0)
  if(fold||!stack||!opponents||!chips(pot+stack)||target<bet||seats.some(s=>s.bet>target))return null
  const due=target-bet, call=Math.min(due,stack)
  if(minRaiseTo!==null&&(!chips(minRaiseTo)||minRaiseTo<=target||minRaiseTo>bet+stack))return null
  const v={id:0,cards,board,paid,seats,legal:{call}}
  const {name,detail}=tips.hand(v)
  const {contest,ratio}=AI.price(v)
  const situation={
    street:H.STREETS[byBoard.indexOf(board.length)],button,seats,pot,target,opponents,
    cards,board,hand:name,detail,stack,due,call,left:stack-call,check:due===0,
    raiseTo:minRaiseTo===null?null:[minRaiseTo,bet+stack],
    contest,breakEvenPercent:call?Math.round(100*ratio):0,sharePercent
  }
  return [
    {role:'system',content:'你是六人桌虚拟筹码德州扑克教练。新手在自己的回合追问“为什么？”用简体中文纯文本，在 120 字内解释眼前的牌型、行动代价和一个风险。能过牌时解释为什么免费，否则说明跟注代价与回本门槛。仅依据给出的数据，不猜暗牌或未来牌，不保证结果，不替玩家行动。座位从 0 开始，0 是玩家，button 是庄位。cards 是玩家底牌，board 是公共牌。raiseTo 是本轮可加到的范围，null 表示不可加注。contest 是跟注后可争夺的筹码。breakEvenPercent 只考虑这次跟注。sharePercent 是随机对手下 320 次本地模拟的平均分池百分比，不等于获胜概率，未计后续下注和各边池差异。'},
    {role:'user',content:JSON.stringify(situation)}
  ]
}
module.exports={coachMessages}
