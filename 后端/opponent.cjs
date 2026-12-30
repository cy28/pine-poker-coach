'use strict'
const H=require('../游戏/holdem.js')
const AI=require('../游戏/strategy.js')
const policy=require('../游戏/policy.js')
const {createModel}=require('./model.cjs')

function opponentMessages(position){
  if(!policy.validPosition(position))return null
  const {id}=position
  return [
    {role:'system',content:'你是六人桌虚拟筹码德州扑克对手 '+H.NAMES[id]+'，打法为'+AI.profiles[id].name+
      '。只依据本次局面独立行动。id 是你的座位，seats 从 0 开始。cards 是你的底牌，board 是公共牌，button 是庄位。'+
      'pot 是当前底池，target 是本轮跟到的金额，bet 为本轮已投，paid 为本手已投，stack 为剩余。'+
      '只输出一个 JSON 对象。可弃牌 {"move":"fold"}。legal.check 为真可过牌 {"move":"check"}，否则可跟注 {"move":"call"}，投入 legal.call。'+
      'legal.full 是完整加注门槛。仅 legal.raiseTo 非 null 可下注或加注，输出 move 为 raise，另有整数 to 为本轮总额，严格落在 raiseTo 范围内，含两端。不要解释或附加其他字段。'},
    {role:'user',content:JSON.stringify(position)}
  ]
}

function createOpponent(config,{limit=30,simulated=false}={}){
  const complete=createModel({...config,timeoutMs:3000,maxTokens:64})
  if(!complete||!Number.isSafeInteger(limit)||limit<1)return null
  let remaining=limit
  return {
    mode:simulated?'mock':'model',
    get remaining(){return remaining},
    async request(position,signal){
      const messages=opponentMessages(position)
      if(!messages)return {status:400}
      if(!remaining)return {status:429}
      // 同一服务下的所有座位和标签页共享次数。发出前扣减，超时、取消和无效回答也计入。
      remaining--
      const {status,answer}=await complete(messages,signal)
      if(status!==200)return {status}
      let reply
      try{reply=JSON.parse(answer)}catch{return {status:422}}
      if(!policy.action(reply,position.legal))return {status:422}
      return {status:200,reply}
    }
  }
}
module.exports={createOpponent,opponentMessages}
