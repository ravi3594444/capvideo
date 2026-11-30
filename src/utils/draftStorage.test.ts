import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_STYLE_CONFIG } from './captions';
import { DRAFT_STORAGE_KEY, loadLocalDraft, loadRecentDrafts, saveLocalDraft, type StudioDraft } from './draftStorage';

function withDraftStorage(check: (storage: Map<string, string>) => void) {
  const storage = new Map<string, string>();
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      localStorage: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, content: string) => storage.set(key, content),
      },
    },
  });
  try {
    check(storage);
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
}

function draft(id?: string): StudioDraft {
  return {
    id,
    projectTitle: 'Untitled Reel',
    aspect: 'r916',
    language: 'en-US',
    loopClip: false,
    styleConfig: DEFAULT_STYLE_CONFIG,
    captions: [],
    updatedAt: 100,
  };
}

test('a fresh Studio leaves the last draft available, including drafts saved without an ID', () => {
  withDraftStorage((storage) => {
    const legacy = { ...draft(), captions: [{ id: 'cue-1', start: 0, end: 1, text: 'Saved captions' }] };
    storage.set(DRAFT_STORAGE_KEY, JSON.stringify(legacy));

    saveLocalDraft(draft('fresh-workspace'));
    assert.equal(storage.get(DRAFT_STORAGE_KEY), JSON.stringify(legacy));
    const [saved] = loadRecentDrafts();
    assert.ok(saved.id);
    assert.deepEqual(saved.captions, legacy.captions);

    saveLocalDraft({ ...draft('fresh-workspace'), projectTitle: 'New project', updatedAt: 200 });
    assert.deepEqual(loadRecentDrafts().map(item => item.id), ['fresh-workspace', saved.id]);
    assert.deepEqual(loadRecentDrafts()[1].captions, legacy.captions);
  });
});

test('clearing the last caption of a restored draft does not bring back its archived copy', () => {
  withDraftStorage(() => {
    const original = { ...draft('original'), captions: [{ id: 'cue-1', start: 0, end: 1, text: 'Old caption' }] };
    const other = { ...draft('other'), projectTitle: 'Another project', updatedAt: 200 };
    saveLocalDraft(original);
    saveLocalDraft(other);
    saveLocalDraft({ ...original, updatedAt: 300 });
    saveLocalDraft({ ...draft('original'), updatedAt: 400 });
    assert.deepEqual(loadLocalDraft()?.captions, []);
    assert.deepEqual(loadRecentDrafts().map(item => item.id), ['other']);

    saveLocalDraft({ ...other, updatedAt: 500 });
    assert.deepEqual(loadRecentDrafts().map(item => item.id), ['other']);
  });
});
