# SPDX-License-Identifier: GPL-2.0-or-later
import gi
from pathlib import Path
gi.require_version('Gtk', '3.0')
from gi.repository import Gtk, Gdk, GLib
win = Gtk.Window(title='Floating OSK • Input test')
win.set_default_size(620, 280)
box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=18, margin=24)
box.pack_start(Gtk.Label(label='Floating OSK', xalign=0), False, False, 0)
entry = Gtk.Entry()
box.pack_start(entry, False, False, 0)
win.add(box)

def typed(widget):
    Path('/tmp/client-text').write_text(widget.get_text())
    print('OSKGTK TEXT', widget.get_text(), flush=True)

def key(_window, e):
    if e.state & Gdk.ModifierType.CONTROL_MASK and e.state & Gdk.ModifierType.SHIFT_MASK:
        Path('/tmp/terminal-chord').write_text(Gdk.keyval_name(e.keyval))
    return False

entry.connect('changed', typed)
win.connect('key-press-event', key)
win.show_all()
entry.grab_focus()
win.present()
GLib.timeout_add_seconds(44, Gtk.main_quit)
Gtk.main()
