# WindWorkflow V4 客户电脑安装与升级 SOP

适用对象：远程交付人员在客户空白 Windows 电脑上安装、配置或升级 WindWorkflow V4。

系统形态：本地 Windows 服务 + 浏览器控制台，默认地址为 `http://127.0.0.1:8773`。生成结果会输出到桌面 `风能公众号文章` 文件夹，同时保存在项目 `exports` 目录中。

重要原则：

- 交付包不能包含真实模型密钥或搜索密钥。真实 Key 必须在客户电脑现场配置。
- 首次安装可以创建新数据；升级必须保留客户已有数据、配置、日志和历史输出。
- 升级时不得覆盖 `data`、`exports`、`logs`，尤其不得覆盖 `data\config.json` 和 `data\wind-v3.sqlite`。
- 所有命令默认在 Windows PowerShell 中执行；如使用 CMD，命令内容相同。

## 1. 首次安装前准备

1. 确认客户电脑可以访问：
   - Node.js 官网下载页：`https://nodejs.org/en/download`
   - 模型服务地址，例如 DeepSeek 兼容接口
   - Tavily 或客户指定的搜索服务
2. 准备交付包：
   - 项目完整目录。
   - 如已构建前端，应包含 `app\web\index.html` 和 `app\web\assets`。
   - 不包含真实 `data\config.json` 密钥。
   - 不包含客户旧电脑的 `data`、`exports`、`logs`，除非这是经过客户确认的数据迁移包。
3. 确认目标安装目录：

   ```powershell
   D:\WindWorkflowV4
   ```

## 2. 安装 Node.js 24 LTS

1. 打开 `https://nodejs.org/en/download`。
2. 选择 Windows Installer，版本选择 `24 LTS`。
3. 按默认选项安装，勾选“Add to PATH”或保持默认 PATH 配置。
4. 安装完成后，关闭并重新打开 PowerShell。
5. 验证 Node 和 npm：

   ```powershell
   node -v
   npm -v
   ```

6. 验证结果：
   - `node -v` 应显示 `v24.x.x`。
   - `npm -v` 能正常输出版本号。
   - 如果显示旧版本，先卸载旧 Node.js，或修正系统 PATH 后重新打开 PowerShell。

## 3. 复制项目到固定目录

1. 在 C 盘创建目录：

   ```powershell
   mkdir D:\WindWorkflowV4
   ```

2. 将交付包解压或复制到：

   ```powershell
   D:\WindWorkflowV4
   ```

3. 确认以下文件存在：

   ```powershell
   Test-Path D:\WindWorkflowV4\package.json
   Test-Path D:\WindWorkflowV4\src\server.js
   Test-Path D:\WindWorkflowV4\start.bat
   Test-Path D:\WindWorkflowV4\备份数据库.bat
   ```

4. 进入项目目录：

   ```powershell
   cd D:\WindWorkflowV4
   ```

## 4. 安装依赖和构建前端

1. 在项目根目录安装后端依赖：

   ```powershell
   cd D:\WindWorkflowV4
   npm.cmd install
   ```

2. 判断是否需要构建前端：

   ```powershell
   Test-Path D:\WindWorkflowV4\app\web\index.html
   ```

3. 如果返回 `True`，说明交付包已包含构建好的前端，可以跳过构建。
4. 如果返回 `False`，进入前端目录安装并构建：

   ```powershell
   cd D:\WindWorkflowV4\app\frontend
   npm.cmd install
   npm.cmd run build
   cd D:\WindWorkflowV4
   ```

5. 构建完成后再次确认：

   ```powershell
   Test-Path D:\WindWorkflowV4\app\web\index.html
   ```

## 5. 首次启动服务

1. 双击项目根目录：

   ```text
   D:\WindWorkflowV4\start.bat
   ```

2. 正常启动时，命令窗口会显示类似信息：

   ```text
   WindWorkflow V4 后端已启动
   地址: http://127.0.0.1:8773
   关闭此窗口即停止服务
   ```

3. 不要关闭这个命令窗口。关闭窗口会停止本地服务。
4. 打开浏览器访问：

   ```text
   http://127.0.0.1:8773
   ```

5. 也可以在 PowerShell 中检查服务状态：

   ```powershell
   cd D:\WindWorkflowV4
   node src/server.js --check
   ```

6. 浏览器健康检查地址：

   ```text
   http://127.0.0.1:8773/api/health
   ```

