# PinEase · 青松坐姿

PinEase V1.0（程序版本 1.0.0）是一款在设备本地运行的坐姿与用眼提醒软件，提供浏览器版和基于 **Tauri v2 / WebView2** 的 Windows 桌面版。

## 最快启动

```powershell
git clone https://github.com/praxpur/PinEase.git
cd PinEase
npm.cmd ci
npm.cmd run dev
```

启动桌面端开发环境（需本机已配置 Rust 与 Windows WebView2）：

```powershell
npm.cmd run desktop:run
```

## 第一次使用

1. 点击 **开始监测**，允许浏览器或桌面端使用摄像头。
2. 让头部与双肩进入画面；侧面模式需要看清一侧耳朵与肩膀。
3. 舒适地坐好，点击 **开始 8 秒校准**，尽量保持稳定。
4. 校准成功后进入监测。短暂偏离先进入候选状态，持续达到设置的时间才提醒。
5. 可按需开启 **番茄钟模式**，在专注时段同步监测坐姿，进入短休或长休时自动静默坐姿与久坐提醒。
6. **暂停** 会关闭摄像头并停止有效计时；**继续** 重新打开设备。
7. **结束监测** 会保存记录，可到历史页查看健康评分、趋势与提醒明细。
8. 换机位、摄像头或画面比例后重新校准。
9. 如需估算眨眼或哈欠，在 **设置 → 休息与护眼** 中分别打开「眨眼参考与护眼提醒」或「哈欠检测与休息提醒」，回到监测页重新开始。相应计数显示在 **今日概览**。

> 不是越僵直越好。参考值来自你在这个机位下的舒适坐姿，软件用于日常姿态觉察，不提供医学诊断。

## 已实现的功能

| 功能 | 实现方式 |
| --- | --- |
| 摄像头启动、选择、暂停、继续、结束 | `getUserMedia`；暂停和结束立即释放视频轨道 |
| 本地关键点识别 | MediaPipe Tasks Pose Landmarker（Lite / Full），Web Worker 内离屏推理 |
| 正面与侧面模式 | 分别保存同一摄像头下的参考参数，专注于头部与双肩几何关系 |
| 个体校准 | 8 秒采样、多帧中位数、至少 20 个有效样本与稳定性校验 |
| 姿态判定与防抖 | 统一像素尺度的相对几何特征，结合指数平滑、持续时间、滞回与冷却 |
| 手托脸提醒 | 使用姿态模型已有的鼻、嘴角、手腕、手部和肘部关键点，达到姿态保持时长后提醒 |
| 头部姿态与眨眼参考 | 可选 Face Landmarker（blendshapes 眨眼频率估计 + 头部俯仰/偏航/滚转参考） |
| 哈欠检测与休息提醒 | 可单独开启，使用 Face Landmarker 与嘴唇开合时序估计哈欠，5 分钟内检测到 3 次后提醒休息 |
| 番茄钟模式 | 专注 / 短休 / 长休三阶段循环、阶段切换、进度条、到点提醒、休息期静默姿态、久坐和哈欠提醒 |
| 久坐、护眼与微运动 | 久坐/护眼休息倒计时、屏幕护眼滤镜、低光增益（Gamma LUT）、颈部微运动引导 |
| 历史、健康评分与导出 | 日健康评分、7/30 天 ECharts 趋势图、单次提醒详情、JSON 备份导入/导出、CSV 与评测汇总导出 |
| 本地保存 | IndexedDB（`idb`）持久化会话记录、配置项与个人校准基线 |
| Tauri v2 桌面端 | 轻量原生窗口与无边框主题同步标题栏、系统托盘常驻、锁屏/休眠自动暂停监测与番茄钟 |

