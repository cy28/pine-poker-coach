'use strict'
// 用相同牌序比较本地策略。玩家席也由本地稳健型控制，发牌与决策各用独立随机序列。
const H=require('../游戏/holdem.js')
const AI=require('../游戏/strategy.js')
const count=Number(process.argv[2]??100)
const level=process.argv[3]??'strong'
if(!Number.isSafeInteger(count)||count<1||!['strong','standard'].includes(level))
  throw Error('用法：node 测试/模拟多人入池.cjs 100 strong 或 node 测试/模拟多人入池.cjs 100 standard')
const random=seed=>()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
const playersAtFlop=Array(7).fill(0),eliminations=Array(6).fill(0)
let hands=0,heroFlops=0,heroMulti=0
for(let i=0;i<count;i++){
  const g=new H.Game({rng:random(10751+7919*i),match:true,firstButton:i%6})
  const initial=g.players.reduce((n,p)=>n+p.stack+p.paid+p.reserve,0)
  do{
    if(g.done)g.start()
    const brain=random(23765+184129*i+1234777*(g.hand-1))
    let participants=0
    while(!g.done){
      if(g.runningOut)g.dealStreet()
      else g.act(...AI.choose(g.view(g.actor),brain,level))
      if(!participants&&g.board.length>=3){
        participants=g.alive.length
        if(!g.players[0].fold){
          heroFlops++
          if(participants>=4)heroMulti++
        }
      }
    }
    hands++
    playersAtFlop[participants]++
    if(g.players.reduce((n,p)=>n+p.stack+p.reserve,0)!==initial)throw Error('结算后总资产变化')
  }while(!g.complete)
  eliminations[g.players.filter(p=>!p.stack&&!p.reserve).length]++
}
const flops=hands-playersAtFlop[0]
const multi=playersAtFlop.slice(4).reduce((n,x)=>n+x,0)
const pct=(a,b)=>b?(100*a/b).toFixed(1)+'%':'无样本'
console.log('难度',level,'比赛',count,'场，共',hands,'手，有人淘汰',count-eliminations[0],'场')
console.log('各场淘汰人数分布（0 到 5 人）',eliminations)
console.log('翻牌前结束',playersAtFlop[0],'手，翻牌人数分布（2 到 6 人）',playersAtFlop.slice(2))
console.log('至少四人看翻牌',multi,'手，占全部',pct(multi,hands),'，占有翻牌的',pct(multi,flops))
console.log('玩家席看翻牌',heroFlops,'手，其中至少四人',heroMulti,'手，占',pct(heroMulti,heroFlops))

