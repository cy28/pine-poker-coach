'use strict'
// 坐姿模型。厘米，右手系，Y 向上，Z 朝前。模型、牌桌和导出的动画用同一个骨架。
// 数据只包含座位和动作，没有手牌、策略和计时器。
const PokerFigure=(()=>{
  const add=(a,b)=>a.map((x,i)=>x+b[i]),sub=(a,b)=>a.map((x,i)=>x-b[i])
  const mul=(a,k)=>a.map(x=>x*k),dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0)
  const len=a=>Math.hypot(...a),unit=a=>mul(a,1/(len(a)||1))
  const cross=([a,b,c],[x,y,z])=>[b*z-c*y,c*x-a*z,a*y-b*x]
  const blend=(a,b,t)=>add(mul(a,1-t),mul(b,t))
  const clamp=(t,l=0,h=1)=>Math.min(h,Math.max(l,t))
  const ease=t=>{t=clamp(t);return t*t*(3-2*t)}
  const Q=[0,0,0,1],zero=[0,0,0],pi=Math.PI
  function product([x,y,z,w],[a,b,c,d]){
    return [w*a+x*d+y*c-z*b,w*b+y*d+z*a-x*c,w*c+z*d+x*b-y*a,w*d-x*a-y*b-z*c]
  }
  const inverse=([x,y,z,w])=>[-x,-y,-z,w]
  const axis=(v,a)=>[...mul(v,Math.sin(a*.5)),Math.cos(a*.5)]
  const euler=(x,y,z)=>product(axis([0,1,0],y),product(axis([1,0,0],x),axis([0,0,1],z)))
  function turn(q,v){
    const u=q.slice(0,3),m=cross(u,v)
    return add(v,mul(add(mul(m,q[3]),cross(u,m)),2))
  }
  function between(a,b){
    const x=unit(a),y=unit(b),h=1+dot(x,y)
    if(h<1e-7)return axis(unit(cross(x,Math.abs(x[1])>.88?[1,0,0]:[0,1,0])),pi)
    return unit([...cross(x,y),h])
  }
  // 标准的列主序 3x4 骨矩阵 (R, t-Rp)，可直接作用于静止模型上的点。
  function matrix([x,y,z,w],p,target){
    const m=[1-2*(y*y+z*z),2*(x*y+z*w),2*(x*z-y*w),
      2*(x*y-z*w),1-2*(x*x+z*z),2*(y*z+x*w),
      2*(x*z+y*w),2*(y*z-x*w),1-2*(x*x+y*y)]
    for(let i=0;i<3;i++)m.push(target[i]-m[i]*p[0]-m[3+i]*p[1]-m[6+i]*p[2])
    return m
  }
  const names=['荷官','James','Sophia','Ethan','Daniel','Isabella']
  // 同一人物的宽度、坐高、肘位、腕距及手指落点。L/R 均从人物自身看。
  const shape=[[.91,.965,19,7,41],[1.08,1.025,23,9.2,41],[.93,.971,20,8,42],
    [1.075,1.048,23.5,8.5,42],[1,1.032,22.5,9.8,42.5],[.96,1,20,8.6,42]]
  function skeleton(id){
    const [width,height,elbow,grip,depth]=shape[id],b={},bones=[],index={}
    function joint(name,parent,x,y,z){
      index[name]=bones.length
      b[name]=[x,y,z]
      bones.push({name,parent:parent?index[parent]:-1,point:b[name]})
    }
    joint('pelvis',null,0,0,0)
    joint('spine','pelvis',0,14*height,1)
    joint('chest','spine',0,30*height,3)
    joint('neck','chest',0,51*height,5)
    joint('head','neck',0,62*height,8)
    joint('jaw','head',0,62*height-1,8)
    for(const side of ['L','R']){
      const s=side==='L'?1:-1
      joint('clavicle'+side,'chest',s*4,44*height,4)
      joint('upper'+side,'clavicle'+side,s*19*width,44*height,4)
      joint('fore'+side,'upper'+side,s*elbow,16*height,18+s*(id?1.4:0))
      joint('hand'+side,'fore'+side,s*grip,15*height,depth+(id?s*1.2:0))
      joint('digits'+side,'hand'+side,s*(grip-3.2),14*height,depth+7.7+(id?s*1.2:0))
      joint('thigh'+side,'pelvis',s*10*width,-1,0)
      joint('calf'+side,'thigh'+side,s*12*width,-2,43*height+s*1.5)
      joint('foot'+side,'calf'+side,s*13*width,-42*height,47+(id?s*3:0))
    }
    return {id,b,bones,index}
  }
  function geometry(model){
    const pos=[],ind=[],col=[],nrm=[],ji=[],wt=[],parts=[]
    const {b,index}=model
    let offset=zero
    function mesh(name,color,xyz,indices,binding){
      const start=pos.length/3,hex=parseInt(color.slice(1),16)
      if(xyz.length%3||indices.length%3||!/^#[a-f\d]{6}$/i.test(color))throw Error('网格格式 '+name)
      const weights=w=>{
        const list=typeof w==='string'?[[w,1]]:Object.entries(w).filter(e=>e[1]>0).sort((a,b)=>b[1]-a[1]).slice(0,4)
        const sum=list.reduce((s,e)=>s+e[1],0)
        if(!(sum>0))throw Error('蒙皮为空 '+name)
        for(let k=0;k<4;k++){
          const pair=list[k],j=pair?index[pair[0]]:0
          if(j==null)throw Error('未知骨骼 '+pair[0]+' '+name)
          ji.push(j);wt.push(pair?pair[1]/sum:0)
        }
      }
      for(let i=0;i<xyz.length;i+=3){
        pos.push(xyz[i]+offset[0],xyz[i+1]+offset[1],xyz[i+2]+offset[2])
        nrm.push(0,0,0);col.push(hex>>>16,hex>>8&255,hex&255)
        weights(Array.isArray(binding)?binding[i/3]:binding)
      }
      const first=ind.length
      for(let i=0;i<indices.length;i+=3){
        const a=3*(start+indices[i]),c=3*(start+indices[i+1]),d=3*(start+indices[i+2])
        const x=pos[c]-pos[a],y=pos[c+1]-pos[a+1],z=pos[c+2]-pos[a+2]
        const u=pos[d]-pos[a],v=pos[d+1]-pos[a+1],w=pos[d+2]-pos[a+2]
        const nx=y*w-z*v,ny=z*u-x*w,nz=x*v-y*u
        if(nx*nx+ny*ny+nz*nz<1e-19)continue
        ind.push(a/3,c/3,d/3)
        for(const j of [a,c,d]){nrm[j]+=nx;nrm[j+1]+=ny;nrm[j+2]+=nz}
      }
      parts.push({name,first,count:ind.length-first,start,vertices:xyz.length/3})
    }
    function oval(name,color,p,r,bone,n=16,m=10){
      const xyz=[],tri=[]
      for(let j=0;j<=m;j++){
        const a=(j/m-.5)*pi
        for(let i=0;i<n;i++){
          const t=2*pi*i/n,k=j*n+i,h=j*n+(i+1)%n
          xyz.push(p[0]+r[0]*Math.cos(a)*Math.cos(t),p[1]+r[1]*Math.sin(a),p[2]+r[2]*Math.cos(a)*Math.sin(t))
          if(j)tri.push(k-n,k,h-n,h-n,k,h)
        }
      }
      mesh(name,color,xyz,tri,bone)
    }
    function tube(name,color,points,radii,bone,n=10){
      const xyz=[],tri=[],skin=[]
      let u
      for(let j=0;j<points.length;j++){
        const p=points[j],dir=unit(sub(points[Math.min(points.length-1,j+1)],points[Math.max(0,j-1)]))
        if(!u||Math.abs(dot(u,dir))>.998)u=Math.abs(dir[1])>.9?[1,0,0]:[0,1,0]
        u=unit(sub(u,mul(dir,dot(u,dir))))
        const v=cross(dir,u),r=typeof radii==='number'?radii:radii[j]
        for(let i=0;i<n;i++){
          const t=2*pi*i/n,k=j*n+i,h=j*n+(i+1)%n
          for(let d=0;d<3;d++)xyz.push(p[d]+r*(u[d]*Math.cos(t)+v[d]*Math.sin(t)))
          if(j)tri.push(k-n,h-n,k,h-n,h,k)
          skin.push(Array.isArray(bone)?bone[j]:bone)
        }
      }
      const end=(points.length-1)*n
      for(let i=2;i<n;i++)tri.push(0,i,i-1,end,end+i-1,end+i)
      mesh(name,color,xyz,tri,skin)
    }
    function finish(){
      for(let i=0;i<nrm.length;i+=3){
        const l=Math.hypot(nrm[i],nrm[i+1],nrm[i+2])
        if(l)for(let k=0;k<3;k++)nrm[i+k]/=l
        else nrm[i+1]=1
      }
      return Object.assign(model,{positions:Float32Array.from(pos),normals:Float32Array.from(nrm),colors:Uint8Array.from(col),
        indices:Uint32Array.from(ind),joints:Uint8Array.from(ji),weights:Float32Array.from(wt),parts})
    }
    return {mesh,tube,oval,head(){offset=b.head},finish}
  }
  function build(id){
    const browser=typeof PokerTailor!=='undefined'
    const tailor=browser?PokerTailor:require('./tailor.js')
    const portrait=browser?PokerPortrait:require('./portrait.js')
    const model=skeleton(id),g=geometry(model)
    tailor.build(id,g,model.b)
    g.head()
    portrait.build(id,g)
    const materials=browser?PokerMaterials:require('./materials.js')
    return materials.bind(g.finish())
  }
  // 固定上臂与前臂长度，求肩腕直线上肘关节圆的圆心、半径和肘尖方向。
  function elbowPoint(shoulder,target,pole,upper,fore){
    const line=sub(target,shoulder),n=unit(line)
    // 在完全伸直前平滑减速，避免肘关节在到达极限的最后一帧弹直。
    const soft=4.6,start=upper+fore-soft,dist=len(line)
    const d=clamp(dist<start?dist:start+soft*(1-Math.exp((start-dist)/soft)),Math.abs(upper-fore)+.001,upper+fore-.01)
    const along=(d*d+upper*upper-fore*fore)/(2*d)
    const radius=Math.sqrt(Math.max(0,upper*upper-along*along))
    const ref=sub(pole,shoulder)
    const direction=unit(sub(ref,mul(n,dot(ref,n))))
    return [add(add(shoulder,mul(n,along)),mul(direction,radius)),add(shoulder,mul(n,d))]
  }
  const arms=['R','R','R','L','R','L']
  function pose(model,input={}){
    const {b,bones,index,id}=model,local=[],world=[],matrices=[],points={}
    const {yaw=0,pitch=0,roll=0,jaw=0,stress=0,breath=0,reach=0,lift=0,think=0,
      push=0,side=arms[id],aim=0,pinch=0}=input
    const effort=reach+.37*push,sign=side==='L'?1:-1
    const twist=yaw*.26-sign*.095*effort
    const lean=.16*clamp(pitch,-.16,.32)+effort*.094+stress*.023+think*.042
    const tilt=-sign*.021*reach+roll*.18
    function joint(name,rotation=Q,absolute=false){
      const j=index[name],{point,parent}=bones[j]
      const t=parent===-1?point:sub(point,bones[parent].point)
      const base=parent<0?Q:world[parent]
      const translation=parent<0?[...t]:t
      const p=parent<0?t:add(points[bones[parent].name],turn(base,translation))
      points[name]=p
      const q=absolute?product(inverse(base),rotation):rotation
      local[j]={translation,rotation:q}
      world[j]=absolute?rotation:product(base,q)
      matrices[j]=matrix(world[j],point,p)
    }
    joint('pelvis')
    joint('spine',euler(lean*.49,twist*.40,tilt*.36))
    joint('chest',euler(lean*.51-.009*breath,twist*.60,tilt*.64))
    joint('neck',euler(.30*pitch+.018*stress,yaw*.29,roll*.43))
    joint('head',euler(pitch+.36*lean+.032*stress,yaw-sign*.032*reach,roll+tilt),true)
    joint('jaw',euler(.112*clamp(jaw),0,0))
    for(const arm of ['L','R']){
      const s=arm==='L'?1:-1,active=arm===side
      const clav='clavicle'+arm,u='upper'+arm,f='fore'+arm,h='hand'+arm,tip='digits'+arm
      const weight=active?effort:0
      joint(clav,euler(0,-s*(.128*weight+.065*think*(active?1:0)),
        s*(breath*.016+weight*.063+.018*stress+.038*think*(active?1:0))))
      const shoulder=points[clav],anchor=add(shoulder,turn(world[index[clav]],sub(b[u],b[clav])))
      // 另一手停在桌上。前探来自脊柱、锁骨和手肘，绝不靠伸长前臂来够牌。
      const target=active?add(b[h],[aim*(reach*9+push*4)-s*(reach*1.8+push*2),
        lift*6.4+pinch*2.5+.7*push,reach*10+push*8]):b[h]
      const goal=input.targets?.[arm]
      const where=goal?.point||target
      const wrist=active?blend(where,add(points.head,[s*6,-13,10.4]),think):where
      const pole=add(goal?.pole||b[f],[s*(weight*1.1+think*3),-2*think,weight*2.3])
      const [elbow,hand]=elbowPoint(anchor,wrist,pole,len(sub(b[f],b[u])),len(sub(b[h],b[f])))
      joint(u,between(sub(b[f],b[u]),sub(elbow,anchor)),true)
      joint(f,between(sub(b[h],b[f]),sub(hand,elbow)),true)
      const angles=active?[-1.39*think+.20*lift-.18*pinch,s*(.18*reach-.38*think)+aim*.31*reach,s*(.47*think-.13*pinch)]:zero
      joint(h,euler(...(goal?blend(goal.angle,angles,active?think:0):angles)),true)
      const curl=active?.37*pinch+.23*think+.1*reach:0
      joint(tip,euler(goal?goal.curl+(curl-goal.curl)*(active?think:0):curl,0,0))
      joint('thigh'+arm);joint('calf'+arm);joint('foot'+arm)
    }
    return {points,matrices,local,world}
  }
  function demo(id,kind,t){
    const pulse=(a,b,c,d)=>ease((t-a)/(b-a))*ease((d-t)/(d-c))
    const weight=pulse(0,.20,.76,1),breath=Math.sin(2*pi*t)*weight
    if(kind==='talk'){
      const jaw=weight*(.09+.91*Math.sin(pi*t*6)**2)*(.60+.40*Math.sin(pi*t*3+.4)**2)
      return {pitch:.063*weight+.053*breath,yaw:(id<3?1:-1)*.23*weight,jaw,stress:weight*(.62+.38*Math.sin(4*pi*t)),breath}
    }
    if(kind==='reach'){
      const reach=pulse(.04,.42,.60,.97),push=pulse(.34,.55,.60,.78)
      return {reach,push,lift:pulse(.06,.19,.24,.44)+.85*pulse(.6,.72,.78,.94),
        pitch:weight*.22-.16*push,yaw:(id===0?.38:.24)*(arms[id]==='L'?1:-1)*weight,
        pinch:pulse(.22,.37,.41,.64),aim:id===0?.39:0,breath}
    }
    const yaw=.65*pulse(0,.23,.31,.58)-.54*pulse(.40,.65,.75,1)
    return {yaw,pitch:.13*weight-.045*breath,roll:-yaw*.096,breath}
  }
  // 与 GPU 共享的线性蒙皮。静止点在厘米空间，法向只旋转。
  function skin(model,frame,out=new Float32Array(model.positions.length),normal){
    const {positions:p,normals:n,joints,weights}=model
    for(let i=0,k=0;i<p.length;i+=3,k+=4){
      const x=p[i],y=p[i+1],z=p[i+2]
      let X=0,Y=0,Z=0,nx=0,ny=0,nz=0
      for(let j=k;j<k+4&&weights[j];j++){
        const m=frame.matrices[joints[j]],w=weights[j]
        X+=w*(m[0]*x+m[3]*y+m[6]*z+m[9])
        Y+=w*(m[1]*x+m[4]*y+m[7]*z+m[10])
        Z+=w*(m[2]*x+m[5]*y+m[8]*z+m[11])
        if(normal){
          nx+=w*(m[0]*n[i]+m[3]*n[i+1]+m[6]*n[i+2])
          ny+=w*(m[1]*n[i]+m[4]*n[i+1]+m[7]*n[i+2])
          nz+=w*(m[2]*n[i]+m[5]*n[i+1]+m[8]*n[i+2])
        }
      }
      out[i]=X;out[i+1]=Y;out[i+2]=Z
      if(normal){normal[i]=nx;normal[i+1]=ny;normal[i+2]=nz}
    }
    return out
  }
  return {skeleton,geometry,build,pose,demo,skin,names,arms,turn,euler}
})()
if(typeof module!=='undefined')module.exports=PokerFigure
