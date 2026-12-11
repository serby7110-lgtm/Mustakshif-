/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Narration Settings Card for Settings Screen:
 * - Primary Gemini TTS Narrator switch (Man / Woman) per UI language + Preview button
 * - Reading speed slider (0.7x - 1.3x) synced between Gemini TTS and Web Speech fallback
 * - Secondary device Web Speech fallback voices & pitch controls
 * - Daily generation usage counter (out of DAILY_GEMINI_TTS_LIMIT)
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Volume2,
  Play,
  Square,
  AlertCircle,
  Gauge,
  Sliders,
  Info,
  Headphones,
  Loader2,
} from 'lucide-react';
import { useTheme } from '../../theme/ThemeContext';
import { useI18n } from '../../i18n/i18n';
import { useSpeechReader } from '../../hooks/useSpeechReader';
import { useGeminiAudioReader } from '../../hooks/useGeminiAudioReader';
import {
  MIN_TTS_RATE,
  MAX_TTS_RATE,
  MIN_TTS_PITCH,
  MAX_TTS_PITCH,
  filterAndLabelVoicesForLang,
  selectBestVoice,
  type NarrationGenderPref,
} from '../../utils/ttsUtils';
import {
  GEMINI_TTS_STATS_EVENT,
  getGeminiTtsStats,
  resolveGeminiVoiceName,
  type GeminiAudioTelemetryStats,
} from '../../utils/geminiTtsUtils';
import type { NeuralVoiceGender } from '../../content/ttsConfig';

