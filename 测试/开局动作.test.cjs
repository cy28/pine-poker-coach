'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {openingPlan}=require('../游戏/dealing.js')

function checkDeal(plan,order){
  const {cards,shuffle,first,interval,gap,flight,settle,flip,duration}=plan
  assert.ok(shuffle>0&&first>=shuffle)
  assert.ok(interval>0&&flight>0&&gap>=0&&settle>=0&&flip>0)
  assert.deepEqual(cards.map(c=>c.seat),[...order,...order])
  for(const [i,card] of cards.entries()){
    const round=i<order.length?0:1
    assert.equal(card.round,round)
    assert.equal(card.at,first+i*interval+round*gap)
    assert.equal(card.land,card.at+flight)
  }
  assert.equal(duration,cards.at(-1).land+settle)
  return duration+flip
}

test('标准、慢速和教程开局都在约四秒内完成洗牌、发两圈和自动翻底牌',()=>{
  for(const speed of [3000,5000,680]){
    const elapsed=checkDeal(openingPlan(3,speed),[4,5,0,1,2,3])
    assert.ok(elapsed>=3700&&elapsed<=4500,'开局总用时 '+elapsed+' 毫秒')
  }
})

test('快档更早翻开底牌，仍按原顺序逐张发完十二张',()=>{
  const order=[0,1,2,3,4,5]
  const normal=checkDeal(openingPlan(5,3000),order)
  const fast=checkDeal(openingPlan(5,240),order)
  assert.ok(fast<normal)
})

test('有淘汰席和单挑时只给在座者发牌，保留引擎给出的顺序和原数组',()=>{
  for(const seats of [[4,5,0,2],[3,0]]){
    const button=seats.at(-1),order=Object.freeze([...seats])
    const elapsed=checkDeal(openingPlan(button,3000,order),seats)
    assert.deepEqual(order,seats)
    const full=openingPlan(button,3000)
    assert.ok(elapsed<full.duration+full.flip)
  }
})
