import { X } from 'lucide-react';
import { CRAFTING_RECIPES, ITEM_META, RESOURCE_META } from '../shared/gameMath';
import type { PlayerState, ResourceId, ToolItemId } from '../shared/types';

interface GearDrawerProps {
  player: PlayerState;
  serverNow: number;
  busy: boolean;
  onCraft: (recipeId: string) => void;
  onUseItem: (itemId: ToolItemId) => void;
  onClaimBonusSupply: () => void;
  onClose: () => void;
}

const ITEM_ORDER: ToolItemId[] = [
  'healthPotion',
  'fieldVest',
  'speedBoost',
  'signalMagnet',
  'phaseShield',
  'relayKey',
  'blinkTether',
];

const USABLE_ITEMS: ToolItemId[] = ['healthPotion', 'fieldVest', 'speedBoost', 'signalMagnet', 'phaseShield'];

export function GearDrawer({
  player,
  serverNow,
  busy,
  onCraft,
  onUseItem,
  onClaimBonusSupply,
  onClose,
}: GearDrawerProps) {
  const bonusCooldownMs = 12 * 60 * 60 * 1000;
  const bonusReady = player.lastBonusSupplyAt === 0 || serverNow - player.lastBonusSupplyAt >= bonusCooldownMs;
  const bonusHoursLeft = Math.max(1, Math.ceil((bonusCooldownMs - (serverNow - player.lastBonusSupplyAt)) / (60 * 60 * 1000)));

  return (
    <div className="fixed inset-y-0 right-0 z-40 flex w-full max-w-md flex-col border-l border-slate-300 bg-white shadow-xl animate-drawer-left">
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">Gear, Items &amp; Trade</h2>
          <p className="text-xs text-slate-500 font-mono-num">
            {player.gold} Gold · Armor {player.armor}/{player.maxArmor}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close gear panel"
          className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-6">
        {/* Inventory */}
        <section>
          <h3 className="text-xs font-semibold text-slate-500 mb-2.5">Owned Items &amp; Tools</h3>
          <div className="space-y-2">
            {ITEM_ORDER.map((id) => {
              const qty = player.items[id] ?? 0;
              const meta = ITEM_META[id];
              const canUse = qty > 0 && USABLE_ITEMS.includes(id);
              return (
                <div
                  key={id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900">{meta.label}</span>
                      <span className="font-mono-num text-xs font-semibold" style={{ color: meta.color }}>
                        ×{qty}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">{meta.description}</p>
                  </div>
                  {canUse && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onUseItem(id)}
                      className="min-h-[36px] rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {id === 'fieldVest' ? 'Equip' : 'Use'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Combine / Trade with Orin */}
        <section>
          <h3 className="text-xs font-semibold text-slate-500 mb-2.5">Combine &amp; Trade Bench</h3>
          <div className="space-y-2.5">
            {CRAFTING_RECIPES.map((recipe) => {
              const discountMult = player.reputation >= 250 ? 0.9 : 1.0;
              const effectiveGold = Math.max(1, Math.floor(recipe.costGold * discountMult));
              const hasGold = player.gold >= effectiveGold;
              const hasRes = (Object.entries(recipe.costResources) as Array<[ResourceId, number]>).every(
                ([rid, cost]) => (player.resources[rid] ?? 0) >= cost
              );
              const canCraft = hasGold && hasRes && !busy;
              const costText = [
                `${effectiveGold}g${discountMult < 1 ? ' (-10%)' : ''}`,
                ...(Object.entries(recipe.costResources) as Array<[ResourceId, number]>).map(
                  ([rid, cost]) => `${cost} ${RESOURCE_META[rid].shortLabel}`
                ),
              ].join(' · ');

              return (
                <div
                  key={recipe.id}
                  className="flex items-center justify-between gap-3 border-b border-slate-100 pb-2.5 last:border-b-0"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900">{recipe.name}</div>
                    <p className="text-xs text-slate-600">{recipe.description}</p>
                    <p className="mt-0.5 font-mono-num text-[11px] text-slate-500">{costText}</p>
                  </div>
                  <button
                    type="button"
                    disabled={!canCraft}
                    onClick={() => onCraft(recipe.id)}
                    className="min-h-[38px] rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:bg-slate-200 disabled:text-slate-500 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {recipe.category === 'combine' ? 'Combine' : 'Buy'}
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        {/* Optional Daily Bonus Supply */}
        <section className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-slate-900">Optional Bonus Supply</div>
              <p className="text-xs text-slate-600">Preview slot for daily perk · +40 Gold &amp; Stride Tonic</p>
            </div>
            <button
              type="button"
              disabled={!bonusReady || busy}
              onClick={onClaimBonusSupply}
              className="min-h-[38px] rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 disabled:bg-slate-200 disabled:text-slate-500 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {bonusReady ? 'Claim' : `${bonusHoursLeft}h`}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
