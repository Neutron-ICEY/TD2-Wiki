# 公开仓协作

从最新的 main 建立分支，修改维护源并运行相关测试。生成文件随输入一同审阅。通过 Pull Request 说明改动与验证结果。公开源码可运行 `python -m tools.verify --public`，单独检查文档使用 `python -m tools.public_docs`。

公开仓收录源代码、Wiki 页面与模板、生成所需的共享数据和可分发的测试输入。游戏原件、维护回执和未获分发许可的第三方材料由完整维护环境保存。按环境维护的文件由 Git 属性 `td2-manual` 标记。[授权范围](../RIGHTS.md) · [分发登记](publishing-contract.md#分发登记)

Git 合并不会触发 Wiki 发布。[部署](deployment.md)