界面选用暖白、深绿、细边框与留白，参考 [Plumb](https://plumbcoach.com/)、[PostureKind](https://posturekind.com/)、[NeckCure](https://neckcure.easyfox.org/zh-cn/) 的简洁表达；布局、图标组合、插画和文案在本项目中重新实现。

![监控页预览](docs/monitor-preview.jpg)

## 实际边界

- **本地推理与隐私**：在常规监测及实机评测中，摄像头原始画面和逐帧关键点在设备端处理。汇总记录、偏好设置与参考坐姿保存在当前浏览器或桌面端本地存储中。开发服务中的姿态调试面板开启后可把抽样关键点写入本机开发日志。
- **浏览器与桌面端差异**：浏览器版不控制系统亮度，不提供系统级常驻悬浮窗，页面切后台时会暂停并释放摄像头；桌面版支持托盘常驻与锁屏/休眠监听。
- **识别含义**：采用头肩及面部几何特征作为相对个人基准的代理指标，不测量真实脊柱形态，也不用于医学诊断。
- **遮挡与离座**：必要关键点（如双肩、鼻、耳）不可靠时标记为未知并暂停判定；持续未检出人约 5 秒后标记离座并重置久坐累计。
- **手托脸**：推断手部靠近下半脸且前臂向上支撑的姿势。请尽量让托脸一侧的手腕、手部、肘部和嘴角清晰入镜。视角、遮挡和手持物体可能影响判断。
- **哈欠检测**：在设置 → 休息与护眼开启，监测页今日概览展示最近 5 分钟计数。正面让嘴部清晰入镜。说话、手或杯子遮住嘴部会影响估计。两次哈欠休息提醒间隔至少 5 分钟。
- **眨眼与低光**：采样率、眼镜反光、光线与人脸角度会影响眨眼与面部估计；有效观察不足时显示空值，不虚报为零次。

## 实机识别评测

建议两人一组。一人坐在摄像头前，一人观察真实动作并标注。使用同意参加测试的匿名编号，如 `P01`。评测导出包含状态、提醒、时序及性能数据，不含摄像头画面或逐帧关键点。

1. 在设置选择模型与正面／侧面模式，关闭番茄钟和沉浸提醒。动作脚本轮可以同时关闭声音和浏览器通知，避免影响观察员。建议正面、从被测者左侧拍、从被测者右侧拍分别跑一轮。每次换参与者、机位或模型都重新校准；确认参考坐姿正常后开始。
2. 打开监测页的 **实机评测**。填写匿名编号、设备代号（包括摄像头，例如 `PC01-USB`）、代码版本、机位、光照和测试类型。动作脚本可勾选每次确认仅提醒一次，跳过提醒冷却；自然使用按原提醒设置。代码版本可用 `git rev-parse --short HEAD`；测试未提交代码时，给测试构建一个唯一代号并保留对应源码。
3. 观察员在下拉框选动作。真实动作达到目标姿态时点 **开始标注** 或按 `M`，恢复时再次按 `M`。使用快捷键时，先让焦点离开输入框或选择框。在评测面板勾选「隐藏姿态预测与页面提示」，观察员只看被测者。标签是人工观察记录，程序不会按标签改变识别结果。
4. 首轮按以下脚本跑。低头、抬头或侧面前偏时保持肩部稳定；头肩下沉时避免单独耸肩。短动作保持自然幅度和时长。所有目标动作之间回到参考坐姿至少 5 秒，等待恢复。侧面两轮都测同一组头颈动作。暗光和逆光各另开一轮，优先复测低头和侧面下沉。

   | 环节 | 标注方式 |
   | --- | --- |
   | 正常打字 | 开始和结束各标一次，持续 20 秒 |
   | 持续动作 | 低头、抬头、头肩下沉各保持 10 秒，各两次。正面再做歪头和高低肩，侧面再做头颈前偏 |
   | 哈欠专项 | 开启哈欠检测，完整标注 3 次模拟哈欠，并另标说话或喝水作对照 |
   | 手托脸 | 左右手各托脸 10 秒，中间恢复至少 5 秒 |
   | 短动作 | 捡笔、喝水、耸肩、看副屏、短暂摸脸，每次 1–3 秒 |
   | 遮挡与离座 | 坐着遮住耳肩 5 秒。另做离座 10 秒，之后返座 |
   | 自然学习 | 另开一轮，标注正常在座区间，建议累计至少 30 分钟。出现持续偏离或离座时结束正常区间，再标相应动作 |

5. 每次都先结束最后一个动作，再点 **结束评测 → 导出本轮 JSON**。关页或刷新前先导出，当前记录保留在运行内存中。监测暂停、重新校准或设置变化会中断本轮，已完成标注仍可导出。中断时尚未结束的标注会标为不完整。
6. 将 JSON 集中到一个目录，在项目目录运行下方命令。命令接受一个或多个 JSON 或目录。输出包括可阅读报告、逐动作对账、人工真值表和程序事件表。

```powershell
npm.cmd run evaluate -- ".\评测数据" --out ".\评测结果"
```

打开 `report.md` 查看各类别及时识别率、覆盖率和误提醒率，`cases.csv` 查哪次动作提前、迟报、漏报或混淆，`report.json` 查看每轮混淆矩阵、离座及性能数据。默认 6 秒保持时，及时窗口为动作开始后 5.75–9 秒且动作仍在持续，0.25 秒用于人工标注误差。算法确认和实际提醒分别统计。实时性能按有效返回结果统计，覆盖率按有效结果持续时间计算，每帧最多覆盖 500 ms；无标签时段不用于真假判断。哈欠专项按每个完整张嘴到闭嘴的事件计分，和姿态保持规则分别统计。报告列出哈欠命中、说话／喝水对照误触发及休息提醒次数。合成回归和冒烟测试用于检查采集与算分，真人数据用于评价识别效果。

## 技术栈

- **前端**：Vue 3、TypeScript、Vite 8、Vue Router、Pinia
- **样式与组件**：Tailwind CSS v4、Reka UI、Lucide Vue、Apache ECharts
- **本地视觉推理**：MediaPipe Tasks Vision（Pose Landmarker + Face Landmarker）
- **桌面端外壳**：Tauri v2（Rust + Windows WebView2 + NSIS 安装包）
- **本地存储**：`idb` / IndexedDB

## 项目架构

```text
src/
├─ App.vue                      页面框架、主题/标题栏同步、导航与提醒弹窗
├─ views/
│  ├─ MonitorView.vue           实时监测、校准流程与番茄钟卡片
│  ├─ HistoryView.vue           健康评分、趋势图、会话详情与导出
│  └─ SettingsView.vue          摄像头、模型、提醒、番茄钟与数据管理设置
├─ components/
│  ├─ CameraPreview.vue         摄像头预览、骨架绘制与低光提示
│  ├─ EvaluationPanel.vue      真人动作标注与评测轮次导出
│  ├─ PomodoroCard.vue          番茄钟计时器、阶段切换与完成统计
│  ├─ PostureIllustration.vue   正面/侧面坐姿 SVG 示意图
│  ├─ TrendChart.vue            ECharts 趋势图封装
│  └─ ui/                       Reka UI 基础弹窗与开关控件
├─ domain/
│  ├─ types.ts                  数据结构、状态定义与默认参数
│  ├─ posture.ts                质量过滤、特征提取、校准与姿态分类
│  ├─ pomodoro.ts               番茄钟三阶段状态机与轮次计数
│  ├─ blink.ts                  眨眼周期检测与频率估计
│  ├─ yawn.ts                   哈欠信号、完整周期与五分钟计数
│  ├─ evaluation.ts             标注区间、程序事件与性能采样
│  └─ fun.ts                    彩蛋动作检测
├─ stores/monitor.ts            核心生命周期、计时、番茄钟联动与提醒调度
├─ workers/vision.worker.ts     MediaPipe 姿态/人脸模型推理 Worker
├─ lib/
│  ├─ desktop.ts                Tauri v2 桌面端桥接（窗口、托盘、通知、休眠监听）
│  ├─ vision.ts                 摄像头调度与 Worker 通信
│  ├─ vision-options.ts         模型组合与硬件回退策略
│  ├─ head-pose.ts              面部矩阵旋转角解析与关联校验
│  ├─ lighting.ts               画面亮度分析与 Gamma LUT 提亮
│  ├─ audio.ts                  Web Audio 提示音合成与试听
│  ├─ storage.ts                IndexedDB 存储、设置校验与备份导入/导出
│  ├─ format.ts                 时长格式化、健康评分、汇总与导出工具
│  └─ demo.ts                   演示状态与示例历史数据
└─ assets/app.css               全局主题与页面样式
src-tauri/
├─ Cargo.toml                   Rust 依赖与 Release 优化配置
├─ tauri.conf.json              窗口、打包与 CSP 安全策略配置
└─ src/
   ├─ lib.rs                    Tauri 命令、系统托盘与单实例控制
   ├─ permissions.rs            受信任来源与摄像头权限控制
   └─ windows_hooks.rs          Windows 锁屏/休眠消息钩子
public/
├─ models/                      官方模型及来源/校验记录
├─ wasm/                        MediaPipe WASM 运行时
├─ theme-init.js                首屏主题初始化脚本（兼容严格 CSP）
├─ manifest.webmanifest
└─ sw.js
scripts/
├─ evaluate.mjs / evaluation-score.mjs  离线算分与评测报告
├─ prepare-assets.mjs           模型下载与 WASM 复制
├─ build-icon.mjs               由 SVG 生成桌面端与网页图标
├─ cargo-cli.mjs / cargo-env.mjs  Rust 工具链环境封装
└─ tauri-cli.mjs                Tauri CLI 与构建前占用清理封装
docs/                           实现说明与专项检查文档
tests/                          Node 单元测试与视觉加载冒烟页
```

建议阅读顺序：`types.ts → posture.ts → pomodoro.ts → monitor.ts → MonitorView.vue → storage.ts → vision.ts / worker`。

## 构建、测试与桌面打包

### 网页端测试与构建

```powershell
npm.cmd test
npm.cmd run type-check
npm.cmd run build
npm.cmd run preview -- --host 127.0.0.1
```

`dist/` 为静态部署目录，包含页面、Worker、模型与 WASM。需要重新拉取模型与 WASM 时运行 `npm.cmd run prepare:assets`。

### Windows 桌面版（Tauri v2）

```powershell
npm.cmd run test:rust
npm.cmd run desktop:run
npm.cmd run build:desktop
```

- `desktop:run`：启动 Vite 开发服务并拉起 Tauri 桌面窗口。
- `build:desktop`：执行类型检查、前端生产构建并编译打包 Windows 桌面端：
  - 单文件便携版主程序：`src-tauri/target/release/PinEase.exe`
  - Windows x64 NSIS 安装包：`src-tauri/target/release/bundle/nsis/PinEase_1.0.0_x64-setup.exe`
- 桌面图标由 `public/icon.svg` 自动生成，运行 `npm.cmd run build:icon` 可单独更新图标资源。
- 打包前从系统托盘退出运行中的 PinEase，避免 Windows 占用旧可执行文件。关闭窗口默认最小化到托盘，系统锁定或休眠时自动暂停，退出托盘会先保存会话。仅需编译便携程序时，可运行 `npm.cmd run tauri -- build --no-bundle`。

## 版权与参考说明

- 当前架构、检测阈值和验证范围见 [V1.0 实现说明](docs/实现说明.md)。
- 第三方依赖与官方模型来源见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) 和 `public/models/sources.json`。
- 旧版头部动作调试记录见 [头部动作与眨眼检查](docs/头部动作与眨眼检查.md)。
