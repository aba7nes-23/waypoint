import type { ExplorerClass, GroundPickupDef, HazardDef, NodeKind, NpcDef } from '../shared/types';

const PIXEL_SVG_STYLE = { imageRendering: 'pixelated' as const };

/**
 * Full-body isometric pixel-art explorer model (with optional rideable Harbor Steed mount).
 * Differentiates Pathfinder, Signalist, and Scavenger classes plus live multiplayer peers.
 */
export function PixelPlayerModel({
  classId,
  mounted,
  isPeer = false,
  isMoving = false,
  facing = 'right',
  walkFrame = 0,
}: {
  classId: ExplorerClass;
  mounted: boolean;
  isPeer?: boolean;
  isMoving?: boolean;
  facing?: 'left' | 'right';
  walkFrame?: number;
}) {
  const cloak = isPeer
    ? '#6D28D9'
    : classId === 'pathfinder'
      ? '#0F766E'
      : classId === 'signalist'
        ? '#1D4ED8'
        : '#B45309';
  const cloakDark = isPeer
    ? '#4C1D95'
    : classId === 'pathfinder'
      ? '#115E59'
      : classId === 'signalist'
        ? '#1E3A8A'
        : '#78350F';
  const trim = isPeer ? '#E9D5FF' : '#FDE68A';
  const accent = isPeer
    ? '#C084FC'
    : classId === 'pathfinder'
      ? '#34D399'
      : classId === 'signalist'
        ? '#38BDF8'
        : '#FBBF24';

  const frame = isMoving ? walkFrame % 4 : 0;
  const flipStyle = facing === 'left' ? { transform: 'scaleX(-1)' } : undefined;
  const capeShift = frame === 1 ? -1 : frame === 3 ? -2 : 0;
  const leftLegY = frame === 1 ? -1 : frame === 3 ? 1 : 0;
  const rightLegY = frame === 1 ? 1 : frame === 3 ? -1 : 0;
  const leftLegX = frame === 1 ? -1 : frame === 3 ? 1 : 0;
  const rightLegX = frame === 1 ? 1 : frame === 3 ? -1 : 0;
  const staffBob = frame === 1 || frame === 3 ? -1 : 0;

  if (mounted) {
    // Galloping hoof offsets across 4-frame cycle
    const h1 = frame === 1 ? -2 : frame === 3 ? 1 : 0;
    const h2 = frame === 1 ? 1 : frame === 3 ? -2 : 0;
    const h3 = frame === 1 ? -1 : frame === 3 ? 2 : 0;
    const h4 = frame === 1 ? 2 : frame === 3 ? -1 : 0;
    const headBob = frame === 1 || frame === 3 ? -1 : 0;

    return (
      <div className="relative" style={flipStyle}>
        <div className={`flex flex-col items-center ${isMoving ? 'animate-pixel-gallop' : 'animate-pixel-trot'}`}>
        <svg
          width="48"
          height="50"
          viewBox="0 0 24 25"
          shapeRendering="crispEdges"
          style={PIXEL_SVG_STYLE}
          aria-hidden="true"
        >
          {/* Contact shadow */}
          <rect x="4" y="22" width="16" height="2" fill="rgba(15,23,42,0.45)" />
          <rect x="6" y="21" width="12" height="4" fill="rgba(15,23,42,0.22)" />

          {/* Moving gallop dust puff */}
          {isMoving && frame % 2 === 1 && (
            <>
              <rect x="1" y="20" width="3" height="2" fill="rgba(255,251,235,0.75)" />
              <rect x="2" y="19" width="2" height="1" fill="rgba(255,251,235,0.5)" />
            </>
          )}

          {/* Chestnut Harbor Steed animated legs */}
          <rect x={5 + h1} y="18" width="2" height="4" fill="#5C2E14" />
          <rect x={9 + h2} y="18" width="2" height="4" fill="#7A3E1D" />
          <rect x={13 + h3} y="18" width="2" height="4" fill="#5C2E14" />
          <rect x={16 + h4} y="18" width="2" height="4" fill="#7A3E1D" />
          {/* Hooves */}
          <rect x={5 + h1} y="21" width="2" height="1" fill="#1F2937" />
          <rect x={9 + h2} y="21" width="2" height="1" fill="#1F2937" />
          <rect x={13 + h3} y="21" width="2" height="1" fill="#1F2937" />
          <rect x={16 + h4} y="21" width="2" height="1" fill="#1F2937" />
          {/* Horse torso outline & coat */}
          <rect x="4" y="13" width="14" height="6" fill="#2A1508" />
          <rect x="5" y="14" width="12" height="4" fill="#8B4A23" />
          <rect x="6" y="14" width="10" height="2" fill="#A55E31" />
          {/* Saddle blanket */}
          <rect x="8" y="13" width="6" height="5" fill={cloakDark} />
          <rect x="9" y="14" width="4" height="3" fill={cloak} />
          <rect x="9" y="17" width="4" height="1" fill={trim} />
          {/* Horse animated tail */}
          <rect x={2 + capeShift} y={14 + headBob} width="2" height="4" fill="#3B1D0C" />
          <rect x="3" y="13" width="2" height="2" fill="#5C2E14" />
          {/* Horse neck & head */}
          <rect x="16" y={9 + headBob} width="4" height="6" fill="#2A1508" />
          <rect x="17" y={10 + headBob} width="3" height="4" fill="#8B4A23" />
          <rect x="18" y={10 + headBob} width="4" height="3" fill="#2A1508" />
          <rect x="18" y={11 + headBob} width="3" height="2" fill="#A55E31" />
          <rect x="20" y={11 + headBob} width="1" height="1" fill="#111827" />
          {/* Horse ear & mane */}
          <rect x="17" y={8 + headBob} width="2" height="2" fill="#5C2E14" />
          <rect x="16" y={10 + headBob} width="1" height="4" fill="#3B1D0C" />

          {/* Rider torso */}
          <rect x="8" y={7 + headBob} width="6" height="7" fill="#1C1917" />
          <rect x="9" y={8 + headBob} width="4" height="5" fill={cloak} />
          <rect x="9" y={11 + headBob} width="4" height="1" fill={trim} />
          {/* Rider flowing cape */}
          <rect x={6 + capeShift} y={9 + headBob} width="3" height="5" fill={cloakDark} />
          <rect x={4 + capeShift} y={10 + headBob} width="3" height="3" fill={cloak} />

          {/* Rider head & hat/hood */}
          <rect x="9" y={3 + headBob} width="4" height="4" fill="#1C1917" />
          <rect x="10" y={4 + headBob} width="3" height="3" fill="#F2C9A0" />
          <rect x="12" y={5 + headBob} width="1" height="1" fill="#1C1917" />
          {/* Class headgear */}
          {classId === 'signalist' ? (
            <>
              <rect x="8" y={2 + headBob} width="6" height="2" fill={cloakDark} />
              <rect x="9" y={1 + headBob} width="4" height="1" fill={cloak} />
              <rect x="10" y={headBob} width="2" height="1" fill={accent} />
            </>
          ) : (
            <>
              <rect x="8" y={2 + headBob} width="5" height="2" fill={cloakDark} />
              <rect x="9" y={1 + headBob} width="3" height="2" fill={cloak} />
              <rect x="12" y={1 + headBob} width="2" height="1" fill={accent} />
            </>
          )}
          {/* Weapon / staff */}
          <rect x="14" y={5 + staffBob} width="1" height="8" fill="#78350F" />
          <rect x="14" y={4 + staffBob} width="2" height="2" fill={accent} />
        </svg>
        </div>
      </div>
    );
  }

  return (
    <div className="relative" style={flipStyle}>
      <div className={`flex flex-col items-center ${isMoving ? 'animate-pixel-walk' : 'animate-pixel-bob'}`}>
      <svg
        width="38"
        height="46"
        viewBox="0 0 18 22"
        shapeRendering="crispEdges"
        style={PIXEL_SVG_STYLE}
        aria-hidden="true"
      >
        {/* Ground shadow */}
        <rect x="3" y="19" width="12" height="2" fill="rgba(15,23,42,0.46)" />
        <rect x="5" y="18" width="8" height="4" fill="rgba(15,23,42,0.2)" />

        {/* Subtle footstep dust puff when walking */}
        {isMoving && frame % 2 === 1 && (
          <rect x="2" y="18" width="2" height="2" fill="rgba(255,251,235,0.72)" />
        )}

        {/* Flowing back cape */}
        <rect x={3 + capeShift} y="9" width="3" height="7" fill={cloakDark} />
        <rect x={2 + capeShift} y="11" width="2" height="4" fill={cloak} />

        {/* Animated Boots */}
        <rect x={6 + leftLegX} y={16 + leftLegY} width="3" height="4" fill="#1C1917" />
        <rect x={10 + rightLegX} y={16 + rightLegY} width="3" height="4" fill="#1C1917" />
        <rect x={6 + leftLegX} y={17 + leftLegY} width="2" height="2" fill="#573B26" />
        <rect x={10 + rightLegX} y={17 + rightLegY} width="2" height="2" fill="#573B26" />

        {/* Tunic / Body */}
        <rect x="5" y="8" width="8" height="9" fill="#1C1917" />
        <rect x="6" y="9" width="6" height="7" fill={cloak} />
        <rect x="6" y="12" width="6" height="1" fill="#451A03" />
        <rect x="8" y="12" width="2" height="1" fill={trim} />
        {/* Highlight */}
        <rect x="7" y="9" width="2" height="3" fill={accent} opacity="0.35" />

        {/* Head & face */}
        <rect x="5" y="3" width="8" height="6" fill="#1C1917" />
        <rect x="6" y="4" width="6" height="4" fill="#F2C9A0" />
        <rect x="7" y="6" width="1" height="1" fill="#1C1917" />
        <rect x="10" y="6" width="1" height="1" fill="#1C1917" />

        {/* Class Headgear */}
        {classId === 'pathfinder' && (
          <>
            <rect x="5" y="2" width="8" height="2" fill={cloakDark} />
            <rect x="6" y="1" width="6" height="2" fill={cloak} />
            <rect x="11" y="0" width="3" height="2" fill={trim} />
          </>
        )}
        {classId === 'signalist' && (
          <>
            <rect x="4" y="3" width="10" height="1" fill={cloakDark} />
            <rect x="6" y="1" width="6" height="2" fill={cloak} />
            <rect x="8" y="0" width="2" height="1" fill={accent} />
          </>
        )}
        {classId === 'scavenger' && (
          <>
            <rect x="5" y="2" width="8" height="2" fill="#451A03" />
            <rect x="6" y="3" width="2" height="1" fill="#38BDF8" />
            <rect x="10" y="3" width="2" height="1" fill="#38BDF8" />
          </>
        )}

        {/* Tool / Staff / Lantern bobbing with stride */}
        <rect x="14" y={6 + staffBob} width="1" height="10" fill="#78350F" />
        <rect x="13" y={4 + staffBob} width="3" height="3" fill="#1C1917" />
        <rect x="14" y={5 + staffBob} width="1" height="1" fill={accent} />
        <rect x="13" y={5 + staffBob} width="1" height="1" fill={trim} />
      </svg>
      </div>
    </div>
  );
}

