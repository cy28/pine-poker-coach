'use strict'
// 本地示例、模型服务和网页共用同一份对手输入与动作约定。
const PokerPolicy=(H=>{
  function snapshot(v){
    if(!v.legal||!Number.isInteger(v.id)||v.id<1||v.id>5)throw Error('只能在该对手行动时取局面')
    const {id,cards,board,button,pot,target,street,legal:l}=v
    return {
      id,cards:cards.slice(),board:board.slice(),button,pot,target,street,
      ...(v.bb>H.BB?{bb:v.bb}:{}),
      seats:v.seats.map(({bet,paid,stack,fold})=>({bet,paid,stack,fold})),
      legal:{check:l.check,call:l.call,full:l.full,raiseTo:l.canRaise?[l.min,l.max]:null}
    }
  }

  const fields=(obj,keys)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&
    Object.keys(obj).length===keys.length&&keys.every(k=>Object.hasOwn(obj,k))
  const chips=n=>Number.isSafeInteger(n)&&n>=0
  const seat=p=>fields(p,['bet','paid','stack','fold'])&&[p.bet,p.paid,p.stack].every(chips)&&
    p.bet<=p.paid&&typeof p.fold==='boolean'

  // 后端不接受自定义提示、教练数据、行动历史或任何额外字段。
  function validPosition(input){
    const bb=input?.bb??H.BB
    if(![10,20,40,80,160].includes(bb)||
      !fields(input,['id','cards','board','button','pot','target','street','seats','legal',...(bb>H.BB?['bb']:[])]))return false
    const {id,cards,board,button,pot,target,street,seats,legal}=input
    if(!chips(id)||id<1||id>5||!chips(button)||button>5||!chips(street)||street>3||
      !Array.isArray(cards)||cards.length!==2||!Array.isArray(board)||board.length!==[0,3,4,5][street]||
      !Array.isArray(seats)||seats.length!==6||!seats.every(seat)||
      !fields(legal,['check','call','full','raiseTo']))return false
    const known=cards.concat(board)
    if(!known.every(c=>H.DECK.includes(c))||new Set(known).size!==known.length)return false
    const {bet,fold,stack}=seats[id],alive=seats.filter(p=>!p.fold)
    if(fold||!stack||alive.length<2||!chips(pot)||pot!==seats.reduce((n,p)=>n+p.paid,0)||
      !chips(pot+stack)||!chips(target)||seats.some(p=>p.bet>target)||
      legal.check!==(target===bet)||legal.call!==Math.min(stack,target-bet)||
      !chips(legal.full)||legal.full<target+bb||legal.full>target+Math.max(bb,target))return false
    const r=legal.raiseTo,max=bet+stack
    return r===null||(
      Array.isArray(r)&&r.length===2&&r.every(chips)&&r[1]===max&&max>target&&
      r[0]===Math.min(legal.full,max)&&alive.some(p=>p!==seats[id]&&p.stack>0))
  }

  // 严格区分过牌与跟注。下注和加注都用本轮总额，绝不替无效金额取整或补齐。
  function action(reply,legal){
    if(reply?.move==='raise'){
      const range=legal.raiseTo
      if(fields(reply,['move','to'])&&range&&chips(reply.to)&&reply.to>=range[0]&&reply.to<=range[1])
        return ['raise',reply.to]
    }else if(fields(reply,['move'])&&(reply.move==='fold'||reply.move===(legal.check?'check':'call'))){
      return [reply.move]
    }
    return null
  }
  return {snapshot,validPosition,action}
})(typeof module==='undefined'?Holdem:require('./holdem.js'))
if(typeof module!=='undefined')module.exports=PokerPolicy
