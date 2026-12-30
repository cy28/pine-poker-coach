'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const H=require('../游戏/holdem.js')
const AI=require('../游戏/strategy.js')
const coach=require('../游戏/coach.js')

const match=(firstButton=3)=>new H.Game({match:true,firstButton,rng:()=>.4})
function read(g,cards,board=g.board,level='strong'){
  const v={...g.view(0),cards,board}
  const advice=coach.demonstrate(v,level,{actions:g.roundActions[g.street],estimate:AI.estimate(v)})
  assert.equal(advice.analysis.length,4)
  for(const {title,text} of advice.analysis){
    assert.ok(title.length&&text.length>14)
    assert.doesNotMatch(title+text,/undefined|NaN|Infinity|[<>]/)
  }
  return {...advice,rows:advice.analysis.map(x=>x.text)}
}
function play(g,...seq){
  for(const m of seq)typeof m==='number'?g.act('raise',m):g.act(m)
}
test('分析区分眼下门槛和全桌齐跟假设，说明加注对大盲的代价与翻牌风险',()=>{
  const g=match()
  const q=read(g,['Qs','Qd'])
  assert.equal(q.label,'加注至 26')
  assert.match(q.rows[0],/还有 5 人/)
  assert.match(q.rows[1],/补 10 争 25.*40%.*10 ÷ 60 ≈ 17%/)
  assert.match(q.rows[2],/加到 26.*大盲要补 16/)
  assert.match(q.rows[3],/K、A/)
  const s=read(g,['Qs','Qd'],[],'standard')
  assert.equal(s.label,'加注至 30')
  assert.match(s.rows[2],/大盲要补 20/)
  const weak=read(g,['7s','2d'])
  assert.match(weak.rows[2],/至少再投 20.*保留 1500/)
  assert.match(weak.rows[3],/配上 7/)
  const big=match(4)
  while(big.actor!==0)big.act('call')
  const free=read(big,['7s','2d'])
  assert.equal(free.label,'过牌')
  assert.match(free.rows[0],/你是大盲.*5 人跟到 10.*本轮就结束/)
  assert.match(free.rows[2],/加注.*还要投 10/)
})

test('回到玩家时找出最新加注人和待回应的跟注者，精确比较跟注与再加的成本',()=>{
  const g=match()
  play(g,26,'call','fold','fold','fold',87)
  const j=read(g,['Js','Jd'])
  assert.equal(j.label,'跟注 61')
  assert.match(j.rows[0],/Isabella .*26 加到 87.*James 还要表态/)
  assert.match(j.rows[1],/61 ÷ 205 ≈ 30%.*随机/)
  assert.match(j.rows[2],/到 148.*多投 61/)
  const a=read(g,['As','Ac'])
  assert.match(a.rows[2],/跟齐后底池是 205.*再加 195.*95%/)
  const short=match(2)
  short.players[0].stack=12
  short.players[1].stack+=H.MATCH.buy-12
  play(short,120)
  const ace=read(short,['As','Ac'])
  assert.match(ace.rows[1],/补 12 争 39.*31%.*超出你投入/)
  assert.match(ace.rows[2],/全投进去/)
  assert.match(ace.rows[3],/不再需要你下注/)
})

test('用未知牌数讲清听牌和三条的改善机会，避免把已过牌的人算成待行动',()=>{
  const g=match()
  play(g,'call','fold','fold','fold','fold','call','call')
  const draw=read(g,['8h','7h'],['4c','Th','Qh'])
  assert.equal(draw.label,'过牌')
  assert.match(draw.rows[0],/1 人过牌.*进入转牌圈/)
  assert.match(draw.rows[3],/47 张.*9 张.*同花.*19%/)
  const set=read(g,['Qs','Qd'],['4c','Th','Qh'])
  assert.match(set.rows[3],/47 张.*7 张.*(葫芦|四条).*15%/)
  play(g,'call','call')
  const turn=read(g,['8h','7h'],['4c','Th','Qh','5s'])
  assert.match(turn.rows[3],/46 张.*9 张.*同花.*20%/)
  const straight=read(g,['8h','7h'],['6c','5d','Qh','2s'])
  assert.match(straight.rows[3],/46 张.*8 张.*顺子.*17%/)
})

test('河牌只举未知牌的反例，不预报真实底牌。公牌无敌时说明平分',()=>{
  const g=match()
  play(g,'call','fold','fold','fold','fold','call','call','call','call','call',20)
  const example=read(g,['Qs','Qd'],['4c','Th','Qh','Ks','2c'])
  assert.match(example.rows[3],/假如对手.*举例/)
  const tied=read(g,['2s','3d'],['Ah','Kh','Qh','Jh','Th'])
  assert.match(tied.rows[3],/没有任何两张能击败你.*平分/)
  assert.doesNotMatch(tied.rows.join(''),/可能更强|下一张/)
})

test('四轮示范不使用游戏随机数、未来牌、弃牌者手牌、播放器话术或其他额外字段',()=>{
  const g=match(),before=Math.random
  g.rng=Math.random=()=>assert.fail('禁止抽用发牌或对手的随机数')
  try{
    for(let street=0;street<4;street++){
      while(g.street!==street||g.actor!==0)g.act('call')
      const v=g.view(0),actions=g.roundActions[g.street]
      const original=structuredClone({v,actions})
      for(const level of ['strong','standard']){
        const report=coach.demonstrate(v,level,{actions})
        const polluted={...v,deck:g.deck,burn:g.burn,log:'<秘密>',
          seats:v.seats.map((s,i)=>({...s,cards:g.players[i].cards}))}
        const am=actions.map(a=>({...a,talk:'<秘密>'}))
        assert.deepEqual(coach.demonstrate(polluted,level,{actions:am,estimate:AI.estimate(v)}),report)
        const {move,reasons}=AI.suggest(v,level)
        assert.deepEqual(reasons,report.reasons)
        assert.deepEqual(move,AI.suggest(polluted,level).move)
        assert.doesNotMatch(JSON.stringify(report),/秘密|undefined|NaN|Infinity/)
      }
      assert.deepEqual({v,actions},original)
    }
  }finally{Math.random=before}
})
