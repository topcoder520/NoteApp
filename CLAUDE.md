# CLAUDE.md

This file provides guidance to Claude Code when working in this repository.

## 项目概览

NoteApp 2.0 是基于 Cordova 的 Android 笔记应用。技术栈：Vue 3 + Vite + Vue Router + Vant 4 + Tiptap。Cordova 侧使用 `cordova-sqlite-storage` 和本地原生插件 `cordova-plugin-note-native`；浏览器端使用 SQL.js + IndexedDB 运行测试。

升级目标、阶段状态和验证记录见 `docs/UPGRADE_PROGRESS.md`。`docs/ARCHITECTURE.md` 包含历史背景、2.0 架构说明和已同步的 P0/P1/P2 状态表，当前进度以 `UPGRADE_PROGRESS.md` 和源码为准。

## 常用命令

```bash
npm run dev            # 浏览器开发服务
npm test               # Vitest 单元/集成测试
npm run test:e2e       # Playwright 浏览器 E2E
npm run lint
npm run build          # 构建 Web 到 www/
npm run android:debug  # 构建 Web 和 Android Debug APK
npm run verify:apk     # 校验 APK 内 .so 的 ELF 16 KB 对齐和 zipalign -P 16
npm run release:apk    # 环境变量提供签名信息后构建 release APK
npm run release:aab    # 环境变量提供签名信息后构建 release AAB
```

Android 构建依赖 JDK 21、Android SDK 36 和 Gradle。发布构建通过 `scripts/android/build-release.mjs`
读取 `NOTEAPP_KEYSTORE_PATH`、`NOTEAPP_KEYSTORE_PASSWORD`、`NOTEAPP_KEY_ALIAS`、`NOTEAPP_KEY_PASSWORD`
（可选 `NOTEAPP_KEYSTORE_TYPE`）等环境变量；签名材料不得提交到仓库，完整说明见 `docs/RELEASE.md`。

## 架构

### 启动与数据层

- `src/main.js` 调用 `bootstrapApp()` 完成平台和数据层初始化，再挂载 Vue。
- `src/app/context.js` 保存应用上下文；页面和 store 通过 `getAppContext()`、`getServices()`、`getRepositories()` 取得数据库、资源服务等依赖。
- 数据层位于 `src/core/`：版本化数据库迁移、Repository、Service 和领域错误；平台适配位于 `src/platform/`。
- 笔记内容版本为 `ContentVersion=1`，使用 Tiptap 内容契约。旧 `ContentVersion=0` 笔记在后台批量转换，打开单篇时也会按需转换。
- 资源使用 SHA-256 去重，保存在应用私有目录；笔记通过 `note_resource` 引用资源，阅读/编辑时使用 blob URL。

### 编辑器与阅读器

- `src/components/editor/NoteEditor.vue`：Tiptap 编辑器、工具栏、资源图片/附件节点、站内引用和粘贴管线。
- `src/components/NoteReader.vue`：清洗后渲染、解密资源、待办切换和附件点击。
- 内容转换与清洗在 `src/core/content/`；旧 HTML 转换在 `legacyHtml.js`，迁移批处理在 `src/app/legacyContentMigration.js`。

### 路由与状态

应用使用命名路由视图：默认 `<router-view>` 承载主标签页，`<router-view name="NewNote">` 承载编辑/详情叠加页。路由在 `src/router/index.js`；Cordova 安全源下使用 hash history，知识库详情页按需加载。Vuex 已移除，页面统一通过 `src/app/context.js` 获取 services。

### 原生能力

本地插件位于 `android_plugins/cordova-plugin-note-native/`，提供：

