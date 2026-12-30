'use strict'
// 身体以骨盆为原点，单位为厘米。每个席位沿自己的肩、肘、腕和膝重新放样。
// 局部 +X 是人物左侧，+Y 向上，+Z 指向桌心。所有截面都在绑定姿态下生成。
const PokerTailor=(()=>{
  const skin=['#ffbe91','#e3a178','#ffbc8f','#a85937','#ffb17c','#d88a60']
  const gold='#f5b747',lightGold='#ffdc86'
  // 上衣、袖子、内搭、翻领、滚边、纽扣、长裤、鞋面。
  const fabric=[
    ['#22223f','#fff3de','#fff6e7','#fffdef','#474360',gold,'#22203a','#302133'],
    ['#152e57','#152e57','#fff7e6','#254979','#41659a',gold,'#1a2949','#452938'],
    ['#008464','#008464','#005348','#11a781','#55d4a7',gold,'#203345','#412a38'],
    ['#cf7d36','#cf7d36','#302339','#ed9947','#9d502d','#623229','#433242','#6d3523'],
    ['#ffe2ad','#ffe2ad','#e8ba88','#fff3d6','#e1a667','#b76531','#624037','#743722'],
    ['#ab2145','#ab2145','#731335','#d33552','#f67571','#701332','#411f39','#6d2035']
  ]
  const pi=Math.PI, tau=pi*2, up=[0,1,0], across=[1,0,0]
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
  const mag=a=>Math.hypot(...a)
  const unit=a=>{const n=mag(a)||1;return a.map(v=>v/n)}
  const sub=(a,b)=>a.map((v,i)=>v-b[i])
  const add=(a,b,k=1)=>a.map((v,i)=>v+b[i]*k)
  const mix=(a,b,t)=>add(a,sub(b,a),t)
  const clamp=t=>Math.min(1,Math.max(0,t))
  const ramp=(a,b,t)=>{const s=clamp((t-a)/(b-a));return s*s*(3-2*s)}
  const weight=b=>typeof b==='string'?{[b]:1}:b
  function blend(b,c,t){
    if(t<=0)return weight(b)
    if(t>=1)return weight(c)
    const w={}
    for(const [k,v] of Object.entries(weight(b)))w[k]=v*(1-t)
    for(const [k,v] of Object.entries(weight(c)))w[k]=(w[k]||0)+v*t
    return w
  }

  function build(id,g,b){
    const [jacket,sleeve,shirt,lapel,trim,button,pants,leather]=fabric[id]
    const flesh=skin[id],girl=id===0||id===2||id===5,suit=id===1||id===3
    const width=(b.upperL[0]-b.upperR[0])/38,height=b.neck[1]/51
    const scale=girl?.91:1,open=id===2||id===4||id===5,near=id===1||id===5
    const base=g
    if(near){
      // 近座身体轻微前倾，下颌伸出领口。领圈沿后颈向前自然降低，肩部和翻领共用裁面。
      function slope([x,y,z]){
        const k=ramp(23,48,y)*ramp(62,54,y)*ramp(20,11,Math.abs(x))
        return [x,y+k*(3.46-.45*z),z-2.26*k]
      }
      g={
        mesh(name,col,xyz,tri,w){
          for(let i=0;i<xyz.length;i+=3){
            const p=slope([xyz[i],xyz[i+1],xyz[i+2]])
            xyz[i+1]=p[1];xyz[i+2]=p[2]
          }
          base.mesh(name,col,xyz,tri,w)
        },
        tube:(name,col,p,...args)=>base.tube(name,col,p.map(slope),...args),
        oval:(name,col,p,...args)=>base.oval(name,col,slope(p),...args)
      }
    }
    // 从下往上（或从近端到远端）连接截面。封口单独建顶点，保持衣摆和鞋底的折边。
    function loft(name,color,count,rows,point,closed=true){
      const pos=[],tri=[],bones=[]
      function put(p,w){pos.push(...p);bones.push(weight(w))}
      for(let j=0;j<rows;j++)for(let i=0;i<count;i++){
        const [p,w]=point(j,i)
        put(p,w)
        if(j&&(!closed?i<count-1:true)){
          const a=(j-1)*count+i,c=(j-1)*count+(i+1)%count
          tri.push(a,c,a+count,c,c+count,a+count)
        }
      }
      if(closed)for(const start of [0,(rows-1)*count]){
        if((closed==='root'&&start)||(closed==='tip'&&!start))continue
        const first=pos.length/3,center=[0,0,0]
        for(let i=0;i<count;i++){
          const k=(start+i)*3,p=pos.slice(k,k+3)
          for(let m=0;m<3;m++)center[m]+=p[m]/count
          put(p,bones[start+i])
        }
        put(center,bones[start])
        for(let i=0;i<count;i++){
          const a=first+i,c=first+(i+1)%count
          if(start)tri.push(first+count,a,c)
          else tri.push(first+count,c,a)
        }
      }
      g.mesh(name,color,pos,tri,bones)
    }
    // 沿曲线平行搬运截面，避免前臂横过胸口时袖缝翻转。
    function sweep(name,color,rows,count=14,start=across,fold){
      let u=start
      const dirs=rows.map(([,t])=>{
        u=unit(add(u,t,-dot(u,t)))
        if(mag(u)<.9)u=unit(cross(t,up))
        return [u,cross(u,t)]
      })
      loft(name,color,count,rows.length,(j,i)=>{
        const [p,,r,d,w,ripple=0]=rows[j],[a,c]=dirs[j],angle=tau*i/count
        const k=1+ripple*.26*Math.sin(3*angle+j*.12)+(fold?fold(j,angle):0)
        return [add(add(p,a,Math.sin(angle)*r*k),c,Math.cos(angle)*d*k),w]
      })
    }
    // 肘膝采用有半径的折弯。内侧的衣料在关节前收拢，外侧连续包过骨点。
    function bend(start,joint,end,radius){
      const a=unit(sub(joint,start)),c=unit(sub(end,joint))
      const angle=Math.acos(Math.max(-1,Math.min(1,dot(a,c))))
      const n=unit(add(c,a,-dot(a,c))),d=radius*Math.tan(angle/2)
      const origin=add(joint,a,-d)
      return {a,c,d,at(t){
        const s=Math.sin(angle*t),v=Math.cos(angle*t)
        return [add(add(origin,a,s*radius),n,(1-v)*radius),add([v*a[0],v*a[1],v*a[2]],n,s)]
      }}
    }
    function balance(x,h){
      if(h<17)return blend('pelvis','spine',ramp(3,17,h))
      if(h<35)return blend('spine','chest',ramp(17,35,h))
      const k=ramp(5,18,Math.abs(x))*ramp(34,47,h)
      return blend('chest',x>0?'clavicleL':'clavicleR',.84*k)
    }
    // 臀围、腰省、胸廓、肩峰、领窝。前后深度不同，前襟沿同一曲面裁剪。
    const profile=[
      [-8,12,7.8,8.4,0],[-6,16.4,10,10.4,0],[-2,18,11.3,11.4,0],
      [3,18.3,11.4,12,0],[6,18,11.2,11.8,.1],[8,17.4,10.5,11.6,.35],
      [10,17.7,10.7,11.8,.45],[12,17.3,10.2,11.3,.7],[15,16.8,10,11.3,1],
      [19,16.4,9.7,11.1,1.3],[23,16.6,10,11.5,1.6],[27,17.3,10.7,12.1,2.1],
      [31,17.65,10.8,12.3,2.6],[35,18.1,11.23,12.68,3],[39,18.54,11.3,12.5,3.3],
      [42,18.86,10.9,11.5,3.6],[44,18.91,10.5,10.8,3.75],[45,18.83,10.1,10.3,3.9],
      [46,18.44,9.8,9.91,4.05],[47,17.84,9.3,9.38,4.2],
      [48,16.31,8.9,8.8,4.35],[49,14.24,8.3,8.1,4.5],[50,11.07,7,7.1,4.9],[51,8.1,6.1,6.6,5],
      [51.4,5.7,5.7,6.1,5]
    ].map(([h,x,back,front,z])=>{
      const waist=ramp(4,18,h)*ramp(32,19,h)
      const hips=ramp(11,3,h)
      if(girl){
        x+=1.6*hips-1.7*waist
        front+=1.05*ramp(26,34,h)*ramp(45,35,h)-1.4*waist
        back-=.85*waist
      }
      if(id===1){x+=1.25*waist;front+=1.65*waist}
      if(id===3)x+=.6*ramp(26,40,h)
      if(id===4)x-=.68*waist
      return [h,x*width,back*scale,front*scale,z]
    })
    function shoulderLine(h,x){
      return h*height-2.07*ramp(34,47,h)*ramp(5.7,21,Math.abs(x)/width)
    }
    function place(row,s,c){
      const [h,r,back,front,z]=row
      const shape=.12-.072*ramp(26,46,h)
      const x=s*r*(1+shape*c*c)
      const forward=(c>0?front:back)*c*(1+shape*s*s)
      const fold=.13*Math.sin(.55*h+3*s)*ramp(8,14,h)*ramp(25,16,h)
      const depth=z+forward+fold*c
      return [x,shoulderLine(h,x),depth]
    }
    function front(x,h,raise=.28){
      let j=1
      while(j<profile.length-1&&profile[j][0]<h)j++
      const a=profile[j-1],d=profile[j],row=mix(a,d,clamp((h-a[0])/(d[0]-a[0])))
      const q=width*x/row[1],k=.12-.072*ramp(26,46,h)
      let s=q
      for(let i=0;i<4;i++)s=q/(1+k*(1-s*s))
      const p=place(row,s,Math.sqrt(Math.max(0,1-s*s)))
      return [x*width,shoulderLine(h,x*width),p[2]+(near&&h<46?raise*.61:raise)]
    }
    function panel(name,color,path,side=1,steps=6){
      // 前襟折边沿两侧回接衣身，侧看也不会只看到一条悬在胸前的缝线。
      const count=steps+1
      loft(name,color,2*count+4,path.length,(j,i)=>{
        const [h,a,d,z=.42,crown=0]=path[j]
        const inner=i>=count+3&&i<=2*count+2
        const edge=i===0||i===count+1
        const wall=i===count+2||i===2*count+3
        const u=i<=count+1?clamp((i-1)/steps):clamp((2*count+2-i)/steps)
        const t=side>0?u:1-u,x=side*(a+(d-a)*t)
        const lip=Math.min(.19,(d-a)*.19)
        const offset=(.5-u)*2*(edge||wall?0:lip)
        const depth=inner?-1.25:wall?-.87:edge?z-.17:z+crown*Math.sin(pi*t)
        return [front(x+offset,h,depth),balance(x*width,h)]
      })
    }
    function seam(name,color,path,r,side=1){
      const pts=path.map(([h,x,z])=>front(side*x,h,z))
      g.tube(name,color,pts,r,path.map(([h,x])=>balance(side*x*width,h)),6)
    }
    const belt=profile.findIndex(row=>row[0]===8)
    for(const [name,col,rows] of [['Torso',jacket,profile.slice(belt)],['Seat',pants,profile.slice(0,belt+1)]]){
      loft(name,col,36,rows.length,(j,i)=>{
        const p=place(rows[j],Math.sin(tau*i/36),Math.cos(tau*i/36))
        if(name==='Seat')p[1]-=.1*ramp(5,8,rows[j][0])
        if(open&&p[2]>6){
          const down=ramp(47,51,rows[j][0])*ramp(8.25,4.7,Math.abs(p[0]))
          p[1]-=2.24*down
          p[2]-=1.72*down
        }
        return [p,balance(p[0],rows[j][0])]
      })
    }
    // 腰头包住衣摆与髋部的接缝，后腰只跟随骨盆和下段脊柱。
    const waistband=[[6.65,18.1,11.48,11.97,.22],[6.94,18.19,11.54,12.03,.25],
      [8.3,17.82,10.98,11.93,.42],[8.42,17.61,10.88,11.89,.43]]
    loft('Waistband',girl?pants:'#2d201f',32,4,(j,i)=>{
      const [h,x,d,r,z]=waistband[j],t=tau*i/32
      const row=[h,(x+(girl?1.24:0))*width,d*scale,r*scale,z]
      const p=place(row,Math.sin(t),Math.cos(t))
      return [p,balance(p[0],h)]
    })
    // 颈根留在衣领内，颈后和喉结之间过渡到头骨，延伸至下颌内侧。
    const neckRows=[
      [45,7.5,7.2,4.3,0,0],[49,6.9,6.6,4.8,.15,0],[51,6.15,6.1,5.3,.54,0],
      [53,5.75,5.7,5.9,.91,0],[55,5.5,5.4,6.4,1,.2],[57.5,5.45,5.6,6.9,1,.5],
      [60.5,5.8,5.95,7.6,1,.82],[62,5.5,5.6,8,1,.95]
    ]
    const neckScale=girl?.86:id===3?1.12:1
    if(!open)sweep('Neck',flesh,neckRows.map(([h,r,d,z,k,l])=>{
      const y=h<=51?h*height:b.neck[1]+(b.head[1]-b.neck[1])*(h-51)/11
      return [[0,y,z],up,r*neckScale,d*neckScale,blend(blend('chest','neck',k),'head',l)]
    }),20)
    const opening=[30,19,33,15,33.5,37][id]
    const half=id===3?8.8:id===5?7.5:id===4?5.86:6.45
    const placket=[]
    for(const [h] of profile)if(h>opening&&h<=51){
      const k=clamp((h-opening)/(49-opening))
      const w=half*(id===3?Math.pow(k,.34):Math.pow(k,.87))
      const end=Math.min(w,h===51?6.85:h===50?8.1:10)
      placket.push([h,-end,end,.39])
    }
    placket.unshift([opening,-.16,.16,.38])
    if(!open)panel('Inset',shirt,placket,1,18)
    else {
      // 敞领时沿锁骨至下颌构造同一个闭合曲面，领口皮肤不再由另一块平片覆盖。
      const bust=placket.filter(([h])=>h<50).map(([h,,x])=>[h,x*width,5.6,5,0,0])
      bust.push([50,6.69*neckScale,6.2,5.14,.14,0],
        [51,6.24*neckScale,6.05,5.37,.37,0],
        [52,5.96*neckScale,5.88,5.63,.68,0])
      for(const [h,r,d,z,k,l] of neckRows.slice(3))bust.push([h,r*neckScale,d,z,k,l])
      loft('Neck',flesh,40,bust.length,(j,i)=>{
        const [h,r,d,z,k,l]=bust[j],a=tau*i/40,s=Math.sin(a),c=Math.cos(a)
        const x=r*s,y=h*height
        let frontZ=z+d*c
        if(h<53&&c>0){
          const w=ramp(0,.38,c)*(1-ramp(48,52.87,h))
          const surface=front(x/width,Math.min(h,51),.24-.62*ramp(47,50,h)*ramp(.43,.93,Math.abs(s)))[2]
          frontZ+=w*(surface-frontZ)
        }
        return [[x,y,frontZ],blend(blend('chest','neck',k),'head',l)]
      })
    }
    if(id===0){
      panel('Dress shirt placket','#f8e4ca',[[32,-.39,.39,.55],[35,-.92,.92,.59],[39,-.96,.96,.59],[42,-.96,.96,.59],[46,-.96,.96,.6]],1,3)
      for(const s of [-1,1]){
        const edge=placket.filter(([h])=>h<46).map(([h,,x])=>[h,x+.15,.42])
        seam('Topstitch',trim,edge,.62,s)
        seam('Gold binding',gold,edge.map(([h,x])=>[h,x,.96]),.17,s)
      }
    }
    if(id===3){
      const row=[[48.02,0,.51],[48.18,2.2,.52],[48.53,4.1,.52],[49.09,5.69,.57],
        [49.85,6.65,.63],[50.47,6.96,.62],[51,6.86,.52]]
      for(const s of [-1,1])seam('Crew neck','#49324a',row,.57,s)
    }
    for(const s of [-1,1]){
      if(suit){
        const shape=[[12,.22,.55,.47],[15,.26,1.5,.52],[19,id===3?2.4:.65,4,.6],
          [23,id===3?4.4:1.3,6.7,.63],[27,id===3?5.56:2.4,8.45,.7],
          [31,id===3?6.4:3.32,10.12,.76],[35,id===3?7.1:4.25,11.84,.75],
          [39,id===3?7.7:5.15,13.36,.71],[41,id===3?8:5.6,13.72,.75],
          [42.5,id===3?8.4:5.86,10.08,.86]]
        panel('Notched lapel',lapel,shape.map(row=>[...row,.31]),s,7)
        seam('Topstitch',trim,shape.map(([h,,x,z])=>[h,x-.12,z+.02]),.14,s)
        const collar=[[41.5,id===3?8.1:5.56,9.25,.96],[43,id===3?8.42:5.84,12.2,.98],
          [45,id===3?8.5:6.3,11.15,1.02],[47,id===3?8.8:6.5,10,1],
          [49,id===3?8.62:6.88,9.2,.94],[50.45,id===3?7.86:7.1,id===3?8.42:7.4,.84]]
        panel('Jacket collar',lapel,collar.map(row=>[...row,.25]),s,5)
        seam('Gorge',trim,[[41.7,9.28,1.12],[42.98,12.2,1.1]],.16,s)
        panel('Pocket welt',trim,[[12.3,7,14.3,.34],[13.15,7,14.3,.48]],s,6)
      }
      if(id!==3&&id!==5){
        const closed=id===0||id===1
        const collar=closed?
          [[42.4,6.14,6.45,1.08],[44.3,4.44,6.6,1.12,.18],[46,2.35,6.79,1.12,.28],
            [47.28,.21,6.76,1.06,.28],[48,1.26,6.66,1.06,.22],[49,2.65,6.46,1.1,.2],
            [50,3.74,6.16,1.11,.17],[50.8,4.75,5.68,.37]]:
          [[39.5,9.1,9.32,.56],[42,4.31,8.9,.62,.24],[45,4.2,8.27,.65,.47],
            [47,4.63,7.83,.72,.48],[48,4.86,7.64,.78,.43],[49,4.94,7.3,.8,.34],
            [49.66,5.18,7.08,.49,.17],[50,5.47,6.93,.12,.09],[50.33,5.84,6.83,-.69]]
        panel('Point collar',id===1?shirt:lapel,collar,s,8)
        seam('Collar edge',closed?'#ebccab':trim,collar.map(([h,,x,z])=>[h,x-.11,z+.02]),.135,s)
      }
    }
    if(suit){
      const silk=id===1?'#f8edcd':'#f8cc7c'
      panel('Pocket welt',silk,[[30,11.64,12.93,.36],[31,11.69,15.67,.51],[31.8,12.16,14.25,.58],[32.83,12.63,12.94,.59]])
      seam('Breast pocket',lapel,[[30,11,.67],[30.4,13,.75],[31.5,16.55,.71]],.61)
      // 两道金色菱形切面贴合驳领，侧视依然看得见边缘的厚度。
      const side=id===1?-1:1,center=id===1?9.3:10.6
      function pin(name,col,r,z){
        panel(name,col,[[39.1-r,center-.05,center+.05,z],
          [39.1,center-.79*r,center+.79*r,z,.13],[39.1+r,center-.05,center+.05,z]],side,4)
      }
      pin('Gold pin',gold,1.63,1.36)
      pin('Stone',id===1?'#5fbae4':'#763627',.87,1.61)
    }
    if(id===0||id===1){
      const col=id===1?shirt:lapel
      sweep('Neckband',col,[[[0,48.85*height,5.3],up,7.57,8.27,'chest'],[[0,50.9*height,5.1],up,7.51,8.41,'chest'],
        [[0,51.9*height,5.6],up,6.15*neckScale+.4,6.2*neckScale+.29,blend('chest','neck',.36)]],20)
    }
    if(id===2||id===4){
      // 从后颈一路翻折到两片尖领，前端斜插到领片下面，盖住锁骨两侧的接缝。
      const edge=[[5.75,52.3],[6.15,52.47],[6.48,52.37],[6.83,51.82],[7.42,50.91],
        [8.08,49.14],[7.58,48.47],[5.46,48.16],[5.39,50.96]]
      loft('Collar roll',lapel,edge.length,41,(j,i)=>{
        const a=.65+(tau-1.3)*j/40,t=ramp(.03,.82,Math.cos(a)),tuck=ramp(.63,.8,Math.cos(a))
        const [r,h]=edge[i],radius=r*neckScale+.19+t*.07
        const p=[(radius+tuck)*Math.sin(a),h*height-2.39*t-1.73*tuck,5.54+radius*Math.cos(a)+2.27*t-tuck]
        return [p,blend('chest','neck',ramp(48.5,53,h)*(.57-.38*t))]
      })
    }
    if(id===5){
      panel('Wrap right',shirt,[[18,-6,-5.3,.47],[23,-6.4,-3.5,.6],[27,-5.5,-1.76,.63],
        [31,-4.65,0,.65],[35,-3.12,2.8,.67],[39,-1.3,4,.75],[42,2,5.8,.82],[45,4.6,7,.86],[49,7,9.4,.98]],1,6)
      seam('Fold',lapel,[[24,-4,.72],[31,.06,.84],[35,2.84,.79],[39,4,.84],[42,5.76,.85],[45,7,.87],[49,9.4,1.02]],.39)
      seam('Fold',lapel,[[37,.03,.63],[39,1.58,.65],[42,3.47,.67],[45,5.25,.74],[49,7.43,.74]],.43,-1)
      seam('Fold',trim,[[37,.12,.96],[39,1.58,1.02],[42,3.47,1.04],[45,5.25,1.1],[49,7.43,1.14]],.11,-1)
      g.oval('Gold clasp',gold,front(2.17,37.5,1.18),[1.28,1.31,.58],'chest',14,9)
      g.oval('Pearl',lightGold,front(2.17,37.5,1.48),[.74,.79,.43],'chest',12,8)
    }
    if(id===0){
      for(const s of [-1,1]){
        const bow=[[.4,1.02,.84],[2,1.54,1.35],[3.87,2.28,1.67],[5.19,2.55,1.65],
          [5.86,2.38,1.48],[6.27,1.91,1.16],[6.46,1.13,.7],[6.49,.28,.18]]
        sweep('Silk bow','#b6163f',bow.map(([x,r,d])=>[front(x*s,45.52,1.43),[s,0,0],r,d,'chest']),16,up)
        g.tube('Bow fold','#871137',[front(1.45*s,45.48,2.68),front(3.24*s,45.46,3.04),front(5.1*s,45.2,3.06)],[.23,.21,.04],'chest',8)
      }
      g.oval('Bow knot','#e32751',front(0,45.52,2.32),[1.79,1.75,1.35],'chest',16,10)
    }
    if(id===2){
      for(const s of [-1,1])seam('Fine chain',lightGold,[[40.3,0,.77],[41.3,1.75,.73],[44,3.4,.69],[47,4.93,.46],[48,5.37,.09]],.16,s)
      g.oval('Pendant',gold,front(0,39.8,.85),[1.16,1.52,.58],'chest',16,10)
      g.oval('Stone','#52e0b3',front(0,39.65,1.22),[.76,1.04,.49],'chest',12,8)
    }
    if(id===1){
      panel('Tie','#17294b',[[19,-.14,.14,.61],[23,-1.21,1.21,.72],[27,-2.21,2.21,.78,.17],
        [31,-2.1,2.1,.79,.2],[35,-2.03,2.03,.82,.25],[39,-1.83,1.83,.89,.31],
        [43,-1.41,1.41,.94,.31],[46,-1.14,1.14,1,.3]],1,6)
      sweep('Tie knot','#294476',[[front(0,43,1.42),up,1.21,.72,'chest'],
        [front(0,45.86,1.48),up,2.04,1.16,'chest'],[front(0,46.65,1.42),up,1.83,1.02,'chest']],12)
      seam('Gold tie bar',lightGold,[[32,-1.92,1.32],[32,0,1.41],[32,2.06,1.32]],.29)
    }
    if(id===2||id===4)seam('Button strip',trim,[[8.45,.68,.31],[10,.68,.35],[15,.68,.49],[19,.68,.27],[23,.68,.31],[27,.68,.28],[31,.68,.31]],.11)
    for(const h of [[11,18.5,26,35,40],[10,17],[10,17,24,30],[10,17],[10,17,24,30.5],[]][id]){
      const pale=id===0&&h>31,r=pale?.51:suit?.96:id===0?.89:.68
      g.oval('Button',pale?'#645069':button,front(0,h,pale?.88:.49),[r,r,.45],balance(0,h),12,7)
    }
    g=base
    function hands(side,s,exposed){
      const wrist='hand'+side,fore='fore'+side,digits='digits'+side
      const h=b[wrist],d=b[digits],f=unit(sub(d,h))
      const r=unit(cross(up,f)),n=cross(f,r),v=mag(sub(d,h))
      // 加宽手掌和指垫，保持腕骨到指尖的长度，荷官掌心高度仍按牌叠的接触面计算。
      const k=id===0?.98:girl?1.025:1.11,thickness=id===0?.94:k
      const mine=(x,y,z)=>add(add(add(h,r,k*x*s),n,y*thickness),f,z)
      // 袖子里的腕部和掌根共用最后一圈的坐标与权重，伸手转腕时两端始终贴合。
      const q=b[fore],c=unit(sub(h,q)),sideAxis=unit(cross(up,c)),normal=cross(c,sideAxis)
      const crossSection=(row,i)=>{
        const [z,w,t,j]=row,a=tau*i/20
        const p=add(add(add(h,c,z),sideAxis,w*scale*Math.sin(a)),normal,-t*scale*Math.cos(a))
        return [p,blend(fore,wrist,j)]
      }
      const joint=[-1.84,3.48,2.83,.2]
      const skinRows=exposed.map(([t,r])=>[(t-1)*mag(sub(h,q)),r*1.045,r*.93,0])
      skinRows.push(joint)
      loft('Forearm '+side,flesh,20,skinRows.length,(j,i)=>crossSection(skinRows[j],i),'root')
      const palm=[joint,[-.94,3.47,2.68,.43],[.49,0,3.42,2.32,.03],[1.76,-.05,3.76,2.32,.08],
        [3.76,-.23,4.33,2.24,.17],[5.8,-.09,4.61,2.02,.24],[v-.6,0,4.41,1.75,.32],
        [v+.59,.03,4.09,1.37,.21],[v+1.25,.09,3.37,.94,.07],[v+1.74,.12,2.01,.42,.04]]
      loft('Palm '+side,flesh,20,palm.length,(j,i)=>{
        if(j<2)return crossSection(palm[j],i)
        const [z,x,w,t,y]=palm[j],a=tau*i/20
        const p=mine(x+s*w*Math.sin(a),y-t*Math.cos(a)*(1+.27*Math.sin(a)**2),z)
        const wgt=z<2?blend(fore,wrist,ramp(-3.5,1.5,z)):blend(wrist,digits,ramp(v-2,v+1.6,z)*.65)
        return [p,wgt]
      },'tip')
      const nail=['#ffd2b5','#efb291','#ffd6b5','#bd7454','#ffc699','#ed9a83'][id]
      const names=['Index','Middle','Ring','Little']
      const curl=[.46,1.2,.69,1.02,.9,.84][id]
      for(let i=0;i<4;i++){
        const x=[-3.01,-.91,1.12,3.02][i],z=[0,.22,-.15,-.8][i]
        const w=[1.19,1.16,1.09,.98][i]*k,length=[6.69,7.37,6.92,5.59][i]*(girl?.9:1)
        const root=mine(x,.31-.068*i,v+z),flex=curl*(.88+.065*i)
        const fwd=unit([s*(.035*(i-1.5)+(id===0?.06:-.014)),-.06,1])
        const axisAt=a=>unit(add(fwd,up,-Math.tan(a)))
        const rows=[],stages=[[-.24,.87,-.03],[0,1.04,0],[.2,1.01,.16],[.36,.98,.27],
          [.49,.965,.48],[.65,.92,.71],[.76,.90,.87],[.858,.875,.97],[.919,.803,1],
          [.968,.654,1.01],[1,.465,1.01],[1.015,.235,1.01],[1.021,.085,1.01]]
        let p=add(root,fwd,length*stages[0][0]),last=stages[0][0],tip
        for(const [t,q,a] of stages){
          const dir=axisAt(a*flex)
          p=add(p,dir,length*(t-last));last=t
          rows.push([p,dir,q*w,q*w*.92,blend(wrist,digits,ramp(-.25,.29,t))])
          if(t===.858)tip=add(p,unit(cross(dir,across)),w*.765)
        }
        sweep(names[i]+' '+side,flesh,rows,12)
        const tangent=axisAt(flex*.92)
        sweep('Nail',nail,[[-.67,.18],[-.46,.45],[-.12,.49],[.21,.41],[.37,.17]].map(([t,q])=>
          [add(tip,tangent,t*w),tangent,w*q,w*.075,digits]),8)
      }
      const thumb=[[-1.44,-.29,.8,1.37],[-2.45,-.38,2.3,1.86],[-3.45,-.44,3.89,1.67],
        [-4.79,-.55,5.13,1.42],[-5.28,-.58,6.4,1.31],[-5.46,-.69,7.71,1.27],
        [-5.36,-.82,8.47,1.17],[-5.27,-.94,8.93,.92],[-5.17,-1,9.24,.57],
        [-5.09,-1.04,9.36,.18]].map(([x,y,z,q],i)=>{
          const u=mine(x,y,z*(girl?.9:1))
          u[0]=s*Math.max(1.15*k+Math.max(0,7-i)**2*.039,s*u[0])
          return [u,q*k]
        })
      sweep('Thumb '+side,flesh,thumb.map(([p,q],i)=>{
        const dir=unit(sub(thumb[Math.min(i+1,thumb.length-1)][0],thumb[Math.max(0,i-1)][0]))
        return [p,dir,q,q*.87,wrist]
      }),14,up)
      g.oval('Thumb nail',nail,add(thumb[6][0],n,1.06*k),[.57*k,.14*k,.69*k],wrist,10,6)
    }
    function arm(side,s){
      const clavicle='clavicle'+side,upper='upper'+side,fore='fore'+side,wrist='hand'+side
      const p=b[upper],q=b[fore],e=b[wrist],radius=girl?5.4:id===3?6.85:6.33
      const {a,c,d,at}=bend(p,q,e,radius*1.25)
      const l=mag(sub(q,p)),length=mag(sub(e,q))
      const armRows=[],ratio=radius/5.7
      const edge=blend(clavicle,upper,.29)
      const pad=add(p,[-s*2.39,-3.84,-.27])
      for(const [t,r,z,w,j] of [[-5.36,1.45,1.97,0,0],[-4.98,2.8,3.81,.02,0],
          [-4.29,4.17,4.89,.06,0],[-3.47,5.02,5.66,.1,0],[-2.53,5.74,6.2,.18,0],
          [-1.44,6.11,6.55,.3,.006],[.16,6.36,6.78,.41,.008],[1.7,6.51,6.82,.51,.012],
          [4.65,6.49,6.73,.76,.012],[8.4,6.32,6.62,.96,.019],[12.6,6.06,6.38,1,.027],
          [14.88,5.92,6.21,1,.028],[16.15,5.87,6.18,1,.026],[18.22,5.81,6.1,1,.022],[19.4,5.78,6.03,1,.019]]){
        const center=mix(add(pad,a,t*ratio),add(p,a,t*ratio),ramp(-2.7,16,t))
        center[0]-=s*ramp(-1,-5.5,t)*1.29
        center[2]+=Math.max(0,-t)*.32
        armRows.push([center,a,r*ratio,z*ratio,blend(edge,upper,w),j])
      }
      armRows.push([add(p,a,(l-d+19.4*ratio)*.5),a,5.81*ratio,6.12*ratio,blend(upper,fore,.03),.053])
      for(let i=0;i<=6;i++){
        const t=i/6,[pos,axis]=at(t),r=ratio*(5.65+.19*Math.sin(pi*t))
        armRows.push([pos,axis,r,r*1.029,blend(upper,fore,.11+.78*ramp(0,1,t)),.034])
      }
      const roll=id===4,cut=roll?.46:suit?.86:.82
      const stations=[[.2,5.82,.02],[.38,5.77,.034],[.47,5.65,.034],[.58,5.46,.039],
        [.72,5.23,.028],[.81,5.18,.031],[.89,5.09,.029],[.954,4.92,.023],[1,4.5,.017]]
      for(const [t,r,wrinkles] of stations){
        const dist=d+(cut*length-d)*t,k=roll?5.7:r*ratio
        armRows.push([add(q,c,dist),c,k,k*.986,blend(upper,fore,.89+.11*ramp(0,.21,t)),wrinkles])
      }
      // 以袖长为参数，斜向褶线在内肘聚拢。关节外侧受拉，保留相对平直的轮廓。
      const panels=[],lengths=[]
      let sewn=0
      for(let i=0;i<armRows.length;i++){
        const here=armRows[i],next=armRows[i+1]
        panels.push(here);lengths.push(sewn)
        if(!next)break
        const span=mag(sub(next[0],here[0])),steps=Math.ceil(span/1.08)
        for(let j=1;j<steps;j++){
          const t=j/steps
          panels.push([mix(here[0],next[0],t),unit(mix(here[1],next[1],t)),
            here[2]+t*(next[2]-here[2]),here[3]+t*(next[3]-here[3]),
            blend(here[4],next[4],t),here[5]+t*(next[5]-here[5])])
          lengths.push(sewn+t*span)
        }
        sewn+=span
      }
      const creases=(j,angle)=>{
        const t=lengths[j]/sewn,a=s*angle+.2*id
        const elbow=.53+.47*Math.cos(a+.26)
        const fold=x=>Math.exp(-x*x)
        const p=(t-.4-.04*Math.cos(a))/.047,q=(t-.85-.045*Math.sin(a))/.051
        return (.073*elbow*(fold(p)-.7*fold(p-1.4))+.056*(fold(q)-.62*fold(q-1.51)))*(suit?.72:1)
      }
      sweep('Sleeve '+side,sleeve,panels,26,across,creases)
      const exposed=roll?[[.345,5.24],[.5,4.99],[.65,4.51],[.75,4.07],[.86,3.61]]:
        [[.71,3.91],[.86,3.59]]
      const band=(name,color,rows)=>sweep(name+' '+side,color,
        rows.map(([t,r,crease=0,flat=.982])=>[add(e,c,t),c,r,r*flat,fore,crease]),20)
      if(roll){
        const h=(cut-1)*length
        band('Folded linen',lapel,[[h-5,5.81,.02],[h-4.65,6.48,.033],[h-3.42,6.38,.029],
          [h-2.87,6.02,.02],[h-2.26,6.41,.027],[h+.15,6.2,.03],[h+.53,5.87,.017,.965],
          [h+.72,5.14,.01,.94],[h+.58,4.72,.007,.91],[h+.15,4.37,.002,.86]])
        band('Rolled cuff edge',trim,[[h-3.06,6.38,.025],[h-2.82,6.37,.028]])
      }else{
        const start=(cut-1)*length,rate=ratio
        const cuffColor=id===1?shirt:id===3?shirt:id===2?jacket:id===0?'#fff7e9':lapel
        const watch=(id===1||id===3)&&s===1
        const end=watch?-3.12:-.58
        if(suit)band('Coat cuff',sleeve,[[start-4.4,5*rate,.027],[start-2.95,4.89*rate,.021],[start+.34,4.71*rate],[start+.64,4.55*rate],[start+.72,4.28*rate]])
        if(!suit||!watch)band('Cuff',cuffColor,[[start-.87,4.25*rate],[start+.22,4.24*rate],
          [end-1.7,3.94*rate,.008,.94],[end-.46,3.64*rate,0,.91],[end-.13,3.55*rate,0,.9],
          [end,3.4*rate,0,.88],[end-.1,3.16*scale,0,.86],[end-.43,2.89*scale,0,.81]])
        if(!suit)band('Cuff binding',id===0?gold:lightGold,[[end-1.32,3.81*rate,0,.941],
          [end-1.26,3.89*rate,0,.94],[end-.96,3.83*rate,0,.94],[end-.91,3.74*rate,0,.935]])
        const acrossArm=unit(cross(up,c))
        if(suit){
          for(let i=0;i<2;i++){
            const a=add(add(e,c,start-1.5-i*2.12),acrossArm,s*(5.07+i*.12)*rate)
            g.oval('Sleeve button',id===1?gold:lightGold,a,[.78,.78,.78],fore,10,7)
          }
        }else g.oval('Cufflink',gold,add(add(e,c,-2.88),acrossArm,s*4*rate),[.68,.68,.68],fore,10,7)
        if(watch){
          const metal=id===1?gold:'#ffe4ba'
          band('Watch strap','#382820',[[-3.41,3.74],[-2.98,3.96],[-.91,3.93],[-.61,3.62]])
          const center=add(add(e,c,-1.99),up,3.86)
          const disk=(name,color,y,r,h)=>sweep(name,color,[[add(center,up,y),up,r,r,fore],
            [add(center,up,y+h),up,r,r,fore]],18)
          disk('Watch bezel',metal,-.24,2.03,.67)
          disk('Dial',id===1?'#242024':'#f2e5cb',.44,1.77,.07)
          const hub=add(center,up,.55)
          for(const d of [[.76,0,.37],[-.41,0,1.17]])g.tube('Watch hand',id===1?metal:'#3b3231',[hub,add(hub,d)],.091,fore,5)
          g.oval('Crown',metal,add(add(center,acrossArm,1.97),up,.14),[.29,.27,.27],fore,8,5)
        }
      }
      hands(side,s,exposed)
    }
    function leg(side,s){
      const hip='thigh'+side,knee='calf'+side,foot='foot'+side
      const p=b[hip],q=b[knee],e=b[foot]
      const {a,c,d,at}=bend(p,q,e,8.86)
      const length=mag(sub(q,p)),down=mag(sub(e,q))
      const legRows=[]
      for(const [u,r,w,t] of [[-9,3,.12,0],[-7.55,6.47,.25,0],[-3.75,8.85,.4,0],
          [1.5,9.57,.62,.006],[6,9.61,.77,.021],[10,9.28,.85,.02],
          [15,9.07,.94,.023],[22,8.56,1,.02],[26.8,8.01,1,.037],[30,7.67,1,.051]]){
        legRows.push([add(p,a,u),a,r*scale,r*.998,blend('pelvis',hip,w),t])
      }
      for(let j=0;j<=7;j++){
        const t=j/7,[pos,axis]=at(t)
        legRows.push([pos,axis,(7.43-.71*t)*scale,7.61-.27*t,blend(hip,knee,.055+.885*ramp(0,1,t)),.021])
      }
      for(const [t,r,w] of [[.08,6.92,.044],[.18,7.06,.026],[.33,6.95,.019],[.51,6.61,.017],
        [.67,6.13,.01],[.77,5.84,.042],[.81,6.01,.049],[.86,5.68,.054],[.89,5.68,.011]]){
        const dist=d+(down-d)*t
        legRows.push([add(q,c,dist),c,r*scale,r*1.045,knee,w])
      }
      sweep('Trousers '+side,pants,legRows,18)
      sweep('Socks '+side,'#221d21',[[add(e,c,-7),c,4.28,4.4,knee],
        [add(e,c,-.5),c,3.95,4.46,blend(knee,foot,.63)],[add(e,c,2.5),c,3.89,4.35,foot]],12)
      // 鞋楦的足弓内收，鞋头轻微外展。鞋底与后跟独立封闭。
      const shoe=(x,y,z)=>add(e,[x*scale+s*z*.074,y,z*scale])
      const sole='#18161a'
      function last(name,color,rows){
        loft(name+' '+side,color,20,rows.length,(j,i)=>{
          const t=tau*i/20,cs=Math.cos(t),sn=Math.sin(t)
          const [y,z,w,d,heel,tip]=rows[j]
          const arch=1-.13*ramp(.98,.13,Math.abs(cs))*ramp(.9,.25,s*sn)
          const x=w*sn*(1+.24*cs*cs)*arch*(1+.095*cs)
          return [shoe(x,y+(heel||0)*Math.max(0,-cs)+(tip||0)*Math.max(0,cs),z+d*cs),foot]
        })
      }
      last('Sole',sole,[[-6.48,6.45,5.24,13.13,0,.52],[-6.26,6.45,5.66,13.54,0,.63],
        [-5.34,6.45,5.75,13.61,0,.7],[-5.13,6.45,5.58,13.38,0,.74]])
      last('Shoe',leather,[[-5.18,6.45,5.55,13.29,0,.66],[-4.3,6.38,5.63,13.43,0,.69],
        [-3.63,6.32,5.56,13.25,.19,.79],[-2.41,5.91,5.26,12.43,.2,.35],
        [-1.46,5.1,5,11.61,.55,.01],[-.48,2.89,4.83,9.16,1.15,-.27],
        [.57,1.6,4.79,7.67,1.47,-.36],[2.11,.31,4.72,6.04,.76,-.33],[2.56,.29,4.64,5.88,.5,-.26]])
      if(!girl)for(let i=0;i<3;i++){
        const z=6.65+1.53*i,y=1.75-i*.64
        g.tube('Lace',sole,[shoe(-2.65,y-.33,z+.19),shoe(0,y+.16,z),shoe(2.65,y-.33,z-.23)],.18,foot,6)
      }
    }
    for(const side of ['L','R']){
      const s=side==='L'?1:-1
      arm(side,s)
      leg(side,s)
    }
  }
  return {build}
})()
if(typeof module!=='undefined')module.exports=PokerTailor
