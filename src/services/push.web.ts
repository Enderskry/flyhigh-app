// src/services/push.web.ts
// Pas de notifications système dans la version navigateur.
import type { PushData } from './push';

export async function registerPush(): Promise<void> {}
export async function unregisterPush(): Promise<void> {}
export function onPushOpened(_open: (data: PushData) => void): () => void {
  return () => {};
}
