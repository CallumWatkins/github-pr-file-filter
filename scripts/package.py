"""Build an unpacked Chrome extension ZIP from the manifest's runtime files."""

import json
import re
import sys
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]


def package(destination):
    manifest = json.loads((ROOT / "manifest.json").read_text())
    version = manifest["version"]
    if not re.fullmatch(r"(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*)){2}", version):
        raise ValueError("Use a major.minor.patch version in manifest.json")
    parts = [int(part) for part in version.split(".")]
    if max(parts) > 65535 or not any(parts):
        raise ValueError(f"Invalid Chrome extension version: {version}")

    files = {"manifest.json", "LICENSE", "vendor/ignore-LICENSE"}
    files.add(manifest["background"]["service_worker"])
    files.update(manifest.get("icons", {}).values())
    for script in manifest["content_scripts"]:
        files.update(script.get("js", []))
        files.update(script.get("css", []))

    for name in files:
        source = (ROOT / name).resolve()
        if not source.is_relative_to(ROOT) or source.relative_to(ROOT).as_posix() != name:
            raise ValueError(f"Expected a project-relative extension path: {name}")
        if not source.is_file():
            raise FileNotFoundError(f"Missing extension file: {name}")

    with ZipFile(destination, "w", ZIP_DEFLATED) as archive:
        for name in sorted(files):
            archive.write(ROOT / name, name)
    with ZipFile(destination) as archive:
        if set(archive.namelist()) != files or archive.testzip() is not None:
            raise ValueError("The ZIP failed verification")
    print(f"Packaged {manifest['name']} {version} in {destination}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("Usage: python3 scripts/package.py PATH/TO/extension.zip")
    package(Path(sys.argv[1]))
