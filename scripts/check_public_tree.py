"""Check the exact Git tree before sharing it; never print matched secret values."""
import argparse
import json
from pathlib import Path

from release_guard import git, tree, verify_export


def public_issues(repo, revision, manifest):
    issues = verify_export(repo, revision, manifest)
    # On a public repository, excluded files are not safe to commit at all.
    issues.extend((p, "private_path_tracked") for p in manifest["exclude_private"]
                  if p in tree(repo, revision))
    return sorted(set(issues))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--staged", action="store_true",
                        help="Check the Git index instead of HEAD, before committing")
    args = parser.parse_args()
    repo = Path(__file__).resolve().parents[1]
    revision = git(repo, "write-tree").decode().strip() if args.staged else "HEAD"
    manifest = json.loads(git(repo, "show", revision + ":scripts/public-source-paths.json"))
    issues = public_issues(repo, revision, manifest)
    if issues:
        raise SystemExit("Public tree blocked:\n" + "\n".join(f"{p}: {c}" for p, c in issues))
    print(f"PASS public tree: {len(manifest['include'])} reviewed paths, no tracked private paths")


if __name__ == "__main__":
    main()
