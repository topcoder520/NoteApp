# NoteApp

NoteApp 2.0 是基于 Cordova 的 Android 笔记应用。技术栈：Vue 3 + Vite + Vue Router + Vuex（过渡）+ Vant 4 + Tiptap；Cordova 侧使用 `cordova-sqlite-storage` 和本地原生插件 `cordova-plugin-note-native`。浏览器端使用 SQL.js + IndexedDB，便于运行单元测试和 E2E。

## 开发

```bash
npm install
npm run dev        # 浏览器开发服务
npm test           # 单元/集成测试
npm run test:e2e   # 浏览器 E2E
npm run lint
```

CI（`.github/workflows/ci.yml`）会在 push 和 PR 上运行 lint、单元/集成测试、浏览器 E2E、Web 构建，
并在单独的 Android job 中恢复平台、构建 Debug APK 和校验 16 KB 页兼容性。

Android Debug APK 构建（需要 JDK 21、Android SDK 36 和可用的 Gradle）：

```bash
npm run android:debug
npm run verify:apk
```

Release 构建需要从未提交的环境变量提供签名信息，详见 [发布构建](docs/RELEASE.md)：

- `build-release-android-output-apk.bat`
- `build-release-android-output-aab.bat`
- `npm run release:apk` / `npm run release:aab`

## Cordova 依赖

插件列表见 `package.json` 的 `cordova.plugins`。当前使用的插件：

- `cordova-sqlite-storage`
- `cordova-plugin-camera`
- `cordova-plugin-file`
- 本地插件 `cordova-plugin-note-native`：SAF 文件/文件夹选择、原生 HTTPS 下载、文件打开/分享、旧数据库准备/导入、长截图/PDF、生物识别、剪贴板

## 文档

- [升级进度](docs/UPGRADE_PROGRESS.md)：当前升级路径、阶段和验证记录
- [发布构建](docs/RELEASE.md)：签名环境变量、密钥轮换和 CI 注意事项
- [架构说明](docs/ARCHITECTURE.md)：详细架构参考（部分章节仍在随 2.0 升级更新）
