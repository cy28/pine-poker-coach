'use strict'
// 六个局部头模共用一台正交相机，单位为原桌面像素。软件投影兼容离线 WebKit。
const PokerHead=(()=>{
  const {models}=PokerSkull
  const clamp=v=>Math.min(1,Math.max(0,v))
  const ease=v=>{const t=clamp(v);return t*t*(3-2*t)}
  // 独立的头部轮廓。转动后露出的少量背景，在初始化时从轮廓外向内延展。
  // 灯罩、桌沿及邻座保留在静止层，眼镜与耳饰随头部转动。
  const outline=[
    'M621 141 Q623 103 641 93 Q640 69 666 69 Q689 69 693 92 Q713 106 710 153 L704 163 Q699 180 689 190 Q671 211 651 194 Q629 176 621 141Z',
    'M-1 113 Q37 59 102 80 Q151 85 191 101 C247 118 257 158 233 198 Q243 220 244 245 Q256 267 239 287 Q240 303 260 337 Q272 366 237 360 Q241 381 225 392 L222 414 C218 427 228 447 209 458 Q199 470 114 446 L92 492 -1 390Z',
    'M278 191 Q275 161 300 125 Q325 75 382 91 Q441 95 445 188 Q442 223 404 234 Q393 246 377 235 L341 216 319 226 Q282 225 278 191Z',
    'M965 132 Q958 76 1004 76 Q1049 76 1045 133 Q1055 126 1046 159 L1038 165 Q1036 190 1014 208 Q992 222 974 192 L968 173 Q950 131 965 132Z',
    'M1254 186 Q1240 185 1230 169 Q1226 120 1284 100 Q1363 66 1392 140 Q1402 179 1381 218 L1367 210 Q1321 265 1288 261 Q1275 260 1274 237 L1269 222 Q1261 222 1264 213 Q1242 216 1242 193Z',
    'M1674 99 Q1595 87 1540 132 Q1470 165 1457 206 L1470 216 Q1454 239 1455 275 L1451 283 1463 305 1453 302 1462 313 Q1432 348 1432 360 Q1430 372 1455 376 L1455 400 1462 422 Q1470 428 1468 446 Q1468 467 1499 464 L1556 454 1614 510 1674 507Z'
  ]
  function separate(id,ctx,base,left,top,w,h){
    const shape=new Path2D(outline[id])
    ctx.save()
    ctx.clearRect(0,0,w,h)
    ctx.translate(-left,-top)
    ctx.lineJoin='round'
    ctx.strokeStyle='rgba(0,0,0,.26)'
    for(const width of [5,3,1]){
      ctx.lineWidth=width
      ctx.stroke(shape)
    }
    ctx.fill(shape)
    ctx.restore()
    const mask=ctx.getImageData(0,0,w,h).data
    const under=base.slice(),pending=new Uint8Array(w*h),queue=new Int32Array(w*h)
    let end=0
    for(let i=0;i<w*h;i++){
      pending[i]=mask[i*4+3]?1:0
      if(!pending[i])queue[end++]=i
    }
    const delta=[1,-1,w,-w]
    for(let j=0;j<end;j++){
      const i=queue[j]
      for(const off of delta){
        const n=i+off
        if(!pending[n]||Math.abs(i%w-n%w)>1)continue
        pending[n]=0
        queue[end++]=n
        const a=4*i,b=4*n
        under[b]=under[a];under[b+1]=under[a+1];under[b+2]=under[a+2]
      }
    }
    // 延展区只在头部转开时露出，平滑相邻采样的亮度差，保留外部场景的细节。
    const copy=under.slice()
    for(let pass=0;pass<4;pass++){
      const step=pass%2?w:1
      for(let i=3*w;i<w*(h-3);i++){
        if(!mask[4*i+3]||i%w<3||i%w>=w-3)continue
        for(let k=4*i;k<4*i+3;k++){
          copy[k]=(under[k]+under[k+4*step]+under[k-4*step]+under[k+8*step]+under[k-8*step]+
            under[k+12*step]+under[k-12*step])/7
        }
      }
      under.set(copy)
    }
    for(let i=0;i<w*h;i++)base[i*4+3]=mask[i*4+3]
    return new Uint32Array(under.buffer)
  }
  // 眼球由上下眼睑裁切。虹膜与眼睑分别运动，垂眸和眨眼时上睑沿眼球滑下。
  function gaze(pixels,rest,shut,w,eye,f){
    const [cx,cy,rx,ry,slope,iris]=eye
    // 保留原画的睫毛和眼睑阴影。只在闭眼时完全盖住原来的瞳孔。
    const amount=clamp(Math.max(.78*Math.abs(f.eyeY),.79*Math.abs(f.eyeX),.32*f.smile,f.blink))
    if(!amount)return
    const lid=clamp(f.blink),up=Math.max(-1,Math.min(1,f.eyeY))
    const open=(1-lid)*(.6-.19*up-.12*f.smile)
    const gx=iris+.31*Math.max(-1,Math.min(1,f.eyeX)),gy=.26*up
    for(let y=cy-Math.ceil(ry*2.8);y<=cy+ry*3;y++)for(let x=cx-rx-3;x<=cx+rx+3;x++){
      const u=(x-cx)/rx,v=(y-cy-slope*(x-cx))/ry
      const curve=Math.max(0,1-u*u)
      const low=(.55-.1*lid-.07*f.smile)*curve+.33*gy,top=low-1.55*open*curve
      const area=ease((1.21-Math.abs(u))*4)*ease((1.86-Math.abs(v))*1.6)
      if(!area)continue
      const line=ease((.34-Math.abs(v-top))*ry*.76)*ease((1.14-Math.abs(u))*6)
      const white=ease((Math.min(v-top,low-v)+.14)*ry)*ease(open*4)
      const r=Math.hypot((u-gx)*rx/ry,v-gy)
      const pupil=ease((1.30-r)*ry)
      // 远座眼睑只有几个像素，让灯光的高光平滑跨过相邻采样点。
      const shine=ease(((ry<4?.34:.23)-Math.hypot((u-gx)*rx/ry+.25,v-gy+.21))*ry)
      const sclera=(1-.37*Math.abs(u))*(.64+.36*ease(v-top))
      const i=4*(y*w+x)
      for(let k=0;k<3;k++){
        const eyeWhite=(88-13*k)*sclera
        const brown=12-3*k+shine*73+ease(r-.39)*(20-6*k)
        const inside=eyeWhite+(brown-eyeWhite)*pupil
        const skin=shut[i+k]
        const color=skin+(inside-skin)*white
        pixels[i+k]=rest[i+k]+amount*area*(color+(18-k*5-color)*line-rest[i+k])
      }
    }
  }

  // 栅格化投影后三角形，沿扫描线递增纹理坐标。相邻三角形共用边，不留缝。
  function triangle(a,b,c,w,texture,out,under,stride=w,rows=Infinity){
    if(a.y>b.y){const t=a;a=b;b=t}
    if(b.y>c.y){const t=b;b=c;c=t}
    if(a.y>b.y){const t=a;a=b;b=t}
    const by=b.y-a.y,cy=c.y-a.y,bx=b.x-a.x,cx=c.x-a.x
    const det=bx*cy-by*cx
    if(Math.abs(det)<.0001)return
    const du=((b.u-a.u)*cy-(c.u-a.u)*by)/det
    const dv=((b.v-a.v)*cy-(c.v-a.v)*by)/det
    for(let y=Math.max(0,Math.ceil(a.y));y<c.y&&y<rows;y++){
      const t=(y-a.y)/cy,s=a.x+cx*t
      const e=y<b.y?a.x+bx*(y-a.y)/by:b.x+(cx-bx)*(y-b.y)/(cy-by)
      const x=Math.max(0,Math.ceil(Math.min(s,e))),end=Math.min(w,Math.max(s,e))
      let u=a.u+t*(c.u-a.u)+(x-s)*du,v=a.v+t*(c.v-a.v)+(x-s)*dv
      for(let i=y*w+x,last=y*w+Math.ceil(end);i<last;i++,u+=du,v+=dv){
        const ix=u|0,iy=v|0,p=iy*stride+ix
        const a=texture[p],b=texture[p+1],c=texture[p+stride],d=texture[p+stride+1]
        if(!((a|b|c|d)>>>24)){out[i]=under[i];continue}
        // 8 位定点双线性取样，同时处理红、蓝通道。
        const tx=(u-ix)*256|0,ty=(v-iy)*256|0,rb=0xff00ff
        const r1=(((a&rb)*(256-tx)+(b&rb)*tx)>>>8)&rb
        const r2=(((c&rb)*(256-tx)+(d&rb)*tx)>>>8)&rb
        const g1=(a&65280)*(256-tx)+(b&65280)*tx
        const g2=(c&65280)*(256-tx)+(d&65280)*tx
        const col=(((r1*(256-ty)+r2*ty)>>>8)&rb)|(((g1*(256-ty)+g2*ty)>>>16)&65280)
        if((a&b&c&d)>>>24===255)out[i]=0xff000000|col
        else{
          const top=(a>>>24)*(256-tx)+(b>>>24)*tx,bottom=(c>>>24)*(256-tx)+(d>>>24)*tx
          const alpha=(top*(256-ty)+bottom*ty)>>>16,bg=under[i]
          out[i]=0xff000000|((((col&rb)*alpha+(bg&rb)*(256-alpha))>>>8)&rb)|
            ((((col&65280)*alpha+(bg&65280)*(256-alpha))>>>8)&65280)
        }
      }
    }
  }

  // 远座的唇高只有数个像素。仅对唇周一小块做 4 × 4 子像素采样，避免上齿随像素跳闪。
  function mouthDetail(mouth,triangles,edges,w,texture,out,under){
    const local=[],points=new Map()
    const hi=new Uint32Array(4*80*4*48),bg=new Uint32Array(hi.length)
    function point(v){
      if(!points.has(v))points.set(v,{point:v.point||v,u:v.u,v:v.v,x:0,y:0})
      return points.get(v)
    }
    const lips=edges.map(point),n=lips.length/2
    for(let i=0;i<triangles.length;i+=3){
      const a=triangles[i],b=triangles[i+1],c=triangles[i+2]
      if(a.lip||b.lip||c.lip)local.push(point(a),point(b),point(c))
    }
    return ()=>{
      const x0=Math.floor(Math.min(...edges.map(v=>v.point.x)))-1
      const y0=Math.floor(Math.min(...edges.map(v=>v.point.y)))-1
      const cols=2+Math.ceil(Math.max(...edges.map(v=>v.point.x)))-x0
      const rows=2+Math.ceil(Math.max(...edges.map(v=>v.point.y)))-y0
      const stride=cols*4
      for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
        const p=(y0+j)*w+x0+i
        for(let k=0;k<4;k++){
          const base=(4*j+k)*stride+i*4
          bg.fill(under[p],base,base+4)
          hi.fill(out[p],base,base+4)
        }
      }
      for(const v of points.values()){
        v.x=(v.point.x-x0)*4+1.5
        v.y=(v.point.y-y0)*4+1.5
      }
      for(let i=0;i<local.length;i+=3)triangle(local[i],local[i+1],local[i+2],stride,texture,hi,bg,w,rows*4)
      for(let i=1;i<n;i++){
        triangle(lips[i-1],lips[i],lips[i+n-1],stride,mouth.surface,hi,bg,mouth.width,rows*4)
        triangle(lips[i],lips[i+n-1],lips[i+n],stride,mouth.surface,hi,bg,mouth.width,rows*4)
      }
      for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
        let rb=0,g=0
        for(let y=j*4;y<j*4+4;y++)for(let x=i*4;x<i*4+4;x++){
          const color=hi[y*stride+x]
          rb+=color&0xff00ff;g+=color&65280
        }
        out[(y0+j)*w+x0+i]=0xff000000|((rb>>>4)&0xff00ff)|((g>>>4)&65280)
      }
    }
  }

  function rig(id,ctx,{base,blink}){
    const [[left,top,w,h],,,,,,eyes,contact]=models[id]
    function crop(image){
      ctx.drawImage(image,left,top,w,h,0,0,w,h)
      return ctx.getImageData(0,0,w,h)
    }
    const shut=crop(blink).data,frame=crop(base),rest=frame.data
    const pixels=rest.slice(),texture=new Uint32Array(pixels.buffer),out=new Uint32Array(rest.buffer)
    const sockets=eyes.map(([x,y,...r])=>[x-left,y-top,...r])
    const neutral=rest.slice(),under=separate(id,ctx,neutral,left,top,w,h)
    const original=out.slice()
    for(let i=0;i<out.length;i++){
      // 未占用的像素保持透明，不用旧背景盖住邻座或正在伸过来的手臂。
      if(!neutral[i*4+3]){original[i]=0;under[i]&=0xffffff}
    }
    const {vertex,pose,surface}=PokerSkull.bind(id)
    const mouth=PokerMouth.rig(id,models[id]),touch=vertex(...contact)
    const {vertices,triangles,edges}=surface(mouth)
    const detail=mouthDetail(mouth,triangles,edges,w,texture,out,under)
    function draw(f,m){
      if(m)mouth.update(m)
      const project=pose(f)
      for(const p of vertices){
        if(!p.weight)continue
        if(p.lip){
          if(m)mouth.move(p,m)
          else p.mx=p.my=p.mz=0
        }
        project(p)
      }
      project(touch)
      out.set(original)
      pixels.set(neutral)
      for(const eye of sockets)gaze(pixels,neutral,shut,w,eye,f)
      for(let i=0;i<triangles.length;i+=3)triangle(triangles[i],triangles[i+1],triangles[i+2],w,texture,out,under)
      if(m&&(m.open||m.teeth||m.bite))detail()
      ctx.putImageData(frame,0,0)
      return [touch.x-touch.u,touch.y-touch.v]
    }
    // 空闲时只更新眼睑这一小块，错开五个人原本的眨眼节奏。
    function idleEyes(canvas,[l,t,r,b]){
      const g=canvas.getContext('2d'),sw=r-l,sh=b-t
      const region=data=>{
        const tile=new Uint8ClampedArray(sw*sh*4)
        for(let row=0;row<sh;row++){
          const i=((row+t-top)*w+l-left)*4
          tile.set(data.subarray(i,i+sw*4),row*sw*4)
        }
        return tile
      }
      const eyeBase=region(neutral),lid=region(shut),frame=g.createImageData(sw,sh)
      const local=eyes.map(([x,y,...opt])=>[x-l,y-t,...opt])
      for(let i=3;i<eyeBase.length;i+=4)eyeBase[i]=255
      return amount=>{
        frame.data.set(eyeBase)
        const f={eyeY:0,eyeX:0,smile:0,blink:amount}
        for(const eye of local)gaze(frame.data,eyeBase,lid,sw,eye,f)
        g.putImageData(frame,0,0)
      }
    }
    return {draw,idleEyes}
  }
  return {rig,box:id=>models[id][0]}
})()