/**
 * Pixel-art isometric Signal Node structures: Runestone, Tavern Belfry, Sunwell, or Secret Vault Chest.
 */
export function PixelNodeSprite({
  kind,
  ready,
  isSecretVault = false,
}: {
  kind: NodeKind;
  ready: boolean;
  isSecretVault?: boolean;
}) {
  if (isSecretVault) {
    return (
      <svg
        width="36"
        height="34"
        viewBox="0 0 18 17"
        shapeRendering="crispEdges"
        style={PIXEL_SVG_STYLE}
        className={ready ? 'opacity-100' : 'opacity-60'}
        aria-hidden="true"
      >
        <rect x="2" y="13" width="14" height="3" fill="rgba(15,23,42,0.45)" />
        <rect x="2" y="5" width="14" height="9" fill="#1C1917" />
        <rect x="3" y="6" width="12" height="3" fill={ready ? '#B45309' : '#64748B'} />
        <rect x="3" y="9" width="12" height="4" fill="#78350F" />
        <rect x="3" y="8" width="12" height="1" fill={ready ? '#FDE68A' : '#94A3B8'} />
        <rect x="7" y="7" width="4" height="4" fill="#FBBF24" />
        <rect x="8" y="8" width="2" height="2" fill="#451A03" />
      </svg>
    );
  }

  if (kind === 'bluetooth') {
    const core = ready ? '#3B82F6' : '#64748B';
    const glow = ready ? '#93C5FD' : '#94A3B8';
    return (
      <svg
        width="34"
        height="40"
        viewBox="0 0 16 20"
        shapeRendering="crispEdges"
        style={PIXEL_SVG_STYLE}
        className={ready ? 'opacity-100' : 'opacity-70'}
        aria-hidden="true"
      >
        <rect x="2" y="16" width="12" height="3" fill="rgba(15,23,42,0.45)" />
        {/* Stone pedestal */}
        <rect x="3" y="14" width="10" height="4" fill="#334155" />
        <rect x="4" y="14" width="8" height="2" fill="#64748B" />
        {/* Carved Runestone obelisk */}
        <rect x="4" y="3" width="8" height="12" fill="#1E293B" />
        <rect x="5" y="4" width="6" height="10" fill="#475569" />
        <rect x="6" y="2" width="4" height="2" fill="#1E293B" />
        <rect x="7" y="2" width="2" height="2" fill="#94A3B8" />
        {/* Glowing Bluetooth rune */}
        <rect x="7" y="5" width="2" height="8" fill={core} />
        <rect x="6" y="7" width="4" height="1" fill={glow} />
        <rect x="6" y="10" width="4" height="1" fill={glow} />
        {ready && <rect x="7" y="1" width="2" height="1" fill="#BFDBFE" className="animate-pulse" />}
      </svg>
    );
  }

  if (kind === 'wifi') {
    const roof = ready ? '#0F766E' : '#475569';
    const roofLight = ready ? '#14B8A6' : '#64748B';
    const lamp = ready ? '#5EEAD4' : '#94A3B8';
    return (
      <svg
        width="36"
        height="40"
        viewBox="0 0 18 20"
        shapeRendering="crispEdges"
        style={PIXEL_SVG_STYLE}
        className={ready ? 'opacity-100' : 'opacity-70'}
        aria-hidden="true"
      >
        <rect x="2" y="16" width="14" height="3" fill="rgba(15,23,42,0.45)" />
        {/* Timber & stone base */}
        <rect x="4" y="10" width="10" height="7" fill="#1C1917" />
        <rect x="5" y="11" width="8" height="5" fill="#D6C7A9" />
        <rect x="6" y="12" width="6" height="4" fill="#451A03" />
        {/* Bell inside */}
        <rect x="7" y="12" width="4" height="3" fill="#F59E0B" />
        <rect x="8" y="15" width="2" height="1" fill="#FDE68A" />
        {/* Pitched roof */}
        <rect x="2" y="7" width="14" height="4" fill="#1C1917" />
        <rect x="3" y="8" width="12" height="2" fill={roof} />
        <rect x="5" y="5" width="8" height="3" fill={roofLight} />
        <rect x="7" y="3" width="4" height="2" fill={roof} />
        {/* Signal lantern tip */}
        <rect x="8" y="1" width="2" height="2" fill={lamp} className={ready ? 'animate-pulse' : ''} />
      </svg>
    );
  }

  // Landmark: Gilded Royal Sunwell / Obelisk
  return (
    <svg
      width="38"
      height="42"
      viewBox="0 0 18 20"
      shapeRendering="crispEdges"
      style={PIXEL_SVG_STYLE}
      className={ready ? 'opacity-100' : 'opacity-70'}
      aria-hidden="true"
    >
      <rect x="2" y="16" width="14" height="3" fill="rgba(15,23,42,0.45)" />
      <rect x="3" y="13" width="12" height="5" fill="#1C1917" />
      <rect x="4" y="14" width="10" height="3" fill="#CBD5E1" />
      <rect x="5" y="14" width="8" height="2" fill={ready ? '#38BDF8' : '#64748B'} />
      {/* Golden sundial pillar */}
      <rect x="6" y="4" width="6" height="10" fill="#1C1917" />
      <rect x="7" y="5" width="4" height="8" fill={ready ? '#D97706' : '#64748B'} />
      <rect x="8" y="5" width="2" height="8" fill={ready ? '#FDE68A' : '#94A3B8'} />
      <rect x="5" y="2" width="8" height="3" fill={ready ? '#F59E0B' : '#64748B'} />
      <rect x="7" y="1" width="4" height="2" fill={ready ? '#FEF08A' : '#94A3B8'} className={ready ? 'animate-pulse' : ''} />
    </svg>
  );
}

