# PRD：Excalidraw Local Skill for GitHub Copilot CLI

## 1. 文档信息

| 项目 | 内容 |
|---|---|
| 产品名称 | Excalidraw Local Skill |
| 文档类型 | PRD |
| 目标版本 | v0.1 MVP |
| 目标用户 | 公司内部开发者、架构师、技术负责人、产品/研发协作人员 |
| 核心场景 | 在公司禁用 MCP 的环境下，通过 GitHub Copilot CLI + Skill + 本地脚本 + 本地 Excalidraw UI，让 AI 辅助绘制并持续修改流程图、架构图、框架图、结构图 |
| 运行环境 | 本地开发机 |
| 数据边界 | 所有图形数据默认只保存在本地项目目录，不上传外部服务 |
| MCP 依赖 | 不允许使用 MCP |

---

## 2. 背景

公司内部希望使用 AI 辅助绘制技术图，例如流程图、系统架构图、模块结构图、数据流图、部署图等。理想体验是：

1. 开发者在 GitHub Copilot CLI 中用自然语言描述要画的图。
2. AI 根据描述生成可编辑的 Excalidraw 图。
3. 本地自动启动一个 Excalidraw Web UI。
4. 用户可以在浏览器中手动调整图形。
5. 用户修改后，AI 能读取当前画布状态，并继续基于现有图进行增量修改。
6. 全流程不依赖 MCP，不引入外部 SaaS，不上传公司代码、架构图或画布数据。

现有 MCP 类方案可以提供较好的工具调用体验，但公司环境限制不允许使用 MCP。因此本项目采用“Skill + 本地脚本 + 本地文件 + 本地 UI”的替代架构。

---

## 3. 产品目标

### 3.1 核心目标

提供一个 GitHub Copilot CLI 可使用的本地 Skill，使用户可以通过自然语言驱动 AI 创建、编辑、读取和导出 Excalidraw 图，并同时保留浏览器 UI 中的人工编辑能力。

### 3.2 具体目标

1. 提供一个可安装到 `~/.copilot/skills` 或项目内 `.github/skills` 的 Skill。
2. 提供本地启动脚本，启动一个只监听本机地址的 Excalidraw UI。
3. 提供图形规格文件格式，例如 `diagram.spec.json`。
4. 提供渲染脚本，将 AI 生成的高层图形规格转换成 `.excalidraw` 文件。
5. 提供读取脚本，将当前 `.excalidraw` 文件总结成 AI 可理解的文本/JSON 摘要。
6. 支持用户在浏览器中手动修改图形，并保存回本地 scene 文件。
7. 支持后续让 Copilot CLI 基于当前 scene 文件继续修改图形。
8. 默认离线、本地优先、安全可审计。

---

## 4. 非目标

以下内容不属于 MVP 范围：

1. 不实现 MCP Server。
2. 不接入远程 Excalidraw 协作服务。
3. 不实现多人实时协同。
4. 不实现云端存储。
5. 不要求第一版支持复杂自动布局算法。
6. 不要求第一版支持所有 Excalidraw 元素属性。
7. 不要求第一版支持图片、字体、图标素材库。
8. 不要求第一版支持企业 SSO、权限系统或审计后台。
9. 不把该工具设计成通用白板 SaaS。
10. 不自动修改用户仓库中的业务代码。

---

## 5. 用户画像

### 5.1 后端/前端开发者

希望快速生成接口调用链路图、模块依赖图、数据处理流程图，并能手动微调。

### 5.2 架构师/Tech Lead

希望快速画出系统架构图、C4 风格图、服务依赖图、部署图，并在评审前快速迭代。

### 5.3 产品经理/研发协作人员

希望把业务流程、状态流转、审批链路、系统交互关系画成图，并能用 Excalidraw 手动修改。

### 5.4 安全/合规人员

关心该工具是否会启动额外服务、是否上传数据、是否使用受限协议、是否可审查脚本。

---

## 6. 使用场景

### 6.1 从自然语言创建架构图

用户在 Copilot CLI 中输入：

```text
Use /excalidraw-local to create an architecture diagram:
React frontend -> API Gateway -> Auth Service / User Service -> PostgreSQL / Redis / Worker.
```

系统应生成一个可编辑的 Excalidraw 图，并提示用户打开本地 UI。

