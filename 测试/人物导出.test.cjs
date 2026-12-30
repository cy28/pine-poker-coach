'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const os=require('node:os')
const path=require('node:path')
const {spawnSync}=require('node:child_process')
const {encode}=require('../游戏/导出人物.cjs')

function near(actual,expected){
  if(!(Math.abs(actual-expected)<1e-5))assert.fail(actual+' 不接近 '+expected)
}
// 以外部读取器的方式重新解析文件，检查字节对齐、数据边界和访问器。
function read(bytes){
  const uint=offset=>bytes.readUInt32LE(offset)
  assert.equal(uint(0),0x46546c67)
  assert.equal(uint(4),2)
  assert.equal(uint(8),bytes.length)
  assert.equal(uint(16),0x4e4f534a)
  const bin=20+uint(12)
  assert.equal(bin%4,0)
  assert.equal(uint(bin+4),0x004e4942)
  const doc=JSON.parse(bytes.toString('utf8',20,bin))
  assert.equal(doc.asset.version,'2.0')
  assert.deepEqual(doc.buffers,[{byteLength:uint(bin)}])
  assert.equal(bytes.length,bin+8+uint(bin))
  assert.equal(bytes.length%4,0)
  let end=0
  for(const view of doc.bufferViews){
    assert.equal(view.buffer,0)
    assert.equal(view.byteOffset%4,0)
    assert.ok(view.byteOffset>=end)
    end=view.byteOffset+view.byteLength
    assert.ok(end<=uint(bin))
  }
  const values=doc.accessors.map(a=>{
    const view=doc.bufferViews[a.bufferView]
    const width={SCALAR:1,VEC3:3,VEC4:4,MAT4:16}[a.type]
    const [stride,method]={5121:[1,'readUInt8'],5123:[2,'readUInt16LE'],5125:[4,'readUInt32LE'],5126:[4,'readFloatLE']}[a.componentType]
    assert.equal(a.count*width*stride,view.byteLength)
    const offset=bin+8+view.byteOffset
    const data=Array.from({length:width*a.count},(_,i)=>bytes[method](offset+i*stride))
    assert.ok(data.every(Number.isFinite))
    if(a.min)for(let j=0;j<width;j++){
      let lo=Infinity,hi=-Infinity
      for(let k=j;k<data.length;k+=width){lo=Math.min(lo,data[k]);hi=Math.max(hi,data[k])}
      assert.equal(lo,a.min[j])
      assert.equal(hi,a.max[j])
    }
    return data
  })
  return {doc,values}
}

function mockRig(){
  return {
    build:()=>({
      bones:[{name:'root',parent:-1,point:[10,20,-5]},{name:'neck',parent:0,point:[10,70,3]}],
      positions:new Float32Array([10,20,-5,30,20,-5,10,70,3]),
      normals:new Float32Array([0,0,1,0,0,1,0,0,1]),
      colors:new Uint8Array([255,128,0,0,0,0,255,255,255]),
      joints:new Uint8Array([0,0,0,0,0,1,0,0,1,0,0,0]),
      weights:new Float32Array([1,0,0,0,.6,.4,0,0,1,0,0,0]),
      indices:new Uint32Array([0,1,2])
    }),
    demo:(_,kind,t)=>t,
    pose:(_,t)=>{
      const sign=t>.4?-1:1
      return {local:[
        {translation:[10,20,-5],rotation:[0,0,0,1]},
        {translation:[10*t,50,8],rotation:[0,sign*Math.sin(t/2),0,sign*Math.cos(t/2)]}
      ]}
    }
  }
}

test('GLB 保留非零骨盆原点和混合权重，颜色转线性，跨符号四元数沿短弧连续采样',()=>{
  const {doc,values}=read(encode(0,mockRig()))
  assert.equal(doc.meshes[0].primitives.length,1)
  assert.equal(doc.images,undefined)
  assert.deepEqual(doc.nodes[0].translation,[.1,.2,-.05])
  assert.deepEqual(doc.nodes[1].translation,[0,.5,.08])
  near(values[doc.skins[0].inverseBindMatrices][29],-.7)
  const attr=doc.meshes[0].primitives[0].attributes
  near(values[attr.COLOR_0][1],.21586)
  near(values[attr.WEIGHTS_0][5],.4)
  for(const {channels,samplers} of doc.animations){
    assert.deepEqual(channels.map(c=>c.target.node),[1,1])
    for(const c of channels){
      const track=values[samplers[c.sampler].output]
      if(c.target.path==='translation')near(track.at(-3),.1)
      else{
        near(track.at(-3),Math.sin(.5))
        for(let i=3;i<track.length;i+=4)assert.ok(track[i]>0)
      }
    }
  }
})

