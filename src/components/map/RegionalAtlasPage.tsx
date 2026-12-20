/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Regional Mini-Map Atlas Page (MAP-PROMPT-v2.md)
 * Calm hand-drawn historical parchment atlas aesthetic:
 * - Warm parchment background, warm sand land, thin sepia ink coastline, muted blue sea + faint waves
 * - Night parchment + warm gold coastlines in dark mode
 * - Deterministic seeded mountain & dune hints at medium zoom
 * - Compass rose, metric scale bar, thin ornamented frame
 * - Pan clamped to bounds +10%, zoom clamped 1..4 (fit to fit+3)
 * - Dashed gold animated story route lines inside the current region only + jump button
 * - Zero live SVG filters, zero Voronoi territories, zero modern borders
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { geoContains, geoPath } from 'd3-geo';
import type { FeatureCollection, Geometry } from 'geojson';
import { BookOpen, Compass, Minus, Plus, RotateCcw, ArrowLeft } from 'lucide-react';
import type { AppLang } from '../../i18n';
import {
  avoidLabelCollisions,
  clampPanOffset,
  createRegionProjection,
  createSeededRng,
  getLocalizedText,
  getParchmentGrainDataUrl,
  hashStringSeed,
  type AtlasPin,
  type MapRegionDef,
  type RegionRouteSegment,
} from '../../utils/mapRegions';
import { resolveHeroPortraitSrc } from '../reader/HeroPortraitBadge';

export interface RegionalAtlasPageProps {
  region: MapRegionDef;
  pins: AtlasPin[];
  routeSegments: RegionRouteSegment[];
  activeRoutePackIds: Set<string>;
  landGeo: FeatureCollection<Geometry> | null;
  lang: AppLang;
  isDark: boolean;
  selectedPinId: string | null;
  focusCoord?: { lat: number; lng: number; seq: number } | null;
  onSelectPin: (pin: AtlasPin) => void;
  onJumpToRegion: (regionId: string) => void;
}

const VIEW_W = 560;
const VIEW_H = 520;

