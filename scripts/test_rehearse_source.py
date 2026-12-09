import subprocess
import tempfile
import unittest
from pathlib import Path
from rehearse_source import fresh_snapshot, git


class RehearsalTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.base = Path(self.tmp.name)
        self.source = self.base / 'source'
        self.source.mkdir()
        git(self.source, 'init', '-q', '--template=', '--initial-branch=main')
        git(self.source, 'config', 'user.name', 'Fixture')
        git(self.source, 'config', 'user.email', 'fixture@example.invalid')
        (self.source / 'old.txt').write_text('historic internal record')
        git(self.source, 'add', '.')
        git(self.source, 'commit', '-qm', 'private history')
        self.old_commit = git(self.source, 'rev-parse', 'HEAD').strip().decode()
        (self.source / 'old.txt').unlink()
        (self.source / 'app.js').write_text('export const ready = true;\n')
        (self.source / 'private.md').write_text('current internal record')
        git(self.source, 'add', '-A')
        git(self.source, 'commit', '-qm', 'candidate')
        self.head = git(self.source, 'rev-parse', 'HEAD').strip().decode()
        self.manifest = {'include': ['app.js'], 'exclude_private': ['private.md']}
        self.dest = self.base / 'candidate'

    def tearDown(self):
        self.tmp.cleanup()

    def test_exact_snapshot_and_old_history_absent(self):
        self.assertEqual(fresh_snapshot(self.source, 'HEAD', self.dest, self.manifest), 1)
        self.assertEqual((self.dest / 'app.js').read_bytes(), (self.source / 'app.js').read_bytes())
        self.assertFalse((self.dest / 'private.md').exists())
        self.assertFalse((self.dest / 'old.txt').exists())
        result = subprocess.run(['git', '-C', str(self.dest), 'cat-file', '-e', self.old_commit], capture_output=True)
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(git(self.source, 'rev-parse', 'HEAD').strip().decode(), self.head)
        self.assertEqual(git(self.source, 'rev-list', '--all', '--count').strip(), b'2')

    def test_existing_destination_refused(self):
        self.dest.mkdir()
        with self.assertRaises(ValueError):
            fresh_snapshot(self.source, 'HEAD', self.dest, self.manifest)

    def test_inside_source_refused(self):
        with self.assertRaises(ValueError):
            fresh_snapshot(self.source, 'HEAD', self.source / 'nested', self.manifest)

    def test_unknown_file_blocks_before_destination_created(self):
        (self.source / 'new.txt').write_text('unreviewed')
        git(self.source, 'add', '.')
        git(self.source, 'commit', '-qm', 'new file')
        with self.assertRaisesRegex(ValueError, 'unreviewed_path'):
            fresh_snapshot(self.source, 'HEAD', self.dest, self.manifest)
        self.assertFalse(self.dest.exists())


if __name__ == '__main__':
    unittest.main()
