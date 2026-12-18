"""Prepare or verify an Inkfold local stage handoff, never upload to a store."""
from __future__ import annotations

import argparse
from hashlib import sha256
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import stat
from urllib.parse import urlsplit
from zipfile import BadZipFile, ZIP_DEFLATED, ZipFile, ZipInfo

from inkfold_ui_contract import ASSERTION, BROWSER_CHANNEL, MOUNT, RUN_COUNT, scenario_fields


FILES_LIMIT = 20 * 1024 * 1024  # deliberately narrower than marketplace limits
REPORT_LIMIT = 2 * 1024 * 1024
ENTRY_FILES = {"index.html", "favicon.svg"}
ASSET_NAME = re.compile(r"assets/[a-zA-Z0-9_-]+\.(css|js)")
BROWSER_VERSION = re.compile(r"(?:[0-9]{1,6}\.){3}[0-9]{1,6}")
ZIP_NAME, RECEIPT_NAME, PROOF_NAME = "inkfold-web-stage.zip", "release-receipt.json", "browser-report.json"
CHANNELS = {
    "site": {
        "state": "local-stage",
        "blocking": ["https-origin", "host-cache-and-compression", "physical-device", "owner-approved-publication"],
        "evidence": "web-stage archive and isolated Edge root/nested test",
    },
    "yandex-games": {
        "state": "blocked",
        "blocking": ["sdk-init", "loading-ready", "sdk-locale", "portal-runtime", "listing-materials", "owner-approval"],
        "evidence": "only archive root index, ASCII paths and size checked",
        "source": "https://yandex.ru/dev/games/doc/ru/concepts/requirements",
    },
    "vk-games": {
        "state": "blocked",
        "blocking": ["app-registration-and-https-origin", "bridge-where-required", "vk-web-and-mobile", "listing-materials", "owner-approval"],
        "evidence": "no VK runtime or app registration tested",
        "source": "https://github.com/VKCOM/vk-bridge",
    },
    "ok-via-vk": {
        "state": "blocked",
        "blocking": ["ok-channel-configuration", "ok-web-and-mobile", "progress-isolation", "ok-listing-materials", "owner-approval"],
        "evidence": "no OK runtime tested; VK acceptance cannot satisfy it",
        "source": "https://apiok.ru/apps/users",
    },
    "rustore": {
        "state": "blocked",
        "blocking": ["standalone-android-build", "owner-signed-apk-or-aab", "physical-device-offline-back-resume-update", "listing-and-data-disclosure", "owner-approval"],
        "evidence": "web assets only; not an Android package",
        "source": "https://www.rustore.ru/help/developers/publishing-and-verifying-apps/requirement-apps",
    },
}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def digest(raw):
    return sha256(raw).hexdigest()


def checked_object(path, kind):
    info = path.lstat()
    symbolic = stat.S_ISLNK(info.st_mode) or bool(getattr(info, "st_file_attributes", 0) & 0x400)
    require(not symbolic and kind(info.st_mode), f"not a normal local path: {path.name}")
    return info


def read_limited(path, limit):
    info = checked_object(path, stat.S_ISREG)
    require(info.st_size <= limit, f"file exceeds local size limit: {path.name}")
    with path.open("rb") as stream:
        raw = stream.read(limit+1)
    require(len(raw) <= limit, f"reading exceeded local size limit: {path.name}")
    return raw


def normal_files(dist):
    checked_object(dist, stat.S_ISDIR)
    snapshot = {}
    remaining = FILES_LIMIT

    def read(name, path):
        nonlocal remaining
        snapshot[name] = read_limited(path, remaining)
        remaining -= len(snapshot[name])

    for path in sorted(dist.iterdir()):
        if path.name in ENTRY_FILES:
            read(path.name, path)
        elif path.name == "assets":
            checked_object(path, stat.S_ISDIR)
            for asset in sorted(path.iterdir()):
                name = "assets/" + asset.name
                require(ASSET_NAME.fullmatch(name), f"unexpected asset: {name}")
                read(name, asset)
        else:
            raise ValueError(f"unexpected root entry: {path.name}")
    return snapshot


