import { createContext } from 'react';
import type { ImageStorage } from './imageStorage';

export const LegacyMediaContext = createContext<{
  storage: ImageStorage; userId: string; manualId: string; canWrite: boolean;
} | null>(null);