/**
 * Pixel-art NPC sprites for town Guides, Traders, and Neutral Bailiffs.
 */
export function PixelNpcSprite({ role, accent }: { role: NpcDef['role']; accent: string }) {
  return (
    <svg
      width="32"
      height="38"
      viewBox="0 0 16 19"
      shapeRendering="crispEdges"
      style={PIXEL_SVG_STYLE}
      className="animate-pixel-bob"
      aria-hidden="true"
    >
      <rect x="3" y="16" width="10" height="2" fill="rgba(15,23,42,0.42)" />
      <rect x="5" y="14" width="2" height="3" fill="#1C1917" />
      <rect x="9" y="14" width="2" height="3" fill="#1C1917" />
      <rect x="4" y="7" width="8" height="8" fill="#1C1917" />
      <rect x="5" y="8" width="6" height="6" fill={accent} />
      {role === 'trader' && <rect x="6" y="10" width="4" height="4" fill="#92400E" />}
      {role === 'guide' && <rect x="12" y="9" width="2" height="3" fill="#FDE047" />}
      {role === 'neutral' && <rect x="12" y="9" width="2" height="3" fill="#E2E8F0" />}
      <rect x="5" y="2" width="6" height="5" fill="#1C1917" />
      <rect x="6" y="3" width="4" height="3" fill="#F2C9A0" />
      <rect x="6" y="2" width="4" height="1" fill="#451A03" />
    </svg>
  );
}

