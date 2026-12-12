"""Rehearse a fresh-history export locally; never push or rewrite the source repository."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import tempfile

from release_guard import verify_export, tree


def isolated_env():
    env = {k: v for k, v in os.environ.items() if not k.startswith('GIT_')}
    env.update(GIT_CONFIG_NOSYSTEM='1', GIT_CONFIG_GLOBAL=os.devnull)
    return env


def git(repo, *args, data=None):
    return subprocess.check_output(['git', '-C', str(repo), *args], input=data, env=isolated_env())


def fresh_snapshot(source, revision, destination, manifest):
    source, destination = Path(source).resolve(), Path(destination).resolve()
    if destination.exists() or source == destination or source in destination.parents:
        raise ValueError('Destination must be a new directory outside the source repository')
    revision = git(source, 'rev-parse', '--verify', revision + '^{commit}').decode().strip()
    issues = verify_export(source, revision, manifest)
    if issues:
        raise ValueError('Source export guard failed: ' + ', '.join(f'{p}: {c}' for p, c in issues))
    selected = {p: tree_entry for p, tree_entry in tree(source, revision).items() if p in manifest['include']}
    destination.mkdir()
    git(destination, 'init', '-q', '--template=', '--initial-branch=main')
    # Transfer only approved blobs and their modes, not original commits, refs or Git configuration.
    for path, (mode, kind, oid) in selected.items():
        data = git(source, 'cat-file', 'blob', oid)
        new_oid = git(destination, 'hash-object', '-w', '--stdin', data=data).decode().strip()
        if new_oid != oid:
            raise ValueError('Blob mismatch')
        git(destination, 'update-index', '--add', '--cacheinfo', mode, oid, path)
    git(destination, '-c', 'user.name=Release Rehearsal', '-c', 'user.email=rehearsal@example.invalid', 'commit', '-qm', 'Isolated source rehearsal (not a public release)')
    git(destination, 'checkout-index', '-a')
    if tree(destination, 'HEAD') != selected:
        raise ValueError('Snapshot tree differs from approved source')
    if git(destination, 'rev-list', '--all', '--count').strip() != b'1' or git(destination, 'remote').strip():
        raise ValueError('Unexpected history or remote in rehearsal')
    if git(destination, 'for-each-ref', '--format=%(refname)').splitlines() != [b'refs/heads/main']:
        raise ValueError('Unexpected refs in rehearsal')
    git(destination, 'fsck', '--full', '--strict')
    if git(destination, 'fsck', '--full', '--no-reflogs', '--unreachable').strip():
        raise ValueError('Unexpected unreachable objects in rehearsal')
    if git(destination, 'status', '--porcelain', '--untracked-files=all').strip():
        raise ValueError('Snapshot working tree is not clean')
    if verify_export(destination, 'HEAD', manifest):
        raise ValueError('Snapshot export guard failed')
    return len(selected)


def verify_build(repo):
    # No production credentials are needed by these commands; keep provider settings out of the child environment.
    env = {k: v for k, v in isolated_env().items() if k in ('PATH', 'HOME', 'TMPDIR', 'TEMP', 'TMP', 'LANG', 'LC_ALL', 'CI', 'SYSTEMROOT', 'SSL_CERT_FILE', 'SSL_CERT_DIR', 'HTTPS_PROXY', 'HTTP_PROXY', 'NO_PROXY', 'SAMAJ_SOURCE_ARCHIVES') or k.startswith('LC_')}
    for cmd in (['npm', 'ci'], ['npm', 'test'], ['npm', 'run', 'test:db'], ['npm', 'run', 'typecheck'], ['npm', 'run', 'build:release'],
                ['python3', '-B', 'scripts/verify-pages-release.py']):
        subprocess.run(cmd, cwd=repo, env=env, check=True)
    for name in ('samaj-news-analyze', 'samaj-news-ingest'):
        cwd = repo / 'supabase' / 'functions' / name
        subprocess.run(['deno', 'check', '--frozen', 'index.ts'], cwd=cwd, env=env, check=True)
        if name == 'samaj-news-ingest':
            subprocess.run(['deno', 'test', '--frozen', 'parse-feed_test.ts'], cwd=cwd, env=env, check=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--verify-build', action='store_true')
    args = parser.parse_args()
    source = Path(__file__).resolve().parents[1]
    manifest = json.loads((source / 'scripts/public-source-paths.json').read_text(encoding='utf-8'))
    with tempfile.TemporaryDirectory(prefix='samaj-rehearsal-') as tmp:
        dest = Path(tmp) / 'snapshot'
        count = fresh_snapshot(source, 'HEAD', dest, manifest)
        print(f'PASS fresh-history rehearsal: {count} files, one commit, no remote, exact blob and mode match, git fsck clean', flush=True)
        if args.verify_build:
            verify_build(dest)
            print('PASS fresh-history build and runtime checks', flush=True)
    print('Temporary rehearsal removed; original Git history and remote untouched.')


if __name__ == '__main__':
    main()
