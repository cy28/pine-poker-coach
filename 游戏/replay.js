'use strict'
// 本地学习记录只保存可复算的公开动作、自己的牌和实际亮过的牌。
const PokerReplay = (H=>{
  const key='pine-holdem-study-v1', limit=20, branchLimit=3, maxMoves=512
  const check=ok=>{if(!ok)throw Error('牌局记录无效')}
  const integer=(n,min=0,max=1000000000)=>Number.isSafeInteger(n)&&n>=min&&n<=max
  const fields=(obj,names)=>check(Object.keys(obj).length===names.length&&names.every(k=>Object.hasOwn(obj,k)))
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
  const hand=cs=>Array.isArray(cs)&&cs.length===2&&cs.every(c=>H.DECK.includes(c))

  // 教学开场也经过 act，单独记下自动操作的截止位置。
  class Game extends H.Game {
    start(tutorial=false){
      if(this.hand&&!this.done)throw Error('上一手仍未完成')
      if(this.complete)throw Error('比赛已经结束')
      this.stacks=this.players.map(p=>p.stack)
      if(this.match)this.reserves=this.players.map(p=>p.reserve)
      this.moves=[]
      super.start(tutorial)
      this.scripted=this.moves.length
    }
    act(move,to){
      const label=super.act(move,to)
      this.moves.push(move==='raise'?to:move==='fold'?'fold':'call')
      return label
    }
  }
  function record(g){
    check(g.done)
    return {
      hand:g.hand,tutorial:g.tutorial,button:g.button,stacks:g.stacks.slice(),
      ...(g.match?{reserves:g.reserves.slice(),maxHands:g.format.hands}:{}),
      cards:g.players[0].cards.slice(),board:g.board.slice(),
      shown:g.players.slice(1).map(p=>!p.fold?p.cards.slice():null),
      scripted:g.scripted,moves:g.moves.slice()
    }
  }

  // 只复制当前画面。过渡帧中 actor 为 -1，不能因此提前当作全下亮牌。
  function position(g,waiting=false,predeal=false){
    const {hand,tutorial,button,small,big,street,initial,target,minStep,done,result}=g
    const table=Object.assign(Object.create(H.Game.prototype),{
      hand,tutorial,button,small,big,street,initial,target,minStep,done,result,match:g.match,format:g.format,bb:g.bb,sb:g.sb,
      roundStarts:g.roundStarts.map(ids=>ids.slice()),lastFull:g.lastFull&&{...g.lastFull},
      roundActions:g.roundActions.map(actions=>actions.slice()),
      actor:waiting?-1:g.actor,board:g.board.slice(),
      players:g.players.map(({id,name,stack,bet,paid,fold,actedAt,action,gain,cards,reserve,out})=>
        ({id,name,stack,bet,paid,fold,actedAt,action,gain,reserve,out,cards:predeal?[]:cards.slice()}))
    })
    if(waiting)Object.defineProperty(table,'runningOut',{value:false})
    return table
  }

  // 用同一规则引擎核对每个动作。回放牌堆只有已经发出的公共牌和空的烧牌位。
  class Reader extends H.Game {
    frame(waiting=false,predeal=false){
      const lines=this.log.slice(this.cursor).map(e=>e.text)
      this.cursor=this.log.length
      const table=position(this,waiting,predeal)
      table.tutorial=this.isTutorial
      this.frames.push({table,lines})
    }
    pay(p,n,label){
      if(this.frames&&label==='小盲'&&this.log.length)this.frame(true,true)
      const decision=super.pay(p,n,label)
      if(this.frames&&label==='小盲')this.frame(true,true)
      return decision
    }
    dealStreet(){
      if(!this.layers)this.frame(true)
      super.dealStreet()
    }
    reveal(){
      this.players.slice(1).forEach((p,i)=>{
        const cs=this.shown[i]
        // 旧版直接收池时没有保存对手底牌。保留空位，不推测缺失的牌。
        if(!p.fold&&(this.alive.length>1||cs!==null)){
          check(hand(cs))
          p.cards=cs.slice()
        }else check(cs===null)
      })
    }
    settle(){
      this.frame(true)
      this.reveal()
      super.settle()
    }
    read(data){
      this.match=Object.hasOwn(data,'reserves')
      const matchFields=this.match?['reserves']:[]
      if(this.match&&Object.hasOwn(data,'maxHands'))matchFields.push('maxHands')
      fields(data,['hand','tutorial','button','stacks','cards','board','shown','scripted','moves',...matchFields])
      const {hand:number,tutorial,button,stacks,cards,board,shown,scripted,moves}=data
      check(integer(number,1)&&typeof tutorial==='boolean'&&integer(button,0,5))
      check(Array.isArray(stacks)&&stacks.length===6&&stacks.every(x=>integer(x)))
      if(this.match){
        const rs=data.reserves
        check(!tutorial&&Array.isArray(rs)&&rs.length===6&&rs.every(x=>integer(x)))
        const totals=stacks.map((n,i)=>n+rs[i])
        this.format=H.matchFormat(totals.reduce((s,x)=>s+x,0),data.maxHands)
        check(this.format&&number<=this.format.hands&&rs.every(x=>x===0||x===this.format.reserve))
        check(totals[0]&&totals[button]&&totals.filter(Boolean).length>=2)
      }
      check(hand(cards)&&Array.isArray(board)&&[0,3,4,5].includes(board.length))
      check(Array.isArray(shown)&&shown.length===5&&shown.every(cs=>cs===null||hand(cs)))
      const known=[...cards,...board,...shown.filter(Boolean).flat()]
      check(known.every(c=>H.DECK.includes(c))&&new Set(known).size===known.length)
      check(Array.isArray(moves)&&moves.length<=maxMoves&&moves.every(m=>m==='call'||m==='fold'||integer(m,1)))
      check(scripted===(tutorial?7:0))
      if(tutorial)check(number===1&&button===4&&stacks.every(x=>x===H.BUY)&&same(cards,['As','Kh'])&&
        same(board.slice(0,3),['Ad','Kc','7s'])&&same(moves.slice(0,7),[20,'fold','call','call','call','call',20]))

      this.frames=[]
      this.cursor=0
      this.isTutorial=tutorial
      this.hand=number-1
      this.done=true
      this.button=(button+5)%6
      this.big=undefined
      this.players.forEach((p,i)=>{p.stack=stacks[i];p.reserve=data.reserves?.[i]||0})
      this.start(false)
      this.shown=shown
      this.players.forEach(p=>p.cards=p.id?[]:cards.slice())
      this.deck=[null,...board.slice(0,3),null,board[3],null,board[4]].reverse()
      if(this.runningOut)this.reveal()
      this.frame()
      for(const [i,m] of moves.entries()){
        check(this.actor>=0&&!this.done)
        const next=this.frames.length,before=this.frames.at(-1)
        if(this.actor===0&&i>=scripted)before.decision=i
        if(typeof m==='number')this.act('raise',m)
        else this.act(m)
        if(this.runningOut)this.reveal()
        this.frame()
        if(before.decision!==undefined)this.frames[next].played=m
      }
      while(this.runningOut){
        this.dealStreet()
        this.frame()
      }
      check(this.done&&same(this.board,board))
      return this.frames
    }
  }
  const frames=data=>new Reader({tutorial:false,rng:()=>0}).read(data)

  // 分支从这一刻可见的牌重新抽样。不会把原局之后的公共牌、摊牌或随机序列带进来。
  function practiceRandom(){
    // 单独取随机数，反复练习不会消耗实战的发牌和对手随机序列。
    if(!globalThis.crypto?.getRandomValues)return Math.random
    const pool=new Uint32Array(256)
    let left=0
    return ()=>{
      if(!left){globalThis.crypto.getRandomValues(pool);left=pool.length}
      return pool[--left]/4294967296
    }
  }
  function retry(frame,data,rng=practiceRandom()){
    const {table,decision}=frame
    check(table.actor===0&&integer(decision)&&!table.done)
    const g=Object.assign(Object.create(Game.prototype),position(table),{
      log:[],layers:null,fixedFlop:[],rng,stacks:data.stacks.slice(),reserves:data.reserves?.slice(),scripted:data.scripted,
      moves:data.moves.slice(0,decision)
    })
    const seen=new Set([...g.players[0].cards,...g.board])
    g.deck=H.shuffle(H.DECK.filter(c=>!seen.has(c)),rng)
    for(const p of g.players.slice(1))if(!p.out)p.cards=[g.deck.pop(),g.deck.pop()]
    g.burn=g.deck.splice(g.deck.length-g.street)
    return g
  }

  function linked(original,decision,at,branch){
    check(decision&&integer(at)&&branch.hand===original.hand&&branch.button===original.button&&
      (branch.maxHands??30)===(original.maxHands??30)&&branch.tutorial===original.tutorial&&same(branch.cards,original.cards)&&same(branch.stacks,original.stacks)&&same(branch.reserves,original.reserves)&&
      same(branch.moves.slice(0,at),original.moves.slice(0,at))&&
      same(branch.board.slice(0,decision.table.board.length),decision.table.board))
  }
  function decode(raw){
    if(!raw)return []
    check(raw.length<=2000000)
    const rows=JSON.parse(raw)
    check(Array.isArray(rows)&&rows.length<=limit)
    let last=Infinity
    for(const row of rows){
      fields(row,['id','original','marks','branches'])
      check(integer(row.id,1)&&row.id<last)
      last=row.id
      const steps=frames(row.original)
      const find=at=>steps.find(f=>f.decision===at&&at!==undefined)
      check(Array.isArray(row.marks)&&row.marks.length<=maxMoves&&row.marks.every(find))
      check(Array.isArray(row.branches)&&row.branches.length<=branchLimit)
      let previous=Infinity
      for(const branch of row.branches){
        fields(branch,['no','at','data'])
        const {no,at,data}=branch
        check(integer(no,1)&&no<previous)
        previous=no
        linked(row.original,find(at),at,data)
        frames(data)
      }
    }
    return rows
  }

  function library(storage){
    let rows=[],temporary=false,invalid=false,clearFailed=false
    function refresh(){
      if(temporary)return
      let raw
      try{
        if(!storage)storage=localStorage
        raw=storage.getItem(key)
      }catch{temporary=true;return}
      try{rows=decode(raw);invalid=false}
      catch{rows=[];invalid=true}
    }
    refresh()
    function save(){
      invalid=false
      try{storage.setItem(key,JSON.stringify(rows))}
      catch{temporary=true}
    }
    function finish(g,source=null,at=null){
      const data=record(g)
      if(data.moves.length>maxMoves)return null
      if(!source){
        const row={id:(rows[0]?.id||0)+1,original:data,marks:[],branches:[]}
        rows.unshift(row)
        rows.length=Math.min(rows.length,limit)
        save()
        return row
      }
      if(!rows.includes(source))return null
      const branch={no:(source.branches[0]?.no||0)+1,at,data}
      source.branches.unshift(branch)
      source.branches.length=Math.min(source.branches.length,branchLimit)
      save()
      return branch
    }
    function toggle(row,at){
      if(!rows.includes(row)||!frames(row.original).some(f=>f.decision===at&&integer(at)))return
      if(row.marks.includes(at))row.marks=row.marks.filter(i=>i!==at)
      else row.marks.push(at)
      save()
    }
    function clear(){
      rows=[]
      invalid=false
      try{storage?.removeItem(key);clearFailed=false}
      catch{clearFailed=true}
    }
    return {finish,toggle,clear,refresh,get rows(){return rows},get temporary(){return temporary},
      get invalid(){return invalid},get clearFailed(){return clearFailed}}
  }
  return {Game,record,frames,retry,library,key,limit,branchLimit}
})(typeof module==='undefined'?Holdem:require('./holdem.js'))
if(typeof module!=='undefined')module.exports=PokerReplay