### 6.2 从自然语言创建流程图

用户输入：

```text
Use /excalidraw-local to draw the login flow:
User submits credentials, frontend calls API, API validates user, creates session, returns token, frontend redirects to dashboard.
```

系统应生成包含步骤节点和箭头的流程图。

### 6.3 用户手动修改后继续让 AI 编辑

用户在浏览器中手动拖动节点、改标题、删除某些元素后，回到 Copilot CLI 输入：

```text
I manually edited the diagram. Please inspect the current scene and add a rate limiter before API Gateway.
```

系统应读取当前 scene，总结已有元素，并在不覆盖用户手动改动的前提下增量修改。

### 6.4 导出文件

用户输入：

```text
Export the current diagram as Excalidraw JSON and SVG.
```

系统应导出 `.excalidraw` 文件和可选的 `.svg` 文件。

---

## 7. 产品范围

### 7.1 MVP 范围

MVP 必须包含：

1. GitHub Copilot CLI Skill 目录。
2. `SKILL.md`。
3. 本地 UI 启动脚本。
4. 本地 UI 停止脚本。
5. 本地 UI 状态检查脚本。
6. diagram spec 示例。
7. spec 到 `.excalidraw` 的渲染脚本。
8. `.excalidraw` scene 摘要脚本。
9. 本地 Excalidraw UI。
10. 本地 scene 文件读写能力。
11. 基础图形类型：
    - rectangle
    - ellipse
    - diamond
    - text
    - arrow
12. 基础布局：
    - left-to-right
    - top-to-bottom
    - grid by row/column
13. 本地工作目录：
    - `.excalidraw-workbench/current.excalidraw`
    - `.excalidraw-workbench/specs/`
    - `.excalidraw-workbench/exports/`
    - `.excalidraw-workbench/server.pid`
    - `.excalidraw-workbench/server.log`

### 7.2 后续版本范围

后续版本可以支持：

1. C4 模型图模板。
2. 时序图模板。
3. 泳道图模板。
4. ER 图模板。
5. 云架构图模板。
6. 自动布局算法。
7. 图形 diff。
8. scene patch 模式。
9. 导出 PNG/SVG/PDF。
10. 公司标准样式主题。
11. 公司组件库。
12. 从 Markdown/Mermaid/PlantUML 转 Excalidraw。
13. 从代码仓库扫描模块关系并生成结构图。
14. 更强的冲突检测和用户手动修改保护。

---

## 8. 用户故事

### US-001：安装 Skill

作为开发者，我希望可以把该 Skill 放到 `~/.copilot/skills` 或项目目录中，这样我可以在 Copilot CLI 中通过 slash command 或自然语言调用它。

#### 验收标准

1. Skill 目录结构清晰。
2. `SKILL.md` 包含有效 frontmatter。
3. Copilot CLI 可以识别该 Skill。
4. Skill 中明确说明如何启动、生成、读取和修改图形。

---

### US-002：启动本地 UI

作为开发者，我希望运行一个脚本即可启动本地 Excalidraw UI，这样我可以在浏览器中看到并编辑 AI 生成的图。

#### 验收标准

1. 运行 `scripts/start.sh` 后，本地服务启动。
2. 默认监听 `127.0.0.1`。
3. 默认端口为 `3131`，可通过环境变量覆盖。
4. 浏览器访问 `http://127.0.0.1:3131` 可以看到画布。
5. 启动日志写入 `.excalidraw-workbench/server.log`。
6. PID 写入 `.excalidraw-workbench/server.pid`。

---

### US-003：从 spec 生成 Excalidraw 图

作为用户，我希望 AI 可以生成一个结构化 spec 文件，再由脚本转换成 Excalidraw scene，这样图形生成过程可审计、可复现。

#### 验收标准

1. 支持读取 JSON spec。
2. 支持输出 `.excalidraw` 文件。
3. 输出文件可以被 Excalidraw UI 正常打开。
4. 支持基础节点、连线、文字标签。
5. 支持按 row/column 定位。
6. 渲染脚本失败时输出明确错误信息。

---

### US-004：手动编辑自动保存

作为用户，我希望在浏览器 UI 中手动移动、修改、删除元素后，修改能保存回本地 scene 文件。

