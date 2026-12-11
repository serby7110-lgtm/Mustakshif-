import React from 'react';
import { Lock } from 'lucide-react';
import { ContentRepo } from '../../data/contentRepo';
import { EntityMedia } from './EntityMedia';
import type { EntityType } from '../../content/entityCatalog';

export const PremiumPill: React.FC<{ className?: string }> = ({ className = '' }) => (
  <span
    style={{
      backgroundColor: '#4A90D9',
      color: '#FFFFFF',
    }}
    className={`px-2 py-0.5 rounded-full text-[10px] font-bold shadow-xs inline-flex items-center ${className}`}
  >
    Premium
  </span>
);

export const PartialPill: React.FC<{ className?: string }> = ({ className = '' }) => {
  const partialSpec = ContentRepo.getBadges().partial;
  return (
    <span
      data-testid="partial-status-badge"
      style={{
        backgroundColor: partialSpec?.bg ?? '#ECE7F8',
        color: partialSpec?.fg ?? '#583696',
      }}
      className={`px-2 py-0.5 rounded-full text-[10px] font-bold shadow-xs inline-flex items-center ${className}`}
    >
      {partialSpec?.label ?? 'قيد الإكمال'}
    </span>
  );
};

export const LockedLockBadge: React.FC<{ compact?: boolean }> = ({ compact = false }) => (
  <span
    aria-label="محتوى مقفل"
    style={{
      backgroundColor: 'rgba(11, 36, 32, 0.72)',
      color: '#FFFFFF',
    }}
    className={`absolute ${compact ? 'top-1 start-1 p-1' : 'top-2 start-2 p-1.5'} z-10 rounded-full flex items-center justify-center shadow-sm backdrop-blur-xs pointer-events-none`}
  >
    <Lock size={18} strokeWidth={1.9} />
  </span>
);

export interface LockedHeroImageProps {
  src?: string | null;
  alt?: string | null;
  entityId?: string;
  isLocked: boolean;
  entityType?: EntityType;
  className?: string;
  compact?: boolean;
  loading?: 'lazy' | 'eager';
  viewerEnabled?: boolean;
  galleryItems?: Array<{ id?: string; src: string; fullSrc?: string; caption: string; alt?: string } | null | undefined>;
}

export const LockedHeroImage: React.FC<LockedHeroImageProps> = ({
  src,
  alt,
  entityId,
  isLocked,
  entityType = 'creature',
  className = 'w-full h-full object-cover',
  compact = false,
  loading = 'lazy',
  viewerEnabled = true,
  galleryItems,
}) => {
  return (
    <>
      <EntityMedia
        src={src}
        alt={alt}
        entityId={entityId}
        entityType={entityType}
        className={className}
        placeholderClassName="w-full h-full flex items-center justify-center"
        compact={compact}
        loading={loading}
        viewerEnabled={viewerEnabled}
        galleryItems={galleryItems}
        style={{ opacity: isLocked ? 0.55 : 1 }}
      />
      {isLocked && <LockedLockBadge compact={compact} />}
    </>
  );
};