/**
 * Animated pixel-art enemy models: Clockwork Sentinel (brass drone) & Meadow Wisp / Tide Phantom.
 */
export function PixelEnemySprite({
  kind,
  facing = 'right',
}: {
  kind: 'patrol_drone' | 'stray_hound' | 'arc_wisp';
  facing?: 'left' | 'right';
}) {
  const flipStyle = facing === 'left' ? { transform: 'scaleX(-1)' } : undefined;
  if (kind === 'patrol_drone') {
    return (
      <div style={flipStyle}>
        <svg
          width="36"
          height="36"
          viewBox="0 0 18 18"
          shapeRendering="crispEdges"
          style={PIXEL_SVG_STYLE}
          className="animate-pixel-float"
          aria-hidden="true"
        >
          <rect x="4" y="15" width="10" height="2" fill="rgba(15,23,42,0.4)" />
          {/* Rotor blades */}
          <rect x="2" y="3" width="14" height="1" fill="#CBD5E1" className="animate-pulse" />
          <rect x="8" y="2" width="2" height="3" fill="#475569" />
          {/* Armored brass hull */}
          <rect x="4" y="5" width="10" height="8" fill="#1C1917" />
          <rect x="5" y="6" width="8" height="6" fill="#B45309" />
          <rect x="6" y="6" width="6" height="2" fill="#F59E0B" />
          {/* Glowing crimson eye visor */}
          <rect x="6" y="9" width="6" height="2" fill="#7F1D1D" />
          <rect x="8" y="9" width="2" height="2" fill="#EF4444" className="animate-pulse" />
        </svg>
      </div>
    );
  }

  return (
    <div style={flipStyle}>
      <svg
        width="34"
        height="36"
        viewBox="0 0 16 18"
        shapeRendering="crispEdges"
        style={PIXEL_SVG_STYLE}
        className="animate-pixel-float"
        aria-hidden="true"
      >
        <rect x="4" y="15" width="8" height="2" fill="rgba(15,23,42,0.35)" />
        {/* Spectral body */}
        <rect x="5" y="3" width="6" height="2" fill="#67E8F9" />
        <rect x="3" y="5" width="10" height="6" fill="#0E7490" />
        <rect x="4" y="4" width="8" height="7" fill="#22D3EE" />
        <rect x="5" y="11" width="2" height="2" fill="#67E8F9" />
        <rect x="9" y="11" width="2" height="3" fill="#22D3EE" />
        {/* Glowing eyes */}
        <rect x="5" y="7" width="2" height="2" fill="#0F172A" />
        <rect x="9" y="7" width="2" height="2" fill="#0F172A" />
        <rect x="6" y="7" width="1" height="1" fill="#FEF08A" />
        <rect x="10" y="7" width="1" height="1" fill="#FEF08A" />
      </svg>
    </div>
  );
}

