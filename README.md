# Bili Focus

一个面向 Windows 11 和 Chrome 的 B 站专注播放器。

粘贴标准 B 站视频链接后，插件会打开原始播放器，同时隐藏推荐、评论、互动入口和其他页面干扰，只保留播放器、分 P、进度与自定义倍速。

## 当前能力

- 支持 `bilibili.com/video/BV...` 和 `b23.tv` 链接。
- 使用 B 站原始播放器，保留登录状态和可用画质。
- 自定义 `0.1x–16x` 倍速，并记住上次设置。
- 显示并切换分 P。
- 阻止视频结束后的自动连播。
- 浏览器全屏专注、手动结束、长按 Esc 3 秒紧急退出。
- 可选 Windows 助手：窗口置顶，离开后自动拉回。

## 安装 Chrome 插件

1. 在 Chrome 地址栏打开 `chrome://extensions`。
2. 开启右上角“开发者模式”。
3. 点击“加载已解压的扩展程序”。
4. 下载或克隆本仓库，然后选择仓库中的 `extension` 文件夹。
5. 固定工具栏中的“B站专注播放器”图标。

插件可独立使用。没有 Windows 助手时，页面净化、倍速、分 P 和浏览器全屏仍然有效。

## 安装 Windows 助手

1. 先完成插件安装，在 `chrome://extensions` 复制插件 ID。
2. 构建助手：

```powershell
powershell -ExecutionPolicy Bypass -File .\native-host\build.ps1
```

3. 注册助手（会写入当前用户的 Chrome Native Messaging 注册项）：

```powershell
powershell -ExecutionPolicy Bypass -File .\native-host\install.ps1 -ExtensionId "你的插件ID"
```

4. 在 Windows 11 打开“设置 → 系统 → 通知 → 勿扰”，启用“全屏使用应用时自动开启勿扰”。
5. 重新启动 Chrome。

卸载助手：

```powershell
powershell -ExecutionPolicy Bypass -File .\native-host\uninstall.ps1
```

## 使用

1. 打开任意 B 站视频页面。
2. 点击插件图标，当前视频会直接进入专注模式，不会刷新或重置进度。
3. 在顶部输入倍速，或点击 Parts 切换分 P。
4. 点击 End focus 退出；紧急情况下长按 Esc 3 秒。

在非视频页面点击插件图标时，会打开链接输入页作为备用入口。

## 已知限制

- B 站页面结构更新后，个别隐藏规则可能需要同步调整。
- `b23.tv` 短链接需要联网解析。
- Chrome 不允许普通插件直接控制 Windows 勿扰，系统通知抑制依赖 Windows 的“全屏时自动勿扰”设置。
- 某些聊天软件自行绘制的悬浮窗可能不会被 Windows 勿扰拦截。
- Windows 助手不会拦截任务管理器、Ctrl+Alt+Delete 或系统安全界面。

## 验证

```powershell
node --test .\tests\*.test.js
Get-ChildItem .\extension -Filter *.js -Recurse | ForEach-Object { node --check $_.FullName }
node -e "JSON.parse(require('fs').readFileSync('extension/manifest.json', 'utf8'))"
powershell -ExecutionPolicy Bypass -File .\native-host\build.ps1
```
