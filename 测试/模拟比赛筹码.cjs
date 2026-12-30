'use strict'
// 复现标准赛实际首手庄位。按局号固定洗牌与决策种子，五位对手一律用默认加强档。
// 运行 node 测试/模拟比赛筹码.cjs 500 steady，可把 steady 换成 loose 或 call。
const H=require('../游戏/holdem.js')
const AI=require('../游戏/strategy.js')
const runs=Number(process.argv[2]??100),mode=process.argv[3]??'steady'
if(!Number.isSafeInteger(runs)||runs<1||!['steady','loose','call'].includes(mode))
  throw Error('请指定正整数场数和玩家打法 steady / loose / call')
const {buy,reserve,hands,level,total}=H.MATCH
const random=seed=>()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
function choose(v,brain){
  if(!v.id&&mode==='call')return ['call']
  const move=AI.choose(v,brain,'strong')
  // 只放宽翻牌前会被稳健型放弃的小额跟注，保留原有加注和翻牌后决策。
  if(!v.id&&mode==='loose'&&!v.street&&v.target<=3*v.bb&&move[0]==='fold')return ['call']
  return move
}
const median=xs=>{
  if(!xs.length)return null
  const a=xs.slice().sort((x,y)=>x-y),i=Math.floor(a.length/2)
  return (a[i]+a[a.length-1-i])/2
}
const stats=Array.from({length:hands},(_,i)=>({hand:i+1,bb:H.bigBlind(i+1),stacks:[],refills:0,out:0,decisions:0,raise:0}))
let deals=0,early=0,heroFlops=0,tableOut=0,tableRefills=0,multi=0
const refillHands=[],outHands=[]
for(let i=0;i<runs;i++){
  const g=new H.Game({match:true,firstButton:3,rng:random(10751+7919*i)})
  let used=false
  do{
    if(g.done)g.start()
    const row=stats[g.hand-1],hero=g.players[0],brain=random(23765+184129*i+1234777*(g.hand-1))
    deals++
    if(!hero.out){
      // 已转入的备用算桌上筹码，先把本手已交盲注加回来，未启用的备用不参与下注。
      row.stacks.push(hero.stack+hero.paid)
      if(!hero.reserve&&!used){
        used=true
        row.refills++
        refillHands.push(g.hand)
      }
    }
    let seen=false,first=true
    while(!g.done){
      if(g.runningOut)g.dealStreet()
      else{
        const v=g.view(g.actor)
        if(!v.id&&!v.street&&first){
          first=false
          row.decisions++
          if(v.legal.canRaise&&v.legal.max>v.legal.full)row.raise++
        }
        g.act(...choose(v,brain))
      }
      if(!seen&&g.board.length>=3){
        seen=true
        if(!hero.fold)heroFlops++
        if(g.alive.length>=4)multi++
      }
    }
    if(!hero.out&&!hero.stack&&!hero.reserve){
      row.out++
      outHands.push(g.hand)
    }
    if(g.players.reduce((n,p)=>n+p.stack+p.reserve,0)!==total)throw Error('结算后总资产变化')
  }while(!g.complete)
  if(g.hand<hands)early++
  if(g.players.some(p=>!p.stack&&!p.reserve))tableOut++
  tableRefills+=g.players.filter(p=>!p.reserve).length
}
const rows=stats.map(({stacks,...s})=>({...s,played:stacks.length,median:median(stacks),
  under5:stacks.filter(n=>n<s.bb*5).length,under10:stacks.filter(n=>n<s.bb*10).length}))
const late=rows.slice(-level)
const sum=(list,k)=>list.reduce((n,x)=>n+x[k],0)
console.log(JSON.stringify({mode,runs,buy,reserve,hands,level,deals,early,heroFlops,multi,tableOut,tableRefills,
  refills:refillHands.length,medianRefillHand:median(refillHands),outs:outHands.length,medianOutHand:median(outHands),
  playedLast:rows.at(-1).played,lateDecisions:sum(late,'decisions'),lateRaisesPossible:sum(late,'raise'),rows},null,2))

