'use strict'
// 可直接随独立副本运行。所有监听均使用本机临时端口，不读私有配置。
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const {once} = require('node:events')
const {randomUUID} = require('node:crypto')
const {createTable} = require('../后端/启动.cjs')
const {createModel} = require('../后端/model.cjs')
const {createOpponent} = require('../后端/opponent.cjs')
const {Game} = require('../游戏/holdem.js')
const coach = require('../游戏/coach.js')
const policy = require('../游戏/policy.js')
const {mockServer} = require('./模拟教练.cjs')
const {example} = require('./模拟对手.cjs')

async function listen(t, server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => { server.close(); server.closeAllConnections() })
  return 'http://127.0.0.1:' + server.address().port
}
function post(origin, api, data) {
  return fetch(origin + '/api/' + api, {
    method:'POST', body:JSON.stringify(data),
    headers:{origin, 'content-type':'application/json', 'x-table-mode':'mock'}
  })
}

test('独立牌桌以 UTF-8 返回离线原件，默认关闭两个模型入口', async t => {
  const origin = await listen(t, createTable())
  const res = await fetch(origin)
  assert.equal(res.status, 200)
  assert.match(res.headers.get('content-type'), /text\/html; charset=utf-8/i)
  const html = await res.text()
  assert.ok(html === fs.readFileSync(path.join(__dirname, '../开始游戏.html'), 'utf8'))
  for (const label of ['<html lang="zh-CN">', '六人桌德州扑克', '虚拟筹码', '复盘本手', 'data:image/png;base64,']) {
    assert.ok(html.includes(label), '未找到 ' + label)
  }
  for (const api of ['coach', 'opponent']) assert.equal((await post(origin, api, {})).status, 503)
  for (const file of ['.env.coach', '.env.example', '后端/启动.cjs']) {
    assert.equal((await fetch(origin + '/' + file)).status, 404)
  }
})

test('本机模拟教练解释教学局的跟注代价', async t => {
  const url = await listen(t, mockServer()) + '/chat/completions'
  const origin = await listen(t, createTable(createModel({url, model:'demo', key:randomUUID()})))
  const page = await (await fetch(origin)).text()
  assert.ok(page.includes('<html lang="zh-CN" data-model-coach>'))
  const reply = await post(origin, 'coach', coach.snapshot(new Game().view(0), .5))
  assert.equal(reply.status, 200)
  assert.match((await reply.json()).answer, /本机模拟.*两对.*20 枚.*140 枚.*14%/)
})

test('本机模拟对手只替 James 行动一次，页面余量从 30 降到 29', async t => {
  const url = await listen(t, mockServer(example)) + '/chat/completions'
  const opponent = createOpponent({url, model:'demo', key:randomUUID()}, {simulated:true})
  const origin = await listen(t, createTable(null, opponent))
  const page = async () => (await fetch(origin)).text()
  assert.ok((await page()).includes('data-opponent="mock" data-calls-left="30"'))
  const game = new Game()
  game.act('call')
  assert.equal(game.actor, 1)
  const reply = await post(origin, 'opponent', policy.snapshot(game.view(1)))
  assert.equal(reply.status, 200)
  assert.deepEqual(await reply.json(), {move:'call'})
  assert.ok((await page()).includes('data-calls-left="29"'))
})
