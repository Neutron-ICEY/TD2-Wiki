# 公开仓协作

从最新的 main 建立分支，修改维护源并运行相关测试。生成文件随输入一同审阅。通过 Pull Request 说明改动与验证结果。公开源码可运行 `python -m tools.verify --public`，单独检查文档、相对链接及 JSON 分发范围使用 `python -m tools.public_docs`。

公开仓收录源代码、Wiki 页面与模板、生成所需的共享数据和可分发的测试输入。游戏原件、维护回执和未获分发许可的第三方材料由完整维护环境保存。按环境维护的文件由 Git 属性 `td2-manual` 标记。[授权范围](../RIGHTS.md) · [分发登记](publishing-contract.md#分发登记)

`publishing/registry.json` 和 `publishing/baseline.json` 是单向生成的公开副本。公开字段保留构建所需的登记关系和已确认的修订、文件版本与摘要。`change_reason` 和 `reviewed_by` 中的“已隐去”仅用于保持读取格式，不能作为审核凭据。涉及这两份文件的贡献应注明目标 ID 和业务字段，维护者核实后从维护源重新生成。同步工具会报告公开副本的独立修改并保留差异供审阅。

双仓比较默认覆盖协作仓已跟踪路径与同步检查点路径，按协作仓 Git 规则及分发登记排除非共享项。完整维护环境可用 `status --discover` 只读列出额外的 `review-new` 路径。新增文件须单独审查并显式选择，默认传输不会带上它们。检查点只记录已核对的共享状态，未纳入的候选仍可再次发现。

Git 合并不会触发 Wiki 发布。[部署](deployment.md)
