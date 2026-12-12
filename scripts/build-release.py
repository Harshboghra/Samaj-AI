"""Build a local distribution with corresponding source for this exact checkout."""
import hashlib
import html
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
from urllib.request import urlopen

sys.dont_write_bytecode = True
from release_guard import checked_paths

ROOT = Path(__file__).resolve().parents[1]
os.chdir(ROOT)
if subprocess.check_output(["git", "status", "--porcelain", "--untracked-files=all"]):
    raise SystemExit("Commit or set aside pending changes before packaging corresponding source.")

commit = subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip()
paths = checked_paths(ROOT, commit, ROOT / "scripts/public-source-paths.json")
destination = ROOT / "release" / commit
if destination.exists():
    raise SystemExit(f"Release output already exists: {destination}")
destination.parent.mkdir(exist_ok=True)
with TemporaryDirectory(dir=destination.parent) as tmp:
    dist = Path(tmp) / "site"
    subprocess.run(["npm", "run", "build", "--", "--outDir", str(dist)], check=True, env={**os.environ, "SAMAJ_RELEASE_BUILD": "1"})
    manifest = json.loads(Path("scripts/browser-source.json").read_text())
    bundled = json.loads((dist / "browser-packages.json").read_text())
    if not bundled or set(bundled) - manifest.keys():
        raise SystemExit(f"Review browser source manifest for packages: {bundled}")
    locked = json.loads(Path("package-lock.json").read_text())["packages"]
    for package, source in manifest.items():
        if source["version"] != locked[f"node_modules/{package}"]["version"]:
            raise SystemExit(f"Refresh corresponding source for {package}")

    sources = Path(tmp) / "source"
    sources.mkdir()
    first_party = f"samaj-{commit}.tar.gz"
    # Export build inputs and operator documentation without Git history or service data.
    subprocess.run(["git", "archive", "--prefix=samaj/", "--format=tar.gz",
                    "-o", str(sources / first_party), commit, "--", *paths], check=True)
    # An optional read-only input for offline release rehearsals. A missing or
    # mismatched archive always fails, with exactly the same digest as a download.
    cache = os.environ.get("SAMAJ_SOURCE_ARCHIVES")
    links = [(first_party, f"સમજ AI · {commit[:12]}")]
    for source in manifest.values():
        repo, sha = source["repository"], source["commit"]
        name = f"{repo.replace('/', '-')}-{sha}.tar.gz"
        target = sources / name
        if not target.exists():
            if cache:
                cached = Path(cache) / name
                if not cached.is_file() or cached.is_symlink():
                    raise SystemExit(f"Missing regular source archive for {repo}")
                shutil.copyfile(cached, target)
            else:
                with urlopen(f"https://codeload.github.com/{repo}/tar.gz/{sha}", timeout=120) as remote:
                    with target.open("wb") as stream:
                        shutil.copyfileobj(remote, stream)
            links.append((name, repo))
        with target.open("rb") as stream:
            if hashlib.file_digest(stream, "sha256").hexdigest() != source["sha256"]:
                raise SystemExit(f"Source archive checksum changed for {repo}. Review before packaging.")
    # The Vite guard has matched this expected HTTPS origin to the browser
    # configuration. Never interpolate the raw setting into a header.
    headers = dist / "_headers"
    policy = headers.read_text()
    marker = "connect-src 'self' https:;"
    if policy.count(marker) != 1:
        raise SystemExit("Missing release connection policy")
    connect = "'self'"
    if os.environ.get("SAMAJ_RELEASE_TARGET"):
        origin = subprocess.check_output(
            ["node", "-p", "new URL(process.env.SAMAJ_EXPECTED_SUPABASE_ORIGIN).origin"], text=True
        ).strip()
        if not re.fullmatch(r"https://(?:[A-Za-z0-9.-]+|\[[0-9a-f:]+\])(?::[0-9]+)?", origin):
            raise SystemExit("Invalid backend origin for release headers")
        connect += " " + origin
    headers.write_text(policy.replace(marker, f"connect-src {connect};"))
    legal = (dist / "legal.html").read_text()
    marker = "<!-- corresponding-source -->"
    if legal.count(marker) != 1:
        raise SystemExit("Missing source download location in legal.html")
    listing = "\n".join(f'<li><a href="./source/{name}">{html.escape(label)}</a></li>' for name, label in links)
    sources.rename(dist / "source")
    (dist / "legal.html").write_text(legal.replace(marker, f"<li>આ આવૃત્તિનો સ્રોત કોડ<ul>{listing}</ul></li>"))
    dist.rename(destination)
print(f"Built {destination} with {len(links)} source downloads")
