import test from 'node:test';
import assert from 'node:assert/strict';
import {stickVector} from '../src/touch-3d.ts';

test('stick deadzone, analog strength and diagonal clamp',()=>{
 assert.deepEqual(stickVector(0,0,40),{x:0,y:0});
 assert.deepEqual(stickVector(2,0,40),{x:0,y:0});
 const half=stickVector(20,0,40);assert.ok(half.x>0&&half.x<1);assert.equal(half.y,0);
 const diagonal=stickVector(100,-100,40);assert.ok(Math.abs(Math.hypot(diagonal.x,diagonal.y)-1)<1e-9);assert.ok(diagonal.x>0&&diagonal.y<0);
});
