/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Whole-Chapter Mini Audio Player:
 * - Single "Listen to the chapter" CTA / Play-Pause, Stop, Skip Prev/Next Chunk
 * - Whole-chapter seekable progress bar with elapsed & estimated/exact total time (mm:ss)
 * - Friendly error banner + Retry button on failed chunk (no Web Speech mid-chapter fallback)
 * - Man / Woman narrator switch, speed slider (0.7x - 1.3x), sleep timer (15/30/60m)
 * - "Follow along" toggle + "Auto-play next chapter" toggle (default OFF)
 * - Media Session lock-screen note
 */

import React from 'react';
import {
  Play,
  Pause,
  Square,
  Volume2,
  Gauge,
  SkipBack,
  SkipForward,
  Moon,
  Info,
  Headphones,
  Loader2,
  X,
  RefreshCw,
  AlertTriangle,
  LocateFixed,
  FastForward,
} from 'lucide-react';
import { useTheme } from '../../theme/ThemeContext';
import { useI18n } from '../../i18n/i18n';
import type { SpeechReaderState, SpeechSpeed } from '../../hooks/useSpeechReader';
import type { NeuralVoiceGender } from '../../content/ttsConfig';
import type {
  GeminiFallbackNotice,
  GeminiPlaybackErrorState,
} from '../../hooks/useGeminiAudioReader';
import {
  MIN_TTS_RATE,
  MAX_TTS_RATE,
  SLEEP_TIMER_OPTIONS,
  type SleepTimerMinutes,
} from '../../utils/ttsUtils';

export interface SpeechReaderBarProps {
  mode?: 'neural' | 'web-speech';
  state: SpeechReaderState;
  isPreparing?: boolean;
  isMergedPlayback?: boolean;
  errorState?: GeminiPlaybackErrorState | null;
  onRetryChunk?: () => void;
  onDismissError?: () => void;
  fallbackNotice?: GeminiFallbackNotice | null;
  onDismissFallbackNotice?: () => void;
  speed: SpeechSpeed;
  speechLang: string;
  isSupported: boolean;
  elapsedSeconds?: number;
  totalEstimatedSeconds?: number;
  readyChunksCount?: number;
  currentIndex?: number;
  totalItems?: number;
  onSeekToTime?: (seconds: number) => void;
  followAlong?: boolean;
  onToggleFollowAlong?: (enabled: boolean) => void;
  autoPlayNextChapter?: boolean;
  onToggleAutoPlayNextChapter?: (enabled: boolean) => void;
  showAutoPlayNext?: boolean;
  sleepTimerMinutes?: SleepTimerMinutes | null;
  sleepRemainingSeconds?: number;
  preferredVoice?: NeuralVoiceGender;
  onChangeVoice?: (voice: NeuralVoiceGender) => void;
  onPlayPause: () => void;
  onStop: () => void;
  onSkipPrev?: () => void;
  onSkipNext?: () => void;
  onChangeSpeed: (speed: SpeechSpeed) => void;
  onChangeSleepTimer?: (minutes: SleepTimerMinutes | null) => void;
  activePartLabel?: string;
  showListenBothParts?: boolean;
  onListenBothParts?: () => void;
}

