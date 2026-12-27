# Supabase 初始化与首位 R5

这份指南适用于新建的 MOT 专用项目。前端由 GitHub Pages 发布，投票、公告、来信和权限都在 Supabase。构建成功只说明静态文件可用，上线前还要用真实项目完成文末的验收。

## 1. 创建项目

1. 登录 [Supabase Dashboard](https://supabase.com/dashboard)，选择组织，点击 **New project**。可先使用免费方案，选择靠近主要成员的区域。确认费用、配额及项目闲置暂停政策后再创建。
2. 用密码管理器生成并保管数据库密码。数据库密码、管理 API 令牌、`service_role` 和 `sb_secret_…` 都不需要提供给网站或 GitHub Actions。
3. 在 **Data API** 设置中启用 API。在专用项目的 **Exposed schemas** 中保留 `public` 即可。不要添加 `mot_private` 或 `auth`，也不要对浏览器角色开放表权限。
4. 在 **Authentication → Sign In / Providers** 启用 **Email** 密码登录、邮箱确认和 **Allow anonymous sign-ins**。成员首次投票或寄信时，网站会自动获取匿名会话。成员无须填写邮箱或创建密码。匿名会话对应的用户会出现在 Auth 用户列表中。

只为核实过的管理人员预建邮箱账号，不要授权来历不明的邮箱。网站没有开放管理员注册入口。即使有人直接用 Auth 注册，也不会获得管理权限。调整注册策略时，请保留匿名用户创建能力，随后用新浏览器测试。不要为阻止注册而直接关闭匿名登录。

可在 **Authentication → URL Configuration** 填写最终的 Pages 网站根网址，包括项目子路径和结尾的 `/`。管理员使用邮箱与密码登录。当前前端不处理邮件邀请、找回密码或验证码回调。如果在 Auth 强制开启 CAPTCHA，请先为匿名登录和管理员登录接入对应组件并传递验证码，否则这些请求会失败。

## 2. 运行数据库迁移

在 Supabase 的 **SQL Editor** 中，以项目所有者权限打开 **New query**。完整粘贴并执行 [20261227000100_mot.sql](../supabase/migrations/20261227000100_mot.sql)，包括头尾的事务语句。该文件适合空项目，只执行一次。记录已执行的文件名，未来更新按文件名顺序只执行新增迁移。手工运行 SQL 不会同步 Supabase CLI 的迁移历史。

新项目继续按顺序执行 [翻译配额迁移](../supabase/migrations/20261227202654_mot_translation_budget.sql) 与 [PostgreSQL 17 投票字段兼容迁移](../supabase/migrations/20261227212003_quote_poll_strict_field.sql)。已有项目只执行尚未应用的增量迁移，不要重复初始化。翻译函数部署步骤见 [自动翻译](TRANSLATION.md)。

迁移在 `mot_private` 中建立业务表，开启行级安全策略（RLS），并撤销浏览器角色的表访问权限。前端通过 `public` 下的指定函数（RPC）调用业务逻辑。R5 与 R4 在网站上也无法直接查询私有表。

在 SQL Editor 中运行这段只读检查。

```sql
select
  has_schema_privilege('anon', 'mot_private', 'usage') as visitor_schema,
  has_schema_privilege('authenticated', 'mot_private', 'usage') as member_schema,
  has_function_privilege('anon', 'public.admin_mail()', 'execute') as visitor_mail,
  has_function_privilege('anon', 'public.list_polls()', 'execute') as visitor_polls,
  has_function_privilege('authenticated', 'public.send_mail(jsonb)', 'execute') as member_send;
```

预期依次为 `false`、`false`、`false`、`true`、`true`。匿名会话使用 `authenticated` 数据库角色。管理员专用函数还会检查当前 Auth 用户的邮箱确认状态、账号状态和权限表。请勿为解决权限报错而关闭 RLS。

## 3. 创建首位 Super Admin（R5）

1. 在 **Authentication → Users → Add user → Create new user** 创建 R5 专属账号。用已核实的邮箱和独立强密码。确认邮箱归属后再勾选 **Auto Confirm User**，或完成邮箱确认。保存后复制该账号的 **User UID**。
2. 把下方 SQL 中的示例 UUID 和邮箱都替换成同一个 R5 账号的真实值。仅在项目的 SQL Editor 中执行。不要把填好真实信息的 SQL 保存到公开仓库。

```sql
insert into mot_private.admins (user_id, role)
select u.id, 'R5'
from auth.users as u
where u.id = '00000000-0000-0000-0000-000000000000'::uuid
  and lower(u.email) = lower('r5@example.invalid')
  and u.email_confirmed_at is not null
  and not u.is_anonymous
  and u.deleted_at is null
  and (u.banned_until is null or u.banned_until <= now())
  and not exists (select 1 from mot_private.admins where role = 'R5')
returning user_id, role;
```

3. 应返回一行，内容为你核对过的 UID 和 `R5`。如果没有返回行，检查 UUID、邮箱、确认状态、封禁状态及是否已有 R5。不要删除现有管理员来重复初始化。
4. 配置并启动网站后，选择语言，进入 **管理后台**，用上述邮箱和密码登录。确认角色为 **R5**，且可看到 **管理员** 选项卡。

以后添加 R4 时同样先创建并核实独立的 Auth 账号，再由 R5 在网站的 **管理员** 页按邮箱授权。R4 无需访问 Supabase 控制台。网站只提供 R4 授权与撤销。R5 交接或账号丢失需要由项目所有者在核实身份后处理，请保管好项目所有者账号并为其开启多因素认证。

## 4. 配置前端

在项目的 **Connect** 面板或 **Project Settings → API Keys** 获取 **Project URL** 和 **Publishable key**。URL 是项目的 HTTPS 根地址，无需添加 `/rest/v1`。本地从项目根目录复制配置模板。

```sh
cp .env.example .env.local
```

在 `.env.local` 中填写以下两项。示例仅说明格式。

```dotenv
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_REPLACE_ME
```

这两项会打包到公开网页中。只使用可公开的密钥，旧项目也可用旧版 `anon` 密钥。不要把私有密钥放入任何 `VITE_` 变量。修改配置后重新启动开发服务器。线上环境请按 [README 的部署说明](../README.md) 在 GitHub 配置同名变量并重新构建。

## 5. 上线前用真实项目验收

建议先在独立测试项目操作。用不同浏览器配置文件模拟不同成员，不要使用真实的私密意见作为测试数据。

| 操作 | 应看到的结果 |
| --- | --- |
| 新访客选择简体中文，刷新后切换到 العربية | 记住语言，阿拉伯语界面从右向左显示 |
| R5 创建一项禁止改票、结束后公开的投票，保存并发布 | 成员可以打开分享链接，截止前看不到各选项票数 |
| 成员投票、刷新页面、再次尝试提交 | 保留原票，人数不增加。后台提前结束后显示统计且不能再投 |
| 为严格模式投票生成一个码，两个浏览器分别用同一码投票 | 只产生一份有效选票 |
| 无登录访客寄信 | 只有授权后台能查看内容。普通页面看不到来信和备注 |
| R5 授权 R4，再撤销，R4 在原标签页刷新 | 授权期间能处理来信，但不能管理角色。撤销后新的管理请求被拒绝 |

## 常见问题

- **能看公告，却不能投票或寄信**。检查匿名登录开关、Auth 注册策略、验证码与速率限制。多人共用网络时可能触发 Supabase 自身的安全限制。
- **提示数据库未连接**。检查变量名、URL、密钥是否来自同一项目，并确认 Pages 已使用新配置重新构建。
- **找不到 RPC**。核对迁移记录、Data API 和公开架构。迁移已通知 PostgREST 刷新缓存，必要时可在 SQL Editor 再执行 `notify pgrst, 'reload schema';`。
- **管理员能登录但显示无权访问**。确认邮箱已验证、账号有效、UID 对应正确角色。仅创建 Auth 账号不会授予后台权限。
- **免费项目暂停或接近配额**。在控制台检查项目状态和用量，重要投票前提前恢复并验证服务。依照可用的备份方案定期备份并测试恢复，严格限制备份文件访问。网站导出的统计 CSV 不能用于恢复数据库。

更多操作见 [管理员手册](ADMIN.md) 与 [Supabase 匿名登录文档](https://supabase.com/docs/guides/auth/auth-anonymous)。
