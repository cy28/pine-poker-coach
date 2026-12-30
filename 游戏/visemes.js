'use strict'
// 按实际录音建立连续的发音姿态。只在准备语音时计算，播放中按音频时钟插值。
const PokerVisemes=(phones=>{
  const channels=['open','wide','round','teeth','bite','tongue','seal','jaw']
  // 开口、横展、圆唇、上齿可见度、下唇碰齿、舌尖、闭唇。相同口形可对应多个音。
  const shapes={}
  function map(symbols,...values){
    for(const p of symbols)shapes[p]=channels.map((_,i)=>values[i]||0)
  }
  map('.')
  map('bm',0,0,.06,0,0,0,1)
  map('fv',.15,.18,0,.68,1)
  map('sz',.16,.59,0,.8)
  map('C',.22,.04,.69,.69)
  map('T',.22,.32,.06,.61,0,.97)
  map('tdn',.21,.29,0,.54,0,.69)
  map('l',.31,.22,.06,.43,0,.85)
  map('kh',.28,.08,.04,.18)
  map('rR',.31,0,.48,.13)
  map('wu',.28,0,1,.06)
  map('O',.79,0,.64,.15)
  map('Y',.6,0,.69,.12)
  map('AW',.96,.23,0,.42)
  map('a',.73,.07,.03,.28)
  map('eE',.66,.57,0,.63)
  map('I',.42,.59,0,.73)
  map('iy',.31,.87,0,.78)
  const glide={A:'I',E:'i',Y:'u',W:'u'}
  const step=120 // 每 5 毫秒一个目标。不同发音器官有不同的跟随速度。
  const clamp=v=>Math.min(1,Math.max(0,v))
  function compile(id,marks,samples){
    const count=Math.ceil(samples.length/step)+1
    const raw=channels.map(()=>new Float32Array(count))
    const power=new Float32Array(count)
    for(let i=0;i<samples.length;i++)power[Math.floor(i/step)]+=samples[i]**2
    for(const {name,offset,begin=offset,end=samples.length} of marks){
      const [symbols,...cuts]=phones[id][name]
      for(let n=0;n<symbols.length;n++){
        const p=symbols[n]
        if(p==='.')continue
        const a=offset+(cuts[n-1]||0)*240,b=offset+cuts[n]*240
        const first=Math.max(0,Math.ceil(Math.max(begin,a)/step))
        const last=Math.min(count,Math.ceil(Math.min(end,b)/step))
        const start=shapes[p],finish=shapes[glide[p]]||start
        for(let j=first;j<last;j++){
          const v=clamp(((j*step-a)/(b-a)-.38)*1.8),t=v*v*(3-2*v)
          for(let k=0;k<7;k++)raw[k][j]=start[k]+t*(finish[k]-start[k])
          // 重读元音的下颌行程略大，气声和短促辅音仍由发音部位决定。
          const volume=clamp(Math.sqrt(power[j]/step)*5.2)
          raw[0][j]*=.72+.28*volume
          raw[7][j]=raw[0][j]
        }
      }
    }
    // 圆唇会提前准备，舌尖与唇齿接触更快，下巴的运动稍滞后。
    const track=raw.map((input,k)=>{
      const [radius,lead]=[[10,2],[11,3],[12,4],[9,2],[7,3],[7,1],[6,3],[15,0]][k]
      const out=new Float32Array(count)
      for(let j=1;j<count-1;j++){
        let total=0
        for(let i=1-radius;i<radius;i++)total+=(radius-Math.abs(i))*(input[j+i+lead]||0)
        out[j]=clamp(total/(radius*radius))*Math.min(1,j/6,(count-j-1)/6)
      }
      return out
    })
    const duration=samples.length/24
    return ms=>{
      const x=Math.max(0,Math.min(ms,duration))*(count-1)/duration
      const i=Math.floor(x),f=x-i,result={}
      for(let k=0;k<channels.length;k++){
        const a=track[k][i],b=track[k][i+1]||0
        result[channels[k]]=a+(b-a)*f
      }
      return result
    }
  }
  return {compile}
})(typeof module==='undefined'?PokerPhones:require('./phonemes.js'))
if(typeof module!=='undefined')module.exports=PokerVisemes
