# 第三方开源组件与资源声明

本项目使用到的主要第三方开源库、WebAssembly 运行时及预训练模型说明如下。

## 开源依赖

| 组件 | 版本 | 开源协议 |
| --- | --- | --- |
| `@mediapipe/tasks-vision` | 1.1.0 | Apache-2.0 |
| `echarts` | 6.1.0 | Apache-2.0 |
| `idb` | 8.0.4 | ISC |
| `lucide-vue-next` | 0.577.0 | ISC |
| `reka-ui` | 2.11.0 | MIT |
| `tailwindcss` | 4.3.3 | MIT |
| `@tailwindcss/vite` | 4.3.3 | MIT |
| `vue` | 3.5.43 | MIT |
| `vue-router` | 5.4.0 | MIT |
| `pinia` | 4.0.3 | MIT |

各依赖上游的 `LICENSE` / `NOTICE` 原文已保存在 [`docs/licenses/`](docs/licenses/) 目录。其余间接依赖同样遵循各自原有的开源协议；如对外发布构建产物，请按实际打包内容保留对应的版权与许可声明。

## MediaPipe WASM 与模型文件

- **WASM 运行时**：[`public/wasm/`](public/wasm/) 中的文件直接复制自 `@mediapipe/tasks-vision` 安装包。
- **模型文件**：[`public/models/`](public/models/) 下的姿态与人脸关键点模型（`pose_landmarker_lite.task`、`pose_landmarker_full.task`、`face_landmarker.task`）均下载自 Google 官方 `mediapipe-models` 存储地址。具体的下载链接、文件大小及 SHA-256 校验值见 [`public/models/sources.json`](public/models/sources.json)。

模型相关的官方文档与使用说明：

- [MediaPipe Pose Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker)
- [MediaPipe Face Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker)

> 注：模型文件的适用范围与授权条件以 Google 官方文档为准，不与 npm 软件包的许可协议混同。
