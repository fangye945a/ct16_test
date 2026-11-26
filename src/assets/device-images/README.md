# 内置设备图片

图片放在工程根目录的 `third_party/zaiohDeviceWorkSpace/frontend/src/assets/device-images/`，文件名使用设备类型的大写形式，例如 `CT15.png`、`CT16.png`。

## 图片规格与来源

- PNG 格式，512×512 像素，透明背景，设备主体居中，保持原始比例并留出边距。
- 当前图片由用户预置，包含 CT15、CT16、CT21B、CT23、CT31、CT32、CT33、CT34，文件名分别为 `CT15.png`、`CT16.png`、`CT21B.png`、`CT23.png`、`CT31.png`、`CT32.png`、`CT33.png`、`CT34.png`。

## 前端接入约定

映射与显示组件位于工程根目录的 `third_party/zaiohDeviceWorkSpace/frontend/src/pages/TopologyPage/components/NetworkDeviceImage.tsx`。
通过 `@/assets/device-images/CT15.png` 等静态导入建立显式映射，按设备上报的 `deviceType` 匹配；匹配前去除首尾空格并转为大写。
软总线组网节点与详情抽屉共用组件，图片保持原始比例完整显示，未知类型或加载失败时显示通用设备图标。

图片由 Vite 自动打包并随前端部署，无需手工编辑生成目录或依赖系统 Logo 上传配置。增加新类型时，在本目录放入图片，并在上述组件中补充导入和映射。
