import React, { useEffect, useState } from 'react';
import { Compass, Crown, Gem, MapPin, Orbit, Sparkles, User, Users } from 'lucide-react';
import { resolveHeroImageUrl } from '../../utils/imageUrl';
import type { EntityType } from '../../content/entityCatalog';
import { useImageViewer, type ImageViewerItem } from './ImageViewer';
import { useI18n } from '../../i18n/i18n';
import {
  getRuntimeStoryCoverOverride,
  subscribeStoryCoverUpdates,
} from '../../content/storyCovers';
import { getEntityById } from '../../content/entityCatalog';
import { isRecordApproved, resolveEntityFirstReadyImage } from '../../utils/yarubImageRules';
import { useYarubImagesSnapshot } from '../../utils/yarubImageStore';
import {
  getCachedCloudFullUrl,
  getCachedCloudThumbUrl,
  isEntityEligibleForCloudImage,
  isImageInCachedCatalog,
  resolveCloudImageFull,
  resolveCloudImageThumb,
  subscribeCloudImagesUpdated,
} from '../../lib/firestoreImages';

export interface EntityMediaProps {
  src?: string | null;
  alt?: string | null;
  entityId?: string;
  entityType?: EntityType;
  className?: string;
  placeholderClassName?: string;
  compact?: boolean;
  loading?: 'lazy' | 'eager';
  style?: React.CSSProperties;
  onLoad?: React.ReactEventHandler<HTMLImageElement>;
  /** Enables tapping the image to open the full-screen ImageViewer (default: true). Never enables on neutral placeholders. */
  viewerEnabled?: boolean;
  /** Optional caption override shown in the ImageViewer (defaults to alt). */
  viewerCaption?: string;
  /** Optional gallery items when image belongs to a story or entity page gallery. */
  galleryItems?: Array<ImageViewerItem | null | undefined>;
}

const TYPE_PLACEHOLDER_STYLE: Record<
  EntityType,
  { gradient: string; accent: string }
> = {
  creature: {
    gradient: 'linear-gradient(135deg, #102D27 0%, #1B4B41 55%, #12332D 100%)',
    accent: '#7FD1AE',
  },
  deity: {
    gradient: 'linear-gradient(135deg, #12283C 0%, #1E4468 55%, #16304A 100%)',
    accent: '#8EC2F2',
  },
  hero: {
    gradient: 'linear-gradient(135deg, #241F3B 0%, #3C3266 55%, #1E1B33 100%)',
    accent: '#C4B5FD',
  },
  place: {
    gradient: 'linear-gradient(135deg, #102C33 0%, #1A4E59 55%, #0F2B30 100%)',
    accent: '#6EE7D8',
  },
  object: {
    gradient: 'linear-gradient(135deg, #192E28 0%, #2B4F45 55%, #142620 100%)',
    accent: '#A7E5C8',
  },
  concept: {
    gradient: 'linear-gradient(135deg, #1B2436 0%, #2E3D5C 55%, #182030 100%)',
    accent: '#A5C4F2',
  },
  tribe: {
    gradient: 'linear-gradient(135deg, #12302B 0%, #1F4D44 55%, #102824 100%)',
    accent: '#7FD1AE',
  },
  character: {
    gradient: 'linear-gradient(135deg, #1A2838 0%, #2B425B 55%, #14202D 100%)',
    accent: '#9CC4EE',
  },
};

function renderTypeIcon(entityType: EntityType, compact: boolean) {
  const size = compact ? 18 : 30;
  const strokeWidth = 1.65;
  switch (entityType) {
    case 'deity':
      return <Crown size={size} strokeWidth={strokeWidth} />;
    case 'hero':
      return <Compass size={size} strokeWidth={strokeWidth} />;
    case 'place':
      return <MapPin size={size} strokeWidth={strokeWidth} />;
    case 'object':
      return <Gem size={size} strokeWidth={strokeWidth} />;
    case 'concept':
      return <Orbit size={size} strokeWidth={strokeWidth} />;
    case 'tribe':
      return <Users size={size} strokeWidth={strokeWidth} />;
    case 'character':
      return <User size={size} strokeWidth={strokeWidth} />;
    case 'creature':
    default:
      return <Sparkles size={size} strokeWidth={strokeWidth} />;
  }
}

