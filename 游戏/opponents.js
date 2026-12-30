'use strict'
const PokerOpponents=((AI,policy,example)=>{
  // 每人一套短句，只按已经执行的公开动作挑选，不展示模型原文或额外消耗随机数。
  const lines=[
    null,
    {check:'先看看。',call:'这个价，我跟。',raise:'我来加点。',fold:'这手到这儿。'},
    {check:'我也等等。',call:'好，跟一次。',raise:'这次我主动。',fold:'嗯，我就不跟了。'},
    {check:'这次先过。',call:'奉陪！',raise:'来，接招！',fold:'好吧，下手见。'},
    {check:'轮到下一位。',call:'咱们继续。',raise:'换个节奏。',fold:'你们继续。'},
    {check:'我过啦。',call:'算我一个。',raise:'这回我领头。',fold:'我先歇一手。'}
  ]
  const phrase=(id,move)=>lines[id][move]
  const limits=[0,1,3,5,10,20]
  const failure={422:'模型回复无效',429:'服务次数用完',504:'模型超时'}
  async function ask(position,mode,signal,session){
    const res=await fetch('/api/opponent',{
      method:'POST',mode:'same-origin',redirect:'error',signal,
      headers:{'Content-Type':'application/json','X-Table-Mode':mode},
      body:JSON.stringify(position)
    })
    const left=res.headers.get('X-Calls-Left')
    if(left!==null&&/^\d+$/.test(left)&&!signal.aborted)session.remaining=Number(left)
    if(!res.ok)return {error:failure[res.status]||'模型不可用'}
    return {reply:await res.json()}
  }

  // 只在当前页面保留选择。消费次数在换手时归零，后端的总额度不随换手或刷新重置。
  function session(mode,{decide=example,remaining=null}={}){
    const enabled=mode==='model'||mode==='mock'
    const kinds=Array(6).fill('local'),failed=new Set()
    const status={used:0,limit:5,remaining}
    let current=null
    function cancel(){
      current?.controller.abort()
      current=null
    }
    function newHand(){
      cancel()
      status.used=0
      failed.clear()
    }
    function select(id,kind){
      if(!Number.isInteger(id)||id<1||id>5||
        !(kind==='local'||kind==='example'||(kind==='model'&&enabled)))return
      if(current?.id===id&&kind!==kinds[id])cancel()
      if(kind!==kinds[id])failed.delete(id)
      kinds[id]=kind
    }
    function setLimit(n){
      if(!limits.includes(n))return
      status.limit=n
      if(current?.kind==='model'&&status.used>n)cancel()
    }
    function blocked(id){
      if(failed.has(id))return '本手暂停'
      if(kinds[id]!=='model')return ''
      if(status.remaining===0)return '服务次数用完'
      if(status.used>=status.limit)return status.limit?'本手次数用完':'模型已暂停'
      return ''
    }
    function label(id){
      return kinds[id]==='example'?'示例策略':kinds[id]==='model'?(mode==='mock'?'模拟模型':'模型'):'本地'
    }
    // 设置面板或页面隐藏时保留同一次请求及其结果，恢复后才应用。切换该席或重开会作废。
    async function begin(v,ready){
      if(current)return
      const id=v.id,kind=kinds[id],reason=blocked(id)
      const controller=new AbortController(),signal=controller.signal
      const turn=current={id,kind,controller}
      if(reason||kind==='local'){
        turn.result={source:'本地',reason}
        return ready()
      }
      const position=policy.snapshot(v)
      if(kind==='model')status.used++
      let error='',move
      const timer=setTimeout(()=>controller.abort(),4000)
      try{
        const stop=new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error()),{once:true}))
        const attempt=kind==='model'?ask(position,mode,signal,status):
          Promise.resolve(decide(position,signal)).then(reply=>({reply}))
        const result=await Promise.race([attempt,stop])
        // 用未交给外部策略的原始视角复核，不信任策略改写过的范围。
        move=policy.action(result.reply,policy.snapshot(v).legal)
        if(!move)error=result.error||label(id)+'回复无效'
      }catch{
        error=label(id)+(signal.aborted?'超时':'不可用')
      }finally{
        clearTimeout(timer)
      }
      if(current!==turn)return
      if(error)failed.add(id)
      turn.result={source:error?'本地':label(id),move,reason:error}
      ready()
    }
    function take(v,level='strong'){
      if(!current?.result||current.id!==v.id)return null
      const {source,reason,move}=current.result
      current=null
      return {source,reason,move:move||AI.choose(v,Math.random,level)}
    }
    return {select,setLimit,newHand,begin,take,blocked,enabled,status,
      kind:id=>kinds[id],get pending(){return !!current},get ready(){return !!current?.result}}
  }
  return {session,phrase,limits}
})(...(typeof module==='undefined'?[LocalPoker,PokerPolicy,examplePolicy]:
  [require('./strategy.js'),require('./policy.js'),require('./example.js')]))
if(typeof module!=='undefined')module.exports=PokerOpponents
