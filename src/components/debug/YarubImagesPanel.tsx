/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * /debug panel: "Image Studio"
 * Pack-agnostic prompt & asset review studio: displays each character/place name
 * alongside its prompt, provides one-click copy formatted as
 * "اسم الشخصية_ البرومبت الخاص بها", and supports manual upload, WebP approval,
 * prompt override editing, ZIP export/import, and audit checks.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Check,
  CheckCheck,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  Image as ImageIcon,
  Loader2,
  RotateCcw,
  Search,
  ShieldAlert,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { Card } from '../primitives/Card';
import { useImageViewer } from '../primitives/ImageViewer';
import { useTheme } from '../../theme/ThemeContext';
import {
  YARUB_HERO_PROMPT_ID,
  YARUB_STORY_ID,
  YARUB_WEBP_MAX_SIDE,
  YARUB_WEBP_QUALITY,
  computeYarubImageCheckReport,
  filterYarubPrompts,
  findChaptersForPromptId,
  findEntityForPromptId,
  formatBytesCompact,
  formatPromptForCopy,
  getImageAspectRatio,
  groupYarubPromptsByKind,
  normalizePackImagePrompts,
  resolveRecordStatus,
  resolveReferenceRequirement,
  validatePromptSafety,
  type ImageStudioStatus,
  type YarubImageFilter,
  type YarubImageKind,
  type YarubImagePromptEntry,
  type YarubPackLike,
  type YarubStoredImageRecord,
} from '../../utils/yarubImageRules';
import {
  compressImageToWebp,
  deleteYarubImage,
  downloadSingleYarubImage,
  exportYarubImagesAsZip,
  getYarubImagesSnapshotSync,
  importYarubImagesFromZip,
  loadImageStudioPromptOverrides,
  saveImageStudioPromptOverrides,
  saveYarubImage,
  setYarubImageStatus,
  useYarubImagesSnapshot,
} from '../../utils/yarubImageStore';

const FILTER_CHIPS: Array<{ id: YarubImageFilter; label: string }> = [
  { id: 'missing', label: 'ناقص فقط' },
  { id: 'all', label: 'الكل' },
  { id: 'person', label: 'أشخاص' },
  { id: 'place', label: 'أماكن' },
  { id: 'group', label: 'مجموعات' },
  { id: 'scene', label: 'مشاهد' },
];

const KIND_LABELS: Record<YarubImageKind, string> = {
  person: 'أشخاص (4:5)',
  group: 'مجموعات (16:9)',
  scene: 'مشاهد (16:9)',
  place: 'أماكن (16:9)',
};

const STATUS_BADGE: Record<
  ImageStudioStatus,
  { label: string; bg: string; color: string }
> = {
  pending: { label: 'pending', bg: 'rgba(148,163,184,0.18)', color: '#64748B' },
  generated: { label: 'generated', bg: 'rgba(245,158,11,0.18)', color: '#B45309' },
  approved: { label: 'approved', bg: 'rgba(16,185,129,0.18)', color: '#047857' },
  rejected: { label: 'rejected', bg: 'rgba(239,68,68,0.18)', color: '#B91C1C' },
};

interface PackSummaryOption {
  id: string;
  title: string;
  promptCount: number;
  entityCount: number;
}

interface PendingReplaceAction {
  entry: YarubImagePromptEntry;
  file: File;
}

export interface YarubImagesPanelProps {
  onNotice?: (msg: string) => void;
}

function makeOverrideKey(packId: string, promptId: string): string {
  return `${packId}:${promptId}`;
}

