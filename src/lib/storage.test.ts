import { describe, expect, it } from 'vitest';
import { EMPTY_FILTER } from './filter.ts';
import type { SessionSummary } from './session.ts';
import {
  type AppData,
  addHistory,
  DEFAULT_DATA,
  exportData,
  importData,
  loadData,
  saveData,
} from './storage.ts';

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length() {
    return this.map.size;
  }
  clear() {
    this.map.clear();
  }
  getItem(key: string) {
    return this.map.get(key) ?? null;
  }
  key(i: number) {
    return [...this.map.keys()][i] ?? null;
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
  setItem(key: string, value: string) {
    this.map.set(key, value);
  }
}

const sample: AppData = {
  progress: {
    stats: {
      'design-security-001': { correct: 2, wrong: 3, lastResult: 'wrong', lastAnsweredAt: 5 },
    },
    marked: ['store-selection-002'],
  },
  session: null,
  history: [{ mode: 'exam', startedAt: 1, finishedAt: 2, total: 50, correct: 36 }],
  prefs: { filter: { ...EMPTY_FILTER, domains: ['store'], minWrong: 2 }, count: 20 },
};

/**
 * 以前の版が保存したデータ（sample と同じ内容）。保存データの形式を変えても、利用者の端末に残っているこの形式を読み込めるようにする。
 * 型から作ると形式の変更に追従してしまうため、保存される JSON のとおりに書く。
 */
const savedByEarlierVersion = {
  progress: {
    stats: {
      'design-security-001': { correct: 2, wrong: 3, lastResult: 'wrong', lastAnsweredAt: 5 },
    },
    marked: ['store-selection-002'],
  },
  session: null,
  history: [{ mode: 'exam', startedAt: 1, finishedAt: 2, total: 50, correct: 36 }],
  prefs: {
    filter: {
      domains: ['store'],
      services: [],
      markedOnly: false,
      minWrong: 2,
      unansweredOnly: false,
    },
    count: 20,
  },
};

/** このアプリが保存・書き出しする途中の回。保存される JSON のとおりに書く。 */
const savedSessions = {
  練習の途中: {
    mode: 'practice',
    questionIds: ['design-security-001', 'store-selection-002'],
    choiceOrder: {
      'design-security-001': ['c', 'a', 'd', 'b'],
      'store-selection-002': ['b', 'd', 'a', 'c'],
    },
    answers: { 'design-security-001': ['c'] },
    results: { 'design-security-001': true },
    index: 1,
    startedAt: 1000,
  },
  // 複数選択の問題で選択をすべて外すと、回答は空の配列になる
  模擬試験の途中: {
    mode: 'exam',
    questionIds: ['design-security-001', 'store-selection-002'],
    choiceOrder: {
      'design-security-001': ['c', 'a', 'd', 'b'],
      'store-selection-002': ['b', 'd', 'a', 'c'],
    },
    answers: { 'design-security-001': ['a', 'c'], 'store-selection-002': [] },
    results: {},
    index: 0,
    startedAt: 1000,
    deadline: 7201000,
  },
  採点した模擬試験: {
    mode: 'exam',
    questionIds: ['design-security-001'],
    choiceOrder: { 'design-security-001': ['c', 'a', 'd', 'b'] },
    answers: { 'design-security-001': ['a'] },
    results: { 'design-security-001': false },
    index: 0,
    startedAt: 1000,
    deadline: 7201000,
    finishedAt: 5000,
  },
};

const exportedWith = (session: unknown) =>
  JSON.stringify({ app: 'pde-quiz', version: 1, ...savedByEarlierVersion, session });

describe('loadData / saveData', () => {
  it('保存したデータを、次回の起動時に同じ内容で読み込む', () => {
    const storage = new MemoryStorage();
    expect(saveData(sample, storage)).toBe(true);
    expect(loadData(storage)).toEqual(sample);
  });

  it('以前の版が保存したデータを、同じ内容で読み込む', () => {
    const storage = new MemoryStorage();
    storage.setItem('pde-quiz:v1', JSON.stringify(savedByEarlierVersion));
    expect(loadData(storage)).toEqual(sample);
  });

  it('保存データがない・壊れている場合は、初期状態で起動する', () => {
    const storage = new MemoryStorage();
    expect(loadData(storage)).toEqual(DEFAULT_DATA);
    storage.setItem('pde-quiz:v1', '{壊れたJSON');
    expect(loadData(storage)).toEqual(DEFAULT_DATA);
  });

  it('保存領域が使えない場合も、例外を出さずに初期状態で起動する', () => {
    const broken = new MemoryStorage();
    broken.getItem = () => {
      throw new Error('denied');
    };
    broken.setItem = () => {
      throw new Error('quota');
    };
    expect(loadData(broken)).toEqual(DEFAULT_DATA);
    expect(saveData(sample, broken)).toBe(false);
  });
});

