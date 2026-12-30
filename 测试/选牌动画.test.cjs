'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const H=require('../游戏/holdem.js')
const {at,duration}=require('../游戏/pickflight.js')

// 按整段动画的比例采样，调快或调慢动画都不用修改预期毫秒数。
const times=Array.from({length:2049},(_,i)=>duration*i/2048)

test('先摆原牌，再亮选中的牌，之后移牌，全部落位才展示结果',()=>{
  assert.ok(Number.isFinite(duration)&&duration>0)
  const phases=[]
  for(const ms of times){
    const {phase,placed,progress}=at(ms)
    if(phase!==phases.at(-1))phases.push(phase)
    if(phase==='deal'||phase==='select')assert.equal(placed,0)
    if(phase!=='move')assert.equal(progress,0)
  }
  assert.deepEqual(phases,['deal','select','move','done'])
})

test('五张牌逐张移到目标位置，每张都有中间帧，已落位的牌不会倒退',()=>{
  const moving=new Set()
  let last=0
  for(const ms of times){
    const {phase,placed,progress}=at(ms)
    assert.ok(Number.isInteger(placed)&&placed>=0&&placed<=5)
    assert.ok(Number.isFinite(progress)&&progress>=0&&progress<=1)
    assert.ok(placed+progress>=last,'移牌进度在 '+ms+' 毫秒处倒退')
    last=placed+progress
    if(phase==='move'&&progress>0&&progress<1)moving.add(placed+1)
  }
  assert.deepEqual([...moving],[1,2,3,4,5])
})

test('最后一张落位时恰好结束，停留再久也不会启动第六张牌',()=>{
  assert.equal(at(duration-.001).phase,'move')
  for(const ms of [duration,duration+1,duration*3]){
    const {phase,placed,progress}=at(ms)
    assert.deepEqual({phase,placed,progress},{phase:'done',placed:5,progress:0})
  }
})

test('暂停、跳到结尾再回看，同一时刻仍对应同一张牌和进度',()=>{
  const samples=times.filter((_,i)=>i%31===0)
  const expected=samples.map(ms=>structuredClone(at(ms)))
  for(let i=samples.length-1;i>=0;i--){
    assert.deepEqual(at(samples[i]),expected[i])
    assert.deepEqual(at(samples[i]),expected[i])
  }
})

test('同桌的四条、两对和一对在同一时刻落位，牌力不影响节奏',()=>{
  const board=['As','Ah','Kd','Qd','9s']
  const hands=[['Ac','Ad'],['Kh','7h'],['4s','2s']].map(cards=>H.evaluate([...cards,...board]))
  assert.deepEqual(hands.map(h=>h.name),['四条','两对','一对'])
  for(const ms of times.filter((_,i)=>i%32===0)){
    const expected=at(ms)
    for(const hand of hands)assert.deepEqual(at(ms,hand),expected)
  }
})