async function copyTextReliable(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back to execCommand below
  }

  if (typeof document === 'undefined') return false;
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export const YarubImagesPanel: React.FC<YarubImagesPanelProps> = ({ onNotice }) => {
  const { tokens, isDark } = useTheme();
  const viewer = useImageViewer();
  const { images: storedMap, version: storeVersion } = useYarubImagesSnapshot();

  const [packOptions, setPackOptions] = useState<PackSummaryOption[]>([
    { id: YARUB_STORY_ID, title: 'يعرب بن قحطان', promptCount: 177, entityCount: 55 },
  ]);
  const [selectedPackId, setSelectedPackId] = useState<string>(YARUB_STORY_ID);
  const [pack, setPack] = useState<YarubPackLike | null>(null);
  const [packError, setPackError] = useState<string | null>(null);

  const [filter, setFilter] = useState<YarubImageFilter>('missing');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedAll, setCopiedAll] = useState<boolean>(false);
  const copyTimerRef = useRef<number | null>(null);
  const copyAllTimerRef = useRef<number | null>(null);

  // Prompt overrides (preserves original pack prompts untouched)
  const [promptOverrides, setPromptOverrides] = useState<Record<string, string>>(() =>
    loadImageStudioPromptOverrides()
  );
  const [editingEntry, setEditingEntry] = useState<YarubImagePromptEntry | null>(null);
  const [editDraft, setEditDraft] = useState<string>('');

  // In-app confirmation before replacing an existing image
  const [confirmReplace, setConfirmReplace] = useState<PendingReplaceAction | null>(null);

  const [zipBusy, setZipBusy] = useState(false);
  const [bulkApproving, setBulkApproving] = useState(false);
  const [showCheckDetails, setShowCheckDetails] = useState(false);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      if (copyAllTimerRef.current !== null) window.clearTimeout(copyAllTimerRef.current);
    };
  }, []);

  // Load pack options
  useEffect(() => {
    let cancelled = false;
    void fetch('/api/gemini/image-packs')
      .then(async (resp) => {
        if (!resp.ok) return;
        const json = (await resp.json()) as { packs?: PackSummaryOption[] };
        if (!cancelled && Array.isArray(json.packs) && json.packs.length > 0) {
          setPackOptions(json.packs);
        }
      })
      .catch(() => {
        // Fallback default stays in place
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Load selected pack JSON
  useEffect(() => {
    let cancelled = false;
    setPackError(null);
    void fetch(`/content/packs/${selectedPackId}.pack.json`)
      .then(async (resp) => {
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const json = (await resp.json()) as YarubPackLike;
        if (!cancelled) setPack(json);
      })
      .catch((err) => {
        if (!cancelled) {
          setPack(null);
          setPackError(err instanceof Error ? err.message : `Failed to load ${selectedPackId} pack.`);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [selectedPackId]);

  const prompts = useMemo(() => (pack ? normalizePackImagePrompts(pack) : []), [pack]);
  const promptMap = useMemo(() => new Map(prompts.map((p) => [p.id, p])), [prompts]);

  const packOverrides = useMemo(() => {
    const out: Record<string, string> = {};
    const prefix = `${selectedPackId}:`;
    for (const [k, v] of Object.entries(promptOverrides)) {
      if (k.startsWith(prefix)) out[k.slice(prefix.length)] = v;
    }
    return out;
  }, [promptOverrides, selectedPackId]);

  const checkReport = useMemo(() => {
    if (!pack) return null;
    void storeVersion;
    return computeYarubImageCheckReport(pack, storedMap);
  }, [pack, storedMap, storeVersion]);

  const filteredPrompts = useMemo(() => {
    const base = filterYarubPrompts(prompts, storedMap, filter);
    const q = searchQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter((entry) => {
      const effectivePrompt = (packOverrides[entry.id] ?? entry.prompt).toLowerCase();
      return (
        entry.name.ar.toLowerCase().includes(q) ||
        (entry.name.en || '').toLowerCase().includes(q) ||
        entry.id.toLowerCase().includes(q) ||
        effectivePrompt.includes(q)
      );
    });
  }, [prompts, storedMap, filter, searchQuery, packOverrides, storeVersion]);

  const groupedPrompts = useMemo(
    () => groupYarubPromptsByKind(filteredPrompts),
    [filteredPrompts]
  );

  const galleryItems = useMemo(() => {
    const out: Array<{ id: string; src: string; fullSrc: string; caption: string; alt: string }> = [];
    for (const p of prompts) {
      const rec = storedMap.get(p.id);
      if (rec?.dataUrl) {
        out.push({
          id: p.id,
          src: rec.dataUrl,
          fullSrc: rec.dataUrl,
          caption: `${p.name.ar} (${p.id}) • ${resolveRecordStatus(rec)}`,
          alt: p.name.ar,
        });
      }
    }
    return out;
  }, [prompts, storedMap, storeVersion]);

  const handleCopyPrompt = useCallback(
    async (entry: YarubImagePromptEntry) => {
      const effectivePrompt = packOverrides[entry.id] ?? entry.prompt;
      const formatted = formatPromptForCopy(entry.name.ar, effectivePrompt);
      const ok = await copyTextReliable(formatted);
      if (ok) {
        setCopiedId(entry.id);
        if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = window.setTimeout(() => {
          setCopiedId((cur) => (cur === entry.id ? null : cur));
        }, 2000);
        onNotice?.(`تم نسخ برومبت "${entry.name.ar}"`);
      } else {
        onNotice?.('تعذر النسخ التلقائي — يمكنك تحديد النص ونسخه يدوياً.');
      }
    },
    [packOverrides, onNotice]
  );

  const handleCopyAllVisible = useCallback(async () => {
    if (filteredPrompts.length === 0) return;
    const bundle = filteredPrompts
      .map((entry) => formatPromptForCopy(entry.name.ar, packOverrides[entry.id] ?? entry.prompt))
      .join('\n\n');
    const ok = await copyTextReliable(bundle);
    if (ok) {
      setCopiedAll(true);
      if (copyAllTimerRef.current !== null) window.clearTimeout(copyAllTimerRef.current);
      copyAllTimerRef.current = window.setTimeout(() => setCopiedAll(false), 2000);
      onNotice?.(`تم نسخ ${filteredPrompts.length} برومبت بصيغة (اسم الشخصية_ البرومبت).`);
    } else {
      onNotice?.('تعذر النسخ التلقائي.');
    }
  }, [filteredPrompts, packOverrides, onNotice]);

  const handleApproveAllGenerated = async () => {
    if (bulkApproving) return;
    setBulkApproving(true);
    try {
      const latestMap = getYarubImagesSnapshotSync();
      let count = 0;
      for (const p of prompts) {
        const rec = latestMap.get(p.id);
        if (rec && resolveRecordStatus(rec) === 'generated') {
          await setYarubImageStatus(p.id, 'approved');
          count++;
        }
      }
      onNotice?.(
        count > 0
          ? `تم اعتماد ${count} صورة وحفظها بدقة WebP (1600px / 0.85).`
          : 'لا توجد صور بانتظار الاعتماد.'
      );
    } finally {
      setBulkApproving(false);
    }
  };

  const executeUploadFile = async (entry: YarubImagePromptEntry, file: File) => {
    setUploadingId(entry.id);
    setRowErrors((prev) => {
      if (!prev[entry.id]) return prev;
      const copy = { ...prev };
      delete copy[entry.id];
      return copy;
    });
    try {
      const compressed = await compressImageToWebp(file, YARUB_WEBP_MAX_SIDE, YARUB_WEBP_QUALITY);
      const rec: YarubStoredImageRecord = {
        id: entry.id,
        packId: selectedPackId,
        kind: entry.kind,
        dataUrl: compressed.dataUrl,
        mimeType: compressed.mimeType,
        width: compressed.width,
        height: compressed.height,
        sizeBytes: compressed.sizeBytes,
        hasPeopleFlag: false,
        approved: false,
        status: 'generated',
        refUsedId: null,
        source: 'uploaded',
        createdAt: new Date().toISOString(),
      };
      await saveYarubImage(rec);
      onNotice?.(`تم رفع ${entry.id} (${formatBytesCompact(rec.sizeBytes)}) — اضغط "اعتماد" لنشرها.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذر ضغط الصورة المرفوعة.';
      setRowErrors((prev) => ({ ...prev, [entry.id]: msg }));
    } finally {
      setUploadingId(null);
    }
  };

  const requestUpload = (entry: YarubImagePromptEntry, file: File) => {
    if (storedMap.has(entry.id)) {
      setConfirmReplace({ entry, file });
      return;
    }
    void executeUploadFile(entry, file);
  };

  const confirmAndRunReplace = () => {
    if (!confirmReplace) return;
    const action = confirmReplace;
    setConfirmReplace(null);
    void executeUploadFile(action.entry, action.file);
  };

  const handleSavePromptOverride = () => {
    if (!editingEntry) return;
    const key = makeOverrideKey(selectedPackId, editingEntry.id);
    const trimmed = editDraft.trim();
    const next = { ...promptOverrides };
    if (!trimmed || trimmed === editingEntry.prompt.trim()) {
      delete next[key];
    } else {
      next[key] = trimmed;
    }
    setPromptOverrides(next);
    saveImageStudioPromptOverrides(next);
    const targetEntry = editingEntry;
    setEditingEntry(null);
    onNotice?.(`تم حفظ تعديل البرومبت لـ ${targetEntry.name.ar} مع إبقاء الأصل محفوظاً.`);
  };

  const handleApproveItem = async (id: string) => {
    await setYarubImageStatus(id, 'approved');
    onNotice?.(`تم اعتماد ${id} وربطها بالعرض (WebP 1600px / 0.85).`);
  };

  const handleRejectItem = async (id: string) => {
    await setYarubImageStatus(id, 'rejected');
    onNotice?.(`تم رفض ${id} — يمكنك رفع صورة بديلة.`);
  };

  const handleExportApprovedZip = async () => {
    setZipBusy(true);
    try {
      const count = await exportYarubImagesAsZip(storedMap, {
        pack,
        approvedOnly: true,
        filename: `${selectedPackId}-approved-images.zip`,
      });
      onNotice?.(
        count > 0
          ? `تم تصدير ${count} صورة معتمدة في ملف ZIP.`
          : 'لا توجد صور معتمدة لتصديرها بعد.'
      );
    } catch (err) {
      onNotice?.(err instanceof Error ? err.message : 'فشل تصدير ملف ZIP.');
    } finally {
      setZipBusy(false);
    }
  };

  const handleImportZip = async (file: File) => {
    setZipBusy(true);
    try {
      const res = await importYarubImagesFromZip(file, promptMap, selectedPackId);
      setPromptOverrides(loadImageStudioPromptOverrides());
      onNotice?.(
        `تم استيراد ${res.imported} صورة${res.orphans ? ` (${res.orphans} غير معروفة)` : ''}${res.overridesRestored ? ` • تعديلات مستعادة ${res.overridesRestored}` : ''}`
      );
    } catch (err) {
      onNotice?.(err instanceof Error ? err.message : 'فشل قراءة ملف ZIP.');
    } finally {
      setZipBusy(false);
    }
  };

  const openLightbox = (entry: YarubImagePromptEntry, rec: YarubStoredImageRecord) => {
    if (!viewer) return;
    viewer.openImage(
      {
        id: entry.id,
        src: rec.dataUrl,
        fullSrc: rec.dataUrl,
        caption: `${entry.name.ar} (${entry.id}) • ${resolveRecordStatus(rec)}`,
        alt: entry.name.ar,
      },
      galleryItems
    );
  };

  const totalCount = checkReport?.totalPrompts ?? prompts.length;
  const approvedCount = checkReport?.approvedCount ?? 0;
  const generatedCount = checkReport?.generatedCount ?? 0;
  const rejectedCount = checkReport?.rejectedCount ?? 0;
  const missingCount = checkReport?.missingCount ?? totalCount;
  const doneOverallCount = approvedCount + generatedCount;

  return (
    <Card
      id="image-studio"
      variant="white"
      elevation="card"
      className="p-4 rounded-2xl border space-y-3 scroll-mt-20"
      data-testid="debug-yarub-images-panel"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2">
            <ImageIcon size={17} style={{ color: tokens.deepAccent }} className="shrink-0" />
            <h2 style={{ color: tokens.deepAccent }} className="text-sm font-bold">
              Image Studio
            </h2>
            <span
              data-testid="image-studio-progress-counter"
              style={{
                backgroundColor: isDark ? 'rgba(127, 209, 174, 0.16)' : '#D6F4E7',
                color: isDark ? '#7FD1AE' : '#0E5C4D',
              }}
              className="px-2 py-0.5 rounded font-mono text-[10px] font-bold"
            >
              {doneOverallCount}/{totalCount}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[10px]">
            <label className="inline-flex items-center gap-1">
              <span style={{ color: tokens.textSecondary }}>Pack:</span>
              <select
                data-testid="image-studio-pack-select"
                value={selectedPackId}
                onChange={(e) => setSelectedPackId(e.target.value)}
                style={{
                  backgroundColor: tokens.surface,
                  borderColor: tokens.borderSubtle,
                  color: tokens.textPrimary,
                }}
                className="rounded-lg border px-2 py-1 text-[10px] font-mono"
              >
                {packOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.id} ({opt.promptCount})
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        {/* ZIP Export / Import */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            data-testid="yarub-images-export-zip"
            disabled={zipBusy || approvedCount === 0}
            onClick={() => void handleExportApprovedZip()}
            style={{
              backgroundColor: tokens.surface,
              color: tokens.deepAccent,
              borderColor: tokens.borderSubtle,
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[10px] font-bold cursor-pointer disabled:opacity-45"
          >
            <Archive size={12} />
            <span>Export approved ZIP</span>
          </button>

          <label
            data-testid="yarub-images-import-zip-label"
            style={{
              backgroundColor: tokens.surface,
              color: tokens.textPrimary,
              borderColor: tokens.borderSubtle,
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[10px] font-bold cursor-pointer"
          >
            <Upload size={12} />
            <span>Import ZIP</span>
            <input
              type="file"
              accept=".zip,application/zip"
              disabled={zipBusy}
              data-testid="yarub-images-import-zip-input"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void handleImportZip(file);
              }}
            />
          </label>
        </div>
      </div>

      {packError && (
        <div className="p-2.5 rounded-xl border border-red-400/50 bg-red-500/10 text-red-600 dark:text-red-300 text-[11px]">
          {packError}
        </div>
      )}

      {/* /debug "Image Studio check" */}
      {checkReport && (
        <div
          data-testid="yarub-images-check-summary"
          style={{
            backgroundColor: tokens.surface,
            borderColor: tokens.borderSubtle,
          }}
          className="rounded-xl border p-2.5 space-y-2 text-[10px] font-mono"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-[11px]" style={{ color: tokens.deepAccent }}>
              Image Studio check
            </span>
            <button
              type="button"
              onClick={() => setShowCheckDetails((s) => !s)}
              style={{ color: tokens.deepAccent }}
              className="underline font-bold cursor-pointer"
            >
              {showCheckDetails ? 'Hide details' : 'Details'}
            </button>
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
            <span className="flex items-center justify-between gap-2">
              <span>total prompts</span>
              <strong>{checkReport.totalPrompts}</strong>
            </span>
            <span className="flex items-center justify-between gap-2">
              <span>generated</span>
              <strong>{checkReport.generatedCount}</strong>
            </span>
            <span className="flex items-center justify-between gap-2 text-emerald-700 dark:text-emerald-300">
              <span>approved</span>
              <strong>{checkReport.approvedCount}</strong>
            </span>
            <span className="flex items-center justify-between gap-2">
              <span>missing</span>
              <strong>{checkReport.missingCount}</strong>
            </span>
            <span className={`flex items-center justify-between gap-2 ${rejectedCount > 0 ? 'text-red-600 font-bold' : ''}`}>
              <span>rejected</span>
              <strong>{checkReport.rejectedCount}</strong>
            </span>
            <span className={`flex items-center justify-between gap-2 ${checkReport.entitiesWithoutImage.length > 0 ? 'text-amber-600 font-bold' : ''}`}>
              <span>entities w/o image</span>
              <strong>{checkReport.entitiesWithoutImage.length}</strong>
            </span>
            <span className={`flex items-center justify-between gap-2 ${checkReport.wrongEntityLinks.length > 0 ? 'text-red-600 font-bold' : ''}`}>
              <span>wrong entity links</span>
              <strong>{checkReport.wrongEntityLinks.length}</strong>
            </span>
            <span className={`flex items-center justify-between gap-2 ${checkReport.prophetViolations.length > 0 ? 'text-red-600 font-bold' : 'text-emerald-700 dark:text-emerald-300'}`}>
              <span>prophets w/ images</span>
              <strong>{checkReport.prophetViolations.length}</strong>
            </span>
          </div>
          <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[9px] opacity-80">
            <span>orphans: {checkReport.orphanImageIds.length}</span>
            <span>places w/ people: {checkReport.placesWithPeople.length}</span>
            <span>size: {formatBytesCompact(checkReport.totalSizeBytes)}</span>
          </div>
          {showCheckDetails && (
            <div
              className="pt-1.5 border-t space-y-1 max-h-44 overflow-y-auto"
              style={{ borderColor: tokens.borderSubtle }}
            >
              {checkReport.entitiesWithoutImage.length > 0 && (
                <div>
                  Entities without approved image ({checkReport.entitiesWithoutImage.length}):{' '}
                  {checkReport.entitiesWithoutImage
                    .slice(0, 14)
                    .map((e) => e.id)
                    .join(', ')}
                  {checkReport.entitiesWithoutImage.length > 14 ? '…' : ''}
                </div>
              )}
              {checkReport.wrongEntityLinks.length > 0 && (
                <div className="text-red-600">
                  Wrong entity links:{' '}
                  {checkReport.wrongEntityLinks
                    .map((w) => `${w.promptId} (${w.issue}: ${w.entityIds.join('/')})`)
                    .join(', ')}
                </div>
              )}
              {checkReport.prophetViolations.length > 0 && (
                <div className="text-red-600">
                  Prophet violations:{' '}
                  {checkReport.prophetViolations.map((v) => `${v.promptId} (${v.entityId})`).join(', ')}
                </div>
              )}
              {checkReport.orphanImageIds.length > 0 && (
                <div>Orphan IDs: {checkReport.orphanImageIds.join(', ')}</div>
              )}
              {checkReport.placesWithPeople.length > 0 && (
                <div className="text-amber-600">
                  Places flagged: {checkReport.placesWithPeople.map((p) => p.promptId).join(', ')}
                </div>
              )}
              <div>
                Missing sample ({missingCount}): {checkReport.missingIds.slice(0, 12).join(', ')}
                {missingCount > 12 ? '…' : ''}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Prompt Copy & Bulk Review Controls */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          data-testid="image-studio-copy-all-btn"
          disabled={filteredPrompts.length === 0}
          onClick={() => void handleCopyAllVisible()}
          style={{
            backgroundColor: copiedAll
              ? isDark
                ? 'rgba(16, 185, 129, 0.22)'
                : '#D1FAE5'
              : tokens.primaryMint,
            color: '#0E5C4D',
          }}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-[11px] font-bold cursor-pointer disabled:opacity-45"
        >
          {copiedAll ? <Check size={13} /> : <Copy size={13} />}
          <span>
            {copiedAll
              ? `تم نسخ ${filteredPrompts.length} برومبت`
              : `نسخ الكل (${filteredPrompts.length}) — الاسم_ البرومبت`}
          </span>
        </button>

        {generatedCount > 0 && (
          <button
            type="button"
            data-testid="image-studio-approve-all-generated"
            disabled={bulkApproving}
            onClick={() => void handleApproveAllGenerated()}
            style={{
              backgroundColor: tokens.surface,
              borderColor: tokens.borderSubtle,
              color: tokens.deepAccent,
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-[11px] font-bold cursor-pointer disabled:opacity-45"
          >
            {bulkApproving ? <Loader2 size={13} className="animate-spin" /> : <CheckCheck size={13} />}
            <span>Approve all pending ({generatedCount})</span>
          </button>
        )}
      </div>

      {/* Filter Chips & Search */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5" data-testid="yarub-images-filter-chips">
          {FILTER_CHIPS.map((chip) => {
            const active = filter === chip.id;
            const chipCount = filterYarubPrompts(prompts, storedMap, chip.id).length;
            return (
              <button
                key={chip.id}
                type="button"
                data-testid={`yarub-filter-${chip.id}`}
                aria-pressed={active}
                onClick={() => setFilter(chip.id)}
                style={{
                  backgroundColor: active ? tokens.deepAccent : tokens.surface,
                  color: active ? (isDark ? '#0B2420' : '#FFFFFF') : tokens.textSecondary,
                  borderColor: active ? tokens.deepAccent : tokens.borderSubtle,
                }}
                className="px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer"
              >
                {chip.label} ({chipCount})
              </button>
            );
          })}
        </div>

        <label className="relative flex items-center min-w-[180px] flex-1 sm:flex-initial">
          <Search
            size={13}
            className="absolute start-2.5 pointer-events-none opacity-55"
            style={{ color: tokens.textSecondary }}
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ابحث بالاسم أو المعرّف..."
            data-testid="image-studio-search-input"
            style={{
              backgroundColor: tokens.surface,
              borderColor: tokens.borderSubtle,
              color: tokens.textPrimary,
            }}
            className="w-full rounded-xl border ps-7 pe-2.5 py-1.5 text-[11px]"
          />
        </label>
      </div>

      {/* Card Grid */}
      <div className="space-y-4 max-h-[680px] overflow-y-auto pe-1" data-testid="yarub-images-list">
        {groupedPrompts.map((group) => (
          <div key={group.kind} className="space-y-2">
            <div
              className="sticky top-0 z-10 py-1.5 px-2.5 rounded-lg text-[11px] font-bold flex items-center justify-between"
              style={{
                backgroundColor: tokens.surface,
                color: tokens.deepAccent,
                borderBottom: `1px solid ${tokens.borderSubtle}`,
              }}
            >
              <span>{KIND_LABELS[group.kind]}</span>
              <span className="font-mono text-[10px]">{group.items.length}</span>
            </div>

            <div className="grid grid-cols-1 gap-2.5">
              {group.items.map((entry) => {
                const rec = storedMap.get(entry.id);
                const status = resolveRecordStatus(rec);
                const badge = STATUS_BADGE[status];
                const entity = findEntityForPromptId(pack?.entities, entry.id);
                const linkedChapters = findChaptersForPromptId(pack?.chapters, entry.id);
                const effectivePrompt = packOverrides[entry.id] ?? entry.prompt;
                const safety = validatePromptSafety({ ...entry, prompt: effectivePrompt }, entity);
                const refReq = resolveReferenceRequirement(entry, pack?.entities, storedMap);
                const isUploadingThis = uploadingId === entry.id;
                const ratio = getImageAspectRatio(entry.kind);
                const rowError = rowErrors[entry.id];
                const isHero = entry.id === YARUB_HERO_PROMPT_ID;
                const hasOverride = Boolean(packOverrides[entry.id]);
                const isCopied = copiedId === entry.id;

                return (
                  <div
                    key={entry.id}
                    data-testid={`yarub-prompt-row-${entry.id}`}
                    style={{
                      borderColor: !safety.allowed
                        ? '#EF4444'
                        : rec?.hasPeopleFlag
                        ? '#F59E0B'
                        : isHero
                        ? '#C9A45A'
                        : tokens.borderSubtle,
                      backgroundColor: tokens.card,
                    }}
                    className="rounded-xl border p-2.5 flex flex-col gap-2"
                  >
                    <div className="flex items-start gap-2.5">
                      {/* Thumbnail (shown when already uploaded / bundled) */}
                      <div
                        className={`rounded-lg overflow-hidden shrink-0 border flex items-center justify-center ${
                          ratio === '4:5' ? 'w-16 h-20' : 'w-24 h-[54px]'
                        }`}
                        style={{
                          borderColor: tokens.borderSubtle,
                          backgroundColor: tokens.surface,
                        }}
                      >
                        {rec ? (
                          <button
                            type="button"
                            onClick={() => openLightbox(entry, rec)}
                            className="w-full h-full block cursor-zoom-in"
                            aria-label={entry.name.ar}
                          >
                            <img
                              src={rec.dataUrl}
                              alt={entry.name.ar}
                              loading="lazy"
                              className="w-full h-full object-cover"
                            />
                          </button>
                        ) : (
                          <span className="text-[9px] font-mono opacity-45">
                            {entity?.faceAllowed === false ? 'neutral' : ratio}
                          </span>
                        )}
                      </div>

                      {/* Character Name & Metadata */}
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <span
                            data-testid={`yarub-character-name-${entry.id}`}
                            className="text-[13px] font-bold leading-snug"
                            style={{ color: tokens.textPrimary }}
                          >
                            {entry.name.ar}
                          </span>
                          <span
                            data-testid={`image-status-${entry.id}`}
                            style={{ backgroundColor: badge.bg, color: badge.color }}
                            className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold inline-flex items-center gap-0.5 shrink-0"
                          >
                            {status === 'approved' && <CheckCircle2 size={10} />}
                            {status === 'rejected' && <XCircle size={10} />}
                            {badge.label}
                          </span>
                        </div>

                        <div
                          dir="ltr"
                          className="text-[9px] font-mono flex flex-wrap gap-x-2 gap-y-0.5"
                          style={{ color: tokens.textSecondary }}
                        >
                          <span>{entry.id}</span>
                          <span>{ratio}</span>
                          {entity && <span>ent:{entity.id}</span>}
                          {linkedChapters.length > 0 && (
                            <span>ch:{linkedChapters.map((c) => c.order ?? c.id).join(',')}</span>
                          )}
                          {!linkedChapters.length && entry.chapter ? <span>ch:{entry.chapter}</span> : null}
                          {refReq.referenceId && <span>ref:{refReq.referenceId}</span>}
                          {hasOverride && (
                            <span className="text-indigo-600 dark:text-indigo-300 font-bold">
                              override
                            </span>
                          )}
                          {rec && (
                            <span>
                              {rec.width}×{rec.height} • {formatBytesCompact(rec.sizeBytes)}
                            </span>
                          )}
                        </div>

                        {!safety.allowed && (
                          <div dir="rtl" className="text-[10px] text-red-600 dark:text-red-300 font-bold text-start">
                            {safety.reason}
                          </div>
                        )}

                        {rec?.hasPeopleFlag && (
                          <div className="text-[10px] text-amber-700 dark:text-amber-300 inline-flex items-center gap-1 font-bold">
                            <AlertTriangle size={10} />
                            <span>يحتوي أشخاصاً {rec.peopleNote ? `— ${rec.peopleNote}` : ''}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Visible Prompt Box */}
                    <div
                      dir="ltr"
                      data-testid={`yarub-prompt-text-${entry.id}`}
                      style={{
                        backgroundColor: tokens.surface,
                        borderColor: tokens.borderSubtle,
                        color: tokens.textPrimary,
                      }}
                      className="rounded-lg border px-2.5 py-2 text-[11px] font-mono leading-relaxed whitespace-pre-wrap break-words select-text"
                    >
                      {effectivePrompt}
                    </div>

                    {rowError && (
                      <div className="flex items-start gap-1.5 rounded-lg bg-red-500/10 border border-red-400/40 px-2 py-1.5 text-[10px] text-red-700 dark:text-red-300">
                        <ShieldAlert size={12} className="shrink-0 mt-0.5" />
                        <span className="break-words">{rowError}</span>
                      </div>
                    )}

                    {/* Action Buttons */}
                    <div className="flex flex-wrap items-center gap-1.5 mt-auto pt-0.5">
                      <button
                        type="button"
                        data-testid={`yarub-copy-prompt-${entry.id}`}
                        aria-label={`نسخ ${entry.name.ar}`}
                        onClick={() => void handleCopyPrompt(entry)}
                        style={{
                          backgroundColor: isCopied
                            ? isDark
                              ? 'rgba(16, 185, 129, 0.24)'
                              : '#D1FAE5'
                            : tokens.primaryMint,
                          color: '#0E5C4D',
                          borderColor: isCopied ? '#10B981' : 'transparent',
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[10px] font-bold cursor-pointer"
                      >
                        {isCopied ? <Check size={11} /> : <Copy size={11} />}
                        <span>{isCopied ? 'تم النسخ ✓' : 'نسخ (الاسم_ البرومبت)'}</span>
                      </button>

                      {rec && status !== 'approved' && safety.allowed && (
                        <button
                          type="button"
                          data-testid={`image-approve-${entry.id}`}
                          onClick={() => void handleApproveItem(entry.id)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#0E5C4D] text-white text-[10px] font-bold cursor-pointer"
                        >
                          <Check size={11} />
                          <span>Approve</span>
                        </button>
                      )}

                      <button
                        type="button"
                        data-testid={`image-edit-prompt-${entry.id}`}
                        onClick={() => {
                          setEditingEntry(entry);
                          setEditDraft(packOverrides[entry.id] ?? entry.prompt);
                        }}
                        style={{
                          backgroundColor: tokens.surface,
                          color: tokens.textPrimary,
                          borderColor: tokens.borderSubtle,
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[10px] font-bold cursor-pointer"
                      >
                        <Edit3 size={11} />
                        <span>Edit prompt</span>
                      </button>

                      <label
                        style={{
                          backgroundColor: tokens.surface,
                          color: tokens.textPrimary,
                          borderColor: tokens.borderSubtle,
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[10px] font-bold cursor-pointer"
                      >
                        {isUploadingThis ? (
                          <Loader2 size={11} className="animate-spin" />
                        ) : (
                          <Upload size={11} />
                        )}
                        <span>{rec ? 'Upload instead' : 'Upload my own'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          disabled={isUploadingThis}
                          data-testid={`yarub-upload-${entry.id}`}
                          className="sr-only"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            if (f) requestUpload(entry, f);
                          }}
                        />
                      </label>

                      {rec && (
                        <>
                          {status !== 'rejected' && (
                            <button
                              type="button"
                              onClick={() => void handleRejectItem(entry.id)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-amber-500/40 text-amber-700 dark:text-amber-300 text-[10px] font-bold cursor-pointer"
                            >
                              <XCircle size={11} />
                              <span>Reject</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => downloadSingleYarubImage(rec)}
                            style={{
                              backgroundColor: tokens.surface,
                              color: tokens.deepAccent,
                              borderColor: tokens.borderSubtle,
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[10px] font-bold cursor-pointer"
                          >
                            <Download size={11} />
                            <span>Save</span>
                          </button>
                          <button
                            type="button"
                            data-testid={`yarub-delete-${entry.id}`}
                            aria-label={`حذف ${entry.name.ar}`}
                            onClick={() => void deleteYarubImage(entry.id)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-red-400/35 text-red-600 dark:text-red-300 text-[10px] font-bold cursor-pointer ms-auto"
                          >
                            <Trash2 size={11} />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}

        {groupedPrompts.length === 0 && pack && (
          <p className="text-center text-[11px] py-4 opacity-70">
            لا توجد عناصر مطابقة للبحث أو الفلتر الحالي.
          </p>
        )}
      </div>

      {/* Confirm Replace Modal (never uses window.confirm/alert) */}
      {confirmReplace && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          onClick={() => setConfirmReplace(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ backgroundColor: tokens.card, borderColor: tokens.borderSubtle }}
            className="max-w-sm w-full rounded-2xl border p-4 space-y-3 shadow-xl"
          >
            <h3 className="text-sm font-bold" style={{ color: tokens.deepAccent }}>
              استبدال الصورة الحالية؟
            </h3>
            <p className="text-xs leading-relaxed" style={{ color: tokens.textSecondary }}>
              توجد صورة محفوظة بالفعل للمعرّف{' '}
              <span className="font-mono font-bold">{confirmReplace.entry.id}</span>.
              هل تريد استبدالها بالصورة المرفوعة الجديدة؟ (ستحتاج إلى اعتمادها قبل عرضها للقراء.)
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmReplace(null)}
                style={{ borderColor: tokens.borderSubtle, color: tokens.textPrimary }}
                className="px-3 py-1.5 rounded-lg border text-xs font-bold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                data-testid="image-studio-confirm-replace-btn"
                onClick={confirmAndRunReplace}
                className="px-3 py-1.5 rounded-lg bg-[#0E5C4D] text-white text-xs font-bold cursor-pointer"
              >
                استبدال
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Prompt Override Modal */}
      {editingEntry && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          onClick={() => setEditingEntry(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ backgroundColor: tokens.card, borderColor: tokens.borderSubtle }}
            className="max-w-lg w-full rounded-2xl border p-4 space-y-3 shadow-xl"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold" style={{ color: tokens.deepAccent }}>
                تعديل البرومبت — {editingEntry.name.ar} ({editingEntry.id})
              </h3>
              <button
                type="button"
                onClick={() => setEditingEntry(null)}
                className="cursor-pointer opacity-70 hover:opacity-100"
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>
            <p className="text-[10px]" style={{ color: tokens.textSecondary }}>
              الأصل داخل ملف الباك لا يتغير أبداً. التعديل يُحفظ كـ override مستقل.
            </p>
            <textarea
              dir="ltr"
              rows={7}
              value={editDraft}
              onChange={(e) => setEditDraft(e.target.value)}
              style={{
                backgroundColor: tokens.surface,
                borderColor: tokens.borderSubtle,
                color: tokens.textPrimary,
              }}
              className="w-full rounded-xl border p-2.5 text-[11px] font-mono leading-relaxed"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setEditDraft(editingEntry.prompt)}
                style={{ borderColor: tokens.borderSubtle, color: tokens.textSecondary }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer"
              >
                <RotateCcw size={12} />
                <span>Reset original</span>
              </button>
              <button
                type="button"
                onClick={handleSavePromptOverride}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0E5C4D] text-white text-[11px] font-bold cursor-pointer"
              >
                <Check size={12} />
                <span>Save override</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </Card>
  );
};

export default YarubImagesPanel;
