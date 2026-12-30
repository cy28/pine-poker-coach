'use strict'
// 纯规则引擎。座次从玩家开始顺时针编号，筹码单位为正整数。
const Holdem = (() => {
  const RANKS = '23456789TJQKA', SUITS = 'shdc'
  const DECK = [...SUITS].flatMap(s => [...RANKS].map(r => r + s))
  const STREETS = ['翻牌前', '翻牌圈', '转牌圈', '河牌圈']
  const HANDS = ['高牌', '一对', '两对', '三条', '顺子', '同花', '葫芦', '四条', '同花顺', '皇家同花顺']
  const NAMES = ['我', 'James', 'Sophia', 'Ethan', 'Daniel', 'Isabella']
  const BUY = 1000, SB = 5, BB = 10
  const format=(buy,reserve,hands,level)=>Object.freeze({buy,reserve,capital:buy+reserve,total:(buy+reserve)*NAMES.length,hands,level})
  const MATCH=format(1500,750,20,4)
  // 两版旧存档都没写手数上限。只看总额无法区分同本金的 20 手和 30 手赛。
  const formats=[MATCH,format(1500,750,30,6),format(2000,2000,30,6)]
  const matchFormat=(total,maxHands=30)=>formats.find(f=>f.total===total&&f.hands===maxHands)??null
  const bigBlind=(hand,rules=MATCH)=>BB*2**Math.floor((hand-1)/rules.level)
  const rank = c => RANKS.indexOf(c[0]) + 2
  const label = n => n === 10 ? '10' : RANKS[n-2]
  const sum = xs => xs.reduce((s,n) => s+n, 0)
  const chips = ps => sum(ps.map(p => p.stack + p.paid))
  function shuffle(cards, rng = Math.random) {
    const d = cards.slice()
    for (let i=d.length-1; i>0; i--) {
      const j = Math.floor(rng()*(i+1))
      ;[d[i],d[j]] = [d[j],d[i]]
    }
    return d
  }
  function run(ranks) {
    const unique = [...new Set(ranks)]
    if (unique[0] === 14) unique.push(1)
    for (let i=0;i+4<unique.length;i++) {
      if (unique[i] - unique[i+4] === 4) return unique.slice(i,i+5).map(r => r === 1 ? 14 : r)
    }
    return null
  }
  // 对 5 至 7 张牌直接找出最佳五张。相同点数的花色不参与比较。
  function evaluate(cards) {
    if (cards.length < 5 || cards.length > 7) throw Error('需提供 5 至 7 张牌')
    const sorted = cards.slice().sort((a,b) => rank(b)-rank(a))
    const ranks = sorted.map(rank), bySuit = {}, groups = new Map()
    for (const c of sorted) {
      ;(bySuit[c[1]] ??= []).push(c)
      const r = rank(c)
      if (!groups.has(r)) groups.set(r, [])
      groups.get(r).push(c)
    }
    const all = [...groups.keys()]
    const same = n => all.filter(r => groups.get(r).length >= n)
    const finish = (type,key,best,used=5) => {
      let value = type
      for (let i=0; i<5; i++) value = value*15+(key[i]||0)
      return {type, name:HANDS[type], value, key, best, made:best.slice(0,used)}
    }
    const flush = Object.values(bySuit).find(x => x.length >= 5)
    if (flush) {
      const seq = run(flush.map(rank))
      if (seq) return finish(seq[0]===14?9:8,[seq[0]],seq.map(r => flush.find(c => rank(c)===r)))
    }
    const four = same(4)[0], triple = same(3)[0], pairs = same(2)
    const one = r => groups.get(r)[0]
    if (four) {
      const k = all.find(r => r!==four)
      return finish(7,[four,k],[...groups.get(four),one(k)],4)
    }
    const pair = pairs.find(r => r!==triple)
    if (triple && pair) return finish(6,[triple,pair],[...groups.get(triple),...groups.get(pair).slice(0,2)])
    if (flush) return finish(5,flush.slice(0,5).map(rank),flush.slice(0,5))
    const seq = run(ranks)
    if (seq) return finish(4,[seq[0]],seq.map(one))
    if (triple) {
      const k = all.filter(r => r!==triple).slice(0,2)
      return finish(3,[triple,...k],[...groups.get(triple),...k.map(one)],3)
    }
    if (pairs.length >= 2) {
      const [a,b] = pairs, k = all.find(r => r!==a && r!==b)
      return finish(2,[a,b,k],[...groups.get(a),...groups.get(b),one(k)],4)
    }
    if (pair) {
      const k = all.filter(r => r!==pair).slice(0,3)
      return finish(1,[pair,...k],[...groups.get(pair),...k.map(one)],2)
    }
    return finish(0,ranks.slice(0,5),sorted.slice(0,5),1)
  }
  function describe(h) {
    const [x,y] = h.key.map(label)
    return [x+' 高牌','一对 '+x,x+' 和 '+y,'三张 '+x,x+' 高顺子',x+' 高同花',x+' 满 '+y,'四张 '+x,x+' 高同花顺','同花 10 至 A'][h.type]
  }
  // 下注结束就能确定各池金额、争夺者和应退筹码，不依赖尚未发出的公共牌。
  function potLayers(players) {
    const levels = [...new Set(players.map(p => p.paid))].filter(x => x>0).sort((a,b)=>a-b)
    let previous=0
    const layers=[]
    for (const cap of levels) {
      const inPot = players.map((p,i) => i).filter(i => players[i].paid >= cap)
      const amount = (cap-previous)*inPot.length
      previous = cap
      const eligible = inPot.filter(i => !players[i].fold)
      if (!eligible.length) throw Error('无有效争夺者')
      // 弃牌者的投入差异不会形成边池。先合并，再分配奇数筹码。
      const last=layers.at(-1), refund=inPot.length===1
      if (last && !refund && last.eligible.length===eligible.length) last.amount+=amount
      else layers.push({amount,eligible,refund})
    }
    return layers
  }
  function splitPots(players, button, scores, layers=potLayers(players)) {
    return layers.map(({amount,eligible,refund}) => {
      const best = Math.max(...eligible.map(i => scores[i]))
      const order = i => (i-button+players.length-1)%players.length
      const winners = eligible.filter(i => scores[i]===best).sort((a,b)=>order(a)-order(b))
      const shares = winners.map((i,j) => [i,Math.floor(amount/winners.length)+(j<amount%winners.length?1:0)])
      return {amount,winners,shares,refund}
    })
  }
  class Game {
    constructor({match=false,tutorial=!match, rng=Math.random, firstButton}={}) {
      this.rng = rng
      this.match=match
      this.format=match?MATCH:null
      if(firstButton!==undefined&&(!Number.isInteger(firstButton)||firstButton<0||firstButton>=NAMES.length))
        throw Error('庄位无效')
      // start 会先换庄。新手首桌可以指定庄位，让玩家在翻牌前第一个行动。
      this.button = tutorial ? 3 : firstButton===undefined ? Math.floor(rng()*6) : (firstButton+5)%6
      this.hand=0
      this.players=NAMES.map((name,id)=>({name,id,stack:match?MATCH.buy:BUY,reserve:match?MATCH.reserve:0,paid:0}))
      this.start(tutorial)
    }
    get pot() {return this.done ? sum(this.result.wins) : sum(this.players.map(p => p.paid))}
    get alive() {return this.players.filter(p => !p.fold)}
    get ready() {return this.alive.filter(p => p.stack>0)}
    get runningOut() {return !this.done && this.actor===-1}
    get complete() {
      return this.match&&this.done&&(this.hand>=this.format.hands||this.players.filter(p=>p.stack+p.reserve>0).length<=1)
    }
    start(tutorial=false) {
      if (this.hand && !this.done) throw Error('上一手仍未完成')
      if(this.complete)throw Error('比赛已经结束')
      if(this.match&&tutorial)throw Error('比赛不能使用教学牌序')
      this.done=false; this.result=null; this.layers=null; this.tutorial=tutorial
      this.log=[]; this.street=0; this.board=[]; this.burn=[]
      this.roundStarts=[]; this.roundActions=[]; this.lastFull=null
      this.hand++
      this.bb=this.match?bigBlind(this.hand,this.format):BB
      this.sb=this.bb/2
      const fixed=tutorial?['As','Kh','Ad','Kc','7s']:[]
      this.deck=shuffle(DECK.filter(c=>!fixed.includes(c)),this.rng)
      this.fixedFlop=fixed.slice(2)
      for (const p of this.players) {
        if (!p.stack&&!this.match) { p.stack=BUY; this.note(p.name+' 补充 '+BUY+' 枚练习筹码') }
        if (!p.stack&&p.reserve) {
          p.stack=p.reserve; p.reserve=0
          this.note(p.name+' 启用备用筹码 '+p.stack)
        }
        const out=!p.stack
        Object.assign(p,{cards:[],out,fold:out,bet:0,paid:0,actedAt:null,action:'',gain:0})
      }
      const next=id=>{
        do{id=(id+1)%6}while(this.players[id].out)
        return id
      }
      // 转入单挑时沿用上一手的大盲轮转顺序，避免同一人连交两次大盲。
      const heads=this.alive.length===2
      this.button=heads&&this.big!==undefined?next(next(this.big)):next(this.button)
      this.small=heads?this.button:next(this.button)
      this.big=next(this.small)
      this.dealOrder=[]
      for(let id=next(this.button);;id=next(id)){
        this.dealOrder.push(id)
        if(id===this.button)break
      }
      for (let k=0;k<2;k++) for (const id of this.dealOrder) {
        const p=this.players[id]
        p.cards.push(tutorial && p.id===0 ? fixed[k] : this.deck.pop())
      }
      this.initial=chips(this.players)
      this.target=this.bb; this.minStep=this.bb
      this.pay(this.players[this.small],this.sb,'小盲')
      this.pay(this.players[this.big],this.bb,'大盲')
      this.advance(this.big)
      if (tutorial) {
        // 首局使用真实行动抵达示例翻牌。五人各投入 20，Isabella 再下注 20。
        this.act('raise',20); this.act('fold')
        for (let i=0;i<4;i++) this.act('call')
        this.act('raise',20)
      }
    }
    note(text) {this.log.push({street:this.street,text})}
    pay(p,amount,action) {
      const cost=Math.min(amount,p.stack)
      p.stack-=cost; p.bet+=cost; p.paid+=cost
      const decision=action+(cost?' '+(action==='加注至'?p.bet:cost):'')
      p.action=p.stack?decision:(action==='小盲'||action==='大盲')?decision+'（全下）':'全下 '+p.bet
      this.note(p.name+' '+p.action)
      return decision
    }
    legal() {
      if (this.done || this.actor<0) return null
      const p=this.players[this.actor]
      const due=Math.max(0,this.target-p.bet), call=Math.min(p.stack,due)
      const max=p.stack+p.bet, full=this.target+this.minStep
      const reopened=p.actedAt===null || this.target-p.actedAt>=this.minStep
      const canRaise=max>this.target && reopened && this.ready.length>1
      return {due,call,check:due===0,full,min:Math.min(full,max),max,canRaise}
    }
    act(move,to=0) {
      const legal=this.legal()
      if (!legal) throw Error('当前无人行动')
      const i=this.actor,p=this.players[i]
      let decision='弃牌'
      if (move==='fold') {
        p.fold=true; p.action=decision; this.note(p.name+' 弃牌')
      } else if (move==='call' || (move==='check' && legal.check)) {
        decision=this.pay(p,legal.call,legal.check?'过牌':'跟注')
      } else if (move==='raise') {
        if (!legal.canRaise || !Number.isInteger(to) || to<legal.min || to>legal.max) throw Error('加注金额无效')
        decision=this.pay(p,to-p.bet,this.target?'加注至':'下注')
        if(to>=legal.full)this.lastFull={from:this.target,to}
        this.minStep=Math.max(this.minStep,to-this.target)
        this.target=to
      } else throw Error('无效行动')
      p.actedAt=this.target
      const action=p.action
      // 只记实际决定。交盲注、补筹和发公共牌都不占行动步数。
      // 全下也保留跟注、下注或加注的区别。跟注记本次实付，加注记本轮总额。
      this.roundActions[this.street].push({id:i,action:decision,...(!p.stack?{all:true}:{})})
      this.advance(i)
      return action
    }
    advance(last) {
      const ready=this.ready
      if (ready.length===1) {
        // 无人能再跟注时，最后一位只需匹配仍在局内的实际投入。
        this.target=Math.max(...this.alive.map(p=>p.bet))
      }
      for (let k=1;k<=6;k++) {
        const i=(last+k)%6,p=this.players[i]
        if (!p.fold && p.stack>0 && (p.bet<this.target || (ready.length>1 && p.actedAt===null))) {
          this.actor=i
          // 记录第一次实际获得行动权的顺序。后来弃牌、全下或再加注都不改写先手。
          if(!this.roundStarts[this.street]){
            this.roundActions[this.street]=[]
            this.roundStarts[this.street]=this.players.slice(i).concat(this.players.slice(0,i))
              .filter(q=>!q.fold&&q.stack>0).map(q=>q.id)
          }
          return
        }
      }
      this.actor=-1
      if (ready.length>1 && this.street<3) return this.dealStreet()

      // 本手不再下注。只有最高一层可能无人跟注，先退回，再发剩余公共牌。
      this.layers=potLayers(this.players)
      const top=this.layers.at(-1)
      if (top.refund) {
        const p=this.players[top.eligible[0]]
        p.stack+=top.amount; p.paid-=top.amount; p.bet-=top.amount
        this.target=p.bet
        this.note('退回未跟注筹码 · '+p.name+' +'+top.amount)
      }
      if (this.street===3 || this.alive.length===1) this.settle()
    }
    dealStreet() {
      if (!this.runningOut || this.street>=3) throw Error('还不能发公共牌')
      this.street++
      this.burn.push(this.deck.pop())
      if (this.street===1 && this.fixedFlop.length) this.board.push(...this.fixedFlop.splice(0))
      else for (let j=0;j<(this.street===1?3:1);j++) this.board.push(this.deck.pop())
      this.note(STREETS[this.street]+' · 底池 '+this.pot)
      this.target=0; this.minStep=this.bb; this.lastFull=null
      for (const p of this.players) {
        p.bet=0; p.actedAt=null
        if (!p.fold && p.stack) p.action=''
      }
      if (!this.layers) this.advance(this.button)
      else if (this.street===3) this.settle()
    }
    settle() {
      const ps=this.players, show=this.alive.length>1
      if (this.done || !this.layers || (show && this.street<3)) throw Error('当前不能结算')
      const hands=ps.map(p=>show && !p.fold ? evaluate([...p.cards,...this.board]):null)
      const pots=splitPots(ps,this.button,hands.map(h=>h?h.value:-1),this.layers)
      const wins=ps.map(()=>0),refunds=ps.map(()=>0)
      for (const pot of pots) for (const [i,n] of pot.shares) {
        if(pot.refund) refunds[i]+=n
        else wins[i]+=n
      }
      const winners=[...new Set(pots.filter(p=>!p.refund).flatMap(p=>p.winners))]
      // 结算明细保留原始投入（含退回），余额只再入账实际赢得的主池和边池。
      const paid=ps.map(p=>p.paid+refunds[p.id])
      this.result={show,total:sum(paid),pots,hands,wins,refunds,winners,paid}
      this.done=true; this.actor=-1
      for (const p of ps) {
        p.gain=wins[p.id]-p.paid; p.stack+=wins[p.id];p.paid=0;p.bet=0
      }
      if (chips(ps)!==this.initial) throw Error('筹码总数不一致')
      if(this.match&&this.initial+sum(ps.map(p=>p.reserve))!==this.format.total)throw Error('比赛资产不一致')
      for(const pot of pots) if (!pot.refund) this.note('分配 · '+pot.shares.map(([i,x])=>ps[i].name+' +'+x).join('、'))
    }
    // 唯一交给对手的输入。没有牌堆、他人手牌或未发公共牌。
    view(i) {
      const p=this.players[i]
      return {id:i,cards:p.cards.slice(),board:this.board.slice(),pot:this.pot,
        ...(this.match?{bb:this.bb,big:this.big}:{}),
        target:this.target,bet:p.bet,paid:p.paid,stack:p.stack,street:this.street,button:this.button,
        opponents:this.alive.length-1,legal:this.actor===i?this.legal():null,
        seats:this.players.map(({bet,paid,fold,stack})=>({bet,paid,fold,stack}))}
    }
  }
  return {RANKS,SUITS,DECK,STREETS,HANDS,NAMES,BUY,SB,BB,MATCH,matchFormat,bigBlind,rank,label,shuffle,evaluate,describe,Game,splitPots,chips}
})()
if (typeof module!=='undefined') module.exports=Holdem
