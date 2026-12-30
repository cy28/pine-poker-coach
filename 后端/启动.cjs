'use strict'
const http=require('node:http')
const fs=require('node:fs')
const path=require('node:path')
const {createModel}=require('./model.cjs')
const {coachMessages}=require('./coach.cjs')
const {createOpponent}=require('./opponent.cjs')

function createTable(complete=null,opponent=null){
  const game=fs.readFileSync(path.join(__dirname,'../开始游戏.html'),'utf8')
  return http.createServer({requestTimeout:10000},async(req,res)=>{
    const host='127.0.0.1:'+req.socket.localPort
    res.setHeader('Cache-Control','no-store')
    res.setHeader('X-Content-Type-Options','nosniff')
    const send=(status,body='')=>{
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'})
      res.end(body)
    }
    if(req.headers.host!==host)return send(403)
    if(req.method==='GET'&&req.url==='/'){
      res.writeHead(200,{
        'Content-Type':'text/html; charset=utf-8',
        'Content-Security-Policy':"default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
      })
      const flags=(complete?' data-model-coach':'')+
        (opponent?' data-opponent="'+opponent.mode+'" data-calls-left="'+opponent.remaining+'"':'')
      return res.end(flags?game.replace('<html lang="zh-CN">','<html lang="zh-CN"'+flags+'>'):game)
    }
    if(req.method==='GET'&&req.url==='/favicon.ico')return send(204)
    const playing=req.url==='/api/opponent'
    if(req.method!=='POST'||(!playing&&req.url!=='/api/coach'))return send(404)
    if(req.headers.origin!=='http://'+host)return send(403)
    if(req.headers['content-type']?.split(';')[0].trim()!=='application/json')return send(415)
    if(playing?!opponent:!complete)return send(503)
    // 模拟页切换服务后须刷新并重新选择座位，旧页不能自动发起可能计费的请求。
    if(playing&&req.headers['x-table-mode']!==opponent.mode)return send(409)
    const controller=new AbortController()
    res.once('close',()=>controller.abort())
    try{
      let size=0
      const chunks=[]
      for await(const chunk of req.iterator({destroyOnReturn:false})){
        if((size+=chunk.length)>4096){
          req.resume()
          return send(413)
        }
        chunks.push(chunk)
      }
      const input=JSON.parse(Buffer.concat(chunks).toString())
      if(controller.signal.aborted)return
      if(playing){
        const {status,reply}=await opponent.request(input,controller.signal)
        if(controller.signal.aborted)return
        res.setHeader('X-Calls-Left',String(opponent.remaining))
        return send(status,reply?JSON.stringify(reply):'')
      }
      const messages=coachMessages(input)
      if(!messages)return send(400)
      const {status,answer}=await complete(messages,controller.signal)
      if(!controller.signal.aborted)send(status,answer?JSON.stringify({answer}):'')
    }catch{
      if(!controller.signal.aborted)send(400)
    }
  })
}

function start(complete,label,opponent=null){
  const server=createTable(complete,opponent)
  server.on('error',()=>{console.error('本地牌桌启动失败，请检查端口 8787 是否被占用。');process.exitCode=1})
  server.listen(8787,'127.0.0.1',()=>console.log('http://127.0.0.1:8787/ · '+label))
  return server
}

if(require.main===module){
  let complete=null,opponent=null
  const coach=process.argv.includes('--coach'),seats=process.argv.includes('--opponents')
  if(coach||seats){
    const {POKER_MODEL_URL:url,POKER_MODEL:model,POKER_API_KEY:key}=process.env
    if(coach)complete=createModel({url,model,key})
    if(seats)opponent=createOpponent({url,model,key})
    if(!complete&&!opponent)console.warn('模型配置缺失或无效，已使用本地讲解和本地对手。')
  }
  const label=(complete?'按需提问':'仅本地讲解')+(opponent?' · 可选模型对手，最多 '+opponent.remaining+' 次':'')
  start(complete,label,opponent)
}
module.exports={createTable,start}
