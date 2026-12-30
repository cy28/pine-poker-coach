'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const {spawnSync} = require('node:child_process')

test('中文和空格路径生成独立副本，脱离源码树通过自检，不覆盖旧配置', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), '六人桌 验证-'))
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}))
  const destination = path.join(dir, '独立 副本')
  const script = path.resolve(__dirname, '../部署/生成副本.cjs')
  // 新进程只保留 Windows 系统路径等运行基础，不继承模型、模块搜索路径或测试环境。
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(SystemRoot|TEMP|TMP|TMPDIR|LANG)$/i.test(k)))
  const run = (cwd, ...args) => spawnSync(process.execPath, args, {cwd, env, encoding:'utf8', timeout:20000})
  const built = run(dir, script, destination)
  assert.equal(built.status, 0, built.stderr)
  assert.deepEqual(fs.readdirSync(destination).sort(),
    ['.env.example', '.gitignore', 'README.md', '后端', '开始游戏.html', '测试', '游戏'].sort())
  const verify = run(destination, '--test', '测试/运行环境.test.cjs')
  assert.equal(verify.status, 0, verify.stdout + verify.stderr)
  const config = path.join(destination, '.env.coach')
  fs.writeFileSync(config, 'test-only')
  const repeat = run(dir, script, destination)
  assert.equal(repeat.status, 1)
  assert.match(repeat.stderr, /目标已存在/)
  assert.equal(fs.readFileSync(config, 'utf8'), 'test-only')
})
