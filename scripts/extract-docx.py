#!/usr/bin/env python3
"""Extract plain text paragraphs from a .docx file."""
import sys
import xml.etree.ElementTree as ET

W_NS = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"


def extract(path: str) -> list[str]:
    tree = ET.parse(path)
    root = tree.getroot()
    paras: list[str] = []
    for p in root.iter(f"{W_NS}p"):
        texts = [t.text or "" for t in p.iter(f"{W_NS}t")]
        line = "".join(texts).strip()
        if line:
            paras.append(line)
    return paras


if __name__ == "__main__":
    src = sys.argv[1]
    out = sys.argv[2] if len(sys.argv) > 2 else None
    paras = extract(src)
    text = "\n\n".join(paras)
    if out:
        with open(out, "w", encoding="utf-8") as f:
            f.write(text)
        print(f"Wrote {len(paras)} paragraphs to {out}")
    else:
        sys.stdout.reconfigure(encoding="utf-8")
        print(text)
