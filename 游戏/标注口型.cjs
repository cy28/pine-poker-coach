'use strict'
// 仅更换内置录音后运行。根据已知台词和每条录音的声学变化，离线估计各音素起止点。
// 代码中的单字符是本词表简写。大写 A/E/O/Y 分别代表 eye、ay、aw、oh，C 是 ch，T 是 th。
const fs=require('node:fs'),path=require('node:path')
const lines=require('./lines.js'),amounts=require('./amounts.js'),spoken=require('./spoken.js')
const {numberParts}=require('./speech.js')
const words={
  check:'Cek',call:'kOl',bet:'bet',raise:'rEz',fold:'fYld',all:'Ol.In',
  0:'zirY',1:'wan',2:'tu',3:'Tri',4:'fOr',5:'fAv',6:'sIks',7:'seven',8:'Et',9:'nAn',
  10:'ten',11:'Ileven',12:'twelv',13:'TRtin',14:'fOrtin',15:'fIftin',16:'sIkstin',17:'seventin',
  18:'Etin',19:'nAntin',20:'twenti',30:'TRti',40:'fOrti',50:'fIfti',60:'sIksti',
  70:'seventi',80:'Eti',90:'nAnti',100:'handred',1000:'TWzend',1000000:'mIlyen',1000000000:'bIlyen'
}
const actions=['check','call','bet','raise','fold','all']
function text(id,key){
  if(key.startsWith('line')){
    const n=Number(key.slice(4)),kind=actions[n%6]
    if(n>=6&&!(id===4&&n===10||id===5&&n===11))return words[kind]
    return (kind==='all'?'Am.':kind==='call'&&id!==2?'Al.':'A.')+words[kind]
  }
  const [,name,num]=/^([a-zA-Z]*)(\d*)$/.exec(key)
  if(!name)return words[num]
  let prefix={call:'Al.kOl',raise:'A.rEz.tu',shortRaise:'rEz.tu',bet:'A.bet'}[name]
  if(!num)return prefix
  const n=Number(num),parts=numberParts(n).map(x=>words[x])
  if(n===100||n===148&&id===1)parts[0]='a'
  if(id===5&&(n===148||n===160))parts.splice(2,0,'en')
  return prefix+'.'+parts.join('.')
}

