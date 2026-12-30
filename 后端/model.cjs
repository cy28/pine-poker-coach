'use strict'
// 仅供后端调用。调用方构造消息，网页不能选择地址、模型和认证头。
function createModel({url,model,key,timeoutMs=8000,maxTokens=320}){
  let endpoint
  try{endpoint=new URL(url)}catch{return null}
  const local=endpoint.protocol==='http:'&&endpoint.hostname==='127.0.0.1'
  if((!local&&endpoint.protocol!=='https:')||endpoint.username||endpoint.password||endpoint.search||endpoint.hash||
    !model?.trim()||!key?.trim()||/\s/.test(key))return null

  return async function complete(messages,signal){
    const timeout=AbortSignal.timeout(timeoutMs)
    try{
      const res=await fetch(endpoint,{
        method:'POST',redirect:'error',signal:signal?AbortSignal.any([signal,timeout]):timeout,
        headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},
        body:JSON.stringify({model,messages,max_tokens:maxTokens,stream:false})
      })
      if(!res.ok){
        await res.body?.cancel()
        return {status:502}
      }
      let size=0
      const chunks=[]
      for await(const chunk of res.body){
        if((size+=chunk.length)>65536)return {status:502}
        chunks.push(chunk)
      }
      const choice=JSON.parse(Buffer.concat(chunks).toString()).choices?.[0]
      const answer=choice?.message?.content
      if((choice?.finish_reason&&choice.finish_reason!=='stop')||
        typeof answer!=='string'||!answer.trim()||answer.length>600||answer.includes(key))return {status:502}
      return {status:200,answer:answer.trim()}
    }catch{
      // 不转发或记录异常、请求头及上游错误正文。
      return {status:timeout.aborted?504:502}
    }
  }
}
module.exports={createModel}
