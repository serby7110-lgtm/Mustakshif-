import React, { useEffect, useState } from 'react';
import { Compass, Crown, Gem, MapPin, Orbit, Sparkles } from 'lucide-react';
import { resolveHeroImageUrl } from '../../utils/imageUrl';
import type { EntityType } from '../../content/entityCatalog';

export interface EntityMediaProps {
  src?: string | null;
  alt?: string | null;
  entityType?: EntityType;
  className?: string;
  placeholderClassName?: string;
  compact?: boolean;
  loading?: 'lazy' | 'eager';
  style?: React.CSSProperties;
  onLoad?: React.ReactEventHandler<HTMLImageElement>;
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
    case 'creature':
    default:
      return <Sparkles size={size} strokeWidth={strokeWidth} />;
  }
}

export const EntityMedia: React.FC<EntityMediaProps> = ({
  src,
  alt,
  entityType = 'creature',
  className = 'w-full h-full object-cover',
  placeholderClassName = 'w-full h-full flex items-center justify-center',
  compact = false,
  loading = 'lazy',
  style,
  onLoad,
}) => {
  const resolvedSrc = resolveHeroImageUrl(src);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [resolvedSrc]);

  if (resolvedSrc && !hasError) {
    return (
      <img
        src={resolvedSrc}
        alt={alt ?? ''}
        className={className}
        style={style}
        loading={loading}
        decoding="async"
        referrerPolicy="no-referrer"
        onLoad={onLoad}
        onError={() => setHasError(true)}
      />
    );
  }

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
