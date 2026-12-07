export const STORY_STAGES = ['guide', 'museum', 'imperial', 'tram', 'return', 'complete'] as const;
export type StoryStage = typeof STORY_STAGES[number];
export interface StorySave { version: 1; active: boolean; stage: StoryStage }
type Store = Pick<Storage, 'getItem' | 'setItem'>;
export const STORY_KEY = 'vladikavkaz:stories-on-mira:v1';

export function parseStory(raw: string | null): StorySave | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    return value?.version === 1 && typeof value.active === 'boolean' && STORY_STAGES.includes(value.stage)
      ? { version: 1, active: value.active, stage: value.stage } : null;
  } catch { return null; }
}

/** Ordered, idempotent transitions: loading a card cannot skip an objective. */
export class StoryProgress {
  active = false;
  stage: StoryStage = 'guide';
  storageAvailable: boolean;
  private listeners = new Set<() => void>();
  private storage: Store | null;
  constructor(storage: Store | null) {
    this.storage = storage;
    this.storageAvailable = Boolean(storage);
    try { const saved = parseStory(storage?.getItem(STORY_KEY) ?? null); if (saved) Object.assign(this, saved); }
    catch { this.storageAvailable = false; }
  }
  subscribe(listener: () => void) { this.listeners.add(listener); return () => this.listeners.delete(listener); }
  snapshot(): StorySave { return { version: 1, active: this.active, stage: this.stage }; }
  private changed() {
    try { this.storage?.setItem(STORY_KEY, JSON.stringify(this.snapshot())); } catch { this.storageAvailable = false; }
    this.listeners.forEach(listener => listener());
  }
  start() { this.active = true; if (this.stage === 'complete') this.stage = 'guide'; this.changed(); }
  disable() { this.active = false; this.changed(); }
  advance(expected: StoryStage) {
    if (!this.active || this.stage !== expected || expected === 'complete') return false;
    this.stage = STORY_STAGES[STORY_STAGES.indexOf(expected) + 1]; this.changed(); return true;
  }
}