## 6. 首次配置

1. 在浏览器进入 `http://127.0.0.1:8773`。
2. 打开“系统配置”页面。
3. 设置基础信息：
   - 组织名称：按客户实际组织填写。
   - 公众号名称：按客户实际公众号填写。
   - 输出目录：建议填写：

     ```text
     C:\Users\客户用户名\Desktop\风能公众号文章
     ```

     如果不确定客户用户名，先在 PowerShell 中执行下面命令查看实际路径，再把完整路径填入页面：

     ```powershell
     "$env:USERPROFILE\Desktop\风能公众号文章"
     ```

4. 设置模型连接：
   - API Base：例如 `https://api.deepseek.com/v1`。
   - 模型名：例如 `deepseek-v4-pro`，或客户实际采购的兼容模型名。
   - API Key：现场输入客户提供的真实模型 Key。
   - Temperature：建议保留默认值 `0.2`。
5. 点击“保存配置”。
6. 点击“测试模型连接”。
7. 设置搜索密钥：
   - 在“系统配置”页面填写搜索服务 Key，例如 Tavily API Key，并确认搜索补强处于启用状态。
   - 如果当前交付页面暂未显示搜索密钥输入框，由交付人员在客户本机配置 `D:\WindWorkflowV4\data\config.json` 的 `research.tavilyApiKey`，不要把含真实 Key 的配置文件带回或放入交付包。
8. 回到“总览”或“系统状态”页面，确认：
   - 本地服务为正常。
   - 端口为 `8773`。
   - 数据库路径为 `D:\WindWorkflowV4\data\wind-v3.sqlite`。
   - 输出目录为桌面 `风能公众号文章` 文件夹或客户指定目录。

## 7. 首次生成 HTML 验收

1. 打开“行业周报”或客户指定栏目。
2. 执行一次公开信息采集。
3. 选择 3 到 5 条可用素材。
4. 进入“模板选择”，选择本次公众号 HTML 模板。
5. 进入“周报成稿”，点击“生成文章骨架”，逐段生成或编辑正文。
6. 生成 HTML。
7. 打开“成稿文件”页面，确认可以查看预览、公众号源码、素材来源和质检结果。
8. 打开桌面输出目录：

   ```text
   C:\Users\客户用户名\Desktop\风能公众号文章
   ```

9. 验收标准：
   - 目录中出现新的 `.html` 文件。
   - 文件可用浏览器打开。
   - 页面内容不是空白。
   - 文章来源和人工审核提示可以在系统中查看。

## 8. 升级前检查

升级必须先确认当前安装目录和客户数据位置：

```powershell
cd D:\WindWorkflowV4
Test-Path .\data\config.json
Test-Path .\data\wind-v3.sqlite
Test-Path .\exports
Test-Path .\logs
```

升级前必须告知客户：

- 升级会替换程序文件。
- 升级不会覆盖客户配置、数据库、历史成稿和日志。
- 升级前会先做数据库备份。
- 如客户电脑中有正在编辑的公众号文章，先保存或完成操作。

## 9. 升级流程

### 9.1 关闭服务

1. 找到正在运行的 WindWorkflow V4 命令窗口。
2. 按 `Ctrl + C`，或直接关闭窗口。
3. 确认端口已释放：

   ```powershell
   netstat -ano | findstr :8773
   ```

4. 如果仍有进程占用，记录 PID 后确认是旧服务，再结束进程：

   ```powershell
   taskkill /PID 进程号 /F
   ```

### 9.2 备份数据库

优先使用项目内置备份脚本：

```powershell
cd D:\WindWorkflowV4
npm.cmd run backup-db
```

也可以双击：

```text
D:\WindWorkflowV4\备份数据库.bat
```

备份成功后，确认 `data\backups` 中出现新的 `.sqlite` 文件：

```powershell
Get-ChildItem D:\WindWorkflowV4\data\backups | Sort-Object LastWriteTime -Descending | Select-Object -First 5
```

建议额外复制一份完整客户数据到桌面临时备份目录：

```powershell
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$backup = "$env:USERPROFILE\Desktop\WindWorkflowV4-backup-$stamp"
mkdir $backup
robocopy D:\WindWorkflowV4\data "$backup\data" /E
robocopy D:\WindWorkflowV4\exports "$backup\exports" /E
robocopy D:\WindWorkflowV4\logs "$backup\logs" /E
```

### 9.3 解压新版交付包

