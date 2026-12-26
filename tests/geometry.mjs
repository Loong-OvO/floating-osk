// SPDX-License-Identifier: GPL-2.0-or-later
import assert from 'node:assert/strict';
import {frame, orientation, adjust, avoid} from '../geometry.js';
let count=0;
for (const [width,height,scale] of [[1500,1060,1],[1060,1500,1],[1280,800,1],
    [800,1280,1],[3000,2120,2],[2120,3000,2],[480,640,1]]) {
    const m={width,height};
    assert.equal(orientation(m),width>height?'landscape':'portrait');
    for (const x of [-1,0,0.5,0.9,1.2]) for (const y of [0,0.21,0.89,1]) {
        for (const size of [0,0.51,0.9,1,2,NaN]) {
            const base=frame(m,[x,y,size],scale);
            const fit=r=>{
                assert(r.x >= r.left && r.y >= r.top && r.w>0 && r.h>0);
                assert(r.x+r.w <= width && r.y+r.h <= height);
                count++;
            };
            fit(base);
            for (const [a,b] of [[-10,-4],[-10000,0],[0,-10000],[8000,2500],[0,0]]) {
                for (const resize of [false,true]) {
                    const moved=frame(m,adjust(m,base,resize,a,b,scale),scale);
                    fit(moved);
                    if (!resize) assert.equal(moved.w,base.w);
                    if (!a && !b) assert.deepEqual(moved,base);
                    fit(avoid(moved,{x:moved.x+4,y:moved.y+4,w:1,h:20},12));
                }
            }
        }
    }
}
console.log(`${count} geometry checks passed`);