export const NarrationSettingsCard: React.FC = () => {
  const { tokens, isDark } = useTheme();
  const { t, lang, dir } = useI18n();

  const geminiReader = useGeminiAudioReader(lang);
  const {
    voicesForLang,
    voicesReady,
    isSupported,
    settings,
    updateSettings,
    previewVoice,
    stopPreview: stopFallbackPreview,
    previewingVoiceURI,
  } = useSpeechReader(lang);

  const [stats, setStats] = useState<GeminiAudioTelemetryStats>(() => getGeminiTtsStats());

  useEffect(() => {
    setStats(getGeminiTtsStats());
    const syncStats = () => setStats(getGeminiTtsStats());
    window.addEventListener(GEMINI_TTS_STATS_EVENT, syncStats);
    window.addEventListener('storage', syncStats);
    return () => {
      window.removeEventListener(GEMINI_TTS_STATS_EVENT, syncStats);
      window.removeEventListener('storage', syncStats);
    };
  }, []);

  const labeledVoices = useMemo(
    () =>
      filterAndLabelVoicesForLang(voicesForLang, lang, {
        unknownVoicePattern: (num) => t('speech.voiceNumber', { num }),
        manLabel: t('speech.genderMan'),
        womanLabel: t('speech.genderWoman'),
      }),
    [voicesForLang, lang, t]
  );

  const effectiveSelectedVoice = useMemo(
    () => selectBestVoice(voicesForLang, lang, settings),
    [voicesForLang, lang, settings]
  );

  const sampleText = t('speech.previewSample');
  const langUpper = lang.toUpperCase();
  const activeVoiceName = resolveGeminiVoiceName(lang, geminiReader.preferredVoice);
  const isGeminiPreviewing = geminiReader.previewingGender === geminiReader.preferredVoice;

  const handleSelectGeminiGender = (voiceGender: NeuralVoiceGender) => {
    geminiReader.setPreferredVoice(voiceGender);
    const pref: NarrationGenderPref = voiceGender === 'female' ? 'woman' : 'man';
    const firstMatch = labeledVoices.find((lv) => lv.gender === pref);
    updateSettings({
      gender: pref,
      voiceURI: firstMatch ? firstMatch.voice.voiceURI : null,
    });
  };

  const handleSpeedChange = (nextRate: number) => {
    geminiReader.setSpeed(nextRate);
    updateSettings({ rate: nextRate });
  };

  const handleToggleGeminiPreview = () => {
    if (isGeminiPreviewing) {
      geminiReader.stopPreview();
    } else {
      void geminiReader.previewGeminiVoice(geminiReader.preferredVoice, sampleText, lang);
    }
  };

  const fallbackText =
    geminiReader.fallbackNotice?.kind === 'quota'
      ? t('speech.geminiQuotaFallback')
      : geminiReader.fallbackNotice?.kind === 'daily_limit'
      ? t('speech.geminiDailyLimitFallback')
      : geminiReader.fallbackNotice?.kind === 'error'
      ? t('speech.geminiErrorFallback')
      : null;

  return (
    <div
      data-testid="narration-settings-section"
      dir={dir}
      className="space-y-3 pt-1"
    >
      <div className="flex items-center justify-between gap-2 ps-1">
        <h3
          style={{ color: tokens.textPrimary }}
          className="font-['Aref_Ruqaa',serif] text-lg font-bold flex items-center gap-2"
        >
          <Volume2 size={18} style={{ color: tokens.deepAccent }} />
          <span>{t('speech.narrationTitle')}</span>
        </h3>
        <span
          style={{
            backgroundColor: tokens.coolBlueTint,
            color: tokens.coolBlueAccent,
          }}
          className="text-[10px] font-mono font-bold px-2.5 py-0.5 rounded-full"
        >
          {langUpper}
        </span>
      </div>

      <div
        style={{
          backgroundColor: tokens.card,
          borderColor: tokens.border,
        }}
        className="rounded-[22px] border shadow-xs p-4 space-y-4 transition-colors text-start"
      >
        <p style={{ color: tokens.textSecondary }} className="text-xs leading-relaxed">
          {t('speech.geminiNarratorDesc')}
        </p>

        {/* 1. Primary Gemini AI Narrator: Man / Woman + Preview Button */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Headphones size={15} style={{ color: tokens.deepAccent }} />
              <span style={{ color: tokens.textPrimary }} className="text-xs font-bold">
                {t('speech.narratorLabel')}
              </span>
              <span
                style={{
                  backgroundColor: isDark ? 'rgba(127, 209, 174, 0.16)' : '#D9F3E7',
                  color: tokens.deepAccent,
                }}
                className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full"
              >
                {activeVoiceName}
              </span>
            </div>

            <span
              data-testid="narration-daily-usage"
              style={{ color: tokens.textSecondary }}
              className="text-[11px] font-mono"
            >
              {t('speech.dailyUsageLabel')}: {stats.dailyGeneratedCount}/{stats.dailyLimit}
            </span>
          </div>

          <div
            className="grid grid-cols-2 gap-2"
            role="radiogroup"
            aria-label={t('speech.narratorLabel')}
          >
            {(['male', 'female'] as const).map((voiceOption) => {
              const active = geminiReader.preferredVoice === voiceOption;
              const labelKey = voiceOption === 'male' ? 'speech.genderMan' : 'speech.genderWoman';
              const prebuiltName = resolveGeminiVoiceName(lang, voiceOption);
              return (
                <button
                  key={voiceOption}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  data-testid={`narration-gender-${voiceOption === 'male' ? 'man' : 'woman'}`}
                  onClick={() => handleSelectGeminiGender(voiceOption)}
                  style={{
                    backgroundColor: active ? tokens.primaryMint : tokens.surface,
                    color: active ? '#0E5C4D' : tokens.textPrimary,
                    borderColor: active ? tokens.deepAccent : tokens.borderSubtle,
                  }}
                  className="px-3 py-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer min-h-[44px] flex items-center justify-center gap-1.5"
                >
                  <span>{t(labelKey)}</span>
                  <span className="text-[10px] font-mono opacity-75">({prebuiltName})</span>
                </button>
              );
            })}
          </div>

          {/* Preview button for active Man/Woman Gemini voice */}
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <button
              type="button"
              data-testid="narration-gemini-preview"
              onClick={handleToggleGeminiPreview}
              style={{
                backgroundColor: isGeminiPreviewing ? tokens.primaryMint : tokens.surface,
                color: isGeminiPreviewing ? '#0E5C4D' : tokens.deepAccent,
                borderColor: tokens.border,
              }}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border text-xs font-bold hover:opacity-90 active:scale-98 transition-all cursor-pointer min-h-[44px]"
            >
              {geminiReader.isPreviewPreparing ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  <span>{t('speech.preparingAudio')}</span>
                </>
              ) : isGeminiPreviewing ? (
                <>
                  <Square size={13} />
                  <span>{t('speech.stop')}</span>
                </>
              ) : (
                <>
                  <Play size={14} />
                  <span>
                    {t('speech.preview')} — {activeVoiceName}
                  </span>
                </>
              )}
            </button>
          </div>

          {fallbackText && (
            <div
              data-testid="narration-preview-fallback-notice"
              style={{
                backgroundColor: isDark ? 'rgba(74, 144, 217, 0.14)' : '#E8F1FB',
                borderColor: '#4A90D9',
                color: isDark ? '#DDF3EC' : '#0E5C4D',
              }}
              className="p-2.5 px-3 rounded-xl border text-[11px] font-semibold"
            >
              {fallbackText}
            </div>
          )}
        </div>

        {/* 2. Speed Slider (0.7x to 1.3x) */}
        <div
          className="space-y-1.5 pt-2 border-t"
          style={{ borderColor: tokens.borderSubtle }}
        >
          <div className="flex items-center justify-between text-xs">
            <label
              htmlFor="narration-speed-slider"
              style={{ color: tokens.textPrimary }}
              className="font-bold flex items-center gap-1.5"
            >
              <Gauge size={14} style={{ color: tokens.coolBlueAccent }} />
              <span>{t('speech.speed')}</span>
            </label>
            <span
              data-testid="narration-speed-value"
              style={{ color: tokens.deepAccent }}
              className="font-mono font-bold"
            >
              {settings.rate.toFixed(2).replace(/\.00$/, '.0')}x
            </span>
          </div>
          <input
            id="narration-speed-slider"
            data-testid="narration-speed-slider"
            type="range"
            min={MIN_TTS_RATE}
            max={MAX_TTS_RATE}
            step={0.05}
            value={settings.rate}
            onChange={(e) => handleSpeedChange(Number(e.target.value))}
            className="w-full accent-[#0E5C4D] cursor-pointer h-7"
          />
          <div
            style={{ color: tokens.textSecondary }}
            className="flex items-center justify-between text-[10px] font-mono"
          >
            <span>0.7x</span>
            <span>1.0x</span>
            <span>1.3x</span>
          </div>
        </div>

        {/* 3. Device Web Speech Fallback Options (Voice list + Pitch) */}
        {isSupported && (
          <details
            className="pt-2 border-t space-y-3"
            style={{ borderColor: tokens.borderSubtle }}
          >
            <summary
              style={{ color: tokens.textSecondary }}
              className="text-xs font-bold cursor-pointer select-none flex items-center justify-between"
            >
              <span>{t('speech.fallbackVoicesSection')}</span>
              <span className="text-[11px] font-mono">{labeledVoices.length}</span>
            </summary>

            <div className="space-y-3 pt-2">
              {!voicesReady && labeledVoices.length === 0 ? (
                <div
                  style={{
                    backgroundColor: tokens.surface,
                    borderColor: tokens.borderSubtle,
                    color: tokens.textSecondary,
                  }}
                  className="p-3 rounded-2xl border text-xs animate-pulse"
                >
                  {t('speech.loadingVoices')}
                </div>
              ) : labeledVoices.length === 0 ? (
                <div
                  data-testid="narration-no-voices-notice"
                  style={{
                    backgroundColor: isDark ? 'rgba(74, 144, 217, 0.14)' : '#E8F1FB',
                    borderColor: '#4A90D9',
                    color: isDark ? '#DDF3EC' : '#0E5C4D',
                  }}
                  className="p-3.5 rounded-2xl border space-y-1.5"
                >
                  <div className="flex items-center gap-2 text-xs font-bold">
                    <AlertCircle size={16} style={{ color: '#4A90D9' }} className="shrink-0" />
                    <span>{t('speech.noVoicesTitle')}</span>
                  </div>
                  <p className="text-[11px] leading-relaxed opacity-90">
                    {t('speech.noVoicesGuide')}
                  </p>
                </div>
              ) : (
                <div className="space-y-2 max-h-[220px] overflow-y-auto pe-0.5">
                  {labeledVoices.map((lv, idx) => {
                    const isSelected = effectiveSelectedVoice?.voiceURI === lv.voice.voiceURI;
                    const isPreviewing = previewingVoiceURI === lv.voice.voiceURI;
                    const genderBadgeText =
                      lv.genderBadge === 'man'
                        ? t('speech.genderMan')
                        : lv.genderBadge === 'woman'
                        ? t('speech.genderWoman')
                        : t('speech.voiceNumber', { num: lv.unknownIndex ?? idx + 1 });

                    return (
                      <div
                        key={lv.voice.voiceURI || `${lv.voice.name}-${idx}`}
                        data-testid={`narration-voice-row-${idx}`}
                        style={{
                          backgroundColor: isSelected
                            ? isDark
                              ? 'rgba(127, 209, 174, 0.16)'
                              : '#E9F8F1'
                            : tokens.surface,
                          borderColor: isSelected ? tokens.deepAccent : tokens.borderSubtle,
                        }}
                        className="p-2.5 px-3 rounded-2xl border flex items-center justify-between gap-2.5 transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            updateSettings({
                              voiceURI: lv.voice.voiceURI,
                              gender: lv.gender === 'unknown' ? 'auto' : lv.gender,
                            })
                          }
                          aria-pressed={isSelected}
                          className="flex-1 min-w-0 flex items-center gap-2.5 text-start cursor-pointer min-h-[40px]"
                        >
                          <div className="min-w-0 flex-1">
                            <span
                              style={{ color: tokens.textPrimary }}
                              className="block text-xs font-bold truncate"
                            >
                              {lv.displayLabel}
                            </span>
                            <span
                              style={{ color: tokens.textSecondary }}
                              className="text-[10px] font-mono"
                            >
                              {genderBadgeText} • {lv.voice.lang}
                            </span>
                          </div>
                        </button>

                        <button
                          type="button"
                          data-testid={`narration-preview-${idx}`}
                          onClick={() => {
                            if (isPreviewing) {
                              stopFallbackPreview();
                            } else {
                              previewVoice(lv.voice.voiceURI, sampleText, lang);
                            }
                          }}
                          style={{
                            backgroundColor: isPreviewing ? tokens.primaryMint : tokens.card,
                            color: isPreviewing ? '#0E5C4D' : tokens.deepAccent,
                            borderColor: tokens.border,
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer shrink-0 min-h-[38px]"
                        >
                          {isPreviewing ? <Square size={12} /> : <Play size={12} />}
                          <span>{t('speech.preview')}</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Pitch slider for fallback speech */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <label
                    htmlFor="narration-pitch-slider"
                    style={{ color: tokens.textPrimary }}
                    className="font-bold flex items-center gap-1.5"
                  >
                    <Sliders size={14} style={{ color: tokens.coolBlueAccent }} />
                    <span>{t('speech.pitch')}</span>
                  </label>
                  <span
                    data-testid="narration-pitch-value"
                    style={{ color: tokens.deepAccent }}
                    className="font-mono font-bold"
                  >
                    {settings.pitch.toFixed(2).replace(/\.00$/, '.0')}
                  </span>
                </div>
                <input
                  id="narration-pitch-slider"
                  data-testid="narration-pitch-slider"
                  type="range"
                  min={MIN_TTS_PITCH}
                  max={MAX_TTS_PITCH}
                  step={0.05}
                  value={settings.pitch}
                  onChange={(e) => updateSettings({ pitch: Number(e.target.value) })}
                  className="w-full accent-[#0E5C4D] cursor-pointer h-7"
                />
              </div>
            </div>
          </details>
        )}

        {/* 4. Screen-Off Note */}
        <div
          data-testid="narration-screen-off-note"
          style={{
            backgroundColor: tokens.surface,
            borderColor: tokens.borderSubtle,
            color: tokens.textSecondary,
          }}
          className="px-3 py-2.5 rounded-xl border flex items-center gap-2 text-[11px]"
        >
          <Info size={14} className="shrink-0" style={{ color: tokens.coolBlueAccent }} />
          <span>{t('speech.lockScreenSupported')}</span>
        </div>
      </div>
    </div>
  );
};

export default NarrationSettingsCard;