1. 将新版交付包解压到临时目录，例如：

   ```text
   D:\WindWorkflowV4-new
   ```

2. 确认新版目录内有：

   ```powershell
   Test-Path D:\WindWorkflowV4-new\package.json
   Test-Path D:\WindWorkflowV4-new\src\server.js
   Test-Path D:\WindWorkflowV4-new\start.bat
   ```

3. 确认新版交付包没有真实密钥：
   - 不应包含带真实 Key 的 `data\config.json`。
   - 如包内有 `data\config.json`，打开检查模型 Key 和搜索 Key 必须为空。

### 9.4 覆盖程序文件

推荐使用 `robocopy` 覆盖程序文件，同时排除客户数据目录：

```powershell
robocopy D:\WindWorkflowV4-new D:\WindWorkflowV4 /E /XD data exports logs node_modules app\frontend\node_modules
```

如果使用资源管理器手动复制，只复制新版程序文件，看到以下目录时选择跳过：

```text
data
exports
logs
node_modules
app\frontend\node_modules
```

必须保留，不得覆盖：

```text
D:\WindWorkflowV4\data
D:\WindWorkflowV4\data\config.json
D:\WindWorkflowV4\data\wind-v3.sqlite
D:\WindWorkflowV4\data\wind-v3.sqlite-wal
D:\WindWorkflowV4\data\wind-v3.sqlite-shm
D:\WindWorkflowV4\data\backups
D:\WindWorkflowV4\exports
D:\WindWorkflowV4\logs
```

可以覆盖：

```text
D:\WindWorkflowV4\src
D:\WindWorkflowV4\app\web
D:\WindWorkflowV4\app\frontend
D:\WindWorkflowV4\config
D:\WindWorkflowV4\docs
D:\WindWorkflowV4\package.json
D:\WindWorkflowV4\start.bat
D:\WindWorkflowV4\备份数据库.bat
D:\WindWorkflowV4\检查环境.bat
```

注意：不要使用会删除目标目录额外文件的镜像命令，例如 `robocopy /MIR`。升级现场只做覆盖，不做清空。

### 9.5 重新安装依赖和构建

```powershell
cd D:\WindWorkflowV4
npm.cmd install
```

如果新版包已经包含 `app\web\index.html`，可以跳过前端构建。

如果需要重新构建前端：

```powershell
cd D:\WindWorkflowV4\app\frontend
npm.cmd install
npm.cmd run build
cd D:\WindWorkflowV4
```

### 9.6 启动并验证升级

1. 双击：

   ```text
   D:\WindWorkflowV4\start.bat
   ```

2. 打开：

   ```text
   http://127.0.0.1:8773
   ```

3. 检查系统状态：

   ```text
   http://127.0.0.1:8773/api/health
   ```

4. 在页面中确认：
   - 历史文章仍在“成稿文件”。
   - 历史任务记录仍在。
   - 系统配置中的模型连接状态仍在。
   - 输出目录仍是客户原来的目录。
   - 新生成一篇测试 HTML 后，桌面输出目录中出现新文件。

5. 升级完成后，不要删除桌面备份。至少保留到客户确认新版本正常使用后。

## 10. 常见故障处理

### 10.1 端口 8773 被占用

现象：

- 启动窗口提示端口占用。
- 浏览器打开的是旧页面或打不开。

处理：

```powershell
netstat -ano | findstr :8773
tasklist /FI "PID eq 进程号"
taskkill /PID 进程号 /F
```

如果必须临时换端口：

```powershell
cd D:\WindWorkflowV4
$env:WIND_V3_PORT = "8873"
node src/server.js
```

然后浏览器访问：

```text
http://127.0.0.1:8873
```

### 10.2 Node 版本不对

现象：

- `node -v` 不是 `v24.x.x`。
- 启动时报 `node:sqlite` 相关错误。
- `npm.cmd install` 或启动脚本使用了旧 Node。

处理：

1. 卸载旧 Node.js。
2. 安装 Node.js `24 LTS`。
3. 关闭并重新打开 PowerShell。
4. 再次执行：

   ```powershell
   node -v
   npm -v
   ```

### 10.3 npm install 失败

现象：

- 下载依赖失败。
- 出现网络超时、证书错误或权限错误。

处理：

1. 确认网络和代理设置。
2. 确认 PowerShell 当前目录正确：

   ```powershell
   cd D:\WindWorkflowV4
   ```

