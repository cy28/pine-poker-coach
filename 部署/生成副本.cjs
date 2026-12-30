'use strict'
const fs = require('node:fs')
const path = require('node:path')
const root = path.resolve(__dirname, '..')

// 只取单文件、服务和本机验证所需的文件。不要递归复制工作目录。
const files = [
  '开始游戏.html', '.gitignore', '.env.example', '部署/启动与验证.md',
  '后端/启动.cjs', '后端/coach.cjs', '后端/model.cjs', '后端/opponent.cjs',
  '游戏/holdem.js', '游戏/strategy.js', '游戏/feedback.js', '游戏/coach.js', '游戏/policy.js', '游戏/example.js',
  '测试/模拟教练.cjs', '测试/模拟对手.cjs', '测试/运行环境.test.cjs'
]

function copyTable(destination) {
  for (const name of files) {
    if (!fs.lstatSync(path.join(root, name)).isFile()) throw Error('需要普通文件 ' + name)
  }
  const sample = fs.readFileSync(path.join(root, '.env.example'), 'utf8')
  if (sample.replaceAll('\r\n', '\n').trim() !== 'POKER_MODEL_URL=\nPOKER_MODEL=\nPOKER_API_KEY=') {
    throw Error('请还原空白的 .env.example，私有配置只放在 .env.coach。')
  }
  fs.mkdirSync(path.dirname(destination), {recursive:true})
  try {
    fs.mkdirSync(destination)
  } catch (error) {
    if (error.code === 'EEXIST') throw Error('目标已存在，请指定新目录，原文件未改动。')
    throw error
  }
  for (const name of files) {
    const target = path.join(destination, name === '部署/启动与验证.md' ? 'README.md' : name)
    fs.mkdirSync(path.dirname(target), {recursive:true})
    fs.copyFileSync(path.join(root, name), target, fs.constants.COPYFILE_EXCL)
  }
}

if (require.main === module) {
  try {
    if (process.argv.length > 3) throw Error('路径若含空格，请用双引号括住整个目标目录。')
    const destination = process.argv[2] ? path.resolve(process.argv[2]) : path.join(root, 'dist', '六人桌')
    copyTable(destination)
    console.log('独立副本已生成，请在此目录打开 开始游戏.html 或按 README.md 启动服务。\n' + destination)
  } catch (error) {
    console.error('未能生成副本。' + error.message)
    process.exitCode = 1
  }
}