function formatTimeMmSs(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const SpeechReaderBar: React.FC<SpeechReaderBarProps> = ({
  mode = 'neural',
  state,
  isPreparing = false,
  isMergedPlayback = false,
  errorState = null,
  onRetryChunk,
  onDismissError,
  fallbackNotice = null,
  onDismissFallbackNotice,
  speed,
  speechLang,
  isSupported,
  elapsedSeconds = 0,
  totalEstimatedSeconds = 0,
  readyChunksCount = 0,
  currentIndex = 0,
  totalItems = 0,
  onSeekToTime,
  followAlong = true,
  onToggleFollowAlong,
  autoPlayNextChapter = false,
  onToggleAutoPlayNextChapter,
  showAutoPlayNext = true,
  sleepTimerMinutes = null,
  sleepRemainingSeconds = 0,
  preferredVoice = 'male',
  onChangeVoice,
  onPlayPause,
  onStop,
  onSkipPrev,
  onSkipNext,
  onChangeSpeed,
  onChangeSleepTimer,
  activePartLabel,
  showListenBothParts = false,
  onListenBothParts,
}) => {
  const { tokens, isDark } = useTheme();
  const { t, dir } = useI18n();

  if (mode !== 'neural' && !isSupported) return null;

  const statusText =
    state === 'playing'
      ? t('speech.playing')
      : state === 'paused'
      ? t('speech.paused')
      : t('speech.ready');

  const formattedSpeed = `${Number(speed).toFixed(2).replace(/\.00$/, '.0')}x`;
  const voiceLabel = (v: NeuralVoiceGender) =>
    v === 'male' ? t('speech.genderMan') : t('speech.genderWoman');

  const errorBannerText = errorState
    ? errorState.code === 'QUOTA_EXCEEDED'
      ? t('speech.geminiQuotaErrorPaused')
      : errorState.code === 'DAILY_LIMIT'
      ? t('speech.geminiDailyLimitPaused')
      : t('speech.geminiChunkErrorPaused')
    : null;

  const fallbackText =
    fallbackNotice?.kind === 'quota'
      ? t('speech.geminiQuotaFallback')
      : fallbackNotice?.kind === 'daily_limit'
      ? t('speech.geminiDailyLimitFallback')
      : fallbackNotice?.kind === 'error'
      ? t('speech.geminiErrorFallback')
      : null;

  const safeTotal = Math.max(0, totalEstimatedSeconds);
  const safeElapsed = Math.min(safeTotal > 0 ? safeTotal : elapsedSeconds, Math.max(0, elapsedSeconds));
  const seekMax = Math.max(1, Math.round(safeTotal));

  return (
    <section
      data-testid="speech-reader-bar"
      data-reader-mode={mode}
      dir={dir}
      aria-label={t('speech.title')}
      style={{
        backgroundColor: tokens.surface,
        borderColor: tokens.border,
      }}
      className="p-3.5 rounded-[20px] border shadow-xs space-y-3"
    >
      {/* Top Row: Status + Main Listen to Chapter CTA / Playback Controls */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 min-w-0">
          <div
            style={{
              backgroundColor: isDark ? 'rgba(127, 209, 174, 0.2)' : 'rgba(127, 209, 174, 0.28)',
              color: tokens.deepAccent,
            }}
            className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
          >
            {isPreparing ? (
              <Loader2 size={18} className="animate-spin" />
            ) : mode === 'neural' ? (
              <Headphones size={18} className={state === 'playing' ? 'animate-pulse' : ''} />
            ) : (
              <Volume2 size={18} className={state === 'playing' ? 'animate-pulse' : ''} />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span
                style={{ color: tokens.deepAccent }}
                className="text-xs font-bold font-['Cairo',sans-serif]"
              >
                {t('speech.title')}
              </span>
              {mode === 'neural' && (
                <span
                  data-testid="speech-neural-badge"
                  style={{
                    backgroundColor: isDark ? 'rgba(127, 209, 174, 0.22)' : '#D9F3E7',
                    color: isDark ? '#9FE8CC' : '#0E5C4D',
                  }}
                  className="text-[10px] font-bold px-2 py-0.5 rounded-full"
                >
                  {t('speech.geminiBadge')}
                </span>
              )}
              <span
                style={{
                  backgroundColor: tokens.coolBlueTint,
                  color: tokens.coolBlueAccent,
                }}
                className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full"
              >
                {speechLang}
              </span>
              {activePartLabel && (
                <span
                  data-testid="speech-active-part-badge"
                  style={{
                    backgroundColor: isDark ? 'rgba(127, 209, 174, 0.16)' : '#E8F8F2',
                    color: tokens.deepAccent,
                    borderColor: tokens.borderSubtle,
                  }}
                  className="text-[10px] font-bold px-2 py-0.5 rounded-full border"
                >
                  {t('speech.activePartIndicator', { part: activePartLabel })}
                </span>
              )}
              {state !== 'idle' && totalItems > 0 && (
                <span
                  data-testid="speech-queue-progress"
                  style={{
                    backgroundColor: tokens.card,
                    color: tokens.deepAccent,
                    borderColor: tokens.borderSubtle,
                  }}
                  className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border"
                  title={isMergedPlayback ? t('speech.cachedWholeChapter') : undefined}
                >
                  {isMergedPlayback
                    ? `✓ ${totalItems}/${totalItems}`
                    : `${Math.min(totalItems, Math.max(1, readyChunksCount))}/${totalItems}`}
                </span>
              )}
              {isPreparing && (
                <span
                  data-testid="speech-preparing-indicator"
                  style={{
                    backgroundColor: tokens.coolBlueTint,
                    color: tokens.coolBlueAccent,
                  }}
                  className="text-[10px] font-bold px-2 py-0.5 rounded-full inline-flex items-center gap-1"
                >
                  <Loader2 size={10} className="animate-spin" />
                  <span>{t('speech.preparingAudio')}</span>
                </span>
              )}
              {sleepTimerMinutes && sleepRemainingSeconds > 0 && (
                <span
                  data-testid="speech-sleep-countdown"
                  style={{
                    backgroundColor: isDark ? 'rgba(127, 209, 174, 0.18)' : '#E5F7EF',
                    color: isDark ? '#9FE8CC' : '#0E5C4D',
                    borderColor: tokens.borderSubtle,
                  }}
                  className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border inline-flex items-center gap-1"
                >
                  <Moon size={10} />
                  <span>{formatTimeMmSs(sleepRemainingSeconds)}</span>
                </span>
              )}
            </div>
            <p style={{ color: tokens.textSecondary }} className="text-[11px] truncate">
              {statusText}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {onSkipPrev && state !== 'idle' && (
            <button
              type="button"
              data-testid="speech-skip-prev"
              onClick={onSkipPrev}
              disabled={currentIndex <= 0}
              style={{
                backgroundColor: tokens.card,
                borderColor: tokens.border,
                color: tokens.textPrimary,
              }}
              className="inline-flex items-center justify-center w-10 h-10 min-w-[40px] min-h-[40px] rounded-xl border hover:opacity-85 disabled:opacity-35 active:scale-95 transition-all cursor-pointer disabled:cursor-default"
              aria-label={t('speech.prev')}
              title={t('speech.prev')}
            >
              <SkipBack size={15} className={dir === 'rtl' ? 'rotate-180' : ''} />
            </button>
          )}

          <button
            type="button"
            data-testid="speech-play-pause"
            onClick={onPlayPause}
            style={{
              backgroundColor: tokens.primaryMint,
              color: '#0E5C4D',
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold shadow-2xs hover:opacity-90 active:scale-95 transition-all cursor-pointer min-h-[44px]"
            aria-label={
              state === 'playing'
                ? t('speech.pause')
                : state === 'paused'
                ? t('speech.resume')
                : t('speech.listenChapter')
            }
          >
            {state === 'playing' ? <Pause size={15} /> : <Play size={15} />}
            <span>
              {state === 'playing'
                ? t('speech.pause')
                : state === 'paused'
                ? t('speech.resume')
                : t('speech.listenChapter')}
            </span>
          </button>

          {onSkipNext && state !== 'idle' && (
            <button
              type="button"
              data-testid="speech-skip-next"
              onClick={onSkipNext}
              style={{
                backgroundColor: tokens.card,
                borderColor: tokens.border,
                color: tokens.textPrimary,
              }}
              className="inline-flex items-center justify-center w-10 h-10 min-w-[40px] min-h-[40px] rounded-xl border hover:opacity-85 active:scale-95 transition-all cursor-pointer"
              aria-label={t('speech.next')}
              title={t('speech.next')}
            >
              <SkipForward size={15} className={dir === 'rtl' ? 'rotate-180' : ''} />
            </button>
          )}

          {state !== 'idle' && (
            <button
              type="button"
              data-testid="speech-stop"
              onClick={onStop}
              style={{
                backgroundColor: tokens.card,
                borderColor: tokens.border,
                color: tokens.textPrimary,
              }}
              className="inline-flex items-center justify-center w-10 h-10 min-w-[40px] min-h-[40px] rounded-xl border hover:opacity-85 active:scale-95 transition-all cursor-pointer"
              aria-label={t('speech.stop')}
              title={t('speech.stop')}
            >
              <Square size={15} />
            </button>
          )}
        </div>
      </div>

      {showListenBothParts && onListenBothParts && mode === 'neural' && (
        <div className="flex items-center justify-end pt-0.5">
          <button
            type="button"
            data-testid="speech-listen-both-parts"
            onClick={onListenBothParts}
            style={{
              backgroundColor: tokens.card,
              borderColor: tokens.border,
              color: tokens.deepAccent,
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-[11px] font-bold hover:opacity-90 active:scale-95 transition-all cursor-pointer min-h-[36px]"
          >
            <FastForward size={13} />
            <span>{t('speech.listenBothParts')}</span>
          </button>
        </div>
      )}

      {/* Whole-Chapter Progress & Seek Bar */}
      {mode === 'neural' && (state !== 'idle' || safeTotal > 0) && (
        <div
          data-testid="speech-progress-container"
          className="pt-2 border-t space-y-1"
          style={{ borderColor: tokens.borderSubtle }}
        >
          <div className="flex items-center gap-2.5" dir="ltr">
            <span
              data-testid="speech-elapsed-time"
              style={{ color: tokens.textSecondary }}
              className="text-[11px] font-mono font-bold tabular-nums min-w-[42px]"
            >
              {formatTimeMmSs(safeElapsed)}
            </span>
            <input
              type="range"
              data-testid="speech-progress-slider"
              min={0}
              max={seekMax}
              step={1}
              value={Math.min(seekMax, Math.round(safeElapsed))}
              onChange={(e) => onSeekToTime?.(Number(e.target.value))}
              disabled={!onSeekToTime || safeTotal <= 0}
              aria-label={t('speech.seekChapter')}
              className="flex-1 accent-[#0E5C4D] cursor-pointer h-6 disabled:opacity-50"
            />
            <span
              data-testid="speech-total-time"
              style={{ color: tokens.deepAccent }}
              className="text-[11px] font-mono font-bold tabular-nums min-w-[42px] text-end"
            >
              {safeTotal > 0 ? formatTimeMmSs(safeTotal) : '--:--'}
            </span>
          </div>
        </div>
      )}

      {/* Chunk Failure Banner + Retry CTA (NO silent Web Speech fallback) */}
      {errorBannerText && (
        <div
          data-testid="speech-error-banner"
          role="alert"
          style={{
            backgroundColor: isDark ? 'rgba(217, 83, 79, 0.16)' : '#FDECEC',
            borderColor: '#D9534F',
            color: isDark ? '#FECACA' : '#991B1B',
          }}
          className="px-3 py-2.5 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 flex-wrap"
        >
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <AlertTriangle size={15} className="shrink-0" />
            <span>{errorBannerText}</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {onRetryChunk && (
              <button
                type="button"
                data-testid="speech-retry-btn"
                onClick={onRetryChunk}
                style={{
                  backgroundColor: '#D9534F',
                  color: '#FFFFFF',
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-bold hover:opacity-90 cursor-pointer min-h-[34px]"
              >
                <RefreshCw size={12} />
                <span>{t('common.retry')}</span>
              </button>
            )}
            {onDismissError && (
              <button
                type="button"
                onClick={onDismissError}
                aria-label={t('common.close')}
                className="p-1 rounded-lg hover:opacity-80 cursor-pointer"
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Optional Settings Preview Notice */}
      {fallbackText && (
        <div
          data-testid="speech-fallback-notice"
          role="status"
          style={{
            backgroundColor: isDark ? 'rgba(74, 144, 217, 0.16)' : '#E8F1FB',
            borderColor: '#4A90D9',
            color: isDark ? '#DDF3EC' : '#0E5C4D',
          }}
          className="px-3 py-2 rounded-xl border text-[11px] font-semibold flex items-center justify-between gap-2"
        >
          <span>{fallbackText}</span>
          {onDismissFallbackNotice && (
            <button
              type="button"
              onClick={onDismissFallbackNotice}
              aria-label={t('common.close')}
              className="p-1 rounded-lg hover:opacity-80 cursor-pointer shrink-0"
            >
              <X size={13} />
            </button>
          )}
        </div>
      )}

      {/* Narrator: Man / Woman Toggle */}
      {mode === 'neural' && onChangeVoice && (
        <div
          data-testid="speech-narrator-switcher"
          className="flex flex-col gap-1.5 pt-2 border-t"
          style={{ borderColor: tokens.borderSubtle }}
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span
              style={{ color: tokens.textSecondary }}
              className="inline-flex items-center gap-1.5 text-[11px] font-bold shrink-0"
            >
              <Headphones size={13} style={{ color: tokens.coolBlueAccent }} />
              <span>{t('speech.narratorLabel')}</span>
            </span>

            <div
              className="flex items-center gap-1.5"
              role="group"
              aria-label={t('speech.narratorLabel')}
            >
              {(['male', 'female'] as const).map((voiceOption) => {
                const isSelected = preferredVoice === voiceOption;
                return (
                  <button
                    key={voiceOption}
                    type="button"
                    data-testid={`speech-narrator-${voiceOption}`}
                    onClick={() => onChangeVoice(voiceOption)}
                    aria-pressed={isSelected}
                    style={{
                      backgroundColor: isSelected ? tokens.deepAccent : tokens.card,
                      color: isSelected ? (isDark ? '#0B2420' : '#FFFFFF') : tokens.textSecondary,
                      borderColor: isSelected ? tokens.deepAccent : tokens.borderSubtle,
                    }}
                    className="px-3 py-1.5 rounded-lg border text-[11px] font-bold transition-all cursor-pointer min-h-[36px]"
                  >
                    {voiceLabel(voiceOption)}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Speed Slider Row (0.7x - 1.3x) */}
      <div
        className="flex items-center justify-between gap-3 pt-2 border-t flex-wrap sm:flex-nowrap"
        style={{ borderColor: tokens.borderSubtle }}
      >
        <label
          htmlFor="player-speed-slider"
          style={{ color: tokens.textSecondary }}
          className="inline-flex items-center gap-1.5 text-[11px] font-bold shrink-0"
        >
          <Gauge size={13} style={{ color: tokens.coolBlueAccent }} />
          <span>{t('speech.speed')}</span>
        </label>

        <div className="flex-1 min-w-[140px] flex items-center gap-2.5">
          <input
            id="player-speed-slider"
            data-testid="speech-speed-slider"
            type="range"
            min={MIN_TTS_RATE}
            max={MAX_TTS_RATE}
            step={0.05}
            value={speed}
            onChange={(e) => onChangeSpeed(Number(e.target.value))}
            aria-label={t('speech.speed')}
            className="w-full accent-[#0E5C4D] cursor-pointer h-6"
          />
          <span
            data-testid="speech-speed-value"
            style={{
              backgroundColor: tokens.card,
              color: tokens.deepAccent,
              borderColor: tokens.borderSubtle,
            }}
            className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-lg border shrink-0 min-w-[46px] text-center"
          >
            {formattedSpeed}
          </span>
        </div>
      </div>

      {/* Follow Along & Auto-Play Next Chapter Toggles */}
      {mode === 'neural' && (onToggleFollowAlong || (showAutoPlayNext && onToggleAutoPlayNextChapter)) && (
        <div
          className="flex items-center justify-between gap-2 pt-2 border-t flex-wrap"
          style={{ borderColor: tokens.borderSubtle }}
        >
          {onToggleFollowAlong && (
            <button
              type="button"
              data-testid="speech-follow-along-toggle"
              aria-pressed={followAlong}
              onClick={() => onToggleFollowAlong(!followAlong)}
              style={{
                backgroundColor: followAlong ? tokens.deepAccent : tokens.card,
                color: followAlong ? (isDark ? '#0B2420' : '#FFFFFF') : tokens.textSecondary,
                borderColor: followAlong ? tokens.deepAccent : tokens.borderSubtle,
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-[11px] font-bold transition-all cursor-pointer min-h-[36px]"
            >
              <LocateFixed size={13} />
              <span>{t('speech.followAlong')}</span>
            </button>
          )}

          {showAutoPlayNext && onToggleAutoPlayNextChapter && (
            <button
              type="button"
              data-testid="speech-auto-next-toggle"
              aria-pressed={autoPlayNextChapter}
              onClick={() => onToggleAutoPlayNextChapter(!autoPlayNextChapter)}
              style={{
                backgroundColor: autoPlayNextChapter ? tokens.deepAccent : tokens.card,
                color: autoPlayNextChapter
                  ? isDark
                    ? '#0B2420'
                    : '#FFFFFF'
                  : tokens.textSecondary,
                borderColor: autoPlayNextChapter ? tokens.deepAccent : tokens.borderSubtle,
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-[11px] font-bold transition-all cursor-pointer min-h-[36px]"
            >
              <FastForward size={13} />
              <span>{t('speech.autoPlayNextChapter')}</span>
            </button>
          )}
        </div>
      )}

      {/* Sleep Timer Row (Off / 15m / 30m / 60m) */}
      {onChangeSleepTimer && (
        <div
          className="flex items-center justify-between gap-2 pt-2 border-t flex-wrap"
          style={{ borderColor: tokens.borderSubtle }}
        >
          <span
            style={{ color: tokens.textSecondary }}
            className="inline-flex items-center gap-1.5 text-[11px] font-bold shrink-0"
          >
            <Moon size={13} style={{ color: tokens.coolBlueAccent }} />
            <span>{t('speech.sleepTimer')}</span>
          </span>

          <div
            className="flex items-center gap-1.5 flex-wrap"
            role="group"
            aria-label={t('speech.sleepTimer')}
          >
            <button
              type="button"
              data-testid="speech-sleep-off"
              onClick={() => onChangeSleepTimer(null)}
              aria-pressed={!sleepTimerMinutes}
              style={{
                backgroundColor: !sleepTimerMinutes ? tokens.deepAccent : tokens.card,
                color: !sleepTimerMinutes ? (isDark ? '#0B2420' : '#FFFFFF') : tokens.textSecondary,
                borderColor: !sleepTimerMinutes ? tokens.deepAccent : tokens.borderSubtle,
              }}
              className="px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition-all cursor-pointer min-h-[36px]"
            >
              {t('speech.sleepOff')}
            </button>

            {SLEEP_TIMER_OPTIONS.map((mins) => {
              const active = sleepTimerMinutes === mins;
              return (
                <button
                  key={mins}
                  type="button"
                  data-testid={`speech-sleep-${mins}`}
                  onClick={() => onChangeSleepTimer(active ? null : mins)}
                  aria-pressed={active}
                  style={{
                    backgroundColor: active ? tokens.deepAccent : tokens.card,
                    color: active ? (isDark ? '#0B2420' : '#FFFFFF') : tokens.textSecondary,
                    borderColor: active ? tokens.deepAccent : tokens.borderSubtle,
                  }}
                  className="px-2.5 py-1.5 rounded-lg border text-[11px] font-mono font-bold transition-all cursor-pointer min-h-[36px]"
                >
                  {t('speech.sleepMinutes', { min: mins })}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Screen-Off Playback Status Note */}
      <div
        data-testid="speech-screen-off-note"
        style={{ color: tokens.textSecondary }}
        className="flex items-center gap-1.5 text-[11px] pt-1 opacity-90"
      >
        <Info size={12} className="shrink-0" style={{ color: tokens.coolBlueAccent }} />
        <span>
          {mode === 'neural' ? t('speech.lockScreenSupported') : t('speech.screenOffNote')}
        </span>
      </div>
    </section>
  );
};

export default SpeechReaderBar;
