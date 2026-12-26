// SPDX-License-Identifier: GPL-2.0-or-later
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';
import {Extension, InjectionManager} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Keyboard} from 'resource:///org/gnome/shell/ui/keyboard.js';
import {adjust, avoid, frame, orientation} from './geometry.js';

const scale = () => St.ThemeContext.get_for_stage(global.stage).scale_factor;
const screen = () => Main.layoutManager.keyboardMonitor;
const center = Clutter.ActorAlign.CENTER;

// The keyboard remains the original Shell actor. Never reparent it, listen to
// the key grid or synthesize input. Only the two dedicated handles get pans.
class FloatingPanel {
    constructor(keyboard, settings, onDestroy) {
        this.keyboard = keyboard;
        this.settings = settings;
        this.regular = keyboard._relayout;
        this.ownLayout = Object.hasOwn(keyboard, '_relayout');
        this.layoutHook = () => this.layout();
        this.box = Main.layoutManager.keyboardBox;
        this.saved = {reactive: this.box.reactive, y: this.box.translation_y,
            x: keyboard.translation_x};
        this.floating = settings.get_boolean('floating');
        this.bar = new St.BoxLayout({style_class: 'fosk-bar',
            text_direction: Clutter.TextDirection.LTR});
        this.toggle = new St.Button({style_class: 'fosk-control fosk-label',
            can_focus: false, button_mask: St.ButtonMask.PRIMARY});
        this.toggle.connect('clicked', () => this.switchMode());
        this.move = new St.Widget({style_class: 'fosk-move', reactive: true,
            x_expand: true, accessible_name: '拖动键盘', layout_manager: new Clutter.BinLayout()});
        this.move.add_child(new St.Widget({style_class: 'fosk-grip', x_align: center, y_align: center}));
        this.resize = new St.Widget({style_class: 'fosk-control', reactive: true,
            accessible_name: '左右拖动调整大小', layout_manager: new Clutter.BinLayout()});
        this.resize.add_child(new St.Icon({icon_name: 'view-fullscreen-symbolic',
            style_class: 'fosk-glyph', x_align: center, y_align: center}));
        this.bar.add_child(this.toggle);
        this.bar.add_child(this.move);
        this.bar.add_child(this.resize);
        this._pan(this.move, false);
        this._pan(this.resize, true);
        keyboard.insert_child_at_index(this.bar, 0);
        keyboard._relayout = this.layoutHook;
        this.destroyId = keyboard.connect('destroy', () => {
            this.dispose(true);
            onDestroy();
        });
        this.visibilityId = keyboard.connect('visibility-changed', () => {
            if (!keyboard.visible) {
                this._end(false);
                this.caret = null;
                this.manual = false;
            }
        });
        this._style();
        if (this.floating)
            keyboard._setFocusWindow(null);
    }

    _style() {
        this.toggle.label = this.floating ? '停靠' : '悬浮';
        this.toggle.accessible_name = this.floating ? '停靠到底部' : '切换为悬浮键盘';
        this.bar.x_align = this.floating ? Clutter.ActorAlign.FILL : center;
        this.resize.visible = this.move.visible = this.floating;
        if (this.floating) {
            this.keyboard.add_style_class_name('fosk-floating');
            this.toggle.remove_style_class_name('fosk-docked');
        } else {
            this.keyboard.remove_style_class_name('fosk-floating');
            this.toggle.add_style_class_name('fosk-docked');
        }
    }

    switchMode() {
        if (this.drag || !this.keyboard)
            return;
        this.floating = !this.floating;
        this.settings.set_boolean('floating', this.floating);
        this._style();
        this.manual = false;
        this.caret = null;
        if (this.floating)
            this.keyboard._setFocusWindow(null);
        this.layout();
        const tracker = this.keyboard._focusTracker;
        if (tracker?.currentWindow) {
            const {x, y, width, height} = tracker.getCurrentRect();
            this.keyboard.setCursorLocation(tracker.currentWindow, x, y, width, height);
        }
    }

    _pan(actor, resize) {
        const gesture = new Clutter.PanGesture();
        gesture.set_min_n_points(1);
        gesture.set_max_n_points(1);
        gesture.set_required_button(1);
        actor.add_action(gesture);
        let start;
        gesture.connect('should-handle-sequence', (_g, event) => {
            if (this.drag)
                return false;
            start = event.get_coords();
            return true;
        });
        gesture.connect('may-recognize', () => !!(this.floating && this.keyboard?.visible &&
            !this.drag && this.rect && screen()));
        gesture.connect('recognize', () => {
            this.drag = {actor, resize, from: this.rect, monitor: screen()};
            actor.add_style_class_name('dragging');
        });
        gesture.connect('pan-update', () => {
            const d = this.drag;
            if (!d || d.actor !== actor || d.monitor !== screen())
                return;
            const point = gesture.get_points()[0];
            if (!start || point === undefined)
                return;
            const [x, y] = gesture.get_point_event(point).get_coords();
            this.manual = true;
            this.position = adjust(d.monitor, d.from, resize, x - start[0], y - start[1], scale());
            this._place();
        });
        for (const event of ['end', 'cancel']) {
            gesture.connect(event, () => {
                if (this.drag?.actor === actor)
                    this._end(event === 'end');
            });
        }
    }

