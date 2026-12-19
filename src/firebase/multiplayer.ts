import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  type Timestamp,
  where,
} from 'firebase/firestore';
import type { ChatMessage, ExplorerClass, PeerMarker, PlayerState, RealmId } from '../shared/types';
import { auth, db } from './config';
import { OperationType, handleFirestoreError } from './errors';

const MAX_DISPLAY_NAME = 22;
const MAX_CHAT_TEXT = 160;
const VALID_REALMS: RealmId[] = ['harbor-standard', 'harbor-quiet', 'harbor-rush'];
const VALID_CLASSES: ExplorerClass[] = ['pathfinder', 'signalist', 'scavenger'];

function clampDisplayName(raw: string): string {
  const cleaned = raw.trim().replace(/[^\w\s-]/g, '').slice(0, MAX_DISPLAY_NAME);
  return cleaned.length > 0 ? cleaned : 'Explorer';
}

function clampRealm(raw: string): RealmId {
  return VALID_REALMS.includes(raw as RealmId) ? (raw as RealmId) : 'harbor-standard';
}

function clampClass(raw: string): ExplorerClass {
  return VALID_CLASSES.includes(raw as ExplorerClass) ? (raw as ExplorerClass) : 'pathfinder';
}

function clampNumber(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

function safeTimestampMs(ts: unknown): number {
  if (ts && typeof ts === 'object' && 'toMillis' in ts && typeof (ts as Timestamp).toMillis === 'function') {
    return (ts as Timestamp).toMillis();
  }
  return Date.now();
}

export async function syncPlayerCloudSave(player: PlayerState): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const path = `players/${user.uid}`;
  try {
    await setDoc(doc(db, 'players', user.uid), {
      uid: user.uid,
      displayName: clampDisplayName(player.displayName),
      classId: clampClass(player.classId),
      realmId: clampRealm(player.realmId),
      level: clampNumber(Math.round(player.level), 1, 100),
      xp: clampNumber(Math.round(player.xp), 0, 10_000_000),
      totalXp: clampNumber(Math.round(player.totalXp), 0, 100_000_000),
      hp: clampNumber(Math.round(player.hp), 0, 10_000),
      maxHp: clampNumber(Math.round(player.maxHp), 1, 10_000),
      armor: clampNumber(Math.round(player.armor), 0, 10_000),
      maxArmor: clampNumber(Math.round(player.maxArmor), 0, 10_000),
      lives: clampNumber(Math.round(player.lives), 0, 99),
      gold: clampNumber(Math.round(player.gold), 0, 10_000_000),
      reputation: clampNumber(Math.round(player.reputation), 0, 1_000_000),
      mountUnlocked: Boolean(player.mountUnlocked),
      mountEquipped: Boolean(player.mountEquipped),
      x: clampNumber(player.x, 0, 40),
      y: clampNumber(player.y, 0, 40),
      lat: clampNumber(player.lat, -90, 90),
      lng: clampNumber(player.lng, -180, 180),
      distanceMeters: clampNumber(Math.round(player.distanceMeters), 0, 100_000_000),
      totalGathers: clampNumber(Math.round(player.totalGathers), 0, 10_000_000),
      totalSignalsLogged: clampNumber(Math.round(player.totalSignalsLogged), 0, 10_000_000),
      totalEnemiesCleared: clampNumber(Math.round(player.totalEnemiesCleared), 0, 10_000_000),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function publishRealmPresence(player: PlayerState): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const realmId = clampRealm(player.realmId);
  const path = `realms/${realmId}/presence/${user.uid}`;
  try {
    await setDoc(doc(db, 'realms', realmId, 'presence', user.uid), {
      uid: user.uid,
      realmId,
      displayName: clampDisplayName(player.displayName),
      classId: clampClass(player.classId),
      level: clampNumber(Math.round(player.level), 1, 100),
      x: clampNumber(player.x, 0, 40),
      y: clampNumber(player.y, 0, 40),
      lat: clampNumber(player.lat, -90, 90),
      lng: clampNumber(player.lng, -180, 180),
      mountEquipped: Boolean(player.mountEquipped),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removeRealmPresence(realmId: RealmId): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const safeRealm = clampRealm(realmId);
  const path = `realms/${safeRealm}/presence/${user.uid}`;
  try {
    await deleteDoc(doc(db, 'realms', safeRealm, 'presence', user.uid));
  } catch {
    // non-fatal cleanup when switching realms or signing out
  }
}

export function subscribeRealmPresence(
  realmId: RealmId,
  selfUid: string,
  onPeers: (peers: PeerMarker[]) => void
): () => void {
  const safeRealm = clampRealm(realmId);
  const path = `realms/${safeRealm}/presence`;
  const q = query(
    collection(db, 'realms', safeRealm, 'presence'),
    where('realmId', '==', safeRealm),
    limit(40)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const now = Date.now();
      const peers: PeerMarker[] = [];
      snapshot.forEach((docSnap) => {
        const d = docSnap.data();
        if (d.uid === selfUid) return;
        const lastActiveAt = safeTimestampMs(d.updatedAt);
        // Hide stale presence records older than 10 minutes
        if (now - lastActiveAt > 10 * 60 * 1000) return;
        peers.push({
          playerId: String(d.uid),
          displayName: clampDisplayName(String(d.displayName ?? 'Explorer')),
          classId: clampClass(String(d.classId ?? 'pathfinder')),
          level: Number(d.level ?? 1),
          x: Number(d.x ?? 7),
          y: Number(d.y ?? 7),
          lat: typeof d.lat === 'number' && Number.isFinite(d.lat) ? d.lat : undefined,
          lng: typeof d.lng === 'number' && Number.isFinite(d.lng) ? d.lng : undefined,
          mountEquipped: Boolean(d.mountEquipped),
          lastActiveAt,
        });
      });
      onPeers(peers);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeRealmChat(
  realmId: RealmId,
  onMessages: (messages: ChatMessage[]) => void
): () => void {
  const safeRealm = clampRealm(realmId);
  const path = `realms/${safeRealm}/chat`;
  const q = query(
    collection(db, 'realms', safeRealm, 'chat'),
    where('realmId', '==', safeRealm),
    orderBy('createdAt', 'desc'),
    limit(35)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const messages: ChatMessage[] = [];
      snapshot.forEach((docSnap) => {
        const d = docSnap.data();
        messages.push({
          id: docSnap.id,
          realmId: safeRealm,
          playerId: String(d.authorId ?? ''),
          author: clampDisplayName(String(d.author ?? 'Explorer')),
          classId: clampClass(String(d.classId ?? 'pathfinder')),
          text: String(d.text ?? '').slice(0, MAX_CHAT_TEXT),
          timestamp: safeTimestampMs(d.createdAt),
        });
      });
      messages.reverse();
      onMessages(messages);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function sendRealmChatMessage(player: PlayerState, rawText: string): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const text = rawText.trim().slice(0, MAX_CHAT_TEXT);
  if (!text) return;
  const realmId = clampRealm(player.realmId);
  const messageId = `msg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `realms/${realmId}/chat/${messageId}`;
  try {
    await setDoc(doc(db, 'realms', realmId, 'chat', messageId), {
      realmId,
      authorId: user.uid,
      author: clampDisplayName(player.displayName),
      classId: clampClass(player.classId),
      text,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
