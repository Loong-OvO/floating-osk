#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-2.0-or-later
# GNOME 51, merged /usr. No fallback to a real session.
set -euo pipefail
cd "$(dirname "$0")/.."
repo=$PWD
size=${1:-1500x1060}
[[ $size =~ ^[1-9][0-9]{2,3}x[1-9][0-9]{2,3}$ && $EUID != 0 ]] || exit 2
umask 077
work=$(mktemp -d "${TMPDIR:-/tmp}/fosk.XXXXXXXX")
trap 'rm -rf -- "$work"' EXIT
mkdir -p "$work/plugin/schemas" "$work/shots"
ext=/home/test/.local/share/gnome-shell/extensions
if [[ -n ${BUNDLE:-} ]]; then
    [[ -f $BUNDLE ]] || exit 2
    source_args=(--ro-bind "$BUNDLE" /package.zip)
else
    cp extension.js geometry.js metadata.json stylesheet.css "$work/plugin/"
    cp schemas/*.gschema.xml "$work/plugin/schemas/"
    glib-compile-schemas --strict "$work/plugin/schemas"
    source_args=(--ro-bind "$work/plugin" "$ext/floating-osk@loong.local")
fi
extra=()
if [[ -n ${TERMINAL_ROW:-} ]]; then
    extra+=(--ro-bind "$TERMINAL_ROW" "$ext/terminal-row@loong.local")
fi
if [[ -n ${TABLET_SPACES:-} ]]; then
    extra+=(--ro-bind "$TABLET_SPACES" "$ext/tablet-spaces@loong.local")
fi
rc=0
timeout -k 5 55 bwrap --die-with-parent --new-session --clearenv \
  --unshare-net --unshare-pid --unshare-ipc --ro-bind /usr /usr --ro-bind /etc /etc \
  --symlink usr/lib /lib --symlink usr/bin /bin --symlink usr/bin /sbin \
  --proc /proc --dev /dev --tmpfs /tmp --tmpfs /run --dir /run/user/test \
  --dir /home/test --dir /var/tmp --dir /var/cache --dir /var/lib --dir /shots \
  --setenv PATH /usr/bin --setenv HOME /home/test --setenv USER test \
  --setenv LANG C.UTF-8 --setenv XDG_RUNTIME_DIR /run/user/test \
  --setenv GDK_BACKEND wayland --setenv XDG_SESSION_TYPE wayland \
  --setenv XDG_CURRENT_DESKTOP GNOME --setenv LIBGL_ALWAYS_SOFTWARE 1 \
  --setenv GSETTINGS_BACKEND keyfile --chdir /home/test \
  --bind "$work/shots" /shots \
  "${source_args[@]}" \
  --ro-bind "$repo/tests/probe" "$ext/check-osk@local.test" \
  --ro-bind "$repo/tests/client.py" /client.py \
  --ro-bind "$repo/tests/session.sh" /session.sh "${extra[@]}" \
  bash -ec 'chmod 700 "$XDG_RUNTIME_DIR"; exec dbus-run-session -- bash /session.sh "$@"' \
  _ "$size" "${ANIMATIONS:-false}" >"$work/session.log" 2>&1 || rc=$?
if [[ -n ${OUT:-} ]]; then
    mkdir -p "$OUT"; cp "$work/session.log" "$OUT/"; cp -r "$work/shots" "$OUT/"
fi
python - "$work/session.log" "$rc" <<'PY'
import sys,re
from pathlib import Path
s=Path(sys.argv[1]).read_text(errors='replace')
for line in s.splitlines():
    if re.search('OSKTEST |OSKGTK |JS ERROR|CRITICAL|Gjs-WARNING|[Ee]rror in extension|TypeError|ReferenceError|Geometry|negative content',line):
        print(line[:260])
if int(sys.argv[2]) or 'OSKTEST DONE' not in s or re.search('OSKTEST FAIL|JS ERROR|Gjs-CRITICAL|St-CRITICAL|Clutter-CRITICAL|Gjs-WARNING|[Ee]rror in extension',s):
    print(s[-1700:]);raise SystemExit(1)
PY
