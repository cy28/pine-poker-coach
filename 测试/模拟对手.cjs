'use strict'
const {randomUUID}=require('node:crypto')
const {mockServer}=require('./模拟教练.cjs')
const {createOpponent}=require('../后端/opponent.cjs')
const {start}=require('../后端/启动.cjs')
const decide=require('../游戏/example.js')

// 模拟聊天接口的外壳。使用临时测试凭证，在回环地址走完整请求。
async function example({messages},res){
  try{
    const position=JSON.parse(messages[1].content)
    const content=JSON.stringify(await decide(position))
    res.end(JSON.stringify({choices:[{message:{content},finish_reason:'stop'}]}))
  }catch{res.writeHead(400).end()}
}
if(require.main===module){
  const mock=mockServer(example)
  mock.listen(0,'127.0.0.1',()=>{
    const url='http://127.0.0.1:'+mock.address().port+'/chat/completions'
    const opponent=createOpponent({url,model:'demo',key:randomUUID()},{simulated:true})
    const server=start(null,'本机模拟对手 · 设置中逐席选「模拟模型」',opponent)
    server.on('error',()=>mock.close())
  })
}
module.exports={example}