#### 验收标准

1. UI 变更会保存到 `.excalidraw-workbench/current.excalidraw`。
2. 保存过程不需要用户手动点击导出。
3. 保存失败时 UI 有提示。
4. 刷新浏览器后可以恢复上次编辑内容。

---

### US-005：读取当前画布状态

作为用户，我希望 Copilot 可以读取我手动编辑后的当前画布摘要，这样 AI 可以继续基于现有图进行修改。

#### 验收标准

1. `scripts/summarize-scene.*` 可以读取当前 `.excalidraw` 文件。
2. 输出包含元素数量、元素类型、文本内容、坐标、尺寸、连线关系。
3. 输出格式适合 Copilot CLI 阅读。
4. 对大型 scene 有合理截断策略。
5. scene 文件不存在时输出明确提示。

---

### US-006：增量修改图

作为用户，我希望 AI 不要每次重画整张图，而是尽量在当前图基础上增加、删除或修改元素。

#### 验收标准

1. Skill 指令明确要求优先读取当前 scene。
2. 修改前应总结现有图结构。
3. 增量修改应尽量保留已有元素 ID、坐标、文本和样式。
4. 只有用户明确要求重画时才覆盖整张图。
5. 修改完成后应告知用户变更点。

---

### US-007：清空画布

作为用户，我希望可以一键清空当前画布，用于重新开始绘图。

#### 验收标准

1. 提供 `scripts/clear.sh`。
2. 清空后生成合法的空 `.excalidraw` 文件。
3. UI 刷新后显示空画布。
4. 清空前最好提示用户确认，除非命令明确要求强制执行。

---

### US-008：导出图形

作为用户，我希望可以导出当前图形，用于文档、PR、Wiki 或设计评审。

#### 验收标准

1. MVP 至少保留 `.excalidraw` 文件。
2. 后续版本支持 SVG/PNG/PDF。
3. 导出文件默认放在 `.excalidraw-workbench/exports/`。
4. 导出文件命名包含图名和时间戳，避免覆盖。

---

## 9. 功能需求

### 9.1 Skill 定义

#### 描述

Skill 负责告诉 Copilot CLI：

1. 什么时候使用该 Skill。
2. 应该如何创建 diagram spec。
3. 应该如何调用本地脚本。
4. 应该如何读取当前 scene。
5. 应该如何避免覆盖用户手动修改。
6. 应该如何输出最终结果。

#### `SKILL.md` 要求

必须包含：

```markdown
---
name: excalidraw-local
description: Create, inspect, update, and export editable Excalidraw diagrams using local scripts and a local browser UI. Use for flowcharts, architecture diagrams, system diagrams, structure diagrams, data-flow diagrams, and editable whiteboard-style diagrams when MCP is unavailable.
---
```

正文必须包含：

1. 使用场景。
2. 工作目录约定。
3. 启动 UI 的命令。
4. 生成 spec 的格式要求。
5. 渲染 spec 的命令。
6. 读取当前 scene 的命令。
7. 修改 scene 的原则。
8. 安全边界。
9. 错误处理建议。
10. 示例 prompt。

---

### 9.2 本地工作目录

#### 默认目录

所有运行时文件默认写入当前项目目录下：

```text
.excalidraw-workbench/
```

#### 目录结构

```text
.excalidraw-workbench/
├── current.excalidraw
├── specs/
├── exports/
├── server.pid
└── server.log
```

#### 要求

1. 不应默认写入用户 home 目录中的业务数据。
2. 不应默认修改仓库源码。
3. 目录不存在时自动创建。
4. 可以通过环境变量覆盖工作目录。

---

### 9.3 diagram spec 格式

#### 目标

定义一个比 Excalidraw JSON 更适合 AI 生成的中间格式。

#### 示例

```json
{
  "title": "Login Flow",
  "direction": "LR",
  "nodes": [
    {
      "id": "user",
      "label": "User",
      "type": "rectangle",
      "row": 0,
      "column": 0
    },
    {
      "id": "frontend",
      "label": "Frontend",
      "type": "rectangle",
      "row": 0,
      "column": 1
    },
    {
      "id": "api",
      "label": "API",
      "type": "rectangle",
      "row": 0,
      "column": 2
    }
  ],
  "edges": [
    {
      "from": "user",
      "to": "frontend",
      "label": "submit credentials"
    },
    {
      "from": "frontend",
      "to": "api",
      "label": "POST /login"
    }
  ]
}
```