/**
 * Pixel-art iron & timber switch lever.
 */
export function PixelLeverSprite({ pulled }: { pulled: boolean }) {
  return (
    <svg
      width="34"
      height="34"
      viewBox="0 0 16 16"
      shapeRendering="crispEdges"
      style={PIXEL_SVG_STYLE}
      aria-hidden="true"
    >
      <rect x="2" y="12" width="12" height="3" fill="rgba(15,23,42,0.45)" />
      {/* Iron base */}
      <rect x="3" y="10" width="10" height="4" fill="#1E293B" />
      <rect x="4" y="11" width="8" height="2" fill="#64748B" />
      {/* Handle rod pivoting from amber upright to emerald lowered */}
      {pulled ? (
        <>
          <rect x="8" y="8" width="4" height="3" fill="#475569" />
          <rect x="11" y="6" width="3" height="3" fill="#10B981" />
          <rect x="12" y="7" width="1" height="1" fill="#A7F3D0" />
        </>
      ) : (
        <>
          <rect x="4" y="5" width="4" height="6" fill="#475569" />
          <rect x="3" y="3" width="4" height="3" fill="#F59E0B" />
          <rect x="4" y="4" width="2" height="1" fill="#FEF08A" />
        </>
      )}
    </svg>
  );
}

/**
 * Pixel-art cycling hazard indicator (Forge Vent, Flame Grate, Rune Brazier).
 */
