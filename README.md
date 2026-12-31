# MS365 E5 Renew

自托管的 Microsoft 365 E5 运行账号管理服务。定时、随机地调用 Microsoft Graph API，记录调用结果，显示 E5 订阅到期时间，并在账号暂停或订阅即将到期时发送通知。

灵感来源于 [Microsoft 365 E5 Renew X](https://hub.docker.com/r/hanhongyong/ms365-e5-renew-x)。

> 不保证 E5 订阅续订。其中一个 API 会在运行账号的 OneDrive 中写入随机文本文件，建议使用子账号运行。

## 界面预览

<table>
  <tr>
    <th width="50%">运行账号</th>
    <th width="50%">通知渠道</th>
  </tr>
  <tr>
    <td><img src="docs/images/home.webp" alt="运行账号：公告、账号状态、订阅到期与续订时间轴、今日调用"></td>
    <td><img src="docs/images/notifications.webp" alt="通知渠道：Telegram、邮件、飞书、QQ、Bark 及发送结果"></td>
  </tr>
  <tr>
    <th>系统监视</th>
    <th>用户管理</th>
  </tr>
  <tr>
    <td><img src="docs/images/monitor.webp" alt="系统监视：负载、调用次数、平均耗时与各 API 失败率"></td>
    <td><img src="docs/images/users.webp" alt="用户管理：用户与运行账号统计、状态、账号用量与登录时间"></td>
  </tr>
</table>

## 功能

- **两种授权方式**：应用凭据，或支持多因素验证的微软设备代码授权，不收集微软账号密码。
- **37 个 Graph API**：涵盖用户、组、日历、文件、邮件、联系人、网站、计划和待办等，每轮随机选取一批调用，应用凭据方式可用其中 27 个。
- **自动调度**：随机间隔运行，遇到限流时退避，授权失效或失败率过高时暂停，编辑保存或到达设定间隔后恢复。
- **订阅到期提醒**：每天查询 E5 订阅的状态、到期时间、许可证用量和 OneDrive 容量，剩余 30、7、1 天及续订后发送通知。
- **续订记录**：统计续订成功次数、上次续订时间和续订前的剩余天数，记录满 3 次后预计下次续订时间。
- **20 个通知平台**：邮件、Telegram、QQ、OneBot、企业微信、钉钉、飞书、Server酱、PushPlus、WxPusher、Bark、PushDeer、Discord、Slack、Teams、ntfy、Gotify、Pushover、自定义 Webhook 等。
- **多用户**：用户名密码注册（默认关闭）、配额、封禁，运行账号和通知渠道按用户隔离。
- **运行监视**：今日与昨日统计、各接口耗时和失败率、最近一次调用日志。
- **凭据保护**：密码使用 Argon2id 哈希，运行账号和通知凭据使用 AES-256-GCM 加密存储。

## 技术栈

| 部分 | 技术 |
|---|---|
| 后端 | Go · net/http · chi |
| 前端 | TypeScript · React · Vite |
| 界面 | shadcn/ui · Tailwind CSS |
| 数据 | SQLite · sqlc · Goose |

前端资源嵌入可执行文件，部署时只需一个文件和一个数据目录。

## 快速开始

需要 Go 1.27.5、Node.js 24 和 pnpm 10。

```sh
git clone https://github.com/Sor85/ms365-e5-renew.git
cd ms365-e5-renew
(cd web && pnpm install --frozen-lockfile && pnpm build)
CGO_ENABLED=0 go build -o bin/renew ./cmd/server
LISTEN_ADDR=127.0.0.1:1069 ./bin/renew
```

打开 `http://127.0.0.1:1069` 设置管理员密码，至少 8 位。设置完成前，任何能访问服务的人都可以设置密码，应先在本机完成初始化再开放访问。

Azure 应用注册、授权步骤和各通知平台的配置见[使用帮助](docs/help.md)。

## 配置

| 环境变量 | 说明 | 默认值 |
|---|---|---|
| `LISTEN_ADDR` | 监听地址 | `:1069` |
| `DATA_DIR` | 数据目录 | `data` |
| `ADMIN_PASSWORD` | 启动时设置或重置管理员密码，设置后不能在网页修改 | 空 |
| `SMTP_SERVER` | 站点发件服务器，如 `smtp.qq.com:465` | 空 |
| `SMTP_USER` | 发件邮箱 | 空 |
| `SMTP_PASSWORD` | 邮箱授权码 | 空 |

也可以在工作目录创建 `config.yaml`，环境变量优先：

```yaml
listen: ':1069'
data_dir: data
secure_cookie: false # 通过 HTTPS 反向代理访问时设为 true
```

## Docker

镜像支持 amd64 和 arm64。下载仓库中的 [compose.yaml](compose.yaml)，在同一目录运行：

```sh
docker compose up -d
```

默认只监听 `127.0.0.1:1069`，初始化后可通过环境变量 `BIND_IP` 开放访问。更新时运行 `docker compose pull && docker compose up -d`。

每次推送到 `main` 后，GitHub Actions 会自动测试、构建并发布镜像：

| 标签 | 说明 |
|---|---|
| `latest` | `main` 的最新构建 |
| `sha-<完整提交哈希>` | 对应提交的固定版本，可通过 `RENEW_IMAGE` 指定 |

## 数据与备份

数据目录包含数据库 `renew.db` 和加密密钥 `vault.key`，停止服务后一并备份。密钥丢失后，已保存的凭据无法恢复。同一数据目录只能由一个实例使用。

## 开发

```sh
(cd web && pnpm lint && pnpm test && pnpm build)
go vet ./...
go test -race ./...
```

修改 SQL 查询后运行 `sqlc generate`。接口说明见 [OpenAPI](docs/openapi.json)，第三方依赖见[依赖清单](docs/dependencies.md)。

## 许可证

代码采用 [MIT](LICENSE) 许可证，[使用帮助](docs/help.md)采用 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)。