#### 字段定义

| 字段 | 类型 | 必填 | 说明 |
|---|---|---:|---|
| title | string | 否 | 图标题 |
| direction | string | 否 | `LR` 或 `TB` |
| nodes | array | 是 | 节点列表 |
| edges | array | 否 | 连线列表 |
| groups | array | 否 | 分组/容器，后续版本支持 |
| theme | object | 否 | 样式主题，后续版本支持 |

#### node 字段

| 字段 | 类型 | 必填 | 说明 |
|---|---|---:|---|
| id | string | 是 | 稳定 ID |
| label | string | 是 | 显示文本 |
| type | string | 否 | `rectangle`、`ellipse`、`diamond`、`text` |
| row | number | 否 | 网格行 |
| column | number | 否 | 网格列 |
| x | number | 否 | 精确 x 坐标 |
| y | number | 否 | 精确 y 坐标 |
| width | number | 否 | 宽度 |
| height | number | 否 | 高度 |
| style | object | 否 | 样式配置，后续扩展 |

#### edge 字段

| 字段 | 类型 | 必填 | 说明 |
|---|---|---:|---|
| from | string | 是 | 起点 node id |
| to | string | 是 | 终点 node id |
| label | string | 否 | 连线标签 |
| type | string | 否 | `arrow`、`line` |
| style | object | 否 | 样式配置，后续扩展 |

---

### 9.4 渲染脚本

#### 命令

```bash
node scripts/render-spec.mjs <spec-file> --out .excalidraw-workbench/current.excalidraw
```

#### 输入

1. `diagram.spec.json`
2. 可选输出路径
3. 可选布局参数

#### 输出

1. 合法 `.excalidraw` JSON 文件。
2. 控制台输出生成摘要。

#### 要求

1. 校验 spec JSON 结构。
2. 对缺失字段提供默认值。
3. 生成稳定元素 ID。
4. 生成可编辑的原生 Excalidraw 元素。
5. 不使用 raster image 作为默认输出。
6. 箭头应尽量连接节点边缘，而不是节点中心。
7. 文本应和节点保持合理对齐。
8. 报错时退出码非 0。

---

### 9.5 scene 摘要脚本

#### 命令

```bash
node scripts/summarize-scene.mjs .excalidraw-workbench/current.excalidraw
```

#### 输出内容

必须包含：

1. scene 文件路径。
2. 元素总数。
3. 按类型统计。
4. 文本元素内容。
5. 节点元素坐标和尺寸。
6. 箭头元素起点、终点和标签。
7. 可能的分组信息。
8. 文件更新时间。

#### 输出格式

MVP 使用人类可读文本。后续版本可增加：

```bash
--json
```

用于输出机器可读 JSON 摘要。

---

### 9.6 本地 UI

#### 目标

提供浏览器 UI，让用户能够查看和手动编辑当前图。

#### 要求

1. 嵌入 Excalidraw。
2. 启动后加载 `.excalidraw-workbench/current.excalidraw`。
3. 用户修改后自动保存 scene。
4. 支持刷新后恢复。
5. 只监听 `127.0.0.1`。
6. 默认端口 `3131`。
7. 端口冲突时提供明确提示。
8. 不要求公网访问。
9. 不提供远程协作功能。

#### API

MVP 本地 UI 可提供以下 HTTP API：

```text
GET  /health
GET  /api/scene
PUT  /api/scene
POST /api/clear
```

#### API 说明

| API | 用途 |
|---|---|
| `GET /health` | 健康检查 |
| `GET /api/scene` | 读取当前 scene |
| `PUT /api/scene` | 保存当前 scene |
| `POST /api/clear` | 清空当前 scene |

---

### 9.7 启动/停止/状态脚本

#### 启动

```bash
bash scripts/start.sh
```

要求：

1. 检查 Node.js 版本。
2. 检查依赖是否安装。
3. 启动本地服务。
4. 写入 PID 文件。
5. 输出访问地址。
6. 不阻塞当前 shell，或提供 foreground 模式。

#### 停止

