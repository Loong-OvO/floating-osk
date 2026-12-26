#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-2.0-or-later
"""Build the GNOME extension without bundling test code or state."""
import hashlib
import json
import subprocess
import tempfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
meta = json.loads((ROOT / 'metadata.json').read_bytes())
output = ROOT / 'dist' / (meta['uuid'] + '.shell-extension.zip')
output.parent.mkdir(exist_ok=True)
files = {name: (ROOT / name).read_bytes() for name in (
    'extension.js', 'geometry.js', 'stylesheet.css', 'metadata.json', 'LICENSE',
    'schemas/' + meta['settings-schema'] + '.gschema.xml')}
with tempfile.TemporaryDirectory() as work:
    subprocess.run(['glib-compile-schemas', '--strict', '--targetdir', work,
                    str(ROOT / 'schemas')], check=True)
    files['schemas/gschemas.compiled'] = (Path(work) / 'gschemas.compiled').read_bytes()
with zipfile.ZipFile(output, 'w') as z:
    for name, data in sorted(files.items()):
        entry = zipfile.ZipInfo(name, (2000, 1, 1, 0, 0, 0))
        entry.external_attr = 0o100644 << 16
        z.writestr(entry, data, compress_type=zipfile.ZIP_DEFLATED)
with zipfile.ZipFile(output) as z:
    assert z.testzip() is None and sorted(z.namelist()) == sorted(files)
print(hashlib.sha256(output.read_bytes()).hexdigest(), output)
