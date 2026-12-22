# Android 发布构建

> 当前测试阶段范围（2026-12-22 负责人确认）：继续使用现有测试签名，不进行密钥轮换；
> Git 历史清理由人工处理。下方关于正式发布前更换密钥、清理历史的要求仍然有效，待正式发布阶段执行。

## 签名安全状态

旧的 `build-apk.json`、`build-aab.json` 和 `my-release-key.keystore` 曾提交到版本库，明文密码和
私钥都应视为已经泄露。仓库当前已删除这些受跟踪文件，并将签名材料加入 `.gitignore`；但 Git 历史中
仍然存在旧内容，因此：

- 不要把旧 key 用于新的正式发布，应生成新的 keystore 并更换密码；
- 如果仓库曾被推送或共享，使用 `git filter-repo` / BFG 清理历史，或直接以新的干净仓库发布；
- 旧 `release-local/my-release-key.keystore` 仅保留在本地未跟踪目录，用于核对历史安装，不作为新的发布凭据；
- 如果旧 key 曾签发并分发过正式包，新 key 的签名不同，旧安装不能直接覆盖升级，需先规划迁移或卸载重装。

## 生成新密钥

使用 JDK 21 的 `keytool`，密钥文件放在仓库外的安全目录（例如用户目录下的私有文件夹）：

```powershell
New-Item -ItemType Directory -Force "$env:USERPROFILE\.noteapp-signing" | Out-Null
& "$env:JAVA_HOME\bin\keytool.exe" -genkeypair -v `
  -keystore "$env:USERPROFILE\.noteapp-signing\noteapp-release.p12" `
  -storetype PKCS12 -alias noteapp-release `
  -keyalg RSA -keysize 3072 -validity 10000
```

按提示输入强随机密码。`keytool` 还会要求输入 key 密码；使用与 store 不同的密码时，在构建环境中同时设置
`NOTEAPP_KEY_PASSWORD`。请离线备份 keystore 和密码，丢失私钥将无法发布后续更新。

## 环境变量

发布构建只从环境变量读取签名信息：

| 变量 | 必填 | 说明 |
| --- | --- | --- |
| `NOTEAPP_KEYSTORE_PATH` | 是 | keystore 绝对路径，放在仓库外 |
| `NOTEAPP_KEYSTORE_PASSWORD` | 是 | keystore 密码 |
| `NOTEAPP_KEY_ALIAS` | 是 | key alias |
| `NOTEAPP_KEY_PASSWORD` | 是 | key 密码 |
| `NOTEAPP_KEYSTORE_TYPE` | 否 | 例如 `PKCS12`；为空时由 Gradle/Cordova 推断 |

PowerShell 示例（密码从本地密钥管理工具或 CI Secret 注入，不要把值提交到仓库）：

```powershell
$env:NOTEAPP_KEYSTORE_PATH = "$env:USERPROFILE\.noteapp-signing\noteapp-release.p12"
$env:NOTEAPP_KEY_ALIAS = 'noteapp-release'
$env:NOTEAPP_KEYSTORE_TYPE = 'PKCS12'
$env:NOTEAPP_KEYSTORE_PASSWORD = '<从安全存储取得>'
$env:NOTEAPP_KEY_PASSWORD = '<从安全存储取得>'
```

## 构建

```powershell
npm run release:apk
npm run release:aab
```

或使用兼容旧习惯的批处理入口：

```powershell
.\build-release-android-output-apk.bat
.\build-release-android-output-aab.bat
```

脚本会依次构建 Web、清理并准备 Android 平台，再调用 Cordova release 构建。签名配置只写入系统临时目录，
正常结束或构建报错时都会删除该临时文件；Cordova 会临时生成
`platforms/android/release-signing.properties` 供 Gradle 使用，脚本在结束时也会删除它，避免密码残留在
平台目录或阻塞后续 debug 构建。密码不会出现在命令行参数中。

产物位置：

- APK：`platforms/android/app/build/outputs/apk/release/app-release.apk`
- AAB：`platforms/android/app/build/outputs/bundle/release/app-release.aab`

## CI

CI 中把 keystore 内容、keystore 密码、key alias 和 key 密码分别放入受保护的 Secret。构建前把 keystore
解码到 runner 临时目录（权限设置为仅当前用户可读），再以同名环境变量调用
`node scripts/android/build-release.mjs --type=apk|aab`。不要把 Secret 写入 workflow 文件、日志或构建产物。

## 发布前检查

- 运行 `npm run verify:apk`（release APK 可传 `--apk <path>`），确认 `.so` 的 PT_LOAD 与 zipalign 均满足 16 KB 页要求；
- 确认 `config.xml` 根节点的 `xmlns:android` 为 `http://schemas.android.com/apk/res/android`；
- 确认 `config.xml` 的 `version` 和 build number 已更新；
- 用新 keystore 完成一次离线构建，并用 `apksigner verify --verbose` 检查签名；
- 在 Android 7、10、12、14、16 设备/模拟器上完成安装升级和备份恢复回归；
- 确认不会把 `build-apk.json`、`build-aab.json`、`*.keystore`、`*.jks`、`*.p12`、`release-local/` 加入版本控制。

当前 CI 的 Android job 只恢复平台、构建 Debug APK，执行 16 KB 静态校验和 Android lint；正式 release 签名仍通过环境变量/CI Secret 流程执行。