```bash
bash scripts/stop.sh
```

要求：

1. 读取 PID 文件。
2. 停止服务。
3. 清理 PID 文件。
4. 如果服务不存在，输出友好提示。

#### 状态

```bash
bash scripts/status.sh
```

要求：

1. 检查 PID。
2. 检查端口。
3. 调用 `/health`。
4. 输出当前服务状态。

---

### 9.8 清空脚本

#### 命令

```bash
bash scripts/clear.sh
```

#### 要求

1. 写入一个合法的空 `.excalidraw` scene。
2. 默认清空 `.excalidraw-workbench/current.excalidraw`。
3. 支持 `--force` 参数。
4. 不删除 `specs/` 和 `exports/` 目录。

---

### 9.9 导出能力

#### MVP

MVP 只要求 `.excalidraw` JSON 文件可直接使用。

#### 后续版本

后续支持：

```bash
node scripts/export-scene.mjs --format svg
node scripts/export-scene.mjs --format png
node scripts/export-scene.mjs --format pdf
```

导出路径：

```text
.excalidraw-workbench/exports/
```

---

## 10. AI 工作流要求

### 10.1 创建新图

当用户要求创建新图时，Copilot 应：

1. 判断是否已有当前 scene。
2. 如果用户要求覆盖，则重新生成。
3. 如果用户没有明确要求覆盖，优先询问或创建新 spec 文件。
4. 生成高层 diagram spec。
5. 调用渲染脚本。
6. 提示用户打开本地 UI。

### 10.2 修改现有图

当用户要求修改现有图时，Copilot 应：

1. 先运行 scene 摘要脚本。
2. 理解当前图结构。
3. 生成变更计划。
4. 尽量以增量方式修改 scene。
5. 保留用户手动修改。
6. 修改后再次摘要确认。

### 10.3 不应做的事

Copilot 不应：

1. 未经用户允许删除整张图。
2. 未经用户允许覆盖当前 scene。
3. 把 scene 内容上传到外部服务。
4. 默认使用 MCP。
5. 默认监听 `0.0.0.0`。
6. 生成无法在 Excalidraw 中编辑的图片替代原生元素。
7. 隐式修改业务代码。

---

## 11. 安全与合规要求

### 11.1 本地优先

1. 所有 scene 数据保存在本地。
2. 默认不访问外网。
3. 默认不上传文件。
4. 默认不启用远程协作。

### 11.2 网络限制

1. 本地 UI 默认监听 `127.0.0.1`。
2. 禁止默认监听 `0.0.0.0`。
3. 如果用户显式配置局域网访问，需要有安全提示。
4. HTTP API 不应包含危险系统操作能力。

### 11.3 文件系统限制

1. 默认只写入 `.excalidraw-workbench/`。
2. 不应扫描整个 home 目录。
3. 不应读取敏感文件。
4. 不应自动提交 Git。
5. 不应自动修改源码文件。

### 11.4 依赖安全

1. 依赖应锁定版本。
2. 提供 lockfile。
3. 提供最小依赖集合。
4. 避免引入大型、未知、不可审查依赖。
5. 支持公司内部 registry。
6. 支持离线或半离线安装策略。

### 11.5 Copilot 执行安全

1. `SKILL.md` 不应默认预授权高风险 shell 操作。
2. 脚本命令应清晰、可审计。
3. 删除/覆盖类操作需要明显提示。
4. 所有命令应避免使用 `sudo`。
5. 不应在脚本中执行远程下载并立即运行的命令。

---

## 12. 技术方案

### 12.1 推荐目录结构

```text
excalidraw-local-skill/
├── SKILL.md
├── README.md
├── examples/
│   ├── architecture.spec.json
│   ├── flowchart.spec.json
│   └── sequence.spec.json
├── scripts/
│   ├── start.sh
│   ├── stop.sh
│   ├── status.sh
│   ├── clear.sh
│   ├── render-spec.mjs
│   ├── summarize-scene.mjs
│   ├── patch-scene.mjs
│   └── export-scene.mjs
└── workbench/
    ├── package.json
    ├── package-lock.json
    ├── server.mjs
    ├── index.html
    └── src/
        ├── main.jsx
        └── style.css
```

### 12.2 架构

