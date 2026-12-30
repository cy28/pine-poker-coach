'use strict'
// 0 为荷官，其余按牌桌座位编号。各头模使用同一张原桌的可见面纹理。
// 原图坐标下依次为包围框、耳间转轴、朝向正弦、颅骨中心和三轴半径、
// 鼻尖、唇角、眼窝以及手指接触点。下颌和颈部的连接位置单独标定。
const PokerSkull=(()=>{
  const models=[
    [[592,36,152,204],[667,150],.035,[667,136,46,66,54],[670,175],[657,184,680,184],
      [[652,154,8,3,.08,.1],[684,154,8,3,-.08,-.1]],[669,196]],
    [[0,30,304,502],[75,301],.94,[104,259,155,193,139],[252,346],[201,391,227,391],
      [[210,287,12,5,-.20,.25]],[198,437]],
    [[238,45,250,254],[340,182],.57,[362,165,76,82,65],[401,201],[382,215,406,216],
      [[382,176,10,3,.12,.20],[415,177,6,2.8,-.17,-.09]],[400,239]],
    [[912,35,182,222],[1005,151],-.1,[1004,142,48,69,56],[998,170],[985,186,1010,188],
      [[983,150,8,3,.08,.05],[1017,152,8,3,.08,-.07]],[995,199]],
    [[1185,48,250,267],[1345,191],-.64,[1315,174,79,88,75],[1272,217],[1274,235,1301,232],
      [[1260,194,7,2.7,.06,-.02],[1292,192,8,3,-.14,-.12]],[1255,195]],
    [[1388,52,284,495],[1596,325],-.95,[1581,278,151,193,143],[1445,358],[1459,400,1481,405],
      [[1477,308,13,6,-.24,-.19]],[1543,398]]
  ]
  // 下巴最低点、颈侧起点、颈部过渡长度、颌骨半宽、视线转头幅度。
  const joints=[[201,185,37,31,.071],[462,397,69,138,.065],[243,222,55,57,.101],
    [214,196,42,36,.111],[264,222,50,61,.102],[466,425,80,145,.063]]
  const ease=x=>x<=0?0:x>=1?1:x*x*(3-2*x)
  function bind(id){
    const [[left,top,w,h],[px,py],side,[sx,sy,rx,ry,rz],[nx,ny],[lx,ly,hx,hy],eyes]=models[id]
    const [chin,throat,blend,jaw,maxTurn]=joints[id]
    const near=id===1||id===5,scale=ry/82
    const front=Math.sqrt(1-side*side)
    const mid=(lx+hx)/2,span=hx-lx
    function vertex(x,y){
      const u=x-left,v=y-top
      const xRad=(x-sx)/rx,yRad=(y-sy)/ry
      const bump=(cx,cy,a,b)=>Math.exp(-(((x-cx)/a)**2+((y-cy)/b)**2))
      const bridge=bump(nx,ny-7*scale,15*scale,28*scale)
      const l=bump(lx,ly,span*.36,10*scale),r=bump(hx,hy,span*.36,10*scale)
      const purse=bump(mid,(ly+hy)*.5,span*.55,8*scale)
      let brow=0,cheek=0,orbit=0
      for(const [ex,ey,ew] of eyes){
        brow+=bump(ex,ey-10*scale,ew*1.72,8*scale)
        cheek+=bump(ex,ey+15*scale,ew*2,14*scale)
        orbit+=bump(ex,ey,ew*1.3,9*scale)
      }
      // 颧弓、鼻梁和眼窝在绑定时建好，转动时整块面骨共用同一旋转矩阵。
      // 椭球边缘用连续的抛物面过渡，避免轮廓在转向时突然折回。
      // 眼鼻和上颌共用一块较浅的面。小角度转向时保留鼻尖的视差，
      // 不把眼眶压向鼻梁。镜框本身不随眉肌上下拉动。
      const lens=id===4?ease((44-Math.abs(x-1275))/13)*ease((23-Math.abs(y-195))/9):0
      brow*=1-lens
      const depth=.86-.105*xRad*xRad-.082*yRad*yRad+
        (.016*bridge+.009*cheek-.005*orbit)*(1-lens)
      const z=rz*depth*(near?.76:1)
      const underChin=ease((Math.abs(x-mid)/jaw-.58)/.70)
      const start=chin+(throat-chin)*underChin
      const neck=1-ease((y-start)/blend)
      // 近座后脑延伸出屏幕，缓冲区只放在发际和衣领，双眼到下巴共用全权重。
      const edgeX=Math.min(u/(id===1?78:near?37:30),(w-1-u)/(id===5?82:near?50:30))
      // 下颌到衣领只做一次过渡，避免和图格底端重复衰减，把下巴压扁。
      const edgeY=v/(near?76:38)
      const weight=neck*ease(edgeX)*ease(edgeY)
      return {u,v,x:u,y:v,dx:x-px,dy:y-py,z,weight,brow,cheek,l,r,purse}
    }
    function pose(f){
      // 转头、观察、出声可同时发生。合成后只约束一次，不逐个五官截断。
      const {dx:slide=0,dy:rise=0}=f.anchor||{}
      const yaw=maxTurn*Math.tanh(f.yaw*(near?.385:.49)/maxTurn)
      const nod=.102*Math.tanh(f.pitch*.53/.102)
      // 侧脸低头主要绕耳前转动。歪头只占很小的余量，不能随左右注视叠加。
      const roll=nod*side*(near?.78:.62)+.018*Math.tanh(f.roll*.31/.018)
      const pitch=nod*front
      const cp=Math.cos(pitch),sp=Math.sin(pitch),cr=Math.cos(roll),sr=Math.sin(roll)
      const ca=Math.cos(yaw),sa=Math.sin(yaw)
      const smile=Math.min(1,f.smile),brows=Math.tanh(f.brow)*scale*(id===4?.54:.92)
      const spread=span*(.024*smile-.007*f.press)
      const lift=span*.044*smile
      return function project(node){
        const {dx,dy,z,weight,l,r,brow,cheek,purse}=node
        let x=dx+spread*(r-l)
        let y=dy-brow*brows-lift*(l+r+.41*cheek)+f.press*purse*(ny-dy-py)*.014
        let depth=z
        if(node.lip){
          x+=node.mx||0;y+=node.my||0;depth+=node.mz||0
        }
        const yy=y*cp+depth*sp,zz=depth*cp-y*sp,xx=x*ca+zz*sa
        node.x=node.u+weight*(xx*cr-yy*sr-dx+slide)
        node.y=node.v+weight*(xx*sr+yy*cr-dy+rise)
      }
    }
    function surface(mouth){
      const step=ry>160?7:4
      // 唇缝两侧加密网格，同一排先作上唇下沿，再作下唇上沿。
      function axis(origin,length,start,end){
        const last=origin+length-1,set=new Set([last])
        for(let n=origin;n<last;n+=step)set.add(n)
        for(let n=start;n<=end;n+=2)set.add(n)
        return [...set].sort((a,b)=>a-b)
      }
      const xs=axis(left,w,mouth.lo-6,mouth.hi+6)
      const ys=axis(top,h,mouth.row-10,mouth.row+10)
      const split=ys.indexOf(mouth.row)
      ys.splice(split,0,mouth.row)
      const vertices=[],triangles=[],edges=[]
      for(let j=0;j<ys.length;j++)for(let i=0;i<xs.length;i++){
        const a=vertex(xs[i],mouth.seam(xs[i],ys[j]))
        mouth.bind(a,j>split)
        vertices.push(a)
        if(j===split||j===split+1){
          if(xs[i]>=mouth.lo-6&&xs[i]<=mouth.hi+6)edges.push(mouth.edge(a,j>split))
          if(j===split+1)continue
        }
        if(i&&j){
          const n=vertices.length-1,b=vertices[n-1],c=vertices[n-xs.length],d=vertices[n-xs.length-1]
          if(a.weight||b.weight||c.weight||d.weight)triangles.push(a,b,c,b,c,d)
        }
      }
      return {vertices,triangles,edges}
    }
    return {vertex,pose,surface}
  }
  return {models,bind}
})()
if(typeof module!=='undefined')module.exports=PokerSkull