describe('exportData / importData', () => {
  it('書き出したデータを読み込むと、元のデータに戻る', () => {
    const result = importData(exportData(sample, 0));
    expect(result).toEqual({ ok: true, data: sample });
  });

  it('以前の版で書き出したファイルを、同じ内容で読み込む', () => {
    const file = {
      app: 'pde-quiz',
      version: 1,
      exportedAt: '2026-01-01T00:00:00.000Z',
      ...savedByEarlierVersion,
    };
    expect(importData(JSON.stringify(file))).toEqual({ ok: true, data: sample });
  });

  // 読み込めなかった理由は、データの画面にそのまま表示する
  it('JSON でないデータは読み込まず、JSON として読み込めなかったと知らせる', () => {
    expect(importData('hello')).toEqual({
      ok: false,
      message: 'JSON として読み込めませんでした。',
    });
  });

  it('このアプリ以外で作られたデータは読み込まず、このアプリのデータではないと知らせる', () => {
    expect(importData(JSON.stringify({ ...sample, app: 'other', version: 1 }))).toEqual({
      ok: false,
      message: 'このアプリで書き出したデータではありません。',
    });
  });

  it('成績の値が不正なデータは読み込まず、形式が正しくないと知らせる', () => {
    const bad = JSON.parse(exportData(sample, 0));
    bad.progress.stats['design-security-001'].wrong = -1;
    expect(importData(JSON.stringify(bad))).toEqual({
      ok: false,
      message: 'データの形式が正しくありません。',
    });
  });
});

describe('途中の回の読み込み', () => {
  it.each(Object.entries(savedSessions))(
    '%s：保存したデータ・書き出したデータを、同じ内容で読み込む',
    (_, session) => {
      const storage = new MemoryStorage();
      storage.setItem('pde-quiz:v1', JSON.stringify({ ...savedByEarlierVersion, session }));
      expect(loadData(storage)).toEqual({ ...sample, session });
      expect(importData(exportedWith(session))).toEqual({ ok: true, data: { ...sample, session } });
    },
  );

  // 画面は、問題ID・選択肢の記号を文字列の配列、正誤を真偽値、時刻を数値として扱う
  const valid = savedSessions.採点した模擬試験;
  it.each([
    ['出題モードが練習・模擬試験のどちらでもない', { mode: 'review' }],
    ['問題IDの一覧が配列でない', { questionIds: 'design-security-001' }],
    ['問題IDに文字列でないものがある', { questionIds: ['design-security-001', 2] }],
    ['選択肢の表示順が配列でない', { choiceOrder: { 'design-security-001': 'cadb' } }],
    [
      '選択肢の表示順に文字列でないものがある',
      { choiceOrder: { 'design-security-001': ['c', 1] } },
    ],
    ['回答が配列でない（null）', { answers: { 'design-security-001': null } }],
    ['回答が配列でない（文字列）', { answers: { 'design-security-001': 'a' } }],
    ['回答に文字列でないものがある', { answers: { 'design-security-001': [1] } }],
    ['正誤が真偽値でない', { results: { 'design-security-001': 'false' } }],
    ['現在の位置が0以上の整数でない', { index: -1 }],
    ['開始時刻が数値でない', { startedAt: '2026-01-01T00:00:00.000Z' }],
    ['制限時刻が数値でない', { deadline: '2026-01-01T02:00:00.000Z' }],
    ['終了時刻が数値でない', { finishedAt: null }],
  ])('%sとき、途中の回は読み込まず、成績などのほかのデータは読み込む', (_, broken) => {
    const session = { ...valid, ...broken };
    const storage = new MemoryStorage();
    storage.setItem('pde-quiz:v1', JSON.stringify({ ...savedByEarlierVersion, session }));
    expect(loadData(storage)).toEqual({ ...sample, session: null });
    expect(importData(exportedWith(session))).toEqual({
      ok: true,
      data: { ...sample, session: null },
    });
  });
});

describe('addHistory', () => {
  it('新しい結果を先頭に追加し、最大30件まで残す', () => {
    const item = (n: number): SessionSummary => ({
      mode: 'practice',
      startedAt: n,
      finishedAt: n,
      total: 10,
      correct: 5,
    });
    let history: SessionSummary[] = [];
    for (let i = 1; i <= 31; i++) history = addHistory(history, item(i));
    expect(history).toHaveLength(30);
    expect(history[0]?.finishedAt).toBe(31);
    expect(history.at(-1)?.finishedAt).toBe(2);
  });
});

describe('出題数の設定', () => {
  it('選べる出題数（3問など）は、保存して次回もそのまま読み込む', () => {
    const storage = new MemoryStorage();
    saveData({ ...sample, prefs: { ...sample.prefs, count: 3 } }, storage);
    expect(loadData(storage).prefs.count).toBe(3);
  });

  it('選べない出題数が保存されていたら、既定の出題数に戻す', () => {
    const storage = new MemoryStorage();
    storage.setItem(
      'pde-quiz:v1',
      JSON.stringify({ ...sample, prefs: { ...sample.prefs, count: 7 } }),
    );
    expect(loadData(storage).prefs.count).toBe(DEFAULT_DATA.prefs.count);
  });
});
