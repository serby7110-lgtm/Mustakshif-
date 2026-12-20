/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Hero portrait & pinned circular avatar component for stories with a pinned hero (e.g. Ya'rub).
 * Never fabricates or substitutes a face when the portrait file has not been uploaded yet:
 * displays a calm neutral placeholder ("صورة يعرب قريباً").
 */

import React, { useEffect, useState } from 'react';
import { Download, User, X } from 'lucide-react';
import imageHashesJson from '../../content/entityImageHashes.json';
import { useImageViewer } from '../primitives/ImageViewer';
import { useYarubImagesSnapshot } from '../../utils/yarubImageStore';
import { isRecordApproved } from '../../utils/yarubImageRules';
import { getCachedStorageImageUrl } from '../../lib/firebaseStorage';
import {
  getCachedCloudFullUrl,
  getCachedCloudThumbUrl,
  isImageInCachedCatalog,
  resolveCloudImageFull,
  resolveCloudImageThumb,
  subscribeCloudImagesUpdated,
} from '../../lib/firestoreImages';

const KNOWN_HASHES = imageHashesJson as Record<string, string>;

export interface HeroPortraitBadgeProps {
  heroPortraitId: string;
  label: string;
  placeholderText?: string;
  variant: 'banner' | 'pinned' | 'cover';
  className?: string;
}

export function resolveHeroPortraitSrc(heroPortraitId?: string | null): string {
  const clean = (heroPortraitId || '').trim();
  if (!clean) return '';
  const candidates = [
    `/images/entities/${clean}.webp`,
    `/images/stories/${clean}.webp`,
  ];
  for (const path of candidates) {
    if (KNOWN_HASHES[path]) return path;
  }
  return '';
}

export function resolveHeroPortraitFullSrc(heroPortraitId?: string | null): string {
  const clean = (heroPortraitId || '').trim();
  if (!clean) return '';
  const candidates = [
    `/images/entities/full/${clean}.webp`,
    `/images/stories/full/${clean}.webp`,
    `/images/entities/${clean}.webp`,
    `/images/stories/${clean}.webp`,
  ];
  for (const path of candidates) {
    if (KNOWN_HASHES[path]) return path;
  }
  return '';
}

export const HeroPortraitBadge: React.FC<HeroPortraitBadgeProps> = ({
  heroPortraitId,
  label,
  placeholderText = 'صورة يعرب قريباً',
  variant,
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const viewer = useImageViewer();
  const { images: yarubImages } = useYarubImagesSnapshot();
  const [cloudVersion, setCloudVersion] = useState(0);

  useEffect(() => {
    return subscribeCloudImagesUpdated(() => setCloudVersion((v) => v + 1));
  }, []);

  const cleanHeroId = (heroPortraitId || '').trim();
  const rawLiveRec = yarubImages.get(cleanHeroId);
  const liveRec = isRecordApproved(rawLiveRec) ? rawLiveRec : null;
  const storageCachedUrl = getCachedStorageImageUrl(cleanHeroId);
  const cloudThumbUrl = React.useMemo(() => {
    void cloudVersion;
    return getCachedCloudThumbUrl(cleanHeroId);
  }, [cleanHeroId, cloudVersion]);
  const cloudFullUrl = React.useMemo(() => {
    void cloudVersion;
    return getCachedCloudFullUrl(cleanHeroId);
  }, [cleanHeroId, cloudVersion]);
  const staticSrc = resolveHeroPortraitSrc(cleanHeroId);

  useEffect(() => {
    if (!cleanHeroId || liveRec?.dataUrl || storageCachedUrl || staticSrc || cloudThumbUrl) return;
    if (!isImageInCachedCatalog(cleanHeroId)) return;
    void resolveCloudImageThumb(cleanHeroId);
  }, [cleanHeroId, liveRec?.dataUrl, storageCachedUrl, staticSrc, cloudThumbUrl]);

  const candidateSrc = liveRec?.dataUrl || storageCachedUrl || cloudThumbUrl || staticSrc;
  const candidateFullSrc =
    liveRec?.dataUrl ||
    storageCachedUrl ||
    cloudFullUrl ||
    resolveHeroPortraitFullSrc(cleanHeroId) ||
    candidateSrc;
  const src = imgFailed ? '' : candidateSrc;
  const fullSrc = imgFailed ? '' : candidateFullSrc;

  useEffect(() => {
    setImgFailed(false);
  }, [candidateSrc]);

  const handleOpenPreview = () => {
    if (!liveRec?.dataUrl && !storageCachedUrl && !cloudFullUrl && isImageInCachedCatalog(cleanHeroId)) {
      void resolveCloudImageFull(cleanHeroId);
    }
    if (fullSrc && viewer) {
      viewer.openImage({
        id: heroPortraitId,
        src,
        fullSrc,
        caption: label,
        alt: label,
      });
      return;
    }
    setLightboxOpen(true);
  };

  const renderLightbox = () => {
    if (!lightboxOpen) return null;
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={label}
        data-testid={`hero-portrait-lightbox-${heroPortraitId}`}
        onClick={() => setLightboxOpen(false)}
        className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="relative max-w-md w-full rounded-2xl overflow-hidden border border-[#C9A45A]/30 bg-[#14201C] text-[#F2EDE1] shadow-2xl p-4 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-bold">{label}</span>
            <button
              type="button"
              onClick={() => setLightboxOpen(false)}
              aria-label="إغلاق"
              className="w-9 h-9 rounded-xl flex items-center justify-center hover:bg-white/10 cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>
          {fullSrc ? (
            <>
              <img
                src={fullSrc}
                alt={label}
                className="w-full max-h-[65vh] object-contain rounded-xl bg-black/30"
              />
              <a
                href={fullSrc}
                download={`${heroPortraitId}.webp`}
                className="w-full min-h-[42px] rounded-xl bg-[#0E5C4D] text-white text-xs font-bold flex items-center justify-center gap-2 hover:opacity-90"
              >
                <Download size={15} />
                <span>تحميل الصورة</span>
              </a>
            </>
          ) : (
            <div className="aspect-[3/4] max-h-[55vh] mx-auto w-full rounded-xl border border-dashed border-[#C9A45A]/40 bg-[#1D2B26] flex flex-col items-center justify-center gap-3 text-center px-6">
              <div className="w-16 h-16 rounded-full border border-[#C9A45A]/40 bg-[#0E5C4D]/25 flex items-center justify-center text-[#E6C37D]">
                <User size={30} strokeWidth={1.5} />
              </div>
              <p className="text-sm font-bold text-[#F2EDE1] m-0">{placeholderText}</p>
              <p className="text-xs text-[#B6BFAE] m-0">
                لم تُرفع صورة البطل بعد — ستظهر هنا فور إضافتها.
              </p>
            </div>
          )}
        </div>
      </div>
    );
  };

  if (variant === 'pinned') {
    return (
      <>
        <button
          type="button"
          data-testid={`pinned-hero-portrait-${heroPortraitId}`}
          aria-label={src ? label : placeholderText}
          title={src ? label : placeholderText}
          onClick={handleOpenPreview}
          className={`w-12 h-12 rounded-full overflow-hidden border-2 border-[#C9A45A]/70 shadow-md bg-[#1D2B26] flex items-center justify-center shrink-0 cursor-pointer hover:scale-105 transition-transform ${className}`}
        >
          {src ? (
            <img
              src={src}
              alt={label}
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center text-[#E6C37D] bg-gradient-to-br from-[#16342C] to-[#26211A]">
              <User size={18} strokeWidth={1.7} />
            </div>
          )}
        </button>
        {renderLightbox()}
      </>
    );
  }

  if (variant === 'cover') {
    return (
      <div
        data-testid={`hero-cover-placeholder-${heroPortraitId}`}
        className={`relative w-full h-full overflow-hidden bg-gradient-to-br from-[#16332C] via-[#1C2A24] to-[#2E2518] flex flex-col items-center justify-center text-center p-3 ${className}`}
      >
        {src ? (
          <img
            src={src}
            alt={label}
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <>
            <div className="w-12 h-12 rounded-full border border-[#C9A45A]/45 bg-[#C9A45A]/10 flex items-center justify-center text-[#E6C37D] mb-2">
              <User size={22} strokeWidth={1.5} />
            </div>
            <span className="text-[11px] font-bold text-[#F2EDE1] leading-snug">
              {placeholderText}
            </span>
          </>
        )}
      </div>
    );
  }

  // variant === 'banner'
  return (
    <>
      <button
        type="button"
        data-testid={`hero-banner-portrait-${heroPortraitId}`}
        aria-label={src ? label : placeholderText}
        onClick={handleOpenPreview}
        className={`relative w-full h-56 sm:h-72 overflow-hidden rounded-[24px] border border-[#C9A45A]/30 bg-gradient-to-b from-[#16332C] via-[#1D2B24] to-[#0E1815] flex flex-col items-center justify-center text-center cursor-pointer group ${className}`}
      >
        {src ? (
          <>
            <img
              src={src}
              alt={label}
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
            />
            <div
              aria-hidden="true"
              className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/70 via-black/25 to-transparent"
            />
          </>
        ) : (
          <div className="relative z-10 flex flex-col items-center gap-2.5 px-6">
            <div className="w-20 h-20 rounded-full border border-[#C9A45A]/50 bg-[#C9A45A]/10 flex items-center justify-center text-[#E6C37D]">
              <User size={36} strokeWidth={1.4} />
            </div>
            <span className="text-base font-bold text-[#F2EDE1]">{placeholderText}</span>
            <span className="text-xs text-[#C4CBB9]/85">{label}</span>
          </div>
        )}
        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[var(--color-bg)] to-transparent pointer-events-none"
        />
      </button>
      {renderLightbox()}
    </>
  );
};

export default HeroPortraitBadge;