function checkGeometry({doc,values},model){
  for(const resource of ['images','textures','samplers'])assert.equal(doc[resource],undefined)
  assert.equal(doc.bufferViews.length,doc.accessors.length)
  const {primitives}=doc.meshes[0]
  assert.equal(primitives.length,1)
  const {attributes:a,indices,material}=primitives[0]
  const surface=doc.materials[material].pbrMetallicRoughness
  assert.deepEqual(surface.baseColorFactor,[1,1,1,1])
  assert.equal(surface.baseColorTexture,undefined)
  assert.deepEqual(Object.keys(a).sort(),['COLOR_0','JOINTS_0','NORMAL','POSITION','WEIGHTS_0'])
  assert.equal(doc.accessors[a.COLOR_0].type,'VEC3')
  assert.equal(doc.accessors[a.COLOR_0].componentType,5126)
  // 比对所有点和三角形，包含 +Z 前方的五官以及被遮挡的背面和桌下几何。
  const verify=(index,src,convert=x=>x)=>{
    const data=values[index]
    assert.equal(data.length,src.length)
    for(let j=0;j<data.length;j++)if(data[j]!==Math.fround(convert(src[j])))
      assert.fail('属性 '+index+' 在分量 '+j+' 与原始模型不同')
  }
  verify(indices,model.indices)
  verify(a.POSITION,model.positions,v=>v*.01)
  verify(a.NORMAL,model.normals)
  verify(a.JOINTS_0,model.joints)
  verify(a.WEIGHTS_0,model.weights)
  verify(a.COLOR_0,model.colors,v=>v<=10?v/(255*12.92):Math.pow((v/255+.055)/1.055,2.4))
}

test('卡通模型直接保留不同部件的几何、颜色和绕序，正确转换 sRGB 暗部及亮部',()=>{
  const rig=mockRig(),model=rig.build()
  model.colors.set([0,10,11,128,191,255,5,35,64])
  model.kind=new Float32Array([0,0,0])
  model.indices.set([1,2,0])
  rig.build=()=>model
  const result=read(encode(0,rig))
  checkGeometry(result,model)
  const colors=result.values[result.doc.meshes[0].primitives[0].attributes.COLOR_0]
  near(colors[1],.00303527)
  near(colors[2],.00334654)
  near(colors[5],1)
  model.indices[0]=3
  assert.throws(()=>encode(0,rig),/索引无效/)
})

// 从 GLB 的父子层次和局部关键帧重建各关节的世界坐标，直接与游戏给出的厘米坐标比对。
function checkPose(doc,values,animation,id,kind,rig){
  const figure=require('../游戏/figure.js')
  const joints=doc.skins[0].joints
  const channels=animation.channels.map(c=>({...c.target,...animation.samplers[c.sampler]}))
  const last=doc.accessors[channels[0].input].count-1
  for(const fraction of [.24,.58,.79]){
    const k=Math.round(fraction*last)
    const live=figure.pose(rig,figure.demo(id,kind,k/last)).points
    const local=doc.nodes.map(({translation,children})=>({translation,children,rotation:[0,0,0,1]}))
    for(const {node,path,output} of channels){
      const width=path==='rotation'?4:3
      local[node][path]=values[output].slice(k*width,(k+1)*width)
    }
    function walk(node,parent){
      const {translation,rotation:[x,y,z,w],children}=local[node]
      const point=parent(translation)
      live[doc.nodes[node].name].forEach((v,i)=>near(v/100,point[i]))
      function transform([a,b,c]){
        const r=2*(y*c-z*b),s=2*(z*a-x*c),t=2*(x*b-y*a)
        return parent([a+w*r+y*t-z*s+translation[0],b+w*s+z*r-x*t+translation[1],c+w*t+x*s-y*r+translation[2]])
      }
      for(const child of children||[])walk(child,transform)
    }
    walk(doc.skins[0].skeleton,p=>p)
    assert.equal(joints.length,rig.bones.length)
  }
}