3. 清理 npm 缓存后重试：

   ```powershell
   npm.cmd cache verify
   npm.cmd install
   ```

4. 如前端依赖失败，进入前端目录单独安装：

   ```powershell
   cd D:\WindWorkflowV4\app\frontend
   npm.cmd install
   npm.cmd run build
   ```

5. 如果客户网络禁止访问 npm registry，改用已提前安装好依赖并构建好的交付包。

### 10.4 启动窗口闪退

现象：

- 双击 `start.bat` 后窗口立即关闭。

处理：

1. 不要双击，改用 PowerShell 启动以看到错误：

   ```powershell
   cd D:\WindWorkflowV4
   node src/server.js
   ```

2. 先做检查：

   ```powershell
   node src/server.js --check
   ```

3. 常见原因：
   - Node 版本不是 24。
   - 项目没有完整复制。
   - `data` 目录没有写入权限。
   - 端口 `8773` 被占用。
   - 安全软件拦截 Node.js。

### 10.5 网页打不开

现象：

- 浏览器访问 `http://127.0.0.1:8773` 失败。

处理：

1. 确认 `start.bat` 窗口仍在运行。
2. 打开健康检查：

   ```text
   http://127.0.0.1:8773/api/health
   ```

3. 如果健康检查能打开，但页面不是控制台，确认前端是否已构建：

   ```powershell
   Test-Path D:\WindWorkflowV4\app\web\index.html
   ```

4. 如前端不存在，重新构建：

   ```powershell
   cd D:\WindWorkflowV4\app\frontend
   npm.cmd install
   npm.cmd run build
   cd D:\WindWorkflowV4
   ```

5. 如健康检查也打不开，回到“端口占用”和“启动窗口闪退”排查。

### 10.6 密钥未生效

现象：

- 模型测试失败。
- 页面提示未配置 API Key。
- 搜索补强提示 Tavily API Key 未配置。

处理：

1. 打开“系统配置”页面。
2. 重新输入模型 API Base、模型名和 API Key。
3. 点击“保存配置”。
4. 点击“测试模型连接”。
5. 注意：页面不会回显已保存的 Key。保存后输入框为空是正常现象。
6. 如果只是留空保存，系统会继续使用已保存 Key；要替换 Key，必须重新输入新 Key 并保存。
7. 搜索 Key 同理，必须在客户现场配置，不能从交付包带入真实 Key。

### 10.7 输出目录无权限

现象：

- 文章生成成功，但桌面目录没有 HTML。
- 日志或页面提示无法创建目录、无法写入文件。

处理：

1. 在系统配置中把输出目录改为当前用户桌面：

   ```text
   C:\Users\客户用户名\Desktop\风能公众号文章
   ```

2. 不要设置为：
   - `C:\`
   - `C:\Windows`
   - 项目源码目录 `D:\WindWorkflowV4`
   - 网络共享目录
   - 需要管理员权限的目录
3. 保存配置后重新生成一篇测试 HTML。

### 10.8 安全软件拦截

现象：

- Node.js 被阻止运行。
- `npm install` 被拦截。
- 本地端口访问被拦截。
- 生成 HTML 被隔离。

处理：

1. 向客户 IT 说明本系统只监听本机 `127.0.0.1`，默认端口 `8773`。
2. 将以下路径加入客户允许列表：

   ```text
   C:\Program Files\nodejs\node.exe
   D:\WindWorkflowV4
   C:\Users\客户用户名\Desktop\风能公众号文章
   ```

3. 允许 Node.js 访问外网模型接口和搜索接口。
4. 重新启动服务并生成测试 HTML。

## 11. 交付完成检查清单

交付人员离场前逐项确认：

- `node -v` 显示 `v24.x.x`。
- 项目目录为 `D:\WindWorkflowV4`。
- `start.bat` 可启动服务。
- 浏览器可打开 `http://127.0.0.1:8773`。
- `http://127.0.0.1:8773/api/health` 返回正常。
- 系统配置已保存客户现场填写的模型 Key。
- 搜索 Key 已按客户现场方式配置。
- 交付包和临时目录中没有真实 Key。
- 可生成一篇测试 HTML。
- 桌面 `风能公众号文章` 文件夹中有新生成的 `.html`。
- 升级场景下，历史“成稿文件”、任务记录、配置和输出目录仍在。
- 升级场景下，`data\backups` 中已有本次升级前数据库备份。

