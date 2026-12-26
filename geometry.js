// SPDX-License-Identifier: GPL-2.0-or-later
// Positions describe available travel, not pixels or absolute screen coordinates.
const clamp = (v, low, high) => Math.min(high, Math.max(low, v));
const unit = n => clamp(Number.isFinite(n) ? n : 0.5, 0, 1);
export const orientation = m => m.width > m.height ? 'landscape' : 'portrait';

export function frame(m, position, themeScale = 1) {
    const edge = Math.round(12 * themeScale);
    const top = Math.round(44 * themeScale);
    const area = m.width - 2 * edge;
    const limit = Math.max(1, m.height - top - edge);
    const max = Math.min(area, Math.round(1140 * themeScale));
    const min = Math.min(max, Math.round(520 * themeScale));
    const w = clamp(Math.round(m.width * unit(position[2])), min, max);
    const h = Math.min(limit, Math.round(w * 0.40 + 64 * themeScale));
    return {x: edge + Math.round((area - w) * unit(position[0])),
        y: top + Math.round((limit - h) * unit(position[1])),
        w, h, left: edge, top, dx: area - w, dy: limit - h};
}

export function adjust(m, from, resize, dx, dy, scale) {
    const next = resize ? frame(m, [0, 0, (from.w + dx) / m.width], scale) : from;
    const x = from.x + (resize ? 0 : dx);
    const y = from.y + (resize ? 0 : dy);
    return [next.dx ? unit((x - next.left) / next.dx) : 0.5,
        next.dy ? unit((y - next.top) / next.dy) : 0.5, next.w / m.width];
}

// Find the closest vertical placement that clears a caret. Do not persist it.
export function avoid(rect, caret, gap) {
    if (!caret || caret.x + caret.w + gap < rect.x || caret.x - gap > rect.x + rect.w ||
        caret.y + caret.h + gap < rect.y || caret.y - gap > rect.y + rect.h)
        return rect;
    const choices = [caret.y - rect.h - gap, caret.y + caret.h + gap]
        .filter(y => y >= rect.top && y <= rect.top + rect.dy)
        .sort((a, b) => Math.abs(a - rect.y) - Math.abs(b - rect.y));
    return choices.length ? {...rect, y: Math.round(choices[0])} : rect;
}
