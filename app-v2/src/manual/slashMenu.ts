import { getDefaultReactSlashMenuItems } from '@blocknote/react';
import type { DefaultReactSuggestionItem } from '@blocknote/react';
import { customSlashItems, type ManualEditor } from './schema';

const CONVERTIBLE_NATIVE_ITEMS = new Set(['paragraph', 'heading', 'heading_2', 'heading_3', 'emoji']);

export function manualSlashItems(editor: ManualEditor): (DefaultReactSuggestionItem & { key?: string })[] {
  return [
    ...customSlashItems(editor),
    ...getDefaultReactSlashMenuItems(editor).filter(item => 'key' in item && typeof item.key === 'string' && CONVERTIBLE_NATIVE_ITEMS.has(item.key)),
  ];
}