    _end(save) {
        if (!this.drag)
            return;
        this.drag.actor.remove_style_class_name('dragging');
        this.drag = null;
        if (save) {
            this.settings.set_value(this.profile, new GLib.Variant('(ddd)', this.position));
        } else {
            this.position = this.settings.get_value(this.profile).deepUnpack();
            this._place();
        }
    }

    cursor(window, x, y, w, h) {
        const m = screen();
        if (!m || !window || !(h > 0) || !Number.isFinite(x + y + w + h)) {
            this.caret = null;
            return;
        }
        this.caret = {x: x - m.x, y: y - m.y, w, h};
        if (this.keyboard.visible && !this.manual && !this.drag)
            this._place();
    }

    layout() {
        const m = screen();
        const k = this.keyboard;
        if (!m || !k)
            return;
        if (this.monitor !== m || this.profile !== orientation(m)) {
            this._end(false);
            this.monitor = m;
            this.profile = orientation(m);
            this.position = this.settings.get_value(this.profile).deepUnpack();
            this.manual = false;
            this.caret = null;
        }
        if (this.floating) {
            this._place();
        } else {
            this._resetBox();
            k.height = -1;
            this.regular.call(k);
            k.height = Math.min(Math.round(m.height / 2), k.height + 44 * scale());
            this._align();
        }
    }

    _place() {
        const k = this.keyboard;
        const m = screen();
        if (!this.floating || !k || !m || !this.position)
            return;
        const preferred = frame(m, this.position, scale());
        this.rect = avoid(preferred, this.manual ? null : this.caret, 16 * scale());
        const {x, y, w, h} = this.rect;
        // The box sits *below* the monitor. Keep Shell's native keyboard slide
        // (-height … 0) intact. The empty portion of the box must not eat taps.
        this.box.reactive = false;
        this.box.width = w;
        this.box.translation_y = k.visible || k._keyboardRequested || k._gestureInProgress
            ? y + h - m.height : this.saved.y;
        k.translation_x = x;
        if (k.width !== w || k.height !== h)
            k.set_size(w, h);
        this._align();
    }

    _align() {
        const k = this.keyboard;
        if (k.visible && !k.get_transition('translation-y') && !k._gestureInProgress)
            k.translation_y = -k.height;
        Main.layoutManager._queueUpdateRegions?.();
    }

    _resetBox() {
        this.box.translation_y = this.saved.y;
        this.box.reactive = this.saved.reactive;
        if (screen())
            this.box.width = screen().width;
        this.keyboard.translation_x = this.saved.x;
    }

    dispose(destroying = false) {
        const k = this.keyboard;
        if (!k)
            return;
        this.drag = null;
        this._resetBox();
        if (k._relayout === this.layoutHook) {
            if (this.ownLayout)
                k._relayout = this.regular;
            else
                delete k._relayout;
        }
        if (!destroying) {
            k.disconnect(this.visibilityId);
            k.disconnect(this.destroyId);
            this.bar.destroy();
            k.remove_style_class_name('fosk-floating');
            k.height = -1;
            this.regular.call(k);
            this._align();
        }
        this.keyboard = null;
    }
}

export default class FloatingOSK extends Extension {
    enable() {
        this.settings = this.getSettings();
        this.injections = new InjectionManager();
        const owner = this;
        // Hook after construction work: Shell keeps a bound relayout callback
        // until the actor dies. That callback must never bind our override.
        this.injections.overrideMethod(Keyboard.prototype, '_setupKeyboard', original =>
            function (...args) {
                const result = original.apply(this, args);
                owner._attach(this);
                return result;
            });
        this.injections.overrideMethod(Keyboard.prototype, 'setCursorLocation', original =>
            function (...args) {
                const panel = owner.panel;
                if (panel?.keyboard === this && panel.floating) {
                    panel.cursor(...args);
                    return original.call(this, null);
                }
                return original.apply(this, args);
            });
        // An existing keyboard has an already-bound monitors-changed callback.
        this.monitors = Main.layoutManager.connect('monitors-changed', () => {
            if (this.idle)
                return;
            this.idle = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
                this.idle = 0;
                this.panel?.layout();
                return GLib.SOURCE_REMOVE;
            });
        });
        const k = Main.keyboard?.keyboardActor;
        if (k)
            this._attach(k);
    }

    _attach(k) {
        if (this.panel?.keyboard !== k) {
            this.panel?.dispose();
            this.panel = new FloatingPanel(k, this.settings,
                () => { this.panel = null; });
        }
        this.panel.layout();
    }

    disable() {
        if (this.idle)
            GLib.source_remove(this.idle);
        this.idle = 0;
        Main.layoutManager.disconnect(this.monitors);
        this.injections.clear();
        this.panel?.dispose();
        this.panel = this.settings = this.injections = null;
    }
}
