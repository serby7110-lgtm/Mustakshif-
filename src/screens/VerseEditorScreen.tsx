/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Dev-only Verse Editor (/debug/verses)
 * Lists all verse slots across all loaded story packs, lets editors paste exact
 * Arabic verse lines (without auto-correction or normalization), persist drafts
 * in IndexedDB, and export public/content/verses.json.
 */

import React, { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Download, Save } from 'lucide-react';
import {
  getAllVerseSlots,
  loadAllPacks,
  loadVersesOverrides,
  setRuntimeVersesOverrides,
  type PackVerseSlotStatus,
  type StoryPack,
  type VerseOverrideEntry,
} from '../content/storyPackLoader';

export interface VerseEditorScreenProps {
  onBack: () => void;
}

const VERSE_IDB_NAME = 'mustakshif_verse_editor_v1';
const VERSE_IDB_STORE = 'drafts';

interface DraftVerseRecord {
  text: string;
  source: string;
  verified: boolean;
}

function openVerseDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(VERSE_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(VERSE_IDB_STORE)) {
          db.createObjectStore(VERSE_IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readAllDrafts(): Promise<Record<string, DraftVerseRecord>> {
  const db = await openVerseDb();
  if (!db) return {};
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(VERSE_IDB_STORE, 'readonly');
      const store = tx.objectStore(VERSE_IDB_STORE);
      const out: Record<string, DraftVerseRecord> = {};
      const cursorReq = store.openCursor();
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor) {
          out[String(cursor.key)] = cursor.value as DraftVerseRecord;
          cursor.continue();
        } else {
          resolve(out);
        }
      };
      cursorReq.onerror = () => resolve(out);
    } catch {
      resolve({});
    }
  });
}

