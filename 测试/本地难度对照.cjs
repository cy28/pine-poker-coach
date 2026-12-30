'use strict'
// 固定牌序，每组开两桌并交换双方座位。每桌都从 1,000 枚开始，不承接胜负。
const H=require('../游戏/holdem.js')
const AI=require('../游戏/strategy.js')
const assert=require('node:assert/strict')
const pairs=Number(process.argv[2]||600),seed=Number(process.argv[3]||73013)
assert.ok(Number.isSafeInteger(pairs)&&pairs>1&&Number.isSafeInteger(seed))
function random(s){
  return ()=>{
    s=(s+0x6d2b79f5)|0
    let t=Math.imul(s^(s>>>15),s|1)
    t^=t+Math.imul(t^(t>>>7),t|61)
    return ((t^(t>>>14))>>>0)/4294967296
  }
}
const next=random(seed),totals=[]
for(let n=0;n<pairs;n++){
  const shuffleSeed=next()*2**32,decisions=H.NAMES.map(()=>next()*2**32)
  let gains=0,deal
  for(const flip of [0,1]){
    const g=new H.Game({tutorial:false,firstButton:n%6,rng:random(shuffleSeed)})
    const initial=g.players.flatMap(p=>p.cards).concat(g.deck)
    if(flip)assert.deepEqual(initial,deal)
    else deal=initial
    const rngs=decisions.map(random)
    // 0 号位用稳健型代打，两档在同一座位都用同一性格。
    const strong=id=>(id+flip)%2===0
    while(!g.done){
      if(g.runningOut){g.dealStreet();continue}
      const id=g.actor
      g.act(...AI.choose(g.view(id),rngs[id],strong(id)?'strong':'standard'))
    }
    assert.equal(H.chips(g.players),6*H.BUY)
    gains+=g.players.reduce((sum,p)=>sum+(strong(p.id)?p.gain:0),0)
  }
  totals.push(gains)
}
const mean=totals.reduce((a,x)=>a+x,0)/pairs
const se=Math.sqrt(totals.reduce((a,x)=>a+(x-mean)**2,0)/(pairs-1)/pairs)
const bb100=chips=>+(chips*100/(6*H.BB)).toFixed(2)
console.log({seed,pairs,hands:2*pairs,strongNet:mean*pairs,per100InBigBlinds:bb100(mean),
  pairedStandardError:bb100(se),positivePairs:totals.filter(x=>x>0).length,negativePairs:totals.filter(x=>x<0).length})