- 旧数据库准备与受限文件读取（`prepareLegacyDatabase`、`readFileBase64`、`importLegacyFile` 原生流式直写）
- 旧 file 源 localStorage 读取（`readLegacyOriginStorage`，用于安全源切换后迁移 UI 状态）
- 备份文件导出/导入（`exportFile`、`copyContentUriToCache`、`copyInternalBackupToCache`）及原生流式 ZIP 构建/提取（`buildBackupArchive`、`extractBackupMetadata`、`extractBackupResources`）
- 长任务进度/取消查询（`getOperationProgress`、`cancelOperation`）
- 旧版 ZIP 导入的流式数据库/附件提取（`extractLegacyDatabase`、`extractLegacyFiles`）
- 旧版数据库临时导入（`copyFileToDatabase`）
- 长截图合成/PDF/媒体库保存（`composeLongImage`、`createPdfFromImages`、`saveFileToMediaStore`）
- SAF 文件/文件夹选择（`pickFiles`、`pickLegacyFolderZip`）
- HTTPS 下载（`downloadFile`）
- 文件打开/分享（`openFile`、`shareFile`，通过 FileProvider 临时授权）
- 生物识别（`isBiometricAvailable`、`biometricAuthenticate`）与屏幕保护（`setSecureDisplay`，切换 `FLAG_SECURE`）
- 剪贴板（`copyText`、`pasteText`、`clearClipboard`）
- 日历闹钟（`setCalendarAlarm`、`listCalendarAlarms`、`cancelCalendarAlarm`、`getCalendarAlarmStatus`，使用 AlarmManager + BroadcastReceiver + 通知频道）

`src/platform/cordova/cordovaMedia.js`、`src/platform/cordova/cordovaResourceStore.js` 和 `src/plugin/file.js` 封装这些能力；长截图逻辑在 `src/plugin/longScreenshot.js`。

## 已知状态