class StartupLinks(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = []

    def handle_starttag(self, tag, attrs):
        props = dict(attrs)
        if tag == "base":
            raise ValueError("base URL changes nested-path semantics")
        if tag == "script":
            require(props.get("src"), "inline script not part of the stage profile")
            self.links.append(("script", props["src"]))
        if tag == "link" and set((props.get("rel") or "").lower().split()) & {"icon", "stylesheet", "modulepreload"}:
            require(props.get("href"), "entry resource URL missing")
            self.links.append(("link", props["href"]))


def check_files(snapshot):
    require(ENTRY_FILES <= snapshot.keys(), "root entry files are incomplete")
    require(all(name in ENTRY_FILES or ASSET_NAME.fullmatch(name) for name in snapshot), "unexpected web asset name")
    require(len({k.casefold() for k in snapshot}) == len(snapshot), "case-insensitive file collision")
    require(0 < sum(map(len, snapshot.values())) <= FILES_LIMIT and all(snapshot.values()), "invalid web package size")
    html = StartupLinks()
    html.feed(snapshot["index.html"].decode("utf-8"))
    html.close()
    require(any(kind == "script" for kind, _ in html.links), "entry has no JavaScript")
    for kind, link in html.links:
        url = urlsplit(link)
        require(
            not (url.scheme or url.netloc or url.query or url.fragment) and link.startswith("./"),
            "all startup links must be relative ./ paths without extra URL parts",
        )
        name = link[2:]
        require(name in snapshot, "startup resource absent from ZIP")
        if kind == "script":
            require(name.startswith("assets/") and name.endswith(".js"), "startup script is not a JS asset")


def file_hashes(snapshot):
    return {name: digest(raw) for name, raw in sorted(snapshot.items())}


def check_browser(report, snapshot):
    require(isinstance(report, dict), "invalid browser report")
    version = report.get("browser")
    require(report.get("browser_channel") == BROWSER_CHANNEL and isinstance(version, str) and
            BROWSER_VERSION.fullmatch(version), "missing or invalid Edge browser identity")
    require(report.get("assertion") == ASSERTION, "browser assertion missing or unsupported")
    wanted = file_hashes(snapshot)
    require(report.get("distribution_sha256") == wanted and report.get("index_sha256") == wanted["index.html"],
            "browser report does not match every archive file")
    totals = report.get("totals")
    require(totals == {"pass": RUN_COUNT} and type(totals["pass"]) is int,
            f"{RUN_COUNT} successful browser scenarios required")
    results = report.get("results")
    require(isinstance(results, list) and len(results) == RUN_COUNT, "invalid browser scenario count")
    for i, result in enumerate(results, 1):
        expected = {**scenario_fields(i), "result": "pass"}
        require(result == expected and type(result["pass"]) is int and
                all(type(v) is int for v in result["viewport"]), f"missing actual matrix result at scenario {i}")
    expected_mounts = [
        {"mount": "/", "verified_files": len(snapshot), "root_paths_404": []},
        {"mount": MOUNT, "verified_files": len(snapshot), "root_paths_404": ["/"+n for n in wanted]+["/"]},
    ]
    require(report.get("mount_checks") == expected_mounts, "strict mount evidence missing")


def make_zip(path, snapshot):
    with ZipFile(path, "x", compression=ZIP_DEFLATED, compresslevel=9) as archive:
        for name, raw in sorted(snapshot.items()):
            entry = ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            archive.writestr(entry, raw, compress_type=ZIP_DEFLATED, compresslevel=9)


def read_zip(raw):
    from io import BytesIO
    with ZipFile(BytesIO(raw)) as archive:
        entries = archive.infolist()
        require(len(entries) <= 100, "too many web archive entries")
        require(sum(info.file_size for info in entries) <= FILES_LIMIT, "inflated archive exceeds local limit")
        result = {}
        for info in entries:
            name = info.filename
            mode = info.external_attr >> 16
            require(not info.is_dir() and not stat.S_ISLNK(mode) and
                    (name in ENTRY_FILES or ASSET_NAME.fullmatch(name)), "unsupported web archive entry")
            require(name not in result, "duplicate web archive entry")
            result[name] = archive.read(info)
    check_files(result)
    return result


def receipt(snapshot, zip_raw, report_raw):
    return {
        "schema": 1,
        "project": "inkfold-atlas",
        "scope": "local-stage-only",
        "web_archive": {"name": ZIP_NAME, "bytes": len(zip_raw), "sha256": digest(zip_raw)},
        "web_files": [{"path": name, "bytes": len(snapshot[name]), "sha256": sha}
                      for name, sha in file_hashes(snapshot).items()],
        "browser_report": {"name": PROOF_NAME, "sha256": digest(report_raw)},
        "channels": CHANNELS,
    }


def make(dist, proof, out):
    require(not out.resolve().is_relative_to(dist.resolve()), "write handoff outside distribution")
    snapshot = normal_files(dist)
    check_files(snapshot)
    report_raw = read_limited(proof, REPORT_LIMIT)
    check_browser(json.loads(report_raw), snapshot)
    out.mkdir(exist_ok=False)
    make_zip(out / ZIP_NAME, snapshot)
    zip_raw = read_limited(out / ZIP_NAME, FILES_LIMIT)
    require(read_zip(zip_raw) == snapshot, "written ZIP changed")
    (out / PROOF_NAME).write_bytes(report_raw)
    record = receipt(snapshot, zip_raw, report_raw)
    (out / RECEIPT_NAME).write_bytes((json.dumps(record, indent=2)+"\n").encode("utf-8"))
    return record


def verify(out):
    checked_object(out, stat.S_ISDIR)
    require({p.name for p in out.iterdir()} == {ZIP_NAME, PROOF_NAME, RECEIPT_NAME}, "unexpected handoff entries")
    zip_raw = read_limited(out / ZIP_NAME, FILES_LIMIT)
    report_raw = read_limited(out / PROOF_NAME, REPORT_LIMIT)
    snapshot = read_zip(zip_raw)
    check_browser(json.loads(report_raw), snapshot)
    record = receipt(snapshot, zip_raw, report_raw)
    require(json.loads(read_limited(out / RECEIPT_NAME, REPORT_LIMIT)) == record, "release receipt mismatch")
    return record


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    subs = parser.add_subparsers(dest="action", required=True)
    pack = subs.add_parser("make")
    pack.add_argument("--dist", type=Path, required=True)
    pack.add_argument("--browser-report", type=Path, required=True)
    pack.add_argument("--out", type=Path, required=True)
    check = subs.add_parser("verify")
    check.add_argument("--kit", type=Path, required=True)
    args = parser.parse_args()
    try:
        record = make(args.dist, args.browser_report, args.out) if args.action == "make" else verify(args.kit)
    except (OSError, ValueError, RuntimeError, BadZipFile) as exc:
        parser.exit(1, f"Local release kit rejected: {exc}\n")
    print(record["scope"], record["web_archive"]["sha256"])


if __name__ == "__main__":
    main()
