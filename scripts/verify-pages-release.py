"""Offline check of a packaged static Pages release; never deploy or read credentials."""
import hashlib
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import subprocess
import sys
import tarfile

sys.dont_write_bytecode = True
from release_guard import checked_paths, git, tree

MAX_FILES = 20_000
MAX_BYTES = 25 * 1024 * 1024

class Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.hrefs = []
    def handle_starttag(self, tag, attrs):
        if tag == "a":
            self.hrefs.extend(v for k, v in attrs if k == "href" and v)

def verify(root, commit, source_paths, dependencies, repo):
    files = {}
    if not root.is_dir() or root.is_symlink():
        raise ValueError("Release directory is missing or not a regular directory")
    for path in sorted(root.rglob("*")):
        if path.is_symlink():
            raise ValueError("Symlink in release")
        if path.is_dir():
            continue
        if not path.is_file() or path.stat().st_size > MAX_BYTES:
            raise ValueError("Invalid asset or Pages single-file limit exceeded")
        name = path.relative_to(root).as_posix()
        if any(part.startswith(".") for part in Path(name).parts):
            raise ValueError("Hidden release asset")
        with path.open("rb") as stream:
            files[name] = hashlib.file_digest(stream, "sha256").hexdigest()
    if len(files) > MAX_FILES:
        raise ValueError("Pages Free-plan file count limit exceeded")
    required = {"index.html", "legal.html", "license.txt", "third-party-licenses.txt", "_headers", "browser-packages.json"}
    if required - files.keys() or any((root / p).stat().st_size == 0 for p in required):
        raise ValueError("Required release asset missing or empty")
    first = f"source/samaj-{commit}.tar.gz"
    expected = {first}
    for source in dependencies.values():
        name = f"source/{source['repository'].replace('/', '-')}-{source['commit']}.tar.gz"
        expected.add(name)
        if files.get(name) != source["sha256"]:
            raise ValueError("Dependency source checksum mismatch")
    if {p for p in files if p.startswith("source/")} != expected:
        raise ValueError("Corresponding-source file inventory mismatch")
    originals = {"legal.css": "public/legal.css", "license.txt": "LICENSE", "third-party-licenses.txt": "public/third-party-licenses.txt"}
    originals.update({p.removeprefix("public/"): p for p in source_paths if p.startswith("public/notices/")})
    for name, path in originals.items():
        if files.get(name) != hashlib.sha256(git(repo, "show", f"{commit}:{path}")).hexdigest():
            raise ValueError("Distributed license or notice differs from the reviewed commit")
    for name in files.keys() - required - originals.keys() - expected:
        if not re.fullmatch(r"assets/[A-Za-z0-9_-]+-[A-Za-z0-9_-]{8}\.(?:js|css)", name):
            raise ValueError("Unexpected release asset")
    if not re.search(r"connect-src 'self'(?: https://[a-z0-9.:\[\]-]+)?;", (root / "_headers").read_text()):
        raise ValueError("Missing scoped release connection policy")
    parser = Links()
    legal = (root / "legal.html").read_text(encoding="utf-8")
    parser.feed(legal)
    if 'href="./legal.css"' not in legal:
        raise ValueError("Missing accessible legal stylesheet")
    if "<!-- corresponding-source -->" in legal:
        raise ValueError("Unexpanded corresponding-source placeholder")
    for name in expected:
        if "./" + name not in parser.hrefs:
            raise ValueError("Missing source download link")
    for href in parser.hrefs:
        if href.startswith("./") and href != "./" and href[2:] not in files:
            raise ValueError("Broken local legal download link")
    with tarfile.open(root / first, "r:gz") as archive:
        members = archive.getmembers()
        if any(not (m.isfile() or m.isdir()) for m in members):
            raise ValueError("Unsupported entry in first-party source archive")
        names = [m.name for m in members if m.isfile()]
        if sorted(names) != sorted("samaj/" + p for p in source_paths):
            raise ValueError("First-party source archive inventory mismatch")
        committed = tree(repo, commit)
        for member in members:
            if not member.isfile():
                continue
            path = member.name.removeprefix("samaj/")
            mode, _, oid = committed[path]
            content = git(repo, "cat-file", "blob", oid)
            if member.size != len(content) or archive.extractfile(member).read() != content:
                raise ValueError("First-party archive differs from the reviewed commit")
            if bool(member.mode & 0o111) != (mode == "100755"):
                raise ValueError("First-party archive executable mode mismatch")
    digest = hashlib.sha256(json.dumps(files, sort_keys=True, separators=(",", ":")).encode()).hexdigest()
    return len(files), digest

def main():
    repo = Path(__file__).resolve().parents[1]
    commit = subprocess.check_output(["git", "-C", str(repo), "rev-parse", "HEAD"], text=True).strip()
    paths = checked_paths(repo, commit, repo / "scripts/public-source-paths.json")
    deps = json.loads((repo / "scripts/browser-source.json").read_text())
    count, digest = verify(repo / "release" / commit, commit, paths, deps, repo)
    print(f"PASS static release: {count} files; inventory SHA-256 {digest}")

if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, tarfile.TarError):
        # Do not echo local configuration, paths or file contents.
        sys.exit("Pages release validation failed; inspect local artifact inventory and limits.")