```text
GitHub Copilot CLI
        │
        │ reads
        ▼
     SKILL.md
        │
        │ suggests / runs local scripts with user approval
        ▼
 scripts/render-spec.mjs ───────► .excalidraw-workbench/current.excalidraw
        ▲                                      │
        │                                      │ read/write
        │                                      ▼
 scripts/summarize-scene.mjs ◄────── Local Excalidraw UI
                                               │
                                               ▼
                                      Browser manual editing
```

### 12.3 技术选型

| 模块 | 推荐技术 |
|---|---|
| Skill | Markdown + frontmatter |
| 脚本 | Node.js ESM + Bash |
| UI | Vite + React + Excalidraw |
| 服务 | Node.js HTTP server 或 Express |
| 文件格式 | `.excalidraw` JSON |
| 中间格式 | `diagram.spec.json` |
| 默认端口 | 3131 |
| 默认监听地址 | 127.0.0.1 |

---

## 13. 数据格式

### 13.1 `.excalidraw` 输出结构

输出文件应符合以下基础结构：

```json
{
  "type": "excalidraw",
  "version": 2,
  "source": "excalidraw-local-skill",
  "elements": [],
  "appState": {
    "viewBackgroundColor": "#ffffff"
  },
  "files": {}
}
```

### 13.2 元素 ID 策略

要求：

1. node 元素 ID 尽量从 spec node id 派生。
2. text 元素 ID 可使用 `text:<node-id>` 或类似稳定规则。
3. edge 元素 ID 可使用 `edge:<from>:<to>`。
4. 稳定 ID 有利于后续 patch 和 diff。

---

## 14. 错误处理

### 14.1 常见错误

| 错误 | 处理方式 |
|---|---|
| Node.js 未安装 | 输出安装指引 |
| 依赖未安装 | 提示运行安装命令 |
| 端口被占用 | 提示更换端口或停止旧进程 |
| scene 文件不存在 | 自动创建空 scene |
| spec JSON 非法 | 输出 JSON 解析错误和文件路径 |
| node id 重复 | 输出重复 ID 列表 |
| edge 引用了不存在的 node | 输出缺失 node id |
| 保存失败 | UI 显示错误并写日志 |

### 14.2 退出码

| 退出码 | 含义 |
|---:|---|
| 0 | 成功 |
| 1 | 通用错误 |
| 2 | 参数错误 |
| 3 | 文件不存在 |
| 4 | JSON 解析错误 |
| 5 | schema 校验失败 |
| 6 | 服务启动失败 |
| 7 | 端口冲突 |

---

## 15. 性能要求

### 15.1 MVP 性能目标

1. 100 个元素以内，渲染脚本应在 2 秒内完成。
2. 300 个元素以内，UI 应保持基本可编辑。
3. scene 摘要脚本对 300 个元素以内的图应在 2 秒内完成。
4. 自动保存应进行 debounce，避免每次鼠标移动都写文件。
5. 默认 debounce 时间建议为 500ms 到 1500ms。

### 15.2 大图处理

当元素超过阈值时：

1. 摘要脚本应截断输出。
2. 应输出统计信息。
3. 应优先输出文本、节点、连线关系。
4. 应提示用户可使用 `--json` 或过滤参数查看完整内容。

---

## 16. 可用性要求

1. 首次使用应有清晰 README。
2. 启动成功后输出浏览器 URL。
3. 常用命令应复制即可运行。
4. 错误信息应面向用户，而不是只输出 stack trace。
5. Skill 应包含不少于 3 个示例 prompt。
6. 示例 spec 应可直接渲染。
7. UI 应展示当前 scene 文件路径。
8. UI 应展示保存状态。
9. UI 应提供“reload from disk”入口。
10. UI 应提供“save now”入口。

---

## 17. 验收标准

### 17.1 MVP 总体验收

MVP 完成时，应满足：

1. 用户可以安装 Skill。
2. 用户可以启动本地 UI。
3. 用户可以通过 Copilot CLI 生成 spec。
4. 用户可以运行渲染脚本生成 `.excalidraw`。
5. 用户可以在浏览器中看到图。
6. 用户可以手动修改图。
7. 用户修改可以保存回本地。
8. Copilot 可以读取 scene 摘要。
9. Copilot 可以基于 scene 摘要继续修改。
10. 全流程不使用 MCP。
11. 全流程默认只在本地运行。
12. 文档能让新用户在 10 分钟内完成第一次画图。

