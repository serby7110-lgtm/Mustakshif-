/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * Mustakshif Asset Utilities (مستكشف)
 * Maps civilizations and entities to high-fidelity visual assets.
 */

export const CIV_IMAGES: Record<string, string> = {
  'civ-madyan': '/images/entities/civ-madyan.webp',
  'civ-aad': '/images/entities/civ-aad.webp',
  'civ-thamud': '/images/entities/civ-thamud.webp',
  'civ-saba': '/images/entities/civ-saba.webp',
  'civ-himyar': '/images/entities/civ-himyar.webp',
  'civ-nabataean': '/images/entities/civ-nabataean.webp',
  'civ-tasm-jadis': '/images/entities/civ-tasm-jadis.webp',
  'civ-lakhm': '/images/entities/civ-lakhm.webp',
  'civ-ghassan': '/images/entities/civ-ghassan.webp',
  'civ-mecca': '/images/entities/civ-mecca.webp',
};

/**
 * Returns the image URL for a given civilization ID, or empty string if unmapped.
 */
export function getCivImageUrl(id: string): string {
  if (!id) return '';
  return CIV_IMAGES[id] || '';
}

export { resolveHeroImageUrl } from './imageUrl';

