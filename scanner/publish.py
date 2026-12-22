"""Build the tree of the `deploy` branch (stdlib only).

    python scanner/publish.py --prev <old deploy tree> --out <dir>                          website change only
    python scanner/publish.py --prev <old deploy tree> --out <dir> --market tw --new <dir>  after a scan

    <out>/public/        site/ of this commit + data/      -> Cloudflare Pages serves this folder
    <out>/tracker/       tp_tracker.json, tp_tracker_tw.json (state of the track record)

A scan replaces only its own market's files; the other market and the trackers come from --prev.
Without --prev the first tree is made from seed/data.tar.gz.
"""
from __future__ import annotations

import argparse
import shutil
import tarfile
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CRYPTO = ("scan.json", "bars", "triangles.json", "tri_bars", "track_record.json")
TRACKER = {"crypto": "tp_tracker.json", "tw": "tp_tracker_tw.json"}


def replace(src: Path, dst: Path) -> None:
    if not src.exists():
        return  # this run did not produce it: keep the published one
    if dst.is_dir():
        shutil.rmtree(dst)
    dst.parent.mkdir(parents=True, exist_ok=True)
    if src.is_dir():
        shutil.copytree(src, dst)
    else:
        shutil.copy2(src, dst)


def build(site: Path, prev: Path, out: Path, market: str | None = None, new: Path | None = None) -> None:
    if not (prev / "public" / "data").is_dir() or not (prev / "tracker").is_dir():
        raise SystemExit(f"error: {prev} has no public/data + tracker; refusing to publish without the existing data")
    if out.exists():
        raise SystemExit(f"error: {out} already exists")
    shutil.copytree(site, out / "public", ignore=shutil.ignore_patterns("data", ".DS_Store"))
    shutil.copytree(prev / "public" / "data", out / "public" / "data")
    shutil.copytree(prev / "tracker", out / "tracker")
    if market is None:
        return
    if new is None:
        raise SystemExit("error: --market needs --new")
    src = new / "site" / "data" / ("tw" if market == "tw" else "")
    dst = out / "public" / "data" / ("tw" if market == "tw" else "")
    if not (src / "scan.json").is_file():
        raise SystemExit(f"error: no scan.json in {src}")
    for name in CRYPTO + (("rs_confirmed.xlsx",) if market == "tw" else ()):
        replace(src / name, dst / name)
    replace(new / TRACKER[market], out / "tracker" / TRACKER[market])


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("--prev", type=Path)
    p.add_argument("--out", type=Path, required=True)
    p.add_argument("--market", choices=sorted(TRACKER))
    p.add_argument("--new", type=Path)
    a = p.parse_args()
    with tempfile.TemporaryDirectory() as tmp:
        prev = a.prev
        if prev is None:
            prev = Path(tmp)
            with tarfile.open(ROOT / "seed" / "data.tar.gz") as tar:
                tar.extractall(prev, filter="data")
        build(ROOT / "site", prev, a.out, a.market, a.new)
    print(f"deploy tree ready: {sum(f.is_file() for f in a.out.rglob('*'))} files")


if __name__ == "__main__":
    main()
