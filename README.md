# 松影牌局 · AI 德州扑克教练

**[仅限非商业使用 · Noncommercial use only](LICENSE)**　源码公开，欢迎免费试玩、学习和改进。商业使用须事先取得相关权利人的书面许可。

**Pine Poker Coach** · 中文离线六人桌。跟注要补多少？胜率够不够？打完一手，回到当时的决定，换种打法再试一次。

**[♠ 在线试玩 · Play in your browser](https://cy28.github.io/pine-poker-coach/)**　打开链接就能玩，无需安装、注册或填写密钥。推荐电脑浏览器，手机请横屏。第一次打开需要加载图片和英文语音。仅使用虚拟筹码，无充值和提现。

**离线试玩**　点 GitHub 的 **Code → Download ZIP**，完整解压后双击 [游戏/index.html](游戏/index.html)。请保留相邻脚本和素材。在线版和离线版的复盘记录各自保存在当前浏览器中。

**Quick start**　[Play online](https://cy28.github.io/pine-poker-coach/) or extract the ZIP and open `游戏/index.html` to play offline. Practice Texas Hold’em against five computer opponents with a Chinese-language coach, English action calls and hand replays. All chips are virtual. No account or API key required.

你坐在桌前，和 James、Sophia、Ethan、Daniel、Isabella 五位虚构对手打牌。荷官只负责发牌。点左下角「AI 会怎么打？」或「AI 教练」展开右侧讲解，随时可以收起。

![四人看翻牌，底池 174 枚，轮到你行动](截图/多人底池实战.jpg)

## 从首页选择

| 玩法 | 怎么开始 |
|---|---|
| [标准比赛](截图/标准比赛规则.jpg) | 点「洗牌开赛」。每席 1,500 枚上桌，另有一次 750 枚备用。每 4 手盲注翻倍，打满 20 手按总资产[排名](截图/标准赛终场.jpg)。只剩一人时提前结束。 |
| 自由练习 | 每席 1,000 枚，固定盲注 5 / 10。筹码归零后下手免费补充，不限手数。 |
| 新手教程 | 七课任选，每课两道小练习。可以试不同的打法，练习跟注、加注、全下和分池，观看如何从七张牌里选出最佳五张。 |

**看懂一次跟注。** 先投了 10，对手加注至 45，再跟只要补 35。名牌会同时显示「跟注 35 Call」和[「本轮已投 45」](截图/本轮已投.jpg)。金箭头指向行动者。点「行动顺序」查看每一步，点「逐个看」控制节奏。换轮后本轮投入归零，底池保留。

**实战课。** 教练把估算胜率与跟注回本线放在一起，还能试算下注或加注金额。五位对手的本地策略只使用各自的底牌和公开信息。点右上角齿轮，可以调整音量、英文报注、人物动作和镜头跟随。

**回看与重试。** 结算后点「复盘本手」，回到当时的选择，点「从此重试」另练一次。未知牌会重抽，练习不影响实战筹码。刷新回到首页，正在进行的牌局或比赛不会继续。浏览器允许存储时，在同一入口可看最近 20 手原局、每手最近 3 个分支和最近 10 场完整比赛。共用设备时记得清空本地记录。

[玩法与规则](游戏/玩法说明.md) · [回放与学习记录](游戏/牌局回放与学习记录.md) · [素材与使用范围](素材与使用范围.md)

## Windows 与 macOS 本机运行

若想单独复制游戏或使用本机服务，在源码根目录用 Node.js 24 执行 `node 游戏/打包.cjs`，生成 `开始游戏.html`。无需安装 npm 包。需要服务时，在项目根目录或独立副本根目录运行下列任一命令，打开 [http://127.0.0.1:8787/](http://127.0.0.1:8787/)。切换模式前关闭原页面，在终端按 Ctrl+C 停服。

| 用途 | PowerShell 和 macOS 终端通用命令 |
|---|---|
| 无密钥本机牌桌 | `node 后端/启动.cjs` |
| 本机模拟教练追问 | `node 测试/模拟教练.cjs` |
| 本机模拟对手，启动后在设置里逐席选择 | `node 测试/模拟对手.cjs` |

默认教练和五位对手均在本地运行。部署者可用[空白配置](.env.example)另建私有的 `.env.coach`，按需启用自带模型接口。教练只在主动追问时请求，切换到「模型」的对手在轮到该席时自动请求，可能计费。回放与重试均不用模型。详见[双平台启动、配置与复验](部署/启动与验证.md)、[教练接口](后端/启动说明.md)和[自训策略接入与费用限制](游戏/模型对手与自训策略.md)。

## 开发与验证

- [网页入口](游戏/index.html)、[样式](游戏/table.css)和[界面与交互](游戏/table.js)负责第一人称牌桌、教练、记录与操作。[教程脚本](游戏/lesson.js)提供练习和逐步引导，[实战课](游戏/theory.js)解释下注尺度和回本线，[摊牌脚本](游戏/showdown.js)解释比牌结果，[发牌脚本](游戏/dealing.js)控制出牌，[人物反应](游戏/reactions.js)按各席的公开动作播放。
- [规则引擎](游戏/holdem.js)负责发牌、比牌、行动与结算。[标准比赛](游戏/match.js)处理排名、余局结算与本地战绩。[本地策略](游戏/strategy.js)根据每个座位可见的信息模拟牌力。[教练](游戏/coach.js)、[对手](游戏/opponents.js)可通过[本机服务](后端/启动.cjs)调用部署者配置的模型。
- 在**完整项目根目录**用 Node.js 24 依次执行下列命令。第一行从源码重新生成离线版，第二行运行全部测试，第三行生成独立副本。两端都保留测试路径的双引号，让 Node.js 展开通配符。

```sh
node 游戏/打包.cjs
node --test "测试/*.test.cjs"
node 部署/生成副本.cjs
```

[生成脚本](部署/生成副本.cjs)只复制指定文件，默认写到 `dist/六人桌`。需要另一份时，用 `node 部署/生成副本.cjs "dist/六人桌 新版"` 指定尚不存在的目录。脚本不覆盖旧目录，也不复制私有配置、完整图像源文件或完整开发环境。复制整个新目录到另一台电脑后，在副本内执行 `node --test "测试/运行环境.test.cjs"` 做三项自检。修改游戏源码后需重新打包、生成新副本并重启服务。

在完整项目根目录运行 `node 测试/模拟比赛筹码.cjs 500 steady`，可检查玩家参加第 20 手、启用备用和末段加注机会的次数。用 `loose` 或 `call` 替换 `steady`，可以比较不同的跟注习惯。`node 测试/模拟多人入池.cjs 100 strong` 可查看各场淘汰人数和多人看翻牌的比例。这些都是本地程序模拟。

已在 macOS Chrome 测试。Windows 实机和 Safari 应用尚未验证。

## 使用许可

本版采用[松影牌局非商业使用许可 1.0](LICENSE)。你可以免费试玩、学习、修改、创建非商业分支和免费分享。分发或公开部署时，请附上许可全文，保留版权及素材来源，标明修改。图片、截图与预生成语音仅限随本项目和非商业修改版使用，详见[素材说明](素材与使用范围.md)。

商业用途须事先取得相关权利人的书面许可，包括改名后售卖、广告变现、付费课程、订阅和商业产品集成。免费提供游戏也可能涉及商业用途，例如通过游戏中的广告获利。

**历史版本**　此变更不追溯撤销旧许可。此前按 MIT 发布的代码和文档（如提交 `9d008a3`）仍可依原许可使用。旧版的图片、截图和预生成语音另受当时的素材条款限制。

**Source available for noncommercial use.** You may play, study, modify, fork and share this version free of charge for noncommercial purposes under the [license](LICENSE). Commercial use, including sales, ads and paid services, requires prior written permission. Keep the license, copyright notice and asset credits and identify your changes. See the [asset terms](素材与使用范围.md). Earlier MIT grants for code and documentation remain in effect and did not cover the images, screenshots or prerecorded voices.
