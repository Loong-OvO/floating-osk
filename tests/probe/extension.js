// SPDX-License-Identifier: GPL-2.0-or-later
import Shell from 'gi://Shell';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Clutter from 'gi://Clutter';
import St from 'gi://St';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
const uuid = 'floating-osk@loong.local';
const now = () => GLib.get_monotonic_time();
const log = msg => console.log('OSKTEST ' + msg);
const wait = ms => new Promise(resolve => GLib.timeout_add_once(GLib.PRIORITY_DEFAULT,ms,resolve));
function check(cond, title) {
    log(`${cond ? 'OK' : 'FAIL'} ${title}`);
    if (!cond) throw new Error(title);
}
const center = a => {
    const [x,y] = a.get_transformed_position(), [w,h] = a.get_transformed_size();
    return [Math.round(x+w/2), Math.round(y+h/2)];
};
const pos = a => a ? [...a.get_transformed_position(), ...a.get_transformed_size()].map(Math.round).join(',') : 'none';
const text = file => GLib.file_test(file, GLib.FileTest.EXISTS) ? new TextDecoder().decode(GLib.file_get_contents(file)[1]) : '';
async function shot(name) {
    const stream = Gio.File.new_for_path('/shots/'+name+'.png').replace(null,false,Gio.FileCreateFlags.NONE,null);
    await new Shell.Screenshot().screenshot(false,stream);
    stream.close(null);
}
async function test() {
    await wait(1700); Main.overview.hide(); await wait(550);
    const manager = Main.extensionManager;
    const ext = () => manager.lookup(uuid).stateObj;
    const panel = () => ext()?.panel;
    const kbd = () => Main.keyboard.keyboardActor;
    const key = label => kbd()._currentPage.get_children().find(k => k.keyButton?.label === label)?.keyButton;
    const box = Main.layoutManager.keyboardBox;
    const bottom = Main.keyboard._bottomDragGesture;
    const m = Main.layoutManager.primaryMonitor, W=m.width, H=m.height;
    const touch = global.stage.context.get_backend().get_default_seat().create_virtual_device(Clutter.InputDeviceType.TOUCHSCREEN_DEVICE);
    const down = (x,y) => touch.notify_touch_down(now(),0,x,y);
    const up = () => touch.notify_touch_up(now(),0);
    async function swipe(x,y,dx,dy,n=9) {
        down(x,y); await wait(38);
        for (let i=1; i<=n; i++) {
            touch.notify_touch_motion(now(),0,Math.round(x+dx*i/n),Math.round(y+dy*i/n));
            await wait(24);
        }
        up(); await wait(380);
    }
    async function tap(a) {
        check(a?.mapped, 'target mapped');
        down(...center(a)); await wait(68); up(); await wait(330);
    }
    function diag() {
        const p=panel();
        log(`keyboard ${pos(kbd())}; box ${pos(box)}; bar ${pos(p?.bar)}; grip ${pos(p?.move)}; resize ${pos(p?.resize)}; q ${pos(key('q'))}; rect ${JSON.stringify(p?.rect)}`);
    }
    log(`stage ${W}x${H}, scale ${St.ThemeContext.get_for_stage(global.stage).scale_factor}`);
    check(!!panel() && panel().keyboard === kbd(), 'native actor attached');
    log(`initial: visible=${kbd().visible}, mapped=${kbd().mapped}, box=${box.visible} opacity=${kbd().opacity}`); diag();
    check(kbd().get_transformed_position()[1] >= H || !kbd().mapped, 'initially offscreen');
    Gio.Subprocess.new(['python','-B','/client.py'],Gio.SubprocessFlags.NONE);
    await wait(1050);
    const win = global.display.focus_window;
    check(win?.title?.startsWith('Floating OSK'),'GTK focused');
    kbd().close(true); await wait(480);
    await swipe(W/2,H-2,0,-170); await wait(430);
    diag();
    check(Main.keyboard.visible && bottom === Main.keyboard._bottomDragGesture, 'native bottom swipe');
    check(panel().floating && kbd().width < W, 'floating by default');
    await shot('initial');
    const initial = panel().rect;
    await swipe(...center(panel().move),-110,-140); diag();
    check(panel().rect.y < initial.y - 65 && panel().rect.x < initial.x - 55, 'touch drag');
    const moved = panel().rect;
    await swipe(...center(panel().resize),100,0); diag();
    check(panel().rect.w > moved.w + 40, 'touch resize');
    await shot('resized');
    await tap(key('q'));
    check(text('/tmp/client-text') === 'q', 'native key reaches Wayland GTK');
    await tap(panel().toggle); diag();
    check(!panel().floating && kbd().width === W, 'dock');
    check(kbd().translation_x === 0 && center(kbd())[1] > H/2 && box.reactive, 'native bottom alignment');
    await shot('docked');
    await tap(panel().toggle); diag();
    check(panel().floating && panel().rect.w > moved.w + 40, 'float again');
    const saved = panel().settings.get_value(panel().profile).deepUnpack();
    check(Math.abs(saved[2] * W - panel().rect.w) <= 1, 'width persisted');
    const p = panel();
    const resizedWidth = p.rect.w;
    if (manager.lookup('terminal-row@loong.local')) {
        for (const label of ['Ctrl', 'Shift', 'v']) await tap(key(label));
        check(text('/tmp/terminal-chord').toLowerCase() === 'v', 'GTK receives Ctrl+Shift+V');
        check(kbd()._modifiers.size === 0, 'modifiers released');
    }
    await tap(key('w'));
    check(text('/tmp/client-text') === 'qw', 'typed after mode switch');
    let picked = false;
    Main.keyboard.addSuggestion('测试', () => { picked=true; });
    await wait(260); await tap(kbd()._suggestions.get_last_child());
    check(picked, 'native candidate button uses original callback');
    Main.keyboard.resetSuggestions();
    const hide = kbd()._currentPage.get_children().find(k =>
        k.keyButton?.get_child()?.icon_name === 'osk-hide-symbolic');
    await tap(hide?.keyButton); await wait(270);
    check(!Main.keyboard.visible && !box.visible, 'hide with native button');
    await swipe(W/2,H-2,0,-155); await wait(280);
    check(Main.keyboard.visible && panel().rect.w === resizedWidth, 'reopen');
    const originalY = win.get_frame_rect().y;
    p.manual = false;
    kbd().setCursorLocation(win, W/2, H-78, 2, 18);
    await wait(425);
    check(!kbd()._focusWindow && originalY === win.get_frame_rect().y, 'no app lift');
    const before = p.rect;
    kbd().setCursorLocation(win,before.x+30,before.y+8,2,12); await wait(260);
    check(p.rect.y !== before.y, 'avoid text cursor');
    check(JSON.stringify(p.settings.get_value(p.profile).deepUnpack()) === JSON.stringify(saved), 'avoidance does not rewrite layout');
    const [ax,ay] = center(p.move);
    await swipe(ax,ay,18-ax,52-ay);
    check(p.rect.x === p.rect.left && p.rect.y === p.rect.top, 'clamp top left');
    await tap(key('a'));
    check(text('/tmp/client-text') === 'qwa', 'key at edge reaches GTK');
    const resizeFrom = p.rect.w;
    await swipe(...center(p.resize),-240,0);
    check(p.rect.w < resizeFrom - 65, 'shrink');
    await shot('small');
    await tap(key('s'));
    check(text('/tmp/client-text') === 'qwas', 'small keyboard hit testing');
    const pref = p.settings.get_value(p.profile).deepUnpack();
    const sameK = kbd();
    await manager.disableExtension(uuid); await wait(450);
    check(kbd() === sameK && !kbd().has_style_class_name('fosk-floating') &&
        !Object.hasOwn(kbd(), '_relayout') && box.reactive && box.translation_y === 0 &&
        kbd().width === W && kbd().translation_x === 0, 'disable restores live native layout');
    await manager.enableExtension(uuid); await wait(450);
    check(kbd() === sameK && panel().floating && panel().bar.mapped, 'enabled again');
    check(JSON.stringify(panel().position) === JSON.stringify(pref), 'restored layout');
    kbd().close(true); await wait(440);
    const a11y = new Gio.Settings({schema_id:'org.gnome.desktop.a11y.applications'});
    // The last device was a touchscreen; a touch-only seat auto-enables
    // the keyboard even when the accessibility switch is off.
    const pointer = global.stage.context.get_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    pointer.notify_absolute_motion(now(), W/2, 100);
    await wait(280);
    a11y.set_boolean('screen-keyboard-enabled',false); await wait(420);
    log(`teardown: keyboard=${!!kbd()} panel=${!!panel()} touch=${Main.keyboard._lastDeviceIsTouchscreen()}`);
    check(!kbd() && !panel(), 'teardown when keyboard removed');
    a11y.set_boolean('screen-keyboard-enabled',true); await wait(525);
    check(!!kbd() && panel()?.keyboard === kbd(), 'new keyboard reattached');
    await swipe(W/2,H-2,0,-165); await wait(360);
    check(kbd().visible && panel().bar.mapped, 'new keyboard visible');
    check(!Main.overview.visible && global.display.focus_window === win, 'GTK still focused after seat change');
    await tap(key('d'));
    check(text('/tmp/client-text') === 'qwasd', 'GTK after keyboard rebuild');
    await tap(panel().toggle);
    await manager.disableExtension(uuid); await wait(330);
    await manager.enableExtension(uuid); await wait(520);
    check(!panel().floating && box.width === W, 'docked choice persisted');
    await tap(panel().toggle);
    check(panel().floating && !kbd()._focusWindow, 'back to floating');
    log('DONE');
}
export default class Probe extends Extension {
    enable() {
        // Shell rebases later extensions on disable. Do not create a second
        // virtual touchscreen or a second application on probe re-enable.
        if (this.started) return;
        this.started = true;
        test().catch(e => log('FAIL '+e.message+' '+e.stack))
            .finally(() => GLib.timeout_add_once(GLib.PRIORITY_DEFAULT,250,()=>global.context.terminate()));
    }
    disable() {}
}
