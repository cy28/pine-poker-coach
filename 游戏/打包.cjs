'use strict'
const fs=require('node:fs'),path=require('node:path')
const read=file=>fs.readFileSync(path.join(__dirname,file),'utf8')
function data(file,ext){
  const bytes=fs.readFileSync(path.join(__dirname,file))
  return 'data:image/'+(ext==='jpg'?'jpeg':'png')+';base64,'+bytes.toString('base64')
}
const css=read('table.css').replace(/url\("([^"]+\.(png|jpg))"\)/g,(_,file,ext)=>{
  return 'url("'+data(file,ext)+'")'
})
// 牌桌原画和动作素材内嵌到样式中。卡通展厅的模型由脚本离线生成。
function bundle(entry){
  return read(entry).replace(/<script src="([a-z]+\.js)"><\/script>/g,(_,file)=>'<script>\n'+read(file)+'\n</script>')
}
const html=bundle('index.html')
  .replace('<link rel="stylesheet" href="table.css">',()=>'<style>'+css+'</style>')
const gallery=bundle('人物展厅.html')
if (html.includes('src="') || /url\("(?!data:)/.test(css)) throw Error('离线文件存在外部依赖')
if(gallery.includes('src="'))throw Error('展厅存在外部依赖')
fs.writeFileSync(path.resolve(__dirname,'../开始游戏.html'),html)
const folder=path.resolve(__dirname,'../dist')
fs.mkdirSync(folder,{recursive:true})
fs.writeFileSync(path.join(folder,'六人3D展厅.html'),gallery)
console.log('已打包单文件离线版 '+Buffer.byteLength(html)+' 字节')
