'use strict'
// 无密钥接口示例。只读当前座位的局面，返回一个动作。可替换为本机推理函数。
function examplePolicy(position){
  const {check,call}=position.legal
  if(check)return {move:'check'}
  return {move:call<=20?'call':'fold'}
}
if(typeof module!=='undefined')module.exports=examplePolicy
