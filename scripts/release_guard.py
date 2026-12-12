"""Fail-closed source export checks. Never contact a provider or modify Git refs."""
import json
from pathlib import PurePosixPath
import re
import subprocess

# These are indicators, not an exhaustive secret scanner. Do not print matches.
INDICATORS = {
    "production_project_endpoint": re.compile(rb"https://[a-z0-9]{20}\.supabase\.co\b", re.I),
    "worker_endpoint": re.compile(rb"https://[a-z0-9.-]+\.workers\.dev\b", re.I),
    "private_key": re.compile(rb"-----BEGIN (?:[A-Z ]+ )?PRIVATE KEY-----"),
    "jwt": re.compile(rb"eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}"),
    "provider_token": re.compile(rb"(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{30,}|sb_secret_[A-Za-z0-9_-]{15,})"),
}


def git(repo, *args):
    return subprocess.check_output(["git", "-C", str(repo), *args])


def tree(repo, revision):
    records = git(repo, "ls-tree", "-r", "-z", revision).split(b"\0")
    out = {}
    for record in records:
        if not record:
            continue
        metadata, path = record.split(b"\t", 1)
        mode, kind, oid = metadata.decode("ascii").split()
        name = path.decode("utf-8", errors="strict")
        out[name] = (mode, kind, oid)
    return out


def safe_path(path):
    p = PurePosixPath(path)
    return (path == p.as_posix() and not p.is_absolute() and bool(p.parts)
            and not any(s in (".", "..", ".git") for s in p.parts)
            and "\\" not in path and not any(ord(c) < 32 for c in path))


def inspect_blob(repo, oid):
    data = git(repo, "cat-file", "blob", oid)
    # Current release sources are UTF-8. New binary assets need separate review.
    if b"\0" in data:
        return ["binary_review_required"]
    try:
        data.decode("utf-8")
    except UnicodeDecodeError:
        return ["binary_review_required"]
    return [kind for kind, pattern in INDICATORS.items() if pattern.search(data)]


def verify_export(repo, revision, manifest):
    files = tree(repo, revision)
    include = manifest["include"]
    exclude = manifest["exclude_private"]
    if not include or len(set(include + exclude)) != len(include + exclude):
        raise ValueError("empty or overlapping release manifest")
    if not all(safe_path(p) for p in include + exclude):
        raise ValueError("unsafe path in release manifest")
    unknown = sorted(set(files) - set(include) - set(exclude))
    missing = sorted(set(include) - set(files))
    issues = [(p, "unreviewed_path") for p in unknown] + [(p, "manifest_path_missing") for p in missing]
    cache = {}
    for path in include:
        if path not in files:
            continue
        mode, kind, oid = files[path]
        if kind != "blob" or mode not in ("100644", "100755"):
            issues.append((path, "unsupported_git_entry"))
            continue
        if oid not in cache:
            cache[oid] = inspect_blob(repo, oid)
        issues.extend((path, code) for code in cache[oid])
    return issues


def checked_paths(repo, revision, manifest_path):
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    issues = verify_export(repo, revision, manifest)
    if issues:
        # Paths and finding classes only, never content or credential values.
        raise SystemExit("Release export blocked:\n" + "\n".join(f"{p}: {c}" for p, c in issues))
    return manifest["include"]


def release_headers(template, origin=None, staging=False):
    marker = "connect-src 'self' https:;"
    if template.count(marker) != 1 or template.count("connect-src") != 1:
        raise ValueError("Unexpected connection policy")
    if origin and not re.fullmatch(r"https://(?:[a-z0-9.-]+|\[[0-9a-f:]+\])(?::[0-9]+)?", origin):
        raise ValueError("Invalid backend origin")
    if staging:
        if not origin:
            raise ValueError("Missing staging origin")
        template = template.replace(" https://fonts.googleapis.com", "").replace(" https://fonts.gstatic.com", "")
    connect = "'self'" + (" " + origin if origin else "")
    return template.replace(marker, f"connect-src {connect};")


def check_client_asset(data, origin=None, public_key=None):
    # Allow only the exact settings that passed browser-env during this build.
    for kind, pattern in INDICATORS.items():
        expected = origin if kind == 'production_project_endpoint' else public_key if kind == 'jwt' else None
        if any(hit[0] != expected for hit in pattern.finditer(data)):
            raise ValueError("Unexpected credential or endpoint indicator in release")
    if any(key != public_key for key in re.findall(rb"sb_publishable_[A-Za-z0-9_-]+", data)):
        raise ValueError("Unexpected publishable key in release")