- 旧 `RichTextView`、旧笔记编辑页和旧文件选择/路径/打开/下载插件已移除。
- CSP、网络配置和权限已收紧；安全源已切换到 `https://localhost`，并在启动时通过原生桥接迁移旧 file 源 localStorage。
- 已从受跟踪路径移除旧 release keystore 和含明文密码的 build config；旧 key 仍在 Git 历史中，发布前必须轮换并清理历史，见 `docs/RELEASE.md`。
- Release 脚本已用一次性临时密钥验证 APK（v2 签名）和 AAB（jarsigner），并在最终功能变更后再次复验，16 KB 校验通过；该临时密钥已删除，真实密钥轮换仍未完成。
- 已在 API 37 x86_64 16 KB 页模拟器（`getconf PAGE_SIZE=16384`）上完成运行时验证：Debug APK 安装启动正常、`libsqlc-ndk-native-driver.so` 成功加载、SQLite 读写与笔记持久化通过；arm64 16 KB 真机尚未覆盖。
- 设置页新增“重试旧网页图片”：对旧远程图片走 HTTPS 下载（HTTP 源地址先尝试 HTTPS）。首轮把远程图片占位 115 降到 5、补全 110 个元素；后续在当前数据上补充重试又补回 3 张（runoob/xhscdn/fx361）。当前仍剩 5 个远程图片元素（3 个 URL：mp.weixin 404 ×3、leavescn HTTPS→HTTP、runjian 403）和 4 个 local/png.jpg 占位；当前资源 1066 行/1066 文件一致，旧 APK 等 7 个本地附件源文件缺失。
- 长截图/PDF（MediaStore + SAF 回退）已实现，旧截图和权限插件已移除；旧版应用 ZIP 和文件夹导入、资源 GC 调度、恢复后资源清理（含无数据行历史孤儿文件）均已实现。
- 长截图导出支持分段渲染/合成/保存进度覆盖层，进度文案和插件行为有单元测试；分段高度已改为 1200–2400 CSS px 自适应并限制每段约 4M 像素（`resolveSegmentHeight`）。Android 10 临时 30 节/10934px 笔记真机验证：10 段 5.69 秒→5 段 3.43 秒，输出均为 640×21868 JPEG；这些旧截图耗时数据在自动化轮询下采集，不代表真实使用（见下）。超过 80 段时拒绝一次性长图/PDF 导出并在确认框中提供“导出文本”；“导出文本”按段落保留换行、勾选、图片占位和表格，通过 UTF-8 .txt 保存到 Download/NoteApp。真机验证 Id=1001 超长笔记（预计 177 段）会提前提示，文本导出 526,484 字节/9,602 行。截图准备阶段会把 lazy 图片设为 eager，并在 `onclone` 中使用按显示尺寸 × scale 预缩放的 WebP 复制（`createImageReplacements`）。**真实速度关键**：Playwright 的页面轮询会持续请求 rAF，导致测试“偏快”——ADB 触摸真实流程对 `2号线`（15 张照片、4 段）为 32–58 秒，而开启轮询约 6 秒；`exportLongScreenshot` 已用 `startFrameKeepAlive` 在导出期间保持 rAF 请求、`finally` 停止，修复后关闭 CDP、仅 ADB 点击的真实导出为 **6.37 秒**，输出 640×17504 JPEG；此前 3.94/4.15 秒等数字受自动化轮询影响，不可作为普通使用耗时。
- 长笔记阅读器渲染已改为 DOMPurify 直接输出 `DocumentFragment` 并由 `NoteReader` 单次挂载，避免二次 HTML 解析；本地 jsdom 519 KB/20,000 元素微基准约 693→499 ms，真机最长笔记（Id=1002，约 587 KB）从路由到内容就绪约 1.94 秒。Worker 粘贴清洗经评估不实施（该 500 KB 文本粘贴基准由 ProseMirror 主线程解析主导，且 DOMPurify 依赖 DOM）；保留现有主线程粘贴处理。
- 编辑器列表标记已修复：共享 `note-content.less` 恢复 `ul`/`ol` 的 disc/decimal 及嵌套 marker（此前被 Vant 全局 reset 清掉）；文字颜色改为 12 项底部调色板（含默认清除，hex/rgb 归一化选中态）；阅读器点击正文图片直接打开全屏大图预览，长按（Vant `longPress`）才弹出仅含保存到下载/分享图片的操作菜单。自动备份调度在启动及每次解锁回前台后重新检查（旧的模块级 once 标记会让长驻进程超过 24h 后不再触发）；设备当前两份自动备份，最近一份 12-22 18:15，24h 间隔下截至 12-23 00:03 尚未到期，retention=3 / 4GiB 设置未超限。
- 设置页已按“安全 / 自动备份 / 备份与恢复 / 笔记管理 / 数据维护”五组带标题分区；保留条件显示，底部 padding 88px 避免最后一项被固定 TabBar 遮挡。
- 阅读页新增“回到首行”浮钮（滚动超过 240px 显示，点击立即归零）和按笔记保存的阅读进度（`app_setting["readingProgress:<Id>"]` 存 `scrollTop`/`scrollRatio`/`updatedAt`，滚动 300ms 防抖、切换与卸载时冲刷，加载后用 ratio 恢复）；Android 10 验证 Id=1001 在 60,000px 处关页重进和冷重启后均恢复。超大文本粘贴优化方案已记录在 `docs/UPGRADE_PROGRESS.md` 的“尚未完成”中，暂不实现。
- 日历页保持 Vant 懒渲染（全量渲染 2557 天会卡顿）；通过 `calendar-wrap` 滚动捕获 + `onActivated` 检查的可见性看门狗，发现可见月份只剩占位时先 ±1px 滚动轻推触发 Vant 重算，两次无效才在该会话退回 `lazy-render=false` 保底。真实日期用 `[role="gridcell"]` 判断（占位 `.van-calendar__day` 没有该 role）。Android 10 实测打开约 452ms（全量约 1202ms），151 个实际日期渲染、扫描 47 个位置无空白、保底未触发；E2E `calendar.spec.js` 覆盖占位存在、滚动与 Tab 往返。
- 日历闹钟已实现：日历右上角“闹钟”进入 `CalendarAlarmView`，可设置/查看/取消一次性提醒；原生 `NoteNativeCalendarAlarms` 用 SharedPreferences + AlarmManager（精确优先、失败回退 idle 闹钟）+ Receiver 发高优先级“日历闹钟”通知，条目在触发后移除。`NoteNativeAlarmRestoreReceiver` 处理开机/更新时间/应用更新重调度（清单已配置，未做真实重启验证）；`App.vue` 启动/解锁/每次恢复前台调用 `restoreCalendarAlarms` 补回丢失的 AlarmManager 调度，并保留最近 60 秒内到期条目立即补发。`NoteNativeAlarmService` 是闹钟待触发期间的低优先级前台保活服务（常驻通知“有 N 个闹钟待提醒”，无闹钟自动停止）。**重要限制**：华为真机从最近任务划掉卡片/系统强行停止会立即杀进程和前台服务并清空 AlarmManager（Doze 白名单也无效），无法自恢复；提醒页已指导按 Home/返回离开、不要划掉/强停；实测按返回键关闭 Activity 后仍按时触发。Android 10 验证：进程被 `am kill` 后仍触发、Home 后通知栏可见、启动恢复/60 秒宽限补发/取消清理通过。Android 12+ 精确闹钟回退与 Android 13+ 通知运行时授权未在设备矩阵验收。
- 系统日历提醒同步已实现（用户选择的“划掉应用后仍提醒”方案）：`CalendarAlarmView` 默认开启“同步到系统日历”，首次请求 READ/WRITE_CALENDAR，授权后列出可写日历（本机 Phone / BOSS直聘）。`NoteNativeSystemCalendar` 向 CalendarContract 插入 event（标题=提醒内容，DTSTART=triggerAt，5 分钟）和 minutes=0/METHOD_ALERT reminder；闹钟记录保存 `calendarId`/`calendarEventId`；取消时同时删除事件，取消失败会提示；本地 Receiver 到点先查提醒仍存在则抑制 NoteApp 通知，不存在则回退。已增加“打开日历通知设置”按钮。Android 10 实测：本机 Calendar 通知默认关闭，开启后同步事件在 `am force-stop`（pid 为空）时仍由 `com.android.calendar` 通知；应用存活时仅日历通知无重复；取消删除日历事件通过；权限弹窗/日历选择/事件与提醒行均已核对。**必须保持系统日历通知开启**；Android 13+ 运行时通知授权等设备矩阵仍未验收。
- 日历页现在会显示闹钟标记：`CalendarView` 激活/前台每 30 秒调用 native `listCalendarAlarms`，用 `groupAlarmsByDate` 按本地日期分组，在有闹钟的日期格左上角显示铃铛（与右上角笔记 bookmark 点共存，懒渲染保持）。点击日期打开原笔记弹窗时，若当天有闹钟，顶部卡片显示动态标题（当天为“当天闹钟”，其他日期为“M月D日闹钟”，跨年带年份）+数量，每个闹钟按“时间+内容”竖向一行（约 24vh 后区内纵向滚动，无需横向滑动）；有摘要时隐藏 nav 的 46px 顶部空白去除，笔记列表紧随。真机验证当天/24 日标题正确、4 行纵向排列、下方笔记正常；取消测试后仅保留用户的“日历提醒”闹钟。
- 笔记导出新增 HTML：ViewNoteView“导出内容”子菜单追加“导出 HTML”，调用 `src/app/noteHtmlExport.js`。导出文档为自包含 HTML（内联样式、标题/创建时间/导出时间，正文经 DOMPurify 清洗，checkbox disabled，外链 target blank），图片通过资源服务读字节后以 data URL 嵌入，缺失图片显示占位。文件名 `安全标题-时间.html`，经临时文件 + `saveFileToDownloads('text/html')` 保存并清理。Android 10 真机验证 Id=251“单例模式”导出为 28,603 字节 HTML（含 1 张内嵌 data 图片、无 script），测试文件已删；新增 `noteHtmlExport.test.js` 3 用例。
- 笔记详情右下角目录按钮已改为完全可见的 52×52 按钮（原 `.leftMenu` width 44px、right -22px 只有 22px 窄条可点）；位于 right 18px、bottom 96px+safe-area，显示 bars 图标+“目录”，在“回到首行”按钮上方且不重叠。`openMenu` 改为切换：点击打开分类弹窗，按钮文案/图标变为“关闭”/cross、aria-label 变关闭分类目录；再次点击关闭，反复可用；按钮 z-index 2100 高于弹窗（实测 2002），弹窗上方 ElementFromPoint 仍命中 leftMenu。Android 10 实测 rect x=290..342/视口 360，打开、关闭、重开均无 pageerror；`reader-directory-button.spec.js` 覆盖切换。
- 应用锁页两个按钮（验证身份/退出应用）已用 `.app-lock-actions` flex column + gap 14px 包裹；原 `.app-lock-exit margin-top:10px` 被后加载的 Vant `.van-button{margin:0}` 同优先级覆盖，实测两按钮无间距。Android 10 锁定页验证 gap=14px，两 44px 按钮上下边界不再相接，截图正常。
- 应用内 ZIP 备份/恢复已落地：`src/core/backup/`、`src/app/backupManager.js`、`src/app/backupScheduler.js`；Cordova 自动备份保留 7 份、24 小时检查，设置页支持手动导出/导入、自动备份恢复、旧版应用 ZIP/文件夹导入；普通备份恢复前会先创建回滚快照，并支持把 v1 表结构备份转换为当前 schema；已压缩 MIME 资源备份时不做二次 deflate。自动备份另有总容量上限（默认 4 GiB，可在设置页选择保留份数 1–7 和空间上限 2/4/8 GB 或“不限”），超额时清理最旧自动备份并始终保留最新一份；手动/旧版备份不受影响。
- 启动后约 8 秒会调度资源 GC（24 小时一次、保留 24 小时、清理无引用资源行及其文件，并扫描无数据行的存储孤儿文件）；恢复/旧版导入后会清理旧数据库跟踪的资源文件，删除失败的资源行可在后续 GC 重试。
- 应用锁在启动前先显示全屏门禁，验证失败/取消时保持锁屏并提供重试/退出；Cordova 后台停留超过 30 秒会在恢复时重新验证。API 37 模拟器已验证设备凭据/虚拟指纹启动解锁和后台 30 秒重入；截屏与最近任务保护通过原生 `FLAG_SECURE` 实现，启动和设置开关联动，真机已验证防截屏、最近任务隐藏和开关切换；用户已确认应用锁开启后的真机启动解锁/后台重入完整链路验证完成。
- 已在 Android 10 真机（HUAWEI YAL-AL10）上用旧签名做了一次保留数据的 1.0.0→2.0.0 升级验证：`note` 表 892 条（858 条笔记 + 34 个知识库）、115 个分类保留，内部数据库迁移到 v2，旧内容转换最终全部完成；设备当前装着旧签名的可调试 2.0 测试版，正式发布前必须轮换密钥。
- 真机升级暴露出旧附件 base64 迁移 OOM；已将桥接 base64 上限降到 16 MiB、为大文件回退路径加保护并新增测试，修复后应用在真机稳定运行且迁移完成；随后新增原生流式直写、资源登记与后台占位修复，已恢复 66.9/27.8/33.6/108.5 MB 旧附件，并修复 6 个 0 字节资源文件；该轮资源完整性审计 1030 行/1030 文件、无大小不一致。
- 真机 1.2 GB 数据已通过原生流式 ZIP 备份/恢复验证：手动备份生成 1.265 GB/1070 个条目的 ZIP；从文件恢复和自动备份恢复均通过，恢复前会生成当前数据的自动回滚快照。恢复后 5 张表与备份逐行一致、1068 个资源文件与数据库路径/大小匹配；测试快照已清理。备份/恢复进度层和可取消原生步骤已实现；自动备份复制现已改为原生流式复制并支持取消，旧版文件夹回退压缩和导出写入也支持取消（导出取消会删除未完成的目标文档）；最终数据库提交/清理保持不可中途取消。自动备份保留份数与总容量上限策略已实现。
- 旧版备份/文件夹导入已改为原生流式提取，并优先自动识别旧版 `externalDataDirectory`；1.14 GB ZIP 和约 1.0 GB 旧数据目录已在 Android 10 真机验证不再 OOM/触发容量上限。验证后已恢复当前数据。
- 阅读器附件支持打开/分享/保存到下载：Android 10+ 通过 MediaStore 保存到 `Download/NoteApp`，旧版本回退系统文档选择器；保存时会处理 MediaStore 重名并返回实际文件名。打开/分享使用独立的 `NoteNativeFileProvider` 子类、显式目标包 URI 授权和原始文件名缓存别名；真机已验证保存、重名后缀、文本编辑器打开和原始文件名显示，分享流程复用同一授权机制但未实际发送文件。Android 7–9 回退仅由单元测试覆盖。
- 真机当前数据为 893 条 note、1066 个 resource、1259 条 note_resource；在补回旧远程图片后已生成新的手动备份 `NoteApp-backup-20261222-133515433.zip`，旧的手动备份保留。
- 知识库目录展开状态已迁入 `app_setting.categoryTreeExpandedKeys`（JSON 键数组）；启动时迁移旧 `cy_*` localStorage 键并在写库成功后删除；知识库详情页不再直接访问 localStorage，旧 Vuex localStorage getter/mutation 已删除。
- 页面迁移完成：全部页面已改用 notes/categories/knowledgeBases 服务；Vuex 依赖、`src/store`、`main.js` 注册和 `src/store/mutations.js` 均已移除。`src/app/listRefreshState.js` 的 mark/consume 取代旧 RefreshListState。E2E 测试也改为在页面内动态导入 `/src/app/context.js` 后直接调用新服务准备数据。CategoryDetailView 初始化时必须先 `await expandedKeysReady` 再设置 treeData，否则 Ant Tree 的折叠事件会删除已保存的展开键。
- 新建/编辑笔记页支持通过分类选择器把笔记放入知识库或知识库下的分类，未选择时保存为“未分类”。
- 笔记删除已改为写 `DeletedAt` 的软删除，完成状态继续由 `State` 表示；设置页“已完成/回收站”可恢复或永久删除，软删除期间资源引用保留。
- TabBar 可见性由路由 `meta.hideTabBar` 控制，旧的 `SelectTabBar` Vuex 状态和生命周期调用已移除；搜索 E2E 已验证可加载超过第一页。
- 已清理未使用的路由出口、全局组件和死删除逻辑，列表 key 使用业务 `Id`；架构文档 P0/P1/P2 状态表已同步，搜索 LIKE 模糊查询暂保留。
- Cordova 安全源下使用 hash 路由，避免刷新 SPA 路径时 asset loader 找不到 `www/Setting`。
- `npm run lint` 已清零；`.github/workflows/ci.yml` 在 push/PR 上运行 lint、单元/集成测试、E2E 和 Web 构建，并有独立的 Android Debug 构建 + `npm run verify:apk` job（远端尚未首次运行）。
- 当前测试基线：单元/集成测试 126 个、浏览器 E2E 20 个。
- 当前验收范围（2026-12-22 负责人确认）：仅 Android 10；Android 7–9 / 11–16 设备矩阵和 Android 7–9 SAF 回退真机验证暂缓、后续再验证；当前测试继续使用现有测试签名、不轮换，Git 历史清理由人工处理。正式发布前仍按 `docs/RELEASE.md` 执行新密钥和发布检查。

## 构建钩子

`scripts/android/hook_after_build.js` 在 Android 构建完成后打印 APK/AAB 输出路径和大小。