// 20 毫秒汉宁窗、10 毫秒帧移。比较每个频带的相对能量，以及静音、擦音和元音的特征。
const N=512,reverse=[],cos=[],sin=[],win=[],band=[]
const edges=[0,235,420,620,870,1150,1530,1920,2420,2950,3630,4590,5900,7600,12000]
for(let i=0;i<N;i++){
  reverse[i]=parseInt(i.toString(2).padStart(9,'0').split('').reverse().join(''),2)
  cos[i]=Math.cos(2*Math.PI*i/N);sin[i]=Math.sin(2*Math.PI*i/N)
  win[i]=.5-.5*cos[i]
  band[i]=edges.findIndex(f=>f>i*24000/N)-1
}
function features(data,packed){
  const b=Buffer.from(data,'base64'),x=new Float64Array(packed?b.length:b.length/2)
  for(let i=0;i<x.length;i++){
    const v=b.readInt8(i)/127
    x[i]=packed?Math.sign(v)*(256**Math.abs(v)-1)/255:b.readInt16LE(i*2)/32768
  }
  const frames=[],re=new Float64Array(N),im=new Float64Array(N)
  for(let i=120;i<x.length;i+=240){
    im.fill(0)
    for(let j=0;j<N;j++)re[reverse[j]]=(x[i+j-256]||0)*win[j]
    for(let s=1;s<N;s*=2)for(let a=0;a<N;a+=2*s)for(let j=0;j<s;j++){
      const p=a+j,q=p+s,k=j*256/s
      const r=re[q]*cos[k]-im[q]*sin[k],v=re[q]*sin[k]+im[q]*cos[k]
      re[q]=re[p]-r;im[q]=im[p]-v;re[p]+=r;im[p]+=v
    }
    const power=new Float64Array(edges.length-1)
    let total=1e-9,high=0
    for(let j=1;j<256;j++){
      const mag=re[j]**2+im[j]**2
      total+=mag;power[band[j]]+=mag
      if(j>73)high+=mag
    }
    frames.push({power,total,high:high/total})
  }
  const peak=Math.max(...frames.map(f=>f.total))
  for(const f of frames){
    f.db=Math.max(-68,10*Math.log10(f.total/peak))
    f.vec=[f.db/8,...f.power.map(p=>Math.log(.00002+p/f.total)*.72)]
  }
  return frames
}
const clips=[]
for(let id=1;id<=5;id++){
  function add(key,data,packed=false){
    const seq='.'+text(id,key)+'.'
    clips.push({id,key,seq,frames:features(data,packed)})
  }
  lines[id].forEach((data,i)=>add('line'+i,data))
  for(const [key,data] of Object.entries(amounts[id]))add(key,data)
  for(const [key,data] of Object.entries(spoken[id].phrases))add(key,data,true)
  for(const [key,data] of Object.entries(spoken[id].units)){
    add(key,data,true)
    clips.at(-1).key='unit'+key
  }
}
const weight=p=>'AOYEW'.includes(p)?1.6:'eiaIuR'.includes(p)?1.15:'bkdth'.includes(p)?.72:p==='.'?.22:1
function prior(p,{db,high}){
  if(p==='.')return .32*Math.max(0,db+39)+2*high*Math.max(0,Math.min(1,(db+46)/10))
  if('sCz'.includes(p))return Math.max(0,.61-high)*3+Math.max(0,-db-42)*.12
  if('fTh'.includes(p))return Math.max(0,db+16)*.18+Math.max(0,-db-48)*.11+(high<.03?.48:0)
  if('kbdt'.includes(p))return Math.max(0,db+14)*.16+Math.max(0,-db-44)*.052
  return high*2+Math.max(0,-db-('vlnmryw'.includes(p)?19:12))*.14
}
function costs(p,frames,center){
  const scores=[0]
  for(const f of frames){
    let cost=prior(p,f)
    if(center&&p!=='.'){
      let diff=0
      for(let j=0;j<center.length;j++)diff+=Math.min(8,(f.vec[j]-center[j])**2)
      cost=.78*cost+.073*diff
    }
    scores.push(scores.at(-1)+cost)
  }
  return scores
}
// 动态规划按台词顺序分配时长，词间可连读或停顿。每次迭代用全部已对齐片段更新各音素的频谱中心。
function align(clip,centers){
  const {seq,frames}=clip,n=frames.length
  const priorLen=(n-Math.min(13,n*.18))/[...seq].reduce((a,p)=>a+weight(p),0)
  let prev=new Float64Array(n+1).fill(Infinity)
  prev[0]=0
  const paths=[]
  for(let i=0;i<seq.length;i++){
    const p=seq[i],gap=p==='.',edge=!i||i===seq.length-1
    const mean=gap?edge?6:1.4:weight(p)*priorLen
    const min=gap?0:Math.max(1,Math.floor(mean*.24)),max=gap?40:Math.ceil(mean*2.7)
    const score=costs(p,frames,centers[p]),row=new Float64Array(n+1).fill(Infinity)
    const step=new Uint16Array(n+1)
    for(let end=min;end<=n;end++)for(let start=Math.max(0,end-max);start<=end-min;start++){
      const z=(end-start-mean)/mean
      const penalty=gap?(end-start)*.15:3.1*z*z+(z<0?2.8*z*z:0)
      const loss=prev[start]+score[end]-score[start]+penalty
      if(loss<row[end]){row[end]=loss;step[end]=start}
    }
    prev=row;paths.push(step)
  }
  if(!Number.isFinite(prev[n]))throw Error(clip.key)
  const cuts=[n]
  for(let i=paths.length-1;i>=0;i--)cuts.unshift(paths[i][cuts[0]])
  clip.cuts=cuts
}
const learned={}
for(let pass=0;pass<6;pass++){
  const bins={}
  for(const clip of clips){
    align(clip,learned)
    const {seq,cuts,frames}=clip
    for(let i=0;i<seq.length;i++){
      const bin=bins[seq[i]]??={n:0,sum:new Float64Array(frames[0].vec.length)}
      for(let j=cuts[i];j<cuts[i+1];j++){
        bin.n++
        for(let k=0;k<bin.sum.length;k++)bin.sum[k]+=frames[j].vec[k]
      }
    }
  }
  for(const [p,{n,sum}] of Object.entries(bins))if(n)learned[p]=sum.map(x=>x/n)
}
const entries=[null,{},{},{},{},{}]
for(const {id,key,seq,cuts} of clips)entries[id][key]=[seq,...cuts.slice(1)]
// 两句试听里，连读的 /t/ 很短。按辅音前后元音的能量谷校正。
function adjust(id,key,syllable,times){
  const row=entries[id][key],start=row[0].indexOf(syllable)
  if(start<0||times[0]<row[start]||times.at(-1)>row[start+times.length+1])throw Error(key)
  row.splice(start+1,times.length,...times)
}
adjust(3,'bet40','rti',[64,65,81])
adjust(4,'raise87','Eti',[88,90,98])
const file="'use strict'\n// 由 标注口型.cjs 生成。各席的音素序列及每段的结束帧，帧长 10 毫秒，点代表停顿。\nconst PokerPhones=[null,\n"+
  entries.slice(1).map(row=>'{\n'+Object.entries(row).map(([k,v])=>JSON.stringify(k)+':'+JSON.stringify(v)).join(',\n')+'\n}').join(',\n')+
  "\n]\nif(typeof module!=='undefined')module.exports=PokerPhones\n"
fs.writeFileSync(path.join(__dirname,'phonemes.js'),file)
console.log('已校准',clips.length,'条录音')
