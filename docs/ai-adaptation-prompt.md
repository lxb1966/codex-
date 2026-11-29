# 给 AI 的适配模板

```text
我有一个 Windows 本地余额悬浮窗项目，想适配到新的中转站。

站点域名：<例如 https://relay.example.com>
余额接口：<GET /api/...>
请求头要求：<只写名称，不写真实值>
余额字段：<例如 data.balance>
货币：<USD/CNY/其他>
是否支持 refresh_token 自动续期：<是/否/未知>

脱敏后的响应示例：
<删除 Token、Cookie、邮箱、用户名、用户 ID 后粘贴>

请遵守：
1. 不要要求我发送真实 Token、Cookie 或密码；
2. 不要把凭据写入代码、配置示例、日志或 Git；
3. 令牌只通过环境变量或 Windows 用户加密存储；
4. refresh_token 轮换必须完整成功后再原子保存；
5. 查询失败显示 -- 或最后成功值，不能显示为 0；
6. 网络线程不能直接更新 Tkinter UI；
7. 修改后先做语法检查、脱敏检查和只读接口测试。
```
