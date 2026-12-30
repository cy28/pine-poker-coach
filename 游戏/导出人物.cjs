'use strict'
// node 游戏/导出人物.cjs "目标目录"。与牌桌共用坐姿、蒙皮与动作采样，输出独立的 glTF 2.0 二进制文件。
const fs=require('node:fs')
const path=require('node:path')
const os=require('node:os')

const names=['荷官','James','Sophia','Ethan','Daniel','Isabella']
const clips=[['look','转头',3.6],['talk','说话',2.8],['reach','伸手',2.2]]
const vertexBuffer=34962,indexBuffer=34963
const componentType=new Map([[Uint8Array,5121],[Uint16Array,5123],[Uint32Array,5125],[Float32Array,5126]])
const size={SCALAR:1,VEC3:3,VEC4:4,MAT4:16}
const linear=Float32Array.from({length:256},(_,i)=>{
  const s=i/255
  return s<=.04045?s/12.92:((s+.055)/1.055)**2.4
})

// 访问器各占一个连续分区。顶点、时间和矩阵均从四字节边界开始。
function archive(){
  const doc={asset:{version:'2.0',generator:'六人桌 · 人物导出'},scene:0,
    buffers:[{byteLength:0}],bufferViews:[],accessors:[]}
  const chunks=[]
  function append(bytes,target){
    const view={buffer:0,byteOffset:doc.buffers[0].byteLength,byteLength:bytes.length,target}
    const pad=(-bytes.length)&3
    chunks.push(bytes,Buffer.alloc(pad))
    doc.buffers[0].byteLength+=bytes.length+pad
    return doc.bufferViews.push(view)-1
  }
  function accessor(array,type,target,bounds=false){
    const count=array.length/size[type],component=componentType.get(array.constructor)
    if(!component||!Number.isInteger(count)||count<1)throw Error('无效的模型属性 '+type)
    if(component===5126&&!array.every(Number.isFinite))throw Error('属性含非有限值 '+type)
    let bytes=Buffer.from(array.buffer,array.byteOffset,array.byteLength)
    if(os.endianness()==='BE'&&array.BYTES_PER_ELEMENT>1)
      bytes=array.BYTES_PER_ELEMENT===2?Buffer.from(bytes).swap16():Buffer.from(bytes).swap32()
    const entry={bufferView:append(bytes,target),componentType:component,count,type}
    if(bounds){
      const min=Array.from(array.slice(0,size[type])),max=min.slice()
      for(let i=size[type];i<array.length;i++){
        const k=i%size[type]
        min[k]=Math.min(min[k],array[i])
        max[k]=Math.max(max[k],array[i])
      }
      Object.assign(entry,{min,max})
    }
    return doc.accessors.push(entry)-1
  }
  function finish(){
    const json=Buffer.from(JSON.stringify(doc),'utf8'),padding=Buffer.alloc((-json.length)&3,32)
    const header=Buffer.alloc(20),bin=Buffer.alloc(8)
    header.write('glTF')
    header.writeUInt32LE(2,4)
    header.writeUInt32LE(28+json.length+padding.length+doc.buffers[0].byteLength,8)
    header.writeUInt32LE(json.length+padding.length,12)
    header.write('JSON',16)
    bin.writeUInt32LE(doc.buffers[0].byteLength,0)
    bin.write('BIN\0',4)
    return Buffer.concat([header,json,padding,bin,...chunks])
  }
  return {doc,accessor,finish}
}