function checkModel(file,id){
  const glb=read(fs.readFileSync(file)),{doc,values}=glb
  const model=require('../游戏/figure.js').build(id)
  checkGeometry(glb,model)
  const skin=doc.skins[0],node=doc.nodes.find(n=>n.skin===0)
  const scene=doc.scenes[doc.scene]
  assert.ok(scene.nodes.includes(skin.skeleton)&&scene.nodes.includes(doc.nodes.indexOf(node)))
  const visited=new Set(),matrices=values[skin.inverseBindMatrices]
  function walk(id,origin){
    assert.ok(!visited.has(id))
    visited.add(id)
    const joint=doc.nodes[id],matrix=16*skin.joints.indexOf(id)
    const point=origin.map((v,k)=>v+joint.translation[k])
    point.forEach((v,k)=>near(v+matrices[matrix+12+k],0))
    for(let i=0;i<12;i++)near(matrices[matrix+i],i%5===0?1:0)
    near(matrices[matrix+15],1)
    for(const child of joint.children||[])walk(child,point)
  }
  walk(skin.skeleton,[0,0,0])
  assert.equal(visited.size,skin.joints.length)
  for(const name of ['head','neck','jaw','chest','pelvis'])assert.ok(skin.joints.some(i=>doc.nodes[i].name===name),name)
  const primitive=doc.meshes[node.mesh].primitives[0],a=primitive.attributes
  const positions=doc.accessors[a.POSITION],count=positions.count
  assert.ok(count>500&&positions.max[1]-positions.min[1]>1)
  for(const key of Object.values(a))assert.equal(doc.accessors[key].count,count)
  const normals=values[a.NORMAL],weights=values[a.WEIGHTS_0],colors=values[a.COLOR_0]
  assert.ok(colors.every(v=>v>=0&&v<=1))
  assert.ok(values[a.JOINTS_0].every(v=>v<skin.joints.length))
  assert.ok(weights.every(v=>v>=0&&v<=1))
  for(let i=0;i<count;i++){
    const n=3*i,w=4*i
    near(Math.hypot(normals[n],normals[n+1],normals[n+2]),1)
    near(weights[w]+weights[w+1]+weights[w+2]+weights[w+3],1)
  }
  const faces=values[primitive.indices]
  assert.equal(faces.length%3,0)
  assert.ok(faces.every(i=>i<count))
  assert.deepEqual(doc.animations.map(clip=>clip.name),['转头','说话','伸手'])
  doc.animations.forEach(({channels,samplers},clip)=>{
    const paths=new Set()
    for(const {sampler,target} of channels){
      assert.ok(visited.has(target.node))
      const key=doc.nodes[target.node].name+'.'+target.path
      assert.ok(!paths.has(key))
      paths.add(key)
      const {input,output}=samplers[sampler],seconds=values[input]
      assert.equal(doc.accessors[output].count,seconds.length)
      assert.equal(seconds[0],0)
      near(seconds.at(-1),[3.6,2.8,2.2][clip])
      assert.ok(seconds.every((v,j)=>!j||v>seconds[j-1]))
      if(target.path==='rotation'){
        const q=values[output]
        for(let i=0;i<q.length;i+=4)near(Math.hypot(q[i],q[i+1],q[i+2],q[i+3]),1)
      }
    }
    assert.ok(paths.size>=2)
    if(clip===1)assert.ok(paths.has('jaw.rotation'))
    checkPose(doc,values,doc.animations[clip],id,['look','talk','reach'][clip],model)
  })
}

test('中文路径批量导出六人，逐点验证游戏模型、逆绑定与三段骨骼动画，不覆盖已有文件',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'人物 检查-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  const script=path.resolve(__dirname,'../游戏/导出人物.cjs')
  const run=()=>spawnSync(process.execPath,[script,dir],{cwd:dir,encoding:'utf8',timeout:30000})
  const first=run()
  assert.equal(first.status,0,first.stderr)
  const files=fs.readdirSync(dir).sort()
  assert.deepEqual(files,['01-荷官.glb','02-James.glb','03-Sophia.glb','04-Ethan.glb','05-Daniel.glb','06-Isabella.glb'])
  files.forEach((file,id)=>checkModel(path.join(dir,file),id))
  const again=run()
  assert.equal(again.status,1)
  assert.match(again.stderr,/同名模型已存在/)
})
