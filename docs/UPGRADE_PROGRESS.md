# NoteApp 2.0 升级进度

> 对应计划：`docs/ARCHITECTURE.md` 第 13、14 节及 2026-12-21 批准的 2.0 升级计划。  
> 记录实施中的实际状态，完成后并入架构文档。

## 已完成

### Phase 0/1：工具链与前端构建（进行中）

- 已确认本机环境：Node `24.18.0`、npm `11.16.0`；JDK 位于 `C:\Users\huangjing\.jdks\jbr-21.0.11`（JDK 21，需在后续构建前验证 Cordova 15 兼容性）；Android SDK 位于 `C:\Users\huangjing\AppData\Local\Android\Sdk`，已有 Platform 36 / Build Tools 36.0.0 与 API 37 x86_64 模拟器。当前没有 Cordova CLI 全局命令，需用项目 devDependency。
- `package.json` 升级为 `noteapp@2.0.0`；引入 Vue 3.5.48、Vue Router 4.6.5、Vuex 4.1.0、Vant 4.10.2、Tiptap 3.35.3、DOMPurify、html2canvas-pro、Vite 8.4.4、Vitest 5.1.2、ESLint 10 等依赖。
- Vue CLI 5、Babel、`.browserslistrc`、`.eslintrc.js`、`vue.config.js` 已移除；新增 `vite.config.mjs`、ESLint flat config 和根目录 `index.html`。
- Vite 构建已通过：`npm run build` 产出 `www/`（安全源已切换到 `https://localhost`，旧截图和权限插件已移除）。
- `@vant/compat` 的 Toast 使用改为 `src/util/toast.js` 兼容层，组件代码暂不改写；新代码应直接使用 Vant 命名导出。
- 旧 `html2canvas` 导入切换到 `html2canvas-pro`。
- 核心数据库测试基础设施已建立；新增 `sql.js`（dev）用于测试。
- Cordova 工具链已升级：`cordova@13.0.0`、`cordova-android@15.1.0`、`cordova-plugin-camera@8.0.0`、`cordova-plugin-file@8.1.3`、`cordova-sqlite-storage@7.0.0`；旧 `cordova-browser` 平台已移除。
- `config.xml` 已设置 `minSdk 24`、`compileSdk/targetSdk 36`、build-tools 36.0.0，版本号 2.0.0。
- 已生成并验证首版 Android target 36 调试 APK：
  - `aapt dump badging`：minSdk 24、targetSdk 36、versionName 2.0.0。
  - `zipalign -c -P 16 -v 4`：所有 `.so`（SQLite 依赖）16 KB 对齐检查通过。
  - 4 个 ABI 的 `libsqlc-ndk-native-driver.so` 的 PT_LOAD 段 `p_align` 均为 `0x4000`（16 KB），
    APK `extractNativeLibs=false`。
  - 可复现检查：`npm run verify:apk` 检查 APK 内 `.so` 的 ELF PT_LOAD 对齐，并执行 `zipalign -c -P 16`。
  - 在 Android 17 x86_64 模拟器（API 37，4 KB 页）安装启动成功；Cordova SQLite 打开 `NoteDatabase.db`，v2 迁移完成，首页列表查询正常。
- 发现并修复 Cordova `db.executeSql` 直接调用的回调签名问题（单参数结果/错误），修复启动卡在加载页。
- 移除 `App.vue` 手动 splash 调用，`config.xml` 改为核心自动隐藏启动屏；旧 `AutoHideSplashScreen=false` 导致启动屏停留的问题已解决。
- 旧 `file.js` 的 `cordova.plugins.permissions` 访问增加安全链式判断，避免缺少插件时启动阶段抛错。
- 构建后钩子改为只打印产物路径/大小，移除了自动 `cmd /c apk` 打开行为，并兼容无 `buildConfig` 的构建。
- 当前机器执行 Android 构建需要的本地环境（不写死到仓库）：
  - `JAVA_HOME=C:\Users\huangjing\.jdks\jbr-21.0.11`
  - `ANDROID_HOME=C:\Users\huangjing\AppData\Local\Android\Sdk`
  - PATH 前置 `C:\Users\huangjing\.gradle\wrapper\dists\gradle-8.14.3-all\10utluxaxniiv4wxiphsi49nj\gradle-8.14.3\bin`
  - 因本机网络无法下载 Gradle 8.14.2 分发包，构建时设置 `CORDOVA_ANDROID_GRADLE_DISTRIBUTION_URL=https://services.gradle.org/distributions/gradle-8.14.3-all.zip` 复用缓存；在联网环境使用 Cordova 默认 8.14.2 即可。

### Phase 2：数据层基础（已开始）

- 新增 v2 schema 迁移框架：`src/core/db/migrations.js`（`user_version`、事务批处理、v1→v2、旧逻辑删除转 `DeletedAt`、资源/设置表、索引、旧 `note_version` 处理）。
- 新增 SQL 适配器：
  - `src/platform/web/sqlJsDatabase.js`（Node 测试/未来浏览器 adapter 基础）
  - `src/platform/cordova/cordovaSqliteDatabase.js`（未来 `cordova-sqlite-storage` adapter）
