'use strict'
// 全下跟注与主动全下走不同按钮。是否有加注权只看引擎给出的合法动作。
const PokerAllIn=(()=>{
  function callGuide(v,others){
    const {call,due,max}=v.legal
    const short=call<due
    // 按整手累计投入分池，包含弃牌者已交的筹码。单人多投的最上层不算边池。
    const cap=v.paid+call
    const paid=others.map(p=>p.paid)
    const covered=Math.min(cap,Math.max(...paid))
    const contest=paid.reduce((n,x)=>n+Math.min(x,covered),covered)
    const excess=paid.map(x=>Math.max(0,x-cap)).sort((a,b)=>b-a)
    const refund=excess[0]-excess[1]
    const side=excess.reduce((sum,n)=>sum+n,0)-refund
    const mayGrow=others.some(p=>!p.fold&&p.stack&&p.paid<cap)
    const extra=side?'已有 '+side+' 枚在你的投入范围外，归边池，你不能赢这部分。':''
    const unmatched=refund?'还有 '+refund+' 枚暂时只有一人投入，最后无人跟上的部分会退回。':
      cap>covered?'若其他人都不再投，多出的 '+(cap-covered)+' 枚会退给你。':''
    return {
      title:short?'筹码不够也能全下跟注':'跟注就会全下',
      summary:short?'跟齐还差 '+due+' 枚，你可以用剩下的 '+call+' 枚继续。':
        '要跟到 '+v.target+' 枚，正好用完你剩下的 '+call+' 枚。',
      steps:[
        {title:'怎么跟？',text:'点「全下 '+call+'」就会直接跟注，本轮共投 '+max+' 枚。也可以弃牌，保留这 '+call+' 枚。'},
        {title:'能争多少？',text:'你这手累计投到 '+cap+' 枚。按目前投入，你能争夺 '+contest+' 枚（含你出的 '+covered+' 枚）。'+
          (mayGrow?'若还有人跟进，这部分可能增加。':'')},
        {title:'全下以后',text:'这手你不用再出筹码。'+(extra+unmatched||
          '你仍有资格比牌。若其他人另投筹码形成边池，只有参与边池的人能争夺。')}
      ]
    }
  }
  function guide(v){
    if(!v?.legal||v.id!==0)return null
    const {stack,bet,target}=v
    const {canRaise,call,max,full}=v.legal
    const others=v.seats.slice(1)
    if(call===stack)return callGuide(v,others)
    if(!canRaise){
      const live=others.some(p=>!p.fold&&p.stack)
      return {
        title:'现在不能全下',
        summary:'你可以补 '+call+' 枚跟注，或弃牌保留 '+stack+' 枚。',
        steps:[
          {title:'为什么不能加？',text:live?'你已投 '+bet+' 枚，后来只涨了 '+(target-bet)+' 枚，没达到最小加幅 '+(full-target)+' 枚。你这次还不能再加注。':
            '在局的对手都已全下，没人能跟你的额外下注。你只需决定要不要跟齐。'},
          {title:'跟注后',text:'本轮共投 '+target+' 枚，手里还剩 '+(stack-call)+' 枚。'}
        ]
      }
    }
    const move=target?'加注':'下注'
    const alternative=call?'只跟注补 '+call+' 枚。':'你也可以免费过牌。'
    const rule=target?'从 '+target+' 加到 '+max+'，加了 '+(max-target)+' 枚。':
      '本轮还没人下注，正常首注至少 '+full+' 枚。'
    const short=max<full
    const step=short?'你凑不到 '+full+' 枚，只有全下才能低于这个最低额。':
      target?'完整加注至少到 '+full+' 枚。':''
    const highest=Math.max(...others.map(p=>p.paid+(p.fold?0:p.stack)))
    const refund=v.paid+stack-highest
    return {
      title:'可以全下'+move,
      summary:bet?'本轮已投 '+bet+' 枚，再投手里全部 '+stack+' 枚，共 '+max+' 枚。':'再投手里全部 '+stack+' 枚，本轮共 '+max+' 枚。',
      steps:[
        {title:'怎么点？',text:'点「'+move+'」再选「全下」预览，点「全下 '+stack+'」才会投入。'+(v.bb?'本手不能动用备用筹码。':'')},
        {title:short?'为什么能低于最低额？':'和其他选择差多少？',text:alternative+rule+step},
        {title:'全下以后',text:'你这手不再行动。'+(refund>0?'对手的筹码有限，就算都跟，至少 '+refund+' 枚会退回给你。':
          '对手可以跟注或弃牌。最后没人跟上的部分会退回，跟上的部分才进入底池。')}
      ]
    }
  }
  return {guide}
})()
if(typeof module!=='undefined')module.exports=PokerAllIn
