/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Dev-only Translation Workbench (/debug/translate)
 * Translates story packs (public/content/packs/*.pack.json) from Arabic into en/id/th
 * via server-side POST /api/debug/translate using TRANSLATION_MODEL.
 * - Persists work & daily counter in IndexedDB
 * - Chunks part blocks up to ~6000 chars at block boundaries
 * - Filters /content/glossary.json to only terms occurring in the chunk
 * - Runs quality checks per chapter (count, ratio, glossary spelling, Thai Latin chars)
 * - Exports <packId>.<lang>.json (status: "needs-review") & updated glossary.json
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Download,
  Globe,
  Pause,
  Play,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  BookOpen,
} from 'lucide-react';
import { useTheme } from '../theme/ThemeContext';
import { useI18n } from '../i18n/i18n';
import { loadAllPacks, type StoryPack } from '../content/storyPackLoader';
import {
  TRANSLATION_DAILY_QUOTA_ESTIMATE,
  TRANSLATION_MODEL,
  WORKBENCH_TARGET_LANGS,
  type TranslationChunkInputItem,
  type TranslationGlossaryTerm,
  type TranslationPackOutput,
  type WorkbenchTargetLang,
} from '../content/translationModel';

export interface TranslationWorkbenchScreenProps {
  onBack: () => void;
}

type CellStatus = 'missing' | 'needs-review' | 'error';

interface SavedChapterQuality {
  blockCountOk: boolean;
  sourceWords: number;
  targetWords: number;
  lengthRatio: number;
  glossaryDeviations: string[];
  thaiLatinWarnings: string[];
}

interface WorkbenchStoreState {
  packs: Record<string, Partial<Record<WorkbenchTargetLang, TranslationPackOutput>>>;
  statuses: Record<string, CellStatus>; // key: packId|chapterId|partId|lang
  quality: Record<string, SavedChapterQuality>; // key: packId|chapterId|lang
  newTerms: TranslationGlossaryTerm[];
  dailyDate: string;
  dailyRequests: number;
}

const IDB_NAME = 'mustakshif_translations_workbench_v1';
const IDB_STORE = 'state';
const IDB_KEY = 'workbench';
const MAX_CHUNK_CHARS = 6000;

function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function emptyState(): WorkbenchStoreState {
  return {
    packs: {},
    statuses: {},
    quality: {},
    newTerms: [],
    dailyDate: todayKey(),
    dailyRequests: 0,
  };
}

function openWorkbenchDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function loadStateFromIdb(): Promise<WorkbenchStoreState> {
  const db = await openWorkbenchDb();
  if (!db) return emptyState();
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(IDB_KEY);
      req.onsuccess = () => {
        const data = req.result as WorkbenchStoreState | undefined;
        if (!data || typeof data !== 'object') {
          resolve(emptyState());
          return;
        }
        const today = todayKey();
        resolve({
          ...emptyState(),
          ...data,
          dailyDate: today,
          dailyRequests: data.dailyDate === today ? data.dailyRequests || 0 : 0,
        });
      };
      req.onerror = () => resolve(emptyState());
    } catch {
      resolve(emptyState());
    }
  });
}

async function saveStateToIdb(state: WorkbenchStoreState): Promise<void> {
  const db = await openWorkbenchDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(state, IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

function downloadJson(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

function chunkItems(items: TranslationChunkInputItem[], maxChars = MAX_CHUNK_CHARS): TranslationChunkInputItem[][] {
  const chunks: TranslationChunkInputItem[][] = [];
  let current: TranslationChunkInputItem[] = [];
  let charCount = 0;

  for (const item of items) {
    const len = item.text.length;
    if (current.length > 0 && charCount + len > maxChars) {
      chunks.push(current);
      current = [];
      charCount = 0;
    }
    current.push(item);
    charCount += len;
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}

function getEmptyPackOutput(pack: StoryPack, lang: WorkbenchTargetLang): TranslationPackOutput {
  return {
    packId: pack.id,
    lang,
    status: 'needs-review',
    model: TRANSLATION_MODEL,
    date: new Date().toISOString().slice(0, 10),
    story: { title: '', banner: '' },
    chapters: {},
    entities: {},
  };
}

function evaluateChapterQuality(
  chapterBlocksAr: Array<{ type: string; text?: string }>,
  chapterBlocksTarget: Array<string | null>,
  glossary: TranslationGlossaryTerm[],
  lang: WorkbenchTargetLang
): SavedChapterQuality {
  const blockCountOk = chapterBlocksAr.length === chapterBlocksTarget.length;
  let sourceWords = 0;
  let targetWords = 0;
  const sourceJoined: string[] = [];
  const targetJoined: string[] = [];

  for (let i = 0; i < chapterBlocksAr.length; i++) {
    const arBlk = chapterBlocksAr[i];
    if ((arBlk.type === 'p' || arBlk.type === 'note') && arBlk.text) {
      sourceWords += countWords(arBlk.text);
      sourceJoined.push(arBlk.text);
      const tgt = chapterBlocksTarget[i];
      if (typeof tgt === 'string') {
        targetWords += countWords(tgt);
        targetJoined.push(tgt);
      }
    }
  }

  const allSource = sourceJoined.join('\n');
  const allTarget = targetJoined.join('\n');
  const lowerTarget = allTarget.toLowerCase();

  const glossaryDeviations: string[] = [];
  const allowedThaiLatin = new Set<string>();
  for (const term of glossary) {
    const tgtTerm = term[lang]?.trim();
    if (!tgtTerm) continue;
    if (lang === 'th' && /[A-Za-z]{2,}/.test(tgtTerm)) {
      for (const word of tgtTerm.match(/[A-Za-z]{2,}/g) || []) {
        allowedThaiLatin.add(word.toLowerCase());
      }
    }
    if (term.ar && allSource.includes(term.ar)) {
      if (!lowerTarget.includes(tgtTerm.toLowerCase())) {
        glossaryDeviations.push(`${term.ar} (${tgtTerm})`);
      }
    }
  }

  const thaiLatinWarnings: string[] = [];
  if (lang === 'th') {
    const matches = allTarget.match(/[A-Za-z]{2,}/g) || [];
    for (const w of new Set(matches)) {
      if (w === 'NOTE') continue;
      if (!allowedThaiLatin.has(w.toLowerCase())) {
        thaiLatinWarnings.push(w);
      }
    }
  }

  const ratio = sourceWords > 0 ? Math.round((targetWords / sourceWords) * 100) / 100 : 1;

  return {
    blockCountOk,
    sourceWords,
    targetWords,
    lengthRatio: ratio,
    glossaryDeviations: glossaryDeviations.slice(0, 12),
    thaiLatinWarnings: thaiLatinWarnings.slice(0, 12),
  };
}

export const TranslationWorkbenchScreen: React.FC<TranslationWorkbenchScreenProps> = ({ onBack }) => {
  const { tokens, isDark } = useTheme();
  const { dir } = useI18n();

  const [packs, setPacks] = useState<StoryPack[]>([]);
  const [glossary, setGlossary] = useState<TranslationGlossaryTerm[]>([]);
  const [state, setState] = useState<WorkbenchStoreState>(emptyState);
  const [selectedPackId, setSelectedPackId] = useState<string>('');
  const [selectedLang, setSelectedLang] = useState<WorkbenchTargetLang>('en');
  const [isRunning, setIsRunning] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string>('Ready');
  const [lastError, setLastError] = useState<string | null>(null);

  const pausedRef = useRef(false);
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      loadAllPacks(),
      fetch('/content/glossary.json')
        .then((r) => (r.ok ? r.json() : []))
        .catch(() => []),
      loadStateFromIdb(),
    ]).then(([loadedPacks, gloss, saved]) => {
      if (cancelled) return;
      setPacks(loadedPacks);
      if (loadedPacks.length > 0) {
        setSelectedPackId((prev) => prev || loadedPacks[0].id);
      }
      if (Array.isArray(gloss)) {
        setGlossary(gloss);
      } else if (gloss && typeof gloss === 'object' && Array.isArray((gloss as { terms?: unknown }).terms)) {
        setGlossary((gloss as { terms: TranslationGlossaryTerm[] }).terms);
      }
      setState(saved);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const updateState = useCallback((updater: (prev: WorkbenchStoreState) => WorkbenchStoreState) => {
    setState((prev) => {
      const next = updater(prev);
      void saveStateToIdb(next);
      return next;
    });
  }, []);

  const callTranslateApi = useCallback(
    async (
      items: TranslationChunkInputItem[],
      lang: WorkbenchTargetLang
    ): Promise<Map<number, string>> => {
      const joined = items.map((it) => it.text).join('\n');
      const filteredGlossary = glossary
        .filter((term) => term.ar && term[lang]?.trim() && joined.includes(term.ar))
        .map((term) => ({
          ar: term.ar,
          target: term[lang]!.trim(),
          type: term.type || '',
        }));

      let attempt = 0;
      let lastErr: Error | null = null;
      while (attempt < 3) {
        attempt += 1;
        try {
          const resp = await fetch('/api/debug/translate', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-mustakshif-dev-tools': '1',
            },
            body: JSON.stringify({
              lang,
              items,
              glossary: filteredGlossary,
            }),
          });
          const data = (await resp.json()) as {
            ok?: boolean;
            error?: string;
            items?: Array<{ i: number; text: string }>;
          };
          if (!resp.ok || !data.ok || !Array.isArray(data.items)) {
            throw new Error(data.error || `HTTP ${resp.status}`);
          }

          // Strict validation: exact length, exact indexes, non-empty where source has text
          if (data.items.length !== items.length) {
            throw new Error(`Expected ${items.length} translated items, got ${data.items.length}`);
          }
          const map = new Map<number, string>();
          for (const row of data.items) {
            if (typeof row.i !== 'number' || typeof row.text !== 'string' || !row.text.trim()) {
              throw new Error(`Invalid/empty translation entry at index ${row.i}`);
            }
            map.set(row.i, row.text);
          }
          for (const src of items) {
            if (!map.has(src.i)) {
              throw new Error(`Missing translated index ${src.i}`);
            }
          }

          updateState((prev) => ({
            ...prev,
            dailyDate: todayKey(),
            dailyRequests: (prev.dailyDate === todayKey() ? prev.dailyRequests : 0) + 1,
          }));

          return map;
        } catch (err) {
          lastErr = err instanceof Error ? err : new Error('Translation failed');
          if (attempt < 3) {
            await new Promise((r) => setTimeout(r, 1200 * Math.pow(2, attempt - 1)));
          }
        }
      }
      throw lastErr || new Error('Translation failed after 3 attempts');
    },
    [glossary, updateState]
  );

  const translateChapter = useCallback(
    async (pack: StoryPack, chapterId: string, lang: WorkbenchTargetLang) => {
      const ch = pack.chapters.find((c) => c.id === chapterId);
      if (!ch) return;

      setStatusMessage(`Translating ${pack.id} / ${ch.id} (${lang})...`);
      setLastError(null);

      // Translate story meta & entities once per pack+lang if missing
      const existingOut = stateRef.current.packs[pack.id]?.[lang] ?? getEmptyPackOutput(pack, lang);
      const nextOut: TranslationPackOutput = JSON.parse(JSON.stringify(existingOut));
      nextOut.model = TRANSLATION_MODEL;
      nextOut.date = todayKey();
      nextOut.status = 'needs-review';

      if (!nextOut.story.title) {
        const metaItems: TranslationChunkInputItem[] = [
          { i: 0, type: 'meta', text: pack.title.ar },
        ];
        if (pack.banner?.ar?.trim()) {
          metaItems.push({ i: 1, type: 'meta', text: pack.banner.ar.trim() });
        }
        try {
          const metaMap = await callTranslateApi(metaItems, lang);
          nextOut.story.title = metaMap.get(0) || '';
          if (metaMap.has(1)) nextOut.story.banner = metaMap.get(1) || '';
        } catch (err) {
          setLastError(err instanceof Error ? err.message : 'Failed translating story metadata');
        }
      }

      // Translate pack entities if missing
      const missingEntities = (pack.entities || []).filter((e) => !nextOut.entities[e.id]?.name);
      if (missingEntities.length > 0) {
        const entItems: TranslationChunkInputItem[] = [];
        missingEntities.forEach((ent, idx) => {
          entItems.push({ i: idx * 2, type: 'meta', text: ent.names?.ar || ent.name?.ar || ent.id });
          const summaryAr = ent.summary?.ar || '';
          if (summaryAr.trim()) {
            entItems.push({ i: idx * 2 + 1, type: 'meta', text: summaryAr.trim() });
          }
        });
        for (const chunk of chunkItems(entItems)) {
          if (pausedRef.current) return;
          try {
            const resMap = await callTranslateApi(chunk, lang);
            missingEntities.forEach((ent, idx) => {
              const name = resMap.get(idx * 2);
              const summary = resMap.get(idx * 2 + 1) || nextOut.entities[ent.id]?.summary || '';
              if (name) {
                nextOut.entities[ent.id] = { name, summary };
              }
            });
          } catch (err) {
            setLastError(err instanceof Error ? err.message : 'Entity translation chunk failed');
          }
        }
      }

      // Chapter title + part titles + blocks
      const chEntry = nextOut.chapters[ch.id] ?? { title: '', parts: {} };
      try {
        const titleItems: TranslationChunkInputItem[] = [
          { i: 0, type: 'meta', text: ch.title.ar },
        ];
        const chParts = ch.parts ?? [];
        chParts.forEach((part, pIdx) => {
          const pTitleAr = typeof part.title === 'string' ? part.title : part.title?.ar || '';
          if (pTitleAr.trim()) {
            titleItems.push({ i: pIdx + 1, type: 'meta', text: pTitleAr.trim() });
          }
        });
        const titleMap = await callTranslateApi(titleItems, lang);
        chEntry.title = titleMap.get(0) || '';
        chParts.forEach((part, pIdx) => {
          const fallbackTitle = typeof part.title === 'string' ? part.title : part.title?.ar || '';
          const pTitle = titleMap.get(pIdx + 1) || fallbackTitle;
          chEntry.parts[part.id] = chEntry.parts[part.id] ?? {
            title: pTitle,
            blocks: part.blocks.map(() => null),
          };
          chEntry.parts[part.id].title = pTitle;
        });
      } catch (err) {
        setLastError(err instanceof Error ? err.message : 'Failed translating chapter title');
      }

      const allArBlocks: Array<{ type: string; text?: string }> = [];
      const allTgtBlocks: Array<string | null> = [];

      for (const part of ch.parts ?? []) {
        if (pausedRef.current) return;
        const partBlocksOut: Array<string | null> = part.blocks.map(() => null);
        const translatable: TranslationChunkInputItem[] = [];

        part.blocks.forEach((blk, idx) => {
          allArBlocks.push(blk as { type: string; text?: string });
          if (blk.type === 'p' || blk.type === 'note') {
            if (typeof blk.text === 'string' && blk.text.trim()) {
              translatable.push({ i: idx, type: blk.type, text: blk.text });
            }
          }
        });

        let partFailed = false;
        const chunks = chunkItems(translatable);
        for (let cIdx = 0; cIdx < chunks.length; cIdx++) {
          if (pausedRef.current) return;
          setStatusMessage(
            `${pack.id} / ${ch.id} / ${part.id} (${lang}) — chunk ${cIdx + 1}/${chunks.length}`
          );
          try {
            const resMap = await callTranslateApi(chunks[cIdx], lang);
            for (const [origIdx, translated] of resMap.entries()) {
              partBlocksOut[origIdx] = translated;
            }
          } catch (err) {
            partFailed = true;
            setLastError(err instanceof Error ? err.message : 'Chunk translation failed');
          }
        }

        const fallbackPartTitle = typeof part.title === 'string' ? part.title : part.title?.ar || part.id;
        chEntry.parts[part.id] = {
          title: chEntry.parts[part.id]?.title || fallbackPartTitle,
          blocks: partBlocksOut,
        };
        allTgtBlocks.push(...partBlocksOut);

        const statusKey = `${pack.id}|${ch.id}|${part.id}|${lang}`;
        updateState((prev) => ({
          ...prev,
          statuses: {
            ...prev.statuses,
            [statusKey]: partFailed ? 'error' : 'needs-review',
          },
        }));
      }

      nextOut.chapters[ch.id] = chEntry;
      const qual = evaluateChapterQuality(allArBlocks, allTgtBlocks, glossary, lang);

      updateState((prev) => ({
        ...prev,
        packs: {
          ...prev.packs,
          [pack.id]: {
            ...(prev.packs[pack.id] || {}),
            [lang]: nextOut,
          },
        },
        quality: {
          ...prev.quality,
          [`${pack.id}|${ch.id}|${lang}`]: qual,
        },
      }));
    },
    [callTranslateApi, glossary, updateState]
  );

  const runJobList = async (jobs: Array<{ pack: StoryPack; chapterId: string; lang: WorkbenchTargetLang }>) => {
    setIsRunning(true);
    setIsPaused(false);
    pausedRef.current = false;
    try {
      for (const job of jobs) {
        if (pausedRef.current) {
          setStatusMessage('Paused');
          break;
        }
        await translateChapter(job.pack, job.chapterId, job.lang);
      }
      if (!pausedRef.current) setStatusMessage('Finished (marked needs-review)');
    } finally {
      setIsRunning(false);
    }
  };

  const selectedPack = useMemo(
    () => packs.find((p) => p.id === selectedPackId) ?? null,
    [packs, selectedPackId]
  );

  const estimatedRemaining = Math.max(0, TRANSLATION_DAILY_QUOTA_ESTIMATE - state.dailyRequests);

  const handleExportPack = (packId: string, lang: WorkbenchTargetLang) => {
    const out = state.packs[packId]?.[lang];
    if (!out) return;
    downloadJson(`${packId}.${lang}.json`, out);
  };

  const handleExportGlossary = () => {
    downloadJson('glossary.json', [...glossary, ...state.newTerms]);
  };

  return (
    <div
      dir={dir}
      style={{ backgroundColor: tokens.background, color: tokens.textPrimary }}
      className="min-h-screen p-4 pb-16 font-['Cairo',sans-serif]"
    >
      <div className="max-w-3xl mx-auto space-y-4">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onBack}
              style={{ backgroundColor: tokens.card, borderColor: tokens.border, color: tokens.deepAccent }}
              className="px-3 py-2 rounded-full border text-xs font-bold inline-flex items-center gap-1 cursor-pointer min-h-[40px]"
            >
              <ArrowRight size={15} className={dir === 'ltr' ? 'rotate-180' : ''} />
              <span>Back</span>
            </button>
            <div>
              <h1 style={{ color: tokens.deepAccent }} className="font-['Aref_Ruqaa',serif] text-xl font-bold">
                Translation Workbench
              </h1>
              <p style={{ color: tokens.textSecondary }} className="text-[11px] font-mono">
                Model: {TRANSLATION_MODEL} • Dev Only
              </p>
            </div>
          </div>

          <div
            style={{ backgroundColor: tokens.card, borderColor: tokens.border }}
            className="px-3 py-1.5 rounded-xl border text-[11px] font-mono"
          >
            Daily requests: <strong>{state.dailyRequests}</strong> • Est. left:{' '}
            <strong>{estimatedRemaining}</strong>
          </div>
        </header>

        {/* Controls Card */}
        <div
          style={{ backgroundColor: tokens.card, borderColor: tokens.border }}
          className="rounded-2xl border p-4 space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <select
              value={selectedPackId}
              onChange={(e) => setSelectedPackId(e.target.value)}
              style={{ backgroundColor: tokens.surface, borderColor: tokens.borderSubtle, color: tokens.textPrimary }}
              className="px-3 py-2 rounded-xl border text-xs font-bold min-h-[42px]"
            >
              {packs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title.ar} ({p.id})
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1">
              {WORKBENCH_TARGET_LANGS.map((l) => (
                <button
                  key={l}
                  type="button"
                  onClick={() => setSelectedLang(l)}
                  style={{
                    backgroundColor: selectedLang === l ? '#0E5C4D' : tokens.surface,
                    color: selectedLang === l ? '#FFFFFF' : tokens.textPrimary,
                    borderColor: tokens.borderSubtle,
                  }}
                  className="flex-1 py-2 rounded-xl border text-xs font-mono font-bold uppercase cursor-pointer min-h-[42px]"
                >
                  {l}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isRunning || !selectedPack}
              onClick={() => {
                if (!selectedPack) return;
                void runJobList(
                  selectedPack.chapters.map((c) => ({
                    pack: selectedPack,
                    chapterId: c.id,
                    lang: selectedLang,
                  }))
                );
              }}
              style={{ backgroundColor: '#0E5C4D', color: '#FFFFFF' }}
              className="px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
            >
              {isRunning ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
              <span>Translate this story ({selectedLang})</span>
            </button>

            <button
              type="button"
              disabled={isRunning || packs.length === 0}
              onClick={() => {
                const jobs: Array<{ pack: StoryPack; chapterId: string; lang: WorkbenchTargetLang }> = [];
                for (const p of packs) {
                  for (const ch of p.chapters) {
                    for (const l of WORKBENCH_TARGET_LANGS) {
                      const hasNeeds = (ch.parts ?? []).some(
                        (part) => state.statuses[`${p.id}|${ch.id}|${part.id}|${l}`] !== 'needs-review'
                      );
                      if (hasNeeds) jobs.push({ pack: p, chapterId: ch.id, lang: l });
                    }
                  }
                }
                void runJobList(jobs);
              }}
              style={{ backgroundColor: tokens.primaryMint, color: '#0E5C4D' }}
              className="px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
            >
              <Globe size={14} />
              <span>Translate all missing</span>
            </button>

            {isRunning && (
              <button
                type="button"
                onClick={() => {
                  pausedRef.current = !pausedRef.current;
                  setIsPaused(pausedRef.current);
                }}
                style={{ backgroundColor: tokens.surface, borderColor: tokens.border, color: tokens.textPrimary }}
                className="px-3 py-2 rounded-xl border text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Pause size={14} />
                <span>{isPaused ? 'Pausing…' : 'Pause'}</span>
              </button>
            )}

            <button
              type="button"
              disabled={!state.packs[selectedPackId]?.[selectedLang]}
              onClick={() => handleExportPack(selectedPackId, selectedLang)}
              style={{ backgroundColor: tokens.surface, borderColor: tokens.border, color: tokens.deepAccent }}
              className="px-3 py-2 rounded-xl border text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-45"
            >
              <Download size={14} />
              <span>Export {selectedPackId}.{selectedLang}.json</span>
            </button>

            <button
              type="button"
              onClick={handleExportGlossary}
              style={{ backgroundColor: tokens.surface, borderColor: tokens.border, color: tokens.deepAccent }}
              className="px-3 py-2 rounded-xl border text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Download size={14} />
              <span>Export glossary.json ({glossary.length + state.newTerms.length})</span>
            </button>
          </div>

          <div className="text-[11px] font-mono" style={{ color: tokens.textSecondary }}>
            Status: {statusMessage}
          </div>
          {lastError && (
            <div className="p-2 rounded-xl border border-red-400/50 bg-red-500/10 text-red-600 dark:text-red-300 text-xs">
              {lastError}
            </div>
          )}
        </div>

        {/* Progress Table per chapter/part */}
        {selectedPack && (
          <div
            style={{ backgroundColor: tokens.card, borderColor: tokens.border }}
            className="rounded-2xl border p-4 space-y-3 overflow-x-auto"
          >
            <h2 style={{ color: tokens.deepAccent }} className="text-sm font-bold flex items-center gap-2">
              <BookOpen size={16} />
              <span>
                {selectedPack.title.ar} — {selectedLang.toUpperCase()}
              </span>
            </h2>

            <table className="w-full text-[11px] border-collapse">
              <thead>
                <tr style={{ borderColor: tokens.borderSubtle }} className="border-b text-start">
                  <th className="py-2 px-2 text-start">Chapter</th>
                  <th className="py-2 px-2 text-start">Parts / Words</th>
                  <th className="py-2 px-2 text-start">Status</th>
                  <th className="py-2 px-2 text-start">Quality</th>
                  <th className="py-2 px-2 text-end">Action</th>
                </tr>
              </thead>
              <tbody>
                {selectedPack.chapters
                  .slice()
                  .sort((a, b) => a.order - b.order)
                  .map((ch) => {
                    const chParts = ch.parts ?? [];
                    const partStatuses = chParts.map(
                      (p) => state.statuses[`${selectedPack.id}|${ch.id}|${p.id}|${selectedLang}`] || 'missing'
                    );
                    const overallStatus: CellStatus = partStatuses.includes('error')
                      ? 'error'
                      : partStatuses.every((s) => s === 'needs-review')
                      ? 'needs-review'
                      : 'missing';
                    const q = state.quality[`${selectedPack.id}|${ch.id}|${selectedLang}`];
                    const wordCount = chParts.reduce(
                      (sum, p) =>
                        sum +
                        p.blocks.reduce(
                          (bSum, b) => bSum + ('text' in b && typeof b.text === 'string' ? countWords(b.text) : 0),
                          0
                        ),
                      0
                    );
                    return (
                      <tr key={ch.id} style={{ borderColor: tokens.borderSubtle }} className="border-b align-top">
                        <td className="py-2 px-2 font-mono font-bold">
                          <div>{ch.id}</div>
                          <div className="font-sans font-normal opacity-75 text-[10px]">{ch.title.ar}</div>
                        </td>
                        <td className="py-2 px-2 font-mono text-[10px]">
                          {chParts.length} parts • {wordCount}w
                        </td>
                        <td className="py-2 px-2">
                          <span
                            style={{
                              backgroundColor:
                                overallStatus === 'needs-review'
                                  ? isDark
                                    ? 'rgba(245,158,11,0.2)'
                                    : '#FEF3C7'
                                  : overallStatus === 'error'
                                  ? '#FEE2E2'
                                  : tokens.surface,
                              color:
                                overallStatus === 'needs-review'
                                  ? '#B45309'
                                  : overallStatus === 'error'
                                  ? '#B91C1C'
                                  : tokens.textSecondary,
                            }}
                            className="px-2 py-0.5 rounded-full font-bold text-[10px]"
                          >
                            {overallStatus}
                          </span>
                        </td>
                        <td className="py-2 px-2 text-[10px] space-y-0.5">
                          {q ? (
                            <>
                              <div className="flex items-center gap-1 font-mono">
                                {q.blockCountOk ? (
                                  <CheckCircle2 size={11} className="text-emerald-600" />
                                ) : (
                                  <AlertTriangle size={11} className="text-red-500" />
                                )}
                                <span>ratio {q.lengthRatio}x</span>
                              </div>
                              {q.glossaryDeviations.length > 0 && (
                                <div className="text-amber-600 dark:text-amber-400">
                                  Glossary: {q.glossaryDeviations.join(', ')}
                                </div>
                              )}
                              {q.thaiLatinWarnings.length > 0 && (
                                <div className="text-red-500">
                                  Latin in TH: {q.thaiLatinWarnings.join(', ')}
                                </div>
                              )}
                            </>
                          ) : (
                            <span className="opacity-50">—</span>
                          )}
                        </td>
                        <td className="py-2 px-2 text-end">
                          <button
                            type="button"
                            disabled={isRunning}
                            onClick={() =>
                              void runJobList([
                                { pack: selectedPack, chapterId: ch.id, lang: selectedLang },
                              ])
                            }
                            style={{ borderColor: tokens.borderSubtle, color: tokens.deepAccent }}
                            className="px-2.5 py-1 rounded-lg border font-bold text-[10px] inline-flex items-center gap-1 cursor-pointer disabled:opacity-45"
                          >
                            <RotateCcw size={11} />
                            <span>{overallStatus === 'missing' ? 'Translate' : 'Re-translate'}</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default TranslationWorkbenchScreen;
