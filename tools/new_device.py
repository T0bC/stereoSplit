#!/usr/bin/env python3
"""
new_device.py -- start a new Max for Live device from this template

What: copies the template folder to a new folder, replaces the placeholder `stereoSplit` by the new device
      name in every text file and in every file / folder name, installs device.gitignore as .gitignore and
      prints the next steps. Optionally (--git) makes the folder its own git repo with the maxdiff textconv
      drivers (readable `git diff` for .amxd / .maxpat).
Why:  every device is a full copy of the template with its own repo; the template stays untouched.

Usage:
    python3 tools/new_device.py <Name> [--dest DIR] [--owner T0bC] [--git]

    <Name>     device name: letters, digits, underscore; starts with a letter (becomes <Name>.amxd, the Console
               prefix, the GitHub repo name and the page URL)
    --dest     target folder (default: sibling of the template folder, named <Name>); must not exist
    --owner    GitHub account used in the URLs (default T0bC, the template's); replaced in project.json / docs
    --git      git init + diff.amxd / diff.maxpat textconv in the new repo's .git/config (no commit)

Not copied: .git/, __pycache__/, .DS_Store, *.amxd, test/golden/* (run `python3 tools/run_tests.py --update`
once the device draws what you want), `* Project` folders, device.gitignore (installed as .gitignore).
stdlib only.
"""

import argparse
import re
import shutil
import subprocess
import sys
from pathlib import Path

TEMPLATE_ROOT = Path(__file__).resolve().parent.parent        # the template folder (any name)
PLACEHOLDER = "stereoSplit"
TEMPLATE_OWNER = "T0bC"
SKIP_DIRS = {".git", "__pycache__", ".quarto", "Backup"}
SKIP_NAMES = {".DS_Store", "device.gitignore"}
MAXDEVTOOLS = TEMPLATE_ROOT.parent / "maxdevtools" / "maxdiff"
TEXTCONV = {"amxd": "amxd_textconv.py", "maxpat": "maxpat_textconv.py"}


def skip(rel):
    """True if the template-relative path `rel` is not copied."""
    parts = rel.parts
    if any(p in SKIP_DIRS or p.endswith(" Project") for p in parts[:-1]) or rel.name in SKIP_NAMES:
        return True
    if rel.suffix == ".amxd":
        return True
    return len(parts) >= 3 and parts[0] == "test" and parts[1] == "golden"


def convert(text, name, owner):
    """Replace the placeholder (and the owner, if another one was given) in one text."""
    if owner != TEMPLATE_OWNER:
        text = text.replace(TEMPLATE_OWNER, owner).replace(TEMPLATE_OWNER.lower(), owner.lower())
    return text.replace(PLACEHOLDER, name)


def copy_template(dest, name, owner):
    """Copy every non-excluded template file to dest, renaming files / folders and rewriting text files.
    Returns the number of files written."""
    count = 0
    for src in sorted(TEMPLATE_ROOT.rglob("*")):
        rel = src.relative_to(TEMPLATE_ROOT)
        if src.is_dir() or skip(rel):
            continue
        target_rel = Path(*[p.replace(PLACEHOLDER, name) for p in rel.parts])
        if rel == Path("device.gitignore"):
            continue
        target = dest / target_rel
        target.parent.mkdir(parents=True, exist_ok=True)
        data = src.read_bytes()
        try:
            data = convert(data.decode("utf-8"), name, owner).encode("utf-8")
        except UnicodeDecodeError:
            pass                                                   # binary file: copied unchanged
        target.write_bytes(data)
        shutil.copymode(src, target)
        count += 1
    gi = TEMPLATE_ROOT / "device.gitignore"
    if gi.exists():
        (dest / ".gitignore").write_text(convert(gi.read_text(), name, owner))
    return count


def init_git(dest):
    """git init in dest and set the maxdiff textconv drivers (absolute paths into maxdevtools)."""
    subprocess.run(["git", "init", "-q", str(dest)], check=True)
    for kind, script in TEXTCONV.items():
        path = MAXDEVTOOLS / script
        if not path.exists():
            print(f"WARNING: {path} not found; diff.{kind}.textconv still set, clone Ableton/maxdevtools next to the devices")
        subprocess.run(["git", "-C", str(dest), "config", f"diff.{kind}.textconv", f"python3 {path}"], check=True)
        subprocess.run(["git", "-C", str(dest), "config", f"diff.{kind}.binary", "true"], check=True)


def main():
    """Parse arguments, create the device folder, print next steps."""
    ap = argparse.ArgumentParser(description="Create a new Max for Live device folder from the template.")
    ap.add_argument("name", help="device name, e.g. MyDevice")
    ap.add_argument("--dest", help="target folder (default: <template parent>/<name>)")
    ap.add_argument("--owner", default=TEMPLATE_OWNER, help="GitHub account for the URLs (default %(default)s)")
    ap.add_argument("--git", action="store_true", help="git init + maxdiff textconv config")
    args = ap.parse_args()
    if not re.fullmatch(r"[A-Za-z][A-Za-z0-9_]*", args.name):
        sys.exit("name must match [A-Za-z][A-Za-z0-9_]*")
    if args.name == PLACEHOLDER:
        sys.exit(f"'{PLACEHOLDER}' is the placeholder itself; pick a real name")
    dest = Path(args.dest).expanduser().resolve() if args.dest else TEMPLATE_ROOT.parent / args.name
    if dest.exists():
        sys.exit(f"{dest} already exists; refusing to overwrite")
    if TEMPLATE_ROOT in dest.parents or dest == TEMPLATE_ROOT:
        sys.exit("destination must not be inside the template folder")
    n = copy_template(dest, args.name, args.owner)
    print(f"created {dest} ({n} files from {TEMPLATE_ROOT.name})")
    if args.git:
        init_git(dest)
        print("git repo initialised (no commit); maxdiff textconv configured for .amxd / .maxpat")
    print(f"""
Next steps:
  cd {dest}
  1. Read CLAUDE.md and docs/TEMPLATE.md (what to keep, what to delete).
  2. Edit project.json: device_type, version, tests / regression, instances.
  3. python3 tools/amxd.py pack && python3 tools/amxd.py check && python3 tools/run_tests.py
  4. Open {args.name}.amxd in Live; after a save in the Max editor run: python3 tools/amxd.py unpack
  5. Once the picture is right: python3 tools/run_tests.py --update (writes test/golden/regression.json)
  6. {'' if args.git else 'git init, then set diff.amxd.textconv / diff.maxpat.textconv (see new_device.py --git). '}Create the GitHub repo {args.owner}/{args.name} (private until finished).""")


if __name__ == "__main__":
    main()