export const RegionalAtlasPage: React.FC<RegionalAtlasPageProps> = ({
  region,
  pins,
  routeSegments,
  activeRoutePackIds,
  landGeo,
  lang,
  isDark,
  selectedPinId,
  focusCoord,
  onSelectPin,
  onJumpToRegion,
}) => {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ tx: number; ty: number }>({ tx: 0, ty: 0 });
  const dragRef = useRef<{ startX: number; startY: number; origTx: number; origTy: number; moved: boolean } | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  // Reset pan/zoom whenever region changes
  useEffect(() => {
    setZoom(1);
    setPan({ tx: 0, ty: 0 });
  }, [region.id]);

  const projection = useMemo(
    () => createRegionProjection(region.bounds, VIEW_W, VIEW_H, 24),
    [region.bounds]
  );

  const landPathD = useMemo(() => {
    if (!landGeo) return '';
    // Clip to a padded screen box so pan/zoom reveals neighboring coastlines
    // without emitting offscreen continents into the SVG DOM.
    const clipPadX = VIEW_W * 0.7;
    const clipPadY = VIEW_H * 0.7;
    const clippedProj = createRegionProjection(region.bounds, VIEW_W, VIEW_H, 24).clipExtent([
      [-clipPadX, -clipPadY],
      [VIEW_W + clipPadX, VIEW_H + clipPadY],
    ]);
    return geoPath(clippedProj)(landGeo) || '';
  }, [landGeo, region.bounds]);

  // Fly smoothly to a searched coordinate when requested
  useEffect(() => {
    if (!focusCoord) return;
    const projected = projection([focusCoord.lng, focusCoord.lat]);
    if (!projected) return;
    const targetZoom = 2.4;
    const dx = VIEW_W / 2 - projected[0];
    const dy = VIEW_H / 2 - projected[1];
    const clamped = clampPanOffset(dx * targetZoom, dy * targetZoom, targetZoom, VIEW_W, VIEW_H);
    setZoom(targetZoom);
    setPan(clamped);
  }, [focusCoord, projection]);

  const grainUrl = useMemo(() => getParchmentGrainDataUrl(isDark), [isDark]);

  // Deterministic faint wave dashes over sea + mountain/dune hints over land
  const decorativeFeatures = useMemo(() => {
    const rng = createSeededRng(hashStringSeed(region.id));
    const waves: Array<{ x: number; y: number; w: number }> = [];
    const relief: Array<{ x: number; y: number; kind: 'mountain' | 'dune'; size: number }> = [];

    for (let i = 0; i < 65; i++) {
      const lng = region.bounds.west + rng() * (region.bounds.east - region.bounds.west);
      const lat = region.bounds.south + rng() * (region.bounds.north - region.bounds.south);
      const pt = projection([lng, lat]);
      if (!pt) continue;
      if (pt[0] < 24 || pt[0] > VIEW_W - 24 || pt[1] < 24 || pt[1] > VIEW_H - 24) continue;
      const onLand = landGeo ? geoContains(landGeo, [lng, lat]) : false;
      if (!onLand) {
        if (waves.length < 34) {
          waves.push({ x: pt[0], y: pt[1], w: 12 + rng() * 14 });
        }
      } else if (relief.length < 28) {
        relief.push({
          x: pt[0],
          y: pt[1],
          kind: rng() > 0.45 ? 'dune' : 'mountain',
          size: 7 + rng() * 5,
        });
      }
    }
    return { waves, relief };
  }, [region.id, region.bounds, projection, landGeo]);

  // Scale bar distance (approx 2 degrees longitude at center latitude)
  const scaleBar = useMemo(() => {
    const midLat = (region.bounds.south + region.bounds.north) / 2;
    const midLng = (region.bounds.west + region.bounds.east) / 2;
    const kmPerDegLng = 111.32 * Math.cos((midLat * Math.PI) / 180);
    const degSpan = (region.bounds.east - region.bounds.west) > 10 ? 2 : 1;
    const p1 = projection([midLng - degSpan / 2, midLat]);
    const p2 = projection([midLng + degSpan / 2, midLat]);
    const basePx = p1 && p2 ? Math.abs(p2[0] - p1[0]) : 60;
    const totalKm = Math.round(degSpan * kmPerDegLng / 10) * 10;
    return {
      px: Math.max(36, Math.min(110, basePx * Math.min(zoom, 2.2))),
      label: `${Math.round(totalKm / Math.min(zoom, 2.2) / 10) * 10} ${lang === 'ar' ? 'كم' : 'km'}`,
    };
  }, [region.bounds, projection, zoom, lang]);

  // Project pins + label collision avoidance
  const projectedPins = useMemo(() => {
    return pins
      .map((pin) => {
        const pt = projection([pin.lng, pin.lat]);
        if (!pt) return null;
        return { pin, x: pt[0], y: pt[1] };
      })
      .filter((item): item is { pin: AtlasPin; x: number; y: number } => item !== null);
  }, [pins, projection]);

  const visibleLabelIds = useMemo(() => {
    const labelScale = Math.max(0.45, 1 / zoom);
    const boxes = projectedPins.map(({ pin, x, y }) => {
      const arLen = pin.name.ar.length;
      const uiLen = (pin.name[lang] || pin.name.en || '').length;
      const maxLen = Math.max(arLen, uiLen, 4);
      const priority =
        (pin.id === selectedPinId ? 1000 : 0) +
        (pin.hasStory ? 200 : 0) +
        (pin.kind === 'curated' || pin.kind === 'combined' ? 50 : 10);
      return {
        id: pin.id,
        x,
        y: y + 8 * labelScale,
        width: Math.min(115, maxLen * 6.5) * labelScale,
        height: (pin.name[lang] || pin.name.en ? 24 : 14) * labelScale,
        priority,
      };
    });
    return avoidLabelCollisions(boxes, 3 * labelScale);
  }, [projectedPins, zoom, lang, selectedPinId]);

  const visibleRouteSegments = useMemo(() => {
    return routeSegments.filter(
      (seg) => activeRoutePackIds.has(seg.packId) && seg.points.length >= 2
    );
  }, [routeSegments, activeRoutePackIds]);

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if ((e.target as HTMLElement)?.closest('[data-atlas-pin="true"]')) return;
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origTx: pan.tx,
      origTy: pan.ty,
      moved: false,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragRef.current || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const scaleX = VIEW_W / Math.max(1, rect.width);
    const scaleY = VIEW_H / Math.max(1, rect.height);
    const dx = (e.clientX - dragRef.current.startX) * scaleX;
    const dy = (e.clientY - dragRef.current.startY) * scaleY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      dragRef.current.moved = true;
    }
    setPan(clampPanOffset(dragRef.current.origTx + dx, dragRef.current.origTy + dy, zoom, VIEW_W, VIEW_H));
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    dragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // safe ignore
    }
  };

  const handleZoom = (delta: number) => {
    setZoom((prev) => {
      const next = Math.max(1, Math.min(4, Number((prev + delta).toFixed(2))));
      setPan((p) => clampPanOffset(p.tx, p.ty, next, VIEW_W, VIEW_H));
      return next;
    });
  };

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    if (!e.ctrlKey && !e.metaKey && zoom === 1 && e.deltaY > 0) return;
    e.preventDefault();
    handleZoom(e.deltaY < 0 ? 0.35 : -0.35);
  };

  // Palette: calm hand-drawn historical parchment atlas (light & night parchment dark)
  const palette = isDark
    ? {
        bg: '#161B1A',
        sea: '#122026',
        wave: 'rgba(154, 191, 204, 0.22)',
        land: '#262B25',
        coast: 'rgba(201, 164, 90, 0.58)',
        frameOuter: 'rgba(201, 164, 90, 0.42)',
        frameInner: 'rgba(201, 164, 90, 0.18)',
        relief: 'rgba(201, 164, 90, 0.28)',
        label: '#F2EAD9',
        subLabel: '#B9C1B3',
        halo: '#181E1C',
        pinFill: '#E6C37D',
        pinStroke: '#1B1E1A',
        pinCurated: '#A49B89',
        storyBadge: '#C9A45A',
        routeGold: '#E6C37D',
        chipBg: 'rgba(20, 27, 25, 0.9)',
        chipBorder: 'rgba(201, 164, 90, 0.35)',
        chipText: '#EFE6D2',
      }
    : {
        bg: '#F3EBDA',
        sea: '#BFD0D4',
        wave: 'rgba(63, 98, 112, 0.24)',
        land: '#E5D6B8',
        coast: '#6D583F',
        frameOuter: '#8B7355',
        frameInner: 'rgba(109, 88, 63, 0.35)',
        relief: 'rgba(109, 88, 63, 0.32)',
        label: '#2E2318',
        subLabel: '#5A4A38',
        halo: '#F3EBDA',
        pinFill: '#0E5C4D',
        pinStroke: '#FBF6EC',
        pinCurated: '#6D583F',
        storyBadge: '#C08A28',
        routeGold: '#B8811E',
        chipBg: 'rgba(251, 246, 236, 0.94)',
        chipBorder: 'rgba(139, 115, 85, 0.42)',
        chipText: '#2E2318',
      };

  const transformStr = `translate(${VIEW_W / 2 + pan.tx} ${VIEW_H / 2 + pan.ty}) scale(${zoom}) translate(${-VIEW_W / 2} ${-VIEW_H / 2})`;
  const invZoom = 1 / zoom;

  const regionTitle = getLocalizedText(region.name, lang);
  const jumpTargets = useMemo(() => {
    const seen = new Map<string, string>();
    for (const seg of visibleRouteSegments) {
      if (seg.nextRegionId && seg.nextRegionId !== 'other' && seg.nextRegionName) {
        seen.set(seg.nextRegionId, seg.nextRegionName);
      }
    }
    return Array.from(seen.entries());
  }, [visibleRouteSegments]);

  return (
    <div className="space-y-2">
      <div
        data-testid={`atlas-region-page-${region.id}`}
        style={{
          backgroundColor: palette.bg,
          borderColor: palette.frameOuter,
          backgroundImage: grainUrl ? `url(${grainUrl})` : undefined,
        }}
        className="relative w-full aspect-[560/520] max-h-[66vh] rounded-[22px] border-2 overflow-hidden shadow-md select-none"
      >
      <svg
        ref={svgRef}
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        role="img"
        aria-label={regionTitle}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onWheel={handleWheel}
        className="w-full h-full touch-none cursor-grab active:cursor-grabbing"
      >
        <defs>
          <clipPath id={`atlas-clip-${region.id}`}>
            <rect x="10" y="10" width={VIEW_W - 20} height={VIEW_H - 20} rx="12" />
          </clipPath>
        </defs>

        {/* Sea parchment backdrop */}
        <rect x="0" y="0" width={VIEW_W} height={VIEW_H} fill={palette.sea} />

        <g clipPath={`url(#atlas-clip-${region.id})`}>
          <g transform={transformStr}>
            {/* Subtle wave dashes over water */}
            {decorativeFeatures.waves.map((wv, idx) => (
              <path
                key={`w-${idx}`}
                d={`M ${wv.x - wv.w / 2} ${wv.y} q ${wv.w / 4} -2.5 ${wv.w / 2} 0 t ${wv.w / 2} 0`}
                fill="none"
                stroke={palette.wave}
                strokeWidth={1 * invZoom}
                strokeLinecap="round"
              />
            ))}

            {/* Hand-drawn landmass (50m resolution, thin ink coastline, NO modern borders) */}
            {landPathD && (
              <path
                d={landPathD}
                fill={palette.land}
                stroke={palette.coast}
                strokeWidth={1.3 * invZoom}
                strokeLinejoin="round"
              />
            )}

            {/* Deterministic subtle relief (mountains & dunes) revealed smoothly at medium zoom */}
            {decorativeFeatures.relief.map((rf, idx) => {
              const opacity = zoom >= 1.35 ? Math.min(0.85, (zoom - 1.1) * 0.7) : 0.35;
              if (rf.kind === 'mountain') {
                return (
                  <path
                    key={`rf-${idx}`}
                    d={`M ${rf.x - rf.size} ${rf.y + rf.size * 0.55} L ${rf.x} ${rf.y - rf.size * 0.45} L ${rf.x + rf.size} ${rf.y + rf.size * 0.55}`}
                    fill="none"
                    stroke={palette.relief}
                    strokeOpacity={opacity}
                    strokeWidth={1.1 * invZoom}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                );
              }
              return (
                <path
                  key={`rf-${idx}`}
                  d={`M ${rf.x - rf.size} ${rf.y} q ${rf.size} -4 ${rf.size * 2} 0`}
                  fill="none"
                  stroke={palette.relief}
                  strokeOpacity={opacity}
                  strokeWidth={1 * invZoom}
                  strokeLinecap="round"
                />
              );
            })}

            {/* Active Story Route Lines (dashed gold + animated moving dot inside this region) */}
            {visibleRouteSegments.map((seg, sIdx) => {
              const pts = seg.points
                .map((p) => projection([p.lng, p.lat]))
                .filter((c): c is [number, number] => c !== null);
              if (pts.length < 2) return null;
              const d = pts
                .map(([px, py], i) => `${i === 0 ? 'M' : 'L'} ${px.toFixed(1)} ${py.toFixed(1)}`)
                .join(' ');
              const startPt = pts[0];
              const portraitUrl = seg.heroPortrait ? resolveHeroPortraitSrc(seg.heroPortrait) : '';
              return (
                <g key={`route-${seg.packId}-${sIdx}`} data-testid={`atlas-route-${seg.packId}`}>
                  <path
                    id={`route-path-${region.id}-${seg.packId}-${sIdx}`}
                    d={d}
                    fill="none"
                    stroke={palette.routeGold}
                    strokeWidth={1.8 * invZoom}
                    strokeDasharray={`${5 * invZoom} ${4.5 * invZoom}`}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    opacity={0.76}
                  />
                  {/* Moving dot along route */}
                  <circle r={3.5 * invZoom} fill={palette.routeGold}>
                    <animateMotion
                      dur="7s"
                      repeatCount="indefinite"
                      path={d}
                    />
                  </circle>
                  {/* Hero portrait/placeholder badge at start of Ya'rub's route */}
                  {seg.isRouteStart && seg.heroPortrait && (
                    <g transform={`translate(${startPt[0]}, ${startPt[1] - 20 * invZoom})`}>
                      <circle
                        r={11 * invZoom}
                        fill={isDark ? '#1D2B26' : '#16332C'}
                        stroke={palette.routeGold}
                        strokeWidth={1.6 * invZoom}
                      />
                      {portraitUrl ? (
                        <image
                          href={portraitUrl}
                          x={-9.5 * invZoom}
                          y={-9.5 * invZoom}
                          width={19 * invZoom}
                          height={19 * invZoom}
                          clipPath="circle(50%)"
                        />
                      ) : (
                        <text
                          textAnchor="middle"
                          dominantBaseline="central"
                          fill="#E6C37D"
                          fontSize={10 * invZoom}
                          fontWeight={700}
                        >
                          ي
                        </text>
                      )}
                    </g>
                  )}
                </g>
              );
            })}

            {/* Place Pins & Haloed Labels */}
            {projectedPins.map(({ pin, x, y }) => {
              const isSelected = pin.id === selectedPinId;
              const showLabel = isSelected || visibleLabelIds.has(pin.id);
              const primaryLabel = pin.name.ar;
              const secondaryLabel =
                lang === 'ar'
                  ? pin.name.en || ''
                  : pin.name[lang] || pin.name.en || '';
              const rSize = (pin.hasStory ? 5.2 : 3.8) * (isSelected ? 1.3 : 1) * invZoom;

              return (
                <g
                  key={pin.id}
                  data-atlas-pin="true"
                  data-testid={`atlas-pin-${pin.id}`}
                  transform={`translate(${x}, ${y})`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectPin(pin);
                  }}
                  className="cursor-pointer"
                >
                  {/* Touch target hit area */}
                  <circle r={16 * invZoom} fill="transparent" />

                  {/* Dashed ring for approximate coordinates */}
                  {pin.approximate && (
                    <circle
                      r={rSize + 4.5 * invZoom}
                      fill="none"
                      stroke={palette.storyBadge}
                      strokeWidth={1.1 * invZoom}
                      strokeDasharray={`${2.5 * invZoom} ${2.5 * invZoom}`}
                      opacity={0.85}
                    />
                  )}

                  {/* Selected halo */}
                  {isSelected && (
                    <circle
                      r={rSize + 7 * invZoom}
                      fill={palette.pinFill}
                      fillOpacity={0.22}
                    />
                  )}

                  {/* Core dot */}
                  <circle
                    r={rSize}
                    fill={pin.hasStory ? palette.pinFill : palette.pinCurated}
                    stroke={palette.pinStroke}
                    strokeWidth={1.5 * invZoom}
                  />

                  {/* Gold book dot indicator when story chapters pass through */}
                  {pin.hasStory && (
                    <circle
                      cx={rSize * 0.95}
                      cy={-rSize * 0.95}
                      r={2.8 * invZoom}
                      fill={palette.storyBadge}
                      stroke={palette.pinStroke}
                      strokeWidth={0.9 * invZoom}
                    />
                  )}

                  {/* Labels with crisp parchment halo */}
                  {showLabel && (
                    <g transform={`translate(0, ${rSize + 10 * invZoom})`}>
                      <text
                        textAnchor="middle"
                        fontSize={10.5 * invZoom}
                        fontWeight={pin.hasStory || isSelected ? 700 : 600}
                        fill={palette.label}
                        stroke={palette.halo}
                        strokeWidth={3.2 * invZoom}
                        paintOrder="stroke"
                        style={{ fontFamily: "'Cairo', sans-serif" }}
                      >
                        {primaryLabel}
                      </text>
                      {secondaryLabel && secondaryLabel !== primaryLabel && (
                        <text
                          y={11 * invZoom}
                          textAnchor="middle"
                          fontSize={7.8 * invZoom}
                          fontWeight={500}
                          fill={palette.subLabel}
                          stroke={palette.halo}
                          strokeWidth={2.6 * invZoom}
                          paintOrder="stroke"
                          style={{ fontFamily: "'Cairo', sans-serif" }}
                        >
                          {secondaryLabel}
                        </text>
                      )}
                    </g>
                  )}
                </g>
              );
            })}
          </g>
        </g>

        {/* Ornamented Double Frame Border */}
        <rect
          x="10"
          y="10"
          width={VIEW_W - 20}
          height={VIEW_H - 20}
          rx="12"
          fill="none"
          stroke={palette.frameInner}
          strokeWidth="1"
          pointerEvents="none"
        />
      </svg>

      {/* Top Corner Region Cartouche (compact single-line, no backdrop-blur) */}
      <div
        style={{
          backgroundColor: palette.chipBg,
          borderColor: palette.chipBorder,
          color: palette.chipText,
        }}
        className="absolute top-2.5 start-2.5 px-2.5 py-1 rounded-xl border shadow-xs pointer-events-none flex items-center gap-1.5"
      >
        <span className="text-[11px] font-bold font-['Aref_Ruqaa',serif] leading-none">
          {regionTitle}
        </span>
        <span className="text-[9px] opacity-65 font-mono leading-none">
          {pins.length}
        </span>
      </div>

      {/* Zoom / Reset Controls */}
      <div className="absolute top-3 end-3 flex flex-col gap-1">
        <button
          type="button"
          onClick={() => handleZoom(0.6)}
          aria-label="تكبير"
          style={{
            backgroundColor: palette.chipBg,
            borderColor: palette.chipBorder,
            color: palette.chipText,
          }}
          className="w-9 h-9 rounded-xl border flex items-center justify-center cursor-pointer shadow-xs hover:opacity-90"
        >
          <Plus size={15} />
        </button>
        <button
          type="button"
          onClick={() => handleZoom(-0.6)}
          aria-label="تصغير"
          style={{
            backgroundColor: palette.chipBg,
            borderColor: palette.chipBorder,
            color: palette.chipText,
          }}
          className="w-9 h-9 rounded-xl border flex items-center justify-center cursor-pointer shadow-xs hover:opacity-90"
        >
          <Minus size={15} />
        </button>
        {zoom > 1.05 && (
          <button
            type="button"
            onClick={() => {
              setZoom(1);
              setPan({ tx: 0, ty: 0 });
            }}
            aria-label="إعادة الضبط"
            style={{
              backgroundColor: palette.chipBg,
              borderColor: palette.chipBorder,
              color: palette.chipText,
            }}
            className="w-9 h-9 rounded-xl border flex items-center justify-center cursor-pointer shadow-xs hover:opacity-90"
          >
            <RotateCcw size={14} />
          </button>
        )}
      </div>

      {/* Compass Rose + Scale Bar */}
      <div className="absolute bottom-2.5 start-2.5 flex items-center gap-2 pointer-events-none">
        <div
          style={{
            backgroundColor: palette.chipBg,
            borderColor: palette.chipBorder,
            color: palette.chipText,
          }}
          className="px-1.5 py-0.5 rounded-lg border flex items-center gap-1.5 text-[9px] font-mono"
        >
          <span
            style={{ backgroundColor: palette.chipText, width: `${Math.round(scaleBar.px * 0.55)}px` }}
            className="inline-block h-[2px] rounded-full"
          />
          <span>{scaleBar.label}</span>
        </div>
      </div>

      <div
        aria-hidden="true"
        style={{
          color: palette.coast,
          backgroundColor: palette.chipBg,
          borderColor: palette.chipBorder,
        }}
        className="absolute bottom-2.5 end-2.5 w-8 h-8 rounded-full border flex flex-col items-center justify-center pointer-events-none"
      >
        <span className="text-[6px] font-bold leading-none -mb-0.5">N</span>
        <Compass size={14} strokeWidth={1.6} />
      </div>
      </div>

      {/* Cross-region Jump Buttons placed cleanly below the map so no pins are obscured */}
      {jumpTargets.length > 0 && (
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          {jumpTargets.map(([targetId, targetName]) => (
            <button
              key={targetId}
              type="button"
              data-testid={`atlas-jump-${targetId}`}
              onClick={() => onJumpToRegion(targetId)}
              style={{
                backgroundColor: palette.chipBg,
                borderColor: palette.storyBadge,
                color: palette.chipText,
              }}
              className="px-3 py-1 rounded-full border text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-xs hover:opacity-90"
            >
              <BookOpen size={11} style={{ color: palette.storyBadge }} />
              <span>يتابع في: {targetName}</span>
              <ArrowLeft size={11} className={lang === 'ar' ? '' : 'rotate-180'} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export default RegionalAtlasPage;
