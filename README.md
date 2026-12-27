# MOT Community Hub ♡

X Clash · MOT 联盟的多语言投票、意见函和公告网站。前端采用 React、TypeScript、Vite、响应式 CSS 和本地字体。Supabase Auth 管理匿名会话及管理账号，PostgreSQL 函数处理写入、权限和统计。GitHub Actions 构建并部署到 GitHub Pages。

## 此仓库的生产设置

`yukieeee1/mot-community-hub` 已绑定 MOT 的 Supabase 项目。原始项目的建表迁移已执行，无需重复操作。GitHub Actions 只在原始仓库中使用公开 URL 和浏览器专用的 Publishable key。其他仓库请自行配置下面的两个变量。部署前会只读检查公开投票、公告 API 和访客无法读取收件箱，并提示匿名登录设置。登录选项和首个管理账号仍需要项目所有者核实。

## 首次上线

1. 按 [Supabase 初始化与首位 R5 指南](docs/SUPABASE.md) 创建专用项目、启用匿名登录和邮箱密码登录，执行 [SQL 迁移](supabase/migrations/20261227000100_mot.sql)，建立并核实首位 R5。
2. 用下方 [GitHub Pages 部署流程](#github-pages-部署) 配置仓库和公开变量。首次发布完成后，请用真实项目做一次 [验收](docs/SUPABASE.md#5-上线前用真实项目验收)。
3. 通过网站底部 **管理后台** 登录。后续发起投票、自动翻译或手动校对、生成投票码、处理来信、发布公告与授权 R4 都通过网站操作，见 [管理员手册](docs/ADMIN.md)。

> 网站地址公开。访客可以阅读公开公告和公开投票。持有链接者可以阅读不列入列表的投票。严格模式用投票码限制提交资格，不能限制持有链接者阅读题目。请勿在公开内容中发布个人信息或机密战术。

## GitHub Pages 部署

### 1. 准备仓库

在 [GitHub 新建仓库](https://github.com/new?name=mot-community-hub&visibility=public)，建议命名为 `mot-community-hub`。使用 GitHub Free 的公开仓库即可。不要预建 README 或其他文件。需要限制源码访问时先确认你的套餐是否支持私有仓库使用 Pages，站点访问权限与仓库可见性是两项独立设置。

### 2. 配置仓库变量和 Pages

若要使用其他 Supabase 项目或轮换公开配置，可在 **Settings → Secrets and variables → Actions → Variables → New repository variable** 各建一个变量。

| 名称 | 内容 |
| --- | --- |
| `VITE_SUPABASE_URL` | Supabase Project URL，如 `https://YOUR_PROJECT_REF.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | 与该 URL 对应的 `sb_publishable_…`，也支持旧版 `anon` |

这两个值可以从浏览器读取。不要使用 `sb_secret_…`、`service_role`、数据库密码或个人访问令牌。同名仓库变量优先于原站默认值。构建会拒绝非公开类型的密钥。变量变动后需重新运行部署。

在 **Settings → Pages → Build and deployment → Source** 选择 **GitHub Actions**。若空仓库暂时没有此选项，先推送再设置，之后在 **Actions** 中重新运行流程。检查仓库允许 GitHub 官方 Actions 运行，且 `github-pages` 环境允许 `main` 分支发布。

### 3. 上传代码

使用 GitHub Desktop 发布或将源码推送至空仓库。解压下载包后进入包含 `package.json` 的目录。在终端将 `YOUR_ACCOUNT` 换成你的 GitHub 用户名，先确认 `git status` 列出的文件不包含本地凭证。

```sh
git init -b main
git add .
git status
git commit -m "Launch MOT Community Hub"
git remote add origin https://github.com/YOUR_ACCOUNT/mot-community-hub.git
git push -u origin main
```

已有本地 Git 仓库时跳过初始化。已有远程时先用 `git remote -v` 核实地址，避免覆盖其他项目。上传的是整个源码目录，含隐藏的 `.github/workflows/pages.yml`、`.gitignore` 和 `.env.example`。不要把 `node_modules`、本地 `.env.local`、测试输出、真实来信、投票码或导出文件加入 Git。

### 4. 核验并分享固定网址

在 **Actions → Verify and deploy MOT Community Hub** 核对验证、构建及部署三个作业。在 **Settings → Pages** 或部署作业里复制 GitHub 返回的实际地址。以下为默认项目站点的地址格式。

| 页面 | 地址格式 |
| --- | --- |
| 主页 | `https://YOUR_ACCOUNT.github.io/mot-community-hub/` |
| 后台 | `https://YOUR_ACCOUNT.github.io/mot-community-hub/#/admin` |
| 意见函 | `https://YOUR_ACCOUNT.github.io/mot-community-hub/#/mailbox` |
| 单独投票 | `https://YOUR_ACCOUNT.github.io/mot-community-hub/#/poll/投票UUID` |

Vite 使用相对资源路径，页面用 `#/` 路由。刷新和分享时 GitHub Pages 只处理仓库根路径，无需自定义 404 重定向。首次从分享链接进入，选择语言后保留原目标。把最终站点地址填入 Supabase Auth 的 Site URL，确认启用 HTTPS。

合并到 `main` 后自动发布，Pull Request 只运行验证。也可以从 **Actions → Run workflow** 选 `main` 手动重建。部署只更新静态站点，数据库迁移需在 Supabase 项目中单独执行。回滚网站时优先用 Git 回退对应提交，数据库变更先评估兼容性并备份。

## 开发和测试

使用 Node.js 24 与 npm。将 `.env.example` 复制为 `.env.local`，按上表填写公开配置。启动前确认是开发用的项目，真实操作将写入所配置的数据库。没有配置时仍能检查语言选择、排版和路由，读写时会提示未连接。

```sh
npm ci
npm run dev
```

默认本机端口为 3000。正式构建使用 `npm run build`，输出在 `dist/`，可用 `npm run preview` 本机查看。

| 命令 | 验证范围 |
| --- | --- |
| `npm test` | 17 种语言的前后台键名、空值、占位符和名称 |
| `npm run test:db` | 隔离 PostgreSQL 实例执行原迁移，检查数据库权限、投票、并发核码、统计、期限、意见、公告、审计日志 |
| `npm run test:visual` | 用 Chromium 访问前一步构建的 dist，检查子路径、320 至 1440 像素布局、图像、语言和 RTL，截图在 test-results |
| `npm run test:browser` | 浏览器操作管理端与成员端，走真实 React、Supabase JS、SQL 和 RLS，测试专用适配器在浏览器内替代 Auth 与 PostgREST 网络接口 |
| `npm run verify` | 依次执行生产构建和以上全部检查，与 CI 一致 |

完整测试使用非 root 的 Linux 用户、Node.js 24、已安装的 Chromium 或 Chrome。默认浏览器路径为 `/usr/bin/chromium`，可设置 `CHROME_BIN`。需要可用的本机端口 4174、4175 和临时目录 Unix 套接字。临时 PostgreSQL 由开发依赖自动提供，测试结束销毁。测试文件不打包到网站。建议在未设置真实服务变量的干净工作区运行整套验证，防止布局检查向实际项目发起读取。测试通过并不代表云端身份服务、邮件、真实权限配置或 Pages 已验收。

## 设计和安全边界

- 使用 17 种界面语言，阿拉伯语支持 RTL。选择偏好保存在浏览器。投票和公告按所选语言、英文、原文顺序读取，缺译时标出实际显示语言。管理员可选用 [Azure 免费翻译](docs/TRANSLATION.md)，成员浏览不会触发翻译。
- 浏览器仅存语言偏好与 Supabase 登录会话。成员首次写入时才获取匿名会话，管理员使用独立的标签页会话。没有本地业务数据库或断网时的假成功。失败时保留输入，网络恢复后可重新提交。网络超时后先核对结果，尤其避免重复寄信。
- 普通模式按会话限制，同一成员换设备或清理数据后仍可能重复。严格模式的投票码只在生成时显示一次，数据库仅存摘要。并发提交使用事务、行锁和唯一约束。同一张选票只能在允许改票时由原会话修改。
- 业务表放在 `mot_private`，启用 RLS，默认拒绝前端角色。只开放明确授权的 RPC。每次管理请求重新核实角色。管理员不能从匿名投票详情或 CSV 读取成员选择。小样本实时统计仍可能被推断，敏感议题建议选结束后公开。
- 来信不记录提交人的 IP、设备指纹或用户编号。管理员可见正文、提交时间和主动填写的昵称。数据库所有者、Auth 与托管服务可能保留必要的访问或安全日志。请限制有权查看后台和数据库的人员。
- 访客内容以文本呈现，生产构建启用内容安全策略，SQL 使用类型化参数，CSV 做公式注入防护。GitHub Pages 同一账号的多个项目站共用浏览器源，需确保其他同源项目可信，重要站点可用独立域名。勿把账号或真实业务数据写入源码与测试。
- 每个身份每 10 分钟最多 3 封信，每分钟最多 30 次投票或改票。免费服务有使用限额、暂停策略和备份限制。上线后定期关注配额、备份恢复、匿名账号增长和异常流量。大规模滥用时需要额外安全措施。详见 [管理员手册](docs/ADMIN.md)。

## 项目目录

- `src/` 包含前端页面、受保护的后台、RPC 客户端、类型及样式。
- `src/locales/` 包含成员界面和管理界面翻译。
- `public/` 包含 MOT 标志、兔子与信封插画、图标和第三方许可文本。
- `supabase/migrations/` 包含数据库迁移。首次初始化请只执行一次。
- `tests/` 包含语言、数据库和浏览器测试。
- `.github/workflows/pages.yml` 包含验证与发布流程。

字体为 Nunito 和 Baloo 2，图标使用 Lucide 和 flag-icons。资源随构建自托管。
