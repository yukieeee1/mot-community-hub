# MOT 自动翻译

## 一次性设置

1. 在 [Azure 门户](https://portal.azure.com/#create/Microsoft.CognitiveServicesTextTranslation) 创建专用于 MOT 的单服务 **Translator** 资源。选择免费 **F0**（每月 200 万字符）。若订阅无法选择 F0，停止创建，保留手动翻译。请勿共用资源或选择付费层，函数无法识别订阅计费层级。
2. 在资源的 **Keys and Endpoint / 密钥和终结点** 复制 Key 1 与 Location/Region 代码。使用区域标识符（如 southeastasia，全球资源为 global），不要填显示名或 API 地址。
3. 在 [Supabase Edge Functions → Secrets](https://supabase.com/dashboard/project/fumdpfnncqkdtrfbwsex/functions/secrets) 单独保存 AZURE_TRANSLATOR_KEY 和 AZURE_TRANSLATOR_REGION。请勿放入 VITE_、GitHub、聊天或截图。保存即可生效，无需重建网站。
4. R4/R5 进入投票草稿，选择原文语言，填写标题和至少两个选项，点击 **一键自动翻译**。公告需填写标题和正文。核对 16/16 和选项次序后保存。建议先用短草稿核验，再在 Azure 监视指标查看字符使用量。

## 使用和隐私

- 仅处理主动提交的原文标题、正文、选项，发送至 Microsoft Translator。不要将私人信息粘贴进待翻译内容。意见函、内部备注和回复编辑器不接入翻译。
- 批量跳过已添加语言，单独重新翻译须确认覆盖并消耗额度。原文修改后请自行复核已有译文。翻译过长、选项雷同或服务不可用时，可手动填写或先保存原文。计数为已完整填写的目标语言数。
- 保存沿用已有 translations 接口，成员读取不会调用 Azure。未保存的结果按原文摘要和目标语言在服务端复用，超过七天的缓存于后续请求清理。并发请求共用一次预留，超时或失败不退还已预留字符。
- 每个目标按 UTF-16 长度预扣，含当天及前 31 个 UTC 日期最多 190 万单位。此保守窗口可能晚于 Azure 月度重置。达到阈值后不能继续发起新翻译。Azure 限流时本次批量任务停止，无付费回退。
- 紧急停用时删除上述两个 Azure Secrets。已保存的译文仍可查看。

## 维护

现有生产项目已应用增量迁移。新环境在主迁移之后应用 20261227202654_mot_translation_budget.sql，再从仓库根目录执行 supabase functions deploy mot-translate --project-ref YOUR_PROJECT_REF。函数通过 Auth 用户端点验证访问令牌并使用调用者身份检查 admin_me。配额函数只允许 service_role 执行，使用 Supabase 自动注入的服务端凭据。修改 Pages 域名时同步更新 handler.ts 中的 CORS 来源。运行 npm run verify 测试，测试不会调用 Azure。

## 排查翻译提示

- **Translation unavailable** 表示当前语言没有已保存的译文。切换语言只读取数据库。R4/R5 需在公告或投票编辑器选对原文语言，点击一键自动翻译，检查目标语言和选项后保存。只发布原文不会自动生成译文。
- Pages 每次部署会以 MOT-Pages-Release-Check 标识发送一次无登录 POST，参数为 check=pages-anonymous-denial。此次 401 是预期的权限检查。
- 函数日志仅记录失败阶段和状态码。missing_bearer 表示没有访问令牌，auth_user 或 admin_jwt 表示登录验证失败，admin_role 表示管理员检查未通过。前端仅在会话 401 时刷新并重试一次。
- Global 单服务使用 global，函数省略区域头。区域资源按实际区域码发送。Azure 返回的 401 在函数日志为 azure_auth，浏览器收到 502。此时检查资源和密钥是否对应，勿把密钥放入前端或诊断截图。
