import subprocess
import tempfile
import unittest
from pathlib import Path
from release_guard import verify_export, safe_path
from check_public_tree import public_issues


class GuardTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.repo = Path(self.tmp.name)
        self.git('init', '-q')
        self.git('config', 'user.name', 'Fixture')
        self.git('config', 'user.email', 'fixture@example.invalid')
        self.manifest = {'include': ['app.js'], 'exclude_private': ['private.md']}

    def tearDown(self):
        self.tmp.cleanup()

    def git(self, *args):
        subprocess.run(['git', '-C', str(self.repo), *args], check=True, capture_output=True)

    def commit(self, files):
        for name, data in files.items():
            p = self.repo / name
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_bytes(data)
        self.git('add', '.')
        self.git('commit', '-qm', 'fixture')

    def test_release_bytes_and_extra_assets(self):
        import io
        import runpy
        import tarfile
        verify = runpy.run_path(str(Path(__file__).with_name("verify-pages-release.py")))["verify"]
        original = {"public/legal.css": b"a { display: block }", "app.js": b"export default 1", "LICENSE": b"fixture license",
                    "public/third-party-licenses.txt": b"fixture notices"}
        original["public/_headers"] = b"Content-Security-Policy: connect-src 'self' https:;"
        self.commit(original)
        sha = subprocess.check_output(["git", "-C", str(self.repo), "rev-parse", "HEAD"], text=True).strip()
        root = self.repo / "release" / sha
        (root / "source").mkdir(parents=True)
        archive = root / "source" / f"samaj-{sha}.tar.gz"
        (root / "legal.css").write_bytes(original["public/legal.css"])
        (root / "license.txt").write_bytes(original["LICENSE"])
        (root / "third-party-licenses.txt").write_bytes(original["public/third-party-licenses.txt"])
        (root / "index.html").write_text("fixture")
        (root / "_headers").write_text("Content-Security-Policy: connect-src 'self';")
        (root / "browser-packages.json").write_text("[]")
        (root / "legal.html").write_text(f'<link rel="stylesheet" href="./legal.css"><a href="./source/{archive.name}">source</a>')
        def package(files):
            with tarfile.open(archive, "w:gz") as tar:
                for name, data in files.items():
                    member = tarfile.TarInfo("samaj/" + name)
                    member.size = len(data)
                    tar.addfile(member, io.BytesIO(data))
        def check():
            return verify(root, sha, list(original), {}, self.repo)
        package(original)
        self.assertEqual(check()[0], 8)
        (root / "_headers").write_text("Content-Security-Policy: connect-src 'self' https://wrong.invalid;")
        with self.assertRaisesRegex(ValueError, "headers differ"):
            check()
        (root / "_headers").write_text("Content-Security-Policy: connect-src 'self';")
        (root / "assets").mkdir()
        chunk = root / "assets" / "valid-abcdefgh.js"
        chunk.write_bytes(b"sb_secret_" + b"x" * 30)
        with self.assertRaisesRegex(ValueError, "indicator"):
            check()
        chunk.unlink()
        extra = root / "debug.log"
        extra.write_text("fixture")
        with self.assertRaisesRegex(ValueError, "Unexpected release asset"):
            check()
        extra.unlink()
        package({**original, "app.js": b"export default 2"})
        with self.assertRaisesRegex(ValueError, "archive differs"):
            check()
        (root / "license.txt").write_text("changed")
        with self.assertRaisesRegex(ValueError, "license or notice"):
            check()

    def test_client_origin_and_public_key_are_exact(self):
        from release_guard import check_client_asset, release_headers
        site = b'https://' + b'a'*20 + b'.supabase.co'
        key = b'sb_publishable_local_fixture'
        check_client_asset(site + b' ' + key, site, key)
        for bad in [site.replace(b'aaaa', b'bbbb'), key + b'extra', b'https://fixture.workers.' + b'dev']:
            with self.assertRaises(ValueError):
                check_client_asset(bad, site, key)
        template = "style-src 'self' https://fonts.googleapis.com; connect-src 'self' https:;"
        self.assertNotIn("googleapis", release_headers(template, site.decode(), staging=True))
        with self.assertRaises(ValueError):
            release_headers(template + template, site.decode())

    def test_explicit_private_exclusion(self):
        self.commit({'app.js': b'export const ready = true;', 'private.md': b'internal report'})
        self.assertEqual(verify_export(self.repo, 'HEAD', self.manifest), [])

    def test_public_tree_rejects_even_explicitly_excluded_private_path(self):
        self.commit({'app.js': b'ok', 'private.md': b'internal'})
        self.assertEqual(public_issues(self.repo, 'HEAD', self.manifest),
                         [('private.md', 'private_path_tracked')])

    def test_public_tree_accepts_only_reviewed_files(self):
        self.commit({'app.js': b'ok'})
        self.assertEqual(public_issues(self.repo, 'HEAD', self.manifest), [])

    def test_new_file_is_not_implicitly_included(self):
        self.commit({'app.js': b'ok', 'private.md': b'internal', 'new.txt': b'unknown'})
        self.assertIn(('new.txt', 'unreviewed_path'), verify_export(self.repo, 'HEAD', self.manifest))

    def test_missing_reviewed_file_fails(self):
        self.commit({'private.md': b'internal'})
        self.assertIn(('app.js', 'manifest_path_missing'), verify_export(self.repo, 'HEAD', self.manifest))

    def test_clean_export_can_be_built_without_private_files(self):
        self.commit({'app.js': b'ok'})
        self.assertEqual(verify_export(self.repo, 'HEAD', self.manifest), [])

    def test_endpoint_indicator_does_not_return_value(self):
        example = b'https://' + b'a'*20 + b'.supabase.co'
        self.commit({'app.js': example, 'private.md': b'internal'})
        self.assertEqual(verify_export(self.repo, 'HEAD', self.manifest), [('app.js', 'production_project_endpoint')])

    def test_binary_and_symlink_blocked(self):
        self.commit({'app.js': b'\0', 'private.md': b'internal'})
        self.assertIn(('app.js', 'binary_review_required'), verify_export(self.repo, 'HEAD', self.manifest))
        (self.repo / 'app.js').unlink()
        (self.repo / 'app.js').symlink_to('private.md')
        self.git('add', '.')
        self.git('commit', '-qm', 'symlink fixture')
        self.assertIn(('app.js', 'unsupported_git_entry'), verify_export(self.repo, 'HEAD', self.manifest))

    def test_invalid_paths_and_duplicates(self):
        for p in ('../x', '/x', '.git/config', 'a/../b', 'a\\b'):
            self.assertFalse(safe_path(p), p)
        self.commit({'app.js': b'ok', 'private.md': b'internal'})
        with self.assertRaises(ValueError):
            verify_export(self.repo, 'HEAD', {'include':['app.js'], 'exclude_private':['app.js']})

if __name__ == '__main__':
    unittest.main()
