"""publish.py: a scan replaces only its own market, and missing data is never published as empty."""
import pytest

import publish


def put(root, files):
    for name, text in files.items():
        f = root / name
        f.parent.mkdir(parents=True, exist_ok=True)
        f.write_text(text, encoding="utf-8")


@pytest.fixture
def trees(tmp_path):
    put(tmp_path / "site", {"index.html": "new site", "data/scan.json": "local copy"})
    put(tmp_path / "prev", {"public/index.html": "old site", "public/removed.html": "x",
                            "public/data/scan.json": "c1", "public/data/bars/old.json": "c1",
                            "public/data/track_record.json": "c1", "public/data/tw/scan.json": "t1",
                            "public/data/tw/bars/old.json": "t1", "tracker/tp_tracker.json": "c1",
                            "tracker/tp_tracker_tw.json": "t1"})
    return tmp_path


def tree(root):
    return {str(f.relative_to(root)): f.read_text(encoding="utf-8") for f in root.rglob("*") if f.is_file()}


def test_site_only_keeps_data(trees):
    publish.build(trees / "site", trees / "prev", trees / "out")
    got = tree(trees / "out")
    assert got["public/index.html"] == "new site" and "public/removed.html" not in got
    assert got["public/data/scan.json"] == "c1" and got["public/data/tw/scan.json"] == "t1"


def test_crypto_scan_keeps_tw(trees):
    put(trees / "new", {"site/data/scan.json": "c2", "site/data/bars/new.json": "c2", "tp_tracker.json": "c2"})
    publish.build(trees / "site", trees / "prev", trees / "out", "crypto", trees / "new")
    got = tree(trees / "out")
    assert got["public/data/scan.json"] == "c2" and "public/data/bars/old.json" not in got
    assert got["public/data/track_record.json"] == "c1"  # not produced by this run: kept
    assert got["public/data/tw/bars/old.json"] == "t1" and got["tracker/tp_tracker_tw.json"] == "t1"
    assert got["tracker/tp_tracker.json"] == "c2"


def test_tw_scan_keeps_crypto(trees):
    put(trees / "new", {"site/data/tw/scan.json": "t2", "site/data/tw/bars/new.json": "t2", "tp_tracker_tw.json": "t2"})
    publish.build(trees / "site", trees / "prev", trees / "out", "tw", trees / "new")
    got = tree(trees / "out")
    assert got["public/data/tw/scan.json"] == "t2" and "public/data/tw/bars/old.json" not in got
    assert got["public/data/bars/old.json"] == "c1" and got["tracker/tp_tracker.json"] == "c1"


def test_refuses_without_existing_data_or_scan(trees):
    with pytest.raises(SystemExit):
        publish.build(trees / "site", trees / "nowhere", trees / "out")
    with pytest.raises(SystemExit):
        publish.build(trees / "site", trees / "prev", trees / "out2", "tw", trees / "new")
