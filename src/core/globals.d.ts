import type { BracketsManager } from 'brackets-manager';
import type { InMemoryDatabase } from 'brackets-memory-db';
import type { BracketsViewer } from 'brackets-viewer';

declare global {
  interface Window {
    bracketsManager: BracketsManager;
    inMemoryDatabase: InMemoryDatabase;
    bracketsViewer: BracketsViewer;
  }
}

export {};
