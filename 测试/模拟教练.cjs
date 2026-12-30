'use strict'
const http=require('node:http')
const {randomUUID}=require('node:crypto')
const {start}=require('../后端/启动.cjs')
const {createModel}=require('../后端/model.cjs')

// 两个端口都只在回环地址监听，完整走一次 JSON 请求与响应，不读取环境配置。
function example({messages},res){
  const p=JSON.parse(messages[1].content)
  const content='【本机模拟】你现在是'+p.hand+'。'+(p.check?
    '这轮不用再补筹码，可以免费过牌，继续争夺底池。':
    '跟注要再投 '+p.call+' 枚，可以争夺 '+p.contest+' 枚。只算这次投入，平均分到约 '+p.breakEvenPercent+'% 就能回本。')
  res.end(JSON.stringify({choices:[{message:{content},finish_reason:'stop'}]}))
}
function mockServer(reply=example){
  return http.createServer(async(req,res)=>{
    let body=''
    req.setEncoding('utf8')
    for await(const chunk of req)body+=chunk
    res.setHeader('Content-Type','application/json')
    try{reply(JSON.parse(body),res,req)}catch{res.writeHead(400).end()}
  })
}
if(require.main===module){
  const mock=mockServer()
  mock.listen(0,'127.0.0.1',()=>{
    const url='http://127.0.0.1:'+mock.address().port+'/chat/completions'
    const server=start(createModel({url,model:'demo',key:randomUUID()}),'本机模拟教练')
    server.on('error',()=>mock.close())
  })
}
module.exports={mockServer,example}
