'use strict'
// 各席从左到右的唇缝坐标、最大开口、上下唇交界曲线。两侧近座能看见唇尖的侧面。
const PokerMouth=(()=>{
  const profiles=[
    [657,680,184,4.6,[0,0,0,0,0]],
    [201,227,392,12,[.5,.4,.5,.4,-.2]],
    [382,406,216,5.6,[-1.6,-1,-.3,.2,-.8]],
    [984,1012,186,6.3,[-.7,-.4,.5,.1,.1]],
    [1273,1300,234,5.9,[.2,.7,.2,-.9,-2.3]],
    [1457,1482,404,12,[-1.6,-.8,-.4,-.2,-.5]]
  ]
  const clamp=t=>Math.min(1,Math.max(0,t))
  const ease=t=>{t=clamp(t);return t*t*(3-2*t)}
  const width=65,height=25
  function rig(id,model){
    const [[left,top],[px],side,[,,,,depth]]=model
    const [lo,hi,row,size,curve]=profiles[id],span=hi-lo
    const front=Math.sqrt(1-side*side)
    const profile=id===1||id===5,center=(lo+hi)/2
    const forward=side*(center-px)+front*depth
    const texture=new Uint8ClampedArray(width*height*4)
    const surface=new Uint32Array(texture.buffer)
    function seam(x,y){
      const u=clamp((x-lo)/span)*4,j=Math.min(3,Math.floor(u))
      const offset=curve[j]+(curve[j+1]-curve[j])*(u-j)
      return y+offset*ease((size*1.5-Math.abs(y-row))/size)*ease(1-Math.abs(x-center)/span+.5)
    }
    // 上下唇使用两排接合的顶点。张嘴时沿唇缝分离，口腔会出现在两排顶点之间。
    function bind(node,lower){
      const x=node.u+left,y=node.v+top,h=y-seam(x,row)
      const t=(x-lo)/span,s=t*2-1
      // 侧面从可见的嘴角量至唇尖。嘴角和唇线以外的两排点始终重合，
      // 侧脸的最大开口靠近唇尖，不能把旁边的胡须或背景当作嘴唇拉开。
      const tip=id===1?t:1-t
      const opening=profile?ease(tip/.58)*ease((1-tip)/.26):Math.max(0,1-s*s)**.93
      const radius=h>0?2.02:1.68
      const around=ease((1.93-Math.abs(s))/1.06)*ease((radius-Math.abs(h)/size)/(radius-.21))
      // 唇红的动作在下巴真正转动前起步。让两者在较宽的颏部区域渐变，
      // 鼻底不参与转动，下颌下缘也不会突然被钉在衣领上。
      const hinge=ease(h/(size*2.74))*ease((size*7.5-h)/(size*4.15))
      const jaw=hinge*ease((span*2-Math.abs(x-center))/(span*1.36))
      if(!around&&!jaw)return
      node.lip={s,lower,around,opening,jaw,tip}
    }
    function move(node,m){
      const {s,lower,around,opening,jaw,tip}=node.lip
      // 下颌绕耳前关节转动，唇角、上齿和上颌不随下巴一起下降。
      const reach=node.dx*side+node.z*front
      const retreat=(m.cos-1)*reach-m.sin*node.dy
      const drop=m.sin*reach+(m.cos-1)*node.dy
      const weight=jaw*(1-.48*around*opening)
      // /b/ 和 /m/ 的双唇接触优先于相邻元音。即使下巴仍在移动，
      // 也要让唇线两侧共享位置。/f/、/v/ 下唇后收，不能穿过上齿。
      const contact=ease((m.seal-.14)/.58)
      const gap=Math.max(0,m.open*.77+m.teeth*.044-m.bite*.067)*(1-contact)
      const aperture=opening*size*gap
      const lift=(lower?.8:-.2)*aperture+size*(m.seal*.022-m.teeth*.03*opening)
      const tuck=lower?Math.min(aperture*.72,opening*size*(m.bite*.135+m.open*.057)):0
      // 侧面圆唇时唇尖稍前伸，嘴角只做小幅收放。横展不应把脸颊一起拖动。
      const purse=m.round*size*(profile?.17*ease(tip/.8):.21*(1-.47*clamp(s*s)))
      const spread=(m.wide*.036-m.round*.041)*span*s*(profile?.54:1)
      const push=retreat*weight+around*(purse-tuck)
      node.mx=push*side+around*spread
      node.my=drop*weight+around*(lift-size*m.wide*.039*Math.min(1,s*s))
      node.mz=push*front
    }
    // 牙弓和舌尖藏在唇缘之后，光照向两侧、口腔深处变暗。只绘制实际露出的面积。
    function interior(m){
      const visible=clamp(m.teeth*.72+m.bite*.44)
      for(let i=0;i<width;i++){
        const t=i/(width-1),sideT=id===1?t:1-t
        const arc=profile?(sideT-.59)*3.28:(t-.5-side*.055)*2.22
        const shade=Math.max(.1,1-arc*arc*.91)
        const tooth=visible*(1-arc*arc*.55)
        const enamel=shade*(.95+.05*Math.cos(arc*20))
        for(let j=0;j<height;j++){
          const v=j/(height-1),k=(j*width+i)*4
          const alpha=profile?ease((.93-sideT-.083*v)*5.4):1
          const teeth=ease((tooth-v+.04)*5.4)*(.48+.52*ease(v*6))*ease((1-Math.abs(arc))*4)*enamel
          const tongue=ease((v-.75+m.tongue*.47-arc*arc*.27)*5)*(1-v*.46)*shade
          texture[k]=19+12*shade+teeth*115+tongue*87
          texture[k+1]=6+6*shade+teeth*103+tongue*39
          texture[k+2]=7+4*shade+teeth*84+tongue*35
          texture[k+3]=alpha*255
        }
      }
    }
    function update(m){
      const angle=size*.66*m.jaw/forward
      m.cos=Math.cos(angle);m.sin=Math.sin(angle)
      interior(m)
    }
    // 口腔纹理坐标和头部共用同一组投影点，转头、眨眼、扶镜时不会滑离嘴角。
    function edge(point,lower){
      return {point,u:clamp((point.u+left-lo)/span)*(width-1.01),v:lower?height-1.01:0,x:0,y:0}
    }
    return {lo,hi,row,seam,bind,move,update,edge,surface,width}
  }
  return {rig}
})()
if(typeof module!=='undefined')module.exports=PokerMouth
