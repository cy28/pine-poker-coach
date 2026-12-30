'use strict'
// 无 WebGL 2 时继续绘制相同的角色。六席、整副牌和飞出前的单牌共用一个深度缓冲。
const PokerSoftware=(()=>{
  const F=typeof PokerFigure==='undefined'?require('./figure.js'):PokerFigure
  const contact=typeof PokerContact==='undefined'?require('./contact.js'):PokerContact
  const W=1100,H=Math.round(W*941/1672),sx=W/1672,sy=H/941
  const clamp=x=>Math.max(0,Math.min(1,x))
  const smooth=x=>x*x*(3-2*x)
  function create(canvas){
    const target=canvas.getContext('2d',{alpha:true})
    if(!target)return null
    // 只有完成整帧后才向屏幕提交一次。若不支持 OffscreenCanvas，复用普通离屏画布。
    const back=typeof OffscreenCanvas!=='undefined'?new OffscreenCanvas(W,H):
      canvas.ownerDocument?.createElement('canvas')||canvas
    back.width=W;back.height=H
    const ctx=back===canvas?target:back.getContext('2d')
    const image=ctx.createImageData(W,H),pixels=image.data
    const depth=new Float32Array(W*H),rail=new Int32Array(W)
    for(let x=0;x<W;x++){
      const u=((x+.5)/sx-822)/825
      rail[x]=Math.floor((364+282*(1-Math.sqrt(Math.max(0,1-u*u))))*sy-.5)
    }
    function clear(){
      depth.fill(-Infinity)
      pixels.fill(0)
    }
    function finish(){
      ctx.putImageData(image,0,0)
      if(back!==canvas){
        target.clearRect(0,0,canvas.width,canvas.height)
        target.drawImage(back,0,0,canvas.width,canvas.height)
      }
    }
    function attach(model){
      const {id,positions,indices,colors,kind,b}=model
      const [cx,cy,kx,ky,s,t]=contact.cameras[id]
      const c=Math.sqrt(1-s*s),r=Math.sqrt(1-t*t),ratio=kx/ky-1
      const near=Math.abs(s)>.9,side=Math.sign(s),layer=(near?.55:Math.abs(s)>.42?.22:0)*250
      const deck=kind.includes(9)
      // 静止机位下看不到腿和两侧近座的远侧眼睛。只在绑定时筛一次。
      const faces=new Uint32Array(indices.length)
      let end=0
      for(let i=0;i<indices.length;i+=3){
        const a=indices[i],k=kind[a]
        if(k===7||near&&k>=11&&k<=16&&positions[3*a]*s>0)continue
        faces[end++]=3*a
        faces[end++]=3*indices[i+1]
        faces[end++]=3*indices[i+2]
      }
      // 前一阶段的输出覆盖成后一阶段的输入。每个人只分配一套三维点和法向缓冲。
      const p=new Float32Array(positions.length),rgb=new Float32Array(positions.length)
      const [ox,oy,oz]=b.head
      function project(frame){
        F.skin(model,frame,p,rgb)
        for(let i=0,j=0;i<p.length;i+=3,j++){
          const k=kind[j]
          if(k===7)continue
          const x=p[i]-ox,y=p[i+1]-oy,z=p[i+2]-oz,d=c*z-s*x
          let u=c*x+s*z
          if(near)u-=side*Math.max(0,side*u-15)*.5
          const v=(r*y-t*d)*(1+ratio*smooth(clamp((y+17)*.1)))
          // 与桌面相机相同，样本位于像素中心。深度越大越靠近观察者。
          p[i]=(cx+kx*u)*sx-.5
          p[i+1]=(cy-ky*v)*sy-.5
          p[i+2]=layer+r*d+t*y
          const a=rgb[i],h=rgb[i+1],l=rgb[i+2],nz=c*l-s*a
          const nx=c*a+s*l,ny=r*h-t*nz,nzView=r*nz+t*h
          const key=Math.max(0,-.405*nx+.733*ny+.548*nzView)
          const fill=Math.max(0,.793*nx+.212*ny+.571*nzView)
          const light=.57+.37*key+.19*fill+.065*ny
          if(k===9){
            rgb[i]=model.uv[j*2]
            rgb[i+1]=model.uv[j*2+1]
            rgb[i+2]=light
            continue
          }
          // 头发、金属和眼睛受窗边轮廓光照亮，领口压暗。
          const rim=Math.max(0,.65*nx+.32*ny-.69*nzView)
          const sheen=clamp(-.26*nx+.42*ny+.866*nzView)
          const q=sheen*sheen,q4=q*q,q8=q4*q4
          const shine=rim*rim*(k===3?33:15)+q8*q8*(k===6?91:k===3?32:k===12?21:6)
          const shade=k===2?.77:k===14?1.14:k===11?.83+.23*light:light
          rgb[i]=colors[i]*shade+shine
          rgb[i+1]=colors[i+1]*shade*.964+shine*.84
          rgb[i+2]=colors[i+2]*shade*.93+shine*.68
        }
      }
      function triangle(a,b,c,k){
        // 封闭体剔除背向三角形，发片、五官和纸牌仍按双面绘制。
        if(!deck&&k<=5&&k!==3&&(p[b]-p[a])*(p[c+1]-p[a+1])>(p[c]-p[a])*(p[b+1]-p[a+1]))return
        // 三个顶点从上到下排序，逐行求水平交段，避免在细长衣褶外扫描整块矩形。
        let temp
        if(p[a+1]>p[b+1]){temp=a;a=b;b=temp}
        if(p[b+1]>p[c+1]){temp=b;b=c;c=temp}
        if(p[a+1]>p[b+1]){temp=a;a=b;b=temp}
        const x0=p[a],y0=p[a+1],x1=p[b],y1=p[b+1],x2=p[c],y2=p[c+1]
        const top=Math.max(0,Math.ceil(y0)),bottom=Math.min(H-1,Math.floor(y2))
        if(top>bottom||Math.max(x0,x1,x2)<0||Math.min(x0,x1,x2)>W-1)return
        const dx1=x1-x0,dy1=y1-y0,dx2=x2-x0,dy2=y2-y0
        const area=dx1*dy2-dx2*dy1
        if(Math.abs(area)<1e-7)return
        const ab=dy1?dx1/dy1:0,ac=dx2/dy2,bc=y2!==y1?(x2-x1)/(y2-y1):0
        const clip=!near&&!deck&&k!==4&&k!==5
        const z=p[a+2],dz1=p[b+2]-z,dz2=p[c+2]-z
        const r0=rgb[a],g0=rgb[a+1],b0=rgb[a+2]
        const dr1=rgb[b]-r0,dg1=rgb[b+1]-g0,db1=rgb[b+2]-b0
        const dr2=rgb[c]-r0,dg2=rgb[c+1]-g0,db2=rgb[c+2]-b0
        const du=dy2/area,dv=-dy1/area
        for(let y=top;y<=bottom;y++){
          const py=y-y0,l=x0+py*ac,h=y<y1?x0+py*ab:x1+(y-y1)*bc
          const left=Math.max(0,Math.ceil(Math.min(l,h))),right=Math.min(W-1,Math.floor(Math.max(l,h)))
          if(left>right)continue
          let u=((left-x0)*dy2-py*dx2)/area,v=(py*dx1-(left-x0)*dy1)/area
          for(let x=left,j=W*y+x;x<=right;x++,j++,u+=du,v+=dv){
            if(clip&&y>rail[x])continue
            const d=z+dz1*u+dz2*v
            if(d<=depth[j])continue
            depth[j]=d
            const idx=j*4,R=r0+dr1*u+dr2*v,G=g0+dg1*u+dg2*v,B=b0+db1*u+db2*v
            if(k===9){
              const border=Math.min(R,G,1-R,1-G)<.07
              const bright=Math.abs(R*12%1-.5)+Math.abs(G*8%1-.5)>.60
              pixels[idx]=(border?225:bright?88:54)*B
              pixels[idx+1]=(border?204:bright?106:71)*B
              pixels[idx+2]=(border?169:bright?126:91)*B
            }else{
              pixels[idx]=R
              pixels[idx+1]=G
              pixels[idx+2]=B
            }
            pixels[idx+3]=255
          }
        }
      }
      return function draw(frame){
        project(frame)
        for(let i=0;i<end;i+=3){
          const a=faces[i]
          triangle(a,faces[i+1],faces[i+2],kind[a/3])
        }
      }
    }
    return {clear,attach,finish}
  }
  return {create}
})()
if(typeof module!=='undefined')module.exports=PokerSoftware