- 新增领域错误、写队列、ID 分配、LIKE 转义、日期/纯文本转换辅助模块。
- 新增 repository：`noteRepository`、`knowledgeBaseRepository`、`categoryRepository`、`settingsRepository`。
- 新增 service：`NoteService`、`KnowledgeBaseService`、`CategoryService`、`SettingsService`；入口 `src/core/data/createDataLayer.js`。
- 已落实的业务语义：
  - 新笔记始终 `State=1`（待完成），完成只写 `State`；
  - 知识库/分类删除改用 `DeletedAt`，删除前校验空内容；
  - 分类路径通过 join 动态计算（不再以 `note.Category` 快照为准）；
  - 新建知识库 + 分类在单个 batch 中写入；
  - 搜索参数化并转义 `%`、`_`、`\`；
  - 列表支持状态、知识库、分类、日期、关键字、排序和分页；
  - 分页/状态筛选测试已覆盖。
- 自动化测试：`npm test` 通过（当前 2 个测试文件、12 个测试；迁移、回滚、CRUD、状态、分类路径、删除规则、设置、LIKE 搜索）。
- 新代码 `npx eslint src/core src/platform tests vite.config.mjs eslint.config.mjs` 通过。

### Phase 2b：浏览器启动、持久化与旧页面接入（已打通）

- 新增平台启动层：`src/platform/index.js`、`src/platform/web/*`、`src/platform/cordova/*`、`src/app/bootstrap.js`、`src/app/context.js`。
- 浏览器开发模式使用 sql.js（WASM）+ IndexedDB 持久化；`npm run dev` 可完整启动应用并读写数据。
- 应用在挂载 Vue 前完成平台初始化、数据库打开和 schema 迁移，页面不再存在数据库就绪竞态。
- App 启动初始化改为依赖 bootstrap 结果；移除了旧 `startupDatabase`、旧 SQLite 封装 `src/plugin/sqllite.js`、旧 `actions_bak.js` 和空 `request.js`。
- 旧 Vuex action 改为**过渡兼容门面**（`src/store/actions.js`）：保留旧页面所需的函数名和 PascalCase 行结构，但全部调用新服务层；后续页面迁移完成后删除该门面。
- 笔记完成/恢复已改走 `updateNoteCompletion`，不再用 `delNote(real:0)` 混用完成和删除语义；知识库删除仍按对象类型选择正确服务。
- 已确认旧页面（首页、添加/编辑笔记、知识库/分类、搜索、日历）可通过新数据层完成基本流程。
- 新增 Playwright 浏览器冒烟测试（使用本机 Chrome，无需另外下载浏览器）：`npm run test:e2e` 3/3 通过，覆盖启动、创建笔记并刷新持久化、创建知识库/分类并进入详情。
- 生产构建已确认不打包浏览器 sql.js adapter，仅打包 Cordova SQLite adapter。

### Phase 2c：资源存储基础（已建立）

- 新增 `resource` / `note_resource` 的 Repository 与 `ResourceService`，已接入应用 bootstrap：
  - 内容按 SHA-256 去重（`@noble/hashes`，不依赖 WebCrypto 安全上下文）；
  - 资源相对路径固定为 `images/<sha256>.<ext>` / `files/<sha256>.<ext>`；
  - 记录 MIME、字节数、原始文件名、创建时间；正文引用通过 `note_resource` 关联；
  - 提供导入 bytes/blob、读取、创建 blob URL、替换笔记引用、孤儿资源 GC 接口。
- 平台资源存储：
  - Web：IndexedDB 新增 `resources` store（数据库版本升至 2），供开发/测试；
  - Cordova：基于 File 插件在内部 `dataDirectory/resources` 读写，提供字节/Blob/blob URL 与删除能力。
- 新增资源层测试：`tests/core/resourceService.test.js`、`tests/platform/webResourceStore.test.js`，覆盖去重、路径安全、错误码、引用更新、GC、IndexedDB 往返。
- 当前单元/集成测试 102 个、浏览器 E2E 15 个，全部通过；`npm test` 已排除 Playwright 目录。
- 现有正文/附件迁移尚未执行：旧 `RichTextView` 仍写原始 HTML，需在 Tiptap 内容格式落地后接入资源 ID。
- 资源层接入后重新构建 Android APK 并在模拟器启动验证：Cordova 资源存储在 `files/resources` 下初始化成功，首页查询正常、无启动异常。

### Phase 3a：新内容格式、清洗与旧 HTML 转换（已建立）

- 定义新的 Tiptap 内容契约（HTML）：
  - 图片为自定义 `resourceImage` 节点：只存 `data-resource-id` / `data-source-url`，不存运行时 URL；
  - 附件为内联 `attachment` 节点：`data-resource-id`、`data-attachment-name`、`data-mime`；
  - 待办为 Tiptap TaskList/TaskItem（`data-type=taskList/taskItem`、`data-checked`）；
  - 站内笔记链接继续使用 `appnote:Id=<id>`，Tiptap Link 已配置允许 `appnote` 协议；
  - 支持标题、引用、列表、颜色、高亮、对齐、表格。
- 新增 `createContentExtensions()`，含 StarterKit（其中已含 Link/Underline）、TextStyle/Color/Highlight、TextAlign、Table 系列、TaskList/TaskItem、Placeholder、资源图片、附件。
- 新增 `createContentCodec()`：使用 Tiptap 的 `generateJSON/generateHTML/generateText` 做无编辑器视图的 schema 规范化与纯文本提取（不依赖 DOM 挂载）。
- 新增 `sanitizeContentHtml()`：DOMPurify 白名单清洗，限制协议（允许 http/https/mailto/tel/appnote 等），移除脚本、事件与危险 URL。
- 新增 `convertLegacyHtml()`：
  - `.checkdiv` → Tiptap TaskList/TaskItem（保留勾选状态与已有文字）；
  - `.uploadfile` → attachment 节点元数据；
  - `.appUrl` → `appnote:Id=` 链接；
  - `.photobox` 解包、旧图片转换为资源节点元数据；
  - `<font>`/背景色等旧内联样式转换为 color/mark；
  - 图片/附件通过可注入的异步 resolver 转成资源 ID；未解析项保留 source 元数据并标记为占位，不保留可执行的 `src`。
- 新增测试：`sanitize.test.js`、`legacyHtml.test.js`、`codec.test.js`，包含旧 HTML → 新 HTML → Tiptap schema 的端到端断言；该阶段共 25 个测试通过。
- 尚未做：编辑器/阅读器 Vue 组件、页面切换、内容迁移批次服务与旧文件系统 resolver；这些接入前不会改变当前运行页面的数据。

### Phase 3b：编辑器与阅读器组件（已建立，尚未接入页面）

- 新增 `NoteEditor.vue`：
  - 基于 Tiptap Vue 3，编辑内容只更新工具栏状态，不在每次 transaction 中序列化 HTML；保存时通过暴露的 `getHTML()` 获取；
  - 底部工具栏：撤销/重做、H1–H3、粗斜体/下划线/删除线、文字颜色、高亮、无序/有序/待办列表、引用；
  - 链接弹窗支持 http/https、mailto、tel、appnote 链接校验与编辑/删除；
  - “更多”面板：插入/编辑 3×3 表格、对齐、插入时间、清除格式；
  - 通过 NodeView 展示资源图片，资源缺失时显示占位；不把运行时 blob URL 写入文档。
- 新增 `NoteReader.vue`：
  - 渲染前 DOMPurify 清洗；
  - 异步解析 `data-resource-id` 图片为 blob URL，并在序列化时移除运行时 `src`；
  - 任务列表 checkbox 点击可切换并 emit 新 HTML；
  - 站内链接、外部链接、附件、图片点击分别 emit 事件，交由页面处理。
- 新增编辑器测试夹具与浏览器测试：
  - `tests/fixtures/editor-harness.html` / `.js`（仅开发测试用，不进入生产包）；
  - NoteEditor/NoteReader 组件单测；
  - 浏览器工具栏格式化测试；
  - 500 KB Word 风格 HTML 粘贴基准：当前无头 Chrome 约 336 ms，DOM 约 7,700 节点；设置 5 s 回归阈值用于捕获严重退化。
- 当前暂未实现：笔记引用选择器、把粘贴图片落地为资源、旧内容在编辑/阅读页的双格式切换、旧内容/资源的完整迁移。页面仍使用旧编辑器，不会误写新格式。

### Phase 3c：图片/附件插入、资源解析与引用同步（编辑器侧完成）

- 平台媒体能力：
  - Web：隐藏 `<input type="file">` 选择图片/文件、`capture` 拍照、`fetch` 下载网络图片；
  - Cordova：`cordova-plugin-camera` 相册/拍照、`fileChooser + FilePath + Cordova File` 读文件、旧 `Downresource` 下载网络图片；
  - Cordova 侧目前复用旧插件，后续由 `cordova-plugin-note-native` 的 SAF/MediaStore/HTTPS 下载替换。
- `NoteEditor` 新增“插入图片或附件”面板：相册图片、拍照、网络图片、文件附件。
- 图片导入经 SHA-256 去重写入资源存储，正文只插入 `resourceImage` 节点；附件插入内联 attachment 节点。
- 浏览器 E2E 已验证：
  - 通过文件选择器插入 PNG → 资源节点渲染为 blob URL；
  - 序列化后的 HTML 只保留 `data-resource-id`，不含运行时 `src`；
  - 文件附件插入并显示文件名；
- 当前 9 个浏览器 E2E 全部通过。
- 新增 `extractResourceIds()`：从正文提取、去重资源 ID；
- `ResourceService.syncNoteReferencesFromHtml(noteId, html)`：保存正文后同步 `note_resource`，过滤不存在的资源 ID；6 项资源服务测试通过。
- 新增 NoteReader 真实资源解析测试：图片能解析为运行时 blob URL，保存序列化时自动移除。
- 页面保存会调用 `syncNoteReferencesFromHtml` 维护资源引用关系。

### Phase 3d：AddNote / ViewNote 双格式接入

- 新增 `AddNoteEditorView.vue`，作为新格式笔记/新笔记的编辑页：
  - 标题输入、分类路径显示、NoteEditor 滚动区与底部工具栏；
  - 支持 `Id` 编辑、`cpId` 复制、`aId`/`CyId`/`NCId` 位置上下文；
  - 保存时写入 `ContentVersion=1`，创建或更新后同步 `note_resource`，提交列表刷新；
- 新笔记固定 `State=1`（由 NoteService 保证）。
- 仅包含图片/附件/空待办的笔记不再因纯文本为空而被误拒绝（`hasMeaningfulContent`）。
- `AddNoteView.vue` 改为路由壳：
  - `ContentVersion >= 1` 使用新编辑器；
  - `ContentVersion = 0` 继续渲染原 `AddNoteLegacyView`；
  - 加载/错误状态有明确展示与返回入口。
- `ViewNoteView.vue` 支持双阅读器：
  - `ContentVersion >= 1` 使用 `NoteReader`；
  - `ContentVersion = 0` 保留旧 `RichTextView`；
  - 新阅读器页面内链接、站内引用、图片预览、外部链接已接事件；
  - 勾选任务后通过 `NoteService.updateContent` 保存正文并同步资源引用；
  - 新阅读器使用 `richTextID` 作为节点 id，兼容现有截图入口（长截图升级阶段重写）。
- Vuex 过渡门面补充 `ContentVersion`，让旧详情页可以判断阅读器类型。
- `AddNote` / `ViewNote` 路由改为按需加载：首页启动包从约 1.26 MB 降到约 742 KB（minified）；编辑器与迁移转换共用 Tiptap 依赖 chunk（约 451 KB），仅进入编辑器或首次需要内容迁移时加载（后续 Phase 4a 继续拆分到约 331 KB）。
- 新增浏览器 E2E：
  - 新建笔记 → 首页列表 → 阅读器 → 编辑 → 保存 → 返回阅读器；
  - 在新建页插入图片 → 保存 → 阅读器显示资源图片；
  - 阅读器勾选任务 → 刷新 → 状态保留。
- 当前新笔记已实际走 Tiptap；旧笔记在迁移完成前仍走旧编辑器，不会误标为新格式。
- 后续已补齐新阅读器附件打开/分享/下载；旧数据与旧正文迁移、资源回收调度也已完成。

### Phase 3e：粘贴图片转资源与笔记引用选择器

- 编辑器粘贴管线：
  - 只有剪贴板包含 `<img>` HTML 或文件时才接管，纯文本粘贴继续走 ProseMirror 默认快速路径；
  - 复用旧 HTML 转换器导入图片：支持 `data:`、`blob:`、HTTP/HTTPS；
  - 图片按资源服务导入并写入 `resourceImage`，不保留运行时 `src`；
  - 非图片剪贴板文件转为附件节点；与 HTML 图片相同 SHA 的资源会去重；
  - 导入失败保留占位并汇总提示，文本不会丢失。
- 编辑器插入面板新增“插入笔记引用”：
  - 弹出笔记选择器，支持标题/正文搜索；
  - 选择后插入 `appnote:Id=<id>` 链接，显示笔记标题；
  - 选择器请求带序号保护，输入会 debounce。
- 新增测试：
  - `dataUrlToBlob` 单测（base64、URL 编码、异常输入）；
  - E2E：粘贴带 data URL 图片的 HTML → 资源节点、正文保留、无 `<img src>`；
  - E2E：笔记选择器插入站内引用链接。

### Phase 2c-2a：原生桥与旧数据库复制（已完成）

- 新建项目自有插件 `android_plugins/cordova-plugin-note-native`：
  - 插件 ID `cordova-plugin-note-native`，JS 桥 `window.NoteNative`；
  - 首期实现 `prepareLegacyDatabase`：在 v2 数据库打开前，将旧
    `getExternalFilesDir()/NoteDatabase.db` 复制到 `getDatabasePath()/NoteDatabase.db`；
  - 同时复制可能存在的 `-wal` / `-shm` 文件；
  - 仅当旧库存在、非空且目标库不存在时复制；旧库保留用于回滚和诊断。
- `bootstrapApp()` 在打开新数据库前调用 `platform.prepareLegacyData()`。
- Vuex 旧编辑器的 `updateNote` 显式写 `ContentVersion=0`，避免旧格式保存误标为新格式。
- 新增 `scripts/android/make_legacy_fixture.mjs`，生成无 `user_version` 的 v1 结构数据库及旧图片/附件样例。
- 模拟器端到端验证（Android 17 / API 37，4 KB 页）：
  - 安装 `app-debug.apk` 后预置旧外部目录数据库和图片/附件；
  - 启动后首页显示迁移过来的两条旧笔记；
  - 从设备拉取内部 `NoteDatabase.db` 验证：`user_version=2`，`note` 表已有
    `DeletedAt/PlainText/ContentVersion` 列，旧笔记 `ContentVersion=0`，数据完整；
  - 说明旧 DB 复制和数据库迁移链路已打通，尚未执行旧 HTML/附件内容转换。

### Phase 2c-2b：旧正文与旧资源内容迁移（已打通）

- 新增内容迁移核心：
  - `NoteRepository.listPendingContentMigration()` / `countPendingContentMigration()`；
  - `migratePendingLegacyNotes()` 按 ID 批次转换 `SType=0` 且 `ContentVersion=0` 的笔记；
  - 旧 HTML 经 `convertLegacyHtml()` + Tiptap codec 规范化，写入 `Content/PlainText/ContentVersion=1` 并同步 `note_resource`；
  - 最终提交在共享写锁内重新读取原正文并校验，若迁移期间旧编辑器已保存则返回 `skipped`，避免覆盖用户修改。
- 新增后台调度：
  - App 首屏启动后延迟检查是否存在待迁移笔记；
  - 存在时才动态加载 Tiptap codec 迁移 chunk，按 10 条一批并让出事件循环；
  - 当前运行记录仅在控制台输出，尚未做迁移进度 UI。
- 新增 Cordova 旧文件读取：
  - 原生插件新增 `readFileBase64`，由 Java 直接读取旧外部文件/`content://`，绕过旧 filechooser/filepath/file 插件在 scoped storage 下的限制；
  - 单文件上限 64 MB，超限文件保留占位；
  - JS 侧提供 Cordova File API 回退，并处理旧路径前缀变化。
- 修复 Cordova 资源图片显示：
  - Cordova File 插件返回的 File 未必可被 WebView 的 `URL.createObjectURL` 接受；
  - `CordovaResourceStore` 现在从字节重建真实 Blob，并应用资源 MIME；
  - CSP 增加 `blob:` 允许图片来源。
- 模拟器端到端验证（重新安装、预置 v1 数据库与应用 UID 下的旧图片/附件）：
  - 迁移完成后两条旧笔记 `ContentVersion=1`；
  - `resource` 表 2 条、`note_resource` 2 条；
  - 内部资源目录生成对应图片和 PDF 文件；
  - 打开迁移后的笔记，新阅读器可显示待办、附件、站内链接和资源图片；
  - 记录页面 DOM 中的图片 `src` 为 `blob:`，`naturalWidth/naturalHeight=1`。
- 已知边界：旧知识库描述不参与本次内容迁移；读取失败的文件会保留 `data-source-url` 占位；64 MB 以上旧附件当时不迁移。
  后续 2026-12-22 已通过原生流式直写和本地占位后台修复解决本地旧附件，并在设置页提供远程旧网页图片重试。

### Phase 1b-2a：原生生物识别与剪贴板替换（已完成）

- `cordova-plugin-note-native` 新增：
  - `isBiometricAvailable` / `biometricAuthenticate`：基于 `androidx.biometric:biometric:1.1.0`；
  - API 30+ 使用强生物识别，较旧系统按版本使用弱生物识别并支持设备凭据回退；
  - 取消、错误、锁定等结果映射为 `code/systemCode/message` 返回 JS；
  - `copyText` / `pasteText` / `clearClipboard`。
- JS 适配层：
  - `src/plugin/fingerprint.js` 优先使用原生生物识别，移除旧插件回退；
  - `src/plugin/clipboard.js` 优先使用原生剪贴板，浏览器开发环境回退到 `navigator.clipboard`。
- 已卸载并从 `package.json` 移除：
  - `cordova-plugin-android-fingerprint-auth`；
  - `cordova-clipboard`；
  - 删除过期的 `plugins/browser.json`，修复 Cordova 插件依赖解析失败。
- 模拟器验证：
  - 重新构建并安装 Android Debug APK 后应用正常启动；
  - 旧指纹/剪贴板插件全局对象已不存在；
  - 通过原生接口写入并读回剪贴板文本成功；
  - 模拟器未录入生物识别凭据，可用性检查返回不可用（status=11），因此提示弹窗路径尚未做真实身份验证验收。

### Phase 1b-2b：SAF 文件选择与原生 HTTPS 下载（部分完成）

- `cordova-plugin-note-native` 新增：
  - `pickFiles`：Android SAF `ACTION_OPEN_DOCUMENT`，支持 MIME 过滤、多选候选与 URI 元数据；
  - `downloadFile`：Java 端 HTTPS 下载，手动校验重定向目标必须仍为 HTTPS，限制 64 MB，
    返回 base64、文件名、MIME 与大小。
  - `openFile` / `shareFile`：通过 FileProvider 授权临时读取 `content://`，启动系统打开/分享选择器；
  - FileProvider 暴露应用 files/cache 和外部 files/cache 路径，未导出 Provider。
- 新编辑器媒体路径切换到原生实现：
  - 相册图片改走 SAF（拍照仍用相机插件）；
  - 文件附件改走 SAF；
  - 网络图片改走原生 HTTPS 下载；
  - 网络图片输入与提示改为仅接受 HTTPS；
  - 新阅读器点击附件会使用原生 `openFile` 打开资源文件；
  - 旧 `fileOpener` 适配优先使用原生打开；
  - 旧 filechooser/FilePath/Downresource 路径和旧编辑入口已在 1b-2c 移除。
- 模拟器验证（API 37）：
  - 在 Downloads 放置测试文件后通过原生 SAF 选择，得到
    `content://com.android.providers.downloads.documents/...` 与正确名称/MIME；
  - 使用 `readFileBase64` 读回 23 字节成功；
  - 原生 HTTPS 下载 `https://example.com/` 成功返回 577 字节 HTML；
  - 对迁移后的 PDF 资源调用原生 `openFile` 返回成功，FileProvider URI 转换和系统 Intent 启动路径可用；
  - 应用启动无异常。
- 新增适配层单测，覆盖 SAF 图片选择、取消、HTTPS 下载与 HTTP 拒绝。
- 当时的 MediaStore/SAF 导出、权限插件替代和安全源切换已在后续阶段完成。

### Phase 1b-2c：旧编辑器退场、按需转换与旧文件插件清理（已完成）

- 删除旧版笔记页面与富文本组件：`AddNoteLegacyView.vue`、`RichTextView.vue`、旧 `camera.js`；
  `AddNote` 和 `ViewNote` 现在只使用 Tiptap 编辑器与新的阅读器。
- 新增按需转换：
  - 核心层抽出单篇 `migrateLegacyNote()`，后台批处理与按需转换共用同一套转换和原子提交逻辑；
  - 应用层新增 `migrateLegacyNoteOnDemand(noteId)`，动态加载 Tiptap 转换依赖；
  - 打开 `ContentVersion=0` 的旧笔记时，`AddNote`、`ViewNote` 会先显示“正在转换旧笔记”，
    转换完成后重新加载并渲染新编辑器/阅读器；后台迁移调度继续保留。
  - 模拟器验证：将笔记重置为 `ContentVersion=0` 后打开阅读器，转换后正文正常显示；
    打开编辑器路径同样自动转换并进入 Tiptap。
- 修复 `ViewNote` 重复加载：
  - 旧 `onUpdated` 在每次响应式更新后重新请求笔记，新增“先置加载状态”后形成循环；
  - 改为监听 `route.query.Id` / `route.query.date`，并移除 `updateNote` 过渡 action。
- 知识库保存修复：
  - `AddCategoryView` 原先借调 `updateNote` 更新知识库，现改为独立的 `updateKnowledgeBase` action；
  - 模拟器通过知识库编辑页修改标题/描述并确认保存，重新查询得到新值。
- 旧文件插件退场：
  - 卸载 `cordova-plugin-filechooser`、`cordova-plugin-filepath`、`cordova-plugin-downresource`、
    `cordova-plugin-file-opener2`，删除本地 Downresource 插件源码；
  - `cordovaMedia` 删除旧选择/路径/下载回退，`file.js` 收敛为截图和原生 `fileOpener`；
  - `cordova-plugin-android-permissions` 暂时保留，仅用于旧截图导出，待长截图改造替换。
- 回归结果：单元/集成测试 42 个、浏览器 E2E 12 个（新增知识库编辑用例）；API 37 模拟器完成上述按需转换与知识库编辑验证。

### Phase 1b-2d：CSP、网络配置、权限清理与锁屏设置迁移（已完成）

- CSP 收紧：
  - `index.html` 不再写死宽松策略，由 Vite 插件按开发/生产模式注入；
  - 生产策略：`script-src 'self' 'wasm-unsafe-eval'`、`style-src 'self' 'unsafe-inline'`、
    `img-src 'self' data: blob:`、`font-src 'self' data:`、`media-src 'self' blob:`、
    `connect-src 'self'`、`object-src 'none'`、`frame-src 'none'`、`base-uri 'self'`、`form-action 'self'`；
  - 开发模式额外允许 Vite HMR 的本地 WebSocket 和浏览器适配器所需的远程 HTTPS 资源；
  - `'wasm-unsafe-eval'` 仅用于浏览器测试适配器的 SQL.js WebAssembly，不再使用 `'unsafe-eval'`。
- Android 网络与权限：
  - `network_security_config` 改为禁止明文流量，只信任系统 CA；
  - 移除 `requestLegacyExternalStorage`、`REQUEST_INSTALL_PACKAGES`、`REQUEST_DELETE_PACKAGES`、
    `READ_MEDIA_IMAGES`、`READ_MEDIA_VIDEO` 以及 `allowFileAccessFromFileURLs` /
    `allowUniversalAccessFromFileURLs` 偏好；
  - 重新生成 Android 平台工程以清除旧的 Manifest 残留，最终清单只保留 INTERNET、
    ACCESS_NETWORK_STATE、CAMERA、USE_BIOMETRIC。
- 应用锁设置迁移：
  - 新增 `migrateLegacyWebSettings()`，在仍使用旧 `file://` 源时把 `openFingerprint`
    迁入 `app_setting`，并写入迁移标记、删除旧 localStorage 键；
  - `App.vue` 与 `SettingView.vue` 改为读写数据库设置；
  - 开启锁屏前检查生物识别/设备凭据可用性，不可用时拒绝开启并恢复开关；
  - 新增 3 个单元测试覆盖迁移、标记防重复覆盖和无旧值场景。
- 验证：
  - 单元/集成测试 45 个、浏览器 E2E 12 个通过；
  - API 37 模拟器在生产 CSP 下启动、打开迁移后的笔记、读取附件资源正常；
  - 在禁止明文流量后，原生 HTTPS 下载 `https://example.com/` 仍成功；
  - 模拟器未录入生物识别时，设置页开关拒绝开启并提示错误；
  - 单元测试全部通过，Android Debug APK 重新构建并安装成功。
- 安全源切换和直接升级用户的旧 localStorage 迁移在 1b-2e 完成；截图权限插件与旧截图导出已在 Phase 5 替换。

### Phase 1b-2e：安全源切换与旧 file 源存储桥接（已完成）

- 从 `config.xml` 移除 `AndroidInsecureFileModeEnabled`，Cordova WebView 改为从
  `https://localhost` 加载。
- `cordova-plugin-note-native` 新增 `readLegacyOriginStorage`：
  - 在主 WebView 之外创建 1x1 不可见 WebView，仅加载本地 `legacy-origin-storage.html`；
  - 允许文件访问和 DOM Storage 以读取旧 file 源 localStorage，禁用网络加载；
  - 通过 `@JavascriptInterface` 返回所有键值，10 秒超时后回收 WebView。
- 应用启动时新增 `copyLegacyOriginStorage()`：
  - 切到 https 后读取旧 file 源存储，仅复制 `openFingerprint` 和 `cy_*`（分类树展开状态）；
  - 写入独立标记 `legacyOriginStorageCopiedV1`，不会覆盖已有数据库设置；
  - 先复制旧源存储，再执行锁屏设置迁移；桥接失败或不支持时跳过该次设置迁移，保留下次重试；
  - 旧 file 源存储只在 local `file://` 构建和直接升级场景中被读取。
- 模拟器 API 37 验证：
  - 安全源下 `location.protocol === 'https:'`，地址为 `https://localhost`；
  - 旧 file 源设置的探针 `openFingerprint=true` 和 `cy_legacy_probe` 被桥接读取；
  - 新源 localStorage 中保留了 `cy_legacy_probe`，`openFingerprint` 被迁移逻辑移除；
  - 笔记阅读器、迁移后内容、数据库和内部资源目录正常，原生 HTTPS 下载仍成功。
- 回归结果：单元/集成测试 47 个、浏览器 E2E 12 个；Android Debug APK 构建并安装成功。

### Phase 4a：应用内 ZIP 备份/恢复 MVP（部分完成）

- 引入 `fflate`，在 `src/core/backup/` 实现备份格式与应用锁无关的归档逻辑：
  - ZIP 包含 `manifest.json`、`database.json` 和 `resources/...`；
  - 导出 `note`、`note_category`、`resource`、`note_resource`、`app_setting` 五张表；
  - 恢复时先校验资源 SHA-256/大小，再在共享写锁和单个数据库事务内替换数据；
  - 失败时数据库事务回滚；已写入的新资源文件只可能成为孤儿文件，不会破坏当前数据。
- 平台能力：
  - Cordova：`CordovaBackupFiles` 管理应用内备份目录；新增原生 `exportFile`（SAF 创建文档）与
    `copyContentUriToCache`（SAF 选中文件复制到缓存），手动导出/导入不走 base64 大文件桥；
  - Web：IndexedDB 备份存储 + 文件选择/浏览器下载；
  - 设置页新增“自动备份 / 立即备份 / 从文件恢复”入口，可查看并恢复最近自动备份。
- 自动备份：
  - App 启动约 3 秒后检查一次，仅 Cordova 执行；比较最新自动备份的 UTC 时间戳，间隔不足 24 小时跳过；
  - 成功后保留最近 7 份，清理更旧的 `auto-*.zip`；页面关闭后不存在后台任务；
  - 文件名使用 UTC 毫秒时间戳，避免时区与排序歧义。
- 安全源刷新修复：
  - Cordova 的 https asset loader 不提供 SPA 回退，历史模式下在 `/Setting` 刷新会加载失败；
  - 路由改为 `createWebHashHistory`，安全源下页面刷新和恢复后的重新加载均可正常回到应用。
- CSP 图标字体修复：
  - Vant 图标字体 CSS 含远程 `at.alicdn.com` 回退，收紧 CSP 后产生告警；
  - 构建时移除该远程回退，图标使用 CSS 内嵌 woff2；生产 CSP 无需放开第三方字体域名。
- 启动包拆分：
  - 知识库详情页（Ant Design Vue Tree）改为路由按需加载，全局 Tree 注册和 Ant Reset 样式移入该页面；
  - 主入口 chunk 约 331 KB（minified），CategoryDetailView chunk 约 171 KB，Tiptap 依赖 chunk 约 451 KB。
- 验证：
  - 单元/集成测试 52 个、浏览器 E2E 12 个通过；
  - API 37 模拟器验证：首次启动自动生成 `auto-*.zip`；设置页显示自动备份时间；
    手动导出 ZIP 到 Downloads 成功；既能从自动备份恢复，也能从 SAF 选择 ZIP 恢复并重新加载；
    恢复后临时添加的笔记被正确移除。
- 当时仍待完成；旧版 ZIP/文件夹导入、恢复前回滚快照、跨 schema 备份兼容以及恢复后资源清理/资源 GC 调度
  已在后续小节实现，备份压缩优化见 Phase 4f，进一步性能验证仍待继续。

### Phase 4b：旧版应用 ZIP 与文件夹导入（已完成）

- 新增核心识别 `src/core/backup/legacyImport.js`：在 ZIP 中定位旧版 `NoteDatabase.db`，推导旧文件根目录，
  过滤 `-wal/-shm` 与 macOS 元数据，并拒绝缺少数据库、多个数据库及路径穿越的文件。
- 导入流程 `src/app/legacyBackupImport.js`：
  - 使用新的原生 `copyFileToDatabase` 将旧数据库复制为临时数据库文件，通过独立的
    `CordovaSqliteDatabase` 连接校验并离线执行 `runMigrations`；
  - 读取迁移后的 `note` / `note_category`，补全旧笔记的 `PlainText`；当前 `app_setting` 原样保留；
  - 在替换当前数据前自动生成一份当前格式的安全自动备份，并遵守现有 7 份保留策略；
  - 将 ZIP 中的旧文件按原相对路径写入当前 `externalDataDirectory`，随后在共享写锁和单个事务内替换
    `note`、`note_category`、`resource`、`note_resource`；
  - 重新加载后，旧笔记继续走既有的后台/按需内容转换，把旧图片和附件导入应用私有资源目录。
- 新增设置入口“从旧版备份恢复”，使用既有 SAF 文件选择；导入完成会提示笔记数量并重新加载。
- 旧版文件夹：新增原生 `pickLegacyFolderZip`，通过 `ACTION_OPEN_DOCUMENT_TREE` 选择目录后用
  `DocumentsContract` 递归读取，按原相对路径写入应用缓存 ZIP（限制 20,000 个文件、512 MB、32 层），
  JS 读取后复用同一识别/导入流程；设置页新增“从旧版文件夹恢复”，同样保留当前设置。
- 验证（API 37，真实 SAF 选择器）：
  - 导入含 2 条旧笔记、旧图片和旧 PDF 附件的 ZIP；
  - 通过目录树选择 `/sdcard/Download/legacy-folder`，同样成功导入 2 条旧笔记及图片/附件；
  - 首页只剩导入的 2 条旧笔记，旧笔记随后转换为 `ContentVersion=1`，图片和附件分别生成资源记录；
  - 旧图片/附件文件进入应用私有 `files/resources/images|files/`，临时数据库与缓存文件已清理；
  - 导入前自动生成安全快照：ZIP 路径为 `auto-20261221-144118629.zip`，文件夹路径为
    `auto-20261221-150216649.zip`；导入后缓存临时 ZIP 和临时数据库均已清理。
- 待继续：大批量导入/导出进度仍需补；备份压缩优化见 Phase 4f。
- 2026-12-22 后续：大文件旧版导入已改为原生流式提取，直接识别旧版应用数据目录；见“旧版备份/文件夹导入大文件修复”节。

### Phase 4c：恢复前回滚快照（已完成）

- `src/app/backupManager.js` 的 `restoreFromBytes()` 在替换数据前调用 `runAutoBackup()`，为手动恢复和
  自动备份恢复生成当前格式的回滚快照；快照创建失败会中止恢复，不静默跳过。
- 验证（API 37）：在自动备份列表选择一个文件恢复，恢复前新增
  `auto-20261221-150406734.zip`，恢复完成后应用重新加载，原自动备份仍可列出。
- 当前格式的备份兼容性由 Phase 4e 补齐。

### Phase 4d：恢复后资源清理与资源 GC 调度（已完成）

- `restoreBackupArchive()` 在事务提交后比较恢复前后的 `resource.RelPath`，删除旧数据库跟踪但新数据不再引用的
  资源文件；清理失败只记录在结果的 `cleanupFailures` 中，不回滚已成功的恢复。
- 旧版 ZIP/文件夹导入在替换数据后删除切换前的私有资源文件；当前数据已由导入前的安全自动备份覆盖。
- 新增 `src/app/resourceGcScheduler.js`：
  - App 启动并在路由就绪后约 8 秒调度，一次进程只运行一次；
  - 用 `app_setting.resourceGcLastRunAt` 限制 24 小时一次；
  - 清理创建超过 24 小时且没有任何 `note_resource` 引用的资源，每次最多 200 个；
  - 同时扫描存储目录，清理没有任何 `resource` 数据行的历史孤儿文件，每次最多 200 个；
  - 不创建后台常驻任务，只依赖共享写锁，避免与应用内导入/恢复并发。
- 存储列举能力：Cordova 资源存储新增递归 `listPaths()`，Web 资源存储使用 IndexedDB `getAllKeys()`；
  `ResourceRepository.listAllRelPaths()` 提供当前被数据行跟踪的路径集合。
- GC 重试：`listOrphans()` 不再过滤 `DeletedAt` 行，避免删除文件失败的资源被标记后永久跳过后续清理。
- 测试：`backupArchive.test.js` 覆盖恢复后旧资源文件删除；`resourceGcScheduler.test.js` 覆盖 24 小时间隔、
  24 小时保留期和 limit 参数；`resourceService.test.js` 覆盖无数据行文件的清理和删除失败后的重试；
  `cordovaResourceStore.test.js` 覆盖嵌套资源路径列举。
- 设备验证（API 37）：在 `files/resources/images/` 放入无数据行的 `untracked-gc-test.png`，
  将 `resourceGcLastRunAt` 置 0 后启动；调度运行后该文件被删除，已跟踪的图片资源保留。
- 说明：旧 `externalDataDirectory` 中的 v1 导入源文件仍保留为迁移/诊断源，不属于应用私有资源存储 GC。
- 无（备份兼容性已在 Phase 4e 实现）。

### Phase 4e：跨 schema 备份兼容（v1→v2）

- `parseBackupArchive()` 现在接受 `schemaVersion` 在 1 到当前版本之间的备份：
  - 当前 v2 备份保持原有严格表/字段校验；
  - v1 备份按 v1 表结构（`note`、`note_category`，可选的 `note_version` 被忽略）校验后转换为 v2：
    - 补 `DeletedAt`、`PlainText`、`ContentVersion=0`；
    - v1 知识库/分类的 `State=0` 转换为 `DeletedAt` 时间戳并恢复 `State=1`；完成笔记的 `State=0` 保持不变；
    - 缺失的 `resource`、`note_resource`、`app_setting` 以空表恢复。
  - 版本不一致、高于当前版本或缺少当前版本迁移函数时拒绝恢复。
- 新增单元测试构造 v1 ZIP 备份并走完整恢复，验证已完成笔记、已删除知识库/分类、表替换和清理后的当前数据。
- 仍未做的部分：未来 schema 版本需要在 `migrateBackupTables()` 增加对应迁移函数；v1 备份中的旧 HTML 内容在恢复后继续走既有
  `ContentVersion=0` 后台转换。

### Phase 4f：备份压缩策略优化

- `createBackupArchive()` 对资源条目使用按文件压缩策略：
  - 已压缩 MIME（JPEG/PNG/WebP/GIF/HEIC/AVIF、音频/视频、PDF、ZIP/gzip/7z/RAR）以 ZIP store（level 0）写入，避免大附件被重复 deflate；
  - 其他资源、`manifest.json` 和 `database.json` 继续使用默认 deflate。
- 新增单元测试：备份包含 `image/png` 和 `text/plain` 资源时，解压过滤回调可分别观察到压缩方法 0 和 8；
  现有备份/恢复往返、资源校验和迁移测试继续通过。
- 待继续：大备份的进度提示、进一步性能基准验证和压缩比调优。

### Phase 5：长截图升级（已完成主体）

- 删除旧 `cutImage`/`saveImage` 和 `cordova-plugin-android-permissions`；`src/plugin/file.js` 只保留
  原生 `fileOpener`。
- 新增 `src/plugin/longScreenshot.js`：
- 截图前等待字体和内容图片就绪，使用 `html2canvas-pro` 对阅读器内容按 1200 CSS 像素高度分段渲染
  （2026-12-22 后续改为 1200–2400 CSS 像素自适应分段，见后文）；
  - 长图模式按最终像素上限动态选择缩放比例，内容过长时提示改用 PDF；
  - 分段 JPEG 写入应用缓存，原生插件完成合成，不再在 JS 中创建超长画布；
  - 支持“保存为长图”和“导出 PDF”，导出后在缓存中清理临时文件。
- 原生新增：
  - `composeLongImage`：逐段回放位图到最终长图并压缩为 JPEG；
  - `createPdfFromImages`：每段生成一页 PDF，使用 `PdfDocument` 输出；
  - `saveFileToMediaStore`：Android 10+ 写入
    `Pictures/NoteApp`（图片）或 `Download/NoteApp`（PDF），Android 7–9 自动退回 SAF 导出。
- 界面：ViewNote 的“笔记截图”入口改为“导出长截图”，再选择“保存为长图”或“导出 PDF”。
- 进度反馈：`exportLongScreenshot()` 支持 `onProgress`，ViewNote 显示分段渲染、合成和保存进度覆盖层；
  进度文案映射在 `src/app/longScreenshotProgress.js`，并新增插件和文案单元测试。
- 模拟器验证（API 37，70 节超长笔记）：
  - 成功生成 728×21958 的长图，保存到 `/sdcard/Pictures/NoteApp/`；
  - 成功生成 10 页 PDF，大小约 7.98 MB，保存到 `/sdcard/Download/NoteApp/`；
  - 人工检查长图从第 1 节到第 70 节完整，无重复或截断。
- 进度设备验证（API 37，30 节、内容高度 8264 CSS px、7 个渲染分段）：覆盖层依次显示准备、分段 1/7 至 6/7、
  合成、保存；导出成功并提示“长截图已保存到相册”，保存文件为 742×16528 JPEG。
- 当时的待继续项：压力场景下分段渲染耗时约 40–45 秒，后续可调整分段策略优化；Android 7–9 的 SAF
  回退仍需设备矩阵验证。分段策略已在 2026-12-22 后续优化，见后文。

### Phase 6a：应用锁启动门禁与后台重入

- `src/App.vue` 增加全屏启动检查层和锁屏覆盖层：
  - 开启 `openFingerprint` 时，启动阶段先隐藏内容，生物识别成功后才开始路由、自动备份和资源 GC 调度；
  - 验证取消、失败或设备无可用生物识别时不再直接退出，而是保留锁屏并提供“验证身份”和“退出应用”；
  - 返回应用时读取最新设置，后台停留超过 30 秒才重新验证，30 秒内短暂切换不重复弹窗；
  - 锁屏层覆盖整个路由和底部导航，取消验证不会显示笔记内容。
- 新增 `src/app/appLockPolicy.js`，封装 30 秒重入宽限期和生物识别错误到用户提示的映射。
- 设备验证（API 37）：
  - 失败路径：临时将 `openFingerprint` 设为 `true`，无可用生物识别/设备凭据时显示锁屏且不显示笔记内容，
    提供重试/退出入口；
  - 成功路径：为模拟器设置 PIN 后，通过 BiometricPrompt 的设备凭据入口输入 PIN，锁屏覆盖层消失并正常进入首页；
    测试后恢复 `openFingerprint=false` 并清除模拟器 PIN。
  - 后台重入：解锁进入首页后按 Home 退到后台 35 秒，再返回应用；应用进程 PID 保持不变，锁屏覆盖层重新出现并调起
    BiometricPrompt，输入 PIN 后再次解锁；测试后恢复 `openFingerprint=false` 并清除模拟器 PIN。
  - 指纹路径：在模拟器设置中登记 1 枚虚拟指纹（PIN 保护），将 `openFingerprint` 设为 `true` 后启动；
    通过 `adb emu finger touch` 模拟触摸完成 BiometricPrompt 指纹认证，锁屏覆盖层消失并进入首页；
    验证后恢复 `openFingerprint=false`，清除 PIN 并确认已登记指纹数为 0。
- 待继续：真机上的设备凭据/指纹与后台重入验证；截屏/最近任务保护已在后续“应用锁截屏与最近任务保护”中补齐。

### Phase 6b：新建/编辑笔记的分类选择器（已完成）

- `src/views/notes/AddNoteEditorView.vue` 的分类标签改为按钮，打开 Vant ActionSheet 分类选择器：
  - 加载当前未删除的知识库及其分类；
  - 选项包含“未分类”、“知识库/未分类”和“知识库/分类”；
  - 标记当前位置为“当前”，选择后立即更新编辑页位置；
  - 保存时继续通过既有 `parentId` / `categoryId` 校验与落库。
- 新增 `src/app/noteLocationOptions.js` 统一构造分类选项，补充单元测试；浏览器 E2E 新增
  “新建笔记选择知识库分类”用例。
- 验证：单元/集成测试 64 个、浏览器 E2E 13 个通过；API 37 WebView 实际加载
  “设备分类测试库/未分类、设备分类测试库/设备分类甲”选项并成功选择。
- 已知限制：分类选项为扁平列表，暂不支持移动已有笔记的拖动排序或树形多级分类；知识库/分类本身仍是两级结构。

### Phase 6c：笔记删除与完成状态分离（数据语义已完成）

- `NoteRepository` 新增 `softDelete(id, timestamp)`；`NoteService.deleteNote()` 改为写入 `DeletedAt`，不再物理删除笔记行。
- 完成状态继续使用 `State`（1=待完成，0=已完成），删除只改 `DeletedAt`；笔记列表、搜索、分类/知识库计数继续过滤
  `DeletedAt = 0`。
- 资源引用 `note_resource` 在软删除时保留，便于后续回收站恢复；因此被软删除笔记引用的资源暂不会被 GC 回收。
- 验证：单元/集成测试 65 个通过；API 37 上将笔记设为已完成（State=0）后删除，数据库保留该行并写入 DeletedAt，
  可见查询数量为 0，`getNoteById` 返回空对象。
- 后续已由 Phase 6d 实现回收站/恢复/永久删除；分类/知识库删除只统计未删除笔记，恢复时若父级/分类已失效，
  `restoreNote()` 会将笔记回退到未分类。资源清理仍由后续 GC 完成。

### Phase 6d：已完成与回收站视图

- 数据层新增：
  - `NoteRepository.listDeleted()` / `restore()` / `permanentlyDelete()`；
  - `NoteService.listDeletedNotes()`；`restoreNote()` 在父级/分类失效时回退到未分类；`permanentlyDeleteNote()`
    只允许永久删除回收站中的笔记，资源引用随外键级联删除。
- 新增 `src/views/notes/NoteArchiveView.vue`（路由 `/Archive`，通过 `NewNote` 覆盖层打开）：
  - “已完成”页支持打开笔记、恢复为待完成；
  - “回收站”页支持恢复和带确认的永久删除；
  - 设置页新增“已完成”“回收站”入口，分别以 `tab=completed` / `tab=trash` 打开。
- 验证：单元/集成测试 67 个、浏览器 E2E 14 个通过；`archive.spec.js` 覆盖从设置页进入两个 Tab、
  恢复已完成笔记、恢复回收站笔记和永久删除确认流程。
- API 37 设备验证：设置页可进入“笔记管理”，已完成/回收站两个 Tab 能展示对应笔记并显示恢复/永久删除操作。
- 待继续：列表尚无分页/加载更多，永久删除后的资源文件等待后续 GC 清理。

### Phase 6e：搜索分页验证与 TabBar 路由 meta

- 搜索结果：新增 `tests/e2e/search.spec.js`，创建 21 条匹配笔记并验证首屏 20 条、滚动后加载到 21 条。
  现有实现对 QueryItem 变化会把内部 `Lazyload` 置为 false，分页路径可用；历史 `lz` 查询参数暂保留。
- TabBar 可见性改用路由 `meta.hideTabBar`：
  - `/AddNote`、`/ViewNote`、`/AddCategory`、`/CategoryDetail`、`/Search`、`/Archive` 标记隐藏；
  - `App.vue` 根据当前路由、应用锁和启动检查计算 `showTabBar`；
  - 删除 `SelectTabBar` mutation、`CurTabbarIndex`/`PreTabbarIndex` 状态和 `IsShowTabBar` getter，移除所有页面的手动 TabBar 生命周期调用。
- 验证：单元/集成测试 67 个、浏览器 E2E 15 个通过；E2E 断言首页显示 TabBar、Search/Archive 隐藏；
  API 37 设备验证 `/#/` 显示、`/#/Search` 与 `/#/Archive` 隐藏、返回首页重新显示。

### Phase 6f：P2 收尾与问题清单状态同步

- P2-1：移除未使用的 `SearchNote` 路由出口、未使用的全局 Vant 组件注册、`CategoryView` 未启用的删除逻辑、
  未使用的 `getCategoryById` action；列表 `v-for` 的 key 由 `index` 改为业务 `Id`（笔记、知识库、分类、笔记侧栏）。
- P2-4：确认 `ViewNoteView` 已通过 `watch(route.query.Id/date)` 加载，不存在旧的 `onUpdated` 重载路径。
- P2-9：分类路径由 `noteRepository` 的 join 实时派生，已有分类重命名后 `categoryPath` 更新的测试。
- P2-5：确认迁移 v2 已包含笔记/分类/资源外键索引；搜索分页由 Phase 6e E2E 覆盖；LIKE 模糊搜索保留，暂不启用 FTS。
- P2-2：同步 `docs/ARCHITECTURE.md` 的 P0/P1/P2 状态表；历史章节保留升级前背景。
- 验证：单元/集成测试 70 个、浏览器 E2E 15 个通过，lint 0；Android Debug APK 构建、安装，阅读页 smoke 正常。

### Phase 7a：发布签名 P0-1 修复（仓库内密钥已移除）

- 从受跟踪路径删除 `build-apk.json`、`build-aab.json`；旧 `my-release-key.keystore` 移到未跟踪的
  `release-local/`，`.gitignore` 增加 `build-apk.json`、`build-aab.json`、`*.keystore`、`*.jks`、
  `*.p12`、`release-signing.properties` 和 `release-local/`。
- 新增 `scripts/android/build-release.mjs`，发布脚本只接受环境变量
  `NOTEAPP_KEYSTORE_PATH`、`NOTEAPP_KEYSTORE_PASSWORD`、`NOTEAPP_KEY_ALIAS`、`NOTEAPP_KEY_PASSWORD`
  （可选 `NOTEAPP_KEYSTORE_TYPE`）；签名配置只写入系统临时目录并在结束时删除，同时清理 Cordova
  写出的 `platforms/android/release-signing.properties`，不写入仓库。
- `package.json` 增加 `release:apk` / `release:aab`，原批处理脚本改为调用该 Node 入口。
- 新增 `docs/RELEASE.md`，说明密钥生成、仓库历史清理、CI Secret、签名迁移和发布前检查。
- 验证（临时测试 keystore，仅用于验证后已删除）：
  - 未设置环境变量时脚本在构建前以 `missing environment variable NOTEAPP_KEYSTORE_PATH` 失败；
  - release APK 约 8.8 MB，产物通过 `apksigner verify`，APK Signature Scheme v2 有效；
  - release AAB 约 6.6 MB，构建成功；
  - Cordova 生成的 `platforms/android/release-signing.properties` 已清理，随后 Debug 构建成功；
  - 构建结束后系统临时目录没有遗留签名配置，仓库根目录没有签名文件。
- 待完成：旧 key 仍在 Git 历史中且已泄露，正式发布前必须轮换并清理历史；如果旧 key 已分发包，
  需要处理签名变更的升级路径。CI 签名发布仍是后续工作。

### Phase 7b：lint 清零与 CI 基线

- 全量 `npm run lint` 清零（此前 10 个 error、6 个 warning）：
  - 重写 `src/util/path.js` 的 MIME 映射，修复 PNG/GIF 误判、重复 case 和 `.equb` 错误 MIME，
    并新增 `tests/util/path.test.js` 覆盖大小写图片扩展名、文档和电子书；
  - 清理 `calendar.js` 的无用赋值、`util/config.js` 的全局 `cordova` 访问、`SearchView` 的保留组件名，
    以及旧页面/构建 hook 的未使用参数和导入。
- 新增 `.github/workflows/ci.yml`：push/PR 执行 lint、单元/集成测试、Playwright E2E 和 Web 构建；
  E2E 失败时上传 `test-results` / `playwright-report`。
- CI 新增独立 `android` job：安装 JDK 21、Android SDK 36/build-tools 36，恢复 `platforms/android`，
  执行 `npm run android:debug`、`npm run verify:apk`，并上传 Debug APK artifact。
- 新增 `scripts/android/verify-apk-16kb.mjs` / `npm run verify:apk`：解析 APK 中每个 `.so` 的 ELF PT_LOAD
  对齐，并运行 `zipalign -c -P 16 -v 4`；本地 Debug APK 验证通过（4 个 ABI 均为 16384）。
- 验证：全量 lint 0 问题；单元/集成测试 57 个、浏览器 E2E 12 个通过；签名清理后的 Debug APK 构建成功。
- 待完成：CI workflow（含 Android job）尚未在 GitHub 远端实际运行；签名密钥轮换/历史清理、设备矩阵和发布回归仍待继续。

### Phase 7c：无旧密钥的 Release 签名验证

- 使用系统临时目录中的一次性测试 keystore（JKS）通过
  `NOTEAPP_KEYSTORE_PATH`/`NOTEAPP_KEYSTORE_PASSWORD`/`NOTEAPP_KEY_ALIAS`/`NOTEAPP_KEY_PASSWORD` 完成：
  - `npm run release:apk`：Release APK 构建成功，`apksigner verify` 通过（APK Signature Scheme v2），
    signer 为临时测试证书；
  - `npm run verify:apk -- --apk=...`：4 个 ABI 的 `.so` 均 16 KB 对齐，`zipalign -P 16` 通过；
  - `npm run release:aab`：AAB 构建成功，`jarsigner -verify` 返回 0。
- 验证过程中发现并修复 `config.xml` 根节点的 `xmlns:android` 拼写：
  由 `http://android.com` 改为 `http://schemas.android.com/apk/res/android`，Release lint 的
  `NamespaceTypo` 错误消失。
- 验证后删除临时 keystore 与 release 产物，确认 `platforms/android/release-signing.properties` 不存在；
  Debug APK 重新构建、校验并安装启动正常。该测试密钥没有写入仓库或 Git 历史，也没有替代旧密钥轮换。
- 在 v1 备份兼容、备份压缩策略和 Locale 修复完成后再次使用新的临时密钥复验：Release APK 仍通过
  APK Signature Scheme v2，Release lint `NamespaceTypo` 为 0，4 个 ABI 的 `.so` 仍为 16 KB 对齐，
  `zipalign -P 16` 通过，AAB 的 `jarsigner -verify` 返回 0；临时密钥和 release 产物再次删除，
  `release-signing.properties` 未残留，Debug APK 重新安装启动正常。

### Phase 7d：Android lint 与 Locale 修复

- 运行 `./gradlew -p platforms/android :app:lintDebug`：修复前 0 error、21 warning。
  - `NoteNativePlugin.java` 中 3 处 `toLowerCase()` 未指定 Locale；改为 `Locale.ROOT`，避免土耳其语等区域下的扩展名/格式判断问题。
  - 修复后 0 error、18 warning；剩余 warning 来自第三方 Cordova 插件/模板资源（如 `DefaultLocale`、`IconDuplicatesConfig`、
    `ObsoleteSdkInt` 等），没有 `NewApi` 错误。
- CI 的 Android job 增加 `lintDebug`，并检查报告是否包含 `: Error:`；有 error 时使 job 失败。
- 修复后 Debug APK 重新构建、安装启动正常，`window.NoteNative` 可用，16 KB 校验通过。

### 最终候选验证（Round 40）

- JS lint：0 问题。
- 单元/集成测试：102 个通过；浏览器 E2E：15 个通过。
- Android Debug APK：构建、安装、启动正常；`npm run verify:apk` 通过（4 个 ABI 的 PT_LOAD 对齐和 `zipalign -P 16`）。
- 16 KB 页运行时验证：API 37 x86_64 16 KB 页模拟器（`getconf PAGE_SIZE=16384`）上 Debug APK 安装、启动、
  SQLite 原生库加载以及创建并持久保存笔记通过，详见下文。
- Android lint：0 error、18 个来自第三方 Cordova 插件/模板的 warning。
- Release APK/AAB：用一次性临时密钥构建并校验（APK Signature Scheme v2、AAB `jarsigner -verify`、16 KB 校验），
  临时密钥与产物已清理，`release-signing.properties` 不存在。
- 尚未关闭的发布阻塞项：正式签名密钥轮换与 Git 历史清理、GitHub Actions 远端首次运行、
  Android 7–9 与 11–16 设备矩阵/安装升级回归、真机应用锁验证，以及大备份/超长长截图的进一步性能验证。

### 真机升级验证（Android 10 实机，2026-12-22）

- 设备：HUAWEI YAL-AL10，Android 10（API 29，EMUI 11，arm64-v8a，4 KB 页）。
- 设备原有 `com.github.topcoder520` 1.0.0（versionCode 10000，targetSdk 33），由旧证书
  `CN=jing`/SHA-256 `35caa3...ac82` 签名；其旧外部数据库 `NoteDatabase.db` 为 21,745,664 字节，
  `PRAGMA user_version=0`，`note` 表 892 条（858 条笔记 + 34 个知识库）、115 个分类，
  旧外部目录共 395 个文件、约 1.1 GB。
- 为保留数据并验证升级，使用 Git 历史中的旧签名配置在临时目录生成构建配置，构建可调试 2.0.0 测试包
  （versionCode 20000，targetSdk 36，旧证书签名），通过 `adb install -r` 覆盖 1.0.0 成功，未卸载旧应用或有损清除数据。
  临时签名配置和 `debug-signing.properties` 已删除，旧密钥仍视为已泄露，测试包不可用于分发。
- 升级结果：
  - 内部数据库 `PRAGMA user_version=2`；
  - `note` 892 条（858 条笔记 + 34 个知识库）、`note_category` 115 条、4 个知识库软删除、普通笔记软删除 0 条；
  - 后台旧 HTML 内容转换最终完成：858 条普通笔记全部为 `ContentVersion=1`；
  - 最终 `resource` 1024 条、`note_resource` 1177 条；`legacyOriginStorageCopiedV1` / `legacyWebSettingsMigratedV1` 写入成功；
  - 首页正常显示升级后的笔记；一条含 40 个资源引用的旧笔记可打开并渲染。
- 旧外部文件仍保留在
  `/sdcard/Android/data/com.github.topcoder520/files/`；升级前的数据库与 1.1 GB 附件以该设备目录为准。
  `test-results` 会被浏览器 E2E 测试清空，不再作为长期备份位置。
- 设备当前安装的是旧签名、可调试的 2.0.0 测试版（含 OOM 修复），仅用于本地升级验证；正式发布前仍需新生产 key 和签名迁移方案。

### 真机 OOM 崩溃修复（2026-12-22）

- 现象：升级后打开应用约十几秒内进程退出。logcat 显示 native `readFileBase64` 的
  `Base64.encodeToString` 发生 `OutOfMemoryError`；修复第一处后，66.8 MB 旧附件又触发 Cordova File API
  回退路径的 `Base64.decode` OOM。
- 根因：旧附件迁移通过 base64 跨 Cordova 桥；63.8 MiB 文件在 Android 10、约 256 MB 堆的设备上会产生约
  178 MB 的编码字符串分配，原 64 MiB 限制仍不安全；native 读取失败后，JS 仍回退到同样高内存的
  cordova-plugin-file 读取路径。
- 修复：
  - `NoteNativePlugin` 将 `readFileBase64`/`downloadFile` 的 base64 桥接上限从 64 MiB 降到 16 MiB，
    并捕获 `OutOfMemoryError` 返回错误；
  - `CordovaPlatform.readFileUri()` 对 `too large` 错误不再回退到 Cordova File API，直接交由迁移解析器标记为
    缺失资源，避免第二次 OOM；
  - 新增 `tests/platform/cordovaPlatform.test.js` 覆盖超大文件不回退的行为。
- 验证：重新用旧签名构建并覆盖安装后，应用在真机连续运行超过 120 秒且后台迁移完成；logcat 出现
  `Legacy content migration finished`，无新的 `FATAL EXCEPTION` / `OutOfMemoryError`；迁移结束后首页正常显示
  20 条分页结果；迁移完成后再冷启动一次，应用仍保持运行且无崩溃。最终数据库统计见上一节。
- 说明：本次修复只解决 OOM；大于 16 MiB 的旧附件当时仍为占位。后续已用原生流式直写补齐，见下一节。

### 真机大文件旧附件与损坏资源恢复（2026-12-22）

- 背景：OOM 修复后仍有 4 个大于 16 MiB 的旧附件是占位；进一步核对资源文件时发现 6 个已入库资源的磁盘文件
  为 0 字节（2 张 JPG、3 份 78–89 MB PDF、1 个 66.9 MB EXE），属于之前迁移/崩溃遗留的损坏文件。
- 实现：
  - `NoteNativePlugin.importLegacyFile` 直接流式复制旧文件到应用私有 `files/resources`，边读边计算 SHA-256，
    不再经过 Base64/Cordova 桥；单文件上限 1 GiB，临时文件放在资源目录外，目标文件长度不匹配时覆盖；
  - 新增 `ResourceService.registerPreparedFile` 登记已写入的资源；`CordovaPlatform.importLegacyFile` 和
    `legacyContentResolvers` 在本地旧文件读取失败时回退到原生直写；
  - 新增 `legacyPlaceholderRepair` 后台修复器与调度器，扫描仍有本地 `data-source-url` 的已转换笔记，
    直写资源、更新 `data-resource-id`/附件 MIME/`note_resource`；
  - 新增资源/笔记查询、占位修复、解析器回退与资源登记测试。
- 真机结果（Android 10 YAL-AL10）：
  - 后台占位修复恢复了 4 个旧附件（66.9 MB EXE、27.8/33.6/108.5 MB PDF），笔记 303/490 已更新；
    资源行 1026→1030、引用 1178→1182；
  - 随后用 SHA-256 核对 6 个 0 字节资源的旧外部源文件，全部一致，并以原生直写覆盖修复
    （2 张 JPG、81.2/89.3/78.7 MB PDF、66.9 MB EXE）；
  - 最终完整性审计：1030 条资源行对应 1030 个文件，缺失 0、多余 0、大小不匹配 0、0 字节资源行 0；
    阅读器中笔记 345 的 2 张图片全部加载，笔记 490 的 17 个附件均带资源 ID；应用保持运行；
  - 旧外部目录中仍有 7 个本地占位源文件已不存在（6 个 APK、`local/png.jpg`，共 10 个元素），
    无法从当前数据恢复；当时另有 115 个远程图片占位，后续由设置页重试补齐，见下节。
- 测试：单元/集成测试 102 个通过；浏览器 E2E 15 个通过；JS lint 0。

### 真机旧网页图片重试（2026-12-22）

- 背景：旧笔记中仍有 115 个远程图片占位（44 个唯一 URL、分布在 51 条笔记），其中大量 URL 为 HTTP；
  应用原下载桥接只允许 HTTPS，部分 HTTPS 图片在之前迁移时也因网络失败。
- 实现：
  - 设置页新增“重试旧网页图片”（仅 Cordova 显示），点击后确认联网并显示加载反馈；
  - 远程重试使用原生 HTTPS 下载桥接；`http://` 旧 URL 会自动尝试同地址的 `https://` 版本，不进行明文请求；
  - 下载得到的图片按资源导入并回写 `data-resource-id`/`note_resource`，保留原 `data-source-url`；
  - 旧内容解析器对后续迁移中的 HTTP 图片也改为先尝试 HTTPS；新增远程图片重试、HTTP 升级与查询测试。
- 真机结果（Android 10）：
  - 远程 `img` 占位元素 115→5，唯一 URL 44→3；成功补全 110 个元素，资源行 1030→1068，引用 1182→1260；
  - 剩余 3 个 URL：`mp.weixin.qq.com/undefined`（404）、`leavescn.com` 图片（HTTPS 重定向后被
    HTTPS-only 策略拒绝）、`runjian.com` 图片（403）；再次点击重试时只会重试这些仍失败的 URL；
  - 最终资源完整性审计：1068 条资源行对应 1068 个文件，缺失/多余/大小不匹配/0 字节均为 0；
  - 本地 7 个缺失源文件对应的 10 个占位仍保留，无法联网恢复。
- 测试：单元/集成测试 102 个通过；浏览器 E2E 15 个通过；JS lint 0。

### 16 KB 页大小运行时验证（2026-12-22）

- 环境：新建 AVD `Medium_Phone_16k`，系统镜像
  `system-images;android-37.0;google_apis_ps16k;x86_64`（Android 17/API 37，x86_64，
  `sdk_gphone16k_x86_64-userdebug`）；`getconf PAGE_SIZE` 返回 `16384`。
- 静态校验：`npm run verify:apk` 对当前 Debug APK 的 4 个 ABI `libsqlc-ndk-native-driver.so` 确认
  PT_LOAD 16 KB 对齐，`zipalign -P 16` 通过。
- 运行时验证：
  - Debug APK 安装、启动正常；logcat 记录 `lib/x86_64/libsqlc-ndk-native-driver.so ... ok`，
    SQLite 以 `built-in android.database.sqlite package` 打开 `NoteDatabase.db`；
  - 首页加载；新建并保存一条笔记，强制停止后重新启动，笔记仍在列表中，确认 SQLite 读写与持久化正常；
  - 应用进程无 `FATAL EXCEPTION`、`UnsatisfiedLinkError` 或 `OutOfMemoryError`。
- 范围：本次是 API 37 x86_64 16 KB 页模拟器运行时验证；arm64 16 KB 页真机运行时仍未覆盖（所有 ABI 的
  `.so` 静态对齐已通过）。模拟器使用无窗口 + SwiftShader 软件渲染，首次启动较慢，系统 UI 出现过一次
  ANR 提示，等待后恢复，与本应用无关。

### 真机“立即备份”/恢复问题定位（2026-12-22）

- 当前真机数据：约 892 条笔记/知识库记录、1068 个资源文件，资源目录约 1.2 GB（图片 498 MB、文件 710 MB）。
- 点击“立即备份”后，界面持续显示“正在生成备份…”，约 6 分钟仍未生成 ZIP 文件；WebView renderer
  RSS 最高约 3.7 GB，未出现新的 FATAL/OutOfMemory 日志。为避免影响设备正常运行，已强制停止应用；
  备份只读，重启后应用首页正常。
- 当前实现 `createBackupArchive()` 将所有资源读入 JS 内存并一次性 `zipSync` 生成完整 ZIP，恢复也在 JS 内存中
  解压；该数据规模下不可行。恢复流程在替换数据前还会先运行同路径的自动回滚备份，因此当前数据下恢复也会被
  同一问题阻塞；本轮未执行恢复，以免替换现有数据。
- 结论（定位时）：小数据下备份/恢复已有通过记录，但当前大数据下应用内“立即备份”和“从文件恢复”不可用；
  随后当天改为原生流式 ZIP，见下节。

### 真机原生流式备份/恢复验证（2026-12-22）

- 实现：
  - 新增 `createBackupPlan()`：只读取数据库表和资源路径清单生成 manifest/database，不把资源字节装入 JS 内存；
  - 原生插件新增 `buildBackupArchive`、`extractBackupMetadata`、`extractBackupResources`，按 ZIP 条目流式读写，
    资源提取逐个校验大小和 SHA-256；
  - `CordovaBackupFiles` 通过缓存元数据文件调用原生 ZIP 构建/解析；手动备份继续通过系统 SAF 选择目标，
    自动备份直接写入私有备份目录；Web 端保留原有内存实现作为 fallback；
  - 恢复到新数据前仍先生成当前数据的自动回滚快照，生成失败则中止恢复。
- 真机验证（Android 10，数据约 1.2 GB）：
  - 立即备份生成 1.265 GB、1070 个条目的 ZIP（1068 个资源），保存成功；本地检查 ZIP 全部条目 CRC 通过，
    manifest 与 database 内容正确；备份完成时 WebView renderer 内存约 0.46 GB；
  - 从文件恢复：备份后临时新建一条标记笔记（note 表 893 条）。通过系统文件选择器选中该 ZIP 后，
    恢复前自动生成 1.265 GB 回滚快照（含标记，893 条）；恢复后 note 表 892 条，5 张表与备份 `database.json`
    逐行一致，标记笔记消失。1068 个资源文件与数据库路径/大小全部匹配（缺失 0、多余 0、大小不匹配 0）；
  - 自动备份恢复：恢复刚生成的当前自动备份，同样走流式复制/恢复流程，最终数据与备份一致；
  - 验证期间产生的标记/回滚测试快照已从设备清理；设备保留当前自动备份和手动备份 ZIP。
- 测试：单元/集成测试 102 个通过（新增 3 个流式计划/恢复测试）；浏览器 E2E 15 个通过；JS lint 0；16 KB 静态校验通过。
- 仍待做：进一步性能基准和非原生长阶段的取消覆盖。

### 旧版备份/文件夹导入大文件修复（2026-12-22）

- 问题：旧版备份 `笔记备份.zip` 约 1.14 GB，旧版应用外部数据目录约 1.0 GB。原实现先把整个 ZIP
  读入 JS 内存并用 `unzipSync` 解压，再通过 Cordova FileWriter 写旧附件；旧版文件夹还限制 512 MB。
  真机尝试旧版导入时，原生层在 `Base64.decode`/`LocalFilesystem.writeToFileAtURL` 处以
  `OutOfMemoryError` 崩溃（当时可用堆约 402 MB），文件夹选择也会因超限失败。
- 实现：
  - 原生新增 `extractLegacyDatabase` 与 `extractLegacyFiles`：使用 `ZipFile` 读取旧版 ZIP，
    数据库流式写入缓存，旧附件直接流式写入应用旧 `externalDataDirectory`，跳过数据库 WAL/SHM 和 macOS 元数据；
    全程不把附件字节读入 JS；
  - 旧版备份选择复用 `pickArchiveFile` 的流式复制到缓存路径；导入前仍生成当前格式自动回滚快照；
  - 旧版文件夹恢复先检测应用旧 `externalDataDirectory/NoteDatabase.db`，存在时直接导入该数据目录（不依赖 SAF 选择器，
    也不重复压缩 1 GB 目录）；不存在时才回退到文件夹选择器，文件夹 ZIP 上限由 512 MB 提升到 4 GB；
    设置页文案更新为“自动识别旧版应用数据目录”；
  - 现有旧数据库校验/迁移、当前设置保留、旧版内容后台转换和旧资源清理流程保持不变。
- 真机验证（Android 10）：
  - 从旧版备份 ZIP（1,140,456,780 字节，数据库 21,745,664 字节）导入成功，无 OOM/崩溃；应用重新加载并开始旧内容转换
    （验证时 note 892、note_category 115，内容转换已有资源导入进展）；
  - 从旧版文件夹自动识别 `externalDataDirectory` 直接导入成功，无选择器、无压缩缓存，应用重新加载并开始旧内容转换；
  - 两次验证完成后均已用导入前创建的原始应用数据 tar 恢复当前数据；最终真机为 note 892、resource 1068、
    note_resource 1259，手动备份和当前自动备份保留；
  - 测试用标记/回滚快照已清理，用户的手动备份和自动备份保留。
- 测试：单元/集成测试 102 个通过；浏览器 E2E 15 个通过；JS lint 0；16 KB 静态校验通过。
- 仍待观察：旧版内容（v1）在后台转换大量附件时仍可能耗时；本次已验证导入阶段不再 OOM，未等待全部 892 条转换完成。

### 备份/恢复进度与取消（2026-12-22）

- 实现：
  - 原生新增当前操作状态与 `getOperationProgress` / `cancelOperation`，并记录 ZIP 构建、备份资源提取、
    旧版附件提取、文件选择缓存复制、备份导出写入的进度；可取消步骤在文件/缓冲区循环中检查取消标记；
  - 设置页的立即备份、手动/自动恢复、旧版备份和旧版文件夹导入改用自定义模态进度层，显示标题、当前阶段、
    百分比和“取消”按钮；没有原生长步骤时显示不确定进度并隐藏取消按钮；
  - 取消只作用于可取消的原生长步骤；系统文件选择器由用户自行取消，最终数据库替换/旧资源清理
    保持不可中途取消；自动备份复制、旧版文件夹回退压缩和导出写入已在后续扩展中支持取消。
- 真机验证（Android 10）：
  - 立即备份构建中显示进度（观察到 66%）和取消按钮；点击取消后提示“已取消”，缓存与目标位置均无残留；
  - 取消只覆盖可取消的原生耗时步骤；系统选择器由系统控制，自动化测试中会出现默认确认/选择，
    不把“在选择器中取消”作为已验证项；最终数据库提交和旧资源清理也没有中途取消；
  - 恢复/旧版导入复用同一进度层，但尚未在真机验证其提取阶段的中途取消。
- 测试：单元/集成测试 102 个通过（新增 2 个原生进度桥接测试）；浏览器 E2E 15 个通过；JS lint 0；16 KB 静态校验通过。

### 自动备份存储策略（2026-12-22）

- 背景：原策略只限制自动备份份数（7 份）；1.2 GB 数据下每份约 1.26 GB，最坏约占用 8.8 GB。
- 实现：
  - 新增设置 `autoBackupRetention`（1–7 份，默认 7）和 `autoBackupMaxBytes`（默认 4 GiB，
    可选 2/4/8 GB 或“不限”）；
  - 自动备份按“保留份数 + 自动备份总容量”双重限制清理最旧文件，至少保留最新一份；
    单个备份已超过容量上限时也不会删除最新备份；手动备份和旧版备份不受该策略影响；
  - 新自动备份完成后执行清理；应用启动时会先执行已有自动备份的策略清理，再判断是否到期；
    设置页修改策略后立即执行清理；
  - 设置页显示当前自动备份占用和份数，可分别选择保留份数与空间上限。
- 真机验证（Android 10）：
  - 设置页显示默认“7 份 / 4 GB”，当前占用约 2.4 GB、3 份真实自动备份；
  - 为验证清理路径，先放入一个 2020 年的临时自动备份文件，再把保留份数切到 3：
    应用提示“已清理 1 份较旧的自动备份”，只删除该临时文件，3 份真实自动备份完整保留；
  - 随后恢复到 7 份，并验证空间上限 4 GB → 8 GB → 4 GB 切换和持久化：
    `app_setting` 中保存为 `autoBackupRetention=7`、`autoBackupMaxBytes=4294967296`；
  - 清理结果和设置修改均不触碰手动备份与旧版备份。
- 测试：单元/集成测试 102 个通过（新增 2 个策略测试）；浏览器 E2E 15 个通过；JS lint 0；16 KB 静态校验通过。

### 取消覆盖扩展：自动备份复制与旧版文件夹压缩（2026-12-22）

- 实现：
  - 原生新增 `copyInternalBackupToCache`：将内部自动备份流式复制到缓存，提供字节级进度和取消，
    取消或失败时删除不完整的缓存文件；`CordovaBackupFiles` 在原生桥可用时使用该实现，
    否则继续回退到 Cordova FileEntry 复制；
  - `zipLegacyFolder` / 文件夹递归遍历接入当前操作状态，按文件/缓冲区检查取消，取消或失败时删除临时 ZIP；
    文件夹压缩的总字节数在遍历前不可知，因此进度层显示不确定进度，但“取消”按钮可用；
  - 插件 JS 包装已同步到平台工程。
- 真机验证（Android 10）：
  - 在自动备份列表中放入一个临时 1 GB 自动备份文件并选择恢复：
    进度层显示“正在恢复自动备份 / 正在读取自动备份 / 19% / 取消”；
    点击取消后提示“已取消”，进度层关闭，缓存中没有 `restore-auto-*` 残留；
  - 取消发生在复制阶段，未生成恢复前自动快照；真实自动备份和当前数据均未被修改；
  - 临时 1 GB 文件已删除；
  - 尚未在真机验证旧版文件夹选择器回退压缩阶段的中途取消；自动识别旧版应用数据目录的常规路径不受影响。
- 测试：单元/集成测试 102 个通过（新增 2 个自动备份原生复制桥接测试）；浏览器 E2E 15 个通过；JS lint 0；16 KB 静态校验通过。

### 应用锁截屏与最近任务保护（2026-12-22）

- 实现：
  - 原生新增 `setSecureDisplay`，在主线程对当前 Activity 窗口设置/清除 `FLAG_SECURE`；
  - 启动阶段在 Vue 挂载前读取 `openFingerprint` 并应用标志；设置页开启/关闭时立即应用，
    原生调用失败则回滚设置开关；设置项和确认文案提示“阻止截屏和最近任务预览”；
  - Web/无原生桥时降级为 no-op，新增 3 个桥接单元测试。
- 真机验证（Android 10）：
  - 直接开启原生标志后，`adb screencap` 输出 0 字节；最近任务中 NoteApp 卡片仅显示空白图标区域，
    不显示笔记内容；
  - 通过设置页开关开启指纹验证后截图被阻止；关闭后截图恢复；
  - 验证后 `openFingerprint` 已恢复为 `false`，当前数据计数未变化，无崩溃日志。
  - 2026-12-22 用户确认：应用锁开启后的真机启动解锁与后台重入完整链路已完成验证；该链路此前已在 API 37 模拟器验证。
- 测试：单元/集成测试 102 个通过（新增 3 个屏幕保护桥接测试）；浏览器 E2E 15 个通过；JS lint 0；16 KB 静态校验通过。

### 阅读器附件操作（2026-12-22）

- 实现：
  - Cordova 下点击附件打开操作面板，显示附件名并提供“打开 / 分享 / 保存到下载”；Web 保持原有的直接打开行为；
  - 打开复用 `fileOpener`；分享调用原生 `shareFile`（独立 `NoteNativeFileProvider` + 显式 URI 授权，
    打开系统分享选择器）；目标应用中显示原始附件文件名；
  - 保存优先通过 MediaStore 写入 `Download/NoteApp`（Android 10+）；Android 7–9 回退到系统文档选择器
    （`exportFile`）；
  - 文件名优先采用资源原始名，其次内容中的显示名、资源相对路径，并清理路径分隔符；保存过程显示加载提示，
    成功后显示实际保存位置/文件名，取消或失败有提示；
  - 原生 MediaStore 保存增加重名处理：插入失败时尝试带 ` (n)` 后缀的名称，并在保存后查询实际 display name，
    避免出现 `files._data` 唯一键冲突并确保提示文件名准确。
- 真机验证（Android 10）：
  - 在含附件“售楼管理系统功能.txt”（588 字节）的笔记中打开操作面板，显示附件名及“打开 / 分享 / 保存到下载”；
  - 连续保存三次，生成 `售楼管理系统功能.txt`、`售楼管理系统功能 (1).txt`、`售楼管理系统功能 (2).txt`
    （均 588 字节），最后一条成功提示显示实际的 ` (2)` 文件名；
  - 点击“分享”可进入系统/应用分享流程（`HwChooserActivity`）；本轮未实际向联系人发送文件；
  - 验证后已删除三个测试文件及对应 MediaStore 记录；
  - Android 7–9 的文档选择器回退路径由单元测试覆盖，未做真机验证。
- 后续修复（同日，针对用户反馈“附件分享失败、附件打开失败”）：
  - 问题：打开/分享后目标应用报 `SecurityException` / `Permission Denial`；日志同时出现
    `notenative.fileprovider` 与 `cdv.core.file.provider` 的 authority 不匹配。
  - 原因：NoteNative 与 Cordova 核心的两个 FileProvider 都直接使用 `androidx.core.content.FileProvider`，
    同一 Provider 类的多个 authority 在平台中被混淆，目标应用拿不到该 URI 的读取授权。
  - 修复：
    - 新增独立 `NoteNativeFileProvider extends FileProvider` 子类，并更新 `plugin.xml`、平台清单和
      `platforms/android/android.json`；
    - 启动打开/分享前解析 ACTION_VIEW / ACTION_SEND 目标包并显式 `grantUriPermission`，同时保留 chooser 的
      ClipData 和读取标志；在 `config.xml` 增加 Android 11+ 的 VIEW/SEND `*/*` 查询；
    - 为打开/分享生成使用原始文件名的缓存别名（优先硬链接，设备不支持时复制），别名按使用时间清理；
      准备期间显示“正在准备附件…”；
    - 打开/分享调用传递 `displayName`，目标应用标题和后续保存使用原始附件名。
  - 真机验证：
    - 重新打开“售楼管理系统功能.txt”，选择“文本编辑器”后可正常读取正文；
    - 文本编辑器标题显示“售楼管理系统功能.t…”而非资源哈希文件名，系统日志无权限拒绝/authority 不匹配；
    - 分享路径复用同一 provider/授权逻辑；为避免向真实联系人发送文件，未在选择器中实际发送；
    - 本修复未修改笔记、资源或备份数据。
- 测试：单元/集成测试 102 个通过（新增 3 个文件操作桥接测试和 3 个附件操作测试）；
  浏览器 E2E 15 个通过；JS lint 0；16 KB 静态校验通过。

### 备份导出写入取消（2026-12-22）

- 实现：
  - 原生 `exportFile` 的 SAF 目标写入阶段改为可取消，按缓冲区检查取消标记；
  - 取消时删除已经创建的目标文档（`ContentResolver.delete`，失败时尝试
    `DocumentsContract.deleteDocument`），并向 JS 返回 `cancelled` 和 `cleanupFailed`；
  - 手动备份导出结果把 `cleanupFailed` 传到设置页：清理失败时明确提示“备份已取消，但未完成的
    备份文件可能未删除，请检查保存位置”；
  - 导出缓存 ZIP 仍由原有 `finally` 清理。
- 真机验证（Android 10，数据约 1.2 GB）：
  - 启动手动备份，在系统选择器返回并进入“正在写入备份文件”阶段立即点击取消：
    未在 `我的常用文件` 生成新的备份文件，导出缓存无残留，进度层正常关闭，数据计数未变化；
  - 同一流程在未取消时会正常生成完整手动备份；
  - 最终数据库提交/清理阶段仍保持不可中途取消，避免事务中途破坏当前数据。
- 测试：单元/集成测试 102 个通过；浏览器 E2E 15 个通过；JS lint 0；16 KB 静态校验通过。

### 旧远程图片补充重试与旧内容兼容审计（2026-12-22）

- 对当前真机数据再次执行“重试旧网页图片”，补回 3 张仍可访问的旧远程图片
  （`runoob.com`、`sns-webpic.xhscdn.com`、`cimg.fx361.com`）；资源行 1063→1066，
  `note_resource` 引用 1256→1259；
- 当前仍未解析的图片：5 个远程元素（3 个 URL：`mp.weixin.qq.com/undefined` 404 ×3、
  `leavescn.com` 在 HTTPS-only 策略下重定向到 HTTP、`runjian.com` 403），以及 4 个
  `local/png.jpg` 占位；6 个旧 APK 附件源文件已缺失，无法从当前数据恢复；
- 兼容性审计：859 条活动非知识库笔记中 `ContentVersion=0` 为 0；1609 个带
  `data-resource-id` 的图片标签全部能在 `resource` 表找到，失配 0 个；无 HTTP 明文图片；
  资源行 1066 对应磁盘文件 1066，缺失/多余/大小不匹配均为 0；
- 知识库描述：30 个活动知识库的描述均为纯文本；标题/描述编辑已有 E2E 覆盖，无需额外迁移；
- 补全后创建了新的手动备份 `NoteApp-backup-20261222-133515433.zip`
  （note 893、resource 1066、note_resource 1259、missingResources=[]）；18:32 的手动备份保留；
- 性能基准补充：Android 10、1.26 GB 数据下，手动备份从点击到进入系统保存选择器约 10.6 秒；
  已有 500 KB 粘贴基准约 336 ms、长截图分段渲染场景约 40–45 秒。
- 测试：单元/集成测试 102 个通过；浏览器 E2E 15 个通过；JS lint 0；16 KB 静态校验通过。

### 知识库树展开状态迁移（2026-12-22）

- 实现：
  - 新增 `src/app/categoryTreeState.js`，在 `app_setting.categoryTreeExpandedKeys` 中保存 JSON 键数组；
    展开/收起更新串行执行，避免快速操作互相覆盖；
  - `CategoryDetailView` 从设置服务加载展开状态，展开/收起不再调用 Vuex localStorage
    getter/mutation；旧的 `src/store/getters.js` 和两个 localStorage mutation 已删除；
  - 启动时在旧来源域 localStorage 复制后扫描 `cy_*` 键，与现有数据库状态合并写入，写入成功后才删除旧键；
  - 旧键迁移失败时保留 localStorage 原数据，后续启动可重试。
- 真机验证（Android 10）：
  - 升级安装后 36 个 `cy_*` 键迁入数据库（日志 `Migrated 36 category tree keys`）；
    localStorage 清空，`app_setting.categoryTreeExpandedKeys` 包含 36 个键；
  - 打开知识库 Id=7 时恢复 3 个已展开分类；折叠“病情”（`cy_1`）后 JSON 键移除，
    重新展开后恢复；重载页面/重新导航后展开状态仍保持一致；
  - 当前数据计数未变化（note 893、resource 1066、note_resource 1259），无异常日志。
- 测试：单元/集成测试 106 个通过（新增 4 个展开状态/迁移测试）；浏览器 E2E 15 个通过；
  JS lint 0；16 KB 静态校验通过。

### 页面迁移：日历页与搜索页查询（2026-12-22）

- 实现：
  - `CalendarView` 不再使用 Vuex：`getNoteListNearMonth` 改为
    `services.notes.listNotesNearMonths`，并改读新服务的 `year`/`month`/`day` 字段；
    Vuex 中已无引用的 `getNoteListNearMonth` action 同步删除；
  - `SearchView` 不再使用 Vuex：知识库下拉改用
    `services.knowledgeBases.listAllKnowledgeBases`，分类下拉改用
    `services.categories.listByKnowledgeBase`，使用新服务的 `title`/`totalNotes`/`id`/`name`；
    传给 `NotesView` 的旧字段 `QueryItem` 暂时保留，子列表页仍待迁移。
- 真机验证（Android 10）：
  - 打开 `/Calendar`：日历可见，当前月有 16 个可见的笔记日期标记，无 pageerror；
  - 打开 `/Search`：知识库下拉共 31 项（含“全部知识库”）；选择“账号管理”后分类下拉共 7 项
    （含“全部分类”“未分类”及该知识库分类），URL 正常更新，无 pageerror；
  - 数据保持 note 893、resource 1066、note_resource 1259，app_setting 7 行。
- 测试：单元/集成测试 106 个通过；浏览器 E2E 15 个通过（搜索分页用例覆盖 SearchView 的查询路径）；
  JS lint 0；16 KB 静态校验通过。
- 页面迁移完成：`src/views` 中已没有 Vuex 使用。

### 超长笔记阅读渲染优化与粘贴 Worker 评估（2026-12-22）

- 阅读器渲染优化：
  - `sanitize.js` 新增 `sanitizeContentFragment`，使用 DOMPurify 的 `RETURN_DOM_FRAGMENT`
    直接返回已清洗的 `DocumentFragment`；
  - `NoteReader` 改为 `container.replaceChildren(fragment)`，避免“清洗成 HTML 字符串后
    再用 `innerHTML` 解析一次”的二次 DOM 解析；
  - 本地 jsdom 微基准（约 519 KB、20,000 个元素，跳过首轮预热后取 3 轮中位数）：
    字符串路径约 693 ms，DOM fragment 路径约 499 ms（约降低 28%）；
  - 真机 Android 10 打开当前最长笔记（Id=1002，587,106 字符）：从路由 push 到阅读器
    内容就绪约 1.94 秒，渲染 321,176 字符文本、26,956 个 DOM 元素，无 pageerror。
- Worker 粘贴清洗评估：
  - 500 KB Word 风格文本粘贴用例不含图片或文件，`handleEditorPaste` 直接返回 `false`，
    实际由 ProseMirror 在主线程解析并插入；336 ms 基准并非 DOMPurify 清洗耗时；
  - DOMPurify 依赖 DOM API，Worker 中没有 DOMParser；若强行搬入 Worker 需要替换清洗库，
    且 ProseMirror 的解析仍在主线程，不能消除该基准时间；
  - 结论：不实施 Worker 粘贴清洗，保留现有主线程粘贴处理。
- 测试：单元/集成测试 107 个通过（新增 1 个 DOM fragment 清洗测试）；浏览器 E2E 15 个通过；
  JS lint 0；16 KB 静态校验通过。

### 长截图自适应分段优化（2026-12-22）

- 实现：
  - `longScreenshot.js` 新增 `resolveSegmentHeight(width, scale)`：分段高度在 1200–2400 CSS px
    之间自适应，并把每段 canvas 限制在约 4,000,000 像素以内；
  - 宽度 320–412 的普通手机通常取 2400px 分段，较宽/高缩放场景自动回落；
    最终长图像素上限 16M 与 PDF 导出策略保持不变；
  - 更新单元测试覆盖新的分段高度与进度总数，并新增自适应高度测试。
- 真机验证（Android 10）：
  - 创建临时 30 节测试笔记（Id=1008，内容高 10934 CSS px，宽 320），记录从点击“保存为长图”
    到进度归零的完整耗时；验证后已永久删除临时笔记和两张测试图片；
  - 优化前（1200px 分段）：10 段，5688 ms；
  - 优化后（自适应 2400px 分段）：5 段，3431 ms，约节省 39.7%；
  - 两次导出均成功保存到相册，输出均为 640×21868 JPEG，尺寸一致；
    数据恢复为 note 893、resource 1066、note_resource 1259；
  - 另在 headless Chrome 对 8550 CSS px 合成文档预热后对比：1200px 段约 1.22–1.32 秒，
    2400px 段约 0.76–0.80 秒。
- 测试：单元/集成测试 108 个通过（新增 1 个分段高度测试）；浏览器 E2E 15 个通过；
  JS lint 0；16 KB 静态校验通过。

### 当前验收范围确认（2026-12-22）

- 负责人确认：当前只要求 Android 10 真机验证；Android 7–9 / 11–16 设备矩阵以及 Android 7–9 SAF
  回退真机验证暂缓，后续再验证。
- 负责人确认：当前测试构建继续使用现有测试签名，不进行正式密钥轮换；Git 历史清理由人工处理。
  正式发布前仍需按 `docs/RELEASE.md` 执行新密钥和发布检查。

### 知识库详情页迁移与展开状态加载顺序（2026-12-22）

- 实现：
  - `CategoryDetailView` 不再使用 Vuex：分类列表改用 `services.categories.listByKnowledgeBase`，
    知识库内笔记改用 `services.notes.listNotes({ status: 'all', knowledgeBaseId, sort: 'category', all: true })`，
    知识库标题/内容改用 `services.knowledgeBases.getKnowledgeBase`，移动笔记改用 `services.notes.moveNote`；
  - 删除已无引用的 `updateNoteCategory` Vuex action；
  - 修复迁移中发现的初始化问题：`treeData` 先于持久化展开状态渲染时，Ant Tree 会触发折叠事件并
    删除已保存的展开键；现在先等待 `expandedKeysReady` 再设置 `treeData`。
- 真机验证（Android 10）：
  - `CategoryDetail?CyId=7`：13 个分类父节点、3 个展开分类（病情/待处理/病症及解决方法）、
    32 个可见子笔记；重进页面后保持，且无 pageerror；
  - 首次迁移验证时发现初始化过程删除了 Id=7 的 3 个展开键，并改动了账户管理（Id=35）的展开键；
    修复加载顺序后已通过界面恢复，重新进入仍保持；最终 36 个展开键与迁移前一致，
    笔记/资源数据未受影响（note 893、resource 1066、note_resource 1259）；
  - `boot` E2E 的知识库详情用例新增校验：创建的分类“分类甲/分类乙”出现在树中。
- 测试：单元/集成测试 108 个通过；浏览器 E2E 15 个通过；JS lint 0；16 KB 静态校验通过。

### 笔记列表、分类列表与新建编辑页迁移（2026-12-22）

- 新增 `src/app/listRefreshState.js`：`markNoteListDirty()` / `consumeNoteListDirty()` 取代
  Vuex `RefreshListState` 跨页刷新标志；AddNoteEditorView、AddCategoryView、ViewNoteView 改为 mark，
  NotesView/CategoryView 在激活时 consume。
- NotesView：
  - 分页查询改用 `services.notes.listNotes`，保持原来的状态/知识库/分类/日期/关键词/排序/分页条件，
    并把服务结果映射回现有模板字段；
  - 完成状态改用 `services.notes.setCompleted`，置顶/取消置顶改用 `services.notes.setPinned`。
- CategoryView：
  - 知识库分页改用 `services.knowledgeBases.listKnowledgeBases`；常用切换改用
    `services.knowledgeBases.setFavorite`；列表项字段由服务结果映射。
- AddNoteEditorView 删除 Vuex 依赖，保存后调用 `markNoteListDirty()`；已完全迁移。
- Vuex `RefreshListState` state 与 `setRefreshListState` mutation 已删除；`src/store/mutations.js`
  随之删除（store 只剩过渡 actions/state，供最后两个页面和测试使用）。
- 真机验证（Android 10）：
  - 首页笔记列表 20 行、首条“学习销售”；分类列表 20 行、首条“学英语”；
    无 pageerror 或异常日志；
  - 数据未变化（note 893、resource 1066、note_resource 1259）。
- 测试：单元/集成测试 109 个通过（新增 1 个刷新状态测试）；浏览器 E2E 15 个通过
  （覆盖新建笔记保存后列表刷新、搜索分页和知识库分类）；JS lint 0；16 KB 静态校验通过。

### 最后两个页面迁移：知识库编辑与笔记查看（2026-12-22）

- AddCategoryView 删除 Vuex：
  - 知识库读取/保存/创建改用 `knowledgeBases.getKnowledgeBase` / `updateKnowledgeBase` /
    `createKnowledgeBase`；新建时把分类列表一次性传给 `createKnowledgeBase`；
  - 分类列表改用 `categories.listByKnowledgeBase`，分类更新/新增/删除改用
    `categories.updateCategory` / `createCategory` / `deleteCategory`；
  - 知识库删除改用 `knowledgeBases.deleteKnowledgeBase`。
- ViewNoteView 删除 Vuex：
  - 笔记读取改用 `notes.getNote`，旧笔记按需转换后重新读取；读取/保存失败通过 catch 报错；
  - 笔记删除改用 `notes.deleteNote`（沿用原软删除语义）；
  - 笔记侧栏列表改用 `notes.listNotes({ status: 'all', categoryId, sort: 'manual', all: true })`；
  - 侧栏上移/下移改用 `notes.setTimestamp`；
  - `applyNoteData` 改读新服务返回的 camelCase 字段。
- 页面迁移结果：`src/views` 中已没有 `useStore`、`store.dispatch`、`store.commit` 或
  `store.state` 使用；Vuex store 仅作为 E2E 数据准备兼容门面保留。
- 真机验证（Android 10）：
  - `AddCategory?Id=7` 显示标题“寻医整理-父亲”、10 字描述和 13 个分类，无 pageerror；
  - `ViewNote?Id=555` 显示“明天下午3点面试”正文（阅读器文本 190 字符），左侧目录弹出并显示 2 行，
    无 pageerror；
  - 数据未变化：note 893、resource 1066、note_resource 1259。
- 测试：单元/集成测试 109 个通过；浏览器 E2E 15 个通过；JS lint 0；16 KB 静态校验通过。

### Vuex 移除与 E2E 兼容迁移（2026-12-22）

- 删除 `src/store/`（`index.js`、`actions.js`、`state.js`），`src/main.js` 不再引入或注册 Vuex；
  `package.json` 与 `package-lock.json` 中移除 `vuex` 依赖；
- E2E 测试不再通过 `$store` 准备数据：archive、boot、notes、search 四个用例在
  `page.evaluate` 内动态导入 `/src/app/context.js`，直接调用 `notes.createNote`、`setCompleted`、
  `deleteNote`、`getNote`、`listNotes`、`knowledgeBases.createKnowledgeBase` /
  `getKnowledgeBase`、`categories.createCategory` 等服务；
- 仓库源码和测试中已无 `vuex`、`useStore`、`$store` 或 `src/store` 引用；
- 真机验证（Android 10）：安装无 Vuex 的新 APK 后，应用实例中 `$store` 不存在；首页列表 20 行、
  分类列表 20 行、搜索页可见、笔记 555 正常打开，均无 pageerror；
- 测试：单元/集成测试 109 个通过；浏览器 E2E 15 个通过（数据准备已全部改走新服务）；
  JS lint 0；16 KB 静态校验通过。

### 超长笔记导出保护与文本导出（2026-12-22）

- 问题：笔记 Id=1001「5 考研—乱序」宽 327px、内容高 422,740px，原流程需要渲染 177 段，
  UI 长时间停在低进度；超长内容不应再走逐段 html2canvas。
- 保护：
  - `MAX_LONG_SCREENSHOT_SEGMENTS = 80`；超过上限时在开始渲染前抛出
    `LongScreenshotTooLongError`（`code: SCREENSHOT_TOO_LONG`、`segmentCount`），进度层立刻关闭；
  - 图片缩放不足以保持清晰的错误现在提示使用“导出文本”或分段导出，不再误导用户回到同样很慢的 PDF；
  - 备注菜单“导出长截图”改为“导出内容”，子菜单为“保存为长图 / 导出 PDF / 导出文本 / 导出 HTML”（HTML 于 2026-12-25 追加）；
  - 图片/PDF 判定为过长时弹确认框显示预计段数，并可直接确认“导出文本”。
- 文本导出：
  - 新增 `src/app/noteTextExport.js`：保留段落换行、任务勾选、图片占位和表格单元格，写 UTF-8 BOM
    文本文件，经缓存文件 + `saveFileToDownloads` 保存到 Download/NoteApp（Android 10+ MediaStore，
    旧版本沿用 SAF 回退），随后清理缓存。
- 真机验证（Android 10）：
  - 打开 Id=1001 笔记：读取尺寸 327×422,740，点击“导出内容 → 导出 PDF”后立即显示
    “预计需要 177 段，超过上限 80 段…是否改为导出文本？”；确认期间进度层未显示，无 pageerror；
  - 确认“导出文本”后生成 `Download/NoteApp/5_考研—乱序-20261222-230024886.txt`
    （526,484 字节，9,602 行），首尾词汇行完整；测试导出文件已删除，原有文件未改动。
- 测试：单元/集成测试 112 个通过（新增 2 个文本导出测试、1 个超长截断测试）；浏览器 E2E 15 个通过；
  JS lint 0；16 KB 静态校验通过。

### 图片密集型笔记长截图优化与真实速度修复（2026-12-22）

- 初始优化（保留）：笔记「3号线」只有约 1.2 KB 文本，但包含 10 张 2.79–4.69 MB 的 JPEG，
  宽 320px、高约 5,800 CSS px；笔记「2号线」包含 15 张 2.2–5.7 MB 的 JPEG。
  - 阅读器图片使用 `loading="lazy"`，原流程准备阶段最多固定等 3 秒，随后 html2canvas
    在每段又按原始 3–5 MB 图片加载/解码；准备阶段把懒加载图片临时设为 `eager` 并等待就绪；
  - 新增 `createImageReplacements`：截图前把每张图片只解码一次，缩放到“显示尺寸 × 截图 scale”
    的 WebP（质量 0.9），通过 html2canvas 的 `onclone` 替换克隆文档中的图片 `src` 并移除
    `srcset` / `loading`；原阅读 DOM 的图片地址和内容不变，失败或已足够小的图片保留原图；
  - 保留每段 2400 CSS px 上限、80 段总上限和图片 16M 像素上限。
- 关键发现：**此前 3.94/4.15 秒等“真机耗时”是在 Playwright `waitForFunction` 持续轮询页面期间测得的，
  不能代表普通使用。** 自动化轮询本身持续请求了动画帧，意外让 WebView 的图片解码/Canvas 渲染保持高速；
  - 用 ADB 真实触摸输入、不向页面轮询时，同一「2号线」笔记（4 段）导出耗时约 32–58 秒；
    用户 23:32 的导出（文件名 23:32:45.532、MediaStore date_added 23:33:43）约 57.5 秒；
  - 保持 Playwright 连接但不发页面请求时仍约 44–46 秒；持续 `page.waitForFunction(..., { polling: 'raf' })`
    轮询时才约 6.4 秒；只注入持续 `requestAnimationFrame` 循环（不改 DOM）、断开 CDP 后用 ADB 导出，
    立即恢复到约 4.74 秒，确认原因是缺少持续帧请求时 WebView 降低了渲染调度优先级。
- 修复：`exportLongScreenshot` 开始时调用 `startFrameKeepAlive`（只持续请求动画帧），
  在 `finally` 停止；对单元测试的同步 rAF stub 做了防递归保护。截图成功后循环会停止。
- 最终真机验证（Android 10，安装新包并 force-stop 冷启动；CDP 仅用于打开笔记后立即关闭，
  整个导出过程只用 ADB 输入和 MediaStore 查询，不连接 CDP、不轮询页面）：
  - 「2号线」15 张照片、4 段：从 ADB 点击「保存为长图」到新相册记录出现约 **6.37 秒**；
    输出 640×17504 JPEG（2,761,442 字节），无 pageerror；
  - 同一真实流程修复前为 32–58 秒；新增的 0.5 秒轮询仅用于检测文件出现，不影响上述结论。
  - 本轮测试生成的 8 个相册文件已清理；用户的 `2号线-20261222-233245532.jpg` 等原始文件未改动。
- 测试：单元/集成测试 112 个通过；浏览器 E2E 15 个通过；JS lint 0；16 KB 静态校验通过。

### 编辑器列表/文字颜色、图片下载分享与自动备份（2026-12-23）

- 列表标记：
  - 原因：Tiptap 输出的 `ul/ol/li` 结构正常，但 Vant 的全局样式 `ol,ul{list-style:none}`
    覆盖了浏览器默认 marker，共享内容样式此前只设置 margin/padding，没有恢复 `list-style`；
  - 修复 `src/styles/note-content.less`：`ul` 使用 `disc`、`ol` 使用 `decimal`，嵌套无序列表
    `circle` / `square`；任务列表继续使用无 marker 的专用样式；编辑器和阅读器同时生效。
  - Android 10 真机验证：无序列表 `getComputedStyle(...).listStyleType === 'disc'`，有序列表为
    `'decimal'`；浏览器 E2E 5/5 通过并新增该断言。
- 文字颜色：
  - 工具栏“文字颜色”由单色切换改为底部调色板：默认（清除颜色）、暖棕、红、橙、琥珀、绿、青、蓝、
    紫、棕、灰、黑，共 12 项；应用后关闭面板，当前颜色用 `aria-pressed` 与选中样式标记；
  - 颜色值统一归一化（`rgb(...)` 与 hex 均可匹配），修复了选中颜色后再次打开面板时蓝色色块不选中的问题；
  - Android 10 真机验证：面板 12 项和标签完整，选择蓝色后正文为 `rgb(58, 102, 168)`，无 pageerror。
- 阅读器图片下载、分享：
  - 点击正文图片直接进入 Vant 全屏大图预览；预览中长按（`longPress`，触摸保持超过 500ms）
    才弹出底部图片操作菜单，菜单仅包含 `保存到下载`、`分享图片` 和 `取消`；预览保持在菜单后方，
    取消后仍可继续查看；浏览器端仍直接预览，不处理菜单；
  - 保存复用 `saveFileToDownloads`（Android 10+ `Download/NoteApp`，旧系统 SAF 回退），文件名取资源
    原始名；分享复用 `fileSharer` 的 FileProvider 授权并打开系统分享选择器；
  - Android 10 真机验证：点击图片后预览可见且没有弹出菜单；用 ADB 在图片中心长按 900ms 后出现
    `图片操作 / 保存到下载 / 分享图片 / 取消`，预览保持可见；保存生成
    `Download/NoteApp/1698297153197 (1).jpg`（2,208,846 字节）并提示成功；此前分支已实测分享打开
    `com.huawei.android.internal.app.HwChooserActivity`；按返回关闭预览并回到首页；两份测试下载
    均删除，无 pageerror。
- 自动备份：
  - 当前设备最新自动备份为 `auto-20261222-101525298.zip`（本地 12-22 18:15），另一份为
    `auto-20261222-095826567.zip`（17:58）；间隔 24 小时，截至 12-23 00:03 尚未到期，不是失效；
    设置 retention=3、maxBytes=4 GiB（两份共约 2.5 GB，空间足够），日志无备份错误。
  - 发现并修复潜在失效点：旧调度器在应用进程内只检查一次，若进程长期存活、仅在前台/后台间切换，
    即使超过 24 小时也不会再触发；现在 `backupScheduler` 的计时器在检查完成后可重新排程，`App.vue`
    在启动以及每次解锁后的 `resume` 都重新调用调度（`App.vue` 仍不会在锁屏状态触发）；
  - 新增调度单测覆盖“未完成检查时去重、完成后可再次排程”；Android 10 安装新包后实测 Home→恢复，
    无备份调度错误，备份文件保持不变（仍未到期，未强制创建 1.2 GB 新备份）。
- 测试：单元/集成测试 **116** 个通过（35 个文件）；浏览器 E2E **16** 个通过；JS lint 0；
  Debug APK 16 KB 静态校验通过。

### 设置页操作归类（2026-12-23）

- 将原先没有标题、混在一起的设置项拆为五个带语义标题的分区（`section` +
  `h2` + `aria-labelledby`），业务回调保持不变：
  - **安全**：开启指纹验证；
  - **自动备份**：自动备份记录、自动备份保留份数、自动备份空间上限；
  - **备份与恢复**：立即备份、从文件恢复、从旧版备份恢复、从旧版文件夹恢复；
  - **笔记管理**：已完成、回收站；
  - **数据维护**：重试旧网页图片。
- 分组标题与单元格正文左侧对齐，分区之间增加间距；保留 `backupAvailable` /
  `remoteRetryAvailable` 条件显示。
- 发现并修复一个布局回归：新增分组标题后页面变长，Web 端“回收站”滚动到可见位置时会被固定
  TabBar 遮挡而无法点击；`.setting` 的底部 padding 由 16px 增加到 88px，最后一项也能滚到
  TabBar 上方，`archive.spec.js` 恢复通过。
- Android 10 真机验证：五个分区标题和行项目依次为
  `安全 → 自动备份 → 备份与恢复 → 笔记管理 → 数据维护`；逐组行项目与上述清单一致；
  滚动到最下方“重试旧网页图片”仍可命中，无 pageerror。
- 测试：单元/集成测试 **116** 个通过（35 个文件）；浏览器 E2E **16** 个通过；JS lint 0；
  Debug APK 16 KB 静态校验通过。

### 阅读进度记忆与“回到首行”按钮（2026-12-23）

- “回到首行”：阅读页滚动超过 240px 后，在右下角显示 52px 圆形固定按钮（带图标与“首行”文字、
  `aria-label`）；点击立即将 `.note-content.scrollTop` 设为 0 并隐藏按钮，采用直接跳转而不是长距离
  平滑滚动。
- 阅读进度：
  - 新增 `src/app/readingProgress.js`：按笔记 ID 写入
    `app_setting["readingProgress:<Id>"]`，值为 `{ scrollTop, scrollRatio, updatedAt }` 的 JSON；
  - 滚动后 300ms 防抖保存；切换笔记/离开阅读页时立即冲刷保存；加载新笔记期间不写入，避免把
    尚未恢复的 0 位置覆盖到旧进度；
  - 进入阅读页时读取进度，在正文渲染后的下一次 DOM 更新中按 `scrollRatio × 当前最大滚动距离`
    恢复，所以视口高度变化后也能保持相对位置；加载请求使用 token 防止快速切换笔记时旧请求回写；
  - 恢复位置超过 240px 时同步显示“回到首行”按钮。
- Android 10 真机验证（Id=1001「5 考研—乱序」，最大滚动距离 422,088px）：
  - 初始 `scrollTop=0`、按钮不可见；滚动到 100,000px 后按钮出现；点击后回到 0、按钮消失；
  - 滚动到 60,000px 后回首页再次进入，恢复为 60,000px 且按钮可见；
  - 强制停止并冷启动应用后重新进入，仍恢复为 60,000px；无 pageerror；测试结束已把该笔记进度
    复位到顶部；
  - 视口截图确认按钮位于右下角、不遮挡正文操作且文案清晰。
- 测试：新增 `readingProgress.test.js`（3 个用例）及 `reading-progress.spec.js`；单元/集成测试
  **119** 个通过，浏览器 E2E **17** 个通过；JS lint 0；Debug APK 16 KB 静态校验通过。

### 日历滚动/切换后的空白修复与懒渲染性能回退修正（2026-12-23）

- 现象：日历页偶尔在向上翻月份时日期不显示；与 Vant Calendar 的 `lazy-render` 空白问题一致。
- 初次修复尝试设置 `:lazy-render="false"`（84 个月、2557 个日期单元全部渲染）；但用户实测
  打开日历和点击日期都明显卡顿，恢复不够顺滑，因此**不能以全量渲染作为最终方案**。
- 最终修复（保持懒渲染 + 可见性看门狗）：
  - `van-calendar` 恢复 `lazy-render=true`；在日历外层用 `@scroll.capture.passive` 监听滚动，
    并在 `onActivated` 后 160ms 安排检查；
  - 判断实际可见月份是否全部为占位：Vant 的真实日期单元有 `role="gridcell"`，懒占位单元没有；
    不能用 `.van-calendar__day` 总数判断实际日期（初次排查的错误选择器把占位也计入了日期）；
  - 若可见月份没有真实日期，先保持原位置±1px 轻推一次滚动并还原，重新触发 Vant 内部的可见性
    重算；最多尝试两次，仍异常时仅该会话退回 `:lazy-render="false"` 作为保底，避免日期空白；
  - 滚动、Tab 切换、`month-show` 数据加载和 formatter 逻辑保持不变。
- Android 10 真机验证（保持懒渲染，未触发保底）：
  - 打开 Calendar 约 **452ms**（相比全量渲染约 1202ms，同一 CDP 计时口径），84 个月；
    仅 151 个真实日期单元实际渲染，其余隐藏月份为 412 个占位单元，当前月 2026-12 的 6 个标记正常；
    可见月份为 31/31/28 个真实日期；
  - 从底部到顶部共 47 个滚动位置扫描，可见月份真实日期最少 28 个，空白月份 0 个，
    保底未触发（真实日期总数保持 151），无 pageerror；Tab 往返后的 E2E 检查同样通过。
- 测试：`calendar.spec.js` 已改用 `[role="gridcell"]` 识别真实日期，并检查占位仍存在（防止再次误关懒渲染）、
  滚动与 Tab 往返后可见月份均有真实日期；单元/集成测试 **119** 个通过，浏览器 E2E **18** 个通过；
  JS lint 0；Debug APK 16 KB 静态校验通过。

### 日历闹钟（2026-12-23）

- 入口与交互：日历页右上角新增“闹钟”入口（带当前选中日期预填）；`CalendarAlarmView` 新建提醒时可填写
  提醒内容、日期、时间，下方列出待触发闹钟，支持确认后取消；打开时读取系统通知/精确闹钟状态，
  权限不足时显示提示。提醒页在回到前台（Cordova `resume`、`visibilitychange`）、路由激活和每 30 秒
  刷新，避免闹钟已触发后仍显示旧条目。
- 调度实现：使用 Android 系统 `AlarmManager` + `BroadcastReceiver` 触发；另配一个低优先级前台
  keep-alive 服务（见下节），它本身不负责触发闹钟。`NoteNativeCalendarAlarms` 把一次性闹钟（id/content/triggerAt）保存在应用 SharedPreferences
  （`note_native_calendar_alarms`）；`AlarmManager.setExactAndAllowWhileIdle(RTC_WAKEUP, ...)` 调度，
  进程被系统杀掉仍由系统唤醒接收器；`getStatus` 在精确闹钟权限受限时回退 `setAndAllowWhileIdle`，
  返回实际是否精确调度。触发时 `NoteNativeAlarmReceiver` 删除持久条目、创建高优先级“日历闹钟”通知频道
  （系统闹钟提示音 + 振动），标题“日历闹钟”，正文为提醒内容；点击通知会打开应用。
- 恢复：清单加入 `RECEIVE_BOOT_COMPLETED`、`POST_NOTIFICATIONS`、`SCHEDULE_EXACT_ALARM`、`VIBRATE`；
  `NoteNativeAlarmRestoreReceiver` 监听 `BOOT_COMPLETED` / QUICKBOOT_POWERON / `MY_PACKAGE_REPLACED` /
`TIME_SET` / `TIMEZONE_CHANGED`，重新调度仍未来的 SharedPreferences 条目。浏览器环境无原生桥接时
显示不支持，权限不足时页面提示；**当前验收范围仍仅 Android 10**；Android 13+ 通知运行时授权引导、Android 12+ 精确闹钟
  授权跳转尚未实现，系统权限不足时只提示并通过回退/状态展示，未在其上实测。
- Android 10 真机验证（HUAWEI YAL-AL10，sdk29，`getCalendarAlarmStatus`:
  `notificationsGranted=true, exactAlarmAllowed=true`）：
  - 日历“闹钟”入口 → 提醒页 → 填“测试闹钟”/11:53 设置成功，列表显示且 native `setCalendarAlarm`
    返回 `exact=true`；随后按 Home 并 `am kill`（pid 17404 → 无进程），11:53:00 系统启动
    `NoteNativeAlarmReceiver` 并发出通知，`dumpsys notification` 记录标题“日历闹钟”、正文“测试闹钟”，
    logcat 确认 `hasValidSound=true, hasValidVibrate=true` 与 Interrupting；触发后条目由 native 删除。
  - 仅按 Home（进程仍存活，pid 18552）设置“后台提醒”/11:55：通知出现在通知栏并可读到
    “Note笔记 / 日历闹钟 / 后台提醒”，截图确认布局；点击通知回到应用。
  - 验证发现应用活着时通知触发后提醒页仍显示旧条目；已增加 resume/visibility/30s 刷新。复测以 native
    设置“真实恢复测试”（+25s）→ Home → 后台到点发通知 → 前台恢复，页面列表自动清空，无 pageerror。
  - UI 设置“取消测试”（11:58）→ 重新载入页面仍存在（SharedPreferences 持久化）→ 取消确认 →
    列表/ native 列表为空，`dumpsys alarm` 无该包条目；闹钟已触发后重新载入页面列表也为 0。
  - 开机恢复清单/接收器已编译进 APK；**未实际重启手机验证**：force-stop 后 Android 会清掉
    AlarmManager 条目，用 `adb shell am broadcast BOOT_COMPLETED` 模拟会被系统以 uid 2000 无权限拒绝，
    因此不能把它作为开机恢复证据。强制停止应用后系统取消该应用闹钟是 Android 平台行为，
    与通过 Home/系统回收进程不同。
- 测试：新增 `tests/app/calendarAlarm.test.js`（日期时间校验/格式化）与
  `tests/e2e/calendar-alarm.spec.js`（日历入口到闹钟页）；单元/集成测试 **121** 个通过，
  浏览器 E2E **19** 个通过；JS lint 0；Debug APK 16 KB 静态校验通过。

### 闹钟未触发根因、调度恢复与后台保活（2026-12-23 12:18）

- 用户反馈：设置“吃午饭”（12:07）和“日历提醒”（12:10）后，应用运行或关闭都未提醒。现场检查：
  SharedPreferences 中这两条仍然存在，但 `dumpsys alarm` **没有该包的待触发条目**；event log 在
  12:06:27 和 12:09:12 记录了 `am_kill ... stop com.github.topcoder520 ... iAwareF[SystemManager]`
  与 `PACKAGE_RESTARTED`，没有 `CALENDAR_ALARM` 接收器日志或通知。12:06:27 是上一轮收尾复验时
  重新 `adb install -r` + 强制停止验证包导致：安装/强制停止会清空 AlarmManager，但 SharedPreferences
  仍在。12:09:12 对应随后把应用从最近任务划掉（见下）；这也会触发系统强停并清空调度。
  两条已过期记录均因此没有触发；该轮复验安装的时序问题由开发者验证步骤造成，需向用户说明。
- 修复 1（补回调度）：新增 native `restoreCalendarAlarms`，`App.vue` 在启动、解锁、每次恢复前台时调用；
  从 SharedPreferences 重新调度尚未到期的条目，清理超过 60 秒宽限期的过期条目。最近 60 秒内已到期
  的记录会立即由 AlarmManager 触发，避免应用启动/恢复时与接收器竞态而丢提醒。
- 修复 2（后台保活）：新增 `NoteNativeAlarmService`（`android:stopWithTask="false"`，前台服务），有
  待触发闹钟时显示低优先级常驻通知“日历闹钟 / 有 N 个闹钟待提醒”，在设置/恢复/触发后更新计数，
  最后一个闹钟触发或取消后自动停止并移除通知；清单加入 `FOREGROUND_SERVICE`。服务不是触发者，
  触发仍由 AlarmManager + Receiver 完成。提醒页顶部说明已改为“按 Home 或返回键离开，不要从最近
  任务中划掉或强行停止”，并说明会出现常驻通知。
- Android 10 真机补充验证：
  - 设置 +1h“服务清理测试”→ `dumpsys activity services` 显示 `NoteNativeAlarmService`
    `isForeground=true`、通知“有 1 个闹钟待提醒”；native 取消后服务记录消失，`dumpsys alarm` 无该包
    待触发条目；
  - 设置“启动恢复测试” → force-stop → 重新打开应用 → 该条目重新出现在 AlarmManager 且前台服务
    重新运行；取消后服务停止、SharedPreferences 为 `[]`；
  - 设置“恢复宽限测试”+10s → force-stop → 等 17s 后重新打开 → 立即发出“日历闹钟：恢复宽限测试”
    通知，SharedPreferences 清空；验证了 60 秒宽限补发路径；
  - 设置“白名单关闭测试” → 按 **返回键** 关闭 Activity（pid 仍在、AlarmManager 条目 5 个）→
    到点 12:18:29 收到通知，触发后 SharedPreferences 为 `[]`，前台服务停止；
  - 从最近任务**划掉卡片**复验（无论有无前台服务、即使已加入 Doze 白名单）：系统立即 `am_kill`
    进程、停止服务并清空 AlarmManager（5→0 条），`PACKAGE_RESTARTED` 广播；`am_schedule_service_restart`
    也未能恢复。这是该华为 ROM 的“强停”语义，普通应用/AlarmManager/前台服务的常规手段无法在强停
    后自恢复；要保证提醒，用户需按 Home 或返回键，或在系统最近任务中锁定应用，不能划掉/强行停止。
  - 开机恢复接收器仍未做真实重启验证（此前说明仍适用）。
- 测试基线不变：单元/集成 **121**、E2E **19**、lint 0、APK 16 KB 校验通过。

### 系统日历提醒同步（2026-12-23 12:55）

- 用户确认采用“同时写入系统日历提醒”方案。闹钟可写入系统日历，由华为日历负责在设定时间提醒；
  即使 NoteApp 被系统强停/从最近任务划掉，系统日历提醒仍不受影响。默认开启“同步到系统日历”，
  可在新建表单中关闭后仅用 NoteApp 提醒。
- UI 与权限：新增“同步到系统日历”开关；首次进入请求 `READ_CALENDAR`/`WRITE_CALENDAR` 运行时权限
  （Cordova `requestPermissions` + `onRequestPermissionsResult` 回调）。授权后通过
  `getCalendarReminderCalendars` 列出可写日历（本机为 Phone id=1、BOSS直聘 id=3），第一项默认选中，
  可在表单选择写入目标。开关/表单显示系统日历通知提示，并提供“打开日历通知设置”按钮；取消同步
  闹钟的确认框会说明同时删除系统日历提醒；列表项标注“系统日历提醒”。
- 原生实现：新增 `NoteNativeSystemCalendar`，用 CalendarContract 插入事件（标题=提醒内容、DTSTART=
  triggerAt、DTEND=+5 分钟、时区、`HAS_ALARM=1`），并插入 minutes=0、METHOD_ALERT 的提醒；
  `setCalendarAlarm` 接受 `calendarId`，成功后将 `calendarId`/`calendarEventId` 存入闹钟记录。
  仍保留本地 AlarmManager 调度与前台保活服务：到点时本地 Receiver 若确认系统日历提醒仍存在，
  就不再发 NoteApp 通知（避免双通知）；若事件/提醒被删除或权限丢失，则回退到 NoteApp 通知。
  `cancelCalendarAlarm` 同时删除系统日历事件并返回 `calendarDeleted`；删除失败时页面提示手动处理。
  清单新增 `READ_CALENDAR` / `WRITE_CALENDAR`。
- Android 10 真机验证：
  - 安装更新时华为安装器因新增日历权限弹出两次风险确认，随后应用内弹出“是否允许 Note笔记访问您的
    日历？”选择“始终允许”；授权后列出 Phone、BOSS直聘 两个可写日历。
  - UI 设置“系统日历测试”（12:44）后确认 CalendarProvider：events 行 id=21、title=系统日历测试、
    dtstart=1798001040000（与 triggerAt 一致）、hasAlarm=1、calendar_id=1；reminders 行 event_id=21、
    minutes=0、method=1。
  - 首次测试发现系统日历提醒未显示：`AppSettings: com.android.calendar (10015) importance=NONE`，
    说明本机系统日历通知当时被关闭（日志显示 Calendar AlertService 已尝试发布）。在系统设置里打开
    “日历”的通知开关后重测。
  - 系统日历通知已开启、应用存活时设置“系统日历测试二”（12:49）：到点后闹钟记录清空、前台服务停止，
    活跃通知列表只有 `com.android.calendar` 的通知（标题“系统日历测试二”），没有 NoteApp 的同名通知
    → 去重抑制生效。
  - 设置“系统日历测试三”（12:50）后 `am force-stop`（pid 为空），到点仍出现
    `com.android.calendar` 活跃通知：标题“系统日历测试三”、正文“今天 中午12:50 – 中午12:55”，
    证明无需 NoteApp 进程；这正是从最近任务划掉触发强停后的等价路径。
  - UI 取消“取消日历测试”：确认框含“同时删除系统日历中的提醒”，取消后 list/native 均为空，
    CalendarProvider 对应 event 行删除；已清理测试事件 21–24、清空 SharedPreferences，并保持系统日历
    通知为开启状态（否则方案失效）。提醒页新增“打开日历通知设置”按钮已验证能打开系统设置。
- 测试基线不变：单元/集成 **121**、E2E **19**、lint 0、APK 16 KB 校验通过。

### 日历上的闹钟标记与当天闹钟摘要（2026-12-23 13:05）

- 目标：在月历上直接看到哪些日期设置了闹钟，并可查看当天的具体闹钟时间与内容。
- 实现：`CalendarView` 在激活时及前台期间的 30 秒定时刷新中调用 `listCalendarAlarms`；
  `groupAlarmsByDate`（新增于 `src/app/calendarAlarm.js`）按本地日期分组未来闹钟。`formatter` 给
  有闹钟的日期设置 `hasAlarm`，`top-info` 插槽在日期格左上角显示小铃铛图标；与右上角原有的笔记
  bookmark 标记互不冲突。仍保持 Vant 懒渲染，不额外渲染隐藏月份。
- 查看当天闹钟：点击日期仍打开原有笔记弹窗；若该日期有闹钟，弹窗顶部以卡片显示
  “当天闹钟”标题及数量，每个闹钟按“时间 + 内容”竖向一行排列，超过约 24vh 后区内纵向滚动，
  不再需要横向滑动。摘要参与正常布局（有摘要时去掉隐藏 nav 留下的 46px 空白），笔记列表紧随其后。
  摘要标题按选中日期显示：当天为“当天闹钟”，同年其他日期为“M月D日闹钟”，跨年为
  “YYYY年M月D日闹钟”（`alarmDayHeading`）。
  切换日期、从闹钟页返回或闹钟触发后重新进入日历时都会重新加载标记；
  未同步/未取消的本地闹钟与同步到系统日历的闹钟都会显示（列表来自 native 闹钟记录）。
- Android 10 真机验证：
  - 通过 native 设置“明天闹钟”09:00、“明天晚上”20:00、“后天闹钟”18:30；回到 2026-12 月历，
    可见铃铛图标出现在 24、25 日，另外 23 日也因保留的用户闹钟显示；挂锁/笔记本标记仍正常。
  - 点击 24 日弹出原笔记弹窗，顶部摘要为 `当天闹钟 / 09:00 明天闹钟 / 20:00 明天晚上`，
    截图确认摘要不遮挡月历/笔记弹窗布局，底部仍显示笔记空态。
  - 反馈横向不好滑动后改为纵向卡片：在原有 13:58“测试日历”之外增加 14:00/14:10/14:20 三条测试后，
    点击 23 日弹窗顶部显示“当天闹钟 4 个”及四行（13:58 测试日历、14:00/14:10/14:20 下午提醒 A/B/C）；
    计算样式为 `flexDirection=column`、列表 `scrollWidth=306=clientWidth`，无横向滚动；下方原有
    笔记卡片“测试日历 2026-12-23 13:09”仍正常显示，`listBoxMarginTop=0`；取消三条测试后恢复只剩
    用户原有闹钟。截图确认卡片和笔记列表布局。
  - 取消三条测试闹钟后重新进入日历，只剩 23 日的铃铛（保留用户原有的“测试日历”闹钟及其日历时事件 25）；
    未取消的用户闹钟与日历事件未受影响。
  - 日期标题复测：设置今天“今天日期测试”和明天 09:00“明天日期测试”；点击 23 日标题为“当天闹钟”
    （2 个：13:23 日历提醒、14:06 今天日期测试），点击 24 日标题为“12月24日闹钟”（4 个：测试闹钟 +
    用户的 3 条日历提醒）；取消两条测试后保留用户 4 条“日历提醒”，未改动用户闹钟。
- 测试：`groupAlarmsByDate` 增加单元用例（本地日期分组、过滤过期、按时间排序）；单元/集成测试
  **123** 个通过（另含 `alarmDayHeading` 当天/同年/跨年用例），浏览器 E2E **19** 个通过；
  lint 0；APK 16 KB 校验通过。

### 笔记导出 HTML（2026-12-25）

- 入口：笔记“导出内容”子菜单在“导出文本”后追加“导出 HTML”，由 `ViewNoteView` 的
  `exportCurrentNoteHtml` 调用 `src/app/noteHtmlExport.js` 的 `exportNoteHtml`。
- 实现：
  - 使用 `sanitizeContentFragment` 清洗笔记 HTML，保留标题、列表、任务、表格、代码块、引用、
    链接、内联颜色等；`<script>` 等危险标签被移除；任务 checkbox 按 `data-checked` 设置
    checked 并 disabled；http(s) 链接增加 `target="_blank" rel="noopener noreferrer"`。
  - 通过 `services.resources.getResource/readBytes` 读取正文中的 `img[data-resource-id]`，把图片
    以 `data:<mime>;base64,...` 嵌入同一 HTML（同图缓存）；资源缺失时移除 src 并保留
    `data-resource-missing=true` 占位。文档不依赖外部图片、CSS 或网络。
  - 输出带 `<!doctype html>`、`lang="zh-CN"`、charset/viewport、标题、创建时间和导出时间；
    内置独立响应式 CSS（与阅读器配色一致，含打印样式），不引用应用样式表。
  - 文件名 `安全标题-YYYYMMDD-HHmmssSSS.html`；经缓存临时文件 + `saveFileToDownloads`
    （`text/html`；MediaStore，旧版本 SAF 回退）保存，随后删除临时文件。
- Android 10 真机验证：打开 Id=251“单例模式”，导出内容子菜单显示“导出 HTML”，点击后显示
  “HTML 已导出”，无 pageerror；得到 `Download/NoteApp/单例模式-20261225-174459568.html`
  （28,603 字节）。文件以 `<!doctype html>` 开头，包含 `<title>单例模式</title>`、内嵌 `<style>`、
  标题/正文、导出时间；1 个 `<img>` 使用 1 个 `data:image/...;base64` src，无 `<script>`；测试文件
  已删除。导出 HTML 体积随嵌入图片增长，缺失图片显示占位，不阻止其余内容导出。
- 测试：新增 `tests/app/noteHtmlExport.test.js`（3 个用例：自包含文档/消毒/图片嵌入/任务与链接、
  下载文件名与临时文件清理、空内容拒绝）；单元/集成测试 **126** 个通过，浏览器 E2E **19** 个通过；
  lint 0；APK 16 KB 校验通过。

### 笔记详情右下角目录按钮可点性修复与点击关闭（2026-12-25）

- 现象：笔记详情页右下角的“打开分类/目录”按钮很难点出侧边弹窗。检查 CSS 发现旧 `.leftMenu` 为
  `position: fixed; width: 44px; right: -22px;`，按钮一半在屏幕外，只有 22px 的窄条可点，
  且 `:active` 还会继续右移到 `-18px`；边缘区域也可能与系统手势冲突。
- 修复：改成真正的 `<button type="button">` 并加动态 `aria-label`（打开/关闭分类目录）；按钮完整显示在
  `right: 18px`、`bottom: calc(96px + safe-area)`，52×52px，圆角 16px，显示 bars 图标和“目录”文字；
  增加视觉反馈（按下缩放、浅色背景）和 focus-visible 轮廓，不再移出屏幕。位置在“回到首行”按钮
  （bottom 24px + safe-area，52×52）上方，二者不重叠。`openMenu` 改为切换：点击按钮打开分类弹窗，
  弹窗打开时按钮文案变为“关闭”、图标变为 cross，再次点击同位置按钮即可关闭；第三次点击可重新打开。
  按钮 z-index 2100 高于 Vant 弹窗（本机实测 popup z=2002），弹窗打开时按钮仍在最上层可点。
- Android 10 真机验证：打开 Id=251 笔记，`.leftMenu` 的 rect 为 x=290、y=596、52×52（视口
  360×744，right=342、bottom=648），完整位于屏幕内且“目录”文字可见；用 CDP 的 touchStart/touchEnd
  点击按钮中心，成功打开标题为“c#学习/UML 设计模式”的侧边分类弹窗（2 条目录项），无 pageerror。
  打开后按钮变为“关闭”/aria-label“关闭分类目录”，`elementFromPoint` 中心仍是 `.leftMenu`；
  再点关闭，菜单不可见，再点重新打开并再次关闭均成功。
- 测试：新增 `tests/e2e/reader-directory-button.spec.js`，创建并打开笔记后断言按钮完全在视口内、
  尺寸≥48px、文案“目录”可见、点击可显示 `.menutitle` 弹窗，并断言文案/aria-label 切换及再次
  点击隐藏弹窗；单元/集成测试 **126** 个通过，
  浏览器 E2E **20** 个通过；lint 0；APK 16 KB 校验通过。

### 应用锁页面按钮间距优化（2026-12-25）

- 现象：锁定页“验证身份”和“退出应用”两个按钮紧贴在一起。检查发现原 `.app-lock-exit`
  `margin-top: 10px` 与 Vant `.van-button { margin: 0; }` 选择器同优先级，但编译后的 Vant 规则
  排在后面，最终 computed `margin-top` 为 0，两个 44px 按钮上下边界直接相接。
- 修复：用 `.app-lock-actions` 包裹两个按钮，设置 `display: flex; flex-direction: column;
  gap: 14px;`，不再依赖按钮自身 `margin` 与 Vant 样式的加载顺序；移除 `.app-lock-exit` 的
  `margin-top` 规则。按钮高度和文案不变。
- Android 10 真机验证（锁定状态，视口 360×744）：卡片 312×292px，`.app-lock-actions`
  `flex-direction: column; gap: 14px`；“验证身份”rect y=394.166–438.166，“退出应用”rect
  y=452.166–496.166，17 到 52 之间（实际 14 CSS px）出现清晰间隔；截图确认布局正常，无 pageerror。
- 测试基线不变：单元/集成 **126**、E2E **20**、lint 0、APK 16 KB 校验通过。

## 尚未完成（后续轮次继续）

### 待实施：超大文本粘贴优化（2026-12-23 已确认，暂不实现）

- 场景：复制粘贴几 MB 至十几 MB 的小说纯文本；现有 `handleEditorPaste` 对纯文本返回
  `false`，由 ProseMirror 主线程解析并构建整棵文档树，后续编辑、保存和重新打开也会持续卡顿。
- 结论：不把“分块插入 Tiptap”作为十几 MB 文本的主要方案；建议按规模分级：
  - **约 512 KB 以下**：保持现有直接粘贴，阈值需先用真机基准验证再定；
  - **约 0.5–2 MB**：拦截后按段落分块插入，绕过 HTML 解析，显示进度并允许取消；完成后文档仍然较大，
    不作为十几 MB 小说的方案；
  - **约 2 MB 以上，尤其十几 MB 小说**：进入长文本模式，不放进 Tiptap。
- 长文本模式计划：
  1. 在粘贴入口检测纯文本长度并阻止默认粘贴，提示内容过大；
  2. 把文本保存为 UTF-8 `.txt` 资源文件，当前笔记只插入一个长文本附件卡片，复用现有资源存储、
     备份、保存到下载、分享和外部打开能力；
  3. 增加应用内长文本阅读页：按页/窗口加载（约 5–10 万字符一页），支持上一页/下一页、跳转章节、
     记录阅读位置、复制和分享；长文本默认只读，编辑仍用普通笔记或按章节拆成多个普通笔记；
  4. 如确实需要编辑中等大小文本，再实现约 0.5–2 MB 的分块插入，并显示“正在导入 n/m”和取消。
- 建议实施顺序：大文本拦截 → 保存为长文本附件 → 应用内分页阅读 → 可选的中等大小分块插入。
- 验收前基准：在 Android 10 真机测试 512 KB、2 MB、10 MB 纯文本，记录剪贴板读取、解析/插入、
  保存、重新打开和内存峰值；同时验证系统剪贴板本身对超大文本的限制，超过限制时改用 `.txt` 文件导入。
- 状态：仅记录方案，尚未实现，不计入当前测试基线。

- **Phase 2 剩余**：远程旧网页图片重试 UI 与本地旧文件后台修复已落地（剩余 3 个远程 URL 失败、7 个本地源文件缺失）。settings/backup 平台驱动已落地；所有页面已从过渡 Vuex 门面迁到新服务/composable，Vuex 依赖与 `src/store` 已删除，E2E 数据准备已改用新服务；`openFingerprint` 和知识库目录展开状态均已迁入数据库，当前运行期 UI 不再读写 localStorage（localStorage 仅在启动旧来源域数据迁移时使用）。旧 DB 复制、笔记正文/资源内容迁移已完成；资源 GC 调度已完成；知识库描述编辑/展示已实现并通过 E2E。
- **Phase 3 剩余**：无功能性剩余。Worker 粘贴清洗经评估不实施：500 KB Word 风格文本粘贴用例不含图片/文件，`handleEditorPaste` 直接返回、由 ProseMirror 在主线程解析，336 ms 基准不是 DOMPurify 清洗耗时；DOMPurify 依赖 DOM，Worker 无法直接运行，替换清洗库也不能移除 ProseMirror 的主线程成本。安全源切换后的旧内容兼容性审计已完成（除已知不可恢复素材外，所有资源引用可解析）；新阅读器附件打开/分享/保存、应用锁启动解锁/后台重入及截屏/最近任务保护均已完成。
- **Phase 4 剩余**：最终数据库提交/清理保持不可中途取消（避免事务和数据不一致）。性能基准已补充（1.26 GB 手动备份构建约 10.6 秒；原有 500 KB 粘贴和长截图基线保留）。原生流式 ZIP 备份/恢复、旧版 ZIP/文件夹导入、恢复前回滚快照、跨 schema 备份兼容、备份压缩策略、恢复后资源清理、资源 GC 调度、SAF 目标目录、自动检查、设置页 UI、自动备份保留份数/容量上限策略、自动备份复制、旧版文件夹回退压缩、导出写入和主要原生耗时的进度/取消已完成。
- **Phase 5**：长图/PDF 与自适应分段优化已实现；阅读器已改为 DOMPurify 直接输出 `DocumentFragment` 单次挂载，超长笔记 Id=1002 真机从路由到内容就绪约 1.94 秒；长截图分段 10→5（旧耗时 5.69→3.43 秒为自动化轮询下采集，真实使用性能见上文帧保持修复）。Android 7–9 SAF 回退真机验证按当前范围暂缓。进度提示已补齐。
- **Phase 6**：首页/搜索/分类/日历/设置页面重构，返回键、知识点树，修复 P0/P1/P2 残留项。新建/编辑笔记的分类选择器、软删除数据语义、已完成/回收站视图、搜索分页验证、TabBar 路由 meta 和 P2 收尾已补齐。
- **Phase 7**：签名脚本已改为环境变量并移除仓库内密钥，CI 与 lint 基线已建立，临时密钥的 Release APK/AAB 构建与校验已通过，Android 10 真机 1.0.0→2.0.0 升级已完成。当前测试阶段继续使用现有测试签名、不轮换；Git 历史清理由人工处理；Android 7–9/11–16 设备矩阵与其余安装升级回归按当前范围暂缓。架构问题清单状态已同步，历史章节保留升级前背景。

## 当前已知风险/注意点

- 主要笔记编辑/阅读页面已接入新数据层，旧笔记编辑页已移除；所有页面已迁移到新数据层，`src/views` 中不再使用 Vuex。Vuex 依赖与 `src/store` 已删除，E2E 数据准备也改用新服务。当前仍不可发布。
- `npm run lint` 已清零；CI 会在 push/PR 上运行 lint、单元/集成测试、E2E 和 Web 构建，并在独立 Android job 构建 Debug APK、执行 16 KB 静态校验和 Android lint error 检查（远端首次运行结果待确认）。
- 浏览器开发 adapter 已接入，仅用于开发/测试；生产运行仍必须通过 Cordova SQLite 插件。
- `src/store`、Vuex 注册和 `vuex` 依赖均已移除，运行期与 E2E 均直接使用新服务。
- Cordova 插件已精简为 `cordova-sqlite-storage`、`cordova-plugin-camera`、`cordova-plugin-file` 和本地 `cordova-plugin-note-native`；Cordova 15/Android 构建已完成本地模拟器验证，并在 API 37 16 KB 页模拟器上完成运行时验证。
- v2 已提供应用内备份/恢复，并兼容转换 v1 表结构的备份；旧 `Android/data/.../files` 目录仍仅作为 v1 导入源，不再作为主数据目录；旧版 ZIP/文件夹导入、恢复前回滚快照和恢复后的孤儿资源清理已完成。
- 旧 release keystore 与明文密码仍在 Git 历史中。当前工作树已移除并从后续版本控制中忽略，但必须轮换签名密钥、清理历史后才能正式发布。
- 真机旧数据中仍有 7 个本地附件源文件已不存在（6 个 APK 与 `local/png.jpg`，对应 10 个占位），无法从当前数据恢复；远程旧图片首轮补全 110 个元素，后续补充重试又补回 3 张；当前剩余 5 个远程图片元素（3 个 URL：`mp.weixin.qq.com/undefined` 404 ×3、`leavescn.com` 在 HTTPS-only 策略下重定向到 HTTP、`runjian.com` 403），另有 4 个 `local/png.jpg` 占位。当前资源 1066 行/1066 文件一致。
- 当前 1.2 GB 资源规模下已通过原生流式备份/恢复（ZIP 约 1.265 GB、1070 个条目），主要原生耗时、自动备份复制、旧版文件夹回退压缩和导出写入均已支持取消；最终数据库提交/清理保持不可中途取消。自动备份默认保留 7 份且总容量上限 4 GB（可在设置页调整）；仍在设备存储占用方面需要关注。
- 旧版导入已改为原生流式提取，1.14 GB ZIP 和 1.0 GB 旧数据目录不再触发 OOM/容量上限；旧版内容后台转换的耗时尚需真机长时观察。
- 应用锁的截屏/最近任务保护已实现（`FLAG_SECURE`），并完成真机原生与设置开关联动验证；应用锁开启后的启动解锁/后台重入完整链路已由用户确认真机验证。
