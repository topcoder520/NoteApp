# NoteApp 技术架构与业务逻辑说明

> 本文档基于升级前的仓库源码整理，同时记录 2.0 升级后的架构与 P0/P1/P2 状态；历史章节作为升级前背景保留，当前进度以 `docs/UPGRADE_PROGRESS.md` 和源码为准。
> 应用标识：`com.github.topcoder520`（config.xml），应用名：`Note笔记`。  
> 与 `README.md`、`CLAUDE.md` 描述不一致的地方，以源码行为为准；相关差异在正文及第 13 节标出。

## 目录

1. [项目定位与核心概念](#1-项目定位与核心概念)
2. [技术栈与依赖](#2-技术栈与依赖)
3. [目录结构与职责](#3-目录结构与职责)
4. [启动流程与运行时架构](#4-启动流程与运行时架构)
5. [路由与页面外壳](#5-路由与页面外壳)
6. [页面功能与交互逻辑](#6-页面功能与交互逻辑)
7. [数据模型](#7-数据模型)
8. [核心业务规则与典型流程](#8-核心业务规则与典型流程)
9. [数据访问层：Vuex Action 与 SQLite 封装](#9-数据访问层vuex-action-与-sqlite-封装)
10. [富文本编辑器 RichTextView](#10-富文本编辑器-richtextview)
11. [原生能力、文件与本地存储](#11-原生能力文件与本地存储)
12. [构建、运行与发布](#12-构建运行与发布)
13. [已知问题、风险与技术债](#13-已知问题风险与技术债)
14. [继续开发指南](#14-继续开发指南)
15. [快速定位索引](#15-快速定位索引)

---

## 1. 项目定位与核心概念

NoteApp 是一个**离线优先的个人笔记 / 待办任务应用**：

- 前端是一个 Vue 3 单页应用，打包后放入 Cordova 的 `www/` 目录运行。
- 数据全部保存在本机 SQLite，不依赖后端、账号、登录或云同步。
- 主界面是“待完成列表”，同时提供知识库（归类）、日历和设置四个标签页。
- 笔记内容是一个基于 `contenteditable` 的富文本 HTML 编辑器，支持图片、文件、待办复选框、站内笔记链接。
- Android 原生能力通过 Cordova 插件封装为 Promise API 使用；`browser` 平台主要用于开发期预览。

### 1.1 领域模型速览

```mermaid
flowchart TD
    KB["note 表 · SType=1<br/>知识库"]
    CAT["note_category 表<br/>分类（只支持一层）"]
    NOTE["note 表 · SType=0<br/>笔记 / 待办"]
    UNC["note_category_Id=0<br/>知识库内未分类笔记"]

    KB -->|"note_category.note_Id = KB.Id"| CAT
    KB -->|"note.ParentId = KB.Id"| NOTE
    CAT -->|"note.note_category_Id = CAT.Id"| NOTE
    NOTE -.-> UNC
```

关键概念：

| 概念 | 代码载体 | 说明 |
|---|---|---|
| 笔记 / 待办 | `note` 表中 `SType=0` 的行 | 标题、HTML 内容、状态、置顶排序等 |
| 知识库 | `note` 表中 `SType=1` 的行 | 复用 `note` 表存放“归类”页中的知识库 |
| 分类 | `note_category` 表 | 归属于某个知识库；只支持一层，不能再嵌套分类 |
| 未分类笔记 | `note_category_Id=0` | 可能属于某个知识库（`ParentId>0`），也可能是完全独立的笔记（`ParentId=0`） |
| 待完成 | 笔记 `State=1` | 主列表只查这个状态 |
| 已完成 | 笔记 `State=0` | 主列表不显示；搜索、日历、知识库树仍可能查到 |
| 置顶 / 常用 | `Sort>1` | 笔记的“置顶”和知识库的“常用”共用该字段，值取操作时的毫秒时间戳 |
| 分类展示名 | `note.Category` | 冗余存储的路径字符串，如 `知识库标题/分类名`、`知识库标题/未分类`、`未分类` |
| 笔记链接 | `appnote:Id=<Id>` | 不是 Android 深度链接，只是应用内剪贴板协议字符串 |

### 1.2 关键特征

- **三层结构**：知识库 → 分类（一层）→ 笔记；不属于知识库的笔记是顶层“未分类”。
- **当前任务列表语义**：首页标题是“待完成列表”，已完成笔记被隐藏；搜索和日历显示所有状态。
- **日期字段是创建日期**：`Year/Month/Day` 只在新建时写入，编辑笔记不会改变，因此日历按创建日期归档。
- **分类归属主要由入口决定**：页面参数会把当前知识库/分类带给新建笔记；普通新建入口创建的笔记为顶层未分类。

---

## 2. 技术栈与依赖

### 2.1 运行时

| 类别 | 库 / 插件 | 版本 | 用途 |
|---|---|---|---|
| 框架 | Vue | `^3.2.13` | 页面与组件 |
| 路由 | Vue Router | `^4.0.3` | HTML5 History 模式路由 |
| 状态 | Vuex | `^4.0.0` | 单 store、无 modules；保存数据库实例和页面刷新标志 |
| UI | Vant | `^4.6.2` | 主要 UI 组件和图标 |
| UI | Ant Design Vue | `^4.0.0` | 仅知识库详情页的 `Tree` |
| 图标 | `@ant-design/icons-vue` | 未直接声明 | 知识库详情页的 `DownOutlined`；目前靠 `ant-design-vue` 传递依赖 |
| 富文本 | `contenteditable` + `document.execCommand` | 浏览器内建 | 编辑器内核；没有使用第三方编辑器 |
| 截图 | `html2canvas` | `^1.4.1` | 笔记长图截图 |
| 本地数据库 | `cordova-sqlite-evcore-extbuild-free` | `^0.18.0` | Android 端 SQLite；browser 端回退 WebSQL |
| Android 容器 | `cordova-android` | `^12.0.0` | APK/AAB 打包 |
| 浏览器容器 | `cordova-browser` | `^6.0.0` | 开发预览 |

其余 Cordova 插件：相机、指纹、文件、文件选择、路径解析、文件打开、剪贴板、权限；另有仓库内自定义插件 `cordova-plugin-downresource`。

### 2.2 构建与样式

- Vue CLI 5（`@vue/cli-service ~5.0.0`）、Babel、ESLint 7、Less 4。
- ESLint 继承 `plugin:vue/vue3-essential` 和 `eslint:recommended`。
- 主题由 [src/App.vue](../src/App.vue) 中全局 CSS 变量定义（原木/豆沙绿风格），并覆盖了一部分 Vant CSS 变量。
- 无 TypeScript、无测试脚本、无 CI 配置。

### 2.3 容易误解的点

- [src/plugin/request.js](../src/plugin/request.js) 只有被注释掉的 axios 代码和一个空的 `fetchImage`，**没有 HTTP 请求实现**，项目未安装 axios。
- [src/plugin/calendar.js](../src/plugin/calendar.js) 是农历/节气/节日换算库，**不是系统日历集成**。
- 后台没有网络数据源，当前只有图片/文件下载会访问网络。
- 指纹验证只用于启动时的“门禁”，并不加密 SQLite 数据；数据库文件本身是明文。

---

## 3. 目录结构与职责

```text
NoteApp/
├─ src/
│  ├─ main.js                     Vue 应用入口、Vant/Ant 组件注册
│  ├─ App.vue                     路由外壳、TabBar、启动初始化、主题变量
│  ├─ router/index.js             全部路由
│  ├─ store/
│  │  ├─ index.js                 createStore，无 modules
│  │  ├─ state.js                 全局状态
│  │  ├─ getters.js               IsShowTabBar、getLocalItem
│  │  ├─ mutations.js             设置数据库、刷新标志、TabBar、localStorage
│  │  ├─ actions.js               业务查询/写入与数据库初始化（核心）
│  │  └─ actions_bak.js           旧实现残留，未被引用/注册
│  ├─ plugin/
│  │  ├─ sqllite.js               SQLite 通用 CRUD 封装
│  │  ├─ file.js                  文件/图片/截图/下载
│  │  ├─ camera.js                相册与拍照
│  │  ├─ fingerprint.js           指纹验证
│  │  ├─ calendar.js              农历算法
│  │  ├─ clipboard.js             剪贴板
│  │  └─ request.js               空实现（历史残留）
│  ├─ util/
│  │  ├─ config.js                Cordova 文件目录，deviceready 后填充
│  │  ├─ date.js                  时间格式化、月前后推算
│  │  └─ path.js                  MIME 检测、file:// 路径迁移修复
│  └─ views/
│     ├─ notes/                   NotesView / AddNoteView / ViewNoteView
│     ├─ category/                CategoryView / AddCategoryView / CategoryDetailView
│     ├─ search/SearchView.vue
│     ├─ calendar/CalendarView.vue
│     ├─ setting/SettingView.vue
│     └─ common/RichTextView.vue  共用富文本编辑器
├─ android_plugins/
│  └─ cordova-plugin-downresource/  自定义原生下载插件
├─ public/index.html             CSP、cordova.js、#app 挂载点
├─ config.xml                    Cordova 配置、Android 权限、图标、启动屏、hook
├─ scripts/android/hook_after_build.js  构建后输出文件名/大小（APK 还会被 cmd 打开）
├─ build-apk.json / build-aab.json       release 签名参数（升级前；2.0 已移除）
├─ build-*.bat                   发布构建脚本
├─ my-release-key.keystore       升级前签名 keystore（已移至未跟踪 release-local/）
├─ www/                          Vue 构建输出
└─ plugins/                      已添加的 Cordova 插件（平台相关目录通常被 gitignore）
```

相关入口文件：

- [src/main.js](../src/main.js)
- [src/App.vue](../src/App.vue)
- [src/router/index.js](../src/router/index.js)
- [src/store/actions.js](../src/store/actions.js)

---

## 4. 启动流程与运行时架构

### 4.1 运行时结构

```mermaid
flowchart LR
    subgraph WebView["Cordova WebView / 浏览器"]
        HTML["index.html<br/>#app + cordova.js"] --> APP["App.vue"]
        APP --> VIEWS["views/*"]
        VIEWS --> VUEX["Vuex store"]
        VIEWS --> PLUGINS["plugin/file·camera·fingerprint·clipboard"]
        VUEX --> SQL["plugin/sqllite.js"]
        VIEWS --> LS["localStorage"]
    end
    SQL -->|Android| SQLITE["SQLitePlugin<br/>NoteDatabase.db"]
    SQL -->|browser| WEBSQL["window.openDatabase (WebSQL)"]
    PLUGINS --> NATIVE["Cordova Native Bridge"]
```

### 4.2 启动时序

1. `public/index.html` 加载 `cordova.js`，Vue CLI 注入打包后的脚本。
2. [src/main.js](../src/main.js) 注册 Vuex、Router、Vant 组件和 Ant Design 的 `Tree`，挂载 `#app`。
3. [src/App.vue](../src/App.vue) 的 `onMounted` 派发 `startupDatabase`。
4. `startupDatabase` 在 `document` 上注册 `deviceready` 监听，然后：
   - 用 [src/util/config.js](../src/util/config.js) 中的 `filesPath` 作为数据库目录打开 `NoteDatabase.db`；
   - 把数据库实例提交到 `store.state.database`；
   - 依次调用 `createTable` 创建 `note`、`note_category`、`note_version`，但这些 Promise **没有被 await**；
   - resolve 数据库实例。
5. 打开数据库后，App 读取 `localStorage['openFingerprint']`：
   - 若为字符串 `"true"`，调用指纹插件进行验证；成功后才 `router.push('/')`；失败时若错误码为 `3` 则 `navigator.app.exitApp()`，否则 Toast；
   - 否则直接 `router.push({ path: '/', replace: true })`。
6. App 调用 `navigator.splashscreen.show()`，500ms 后 `hide()`。

### 4.3 启动阶段的注意点

- **只监听 `deviceready`**：`startupDatabase` 不会检测事件是否已经触发；`npm run serve` 单独启动时没有真正的 Cordova 环境，`deviceready` 不会触发，数据库初始化会一直挂起。
- **初始化与渲染存在竞态**：首页在启动时即渲染，列表的 `onLoad` 可能在数据库打开、建表完成前就派发查询；此时 `state.database` 还是初始的 `{}`，或表尚未创建。`createTable` 也没有被 `startupDatabase` 等待。
- **`navigator.splashscreen` 未做存在性判断**：仓库的 `package.json` / `plugins` 中没有 `cordova-plugin-splashscreen`，但 `config.xml` 和 README 都有相关配置；缺插件时会抛异常（当前会被 `.catch` 捕获并打印）。
- **初始化失败不会 reject**：`openDatabase` 和 `startupDatabase` 都没有错误分支处理，页面只能表现为空数据。

### 4.4 页面外壳与 TabBar

[src/App.vue](../src/App.vue) 的模板结构：

1. 默认 `<router-view>`：四个主标签页，包在 `<keep-alive>` 中。
2. 命名 `<router-view name="NewNote">`：添加/查看笔记、添加/查看知识库、搜索等叠加页，不缓存。
3. 命名 `<router-view name="SearchNote">`：**当前路由未使用**，属于历史残留。
4. `<van-tabbar route>`：笔记 `/`、归类 `/Category`、日历 `/Calendar`、设置 `/Setting`。

TabBar 显隐不是由路由元信息决定，而是由全局状态 `CurTabbarIndex` 控制：

- `getters.IsShowTabBar` 返回 `CurTabbarIndex != 1`。
- 叠加页在 `onMounted` 中 `commit('SelectTabBar', 1)`，在 `onUnmounted` 中 `commit('SelectTabBar', -1)`。
- 四个主标签页在 `onActivated` 中 `commit('SelectTabBar', -1)`。
- `mutations.SelectTabBar` 对 `-1` 的处理是“恢复上一个索引”，并清空 `PreTabbarIndex`；状态本质上只有“0 = 显示 / 1 = 隐藏”两个语义，但被复用为索引。

后续新增叠加页时必须沿用这套生命周期约定，否则 TabBar 会错误显示/隐藏。更稳妥的方向是改为路由 `meta.hideTabBar` + 全局路由守卫。

### 4.5 路由模式

使用 `createWebHistory(process.env.BASE_URL)`。在 Cordova WebView 中依赖应用内 URL 根路径运行；请避免把它改成 hash 模式前不考虑已有页面跳转及浏览器平台调试方式。

---

## 5. 路由与页面外壳

路由定义见 [src/router/index.js](../src/router/index.js)：

| 路径 | 路由名 | 组件 | 渲染视图 | 说明 |
|---|---|---|---|---|
| `/` | `NotesView` | [NotesView.vue](../src/views/notes/NotesView.vue) | 默认视图（keep-alive） | 主标签页：待完成列表 |
| `/Category` | `CategoryView` | [CategoryView.vue](../src/views/category/CategoryView.vue) | 默认视图（keep-alive） | 主标签页：知识库列表 |
| `/Calendar` | `CalendarView` | [CalendarView.vue](../src/views/calendar/CalendarView.vue) | 默认视图（keep-alive） | 主标签页：日历 |
| `/Setting` | `SettingView` | [SettingView.vue](../src/views/setting/SettingView.vue) | 默认视图（keep-alive） | 主标签页：设置 |
| `/AddNote` | `AddNoteView` | [AddNoteView.vue](../src/views/notes/AddNoteView.vue) | `NewNote` | 新建 / 编辑 / 复制笔记 |
| `/ViewNote` | `ViewNoteView` | [ViewNoteView.vue](../src/views/notes/ViewNoteView.vue) | `NewNote` | 查看笔记详情与操作菜单 |
| `/AddCategory` | `AddCategory` | [AddCategoryView.vue](../src/views/category/AddCategoryView.vue) | `NewNote` | 新建 / 编辑知识库 |
| `/CategoryDetail` | `CategoryDetailView` | [CategoryDetailView.vue](../src/views/category/CategoryDetailView.vue) | `NewNote` | 知识库详情树 |
| `/Search` | `SearchView` | [SearchView.vue](../src/views/search/SearchView.vue) | `NewNote` | 搜索（嵌入 NotesView） |

没有全局路由守卫、登录拦截或权限控制。页面主要通过 `query` 传递参数，全部为字符串；需要数字时组件自行用 `Number()` 转换。

---

## 6. 页面功能与交互逻辑

### 6.1 NotesView（`/`，也是搜索/日历的内嵌列表）

**职责**：分页展示笔记列表，支持完成、置顶、下拉刷新、进入详情、新建。

Props：

| Prop | 类型/默认 | 作用 |
|---|---|---|
| `Date` | `{Year:0, Month:0, Day:0}` | 非 0 时按创建日期过滤 |
| `IsAll` | Boolean，false | true 时不过滤状态、不显示置顶/完成按钮，并按时间排序（用于搜索、日历） |
| `ShowNavBar` | Boolean，true | 是否显示内部标题栏 |
| `Lazyload` | Boolean，false | true 时禁用列表自动分页加载（搜索结果只取第一页） |
| `QueryItem` | `{ParentId:0, note_category_Id:-1, Keywords:''}` | 搜索/分类过滤条件 |

请求逻辑：

```js
dispatch('getNoteListByPage', {
  pageIndex, pageSize: 20,
  Year, Month, Day,
  State: IsAll ? 0 : 1,
  Sort: IsAll,
  kw: QueryItem.Keywords,
  ParentId: QueryItem.ParentId,
  note_category_Id: QueryItem.note_category_Id
})
```

- 首页（`IsAll=false`）：`State=1`，只查待完成笔记；排序为 `Sort DESC, Timestamp DESC`。
- 搜索/日历（`IsAll=true`）：`State=0` 在 action 中被解释为“不加状态过滤”；`Sort=1` 使 SQL 只按 `Timestamp DESC` 排序。
- `note_category_Id=-1` 表示全部；`0` 表示未分类；`>0` 表示具体分类。
- 列表不查询 `Content` 字段（`ignore=['Content']`），只取标题等元信息。

交互：

- 向右滑动露出左侧操作区（`#left`）的“置顶 / 取消置顶”：`Sort > 1` 时取消置顶，否则把 `Sort` 设为 `Date.now()`；该操作区只在 `IsAll=false` 时存在。
- 向左滑动露出右侧操作区（`#right`）：`State=1` 时显示“已完成”，确认后调用 `delNote({Id, real:0})`，本质是把 `State` 改为 0，并在本地列表中删除该项；`State=0` 且处于搜索/日历（`IsAll=true`）时显示“待完成”，点击后调用 `updateNoteSort` 把状态恢复为 1。
- `onActivated` 时读取 `store.state.RefreshListState`，若为 true，则清空列表并从第 1 页重新加载。
- 监听 `Date`、`QueryItem` 的深变化，条件变化后重新加载第一页。
- `beforeClose` 对左右滑动返回一个永不 resolve 的 Promise，使单元格保持打开，由按钮点击自行处理操作；点击列表项或外部才关闭。

注意点：

- 搜索/日历（`IsAll=true`）仍然可以在右侧操作区完成或恢复状态，只是不显示置顶按钮。
- 搜索只加载第一页（`pageSize=20`）且不会继续触发分页，因为 `Lazyload=true` 时 `onLoad` 只结束 loading。
- 主标题为“待完成列表”；首页不展示已完成项目。

### 6.2 AddNoteView（`/AddNote`）

**职责**：新建、编辑、复制笔记；富文本编辑保存。

支持的 query 参数（可组合，但通常只传一种入口参数）：

| 参数 | 含义 |
|---|---|
| `Id` | 编辑已有笔记；`>0` 时加载该笔记 |
| `cpId` | 复制已有笔记，标题前缀 `[复制] `，保存时走新增 |
| `aId` | 来源于另一篇笔记的上下文：继承其 `Category`、`ParentId`、`note_category_Id` |
| `CyId` | 知识库 Id：设置 `ParentId=CyId`、`Category=<知识库标题>/未分类`、`note_category_Id=0` |
| `NCId` | 分类 Id：通过 `getCategoryById` 得到分类名与所属知识库，设置分类关系 |
| `State` | 新笔记状态，缺省为 1；传 `0` 则新建为已完成。`ViewNoteView`、`CategoryDetailView` 新建入口会传 `State: 0` |

页面数据加载顺序：

1. `Id>0`：`getNoteById`，进入“编辑笔记”模式。
2. `cpId>0`：`getNoteById(cpId)`，加载来源内容并设标题。
3. `CyId>0`：`getNoteById(CyId)`，获取知识库标题。
4. `NCId>0`：`getCategoryById(NCId)`，获取分类及知识库信息。

保存（`onClickRight`）：

1. 取 `RichTextView` 的最新 HTML 内容；若标题为空，则用正文纯文本前 50 个字符作为标题；若标题和正文都为空则提示“请输入内容”。
2. 编辑模式调用 `updateNote`；新增模式调用 `addNote` 并写入 `CreateTime`、当前 `Year/Month/Day`、`Timestamp`。
3. 新增成功时记录 `setRefreshListState(true)`；编辑模式没有显式设置该刷新标志，当前依赖返回后 ViewNote 重新加载。后续如果新增从列表直接编辑的入口，需要显式刷新列表。
4. 若来自 `aId` 或 `cpId`，用 `replace` 进入 `/ViewNote?Id=<新/当前Id>`；否则 `history.back()`。

特殊点：

- 知识库/分类 Cascader 选择 UI 整段被注释掉，`options` 与 `onChange/onFinish` 逻辑仍在，属于未启用功能。
- `updateNote` 不更新 `Year/Month/Day/State`，所以编辑已有笔记不会改变日历归档日期，也不会改变完成状态。
- 新增笔记是否已有 WebSQL/SQLite 的自增 `Id` 由 `resolve.insertId` 提供。

### 6.3 ViewNoteView（`/ViewNote`）

**职责**：只读展示笔记，提供编辑、复制、复制链接、截图、删除、分类内导航和排序。

加载：

- 查询参数 `Id` 指定笔记，`date` 仅用于强制触发路由更新（代码里会重新加载）。
- `getNoteById` 后填充标题、内容、分类、状态等。
- 在 `onUpdated` 中检查 `route.query.Id` 并重新加载；“切换笔记”时同时手动调用一次 `getNoteById`，存在重复请求和依赖更新时机的风险。

内容区：

- 只读 `RichTextView`（`editable=false`）。
- 在阅读模式下点击待办复选框，`getValue` 收到 `changeInputCheck` 标志后调用 `updateNote` 自动持久化勾选结果。
- 点击 `.appUrl` 站内链接，`goDetail` 会把笔记内容导航为 `/ViewNote?Id=...`。
- 右侧悬浮“目录”按钮：当 `note_category_Id>0` 时加载该分类下的笔记列表；否则只显示空面板。

右上角操作菜单（ActionSheet 顺序固定）：

1. **编辑笔记** → `/AddNote?Id=<Id>`
2. **复制笔记** → `/AddNote?cpId=<Id>&State=<当前State>`，使用 `replace`
3. **复制链接** → 写入剪贴板 `appnote:Id=<Id>`，不是系统可识别的 URL
4. **笔记截图** → 对 `#richTextID` 调 `cutImage`，保存到相册目录（见第 11 节）
5. **删除笔记** → 二次确认后 `delNote({Id, real:1})` 物理删除，并设置列表刷新标志后返回

右侧目录面板：

- 展示当前分类下的笔记，按 `Timestamp` 升序。
- 每项可“上移 / 下移”：通过交换两条笔记的 `Timestamp` 实现。
- 点击条目切换到另一篇笔记；底部“添加笔记”进入 `/AddNote?Id=0&aId=<当前Id>&State=0`，继承当前笔记的分类信息。

### 6.4 CategoryView（`/Category`）

**职责**：知识库列表，是“归类”标签页。

- 调 `getCyNoteListByPage`，默认 `State=1`；返回 `SType=1` 的知识库及其 `totalNotes`（其下笔记数，统计时不过滤完成状态）。
- 顶部导航栏无搜索入口，右侧 `+` 跳转 `/AddCategory`。
- 向右滑动露出左侧操作区（`#left`）的“常用 / 取消常用”：通过 `updateNoteSort` 设置 `Sort`，值大于 1 即显示“常用”标签。
- 向左滑动露出右侧操作区（`#right`）的“编辑”进入 `/AddCategory?Id=<知识库Id>`；删除按钮当前被注释。
- 点击卡片进入 `/CategoryDetail?CyId=<知识库Id>`。
- 组件内还保留未使用的 `preDelItem`、`topItem` 等逻辑，所以真正的“常用”操作发生在 `beforeClose` 中（`nextTop` 只记录 Id，随后在关闭回调里执行）。

### 6.5 AddCategoryView（`/AddCategory`）

**职责**：创建或编辑知识库及其下设分类。

- `Id` 存在时进入“编辑知识库”模式，调用 `getNoteById` 填充标题、描述、创建时间；同时用 `getCategoryList` 加载分类列表。
- 新建模式下：
  - 分类先保存在本地数组，不立即写数据库；
  - 保存知识库时先 `addCyNote`，拿到 `insertId`，再循环调用 `addCategory` 写入每个分类。**不是事务操作**，中途失败可能留下“知识库已建、分类不完整”的数据。
- 编辑模式下：
  - 新增/修改分类立即调 `addCategory` / `updateCategory`；
  - 删除分类立即调 `delCategory({real:0})`（逻辑删除）；
  - 有笔记的分类不允许删除；判断依据是 `TotalNoteNum`。
- 删除知识库：`delCyNote` 检查 `totalNotes>0` 则禁止；否则调用 `delNote({real:0})` 逻辑删除。不会级联删除其分类，可能留下孤立的 `note_category` 记录。
- 描述是普通 `textarea` 文本，不是富文本。
- 已知缺陷：当标题为空但描述非空时，代码尝试用 `temTitle.value` 生成标题，但该变量在此组件中不存在，会抛 `ReferenceError`。

### 6.6 CategoryDetailView（`/CategoryDetail`）

**职责**：展示知识库详情及其“分类 + 笔记”树，并支持分类内移动、新建、搜索。

- 参数 `CyId` 为知识库 Id；头部展示知识库标题和描述（`Content`）。
- 构建树：
  - `getCategoryList({CyNoteId: CyId})` 生成分类节点（key 为 `cy_<分类Id>`），并持久化展开状态；
  - `getNoteListByParentId({ParentId: CyId})` 取该知识库下全部笔记；
  - 无分类的笔记（`note_category_Id=0`）插入根级；有分类的笔记作为对应分类节点的子项。
  - 分类按 `Timestamp` 排序；未分类笔记代码按时间戳插入；分类下笔记由查询按分类、时间排序后追加。
- 树节点点击：
  - 点击笔记节点 → 跳转 `/ViewNote?Id=<笔记Id>`；
  - 点击分类节点 → 记录选中的分类，并读取剪贴板；若剪贴板以 `appnote:Id` 开头，则弹出“笔记移动到此分类”。
- 移动笔记流程：
  1. 在某个知识库详情页打开一篇笔记 → 菜单“复制链接”写入 `appnote:Id=<笔记Id>`；
  2. 返回目标知识库 → 点击目标分类 → 若剪贴板符合条件则出现“笔记移动到此分类”；
  3. 确认后调用 `updateNoteCategory`，把 `Category` 更新为 `知识库标题/分类名`，`ParentId` 设为目标知识库，`note_category_Id` 设为目标分类；
  4. 成功后刷新并清空剪贴板。
- 展开状态持久化：展开时写 `localStorage['cy_<分类Id>']`，收起时删除。
- 顶部按钮：
  - 搜索 → `/Search?CyId=<知识库Id>&CaId=<当前选中分类>&kw=&lz=1`；
  - 添加笔记 → `/AddNote?Id=0&CyId=<知识库Id>&NCId=<当前选中分类>&State=0`；
  - 更多 → 编辑知识库（`/AddCategory?Id=<CyId>&back=1`）、刷新。
- 页面通过 `onMounted` 派发并同样有 `onActivated` 逻辑；顶部 TabBar 隐藏。

### 6.7 SearchView（`/Search`）

**职责**：按关键字、知识库、分类搜索，结果内嵌 `NotesView`。

- 参数：`CyId`（知识库）、`CaId`（分类）、`kw`（关键字）、`lz`（1 时 `Lazyload=true`）。
- 两个下拉：
  - 知识库选项来自 `getCyNoteList`（只取 `State=1` 的知识库），首项“全部知识库”值为 0；
  - 分类选项来自 `getCategoryList`，首项“全部分类”值为 -1，选择具体知识库时追加“未分类”0；标签中的数量由 `TotalNoteNum` 计算。
- 查询条件写入 `reactive QueryItem`：`ParentId=所选知识库`、`note_category_Id=所选分类`、`Keywords=关键字`。
- 每次筛选变化都用 `router.replace` 更新 query；`NotesView` 监听 `QueryItem` 深变化并重新加载。
- 关键字搜索在 SQL 中同时匹配 `Title LIKE` 和 `Content LIKE`；两次匹配都包含所有状态。
- 结果最多第一页 20 条（见 6.1 的 `Lazyload`）。
- 页面标题富文本显示为“搜索记录”，但实际是搜索页。

### 6.8 CalendarView（`/Calendar`）

**职责**：按创建日期展示笔记，并提供农历/节气/节日显示。

- 日历范围：当前年份前后各 3 年（`minDate` / `maxDate`）。
- `formatter` 使用 [src/plugin/calendar.js](../src/plugin/calendar.js) 的 `solar2lunar` 计算每个日期的农历信息：
  - 周末变红；
  - 今天高亮；
  - 底部信息优先级：节日 > 节气 > 农历日；
  - `hasData` 依据 `getNoteListNearMonth` 返回的三年月数据，在有笔记的日期显示书签图标。
- 数据来源：`getNoteListNearMonth({Year, Month})` 一次取前一个月、当前月、后一个月中所有 `SType=0` 笔记（不过滤 `State`，不取 `Content`），按月份缓存到 `caleListData`。
- 点击某天：设置 `DateObj` 并打开底部弹窗，内嵌 `NotesView :Date="DateObj" :IsAll="true" :ShowNavBar="false"`；弹窗里显示该创建日期的所有状态笔记。
- 月份切换时 `monthShow` 重新预取前后三个月。
- 返回键处理：选中日期时 `pushHistory` 额外压入 history，`popstate` 时关闭弹窗；`cancelPop` 调 `router.back()`。这是 WebView 返回键与弹窗配合的 hack，维护时需注意。
- 顶部右侧按钮 `clickRightEvent` 为空。

### 6.9 SettingView（`/Setting`）

**职责**：开关启动时的指纹验证。

- 读取 `localStorage['openFingerprint']`，值为字符串 `"true"` 时开关打开。
- 切换时弹确认框；确认后写入（`"true"` / `false`，`v-model` 传布尔值，经 localStorage 转成字符串），取消则回滚开关。
- 该设置只影响下次启动时 App.vue 的门禁行为；已运行的应用不会立即锁定。
- 浏览器平台无指纹插件，开启后下次启动可能失败。

---

## 7. 数据模型

数据库名：`NoteDatabase.db`；browser 平台使用 WebSQL 的同名逻辑数据库。所有表在 `startupDatabase` 中通过 `CREATE TABLE IF NOT EXISTS` 创建，没有版本号、迁移脚本、索引或外键约束。

### 7.1 `note`：笔记与知识库共表

| 字段 | 类型 | 说明 |
|---|---|---|
| `Id` | integer PK autoincrement | 主键 |
| `ParentId` | integer | 笔记所属知识库的 `note.Id`；0 表示顶层笔记。知识库自身通常为 0 |
| `SType` | integer | `0` 笔记，`1` 知识库 |
| `Title` | text | 标题 |
| `Category` | text | 冗余展示路径，如 `知识库/分类`、`知识库/未分类`、`未分类`；非关系字段 |
| `note_category_Id` | integer | 关联 `note_category.Id`；0 表示未分类 |
| `Content` | text | 富文本 HTML 内容（知识库中作为描述文本） |
| `CreateTime` | text | 中文格式展示时间，如 `2026年12月21日 13:42`，由 `getNowDateString()` 生成 |
| `State` | integer | 笔记：1 待完成，0 已完成/逻辑删除；知识库：1 有效，0 逻辑删除 |
| `Year` `Month` `Day` | integer | 创建日期，日历和日期筛选使用 |
| `Sort` | integer | 1 = 普通；>1 = 置顶/常用（值为操作时的毫秒时间戳） |
| `Timestamp` | integer | 毫秒时间戳；排序、手动调整顺序使用 |

### 7.2 `note_category`：知识库下的分类

| 字段 | 类型 | 说明 |
|---|---|---|
| `Id` | integer PK autoincrement | 分类 Id |
| `CName` | text | 分类名称 |
| `Timestamp` | integer | 创建/排序时间戳 |
| `note_Id` | integer | 所属知识库的 `note.Id`（知识库满足 `SType=1`） |
| `Des` | text | 描述，目前基本为空 |
| `CreateTime` | text | 创建时间展示字符串 |
| `State` | integer | 1 有效，0 逻辑删除 |

### 7.3 `note_version`：预留的版本历史表

字段：`Version`、`Timestamp`、`Des`、`CreateTime`、`Info1`、`Info2`、`Info3`、`State`、`Sort`。当前只在启动时建表，**没有任何读写业务**，可视为版本历史功能的占位。

### 7.4 字段语义与设计约束

- **没有外键/级联**：删除知识库不会删除分类；删除分类不会处理笔记；笔记移动到分类只改三个冗余/关联字段。
- **`State` 语义复用**：笔记的“完成”和“逻辑删除”都写 `State=0`。`delNote(real=0)` 既可以表示标记完成，也可以表示逻辑删除知识库，调用方靠上下文区分。
- **`Sort` 语义复用**：既作为普通排序值，又存放毫秒时间戳标识置顶/常用；默认排序表达式为 `Sort DESC, Timestamp DESC`。部分 action 在修改 `Sort` 时还会顺带把 `State` 改回 1。
- **`Category` 是快照**：重命名知识库或分类不会同步更新已有笔记的 `Category` 字符串；显示时应以关联查询或重新拼接为准（当前界面主要直接显示这个旧字符串）。
- **日期不是截止日期**：`Year/Month/Day` 是创建时的归档日期，编辑不会刷新；日历因此是“创建日历”而非“任务截止日历”。
- **无索引**：常用过滤字段（`ParentId`、`note_category_Id`、`State`、`Year/Month/Day`、`Timestamp`）都没有显式索引；数据量增大后 LIKE 搜索、日历查询需要优化。

---

## 8. 核心业务规则与典型流程

### 8.1 常用查询条件速查

| 场景 | `SType` | `State` | 其他条件 | 排序 |
|---|---|---|---|---|
| 首页待完成 | 0 | 1 | — | `Sort DESC, Timestamp DESC` |
| 搜索 | 0 | 不筛选 | 可选 `ParentId`、`note_category_Id`、`kw` | `Timestamp DESC` |
| 日历 | 0 | 不筛选 | `Year/Month/Day`（来自 `Date` prop） | `Timestamp DESC` |
| 日历有数据标记 | 0 | 不筛选 | 前后三个月的 `Year/Month` | `Year DESC, Month DESC` |
| 知识库列表 | 1 | 1 | — | `Sort DESC, Timestamp DESC` |
| 某个知识库内笔记 | 0 | 不筛选 | `ParentId=知识库Id` | `note_category_Id ASC, Timestamp ASC` |
| 某个分类内笔记（ViewNote 目录） | 0 | 不筛选 | `note_category_Id=分类Id` | `Timestamp ASC` |
| 分类列表 | — | 1 | `note_Id=知识库Id` | `Timestamp ASC` |

### 8.2 新建笔记的三种入口

1. **首页 FAB** → `/AddNote`：不传上下文，笔记为顶层未分类（`ParentId=0`、`note_category_Id=0`、`Category='未分类'`），`State` 默认 1。
2. **知识库详情页 +** → `/AddNote?Id=0&CyId=<KB>&NCId=<分类或-1>&State=0`：笔记归属该知识库/分类，但初始状态为已完成（0）。
3. **笔记详情页右侧面板“添加笔记”** → `/AddNote?Id=0&aId=<当前笔记Id>&State=0`：读取当前笔记的分类信息并继承，状态为 0；保存后 `replace` 到新笔记详情。

此外，知识库详情页的分类可接收“移动”操作，见 6.6；首页普通新建不能直接选择分类（选择器 UI 已注释），这是当前交互的已知限制。

### 8.3 编辑与保存

- 富文本编辑时，正文通过 `blur` 或工具栏操作触发 `getValue({html, text})`。
- 点击保存才写入数据库，没有自动保存草稿、没有版本快照。
- 保存更新标题、分类、HTML、时间戳、知识库/分类外键；不更新创建日期和状态。
- 返回未保存时内容会丢失（`history.back()` 前没有确认拦截）。

### 8.4 完成任务、恢复、置顶

- 完成：`delNote({Id, real:0})` → `UPDATE note SET State=0 WHERE Id=?`；首页移除该项。
- 恢复：首页不展示已完成项；在搜索/日历（`IsAll=true`）中，已完成项会显示“待完成”按钮，点击后经 `updateNoteSort` 把 `State` 设回 1。
- 置顶：`Sort=Date.now()`，同时 `State=1`；排序按 `Sort DESC` 生效。
- 取消置顶：`Sort=1`。
- 知识库“常用”使用完全相同的机制。

### 8.5 删除

| 对象 | 入口 | 实现 |
|---|---|---|
| 笔记 | 详情页菜单“删除笔记” | 2.0 改为软删除，写 `DeletedAt`，不再物理删除；完成状态保持 `State` |
| 已完成笔记 | 首页右侧操作区“已完成”（向左滑动露出） | 逻辑更新 `State=0`；笔记管理页可恢复到待完成 |
| 分类 | 编辑知识库页分类右侧操作区 | 先检查未删除笔记数量，再写 `DeletedAt` |
| 知识库 | 编辑知识库页“删除知识库” | 先检查未删除笔记数量，再写 `DeletedAt` 并处理其分类 |
| 已删除笔记 | 设置页“回收站” | 笔记管理页“回收站”Tab 支持恢复和永久删除；恢复时失效位置回退为未分类 |

### 8.6 复制笔记

- 详情页“复制笔记”带 `cpId` 进入新增页，内容复制，标题加 `[复制] ` 前缀。
- 是否复制图片/文件不复制物理文件，仅复制 HTML 内容（因此多个笔记可能引用同一路径）；删除原笔记不会删除资源文件。
- 复制后保存时状态取自原笔记的 `State`（通过 query 的 `State` 传入）。

### 8.7 通过剪贴板移动笔记

依赖“复制链接”把 `appnote:Id=<Id>` 放入系统剪贴板：

1. 打开要移动的笔记，菜单选“复制链接”。
2. 进入目标知识库详情，点击目标分类。
3. 剪贴板内容以 `appnote:Id` 开头时，弹出移动确认 ActionSheet。
4. 确认后更新该笔记的 `ParentId`、`Category`、`note_category_Id`。

该流程把剪贴板当作跨页面传递通道，任何外部覆盖剪贴板都会导致操作失效；同时分类节点只要被点击就会读取并可能触发移动弹窗，交互上容易误触。

### 8.8 知识库删除与数据一致性

- 知识库是否可删除只看其下笔记数 `totalNotes`（含已完成）。
- 知识库删除后，其分类仍是 `State=1`，但知识库本身 `State=0`，会成为孤儿数据。
- 新增知识库 + 分类不是事务；失败可能只留下知识库。
- 这些限制意味着后续如果需要“回收站/彻底删除/重命名同步/统计”，需要先设计级联策略和事务边界。

---

## 9. 数据访问层：Vuex Action 与 SQLite 封装

### 9.1 Vuex store

[src/store/index.js](../src/store/index.js) 是单 store，`modules` 为空。

State：

| 字段 | 初始值 | 用途 |
|---|---|---|
| `PreTabbarIndex` / `CurTabbarIndex` | 0 | TabBar 显隐控制 |
| `database` | `{}` | SQLite/WebSQL 数据库实例 |
| `RefreshListState` | false | 跨页面通知列表刷新 |
| `localFingerKey` | `'openFingerprint'` | localStorage 中指纹开关的 key |

Mutations：`SelectTabBar`、`setDatabase`、`setRefreshListState`、`setLocalItem`、`removeLocalItem`。

Getters：`IsShowTabBar`、`getLocalItem(key)`（返回直接读 localStorage 的函数）。

数据库实例放在响应式 state 中只是为方便全局取用；它不是 UI 状态。

### 9.2 Action 一览

所有 action 都直接接收 context，不经过 service 层；返回 Promise。定义见 [src/store/actions.js](../src/store/actions.js)。

| Action | 作用 | 主要调用方 |
|---|---|---|
| `startupDatabase` | 等待 `deviceready`，打开数据库，创建三张表 | App.vue |
| `getNoteById` | 查询单条笔记/知识库，并附带其直接子笔记数 `totalNotes` | 多个页面 |
| `getNoteListByPage` | 首页/搜索/日历的笔记分页查询 | NotesView |
| `getCyNoteListByPage` | 知识库分页查询，附 `totalNotes` | CategoryView |
| `getCyNoteList` | 全部有效知识库（下拉选项），附 `TotalNoteNum` | SearchView、AddNoteView |
| `getNoteListByParentId` | 知识库下全部笔记（含分类名） | CategoryDetailView |
| `getNoteList` | 指定分类下的笔记 | ViewNoteView 目录 |
| `getNoteListNearMonth` | 前后三个月笔记，用于日历标记 | CalendarView |
| `getCategoryList` | 知识库下有效分类，附 `TotalNoteNum` | AddNoteView、CategoryDetailView、SearchView |
| `getCategoryById` | 分类及其所属知识库标题 | AddNoteView |
| `hasNoteOnYearMonthDate` | 某日笔记计数 | **未被引用** |
| `addNote` | 新增笔记（`SType=0`） | AddNoteView |
| `updateNote` | 更新标题/内容/分类/关联，刷新 `Timestamp` | AddNoteView、ViewNoteView、AddCategoryView |
| `addCyNote` | 新增知识库（`SType=1`），状态固定 1、排序固定 1 | AddCategoryView |
| `updateNoteCategory` | 移动笔记所属知识库/分类 | CategoryDetailView |
| `updateNoteSort` | 更新 `Sort`，并强制 `State=1`；也用于恢复待完成 | NotesView、CategoryView |
| `updateNoteTimestamp` | 仅更新 `Timestamp`，用于目录排序 | ViewNoteView |
| `addCategory` / `updateCategory` / `delCategory` | 分类增改删 | AddCategoryView |
| `delNote` | `real=0` 逻辑删除（`State=0`），否则物理删除 | NotesView、ViewNoteView、AddCategoryView |

`getNoteListByPage` 参数说明：

```text
pageIndex, pageSize=20
Year, Month, Day           >0 时才加入过滤
State                       >0 时加入过滤；0/缺省 = 不筛选
Sort                        >0 时改用 Timestamp DESC
kw                          标题/内容 LIKE 模糊匹配
ParentId                    >0 时加入过滤
note_category_Id            >=0 时加入过滤（-1 = 全部）
```

`getCyNoteListByPage` 的逻辑类似，但固定 `SType=1`，不接收 `ParentId`、`note_category_Id` 条件；`Sort>0` 时同样改为仅按 `Timestamp DESC` 排序。

### 9.3 SQLite 通用封装

文件：[src/plugin/sqllite.js](../src/plugin/sqllite.js)（文件名拼写为 `sqllite`，不是 `sqlite`）。

提供：

| 方法 | 说明 |
|---|---|
| `openDatabase(name, location)` | Android 用 `sqlitePlugin.openDatabase({name: name+'.db', androidDatabaseLocation: location})`；browser 用 `window.openDatabase`；返回 Promise |
| `createTable(db, tableObject)` | 拼接列定义，`CREATE TABLE IF NOT EXISTS`；自动补 `Id integer NOT NULL PRIMARY KEY AUTOINCREMENT` |
| `addColumn(db, table, name, type, default)` | 通过查 `sqlite_master` 判断列是否存在后 ALTER TABLE；**当前无人调用** |
| `addRecord(db, table, data)` | 参数化 INSERT；会先 `delete data.Id`（会修改传入对象） |
| `updateRecord(db, table, where, set)` | set/where 对象时使用 `?` 占位符 |
| `delRecord(db, table, where, set)` | `set` 为空时 DELETE，否则 UPDATE；**SQL 字符串拼接，值未参数化** |
| `getRecord(db, table, where, childField, orderby)` | 查一行；无结果返回 `{}` |
| `getRecordList(db, table, where, childField, orderby, page, ignore)` | 查多行；支持分页和忽略字段 |

字段对象约定：

- 字段名以 `_Id` 结尾时，查询会自动 `LEFT JOIN <前缀表> ON <前缀表>.Id = 主表.<字段>`；当前可自动关联 `note_category`、`note`。
- 值按字段定义判断类型：`text` / `blob` 用引号包裹，其余直接拼进 SQL。
- `childField` 原样拼到 SELECT 列表后面，可放子查询或 `表名.字段`。
- 列表页通过 `ignore` 去掉 `Content`，这是当前避免加载大字段的主要手段。
- 方法返回的是 Promise；错误主要来自 transaction / executeSql 回调，部分分支没有 reject。

### 9.4 数据访问层的风险

1. **SQL 注入与引号问题**：`getRecord/getRecordList/delRecord` 的 where 条件、`kw`、日期等都通过字符串拼接；标题或内容中含单引号会破坏 SQL。虽然大多数输入来自本机，但仍应在后续统一改为占位符。
2. **无模式迁移**：`CREATE TABLE IF NOT EXISTS` 只对全新用户生效；给已有用户新增字段/修改字段需要手动迁移，目前 `addColumn` 未接入启动流程。
3. **事务边界缺失**：建三张表、删除知识库、批量建分类都不是原子操作。
4. **初始化竞态**（见第 4 节）：查询与数据库就绪之间缺少守卫。
5. **自动 join 的隐式行为**：字段名以 `_Id` 结尾就可能触发 join，新增字段命名必须注意。
6. **`getRecord` 查无数据返回 `{}`**，调用方若直接用 `data.Title` 可能得到 undefined，需要判空。
7. **重复的 `checkNumber` 实现**：`actions.js` 和 `sqllite.js` 各有一份，行为一致但易漂移。

---

## 10. 富文本编辑器 RichTextView

文件：[src/views/common/RichTextView.vue](../src/views/common/RichTextView.vue)

### 10.1 接口

- Props：
  - `value`：`{val: '', type: '0'}`。`type='0'` 时表示“用 HTML 初始化编辑器”；父组件通过改变这个对象触发写入。
  - `editable`：是否可编辑，默认 true。
- Emits：
  - `getValue({html, text, changeInputCheck?})`：内容变化或持久化触发。
  - `invokeMethod({typ, param})`：阅读模式下点击站内链接。

### 10.2 内容同步机制

- `watch(props.value)` 深监听；仅当 `type === '0'` 时把 `val` 写入 `contenteditable` 内部的 `innerHTML`。
- 编辑模式下，`blur` 触发 `getValue`；工具栏操作和复选框点击也会主动 emit。
- **没有 `input` 实时回写**：因此父组件只能拿到最近一次 emit 的 HTML，关闭页面前的最后一次编辑依赖 `blur`。
- 阅读模式下会检查所有 `file://` 图片路径，调用 `replaceNativeURL` 修复因设备路径变化产生的绝对路径差异，并在有修复时 emit `changeInputCheck: true`，由父页面自动保存。

### 10.3 编辑工具栏

工具栏按钮对应命令：

| 按钮 | 实现 |
|---|---|
| B / U / I | `document.execCommand` Bold / Underline / Italic |
| 链接 | 弹窗输入 URL；选中文字时 `CreateLink`，未选中时插入 `<a>`；以 `appnote:Id=` 开头时生成 `.appUrl` 站内链接 |
| 字体颜色 / 背景色 | `ForeColor`（`#C4927A`） / `BackColor`（`#8B9E8B`） |
| 网络图片 | 输入 URL 后插入 `<img src="..." style="width:100%">` |
| 本地图片 | 调 `Takefromgalery()`，把返回的 `file://` 路径插入 |
| 拍照 | 调 `TakefromCamera()` |
| 待办 | 插入 `<div class="checkdiv"><input type="checkbox" class="checkbox"/></div>` |
| 无序 / 有序列表 | `insertUnorderedList` / `insertOrderedList` |
| 时间 | 在当前光标处插入 `[yyyy-MM-dd hh:mm]` 纯文本 |
| 选文件 | 调 `selectFile()` 得到路径，再弹窗确认文件名，复制到应用文件目录后插入 `.uploadfile` 节点 |

已注释的 `PH3` 为 base64 存图方案。

### 10.4 待办复选框

- 插入结构为 `.checkdiv` 包裹 `input.checkbox`。
- 点击时：
  - 仅当父节点下只有一个 checkbox 时，切换父级 `checkdivChecked` 类（删除线、置灰）；
  - 同步 DOM 的 `checked` 属性；
  - emit `changeInputCheck: true`，阅读模式由 ViewNoteView 保存，编辑模式由父页面在保存时一并持久化。
- 在待办行回车时，`enterKeydown` 延迟 200ms 检查并尝试补插一个新的 checkbox 行。这里的 DOM 操作依赖选中位置和浏览器行为，属于较脆弱的实现。
- 当前用 `checked` attribute 而非 `input.checked` 属性作为持久化状态；重新加载时依赖 HTML 属性恢复，需在改编辑器时重点回归。

### 10.5 阅读模式下的图片与文件

- 点击图片：收集所有图片地址，打开 `van-image-preview`；长按弹出“下载图片 / 其他应用打开”。
- 点击 `.uploadfile`：打开文件操作 ActionSheet：
  - 其他应用打开（`fileOpener2`）；
  - 编辑文件名（只改显示文字，不改物理文件名）；
  - 下载（复制文件到外部 `Documents` 目录）；
  - 删除（删除物理文件并从 DOM 移除节点，然后 emit 以保存内容）。
- 网络图片本地化：
  - `setRichText` 每次 emit 前遍历所有 `img`；
  - 若是 `http(s)` 地址，调 `saveNetImage` 下载到缓存目录，保存 `data-source-url` 并替换 `src`；
  - 若已是 `file://`/`data:` 且带有 `data-source-url`，会尝试重新下载；
  - 下载是异步的，替换完成后的 `src` 不一定已经写回数据库，这是后续维护图片功能时最需要注意的时序问题。
- 图片路径修复：`replaceNativeURL` 见 [src/util/path.js](../src/util/path.js)。

### 10.6 已知维护风险

- 全部依赖浏览器已废弃的 `document.execCommand`，WebView 升级后行为可能变化；未来建议迁移到成熟编辑器（如 Tiptap、WangEditor 等）并把内容 schema 迁移成结构化 JSON。
- 直接读写 `innerHTML`，没有 HTML 白名单/消毒；内容来自用户输入和外部 URL，后续若引入导入/同步必须做 XSS 清洗。
- 工具栏、内容、待办状态、图片本地化、光标位置都混在同一个组件中，测试成本高。
- `getSelectionRange` 在无选区时可能抛错；弹窗打开期间保存的 Range 也可能因 DOM 变化失效。
- `setRichText` 每次 emit 都会扫描图片并发起下载，频繁操作时会产生重复网络请求。
- 文件 `data-path` 保存的是绝对 `file://` 路径，重装或设备迁移后失效；目前只对图片做了 `replaceNativeURL` 修复，附件没有对应修复。

---

## 11. 原生能力、文件与本地存储

### 11.1 Cordova 插件与 JS 封装

| 封装文件 | 使用的能力 | 说明 |
|---|---|---|
| [sqllite.js](../src/plugin/sqllite.js) | SQLite 插件 / WebSQL | 数据库访问 |
| [file.js](../src/plugin/file.js) | File、FileChooser、FilePath、FileOpener2、android-permissions、Downresource、html2canvas | 图片、附件、截图、下载 |
| [camera.js](../src/plugin/camera.js) | `cordova-plugin-camera` | 相册/拍照，返回复制后的 `file://` 路径 |
| [fingerprint.js](../src/plugin/fingerprint.js) | `cordova-plugin-android-fingerprint-auth` | 指纹/生物识别验证 |
| [clipboard.js](../src/plugin/clipboard.js) | `cordova-clipboard` | 复制/粘贴/清空文本 |
| [calendar.js](../src/plugin/calendar.js) | 纯 JS 农历算法 | 与系统日历无关 |
| [request.js](../src/plugin/request.js) | 无 | 空实现 |

有原生调用风险的封装：

- `file.js` 在模块加载时的 `deviceready` 回调里取 `cordova.plugins.permissions`；浏览器下为 `""`，且 `saveImage` 等函数未做平台判断。
- `camera.js` 直接使用全局 `Camera` / `navigator.camera`，仅 Cordova 环境可用。
- `fingerprint.js` 直接使用全局 `FingerprintAuth`。
- `fileOpener`、`selectFile` 直接使用 `cordova.plugins.fileOpener2` / `fileChooser` / `FilePath`。

### 11.2 自定义下载插件 cordova-plugin-downresource

位置：[android_plugins/cordova-plugin-downresource](../android_plugins/cordova-plugin-downresource)

- JS 侧：`Downresource.fetchFromURL(url, filepath, success, error)` → Cordova exec 到原生的 `fetchFromURL`。
- Java 侧 [Downresource.java](../android_plugins/cordova-plugin-downresource/src/android/Downresource.java)：
  - 在 Cordova 线程池中执行；
  - `HttpURLConnection` 打开 URL，逐块读取写入 `filepath`；
  - 成功后回调 `"File downloaded to: ..."`，失败 `"Download failed: ..."`。
- 用途：绕过 WebView 的 CORS 限制，把网络图片下载到本地；也用于文件下载。
- 限制：
  - 仅 Android；
  - 直接以 `url.openStream()` 方式读取，没有处理重定向、超时、HTTP 状态码、断点续传；
  - 传入的 `filepath` 是 `file://` 还是本地文件系统路径需与 Cordova File Entry 的 `toURL()` 行为保持一致；当前代码直接把 `fileEntry.toURL()` 传给了 Java 的 `new File(filePath)`，在真实设备上应重点回归（`toURL()` 通常返回带 `file://` 前缀的路径，`new File("file:///...")` 可能创建异常路径）；
  - 插件权限清单硬编码了 `WRITE_EXTERNAL_STORAGE`。

### 11.3 应用文件目录

[src/util/config.js](../src/util/config.js) 在 `deviceready` 后赋值；模块导出的是 `let` 绑定的实时值，因此导入方拿到的引用在事件后更新。

| 变量 | Android 来源 | 典型用途 |
|---|---|---|
| `rootPath` | `cordova.file.externalRootDirectory` | 外部存储根目录；截图写入 `Pictures/notepictures/`，下载文件写入 `Pictures/` 或 `Documents/` |
| `filesPath` | `cordova.file.externalDataDirectory` | 应用专属外部文件目录；数据库、`local/` 图片、附件 |
| `cachePath` | `cordova.file.externalCacheDirectory` | 网络图片缓存目录 `local/` |
| `localPicPath` | `filesPath + 'local/'` | 预计算，但目前未被引用 |
| `picFolderName` | `'local'` | 图片子目录名 |

browser 平台下前三个为空字符串 `""`。

### 11.4 资源落盘位置

| 资源 | 入口 | 落盘位置 |
|---|---|---|
| 相册图片 | `Takefromgalery()` | `filesPath/local/Upload_<timestamp>.jpg|png` |
| 拍照图片 | `TakefromCamera()` | `filesPath/local/`（文件名由插件复制行为决定） |
| 网络图片 | `saveNetImage()` → `Downresource` | `cachePath/local/`；URL 有图片后缀则用原文件名，否则 `image_note_<hash>.jpg` |
| 选中的附件 | `selectFile()` + `copyFile` | `filesPath/document<原扩展名>/upload_file_<timestamp><扩展名>` |
| 笔记截图 | `cutImage()` → `saveImage()` | `rootPath/Pictures/notepictures/note_cut_<timestamp>.jpg` |
| 图片/文件“下载” | `downloadImage()` | 远程 URL → `rootPath/Pictures|Documents/`（通过 Downresource）；`file://` → `copyFile` |
| 笔记 HTML | 保存时写 `note.Content` | 数据库字段 |

路径解析：[src/util/path.js](../src/util/path.js)

- `replaceNativeURL(url)`：当 `file://` 路径不在当前 `filesPath`/`cachePath` 下时，按 `local` 目录名截取子路径并重拼；用于应用重装/设备路径变化后的图片修复。
- `getPathInfo(path)`：提取目录、文件名（decodeURI）、扩展名、MIME。
- `getMIMEType` 有重复的 `case` 和错误映射（如 `.png` 在首个匹配分支返回 `image/jpeg`；`.equb` 拼写/值异常），会影响文件打开类型。

### 11.5 localStorage 使用点

| key | 值 | 位置 |
|---|---|---|
| `openFingerprint` | `"true"` / 其他 | 设置页开关；App.vue 启动门禁 |
| `cy_<分类Id>` | `cy_<分类Id>`（非空即视为展开） | CategoryDetailView 记录分类树展开状态 |

localStorage 属于 WebView 来源域数据，和数据库分离；清理应用数据/WebView 数据时会一起丢失。

### 11.6 指纹流程

1. 设置页开启后写入 `openFingerprint=true`。
2. 下次启动 App.vue 读取 key。
3. 调 `FingerprintAuth.isAvailable()`；可用时执行 `encrypt(config)`，以 `clientId` 等进行生物识别弹窗验证。
4. 成功：进入首页；`isAvailable=false`：reject `{code:2}`；调用失败：reject `{code:3}`，App 直接 `navigator.app.exitApp()` 退出。
5. 该机制没有保存/校验指纹解密凭证，也没有对数据库加密，只是启动拦截。

### 11.7 截图流程

- `cutImage(el)` 对 `#richTextID` 使用 `html2canvas`，`scale=4`，按 30000 像素分段截取再拼接成一张高图，输出 JPEG。
- `saveImage(blob)` 先检查/请求 `WRITE_EXTERNAL_STORAGE`，然后通过 Cordova File 写入 `rootPath/Pictures/notepictures/note_cut_<时间戳>.jpg`。
- Android 10+ 的分区存储和权限模型下，该写入方式及 `requestLegacyExternalStorage` + 运行时权限存在兼容风险；新版本应改用应用私有目录或 MediaStore。

---

## 12. 构建、运行与发布

### 12.1 常用命令

```bash
# 依赖
npm install

# 首次需要添加平台（platforms/ 被 .gitignore 忽略，仓库中通常不存在）
cordova platform add android
cordova platform add browser

# 代码检查
npm run lint

# 浏览器开发：必须通过 Cordova browser 平台运行，才能获得 cordova.js / deviceready / 插件
npm run build
cordova run browser

# 调试 APK
npm run build && cordova build android

# release APK
./build-release-android-output-apk.bat

# release AAB
./build-release-android-output-aab.bat
```

注意：

- `npm run serve` 只能得到 Vue 开发服务器；`public/index.html` 引用的 `cordova.js` 在普通静态服务器中不存在，`deviceready` 不会触发，数据库和原生能力不可用。如果希望支持纯浏览器开发，应增加“无 Cordova 时的适配层/假数据层”，而不是直接依赖 `npm run serve`。
- README 中“添加 cordova-plugin-splashscreen”的命令没有反映到 `package.json` 与 `plugins/`，当前仓库实际未安装该插件。
- `browser` 平台插件能力不完整：`Downresource`、相机、指纹、部分文件能力不可用；仅适合 UI 和部分数据逻辑预览。

### 12.2 构建配置

- [config.xml](../config.xml)：`com.github.topcoder520`、版本 1.0.0、权限、启动屏、图标、网络配置、after_build hook。
- [public/index.html](../public/index.html)：CSP 较宽松（允许 `unsafe-eval`、通配 `img/connect-src`、`http/https`、`file` 等），并设置 `referrer=no-referrer` 解决图片防盗链。
- [res/android/xml/network_security_config.xml](../res/android/xml/network_security_config.xml)：允许 cleartext HTTP，且信任用户证书；生产环境应评估收紧。
- [scripts/android/hook_after_build.js](../scripts/android/hook_after_build.js)：根据构建类型/`aab` 参数找到产物并打印大小；对 APK 还会通过 `cmd /c <apk路径>` 打开产物，在自动化构建中属于非预期副作用，需要评估。

### 12.3 签名（2.0 已处理 P0-1，仍需轮换密钥）

升级前，`build-apk.json`、`build-aab.json` 中包含**明文 keystore 密码**，且 `my-release-key.keystore`
位于仓库内，属于严重泄露风险。2.0 当前状态：

- 两个 build config 已从受跟踪路径删除；旧 keystore 已移到未跟踪的 `release-local/`；
- `.gitignore` 已忽略 build config、keystore 与签名属性文件；
- `scripts/android/build-release.mjs` 只从环境变量读取签名信息，并新增 `docs/RELEASE.md`；
- 旧私钥和密码仍存在于 Git 历史中。发布前必须轮换密钥、清理历史，并处理旧签名安装包的升级路径。

---

## 13. 已知问题、风险与技术债

以下按建议处理优先级排列；“证据”用于快速定位，不要求立即全部修复。

### P0：影响安全、数据正确性或核心可用性

| 编号 | 问题 | 证据 / 说明 | 建议 |
|---|---|---|---|
| P0-1 | 签名密码和 keystore 已入库 | 升级前为 `build-apk.json`、`build-aab.json`、`my-release-key.keystore`；当前仓库已移除并改用环境变量，旧 key 仍在历史中 | 轮换密钥并清理历史；CI Secret 注入签名 |
| P0-2 | SQL 字符串拼接 | 升级前 `sqllite.js` 的 `getRecord/getRecordList/delRecord` 和 `actions.js` 日期/关键词过滤直接拼接；2.0 新数据层统一参数化查询，旧 `sqllite.js` 已移除 | 已完成 |
| P0-3 | 数据库初始化存在竞态且建表未 await | 升级前三个 `createTable` 未等待且依赖 `deviceready`；2.0 `bootstrapApp()` 在挂载前 await 数据库打开和迁移，并提供浏览器 SQL.js fallback | 已完成 |
| P0-4 | 状态语义混用（完成 vs 逻辑删除） | 升级前完成与逻辑删除都写 `State=0`；2.0 已增加并迁移 `DeletedAt`，完成状态使用 `State`，笔记删除已改为软删除，知识库/分类删除同样使用 `DeletedAt` | 已完成 |
| P0-5 | 无数据库迁移机制 | 升级前只靠 `CREATE TABLE IF NOT EXISTS`，`addColumn` 未接入；2.0 已建立版本化 `MIGRATIONS` + `PRAGMA user_version`，当前 schema v2 并有迁移测试 | 已完成 |
| P0-6 | 多步写入不是事务 | 升级前新建知识库后循环插分类、删除不级联；2.0 知识库/分类多步写入使用 `db.batch` 事务，删除使用软删除并处理分类 | 已完成 |

### P1：影响功能完整性、平台兼容性或可维护性

| 编号 | 问题 | 证据 / 说明 | 建议 |
|---|---|---|---|
| P1-1 | 启动依赖 `deviceready`，`npm run serve` 不可用 | 升级前 `startupDatabase`、`config.js`、`file.js` 只监听 `deviceready`；2.0 已提供平台探测、浏览器 SQL.js + IndexedDB fallback 和浏览器开发/E2E 启动 | 已完成 |
| P1-2 | 缺少 `cordova-plugin-splashscreen`，但调用 `navigator.splashscreen` | 升级前 `App.vue`、`config.xml`、`package.json` 不一致；2.0 已移除启动屏调用与旧插件依赖，由应用内启动状态替代 | 已完成 |
| P1-3 | 分区存储/外部存储写入兼容风险 | 升级前截图/下载写 `externalRootDirectory` 并依赖 legacy 配置；2.0 导出走 MediaStore/SAF，资源保存在应用私有目录 | 已完成 |
| P1-4 | 图片本地化时序不可靠，附件路径不可迁移 | 升级前 `RichTextView` 异步下载后才改 `src` 且附件无路径修复；2.0 使用 `ContentVersion` 内容契约、`resource`/`note_resource` 引用和统一资源解析 | 已完成 |
| P1-5 | 富文本依赖废弃的 `execCommand`，无 HTML 消毒 | 升级前 `RichTextView` 大量 `execCommand`/`innerHTML`；2.0 编辑器已迁移到 Tiptap，阅读内容经 sanitize 白名单并有回归测试 | 已完成 |
| P1-6 | 搜索只返回第一页 20 条 | 升级前搜索传入 `Lazyload=true`；2.0 已补充 21 条搜索结果的滚动加载 E2E 验证 | 已完成 |
| P1-7 | 编辑知识库页空标题回退会抛错 | 升级前 `AddCategoryView` 引用未声明的 `temTitle`；2.0 已移除该分支 | 已完成 |
| P1-8 | 缺少独立的已完成/回收站视图 | 升级前完成与逻辑删除都写入 `State=0`；2.0 已拆分 `State`/`DeletedAt`、改为软删除，并在笔记管理页提供“已完成/回收站”两个 Tab 的恢复与永久删除流程 | 已完成 |
| P1-9 | 分类选择 UI 被注释，主入口无法指定分类 | 升级前 `AddNoteView` 的 Cascader 被注释；2.0 已在新建/编辑笔记页新增知识库与分类选择 ActionSheet，并补充 E2E | 已完成 |
| P1-10 | App 重启后指纹可能绕过/失败 | 升级前 localStorage 可清理、浏览器无插件、`code=3` 即退出；2.0 已把设置迁入数据库，增加启动全屏门禁、失败保持锁定和 30 秒后台重入 | 部分完成（API 37 已验证设备凭据/虚拟指纹启动解锁和后台 30 秒重入；真机验证待补） |
| P1-11 | `navigator.splashscreen` 调用前未判断 | 升级前 `App.vue` 异步链中直接调用；2.0 已移除启动屏调用 | 已完成 |
| P1-12 | `@ant-design/icons-vue` 非直接依赖 | 升级前 `CategoryDetailView` 直接 import；2.0 已加入 `package.json` dependencies | 已完成 |
| P1-13 | 编辑时间/状态不可变 | `updateNote` 不更新年月日和 State；日历仍按创建日期 | 保持当前设计（如需截止日另立需求） |

### P2：可维护性、性能与体验

| 编号 | 问题 | 说明 | 状态 |
|---|---|---|---|
| P2-1 | 大量死代码/陈旧代码 | 升级前有 `actions_bak.js`、`request.js`、`hasNoteOnYearMonthDate`、未使用的 `SearchNote` 视图、`CategoryView` 删除逻辑、Cascader 逻辑；2.0 已移除这些死代码、无用全局组件和未使用 action，并清理未启用的删除 UI | 已完成 |
| P2-2 | 文档与实际不一致 | 升级前 README/CLAUDE 提到的请求层、系统日历、splashscreen 等与源码不符；2.0 已更新 README/CLAUDE，并同步架构问题清单状态，历史章节保留升级前背景 | 已完成主要同步 |
| P2-3 | 依赖模块生命周期隐藏 TabBar | 升级前由 `CurTabbarIndex` 和页面生命周期手动维护；2.0 已改用 `route.meta.hideTabBar` 并清理 select/state/getter | 已完成 |
| P2-4 | ViewNoteView 依赖 `onUpdated` 重新加载 | 升级前路由切换和手动加载重复请求；2.0 已移除 `onUpdated` 路径，改为 `watch(route.query.Id/date)` | 已完成 |
| P2-5 | 无索引、LIKE 全表扫描、列表加载逻辑 | 升级前无数据库索引；2.0 迁移 v2 已为笔记、分类和资源外键建索引，首页/搜索分页与搜索 E2E 已落地；标题/正文 LIKE 仍为全表扫描，FTS 暂不采用 | 部分完成（LIKE 保留） |
| P2-6 | 图片/文件资源无回收 | 升级前删除笔记不清理资源；2.0 已加入引用同步、恢复后清理、启动时 GC、无数据行历史孤儿文件清理和失败重试 | 已完成 |
| P2-7 | `getMIMEType` 错误映射 | 升级前 `.png` 首次命中返回 JPEG、重复 case、`.equb` 异常；2.0 已重写映射并新增 `tests/util/path.test.js` | 已完成 |
| P2-8 | UI 列表 key 使用 index | 升级前 `v-for` 用 `index` 作 key；2.0 已改为业务 `Id` | 已完成 |
| P2-9 | 分类路径缓存不随重命名更新 | 升级前 `note.Category` 是快照；2.0 已通过 join 实时派生 `categoryPath`，并有分类重命名测试 | 已完成 |
| P2-10 | 缺少测试与 CI | 升级前只有 `lint`；2.0 已有 Vitest、Playwright 和 `.github/workflows/ci.yml` | 已完成本地配置（远端 CI 尚未运行） |
| P2-11 | `package.json` 名称/版本与应用不一致 | 升级前 npm `name: vue`、`version: 0.1.0`；2.0 已统一为 `noteapp` 2.0.0 | 已完成 |

---

## 14. 继续开发指南

### 14.1 新增一个数据库字段 / 表

1. 修改 `actions.js` 中对应表的 `fields` 定义。
2. 不要只依赖 `createTable`：已有安装不会自动加列。在启动流程中新增版本检查和迁移，例如：
   - 读取/写入 `PRAGMA user_version`；
   - 对旧版本执行 `ALTER TABLE ... ADD COLUMN ...`（或接入现有 `addColumn`）。
3. 检查所有 SELECT/INSERT/UPDATE 路径（`ignore`、字段拼接、自动 join、`checkNumber` 类型判断）。
4. 更新读写 action、调用页面和本文件的数据模型章节。

### 14.2 新增一个 Vuex action

- 在 `src/store/actions.js` 中 exported function，参数为 `(context, payload)`。
- 复用 `openDatabase/createTable/...` 封装；保持 Promise 返回值。
- 新查询优先使用参数绑定；避免直接拼接用户输入。
- 页面通过 `store.dispatch('actionName', payload).then(...).catch(...)` 调用。
- 注意 `db` 就绪状态；在初始化竞态修复前，新页面不要假设 `state.database` 已可用。

### 14.3 新增一个叠加页面

1. 在 `src/router/index.js` 注册路由，使用 `components: { NewNote: Page }`。
2. 组件 `onMounted` 中 `commit('SelectTabBar', 1)`，`onUnmounted` 中 `commit('SelectTabBar', -1)`。
3. 如需刷新主列表，写入 `store.commit('setRefreshListState', true)`。
4. 为生命周期添加回归：返回按钮、TabBar 显隐、从详情返回列表。

更建议先进行重构：在路由 `meta.hideTabBar` 中声明显隐，由 `App.vue` 计算，移除各页面手动 commit。

### 14.4 新增原生能力

1. 在 `package.json` 的 `cordova.plugins` 中添加插件（或本地插件路径），并执行 `cordova plugin add`。
2. 需要权限时在 `config.xml` 中显式声明，并为 Android 新版本做运行时权限处理。
3. 在 `src/plugin/` 下写 Promise 封装，统一做 `window.cordova` / 插件存在性判断，提供 browser 回退或明确错误。
4. 在真实 Android 设备回归；browser 平台不能作为原生功能的验收环境。

### 14.5 处理图片/文件时的约定

- 图片/附件保存的是绝对 `file://` 路径；新增功能时优先考虑改为相对路径或资源 ID，否则重装/迁移会失效。
- 操作文件前先确认路径来自 `replaceNativeURL` / 文件选择器 / Cordova Entry。
- 删除笔记时记得设计资源清理策略，不要让文件无限增长。
- 网络图片统一用 `saveNetImage` 或 Downresource，避免 WebView CORS 问题；同时补全 HTTP 错误和超时处理。

### 14.6 修改 UI 的约定

- 使用 `src/App.vue` 中的 CSS 变量，不要硬编码主题色。
- 主标签页自行管理标题栏和滚动区域；注意 `vheight` 由 `useWindowSize` 计算，固定高度依赖窗口尺寸。
- 叠加页顶部区域使用 fixed navbar，内容区留 46px 顶部间距。
- 组件间通过 store 或 props/query 传递数据；目前没有 Provide/Inject 或 composables 抽象。

### 14.7 开发前建议优先做的重构（按顺序）

1. **修复签名密钥泄露**（P0-1）。
2. **数据库就绪与迁移**（P0-3、P0-4、P0-5、P0-6）：增加 `dbReady`、按顺序 await 建表、独立删除字段、事务化批量操作。
3. **数据层参数化**（P0-2），同时补查询单元测试/集成测试。
4. **资源生命周期**（P1-4、P2-6）：统一图片/附件引用和清理。
5. **TabBar 与路由**（P2-3）：改为路由 meta 控制；清理未使用的视图与死代码。
6. **富文本替换方案评估**（P1-5）：分阶段迁移，保留现有 HTML 兼容读取。
7. **浏览器开发模式与构建脚本**（P1-1、P1-2、P1-3）：减少每次调试都依赖真机的成本。

### 14.8 回归验证清单

在修改后至少验证：

- 首次安装启动：建表、进入首页、无数据库竞态；二次启动数据保留。
- 首页新建、刷新、分页、置顶、完成；知识库列表与筛选。
- 编辑笔记后返回列表/详情是否刷新；日历日期是否正确。
- 从知识库详情新建笔记、从笔记详情追加笔记、复制笔记。
- 复制链接 → 知识库详情 → 移动笔记；剪贴板异常时的降级。
- 搜索关键字（含单引号等特殊字符）、知识库/分类筛选、仅第一页的已知限制。
- 日历切月、点击日期弹窗、返回键关闭弹窗。
- 选图/拍照/网络图片/附件/删除附件/截图；在 Android 各版本上的权限与落盘路径。
- 指纹开关重启后的行为，包括取消、失败、插件不可用。
- 深色/浅色 WebView 字体大小、软键盘弹出时编辑器高度与工具栏遮挡。

---

## 15. 快速定位索引

| 想改什么 | 先看哪里 |
|---|---|
| 首页列表/置顶/完成 | [NotesView.vue](../src/views/notes/NotesView.vue) → `getNoteListByPage`、`updateNoteSort`、`delNote` |
| 新建/编辑笔记 | [AddNoteView.vue](../src/views/notes/AddNoteView.vue) → `addNote`、`updateNote` |
| 笔记详情菜单/移动/排序 | [ViewNoteView.vue](../src/views/notes/ViewNoteView.vue)、[CategoryDetailView.vue](../src/views/category/CategoryDetailView.vue) |
| 知识库和分类 | [CategoryView.vue](../src/views/category/CategoryView.vue)、[AddCategoryView.vue](../src/views/category/AddCategoryView.vue)、[actions.js](../src/store/actions.js) 中 `getCategoryList` |
| 搜索 | [SearchView.vue](../src/views/search/SearchView.vue)、`getNoteListByPage` |
| 日历 | [CalendarView.vue](../src/views/calendar/CalendarView.vue)、[plugin/calendar.js](../src/plugin/calendar.js) |
| 富文本/图片/附件 | [RichTextView.vue](../src/views/common/RichTextView.vue)、[plugin/file.js](../src/plugin/file.js) |
| 数据库结构/初始化 | [actions.js](../src/store/actions.js)（表定义、`startupDatabase`）、[sqllite.js](../src/plugin/sqllite.js) |
| 路由/TabBar | [router/index.js](../src/router/index.js)、[App.vue](../src/App.vue) |
| 原生权限/启动/构建 | [config.xml](../config.xml)、[Android 网络配置](../res/android/xml/network_security_config.xml)、[构建脚本](../build-release-android-output-apk.bat) |
| 主题样式 | [App.vue](../src/App.vue) 的 CSS 变量与 Less |