### 17.2 测试用例

#### TC-001：安装并加载 Skill

1. 将目录复制到 `~/.copilot/skills/excalidraw-local`。
2. 在 Copilot CLI 中刷新 Skills。
3. 确认 Skill 可被识别。

预期：Skill 名称、描述、说明可正常显示。

#### TC-002：启动 UI

1. 运行 `bash scripts/start.sh`。
2. 打开 `http://127.0.0.1:3131`。

预期：浏览器显示 Excalidraw 画布。

#### TC-003：渲染架构图

1. 使用 `examples/architecture.spec.json`。
2. 运行渲染脚本。

预期：生成 `current.excalidraw`，UI 显示对应架构图。

#### TC-004：手动编辑保存

1. 在浏览器移动一个节点。
2. 等待自动保存。
3. 刷新浏览器。

预期：节点位置保持移动后状态。

#### TC-005：读取 scene 摘要

1. 运行摘要脚本。

预期：输出元素数量、文本、坐标和连线信息。

#### TC-006：清空画布

1. 运行清空脚本。
2. 刷新浏览器。

预期：画布为空，scene 文件仍合法。

#### TC-007：无 MCP 运行

1. 全流程不配置、不启动任何 MCP 服务。
2. 仅使用 Skill、脚本和本地 UI。

预期：功能正常。

---

## 18. 指标

### 18.1 使用指标

1. 首次画图成功率。
2. 从自然语言到可编辑图的平均耗时。
3. 用户手动编辑后继续让 AI 修改的成功率。
4. 每周生成图数量。
5. 每张图平均迭代次数。

### 18.2 质量指标

1. 渲染失败率。
2. scene 文件损坏率。
3. UI 启动失败率。
4. 自动保存失败率。
5. 用户覆盖误操作次数。
6. Copilot 误删已有元素次数。

### 18.3 安全指标

1. 是否出现非本地监听。
2. 是否出现外部上传行为。
3. 是否出现越界文件读写。
4. 是否出现高风险 shell 操作。
5. 依赖漏洞数量。

---

## 19. 里程碑

### M1：技术验证

目标：

1. Skill 可加载。
2. 本地 UI 可启动。
3. 空 scene 可读写。
4. 示例 spec 可渲染。

交付物：

1. `SKILL.md`
2. `scripts/start.sh`
3. `scripts/render-spec.mjs`
4. `workbench/` 基础 UI

---

### M2：MVP

目标：

1. 完成创建图、查看图、手动编辑、保存、摘要读取闭环。
2. 支持基础节点和箭头。
3. 支持 `LR` 和 `TB` 布局。
4. 提供 README 和 examples。

交付物：

1. 完整 Skill 包。
2. 3 个示例 spec。
3. 端到端测试说明。
4. 安全说明。

---

### M3：增强版

目标：

1. 支持增量 patch。
2. 支持更多图类型模板。
3. 支持 SVG/PNG 导出。
4. 支持公司样式主题。

交付物：

1. `patch-scene.mjs`
2. `export-scene.mjs`
3. `templates/`
4. `themes/`

---

### M4：内部推广版

目标：

1. 完善文档。
2. 完善错误处理。
3. 提供安装脚本。
4. 适配公司内部 registry。
5. 通过安全审查。

交付物：

1. 发布包。
2. 安全审查材料。
3. 用户指南。
4. 常见问题。

---

## 20. 风险与应对

| 风险 | 影响 | 应对 |
|---|---|---|
| Copilot CLI 对 Skill 行为支持不稳定 | 用户体验受影响 | Skill 中保留纯命令式使用方式 |
| Excalidraw 数据结构变化 | 渲染或读取失败 | 封装 scene 读写层，增加测试 |
| 自动保存覆盖用户修改 | 数据丢失 | 增加备份、debounce、写入前校验 |
| 大图性能差 | UI 卡顿 | 增加元素阈值和摘要截断 |
| 公司安全限制更严格 | 无法启动本地服务 | 提供纯文件模式，只生成 `.excalidraw` |
| 依赖安装受限 | 无法首次运行 | 支持内部 registry 和离线包 |
| AI 生成 spec 不合法 | 渲染失败 | 加 schema 校验和清晰错误 |
| 误覆盖当前图 | 用户不信任 | 默认不覆盖，显式确认或自动备份 |

