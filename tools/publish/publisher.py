"""Deployment boundary. The only implemented publisher is offline MANUAL."""

from pathlib import Path

from .batch import check_batch
from .bundle import read_json, verify_bundle


class ManualPublisher:
    def prepare(self, bundle: Path, root: Path | None = None, *, frontend=None, simulator=None) -> str:
        if root is None:
            root = Path(__file__).resolve().parents[2]
        content = verify_bundle(bundle, root=root)
        report = (bundle / "publish-report.md").read_text(encoding="utf-8")
        if frontend is not None or simulator is not None:
            registry = read_json(root / 'publishing/registry.json')
            unique, shared = check_batch(registry, content, frontend=frontend, simulator=simulator)
            report += f'\n同批次共 {unique} 个规范化目标，{shared} 个同名目标的正文摘要一致。\n'
        return report

    def publish(self, bundle: Path, approved_plan: Path) -> None:
        raise RuntimeError("MANUAL 模式仅导出审核包；请人工发布到 HuijiWiki。")