export function PixelHazardSprite({
  kind,
  phase,
}: {
  kind: HazardDef['kind'];
  phase: 'warning' | 'active';
}) {
  const isActive = phase === 'active';
  const color =
    kind === 'steam_vent'
      ? isActive
        ? '#F97316'
        : '#FBBF24'
      : kind === 'pulse_grate'
        ? isActive
          ? '#EF4444'
          : '#FCD34D'
        : isActive
          ? '#A855F7'
          : '#FDE047';
  return (
    <svg
      width="30"
      height="30"
      viewBox="0 0 14 14"
      shapeRendering="crispEdges"
      style={PIXEL_SVG_STYLE}
      className={isActive ? 'animate-bounce' : 'animate-pulse'}
      aria-hidden="true"
    >
      <rect x="2" y="10" width="10" height="3" fill="#1E293B" />
      <rect x="3" y="11" width="8" height="1" fill={color} />
      <rect x="5" y={isActive ? '2' : '6'} width="4" height={isActive ? '8' : '4'} fill={color} />
      <rect x="6" y={isActive ? '1' : '5'} width="2" height={isActive ? '6' : '3'} fill="#FEF08A" />
    </svg>
  );
}

/**
 * Pixel-art ground pickups (gold pouch, potion, key, shield, magnet, speed vial).
 */
export function PixelPickupSprite({ kind }: { kind: GroundPickupDef['kind'] }) {
  const primary =
    kind === 'gold'
      ? '#F59E0B'
      : kind === 'potion'
        ? '#EF4444'
        : kind === 'key'
          ? '#FBBF24'
          : kind === 'shield'
            ? '#10B981'
            : kind === 'magnet'
              ? '#3B82F6'
              : '#14B8A6';
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 12 12"
      shapeRendering="crispEdges"
      style={PIXEL_SVG_STYLE}
      className="animate-pixel-float"
      aria-hidden="true"
    >
      <rect x="2" y="9" width="8" height="2" fill="rgba(15,23,42,0.4)" />
      <rect x="3" y="2" width="6" height="8" fill="#1C1917" />
      <rect x="4" y="3" width="4" height="6" fill={primary} />
      <rect x="4" y="3" width="2" height="2" fill="#FEF08A" opacity="0.9" />
    </svg>
  );
}

