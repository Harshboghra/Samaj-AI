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
