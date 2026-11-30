# Codex Balance Sync

在 Edge 地址栏打开 `edge://extensions`，打开“开发人员模式”，点击“加载解压缩的扩展”，选择本目录：

```text
项目目录下的 `browser-extension/` 文件夹
```

扩展只在 `https://apiclaude.cc` 页面读取 `localStorage` 中的 `auth_token`、`refresh_token` 和可选的过期时间，然后通过扩展后台服务发给本机余额小窗。不会上传到外部服务器；相同令牌不会每 30 秒重复发送。

先启动余额小窗，再打开或刷新 apiclaude.cc 页面，扩展会自动同步令牌。后台刚轮换出的新令牌不会被浏览器页面里的旧令牌覆盖。
