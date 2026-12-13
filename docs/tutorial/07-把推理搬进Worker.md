# 07 把推理搬进 Worker

目标是保留已经写好的角度、校准和动作计数，把摄像头采样和模型推理换成正式工程的实现。先记下第六章运行时的体验，再比较拖动窗口、点击按钮时页面的反应。

## 7.1 为什么要单开线程？

`detectForVideo()` 返回之前，会占住调用它的 JavaScript 线程。在页面主线程里调用，计算时间长了，用户点按钮也得等。Worker 是浏览器额外开出的线程，可以在那里加载模型、运行推理。Worker 没有页面里的 `<video>` 元素，所以页面需要把一帧画面交过去。

在编辑器里并排打开 [采集器](../../src/lib/vision.ts) 和 [推理 Worker](../../src/workers/vision.worker.ts)。沿着四条消息看一次：

| 消息 | 发件方 → 收件方 | 带什么 |
| --- | --- | --- |
| `init` | 页面 → Worker | 模型资源地址、Full/Lite 偏好、需要哪些人脸功能 |
| `ready` | Worker → 页面 | 实际用的模型、GPU/CPU、人脸功能可用情况 |
| `frame` | 页面 → Worker | `ImageBitmap` 和采集时间 |
| `frame` | Worker → 页面 | 人体点、眼嘴信号、原图尺寸和耗时 |

采集器用 `worker.postMessage({ type: 'frame', bitmap, timestamp }, [bitmap])` 转交图像。第二个参数表示把这张位图的所有权交给 Worker。上一帧还没返回时 `busy` 为真，新一帧会跳过。这样慢设备得到的是更少的近期结果，不会排着队提醒几秒前的动作。

## 7.2 让练习工程能找到正式模块

在 `PinEase-lab` 运行。第六章已经建好了 `src/domain`。

```powershell
mkdir src/lib
mkdir src/workers
Copy-Item ..\PinEase\src\lib\vision.ts, ..\PinEase\src\lib\vision-options.ts, ..\PinEase\src\lib\head-pose.ts, ..\PinEase\src\lib\lighting.ts .\src\lib
Copy-Item ..\PinEase\src\domain\types.ts .\src\domain
Copy-Item ..\PinEase\src\workers\vision.worker.ts .\src\workers
```

替换 `vite.config.ts`，把正式源码里的 `@/` 映射到练习工程的 `src/`。Worker 采用 ES 模块格式，运行时可以按本机能力加载 WASM。

```ts
import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  worker: { format: 'es' },
})
```

## 7.3 换采集器，保留上一章的页面

把第六章 `src/vision.ts` 中的 `Sample` 接口和 `YawnSignal` 类型导入保留，删去其余内容。主线程现在只需要这个数据约定。新复制的 `src/lib/vision.ts` 才负责采集。

替换 `src/feed.ts`：

```ts
import { VisionCamera } from './lib/vision'
import type { Sample } from './vision'

export function startFeed(video: HTMLVideoElement, receive: (f: Sample) => void,
                          fail: (error: unknown) => void) {
  let closed = false
  const camera = new VisionCamera(frame => {
    if (closed) return
    receive({ points: frame.landmarks, at: frame.timestamp, width: frame.width,
      height: frame.height, blink: frame.blink, yawn: frame.yawn ?? null })
  }, error => { if (!closed) { stop(); fail(error) } }, () => video)

  function stop() {
    if (closed) return
    closed = true
    camera.close()
  }
  // 默认摄像头、前置、眨眼、目标帧率、模型偏好、头姿、低光增强、哈欠、疲劳
  void camera.open('', 'user', true, 15, 'auto', false, true, true, false)
    .then(info => {
      if (!closed) console.info('当前识别引擎', info.model, info.delegate, info.warning ?? '')
    }).catch(error => { if (!closed) { stop(); fail(error) } })
  return stop
}
```

打开开发者工具的 Console，看 `当前识别引擎` 那一行。要看每帧耗时，在回调的 `receive(...)` 前临时加 `console.debug(frame.poseInferenceMs, frame.faceInferenceMs)`。前者是姿态推理耗时，后者在人脸任务启用且有计时结果时才有值。连续打印会影响观察性能，看过就删掉。

## 7.4 模型慢、加载失败、没检测到人，是哪一类问题？

| 看到什么 | 去哪里查 | 项目怎么处理 |
| --- | --- | --- |
| Full 在 GPU 上创建失败 | `vision-options.ts` 的 `attempts` | 自动模式依次尝试 Full/GPU、Full/CPU、Lite/GPU、Lite/CPU |
| 当前已是 Full，运行几分钟才发现慢 | 设置页的模型偏好、实际推理耗时 | 正式监测页提示可切换 Lite；运行中变慢和初始化失败是两个分支 |
| 人脸模型加载失败，身体模型已就绪 | `ready` 返回的人脸可用标记与 `warning` | 身体继续推理；眼睛和嘴部缺少信号 |
| 模型已运行，`landmarks` 为空 | 原始预览、光照、身体是否入镜 | 当前帧进入未知；正式状态机会进一步区分遮挡和持续离座 |

手选 Full 或 Lite 时只尝试选中的模型，仍可在 GPU 和 CPU 之间回退。低光处理则发生在传入 Worker 前，亮度不足时可以调整画面再推理。[模型选择](../../src/lib/vision-options.ts) · [采样与低光处理](../../src/lib/vision.ts)

**检查点**　开始监测后，Console 显示实际加载的模型与设备。第五章肩线计时和第六章计数仍能更新。点“结束”，摄像头和 Worker 一并停止。下一步：[08 监测记录与桌面版](./08-监测记录与桌面版.md)
