# 第三方署名

| 来源 | 在本工程中的使用 | 权利与出处 |
| --- | --- | --- |
| Ubisoft、Massive Entertainment 及相应权利人，《Tom Clancy’s The Division 2》 | 装备名称、游戏说明、本地化原文、原生标识与图像。 | 原游戏、素材及商标权利属于原权利人。图档版本与来源按维护回执和原始上传修订核对。[游戏官网](https://www.ubisoft.com/en-us/game/the-division/the-division-2) |
| Ubisoft、Massive Entertainment 及相应权利人，《Tom Clancy’s The Division 2》README 配图 | `docs/readme-assets/` 中的页头、按钮与章节图标（共 14 张 PNG）取自游戏加载界面的凤凰图标及游戏 UI / 天赋图标，经着色与扁平按钮排版，用于非商业社区项目展示；系统架构图（`architecture-*.png`）为项目原创绘制，不含游戏原素材。 | 原素材权利归 Ubisoft 及相应权利人，不随项目的 MIT、CC BY-SA 3.0 或 CC BY 4.0 许可再授权。 |
| DTZxPorter，Hunter | 本地维护调用 Hunter 2.2.9 导出《全境封锁2》的原生图片、材质和原始文件，供图标导入、游戏定义核对及版本更新使用。 | 工具由 DTZxPorter 开发并提供，游戏原件权利归各自权利人。[作者工具页](https://dtzxporter.com/tools/hunter) · [本地导出流程](docs/hunter-cli.md) |
| 灰机 Wiki 编辑者、文件作者与站点服务 | Wiki 内容按原标题及贡献历史署名。站点样式引用灰机托管的 Sansation 字体，作者为 Bernd Montag。 | [站点权利说明](RIGHTS.md) |
| Unicode, Inc.，Unicode Character Database | `tools/title-casefold.json` 记录 Unicode 大小写折叠与普通小写转换不同的映射，用于校验 Wiki 标题。 | 原始映射标注 © 2022 Unicode, Inc.。保留 Unicode 数据许可和声明。[Unicode 15.0 CaseFolding](https://www.unicode.org/Public/15.0.0/ucd/CaseFolding.txt) · [Unicode 许可全文](LICENSES/Unicode-3.0.txt) |
| Babel 贡献者与 Facebook，`@babel/helpers` | Editor 的 Runtime 与 Entry 内嵌构建时加入的辅助代码，产物附带完整 MIT 许可与 regenerator 署名。 | [Node 锁文件](ui/editor/tooling/package-lock.json) · [Babel Helpers 许可](https://github.com/babel/babel/blob/main/packages/babel-helpers/LICENSE) |
| Babel 构建工具、Lua 测试运行时 Lupa、Pillow | 开发和测试依赖。 | [Node 锁文件](ui/editor/tooling/package-lock.json) · [Lua 测试依赖](tests/requirements-lua.txt) · [Python 测试依赖](tests/requirements.txt) |

## 已公开版本的来源署名

- `div2hub/game-data` 贡献者。旧版以该项目的品牌表和属性分类建立映射，曾筛选条目并关联中文名称和稳定 ID。其汇编采用 CC BY 4.0。[固定版本及许可](https://github.com/div2hub/game-data/tree/60b7f02839eeb1c24099bf010c1e92219cf6ad2b#license)
- Division2BuildTool 作者。旧版装备映射使用过武器词条参考值，旧版部分图档使用过应用提取图片。[作者说明](https://github.com/Division2BuildTool/division2buildtool.github.io)

当前维护版的对应数据与图标依据游戏原生资源独立重建。两张旧自制图的原字节留作内部证据。
