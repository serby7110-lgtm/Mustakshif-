/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Runtime Audio Manifest Loader & Sync Hook.
 * Combines bundled `src/content/audio-manifest.json` with runtime updates
 * fetched from Firebase Cloud Function (`serveAudio?action=manifest`) or
 * persisted locally when updated in /admin/audio.
 */

import { useState, useEffect } from 'react';
import {
  getAudioServeEndpoint,
  getStaticAudioManifest,
  mergeAudioManifests,
  type AudioManifest,
} from './neuralAudioUtils';

const RUNTIME_MANIFEST_STORAGE_KEY = 'mustakshif:runtime-audio-manifest:v1';
export const AUDIO_MANIFEST_UPDATED_EVENT = 'mustakshif:audio-manifest-updated';

let inMemoryRuntimeManifest: Partial<AudioManifest> | null = null;
let hasFetchedRemoteManifest = false;

export function readCachedRuntimeManifest(): Partial<AudioManifest> | null {
  if (inMemoryRuntimeManifest) return inMemoryRuntimeManifest;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(RUNTIME_MANIFEST_STORAGE_KEY);
      if (raw) {
        inMemoryRuntimeManifest = JSON.parse(raw) as Partial<AudioManifest>;
        return inMemoryRuntimeManifest;
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

export function setRuntimeAudioManifest(manifest: Partial<AudioManifest> | null): void {
  inMemoryRuntimeManifest = manifest;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      if (manifest) {
        window.localStorage.setItem(RUNTIME_MANIFEST_STORAGE_KEY, JSON.stringify(manifest));
      } else {
        window.localStorage.removeItem(RUNTIME_MANIFEST_STORAGE_KEY);
      }
    }
  } catch {
    // Ignore quota errors
  }
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(AUDIO_MANIFEST_UPDATED_EVENT));
    }
  } catch {
    // noop
  }
}

export function getMergedAudioManifest(): AudioManifest {
  return mergeAudioManifests(getStaticAudioManifest(), readCachedRuntimeManifest());
}

export async function refreshRemoteAudioManifest(force = false): Promise<AudioManifest> {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') {
    return getMergedAudioManifest();
  }
  if (hasFetchedRemoteManifest && !force) {
    return getMergedAudioManifest();
  }
  hasFetchedRemoteManifest = true;

  try {
    const endpoint = `${getAudioServeEndpoint()}?action=manifest`;
    const res = await fetch(endpoint, { method: 'GET' });
    if (res.ok) {
      const json = (await res.json()) as Partial<AudioManifest>;
      if (json && typeof json === 'object' && json.stories) {
        setRuntimeAudioManifest(json);
      }
    }
  } catch {
    // Offline or functions not yet deployed — static + cached manifest continues seamlessly
  }

  return getMergedAudioManifest();
}

export function useAudioManifest(): AudioManifest {
  const [manifest, setManifest] = useState<AudioManifest>(() => getMergedAudioManifest());

  useEffect(() => {
    setManifest(getMergedAudioManifest());
    void refreshRemoteAudioManifest().then((latest) => setManifest(latest));

    const onUpdated = () => {
      setManifest(getMergedAudioManifest());
    };
    window.addEventListener(AUDIO_MANIFEST_UPDATED_EVENT, onUpdated);
    return () => {
      window.removeEventListener(AUDIO_MANIFEST_UPDATED_EVENT, onUpdated);
    };
  }, []);

  return manifest;
}
