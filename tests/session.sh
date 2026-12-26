#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-2.0-or-later
set -euo pipefail
[[ $HOME == /home/test && $XDG_RUNTIME_DIR == /run/user/test && $GSETTINGS_BACKEND == keyfile && -f /client.py ]] || exit 2
ulimit -c 0
export DBUS_SYSTEM_BUS_ADDRESS="$DBUS_SESSION_BUS_ADDRESS" WAYLAND_DISPLAY=wayland-test LC_ALL=C.UTF-8
if [[ -f /package.zip ]]; then
    [[ $(gnome-extensions install --print-uuid /package.zip) == floating-osk@loong.local ]]
fi
# A new virtual pointer starts at (0,0). Its first motion may activate the
# hot corner, sending the next letter to Overview instead of our GTK entry.
gsettings set org.gnome.desktop.interface enable-hot-corners false
gsettings set org.gnome.desktop.interface enable-animations "$2"
gsettings set org.gnome.desktop.a11y.applications screen-keyboard-enabled true
checks="['check-osk@local.test', 'floating-osk@loong.local']"
for extra in terminal-row tablet-spaces; do
    if [[ -f $HOME/.local/share/gnome-shell/extensions/$extra@loong.local/extension.js ]]; then
        checks="['$extra@loong.local', ${checks:1}"
    fi
done
gsettings set org.gnome.shell enabled-extensions "$checks"
exec timeout -k 3 48 gnome-shell --headless --wayland --virtual-monitor="$1" --no-x11 --wayland-display=wayland-test
