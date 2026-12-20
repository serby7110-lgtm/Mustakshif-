import test from 'node:test';
import assert from 'node:assert/strict';
import { groupProseRuns } from '../src/utils/proseFlow';

test('merges consecutive plain paragraphs into one continuous prose run', () => {
  const blocks = [
    { type: 'p', text: 'الأولى.' },
    { type: 'p', text: 'الثانية.' },
    { type: 'p', text: 'الثالثة.' },
  ];
  const groups = groupProseRuns(blocks, (b) => b.type === 'p');
  assert.equal(groups.length, 1);
  assert.equal(groups[0].kind, 'prose');
  if (groups[0].kind === 'prose') {
    assert.deepEqual(
      groups[0].items.map((x) => x.index),
      [0, 1, 2]
    );
  }
});

test('splits prose runs around note, quran, verse, and break callouts', () => {
  const blocks = [
    { type: 'p', text: 'أ' },
    { type: 'p', text: 'ب' },
    { type: 'note', text: 'ملاحظة' },
    { type: 'p', text: 'ج' },
    { type: 'quran', text: 'آية' },
    { type: 'p', text: 'د' },
    { type: 'p', text: 'هـ' },
  ];
  const groups = groupProseRuns(blocks, (b) => b.type === 'p');
  assert.equal(groups.length, 5);
  assert.deepEqual(
    groups.map((g) => (g.kind === 'prose' ? `prose:${g.items.length}` : `block:${g.item.type}`)),
    ['prose:2', 'block:note', 'prose:1', 'block:quran', 'prose:2']
  );
});

test('flushes prose run when shouldBreakAfter returns true (e.g. inline illustration)', () => {
  const blocks = [
    { type: 'p', text: 'أ', hasIll: false },
    { type: 'p', text: 'ب', hasIll: true },
    { type: 'p', text: 'ج', hasIll: false },
  ];
  const groups = groupProseRuns(
    blocks,
    (b) => b.type === 'p',
    (b) => b.hasIll
  );
  assert.equal(groups.length, 2);
  assert.deepEqual(
    groups.map((g) => (g.kind === 'prose' ? g.items.map((x) => x.index) : [g.index])),
    [[0, 1], [2]]
  );
});