/**
 * Isometric pixel-art ground texture decals placed beneath key town landmarks
 * so the real Google Maps satellite imagery blends smoothly into a retro RPG world.
 */
export function PixelGroundTileDecal({
  variant,
}: {
  variant: 'plaza' | 'vault' | 'dock';
}) {
  if (variant === 'plaza') {
    return (
      <svg
        width="108"
        height="58"
        viewBox="0 0 36 20"
        shapeRendering="crispEdges"
        style={PIXEL_SVG_STYLE}
        className="pointer-events-none opacity-65"
        aria-hidden="true"
      >
        {/* Isometric stone courtyard diamond */}
        <polygon points="18,1 35,10 18,19 1,10" fill="#DDD2B8" stroke="#A69676" strokeWidth="1" />
        <polygon points="18,4 29,10 18,16 7,10" fill="#EAE0C9" stroke="#C0B092" strokeWidth="0.6" />
        {/* Inner cobblestone checks */}
        <rect x="16" y="7" width="4" height="2" fill="#CFC1A3" />
        <rect x="12" y="9" width="4" height="2" fill="#CFC1A3" />
        <rect x="20" y="9" width="4" height="2" fill="#CFC1A3" />
        <rect x="16" y="11" width="4" height="2" fill="#CFC1A3" />
      </svg>
    );
  }
  if (variant === 'dock') {
    return (
      <svg
        width="74"
        height="40"
        viewBox="0 0 24 14"
        shapeRendering="crispEdges"
        style={PIXEL_SVG_STYLE}
        className="pointer-events-none opacity-70"
        aria-hidden="true"
      >
        <polygon points="12,1 23,7 12,13 1,7" fill="#A47449" stroke="#5C3D21" strokeWidth="1" />
        <line x1="6" y1="4" x2="18" y2="10" stroke="#7A5230" strokeWidth="1" />
        <line x1="18" y1="4" x2="6" y2="10" stroke="#7A5230" strokeWidth="1" />
      </svg>
    );
  }
  return (
    <svg
      width="62"
      height="34"
      viewBox="0 0 20 12"
      shapeRendering="crispEdges"
      style={PIXEL_SVG_STYLE}
      className="pointer-events-none opacity-75"
      aria-hidden="true"
    >
      <polygon points="10,1 19,6 10,11 1,6" fill="#475569" stroke="#F59E0B" strokeWidth="1" />
      <polygon points="10,3 15,6 10,9 5,6" fill="#1E293B" stroke="#FDE68A" strokeWidth="0.6" />
    </svg>
  );
}

/**
 * Pixel-art camp pennant showing the player's login check-in anchor while they walk away.
 */
export function PixelCheckInFlag() {
  return (
    <svg
      width="28"
      height="32"
      viewBox="0 0 14 16"
      shapeRendering="crispEdges"
      style={PIXEL_SVG_STYLE}
      aria-hidden="true"
    >
      <rect x="2" y="13" width="10" height="2" fill="rgba(15,23,42,0.42)" />
      <rect x="4" y="11" width="6" height="3" fill="#475569" />
      <rect x="5" y="12" width="4" height="1" fill="#94A3B8" />
      {/* Pole */}
      <rect x="6" y="2" width="2" height="10" fill="#1C1917" />
      <rect x="6" y="2" width="1" height="9" fill="#92400E" />
      <rect x="6" y="1" width="2" height="2" fill="#FDE68A" />
      {/* Pennant */}
      <rect x="8" y="3" width="5" height="4" fill="#0F766E" />
      <rect x="8" y="4" width="4" height="2" fill="#14B8A6" />
      <rect x="9" y="4" width="1" height="1" fill="#FDE68A" />
      <rect x="12" y="3" width="1" height="1" fill="#1C1917" />
      <rect x="12" y="6" width="1" height="1" fill="#1C1917" />
    </svg>
  );
}
