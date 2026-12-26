# Floating OSK · 悬浮键盘

给 **GNOME Shell 51** 的原生屏幕键盘加一条操作栏。保留原生按键、输入源、候选词和底边上滑，不替换输入法，不修改系统文件。扩展只处理位置和大小，不记录键入的内容。

![原生屏幕键盘悬浮在 GTK 测试窗口前](docs/floating.png)

图中额外的 Esc、Tab、Ctrl 等按键来自独立的 Terminal Row 扩展，使用 Floating OSK 不需要它。

## 怎么用

- **移动**：从键盘顶部的横条拖到想要的位置。
- **缩放**：按住右上角的斜箭头，向右拖放大，向左拖缩小。
- **停靠**：点左上角「停靠」回到底部，点上沿的「悬浮」切回来。收起仍用原来的键盘按钮。

默认悬浮。横屏和竖屏分别保存位置和大小，停靠选择两种方向共用。如果应用提供光标位置且上下有空间，悬浮键盘会临时让开。手动拖动后，本次显示以你放的位置为准。

## 安装与回退

先确认 GNOME 自带屏幕键盘能正常唤出。构建需要 Python 3 和 `glib-compile-schemas`。在仓库根目录以普通用户运行：

```sh
python3 scripts/pack.py
gnome-extensions install dist/floating-osk@loong.local.shell-extension.zip
```

首次安装后正常注销、登录一次，让 Shell 发现新扩展，再运行：

```sh
gnome-extensions enable floating-osk@loong.local
gnome-extensions info floating-osk@loong.local
```

确认状态为 `ACTIVE`。要恢复原始键盘，执行 `gnome-extensions disable floating-osk@loong.local`。停用保留布局偏好。安装命令不会强行覆盖已有版本。

## 测试

`node tests/geometry.mjs` 检查布局、边界和光标避让，无需 npm 依赖。集成测试在 GNOME Shell 51.2 / Wayland 上运行，需要合并的 `/usr`、Bubblewrap、D-Bus、GSettings、Python / PyGObject 和 GTK 3。以普通用户运行，不要将 `tests/probe` 装到日常会话。

```sh
bash tests/run.sh 1500x1060
bash tests/run.sh 1060x1500
# 先打包，再在独立 HOME 内安装该 ZIP，并开启动画测试
BUNDLE="$PWD/dist/floating-osk@loong.local.shell-extension.zip" ANIMATIONS=true bash tests/run.sh 1500x1060
```

沙盒用独立的会话总线、无头 Shell 和虚拟触摸设备，检查底边手势、拖动、缩放、停靠、GTK 文本输入、候选按钮回调、停启还原和键盘重建。可选 `TERMINAL_ROW`、`TABLET_SPACES` 分别传入对应扩展目录的绝对路径，只读挂载；`OUT` 指向测试日志与截图的输出目录。测试用候选按钮不等同于实际中文输入法联调。

维护时注意：`extension.js` 用到了 Shell 51 的私有键盘接口，升级 Shell 前要复核 `_setupKeyboard`、`_relayout`、`setCursorLocation` 和 `keyboardBox`，并重新跑横竖屏测试。几何计算独立在 `geometry.js`，位置按剩余可移动距离归一化。

## 许可

[GPL-2.0-or-later](LICENSE)
