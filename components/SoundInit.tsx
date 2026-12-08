'use client';
import { useEffect } from 'react';
import { loadSoundSettings } from '@/lib/sound';

// Loads mute, volume and sound pack choices on every page, so all games sound the same.
export default function SoundInit() {
  useEffect(() => {
    loadSoundSettings();
  }, []);
  return null;
}
