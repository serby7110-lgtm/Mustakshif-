/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Groups consecutive plain-text prose items into a single continuous flowing run
 * while keeping callout blocks (note, quran, verse, break) and illustrated breaks separate.
 */

export interface ProseRunItem<T> {
  item: T;
  index: number;
}

export type ProseFlowGroup<T> =
  | { kind: 'prose'; items: Array<ProseRunItem<T>> }
  | { kind: 'block'; item: T; index: number };

export function groupProseRuns<T>(
  items: readonly T[],
  isProseItem: (item: T, index: number) => boolean,
  shouldBreakAfter?: (item: T, index: number) => boolean
): Array<ProseFlowGroup<T>> {
  const groups: Array<ProseFlowGroup<T>> = [];
  let currentProse: Array<ProseRunItem<T>> = [];

  const flushProse = () => {
    if (currentProse.length > 0) {
      groups.push({ kind: 'prose', items: currentProse });
      currentProse = [];
    }
  };

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (isProseItem(item, i)) {
      currentProse.push({ item, index: i });
      if (shouldBreakAfter && shouldBreakAfter(item, i)) {
        flushProse();
      }
    } else {
      flushProse();
      groups.push({ kind: 'block', item, index: i });
    }
  }

  flushProse();
  return groups;
}