async function writeDraft(id: string, value: DraftVerseRecord): Promise<void> {
  const db = await openVerseDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(VERSE_IDB_STORE, 'readwrite');
      tx.objectStore(VERSE_IDB_STORE).put(value, id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

/**
 * Parse textarea lines into [hemistich1, hemistich2] pairs WITHOUT modifying
 * any Arabic characters, diacritics (tashkeel), or spelling.
 */
function parseRawVerseTextarea(rawText: string): string[][] {
  const rows = rawText.replace(/\r\n/g, '\n').split('\n');
  const pairs: string[][] = [];
  for (const row of rows) {
    if (row.trim().length === 0) continue;
    const pipeIdx = row.indexOf('|');
    if (pipeIdx === -1) {
      pairs.push([row, '']);
    } else {
      pairs.push([row.slice(0, pipeIdx).replace(/\s+$/, ''), row.slice(pipeIdx + 1).replace(/^\s+/, '')]);
    }
  }
  return pairs;
}

function formatPairsToTextarea(pairs: string[][]): string {
  return pairs.map(([a, b]) => (b ? `${a} | ${b}` : a)).join('\n');
}

export const VerseEditorScreen: React.FC<VerseEditorScreenProps> = ({ onBack }) => {
  const [packs, setPacks] = useState<StoryPack[]>([]);
  const [slots, setSlots] = useState<PackVerseSlotStatus[]>([]);
  const [drafts, setDrafts] = useState<Record<string, DraftVerseRecord>>({});
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    Promise.all([loadAllPacks(), loadVersesOverrides(), readAllDrafts()])
      .then(([loadedPacks, overrides, idbDrafts]) => {
        if (cancelled) return;
        setPacks(loadedPacks);
        const allSlots = getAllVerseSlots(loadedPacks, overrides);
        setSlots(allSlots);
        const initial: Record<string, DraftVerseRecord> = {};
        for (const s of allSlots) {
          initial[s.id] = idbDrafts[s.id] ?? {
            text: formatPairsToTextarea(s.lines),
            source: s.source,
            verified: s.verified,
          };
        }
        setDrafts(initial);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const updateField = (id: string, partial: Partial<DraftVerseRecord>) => {
    setDrafts((prev) => ({
      ...prev,
      [id]: {
        text: prev[id]?.text ?? '',
        source: prev[id]?.source ?? '',
        verified: prev[id]?.verified ?? false,
        ...partial,
      },
    }));
  };

  const handleSaveSlot = async (id: string) => {
    const rec = drafts[id];
    if (!rec) return;
    await writeDraft(id, rec);

    const nextOverrides: Record<string, VerseOverrideEntry> = {};
    for (const s of slots) {
      const d = s.id === id ? rec : drafts[s.id];
      if (!d) continue;
      const lines = parseRawVerseTextarea(d.text);
      if (lines.length > 0) {
        nextOverrides[s.id] = {
          lines,
          source: d.source,
          verified: d.verified,
        };
      }
    }
    setRuntimeVersesOverrides(nextOverrides);
    setSlots(getAllVerseSlots(packs, nextOverrides));
    setSavedNotice(`Saved ${id} to IndexedDB`);
    window.setTimeout(() => setSavedNotice(null), 2200);
  };

  const handleExportJson = () => {
    const out: Record<string, VerseOverrideEntry> = {};
    for (const s of slots) {
      const d = drafts[s.id];
      if (!d) continue;
      const lines = parseRawVerseTextarea(d.text);
      if (lines.length === 0) continue;
      out[s.id] = {
        lines,
        source: d.source,
        verified: Boolean(d.verified),
      };
    }
    const blob = new Blob([JSON.stringify(out, null, 2) + '\n'], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'verses.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      dir="ltr"
      data-testid="verse-editor-screen"
      className="min-h-screen bg-[#f4fbf8] text-[#0E3B33] p-4 sm:p-6"
    >
      <div className="max-w-4xl mx-auto space-y-5">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              className="min-h-[40px] px-3 rounded-xl border border-[#0E5C4D]/25 bg-white text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-[#e8f6f1]"
            >
              <ArrowLeft size={16} />
              <span>Back</span>
            </button>
            <div>
              <h1 className="text-xl font-bold">Verse Editor (Dev Only)</h1>
              <p className="text-xs opacity-75">
                Paste exact Arabic verse lines from a verified edition (hemistichs separated by |). No auto-correction or normalization is applied.
              </p>
            </div>
          </div>

          <button
            type="button"
            data-testid="verse-editor-export-btn"
            onClick={handleExportJson}
            className="min-h-[40px] px-4 rounded-xl bg-[#0E5C4D] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer hover:bg-[#0b4a3e]"
          >
            <Download size={16} />
            <span>Export verses.json</span>
          </button>
        </header>

        {savedNotice && (
          <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-900 flex items-center gap-2">
            <CheckCircle2 size={15} />
            <span>{savedNotice}</span>
          </div>
        )}

        {loading ? (
          <div className="p-8 text-center text-sm opacity-70">Loading verse slots...</div>
        ) : slots.length === 0 ? (
          <div className="p-8 text-center text-sm opacity-70 rounded-2xl border border-[#0E5C4D]/15 bg-white">
            No verse slots found in loaded packs.
          </div>
        ) : (
          <div className="space-y-4">
            {slots.map((slot) => {
              const draft = drafts[slot.id] ?? { text: '', source: '', verified: false };
              const badgeColor =
                slot.status === 'verified'
                  ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                  : slot.status === 'filled-unverified'
                  ? 'bg-amber-100 text-amber-900 border-amber-300'
                  : 'bg-slate-100 text-slate-700 border-slate-300';

              return (
                <section
                  key={slot.id}
                  data-testid={`verse-slot-editor-${slot.id}`}
                  className="rounded-2xl border border-[#0E5C4D]/20 bg-white p-4 sm:p-5 space-y-3 shadow-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-mono text-xs font-bold text-[#0E5C4D]">{slot.id}</div>
                      <div className="text-sm font-bold" dir="rtl">
                        {slot.storyTitle} — {slot.chapterTitle}
                      </div>
                    </div>
                    <span className={`px-2.5 py-0.5 rounded-md border text-[11px] font-bold ${badgeColor}`}>
                      {slot.status}
                    </span>
                  </div>

                  <div dir="rtl" className="rounded-xl bg-[#f4fbf8] border border-[#0E5C4D]/10 p-3 text-xs space-y-1">
                    {slot.attributionAr && (
                      <div>
                        <span className="font-bold">النسبة: </span>
                        {slot.attributionAr}
                      </div>
                    )}
                    {slot.sourceHintAr && (
                      <div>
                        <span className="font-bold">مظان المصدر: </span>
                        {slot.sourceHintAr}
                      </div>
                    )}
                    {slot.summaryAr && (
                      <div>
                        <span className="font-bold">ملخص المعنى: </span>
                        {slot.summaryAr}
                      </div>
                    )}
                  </div>

                  <label className="block space-y-1">
                    <span className="text-xs font-semibold">Verse text (one bait per line, split hemistichs with |)</span>
                    <textarea
                      dir="rtl"
                      lang="ar"
                      spellCheck={false}
                      rows={4}
                      value={draft.text}
                      onChange={(e) => updateField(slot.id, { text: e.target.value })}
                      placeholder="الشطر الأول | الشطر الثاني"
                      className="w-full rounded-xl border border-[#0E5C4D]/25 p-3 text-sm font-serif leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#0E5C4D]/30"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-semibold">Source I used (book, edition, page, or URL)</span>
                    <input
                      type="text"
                      value={draft.source}
                      onChange={(e) => updateField(slot.id, { source: e.target.value })}
                      placeholder="مثال: مجمع الأمثال للميداني، طبعة كذا، ج 1 ص 123"
                      className="w-full rounded-xl border border-[#0E5C4D]/25 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#0E5C4D]/30"
                    />
                  </label>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draft.verified}
                        onChange={(e) => updateField(slot.id, { verified: e.target.checked })}
                        className="w-4 h-4 accent-[#0E5C4D]"
                      />
                      <span>Verified against the source</span>
                    </label>

                    <button
                      type="button"
                      data-testid={`verse-slot-save-${slot.id}`}
                      onClick={() => void handleSaveSlot(slot.id)}
                      className="min-h-[38px] px-4 rounded-xl border border-[#0E5C4D]/30 bg-[#e8f6f1] text-[#0E5C4D] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer hover:bg-[#d5eee5]"
                    >
                      <Save size={14} />
                      <span>Save</span>
                    </button>
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default VerseEditorScreen;