export const EntityMedia: React.FC<EntityMediaProps> = ({
  src,
  alt,
  entityId,
  entityType = 'creature',
  className = 'w-full h-full object-cover object-top',
  placeholderClassName = 'w-full h-full flex items-center justify-center',
  compact = false,
  loading = 'lazy',
  style,
  onLoad,
  viewerEnabled = true,
  viewerCaption,
  galleryItems,
}) => {
  const { images: yarubImages } = useYarubImagesSnapshot();
  const [runtimeCoverOverride, setRuntimeCoverOverride] = useState<string>(() =>
    getRuntimeStoryCoverOverride(entityId)
  );
  useEffect(() => {
    setRuntimeCoverOverride(getRuntimeStoryCoverOverride(entityId));
    return subscribeStoryCoverUpdates(() => {
      setRuntimeCoverOverride(getRuntimeStoryCoverOverride(entityId));
    });
  }, [entityId]);

  const [cloudVersion, setCloudVersion] = useState(0);
  useEffect(() => {
    return subscribeCloudImagesUpdated(() => setCloudVersion((v) => v + 1));
  }, []);

  const cleanEntityId = (entityId || '').trim();
  const entityRecord = React.useMemo(
    () => (cleanEntityId ? getEntityById(cleanEntityId) : undefined),
    [cleanEntityId]
  );
  const entityAllowedImage = isEntityEligibleForCloudImage(entityRecord);

  const liveEntityImgSrc = React.useMemo(() => {
    if (!cleanEntityId || !entityAllowedImage) return '';
    if (entityRecord) {
      const rec = resolveEntityFirstReadyImage(entityRecord, yarubImages);
      if (rec?.dataUrl) return rec.dataUrl;
    }
    const directRec = yarubImages.get(cleanEntityId);
    if (directRec && isRecordApproved(directRec)) {
      return directRec.dataUrl;
    }
    return '';
  }, [cleanEntityId, entityAllowedImage, entityRecord, yarubImages]);

  const cloudThumbSrc = React.useMemo(() => {
    void cloudVersion;
    if (!cleanEntityId || !entityAllowedImage) return '';
    return getCachedCloudThumbUrl(cleanEntityId);
  }, [cleanEntityId, entityAllowedImage, cloudVersion]);

  // Lazily fetch thumbnail from Firestore ONLY if no local image exists and index confirms presence
  useEffect(() => {
    if (!cleanEntityId || !entityAllowedImage) return;
    if (runtimeCoverOverride || src || liveEntityImgSrc || cloudThumbSrc) return;
    if (!isImageInCachedCatalog(cleanEntityId)) return;
    void resolveCloudImageThumb(cleanEntityId);
  }, [cleanEntityId, entityAllowedImage, runtimeCoverOverride, src, liveEntityImgSrc, cloudThumbSrc]);

  const resolvedSrc = resolveHeroImageUrl(
    runtimeCoverOverride || src || liveEntityImgSrc || cloudThumbSrc
  );
  const [hasError, setHasError] = useState(false);
  const viewer = useImageViewer();
  const { t } = useI18n();

  useEffect(() => {
    setHasError(false);
  }, [resolvedSrc]);

  if (resolvedSrc && !hasError) {
    const canOpen = Boolean(viewerEnabled && viewer);
    const caption = (viewerCaption ?? alt ?? '').trim();

    const handleOpenViewer = (e: React.SyntheticEvent) => {
      if (!canOpen || !viewer) return;
      e.stopPropagation();
      const isCloudBacked =
        !runtimeCoverOverride && !src && !liveEntityImgSrc && Boolean(cloudThumbSrc);
      const cachedFull = isCloudBacked ? getCachedCloudFullUrl(cleanEntityId) : '';
      if (isCloudBacked && !cachedFull && isImageInCachedCatalog(cleanEntityId)) {
        void resolveCloudImageFull(cleanEntityId);
      }
      viewer.openImage(
        {
          id: entityId,
          src: resolvedSrc,
          fullSrc: cachedFull || resolvedSrc,
          caption,
          alt: (alt ?? caption) || '',
        },
        galleryItems
      );
    };

    const imgEl = (
      <img
        src={resolvedSrc}
        alt={alt ?? ''}
        className={className}
        style={{ objectFit: 'cover', objectPosition: 'center top', ...style }}
        loading={loading}
        decoding="async"
        referrerPolicy="no-referrer"
        onLoad={onLoad}
        onError={() => setHasError(true)}
      />
    );

    if (!canOpen) {
      return imgEl;
    }

    const viewLabel = caption
      ? `${t('imageViewer.openImage')}: ${caption}`
      : t('imageViewer.openImage');

    return (
      <button
        type="button"
        data-testid={entityId ? `entity-media-trigger-${entityId}` : 'entity-media-trigger'}
        onClick={handleOpenViewer}
        aria-label={viewLabel}
        className="relative w-full h-full block p-0 m-0 border-0 bg-transparent overflow-hidden cursor-zoom-in focus-visible:outline-2 focus-visible:outline-[#7FD1AE]"
      >
        {imgEl}
      </button>
    );
  }

  // Neutral placeholder cards have no image and MUST NOT be clickable for the image viewer
  const palette = TYPE_PLACEHOLDER_STYLE[entityType] ?? TYPE_PLACEHOLDER_STYLE.creature;
  return (
    <div
      data-testid="entity-neutral-placeholder"
      data-entity-type={entityType}
      role="img"
      aria-label={alt ?? ''}
      style={{
        backgroundImage: palette.gradient,
        color: palette.accent,
        ...style,
      }}
      className={placeholderClassName}
    >
      <span className="p-2 rounded-2xl bg-black/20 border border-white/10 shadow-xs inline-flex items-center justify-center">
        {renderTypeIcon(entityType, compact)}
      </span>
    </div>
  );
};
