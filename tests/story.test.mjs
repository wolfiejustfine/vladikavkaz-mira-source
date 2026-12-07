import test from 'node:test';
import assert from 'node:assert/strict';
import { StoryProgress, STORY_STAGES, STORY_KEY, parseStory } from '../src/story-progress.ts';

const memory = () => {
  const values = new Map();
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
};

test('objectives advance in order, once; a distant or repeated action cannot skip a stage', () => {
  const progress = new StoryProgress(memory());
  assert.equal(progress.advance('guide'), false);
  progress.start();
  assert.equal(progress.advance('imperial'), false);
  for (const stage of STORY_STAGES.slice(0, -1)) {
    assert.equal(progress.advance(stage), true);
    assert.equal(progress.advance(stage), false);
  }
  assert.equal(progress.stage, 'complete');
  assert.equal(progress.advance('complete'), false);
});

test('saved step is restored and disabling free roam preserves the checkpoint', () => {
  const storage = memory(), first = new StoryProgress(storage);
  first.start(); first.advance('guide'); first.advance('museum'); first.disable();
  const restored = new StoryProgress(storage);
  assert.equal(restored.active, false); assert.equal(restored.stage, 'imperial');
  restored.start(); assert.equal(restored.stage, 'imperial');
  assert.equal(JSON.parse(storage.getItem(STORY_KEY)).active, true);
});

test('invalid saves and blocked browser storage do not prevent playing', () => {
  for (const value of ['{', '{"version":1,"active":true,"stage":"unknown"}', '{"version":1,"active":"yes","stage":"guide"}', '{"version":2,"active":true,"stage":"complete"}']) {
    assert.equal(parseStory(value), null);
  }
  const storage = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('quota'); } };
  const progress = new StoryProgress(storage);
  progress.start(); progress.advance('guide');
  assert.equal(progress.stage, 'museum'); assert.equal(progress.storageAvailable, false);
});

test('a completed episode can be replayed, while an unfinished one resumes', () => {
  const progress = new StoryProgress(null);
  progress.start(); progress.advance('guide'); progress.start(); assert.equal(progress.stage, 'museum');
  for (const stage of STORY_STAGES.slice(1, -1)) progress.advance(stage);
  assert.equal(progress.stage, 'complete'); progress.start(); assert.equal(progress.stage, 'guide');
});
