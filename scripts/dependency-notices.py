"""Collect copyright files from integrity-checked archives for both JS runtimes."""
import base64
import concurrent.futures
import hashlib
import io
import json
from pathlib import Path
import re
import tarfile
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
REGISTRY = "https://registry.npmjs.org"
packages = {}


def record(name, version, integrity, runtime):
    entry = packages.setdefault((name, version), {"integrity": integrity, "used_by": []})
    if entry["integrity"] != integrity:
        raise ValueError(f"Conflicting integrity for {name}@{version}")
    entry["used_by"].append(runtime)


lock = json.loads((ROOT / "package-lock.json").read_text())
for path, entry in lock["packages"].items():
    if path:
        record(path.split("node_modules/")[-1], entry["version"], entry["integrity"], "npm")

for lockfile in sorted((ROOT / "supabase/functions").glob("*/deno.lock")):
    for spec, entry in json.loads(lockfile.read_text())["npm"].items():
        name, version = spec.rsplit("@", 1)
        record(name, version, entry["integrity"], lockfile.parent.name)


def collect(item):
    (name, version), entry = item
    url = f"{REGISTRY}/{name}/-/{name.split('/')[-1]}-{version}.tgz"
    algorithm, expected = entry["integrity"].split("-", 1)
    with urlopen(url, timeout=120) as response:
        data = response.read()
    if hashlib.new(algorithm, data).digest() != base64.b64decode(expected):
        raise ValueError(f"Integrity mismatch in {name}@{version}")
    notices = {}
    with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as archive:
        manifests = [m for m in archive if m.isfile() and Path(m.name).name == "package.json"]
        root_manifest = min(manifests, key=lambda m: len(Path(m.name).parts))
        manifest = json.load(archive.extractfile(root_manifest))
        if (name, version) != (manifest["name"], manifest["version"]):
            raise ValueError(f"Manifest mismatch in {name}@{version}")
        for member in archive:
            leaf = Path(member.name).name
            if member.isfile() and re.search(r"(?i)^(?:licen[cs]es?|copying|copyright|notices?|third.party.notices)(?:$|[.-])|\.licen[cs]e\.txt$", leaf):
                notices[member.name] = archive.extractfile(member).read().decode("utf-8-sig")
    return f"{name}@{version}", entry, manifest.get("license"), notices


texts = {}
rows = []
with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
    for spec, entry, license_id, notices in pool.map(collect, sorted(packages.items())):
        references = []
        for filename, contents in sorted(notices.items()):
            digest = hashlib.sha256(contents.encode()).hexdigest()
            texts[digest] = contents
            references.append(f"{filename} [{digest[:16]}]")
        if not references:
            if spec.startswith("@esbuild/"):
                references.append("Platform binary. See esbuild@" + spec.rsplit("@", 1)[1] + " below.")
            elif spec.startswith("@rollup/"):
                references.append("Platform binary. See rollup@" + spec.rsplit("@", 1)[1] + " below.")
            elif spec == "@nodable/entities@3.1.0":
                references.append("See notices/nodable-LICENSE.txt from the published source revision.")
            elif spec == "tr46@0.0.3":
                references.append("See notices/tr46-upstream-MIT.txt. Upstream added this file after 0.0.3.")
        rows.append(f"{spec} | {license_id} | {', '.join(sorted(set(entry['used_by'])))}\n"
                    + ("\n".join(references) or "No standalone notice in registry archive"))
header = ("Package archives verified against package-lock.json and both Edge Function locks.\n"
          "caniuse-lite includes browser data from https://caniuse.com/ under CC BY 4.0.\n"
          "License: https://creativecommons.org/licenses/by/4.0/\n")
sections = [header, *rows, *(f"[{key[:16]}]\n{value}" for key, value in sorted(texts.items()))]
(ROOT / "public/third-party-licenses.txt").write_text("\n\n".join(sections) + "\n")
print(f"{len(rows)} package versions, {len(texts)} distinct notice texts")
for row in rows:
    if "No standalone notice" in row:
        print(row.splitlines()[0])
