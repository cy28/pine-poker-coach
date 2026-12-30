'use strict'
// 厘米制，双耳之间为原点，局部面向 +Z。每个人的下颌、发际线、眼裂和鼻形分别设定。
const PokerPortrait=(()=>{
  const skin=['#ffbe91','#e3a178','#ffbc8f','#a85937','#ffb17c','#d88a60']
  const hair=['#32213b','#b3a098','#20203b','#291c35','#663029','#5a2134']
  const lip=['#de414c','#a75744','#d73248','#78352f','#ae513d','#cd243d']
  // 颅宽、下颌、双眼位置、眼宽、眼角、睁眼幅度、鼻梁、鼻翼与唇宽。
  const features=[
    [1.19,-.32,3.67,2.38,.24,1.03,.69,.84,2.49],
    [1.29,.39,3.91,2.22,-.08,.78,1.15,1.25,2.91],
    [1.17,-.20,3.61,2.26,.32,.94,.73,.87,2.41],
    [1.28,.31,3.86,2.29,.13,.88,.86,1.29,2.95],
    [1.17,-.14,3.62,2.12,.10,.95,1.07,.96,2.66],
    [1.22,-.18,3.73,2.39,.32,1.01,.89,.89,2.78]
  ]
  const eyeLine=[.68,.55,.80,.50,.81,.76]
  const {PI,sin,cos,sqrt,exp,abs,max,min}=Math,tau=PI*2
  const clamp=x=>min(1,max(0,x))
  const smooth=x=>(x=clamp(x),x*x*(3-2*x))
  const bell=(x,d)=>exp(-((x/d)**2))
  const mix=(a,b,r)=>a+(b-a)*r
  const range=(n,f)=>Array.from({length:n+1},(_,i)=>f(i/n,i))
  const tint=(c,k)=>'#'+c.slice(1).match(/../g).map(n=>min(255,Math.round(parseInt(n,16)*k)).toString(16).padStart(2,'0')).join('')
  const joint=w=>({jaw:w,head:1-w})
  // 每圈给出高度、耳侧宽度、前缘和后缘。下颌下方向内折回颈部。
  const skull=[
    [-9.42,.06,6.96,6.86],[-9.26,1.43,7.72,5.4],[-8.75,2.8,8.42,3.15],
    [-7.9,3.94,8.61,.34],[-6.55,5.2,8.25,-1.76],[-5.1,5.95,8.56,-3.3],
    [-3.8,6.32,8.62,-5.1],[-2.1,6.69,8.55,-7.5],[-.15,7.02,8.46,-8.95],
    [2.05,6.98,8.57,-9.82],[3.75,7.11,8.91,-9.92],[5.54,7.15,8.55,-9.6],
    [7.4,6.93,7.87,-8.87],[9.31,6.11,6.76,-7.72],[10.95,4.48,5.05,-5.95],
    [12.05,2.74,2.84,-3.66],[12.58,.05,-.32,-.42]
  ]
  function spline(rows,y,k){
    let i=1
    while(i<rows.length-1&&rows[i][0]<y)i++
    const a=rows[i-1],b=rows[i],p=rows[max(i-2,0)],q=rows[min(i+1,rows.length-1)]
    const d=b[0]-a[0],r=clamp((y-a[0])/d)
    return mix(a[k],b[k],smooth(r))+r*(1-r)*d*((1-r)*(b[k]-p[k])/(b[0]-p[0])-r*(q[k]-a[k])/(q[0]-a[0]))
  }
  function build(id,g){
    const head='head',jaw='jaw',c=skin[id],h=hair[id],l=lip[id]
    const woman=id===0||id===2||id===5
    const [width,chin,eye,span,tilt,open,bridge,nose,mouth]=features[id]
    const vars=new Map()
    function section(y){
      if(vars.has(y))return vars.get(y)
      const f=[spline(skull,y,1)*width*(1+chin*bell(y+6.6,2.85)*.38),spline(skull,y,2)+.24*bell(y-5,5),spline(skull,y,3)-1.19*bell(y-4,8)]
      vars.set(y,f)
      return f
    }
    // 横向连续的眼眶、颧弓和鼻翼，鼻尖与鼻梁属于面部曲面本身。
    function relief(X,y){
      const x=abs(X)
      return .81*bell(x-4.07,2.11)*bell(y+1.71,1.42)
        -.24*bell(x-eye,1.82)*bell(y-.84,1.65)
        +.49*bell(x-3.51,2.08)*bell(y-3.39,1.22)
        +.29*bell(x,3.34)*bell(y+4.62,2.07)
        +bridge*(.96*bell(x,1.12)*bell(y-.31,2.83)+1.80*bell(x,1.24*nose)*bell(y+1.80,1.11))
        +.55*bell(x-.99*nose,.62*nose)*bell(y+2.14,.61)
    }
    function z(x,y){
      const [rx,f,b]=section(y),cs=sqrt(max(0,1-(x/rx)**2))
      return mix(b,f,(1+cs)/2)+.38*cs*(1-cs)*4+relief(x,y)*smooth(cs*2)
    }
    function point(t,y){
      const [rx,f,b]=section(y),x=rx*sin(t),r=cos(t)
      return [x,y,r<0?mix(b,f,(1+r)/2):z(x,y)]
    }
    const face=(x,y,extra=0)=>[x,y,z(x,y)+extra]
    // 单一网格可在一行顶点处分配混合权重。环面首尾共用顶点以免后脑有接缝。
    function patch(name,color,cols,rows,fn,bone=head,loop=false,invert=false){
      const xyz=[],idx=[],weights=[],stride=cols+(loop?0:1)
      for(let j=0;j<=rows;j++)for(let i=0;i<stride;i++){
        const u=i/cols,v=j/rows
        const pt=fn(u,v,i,j)
        if(typeof bone==='function')weights.push(bone(u,v,pt))
        xyz.push(...pt)
        if(j===rows||i===cols)continue
        const a=j*stride+i,b=j*stride+(i+1)%stride
        if(invert)idx.push(a,b+stride,b,a,a+stride,b+stride)
        else idx.push(a,b,b+stride,a,b+stride,a+stride)
      }
      g.mesh(name,color,xyz,idx,weights.length?weights:bone)
    }
    const oval=(name,col,p,r,b=head,n=12,m=8)=>g.oval(name,col,p,r,b,n,m)
    function line(name,col,n,pt,r,b=head,m=6){
      g.tube(name,col,range(n,pt),typeof r==='function'?range(n,r):r,b,m)
    }
    const seam=x=>-5.07+[.49,.23,.39,.24,.56,.41][id]*(x/mouth)**2+.105*(x/mouth)*(id%2?1:-1)
    function mandible(x,y){
      const r=smooth((-y-1.35)/6.02)
      return max(r,smooth((-y-4.85)/.54)*smooth((mouth+.9-abs(x))/.94))
    }
    const ys=[-9.42,-9.26,-9.06,-8.75,-8.35,-7.9,-7.35,-6.8,-6.2,-5.75,-5.42,-5.1,-5.1,
      -4.8,-4.37,-3.88,-3.4,-3,-2.78,-2.55,-2.28,-2,-1.76,-1.46,-1.18,-.9,-.5,-.08,.46,.94,1.44,1.88,2.4,2.92,3.5,4.17,4.9,5.6,6.5,7.42,8.6,9.6,10.55,11.38,12.02,12.4,12.58]
    const split=ys.indexOf(-5.1)
    // 正面拓扑朝眼鼻加密。嘴缝两侧独立，开口时下颌影响逐渐过渡到腮部。
    const angle=u=>{const t=tau*(u-.5);return t-.65*sin(t)}
    const skinPoint=(t,y)=>{
      const x=section(y)[0]*sin(t)
      return point(t,y+(seam(x)+5.1)*bell(y+5.1,.92)*smooth((mouth+1.6-abs(x))/1.45)*smooth(cos(t)))
    }
    function faceSkin(){
      // 上下颌仅在嘴缝处分开，脸颊和脑后共用同一排顶点和法线。
      const xyz=[],weights=[],indices=[],rows=[],n=136
      for(let j=0;j<ys.length;j++){
        const row=[]
        for(let i=0;i<n;i++){
          const [x,y,z]=skinPoint(angle(i/n),ys[j])
          const amount=smooth((mouth+.14-abs(x))/1.1)*smooth((z-3)/3)*smooth((y+7.46)/1.38)
          if(j===split+1&&amount===0)row.push(rows[split][i])
          else{
            row.push(weights.length)
            xyz.push(x,y,z)
            weights.push(joint(mix(smooth((-y-1.35)/6.02),j<=split?1:0,amount)))
          }
        }
        if(j&&j!==split+1){
          const prev=rows[j-1]
          for(let i=0;i<n;i++){
            const k=(i+1)%n
            indices.push(prev[i],prev[k],row[k],prev[i],row[k],row[i])
          }
        }
        rows.push(row)
      }
      const low=rows[0],high=rows[rows.length-1]
      for(let i=1;i<n-1;i++)indices.push(low[0],low[i+1],low[i],high[0],high[i],high[i+1])
      g.mesh('Cranium and mandible',c,xyz,indices,weights)
      // 口腔按实际的上下唇边界封口，各加一段冗余边缘避免张嘴时透出背景。
      const dark=[],bind=[],tri=[]
      for(let i=0;i<n;i++){
        const lo=rows[split][i],hi=rows[split+1][i]
        if(lo===hi&&rows[split][(i+1)%n]===rows[split+1][(i+1)%n]&&rows[split][(i+n-1)%n]===rows[split+1][(i+n-1)%n])continue
        const j=bind.length
        for(const k of [lo,hi]){
          dark.push(xyz[k*3],xyz[k*3+1]+(k===lo?-.048:.048),xyz[k*3+2]-.017)
          bind.push(weights[k])
        }
        if(j)tri.push(j-2,j,j+1,j-2,j+1,j-1)
      }
      g.mesh('Mouth cavity','#431f20',dark,tri,bind)
    }
    faceSkin()
    for(const low of [false,true]){
      const depth=(woman?.54:.28)*(id===3?1.42:1)
      patch(low?'Lower lip':'Cupid bow',low?l:tint(l,.83),28,5,(u,v)=>{
        const a=2*u-1,x=a*mouth,e=max(.002,1-a*a)**.78
        const arc=low?1.09:.72+.26*bell(abs(x)-.59,.36)
        const t=low?1-v:v
        const y=seam(x)+(low?-1:1)*(.03+t*arc*depth)*e
        return face(x,y,.032+e*(.06+.18*(1-t)+.106*sin(t*PI)))
      },low?jaw:head)
    }
    // 虹膜、瞳孔和高光贴合眼球曲面，眼皮形状按角色分别雕刻。
    const iris=['#945134','#428595','#389279','#ad5e32','#53749b','#9a5134'][id]
    const ink='#271725',brow=id===1?'#543943':tint(h,.69)
    const gazeY=eyeLine[id]
    const high=1.64*open,low=1.19*open
    for(const s of [-1,1]){
      const lid=(a,upper)=>gazeY+tilt*a+(upper?high:-low)*max(0,1-a*a)**.66
      function lens(a,y,offset=0){
        const x=eye+a*span,dy=y-gazeY-tilt*a
        return [s*x,y,9.51-.422*a*span-.182*(a*span)**2-.247*dy*dy+offset]
      }
      patch('Sclera','#fff4dc',32,14,(u,v)=>{
        const a=2*u-1
        return lens(a,mix(lid(a,false),lid(a,true),v))
      },head,false,s<0)
      const radius=1.38*open,center=-.056
      function circle(name,col,r,dx,dy,d){
        patch(name,col,27,9,(u,v)=>{
          const b=2*u-1,a=(center+dx+r*b)/span
          const half=r*sqrt(max(0,1-b*b)),cy=gazeY+.12+dy
          const y=mix(max(cy-half,lid(a,false)+.035),min(cy+half,lid(a,true)-.035),v)
          return lens(a,y,d)
        },head,false,s<0)
      }
      circle('Iris rim',ink,radius,0,0,.045)
      circle('Iris',iris,radius*.87,0,0,.081)
      circle('Pupil','#1b1422',radius*.675,0,.077,.116)
      circle('Spark','#fffef6',radius*.205,-s*radius*.32,radius*.35,.152)
      circle('Spark','#fff5dc',radius*.087,s*radius*.34,-radius*.40,.156)
      for(const upper of [true,false]){
        line(upper?'Lash':'Lower lid',upper?ink:tint(c,.57),32,t=>{
          const a=2*t-1
          return lens(a,lid(a,upper),.14)
        },t=>.014+(upper?(woman?.187:.158):.057)*sin(t*PI)**.57*(.67+.65*t),head,8)
      }
      if(woman){
        for(const i of [0,1])line('Lash',ink,9,t=>{
          const a=.83+.096*i
          const [x,y,z]=lens(a,lid(a,true),.13)
          return [x+s*(.91-.2*i)*t,y+t*(.23-.1*i)+.53*t*t,z-.95*t]
        },t=>.157*(1-t)+.01)
      }
      // 眉毛有弧度和起伏，不和镜框相交。
      const lift=[.0,.49,.24,.34,.63,.3][id]
      const bias=[-.02,-.2,-.12,.31,.16,.12][id]
      patch('Brow',brow,30,5,(u,v)=>{
        const x=1.36+5.11*u,peak=sin(PI*(u*.91+.036))
        const y=3.76+lift+.62*peak+tilt*u-.70*u**3+s*bias*(1-u)
        return face(s*x,y+(v-.5)*(woman?.63:1.02)*(.52+.63*peak)*(1-u**4),.085+.12*sin(PI*v))
      },head,false,s<0)
      if(id===2||id===4)for(const [dx,dy,size] of [[0,0,.11],[.55,-.19,.088],[.91,.25,.075],[-.47,.27,.068]])
        oval('Freckle',tint(c,.72),face(s*(4.11+dx),-1.57+dy,.028),[size,size,.03],head,8,5)
      line('Nostril',tint(l,.7),9,u=>face(s*(.55+u*.68),-2.43+.10*sin(PI*u),.042),u=>.019+.071*sin(u*PI))
      const ear=(x,y,z)=>[s*(width*6.95+x),y-.28,z]
      oval('Auricle',c,ear(.08,.08,.28),[1.61,2.06,1.32],head,24,18)
      oval('Concha',tint(c,.77),ear(.63,.08,.66),[.99,1.28,.98],head,18,12)
      line('Helix',c,21,u=>{
        const a=u*PI*1.59-.64
        return ear(.61+.92*sin(a),.18+1.36*cos(a),1.22-.24*cos(a))
      },u=>.077+.21*sin(u*PI))
      oval('Lobe',c,ear(.27,-1.5,.66),[.88,.79,.8])
      if(woman){
        oval('Stud','#f6bf54',ear(.39,-1.69,1.48),[.39,.39,.31])
        if(!id)oval('Pearl','#fff4de',ear(.39,-1.67,1.67),[.27,.27,.24])
        else{
          const d=id===2?1.36:1.8
          line('Gold hoop','#ffbb41',26,u=>ear(.38+.71*cos(tau*u),-1.69-d+d*sin(tau*u),1.31+.32*cos(tau*u)),.128)
          oval('Jewel',id===2?'#24d7ad':'#ff5851',ear(.38,-1.76-2*d,1.31),[.38,.57,.36])
        }
      }
    }
    // 嘴角向上收拢，小幅张嘴也能看到一条明暗清楚的唇缝。
    line('Smile','#582030',32,u=>{
      const a=2*u-1,x=mouth*a
      return face(x,seam(x),.306*(1-a*a)+.081)
    },u=>.036+.093*sin(PI*u)**.47)
    patch('Upper teeth','#fff2de',22,4,(u,v)=>{
      const x=(2*u-1)*1.94,y=seam(x)-.42+.42*v+.09*(2*u-1)**2
      return face(x,y,.051)
    })
    patch('Tongue','#e65f70',18,5,(u,v)=>{
      const x=(2*u-1)*1.74,y=seam(x)+.32*sin(PI*u)*(1-v)
      return face(x,y,.049)
    },jaw,false,true)
    if(id===4){
      for(const s of [-1,1]){
        const rim=(a,d=0)=>[s*(eye+.05+2.97*cos(a)),.87+2.64*sin(a)+.13*cos(a),10.47-1.18*cos(a)-.51*cos(a)**2+d]
        line('Frame','#332337',52,t=>rim(tau*t),.191,head,10)
        line('Frame highlight','#efaa4e',26,t=>rim(PI*(t+.05),.168),.047)
        g.tube('Temple','#412637',[rim(.24),[s*7.02,1.41,7.55],[s*8.58,1.21,2.73],[s*8.57,1.24,.21],[s*8.6,.42,-1.02]],.17,head,9)
        oval('Hinge','#ffbe57',rim(.24,.17),[.18,.19,.18])
      }
      line('Bridge','#422639',16,u=>[(u-.5)*1.77,1.42+.31*sin(u*PI),11.07+.15*sin(u*PI)],.179,head,10)
    }
    if(!woman){
      const beard=id===1?'#baa9a2':id===3?'#2b1924':'#69382a'
      const beardTone=id===4?'#975540':beard
      patch('Beard',beardTone,84,19,(u,v)=>{
        const t=(2*u-1)*1.6,a=abs(t)
        const top=-6.43+2.64*smooth((a-.27)/.64)+4.54*smooth((a-.82)/.72)+(id===4?-.84:.17)
        const y=mix(-9.42,top,v),p=point(t,y)
        const d=(id===4?.11:.57)*(.83+.23*cos(16*t))*smooth((1-v)*7)*smooth((1.6-a)*5)
        return [p[0]+d*sin(t),y-d*.92*bell(y+9.42,2.6),p[2]+d*cos(t)]
      },(u,v,[x,y])=>joint(mandible(x,y)))
      if(id!==4)for(const s of [-1,1]){
        patch('Moustache',id===1?'#e5d6bc':'#281723',34,10,(u,v)=>{
          const x=s*(.06+3.36*u),y=-3.93-.87*u**2+.17*sin(PI*u)
          const size=(.79+.74*sin(PI*u))*(1-u**3)
          return face(x,y+size*(v-.5),.21+.65*sin(PI*v)*max(.01,1-u**2))
        },head,false,s<0)
      }
    }
    // 先造底层发帽，再用方向不同的整束弧面头发区分六个剪影。
    const bun=id===0,bob=id===2,long=id===5,close=id===3
    function root(t){
      const q=Math.acos(cos(t))
      return (close?7.74:8.24)-6.33*smooth((q-.58)/.84)-6.68*smooth((q-1.40)/1.13)
        +.34*sin(3*t)+.35*sin(6*t)
    }
    function scalp(t,v,d){
      const w=sin(v*PI/2),y=mix(root(t),12.58,w)
      const [x,,z]=point(t,y)
      const radius=sqrt(max(.0,1-w*w))
      return [x+d*radius*sin(t),y+w*d,z+d*radius*cos(t)]
    }
    const volume=[1.13,1.73,1.50,1.07,1.82,1.58][id]
    patch('Crown',h,112,24,(u,v)=>{
      const t=(u-.5)*tau
      const w=close?.19*sin(24*t)*sin(24*v):.10*cos(13*t+v*5)*(1-v)
      return scalp(t,v,(volume+w)*smooth(v*10+.07))
    },head,true)
    // 每束头发有自己的切线和收尖，不靠视角切换剪影。
    function lock(col,p,q,r,w,direction=[0,0,1]){
      const [ax,ay,az]=direction
      patch('Lock',col,18,24,(u,v)=>{
        const k=1-v
        const at=i=>k*k*p[i]+2*k*v*q[i]+v*v*r[i]
        const drift=i=>k*(q[i]-p[i])+v*(r[i]-q[i])
        const dx=drift(0),dy=drift(1),dz=drift(2)
        const hx=dy*az-dz*ay,hy=dz*ax-dx*az,hz=dx*ay-dy*ax
        const n=Math.hypot(hx,hy,hz)||1
        const radius=w*(.006+sin(v*PI)**.57)*(1.21-.37*v)
        const a=radius*cos(u*tau)/n,b=radius*.74*sin(u*tau)
        return [at(0)+a*hx+b*ax,at(1)+a*hy+b*ay,at(2)+a*hz+b*az]
      },head,true,true)
    }
    if(bun){
      oval('Chignon',h,[0,13.46,-3.64],[5.17,4.49,4.81],head,32,20)
      for(let i=0;i<7;i++){
        const a=i*tau/7
        oval('Chignon',tint(h,1+.16*sin(i)),[3.51*cos(a),13.92,3.19*sin(a)-3.68],[1.98,3.82,2.08],head,18,15)
      }
      oval('Band','#c83236',[0,12.62,-2.48],[5.17,1.14,5.21],head,32,12)
      for(const s of [-1,1]){
        lock(tint(h,1.21),[1.45,10.95,5.42],[s*6.6,7.66,10.4],[s*8.51,3.58,2.21],1.92)
        lock(h,[s*7.69,6,3.38],[s*9.21,1.57,4.62],[s*7.4,-2.01,3.73],.72)
      }
      lock(tint(h,1.31),[3,10.25,7.45],[.44,7.31,10.57],[-4.87,6.28,8.24],1.25)
    }
    if(id===1||id===4){
      const dir=id===1?1:-1
      for(let i=0;i<6;i++){
        const x=i-2.5
        if(id===1)break
        lock(tint(h,1.03+.081*sin(i*4)),[dir*(x*2.08-2.18),10.64,3.59],
          [dir*(x*2.61+.91),18.76-abs(x)*1.64,8.53],
          [dir*(x*2.48+2.23),7.68-abs(x)*.81,7.27-.44*x*x],2.62)
      }
      for(const s of [-1,1]){
        lock(tint(h,.87),[s*6.16,8.43,3.77],[s*9.62,5.96,3.7],[s*8.04,.32,2.66],1.59,[s,.02,0])
        if(id===4)for(let i=0;i<4;i++)
          oval('Lock',tint(h,.92+i*.05),[s*(7.24+.69*sin(i)),5.94+i*.99,2.63-i*2.52],[2.32,2.96,3.14],head,22,14)
      }
      if(id===4){
        lock(tint(h,1.24),[-4.92,12.96,6.21],[1.67,12.1,10.56],[1.35,5.43,9.56],1.86)
        lock(tint(h,1.06),[1.87,11.47,5.59],[6.87,10.32,10.09],[6.42,4.81,6.56],2.08)
      }else{
        for(let j=0;j<4;j++){
          const q=j/3
          lock(tint(h,1.12-.08*q),[5.9,7.93-.41*q,6.53-2.73*q],
            [.84,14.48+1.49*q,10.6-7.2*q],[-7.72,6.33+2.1*q,3.63-4.12*q],2.55)
        }
        for(const s of [-1,1]){
          for(let k=0;k<3;k++){
            lock(tint(h,1.12-.075*k),[s*5.83,10.06-1.61*k,6.28-.41*k],
              [s*(12.25-.24*k),10.53-2.79*k,1.43],[s*7.24,4.05-2.36*k,-6.38],2.17-.16*k,[s,0,.13])
          }
        }
      }
    }
    if(close){
      // 成组短卷发，发际线比面部更柔和。
      for(let j=0;j<4;j++){
        const n=23-5*j
        for(let i=0;i<n;i++){
          const a=(i+j*.4)*tau/n,v=.085+j*.211
          const p=scalp(a,v,.56)
          p[1]+=.96+.28*sin(i*3.93)
          oval('Curls',tint(h,1+.12*sin(5*i+j)),p,[1.87,1.85+.36*sin(i),1.88],head,11,9)
        }
      }
      oval('Curls',h,[0,13.7,-.35],[5.1,1.91,5.74],head,24,12)
      for(const s of [-1,1])
        lock(h,[s*7.46,6.21,3.12],[s*8.93,2.97,2.97],[s*8.12,-.89,2.67],.89,[s,0,0])
    }
    if(bob||long){
      const end=long?-22:-7.66
      for(let i=0;i<=12;i++){
        const a=1.25+(tau-2.50)*i/12,s=sin(a),c=cos(a)
        const e=end+2.15*c+.64*sin(9*a)
        const p=[s*6,10,c*8],q=[s*(long?11.21:12.4),.5,c*13.4-2.31],r=[s*(long?10.1:7.83),e,c*11-(long?9.4:3.21)]
        lock(tint(h,.92+.16*cos(2.12*i)),p,q,r,long?3.61:3.33,[s,0,c])
      }
      if(bob){
        lock(tint(h,1.23),[4.28,9.81,5.61],[-4.7,10.79,12.08],[-8.51,2.77,3.91],2.42)
        lock(tint(h,1.09),[4.05,10.85,4.65],[9.9,7.76,5.66],[8.91,-.84,2.99],1.96)
        lock(h,[-7.33,7.86,4.87],[-11.55,-4.17,3.74],[-7.12,-8.34,1.9],2.17,[.8,0,.6])
      }else{
        lock(tint(h,1.24),[-5.34,9.72,5.44],[4.13,11.78,11.67],[8.09,3.49,3.76],2.23)
        lock(tint(h,1.1),[-5.37,9.75,4.32],[-8.81,7.39,6.28],[-7.45,2.87,4.39],1.76)
        lock(tint(h,1.16),[-3.94,10.67,4.76],[.75,16.46,1.3],[6.64,6.56,-3.24],2.18)
        for(const s of [-1,1]){
          lock(tint(h,1.11),[s*5.82,9.32,4.36],[s*10.38,6.53,4.89],[s*7.49,-1.8,3.17],1.77)
          lock(tint(h,1.16),[s*8.51,3.81,-1.44],[s*13.23,-11.67,-1.72],[s*8.31,-20.43,3.42],2.39)
        }
      }
    }
  }
  return {build,features,eyeLine}
})()
if(typeof module!=='undefined')module.exports=PokerPortrait
