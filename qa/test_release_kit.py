"""Standard-library tests for packaging the standalone stage, with no store calls."""
from io import BytesIO
import json
from pathlib import Path
import runpy
import tempfile
import unittest
from zipfile import ZipFile

from inkfold_ui_contract import ASSERTION, BROWSER_CHANNEL, MOUNT, RUN_COUNT, scenario_fields

KIT = runpy.run_path(str(Path(__file__).with_name("release-kit.py")))
ZIP = KIT["ZIP_NAME"]
REPORT = KIT["PROOF_NAME"]
RECEIPT = KIT["RECEIPT_NAME"]
HTML = b'<link rel="icon" href="./favicon.svg"><link rel="stylesheet" href="./assets/game.css"><script src="./assets/game.js"></script>'
ART = {"index.html": HTML, "favicon.svg": b'<svg/>', "assets/game.css": b'html{color:black}', "assets/game.js": b'"use strict";'}
SHA = KIT["file_hashes"](ART)


def matrix():
    mounts = [
        {"mount": "/", "verified_files": len(ART), "root_paths_404": []},
        {"mount": MOUNT, "verified_files": len(ART), "root_paths_404": ["/"+p for p in SHA]+["/"]},
    ]
    runs = [{**scenario_fields(number), "result": "pass"} for number in range(1, RUN_COUNT+1)]
    return {"index_sha256": SHA["index.html"], "distribution_sha256": SHA, "totals": {"pass": RUN_COUNT},
            "browser": "159.0.4402.55", "browser_channel": BROWSER_CHANNEL, "assertion": ASSERTION,
            "results": runs, "mount_checks": mounts}


