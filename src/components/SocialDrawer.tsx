import { useState } from 'react';
import { Send, Users, X } from 'lucide-react';
import { CLASS_META, REALM_META, getReputationTier } from '../shared/gameMath';
import type { ChatMessage, ExplorerClass, PeerMarker, PlayerState, RealmId } from '../shared/types';

interface SocialDrawerProps {
  player: PlayerState;
  peers: PeerMarker[];
  chat: ChatMessage[];
  busy: boolean;
  onSelectClass: (classId: ExplorerClass) => void;
  onSelectRealm: (realmId: RealmId) => void;
  onToggleMount: () => void;
  onSendChat: (text: string) => void;
  onClose: () => void;
}

const CLASS_ORDER: ExplorerClass[] = ['pathfinder', 'signalist', 'scavenger'];
const REALM_ORDER: RealmId[] = ['harbor-standard', 'harbor-quiet', 'harbor-rush'];

export function SocialDrawer({
  player,
  peers,
  chat,
  busy,
  onSelectClass,
  onSelectRealm,
  onToggleMount,
  onSendChat,
  onClose,
}: SocialDrawerProps) {
  const [draft, setDraft] = useState('');
  const repInfo = getReputationTier(player.reputation);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    onSendChat(draft);
    setDraft('');
  };

  return (
    <div className="fixed inset-y-0 right-0 z-40 flex w-full max-w-md flex-col border-l border-slate-300 bg-white shadow-xl animate-drawer-left">
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">Realm, Role &amp; Chat</h2>
          <p className="text-xs text-slate-500 font-mono-num">
            {REALM_META[player.realmId].label} · {peers.length + 1} explorer{peers.length === 0 ? '' : 's'} active
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close social panel"
          className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
        {/* Reputation & Mount */}
        <section className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <span className="text-xs font-semibold text-slate-900">Harbor Reputation</span>
              <span className="ml-2 text-xs text-teal-800 font-medium">{repInfo.current.label}</span>
            </div>
            <span className="font-mono-num text-xs text-slate-600">
              {player.reputation}{repInfo.next ? `/${repInfo.next.min}` : ''}
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-slate-200">
            <div className="h-full bg-teal-700" style={{ width: `${repInfo.progressPct}%` }} />
          </div>
          <div className="flex items-center justify-between gap-3 pt-1">
            <span className="text-xs text-slate-600">
              {repInfo.next ? `Next: ${repInfo.next.perk}` : 'All perks unlocked'}
            </span>
            <button
              type="button"
              disabled={!player.mountUnlocked || busy}
              onClick={onToggleMount}
              className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                player.mountEquipped
                  ? 'bg-amber-600 text-white hover:bg-amber-700'
                  : player.mountUnlocked
                    ? 'bg-slate-900 text-white hover:bg-slate-800'
                    : 'bg-slate-200 text-slate-500 cursor-not-allowed'
              }`}
            >
              {player.mountEquipped ? 'Dismount Steed' : player.mountUnlocked ? 'Ride Steed' : 'Steed (100)'}
            </button>
          </div>
        </section>

        {/* Explorer Class / Role */}
        <section>
          <h3 className="text-xs font-semibold text-slate-500 mb-2">Explorer Role (Class)</h3>
          <div className="grid grid-cols-3 gap-2">
            {CLASS_ORDER.map((cid) => {
              const meta = CLASS_META[cid];
              const active = player.classId === cid;
              return (
                <button
                  key={cid}
                  type="button"
                  disabled={busy}
                  onClick={() => onSelectClass(cid)}
                  className={`rounded-xl border p-2.5 text-left transition-colors cursor-pointer ${
                    active
                      ? 'border-teal-700 bg-teal-50/70'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: meta.accent }} />
                    <span className="text-xs font-semibold text-slate-900 truncate">{meta.label}</span>
                  </div>
                  <p className="mt-1 text-[10px] leading-snug text-slate-600">{meta.bonus}</p>
                </button>
              );
            })}
          </div>
        </section>

        {/* Realm selector */}
        <section>
          <h3 className="text-xs font-semibold text-slate-500 mb-2">District Realm</h3>
          <div className="grid grid-cols-3 gap-2">
            {REALM_ORDER.map((rid) => {
              const meta = REALM_META[rid];
              const active = player.realmId === rid;
              return (
                <button
                  key={rid}
                  type="button"
                  disabled={busy}
                  onClick={() => onSelectRealm(rid)}
                  className={`rounded-xl border p-2.5 text-left transition-colors cursor-pointer ${
                    active
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  <div className="text-xs font-semibold truncate">{meta.label}</div>
                  <div className={`text-[10px] mt-0.5 ${active ? 'text-slate-300' : 'text-slate-500'}`}>
                    {meta.playstyle}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Live Explorers in Realm */}
        {peers.length > 0 && (
          <section className="border-t border-slate-100 pt-3">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 mb-2">
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              Nearby Explorers in Realm
            </h3>
            <div className="space-y-1.5">
              {peers.map((peer) => (
                <div key={peer.playerId} className="flex items-center justify-between text-xs text-slate-700">
                  <span>{peer.displayName} · {CLASS_META[peer.classId].label}</span>
                  <span className="font-mono-num text-slate-500">Lv {peer.level}</span>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* District Text Chat */}
        <section className="border-t border-slate-200 pt-3 flex flex-col gap-2.5">
          <h3 className="text-xs font-semibold text-slate-500">
            {REALM_META[player.realmId].label} Realm Chat
          </h3>
          <div className="max-h-52 overflow-y-auto space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
            {chat.map((msg) => (
              <div key={msg.id} className="text-xs">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-semibold text-slate-900">{msg.author}</span>
                  <span className="font-mono-num text-[10px] text-slate-400">
                    {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
                <p className="text-slate-700 break-words">{msg.text}</p>
              </div>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="flex items-center gap-2">
            <input
              type="text"
              maxLength={160}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Say hello or share a signal tip…"
              className="flex-1 min-h-[40px] rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!draft.trim() || busy}
              aria-label="Send message"
              className="inline-flex min-h-[40px] items-center justify-center rounded-lg bg-teal-700 px-3 text-white hover:bg-teal-800 disabled:bg-slate-200 disabled:text-slate-400 cursor-pointer"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
