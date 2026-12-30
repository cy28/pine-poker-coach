'use strict'
// 只记录标准赛的公开赛果。总资产在每手结算时更新，下注中的筹码暂归原主。
const PokerMatch=((H,AI)=>{
  const {hands,level,buy,reserve,capital}=H.MATCH
  const limit=10,key='pine-holdem-matches-v1'
  const formatOf=(players,maxHands)=>H.matchFormat(players.reduce((n,p)=>n+p.stack+p.paid+p.reserve,0),maxHands)
  const reportFormat=report=>formatOf(report.players,report.maxHands)
  function standings(players){
    const starting=formatOf(players)?.capital??capital
    const rows=players.map(({id,stack,paid,reserve})=>{
      const table=stack+paid,total=table+reserve
      return {id,table,reserve,total,net:total-starting}
    }).sort((a,b)=>b.total-a.total)
    for(const r of rows)r.rank=1+rows.findIndex(x=>x.total===r.total)
    return rows
  }
  function fresh(){
    return {played:0,wins:0,best:-1,largest:0,loss:0,lossHand:0}
  }
  function track(stats,g){
    if(!g.match||!g.done||g.hand!==stats.played+1||g.players[0].out)throw Error('不能统计这一手')
    stats.played++
    const r=g.result
    if(r.winners.includes(0))stats.wins++
    stats.largest=Math.max(stats.largest,r.wins[0])
    stats.best=Math.max(stats.best,r.hands[0]?.type??-1)
    const lost=-g.players[0].gain
    if(lost>stats.loss){
      stats.loss=lost
      stats.lossHand=g.hand
    }
  }
  // 玩家出局后可直接结算余局。保留玩家最后一手供复盘，不让模型请求或模拟结果改写原局。
  function finish(game,stats,difficulty){
    if(!game.match||!game.done||stats.played!==game.hand)throw Error('本手尚未结算')
    if(!game.complete&&(game.players[0].stack||game.players[0].reserve))throw Error('还有比赛筹码')
    const g=Object.assign(Object.create(H.Game.prototype),{
      hand:game.hand,match:true,format:game.format,button:game.button,big:game.big,rng:game.rng,done:true,
      players:game.players.map(({id,name,stack,reserve})=>({id,name,stack,reserve,paid:0}))
    })
    while(!g.complete){
      g.start()
      while(!g.done){
        if(g.runningOut)g.dealStreet()
        else g.act(...AI.choose(g.view(g.actor),g.rng,difficulty))
      }
    }
    return {time:Date.now(),hand:g.hand,maxHands:g.format.hands,stats:{...stats},players:g.players.map(({id,stack,reserve})=>({id,stack,reserve,paid:0}))}
  }
  function valid(report){
    const int=(n,max)=>Number.isSafeInteger(n)&&n>=0&&n<=max
    const p=report?.players,s=report?.stats
    if(!Array.isArray(p)||p.length!==6||!p.every((r,id)=>r?.id===id&&Number.isSafeInteger(r.stack)&&
      r.stack>=0&&Number.isSafeInteger(r.reserve)&&r.paid===0))return false
    const format=reportFormat(report)
    return !!format&&p.every(r=>r.reserve===0||r.reserve===format.reserve)&&
      int(report.time,8640000000000000)&&int(report.hand,format.hands)&&report.hand>0&&
      (report.hand===format.hands||p.filter(r=>r.stack+r.reserve).length===1)&&
      int(s?.played,report.hand)&&s.played>0&&int(s.wins,s.played)&&Number.isInteger(s.best)&&s.best>=-1&&s.best<H.HANDS.length&&
      int(s.largest,format.total)&&int(s.loss,format.total)&&int(s.lossHand,s.played)
  }
  function history(storage){
    let rows=[],temporary=false
    function load(){
      if(temporary)return
      let raw
      try{storage??=localStorage;raw=storage.getItem(key)}catch{temporary=true;return}
      try{
        const list=JSON.parse(raw)
        rows=Array.isArray(list)?list.filter(valid).slice(0,limit):[]
      }catch{rows=[]}
    }
    load()
    function save(report){
      load()
      rows=report?[report,...rows].slice(0,limit):[]
      try{if(report)storage.setItem(key,JSON.stringify(rows));else storage.removeItem(key)}
      catch{temporary=true}
    }
    return {save,load,get rows(){return rows},get temporary(){return temporary}}
  }
  return {standings,fresh,track,finish,history,reportFormat,hands,level,buy,reserve,capital,limit}
})(...(typeof module==='undefined'?[Holdem,LocalPoker]:[require('./holdem.js'),require('./strategy.js')]))
if(typeof module!=='undefined')module.exports=PokerMatch
