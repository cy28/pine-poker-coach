'use strict'
// 卡通角色全部着色来自网格本身，眼睑和嘴部使用独立的表情分组。
const PokerMaterials=(()=>{
  function material(name,portrait){
    if(name==='Cranium and mandible')return 1
    if(name==='Neck')return 2
    if(portrait&&/^(Crown|Lock|Curls|Chignon)/.test(name))return 3
    if(/^(Palm|Nail|Index|Middle|Ring|Little|Thumb|Forearm)/.test(name))return 4
    if(/^(Sleeve|Folded|Rolled|Coat|Cuff|Watch|Dial|Crown)/.test(name))return 5
    if(/^(Stud|Pendant|Gold|Pearl|Jewel|Frame highlight|Hinge|Fine chain|Stone)/.test(name))return 6
    if(/^(Trousers|Socks|Sole|Shoe|Lace)/.test(name))return 7
    if(/^(Mouth cavity|Upper teeth|Tongue|Smile)/.test(name))return 8
    if(/^(Auricle|Concha|Helix|Antihelix|Lobe)/.test(name))return 10
    if(name==='Sclera')return 11
    if(name==='Iris')return 12
    if(name==='Iris rim'||name==='Pupil')return 13
    if(name==='Spark')return 14
    if(name==='Lash'||name==='Lower lid')return 15
    if(name==='Brow')return 16
    if(name==='Lower lip'||name==='Cupid bow')return 17
    if(name==='Beard'||name==='Moustache')return 18
    if(name==='Freckle'||name==='Nostril')return 19
    return 0
  }
  function bind(model){
    const kind=new Float32Array(model.positions.length/3)
    let portrait=false
    for(const {name,start,vertices} of model.parts){
      if(name==='Cranium and mandible')portrait=true
      kind.fill(material(name,portrait),start,start+vertices)
    }
    model.kind=kind
    return model
  }
  return {bind}
})()
if(typeof module!=='undefined')module.exports=PokerMaterials