---

## 21. 备份与恢复

### 21.1 自动备份

每次覆盖 `current.excalidraw` 前，建议备份到：

```text
.excalidraw-workbench/backups/
```

命名规则：

```text
current-YYYYMMDD-HHMMSS.excalidraw
```

### 21.2 恢复

后续版本可以提供：

```bash
node scripts/list-backups.mjs
node scripts/restore-backup.mjs <backup-file>
```

---

## 22. 示例 Prompt

### 22.1 创建架构图

```text
Use /excalidraw-local to create an editable architecture diagram for:
- React frontend
- API Gateway
- Auth Service
- User Service
- PostgreSQL
- Redis
- Async Worker

Use left-to-right layout and save it to the local Excalidraw workbench.
```

### 22.2 创建流程图

```text
Use /excalidraw-local to draw a login flow:
User submits credentials, frontend validates form, API checks password, Auth Service issues token, frontend redirects to dashboard.
```

### 22.3 基于当前图继续修改

```text
Use /excalidraw-local. I manually edited the current diagram. Inspect the current scene, then add a Rate Limiter between Frontend and API Gateway without redrawing the whole diagram.
```

### 22.4 清空并重画

```text
Use /excalidraw-local. Clear the current scene and create a new top-to-bottom CI/CD pipeline diagram.
```

---

## 23. 开放问题

1. 公司内部是否允许在本机启动 `127.0.0.1` HTTP 服务？
2. 是否允许使用 npm 依赖安装？
3. 是否必须使用公司内部 npm registry？
4. 是否需要完全离线安装包？
5. 是否需要导出 SVG/PNG 作为 MVP 范围？
6. 是否需要支持 Windows PowerShell 脚本？
7. 是否需要支持 macOS/Linux/Windows 三平台？
8. 是否要把 `.excalidraw-workbench/` 加入 `.gitignore`？
9. 是否需要和公司文档平台集成？
10. 是否需要统一图形样式规范？
11. 是否要支持从 Mermaid 转 Excalidraw？
12. 是否要支持从已有 `.excalidraw` 文件导入为当前 scene？

---

## 24. 推荐 MVP 决策

建议 MVP 明确选择：

1. 只支持 macOS/Linux，Windows 放到后续版本。
2. 只监听 `127.0.0.1`。
3. 只支持 `.excalidraw` 文件，不做 PNG/SVG 导出。
4. 只支持基础节点和箭头。
5. 不支持多人协作。
6. 不使用 MCP。
7. 不默认预授权 shell。
8. 默认工作目录为当前项目下 `.excalidraw-workbench/`。
9. 所有覆盖操作前自动备份。
10. README 提供 10 分钟上手流程。

---

## 25. 附录：MVP 最小命令集

```bash
# 启动 UI
bash ~/.copilot/skills/excalidraw-local/scripts/start.sh

# 停止 UI
bash ~/.copilot/skills/excalidraw-local/scripts/stop.sh

# 查看状态
bash ~/.copilot/skills/excalidraw-local/scripts/status.sh

# 从 spec 渲染 scene
node ~/.copilot/skills/excalidraw-local/scripts/render-spec.mjs \
  .excalidraw-workbench/specs/example.spec.json \
  --out .excalidraw-workbench/current.excalidraw

# 总结当前 scene
node ~/.copilot/skills/excalidraw-local/scripts/summarize-scene.mjs \
  .excalidraw-workbench/current.excalidraw

# 清空当前 scene
bash ~/.copilot/skills/excalidraw-local/scripts/clear.sh
```

---

## 26. 附录：建议 `.gitignore`

```gitignore
.excalidraw-workbench/server.pid
.excalidraw-workbench/server.log
.excalidraw-workbench/backups/
.excalidraw-workbench/exports/
```

是否忽略 `current.excalidraw` 和 `specs/` 由团队决定：

```gitignore
# 如果不希望提交图形工作文件，可以打开：
# .excalidraw-workbench/current.excalidraw
# .excalidraw-workbench/specs/
```