class ReleaseKitTests(unittest.TestCase):
    def setUp(self):
        self.storage = tempfile.TemporaryDirectory()
        self.addCleanup(self.storage.cleanup)
        self.root = Path(self.storage.name)
        self.dist = self.root / "dist"
        self.dist.mkdir()
        (self.dist / "assets").mkdir()
        for file, value in ART.items():
            (self.dist / file).write_bytes(value)
        self.proof = self.root / "proof.json"
        self.out = self.root / "out"
        self.set_report(matrix())

    def set_report(self, data):
        self.proof.write_text(json.dumps(data), encoding="utf-8")

    def stage(self):
        return KIT["make"](self.dist, self.proof, self.out)

    def test_exact_clean_archive_and_verification(self):
        receipt = self.stage()
        self.assertEqual(KIT["verify"](self.out), receipt)
        self.assertEqual(receipt["scope"], "local-stage-only")
        self.assertEqual(receipt["channels"]["site"]["state"], "local-stage")
        for platform in ("yandex-games", "vk-games", "ok-via-vk", "rustore"):
            self.assertEqual(receipt["channels"][platform]["state"], "blocked")
            self.assertTrue(receipt["channels"][platform]["blocking"])
        with ZipFile(self.out / ZIP) as z:
            self.assertEqual({k: z.read(k) for k in z.namelist()}, ART)

    def test_package_and_receipt_are_reproducible(self):
        self.stage()
        clone = self.root / "another"
        KIT["make"](self.dist, self.proof, clone)
        for name in (ZIP, RECEIPT, REPORT):
            self.assertEqual((clone / name).read_bytes(), (self.out / name).read_bytes())

    def test_same_index_changed_js_is_stale(self):
        (self.dist / "assets/game.js").write_bytes(b'console.log("changed")')
        with self.assertRaisesRegex(ValueError, "every archive file"):
            self.stage()
        self.assertFalse(self.out.exists())

    def test_partial_matrix_is_rejected(self):
        result = matrix()
        result["results"] = result["results"][:49]
        self.set_report(result)
        with self.assertRaisesRegex(ValueError, "scenario count"):
            self.stage()

    def test_duplicate_result_does_not_count_twice(self):
        result = matrix()
        result["results"][1] = result["results"][0]
        self.set_report(result)
        with self.assertRaisesRegex(ValueError, "scenario 2"):
            self.stage()

    def test_missing_browser_version_or_channel_is_rejected(self):
        for field in ("browser", "browser_channel"):
            with self.subTest(field=field):
                result = matrix()
                del result[field]
                self.set_report(result)
                with self.assertRaisesRegex(ValueError, "Edge browser identity"):
                    self.stage()
                self.assertFalse(self.out.exists())

    def test_malformed_browser_version_is_rejected(self):
        for invalid in ("", "Edge 159", "159.0.4402.55-extra", "159.0", 159, None):
            with self.subTest(invalid=invalid):
                result = matrix()
                result["browser"] = invalid
                self.set_report(result)
                with self.assertRaisesRegex(ValueError, "Edge browser identity"):
                    self.stage()

    def test_other_browser_channel_is_rejected(self):
        result = matrix()
        result["browser_channel"] = "chromium"
        self.set_report(result)
        with self.assertRaisesRegex(ValueError, "Edge browser identity"):
            self.stage()

    def test_missing_or_wrong_assertion_is_rejected(self):
        for invalid in (None, "unit test fixture", True):
            with self.subTest(invalid=invalid):
                result = matrix()
                if invalid is None:
                    del result["assertion"]
                else:
                    result["assertion"] = invalid
                self.set_report(result)
                with self.assertRaisesRegex(ValueError, "browser assertion"):
                    self.stage()
                self.assertFalse(self.out.exists())

    def test_wrong_missing_or_swapped_journey_is_rejected(self):
        for mutation in ("unknown", "missing", "other-valid-journey"):
            with self.subTest(mutation=mutation):
                result = matrix()
                if mutation == "missing":
                    del result["results"][7]["journey"]
                else:
                    result["results"][7]["journey"] = (
                        result["results"][8]["journey"] if mutation=="other-valid-journey" else "placeholder"
                    )
                self.set_report(result)
                with self.assertRaisesRegex(ValueError, "scenario 8"):
                    self.stage()
                self.assertFalse(self.out.exists())

    def test_metadata_contract_anchors(self):
        expected = (
            (1, "keyboard shortcuts", [320, 700], "/"),
            (12, "paired print comparison", [390, 844], "/"),
            (27, "keyboard recipe / accepted print", [768, 1024], "/"),
            (37, "keyboard recipe / accepted print", [1024, 768], MOUNT),
            (50, "cancel unfinished switch", [1440, 900], MOUNT),
        )
        for n, journey, viewport, route in expected:
            self.assertEqual(scenario_fields(n), {"pass": n, "journey": journey, "viewport": viewport, "route": route})

    def test_permissive_nested_origin_is_rejected(self):
        result = matrix()
        result["mount_checks"][1]["root_paths_404"] = []
        self.set_report(result)
        with self.assertRaisesRegex(ValueError, "strict mount evidence"):
            self.stage()

    def test_root_absolute_script_is_rejected_before_proof(self):
        (self.dist / "index.html").write_bytes(HTML.replace(b"./assets/game.js", b"/assets/game.js"))
        with self.assertRaisesRegex(ValueError, "relative"):
            self.stage()

    def test_external_startup_url_is_rejected(self):
        (self.dist / "index.html").write_bytes(HTML.replace(b"./assets/game.js", b"https://example.invalid/game.js"))
        with self.assertRaisesRegex(ValueError, "relative"):
            self.stage()

    def test_unknown_asset_including_sourcemap_cannot_ship(self):
        (self.dist / "assets/game.js.map").write_bytes(b'{}')
        with self.assertRaisesRegex(ValueError, "unexpected asset"):
            self.stage()

    def test_unrelated_file_cannot_enter_handoff(self):
        (self.dist / "draft.txt").write_bytes(b'irrelevant')
        with self.assertRaisesRegex(ValueError, "unexpected root entry"):
            self.stage()

    def test_nested_out_directory_is_not_created(self):
        with self.assertRaisesRegex(ValueError, "outside distribution"):
            KIT["make"](self.dist, self.proof, self.dist/"out")
        self.assertFalse((self.dist/"out").exists())

    def test_existing_handoff_is_not_replaced(self):
        self.stage()
        original = (self.out / ZIP).read_bytes()
        with self.assertRaises(FileExistsError):
            self.stage()
        self.assertEqual((self.out / ZIP).read_bytes(), original)

    def test_tampered_status_is_rejected(self):
        self.stage()
        path = self.out / RECEIPT
        info = json.loads(path.read_bytes())
        info["channels"]["rustore"]["state"] = "published"
        path.write_text(json.dumps(info), encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "receipt mismatch"):
            KIT["verify"](self.out)

    def test_zip_with_extra_file_is_rejected_without_extracting(self):
        raw = BytesIO()
        with ZipFile(raw, "w") as z:
            for name, content in ART.items():
                z.writestr(name, content)
            z.writestr("README.txt", "do not ship")
        with self.assertRaisesRegex(ValueError, "unsupported web archive entry"):
            KIT["read_zip"](raw.getvalue())


if __name__ == "__main__":
    unittest.main()
