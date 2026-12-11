import io
import os
import sys
from pathlib import Path

from PIL import Image


def main() -> int:
    if len(sys.argv) == 4 and sys.argv[1] == "--batch":
        source_dir, output_dir = map(Path, sys.argv[2:])
        output_dir.mkdir(parents=True, exist_ok=True)
        for source in source_dir.glob("*.dds"):
            save_png(source, output_dir / source.with_suffix(".png").name)
        return 0

    output_path = find_output_path(sys.argv[1:])
    if output_path is None:
        print("magick DDS shim could not find an output path", file=sys.stderr)
        return 2

    data = sys.stdin.buffer.read()
    if not data:
        print("magick DDS shim received no DDS input", file=sys.stderr)
        return 1

    output_dir = os.path.dirname(output_path)
    if output_dir:
        os.makedirs(output_dir, exist_ok=True)
    save_png(io.BytesIO(data), output_path)
    return 0


def save_png(source, output_path) -> None:
    with Image.open(source) as image:
        if image.mode in ("RGB", "RGBA"):
            image.save(output_path, "PNG")
        else:
            image.convert("RGBA").save(output_path, "PNG")


def find_output_path(args: list[str]) -> str | None:
    for arg in reversed(args):
        if arg.startswith("-") or arg == "dds:-" or arg == "100%":
            continue
        if arg.lower().startswith("png:"):
            return arg[4:]
        return arg
    return None


if __name__ == "__main__":
    raise SystemExit(main())
