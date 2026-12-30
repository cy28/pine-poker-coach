'use strict'
// 只接收座位和已确认的动作，与牌桌音效共用音量。在首次使用时才解码相应语句。
const PokerSpeech=((lines,amounts,spoken)=>{
  const kinds=['check','call','bet','raise','fold','all']
  const pan=[0,-.49,-.26,.12,.30,.49]
  // 美式英语按千分组。整十、十几和十以下的数都有独立录音。
  function numberParts(n){
    if(!Number.isSafeInteger(n)||n<=0)return []
    for(const unit of [1e9,1e6,1e3,100]){
      if(n>=unit)return [...numberParts(Math.floor(n/unit)),unit,...numberParts(n%unit)]
    }
    if(n<20)return [n]
    return [n-n%10,...numberParts(n%10)]
  }
  function decode(data){
    const raw=atob(data),samples=new Float32Array(raw.length/2)
    for(let i=0;i<samples.length;i++){
      const value=raw.charCodeAt(2*i)|(raw.charCodeAt(2*i+1)<<8)
      samples[i]=(value<<16>>16)/32768
    }
    return samples
  }
  // 整句和轻读片段用 8 位对数量化，查表还原到 Web Audio 的浮点采样。
  const levels=Float32Array.from({length:256},(_,i)=>{
    const v=(i<<24>>24)/127
    return Math.sign(v)*Math.expm1(Math.abs(v)*Math.log(256))/255
  })
  function expand(data){
    const raw=atob(data),samples=new Float32Array(raw.length)
    for(let i=0;i<samples.length;i++)samples[i]=levels[raw.charCodeAt(i)]
    return samples
  }
  // 非常用金额保留句尾重音。只拼接有声部分，在交界处做约 20 毫秒的等功率交叠。
  function connect(parts,names,marks){
    const joined=new Float32Array(parts.reduce((n,p)=>n+p.length,0))
    let cursor=0
    for(const [i,part] of parts.entries()){
      let start=0,end=part.length
      if(i){
        while(start<end&&Math.abs(part[start])<.012)start++
        start=Math.max(0,start-110)
      }
      if(i<parts.length-1){
        while(end>start&&Math.abs(part[end-1])<.012)end--
        end=Math.min(part.length,end+170)
      }
      const overlap=Math.min(480,cursor,(end-start)>>2)
      cursor-=overlap
      // 声音裁掉多少、与上一段重叠多少，音素时间点就跟着移动多少。
      marks.push({name:names[i],offset:cursor-start,begin:cursor,end:cursor+end-start})
      for(let j=0;j<overlap;j++){
        const a=Math.PI*.5*j/overlap
        joined[cursor]=joined[cursor]*Math.cos(a)+part[start+j]*Math.sin(a)
        cursor++
      }
      joined.set(part.subarray(start+overlap,end),cursor)
      cursor+=end-start-overlap
    }
    return joined.subarray(0,cursor)
  }
  function clip(ctx,pieces,id,marks){
    const n=pieces.reduce((sum,p)=>sum+p.length,0),buffer=ctx.createBuffer(1,n,24000)
    const samples=buffer.getChannelData(0)
    let cursor=0
    for(const p of pieces){
      samples.set(p,cursor)
      cursor+=p.length
    }
    // 每 1/30 秒取一次响度。抑制气声和爆破音造成的口型抖动。
    const power=[0]
    for(let i=0;i<n;i+=800){
      let sum=0
      for(let j=i;j<Math.min(i+800,n);j++)sum+=samples[j]*samples[j]
      power.push(Math.min(1,Math.max(0,Math.sqrt(sum/800)*5.8-.065)))
    }
    power.push(0)
    const envelope=power.map((x,i)=>i&&i<power.length-1?.21*power[i-1]+.58*x+.21*power[i+1]:0)
    const sync=typeof module==='undefined'?PokerVisemes:require('./visemes.js')
    const lips=id?sync.compile(id,marks,samples):null
    return {buffer,envelope,duration:1000*buffer.duration,lips}
  }
  function create(audio){
    // 只缓存有限的字词。每次在同一缓冲区组装整句，同步播放声音和口型。
    const cache=new Map(),fixed=new Map()
    function fragment(data,packed=false){
      if(!cache.has(data))cache.set(data,packed?expand(data):decode(data))
      return cache.get(data)
    }
    function phrase(ctx,id,choice,short,amount){
      const voice=amounts[id],words=lines[id]
      const action=choice.kind
      const {phrases,units}=spoken[id],key=action+amount
      const clips=[],marks=[]
      if(phrases[key]||voice[key]){
        clips.push(fragment(phrases[key]||voice[key],!!phrases[key]))
        marks.push({name:key,offset:0})
      }
      else {
        const lead=short&&action==='raise'?'shortRaise':action
        const numbers=numberParts(amount)
        const last=numbers.pop(),unitsUsed=[lead,...numbers]
        clips.push(connect([...unitsUsed.map(k=>fragment(units[k],true)),fragment(voice[last])],
          [...unitsUsed.map(k=>'unit'+k),last],marks))
      }
      if(choice.all){
        marks.push({name:'line11',offset:clips[0].length+2400})
        clips.push(new Float32Array(2400),fragment(words[11]))
      }
      return clip(ctx,clips,id,marks)
    }
    let current
    function stop(){
      if(!current)return
      const old=current
      current=null
      try{old.stop()}catch{}
    }
    function say(id,choice,short=false,withAmount=true){
      const master=audio.output,ctx=master?.context
      if(!choice||!lines[id]||!master?.gain.value||ctx.state==='closed')return
      const kind=choice.all?'all':choice.kind,index=kinds.indexOf(kind)
      if(index<0)return
      try{
        const amount=withAmount&&['raise','bet','call'].includes(choice.kind)&&
          Number.isSafeInteger(choice.amount)&&choice.amount>0?choice.amount:0
        const key=id*12+index+(short?6:0)
        if(!amount&&!fixed.has(key))fixed.set(key,clip(ctx,[decode(lines[id][key%12])],id,[{name:'line'+key%12,offset:0}]))
        const {buffer,duration,envelope,lips}=amount?phrase(ctx,id,choice,short,amount):fixed.get(key)
        const source=ctx.createBufferSource(),position=ctx.createStereoPanner?.()
        source.buffer=buffer
        if(position){
          position.pan.value=pan[id]
          position.connect(master)
        }
        source.connect(position||master)
        source.onended=()=>{
          source.disconnect()
          position?.disconnect()
          if(current===source)current=null
        }
        stop()
        const start=ctx.currentTime
        source.start(start)
        current=source
        // 以送到输出设备的音频位置为准。卡帧或音频挂起后不会继续用墙上时间数帧。
        let progress=0
        function elapsed(){
          if(current!==source)return duration
          const output=ctx.getOutputTimestamp?.()?.contextTime
          const now=output>0&&output<=ctx.currentTime?output:ctx.currentTime
          progress=Math.min(duration,Math.max(progress,(now-start)*1000))
          return progress
        }
        return {kind,amount,envelope,duration,lips,elapsed}
      }catch{} // 无法解码或播放时，名牌和行动条仍显示完整动作。
    }
    return {say,stop}
  }
  return {create,numberParts}
})(typeof module==='undefined'?PokerLines:require('./lines.js'),
   typeof module==='undefined'?PokerAmounts:require('./amounts.js'),
   typeof module==='undefined'?PokerSpoken:require('./spoken.js'))
if(typeof module!=='undefined')module.exports=PokerSpeech