function encode(id,rig=require('./figure.js')){
  const name=names[id],model=rig.build(id)
  const {bones,positions,normals,colors,indices,joints,weights}=model
  const n=positions.length/3
  if(!name||!bones.length||bones.length>256||normals.length!==positions.length||colors.length!==positions.length||
    joints.length!==4*n||weights.length!==4*n||!indices.length||indices.length%3||indices.some(i=>i>=n)||joints.some(i=>i>=bones.length))
    throw Error('人物网格或关节索引无效')
  const {doc,accessor,finish}=archive()
  // glTF 采用米和线性颜色。坐标系与头模一致，保留原始绕序。
  const attributes={
    POSITION:accessor(Float32Array.from(positions,x=>x/100),'VEC3',vertexBuffer,true),
    NORMAL:accessor(normals,'VEC3',vertexBuffer),
    COLOR_0:accessor(Float32Array.from(colors,v=>linear[v]),'VEC3',vertexBuffer),
    JOINTS_0:accessor(joints,'VEC4',vertexBuffer),
    WEIGHTS_0:accessor(weights,'VEC4',vertexBuffer)
  }
  // 五官、发型和衣饰已由独立曲面组成，直接保留牌桌模型的顶点色与面片绕序。
  // 白色基底不再给肤色染色，第三方查看器可按自身光照显示曲面。
  doc.materials=[{name:'卡通人物',doubleSided:true,
    pbrMetallicRoughness:{baseColorFactor:[1,1,1,1],metallicFactor:0,roughnessFactor:.72}}]
  // glTF 将 0xffff 保留为重启索引，存在该顶点时改用 32 位。
  const faces=accessor(n<=65535?Uint16Array.from(indices):indices,'SCALAR',indexBuffer)
  doc.meshes=[{name,primitives:[{attributes,indices:faces,material:0}]}]
  // 骨架与带蒙皮的网格同为场景根节点。节点存相对父级的平移，逆绑定矩阵存绝对平移的逆。
  const root=bones.findIndex(b=>b.parent===-1)
  if(root<0||bones.filter(b=>b.parent===-1).length!==1)throw Error('骨架需要唯一根节点')
  const inverse=new Float32Array(bones.length*16)
  doc.nodes=bones.map(({name,parent,point},i)=>{
    const [x,y,z]=point
    inverse.set([1,0,0,0,0,1,0,0,0,0,1,0,-x/100,-y/100,-z/100,1],16*i)
    return {name,translation:Array.from(point,(v,j)=>(v-(parent===-1?0:bones[parent].point[j]))/100)}
  })
  bones.forEach(({parent},i)=>{
    if(parent!==-1)(doc.nodes[parent].children??=[]).push(i)
  })
  doc.skins=[{name,skeleton:root,joints:bones.map((_,i)=>i),inverseBindMatrices:accessor(inverse,'MAT4')}]
  doc.scenes=[{name,nodes:[root,doc.nodes.push({name,mesh:0,skin:0})-1]}]
  doc.animations=clips.map(([kind,title,seconds])=>{
    const steps=Math.round(seconds*30),channels=[],samplers=[]
    const frames=Array.from({length:steps+1},(_,k)=>rig.pose(model,rig.demo(id,kind,k/steps)).local)
    const input=accessor(Float32Array.from(frames,(_,i)=>i/30),'SCALAR',undefined,true)
    for(let node=0;node<bones.length;node++){
      for(const key of ['rotation','translation']){
        const turn=key==='rotation',basis=turn?[0,0,0,1]:doc.nodes[node].translation
        const width=basis.length,series=new Float32Array(width*frames.length)
        let active=false
        frames.forEach((frame,k)=>{
          const value=frame[node][key]
          let scale=turn?1/Math.hypot(...value):.01
          // q 与 -q 表示同一旋转。使相邻采样点在同一半球，避免插值绕远路。
          if(turn&&k&&value.reduce((s,v,j)=>s+v*series[(k-1)*width+j],0)<0)scale=-scale
          for(let j=0;j<width;j++){
            const v=value[j]*scale
            if(!Number.isFinite(v))throw Error('动作数据无效 '+kind+' '+bones[node].name)
            if(Math.abs(v-basis[j])>1e-7)active=true
            series[k*width+j]=v
          }
        })
        if(!active)continue
        const output=accessor(series,turn?'VEC4':'VEC3')
        const sampler=samplers.push({input,output,interpolation:'LINEAR'})-1
        channels.push({sampler,target:{node,path:key}})
      }
    }
    if(!channels.length)throw Error('动作缺少关键帧 '+title)
    return {name:title,samplers,channels}
  })
  return finish()
}

function exportAll(destination){
  const files=names.map((name,id)=>path.resolve(destination,'0'+(id+1)+'-'+name+'.glb'))
  if(files.some(file=>fs.existsSync(file)))throw Error('同名模型已存在，请换一个目标目录。')
  fs.mkdirSync(destination,{recursive:true})
  files.forEach((file,id)=>fs.writeFileSync(file,encode(id),{flag:'wx'}))
  return files
}
if(require.main===module){
  try{
    if(process.argv.length!==3||!process.argv[2])throw Error('用法 node 游戏/导出人物.cjs "目标目录"')
    console.log(exportAll(process.argv[2]).join('\n'))
  }catch(err){
    console.error('未能导出人物。'+err.message)
    process.exitCode=1
  }
}
module.exports={encode,exportAll}
