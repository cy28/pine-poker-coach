'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {sample}=require('../游戏/dealer.js')

const joints=['elbow','wrist','tip']
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)

test('向不同座位发牌后都能收回到下一张的起手位置',()=>{
  const rest=sample(-1)
  for(const aim of [-1,0,1]){
    for(const phase of [-.7,-.55,.45,.7]){
      const pose=sample(phase,aim)
      for(const joint of joints)assert.ok(distance(pose[joint],rest[joint])<1e-6,joint)
    }
  }
  assert.ok(distance(sample(0,-1).card,sample(0,1).card)>1,'松牌位置应随座位变化')
})

test('从抽牌到收手，手肘、手腕和指尖的轨迹都连续',()=>{
  for(const aim of [-1,0,1]){
    let previous=sample(-.55,aim)
    // 每个周期采样一千次，捕捉换姿势时突然跳动的关节。
    for(let i=-549;i<=450;i++){
      const pose=sample(i/1000,aim)
      for(const joint of joints){
        assert.ok(distance(previous[joint],pose[joint])<2,joint+' 在 '+i/1000+' 处跳动')
      }
      previous=pose
    }
  }
})

test('松牌后指尖还会顺势往前，收手时手腕走另一条弧线',()=>{
  const before=sample(-.02).tip,release=sample(0).tip,after=sample(.02).tip
  const follow=(release.x-before.x)*(after.x-release.x)+(release.y-before.y)*(after.y-release.y)
  assert.ok(follow>0,'松手时指尖不应立刻停住或反向')

  // 比较空间路径，避免仅因去程和回程速度不同就判定为两条弧线。
  const outbound=Array.from({length:551},(_,i)=>sample(-i/1000).wrist)
  const returning=Array.from({length:44},(_,i)=>sample((i+1)/100).wrist)
  assert.ok(returning.some(p=>outbound.every(q=>distance(p,q)>1)),'回程不应沿原路倒放')
})

test('公共牌在松手瞬间接上指下的牌，提前结束会收手并清掉飞牌',()=>{
  const {readFileSync}=require('node:fs'),{runInNewContext}=require('node:vm')
  const fx=require('../游戏/effects.js')
  const area=(left,top,width,height)=>({style:{},getBoundingClientRect:()=>({left,top,width,height})})
  const dealer=area(300,67,198,365),board=area(490,450,60,120)
  const backs=[],layer={append:el=>backs.push(el),replaceChildren:()=>backs.length=0}
  const stage={...area(0,0,1000,1000),querySelector:id=>id==='#dealer'?dealer:layer,querySelectorAll:()=>[board]}
  let draw,phase,aim
  const player=runInNewContext(readFileSync(require.resolve('../游戏/dealing.js'),'utf8')+'\nPokerDealing',{
    Holdem:require('../游戏/holdem.js'),document:{createElement:()=>({style:{}})},
    PokerEffects:{...fx,playFrames:(tick,skip)=>{draw=tick;return skip}},
    PokerDealer:{sample,paint:(el,p=-1,a)=>{phase=p;aim=a}}
  })
  const skip=player.boardDeal(stage,1,()=>{},()=>{})
  draw(359)
  assert.ok(phase<0&&backs[0].hidden)
  draw(360)
  assert.equal(phase,0)
  const {x,y,angle}=fx.hands(stage,dealer).point(sample(0,aim).card)
  assert.equal(backs[0].hidden,false)
  assert.ok(backs[0].style.transform.startsWith('translate('+x+'cqw,'+y+'cqh)'))
  assert.ok(backs[0].style.transform.includes('rotate('+angle+'deg)'))
  draw(382)
  assert.ok(phase>0)
  skip()
  assert.ok(phase<=-.55)
  assert.equal(backs.length,0)
  assert.equal(board.style.visibility,'')
})
