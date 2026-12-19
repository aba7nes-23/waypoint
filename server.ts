import express from 'express';
import fs from 'fs';
import path from 'path';
import { dedicatedServer } from './server/gameServer.ts';
import { gameStore } from './server/store.ts';
import { DATABASE_SCHEMA, SCHEMA_VERSION } from './src/shared/schema.ts';

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';
const CORS_ORIGIN = process.env.CORS_ORIGIN || '*';

app.use(express.json({ limit: '64kb' }));

// Cross-platform CORS readiness for standalone mobile/desktop clients
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', CORS_ORIGIN);
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    res.sendStatus(204);
    return;
  }
  next();
});

// Lightweight sliding-window rate limiter on mutating API routes
app.use('/api', (req, res, next) => {
  if (req.method === 'POST') {
    const key = `${req.ip || 'local'}:${String(req.body?.playerId || 'anon').slice(0, 32)}`;
    if (!dedicatedServer.checkRateLimit(key, 60, 10_000)) {
      res.status(429).json({ error: 'Rate limit exceeded. Slow down briefly.' });
      return;
    }
  }
  next();
});

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, mode: 'dedicated', serverTime: Date.now() });
});

// Dedicated server live status
app.get('/api/server/status', (_req, res) => {
  res.json(dedicatedServer.getStatus(gameStore.getPlayerCount()));
});

// Versioned database schema contract
app.get('/api/schema', (_req, res) => {
  res.json({ version: SCHEMA_VERSION, tables: DATABASE_SCHEMA });
});

// Real-time Server-Sent Events (SSE) stream scoped by realm
app.get('/api/stream', (req, res) => {
  const playerId = typeof req.query.playerId === 'string' ? req.query.playerId : 'explorer-default';
  const world = gameStore.getWorld(playerId);

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const clientId = dedicatedServer.addClient(world.player.playerId, world.player.realmId, res);

  req.on('close', () => {
    dedicatedServer.removeClient(clientId);
  });
});

// World snapshot
app.get('/api/world', (req, res) => {
  const playerId = typeof req.query.playerId === 'string' ? req.query.playerId : undefined;
  const result = gameStore.getWorld(playerId);
  res.json(result);
});

// Start / resume session with offline idle catch-up & next-login location check-in
app.post('/api/session', (req, res) => {
  const { playerId, displayName, loginLocation } = req.body ?? {};
  const result = gameStore.startSession(playerId, displayName, loginLocation);
  res.json(result);
  dedicatedServer.broadcastPeers(result.player.realmId, gameStore.getRealmPeers(result.player.realmId));
});

// Explicit logout marks player to spawn at their next login location
app.post('/api/logout', (req, res) => {
  const { playerId } = req.body ?? {};
  const result = gameStore.logoutPlayer(playerId);
  res.json(result);
  dedicatedServer.broadcastPeers(result.player.realmId, gameStore.getRealmPeers(result.player.realmId));
});

// Move / click-to-move / GPS walk sync (worldwide coordinates within 244m horizon)
app.post('/api/move', (req, res) => {
  const { playerId, x, y, lat, lng, expectedRevision, actionId, isBlink } = req.body ?? {};
  const result = gameStore.movePlayer({
    playerId,
    x: Number(x),
    y: Number(y),
    lat: typeof lat === 'number' ? lat : undefined,
    lng: typeof lng === 'number' ? lng : undefined,
    expectedRevision: typeof expectedRevision === 'number' ? expectedRevision : undefined,
    actionId: typeof actionId === 'string' ? actionId : undefined,
    isBlink: Boolean(isBlink),
  });
  res.status(result.conflict ? 409 : 200).json(result);
  if (!result.conflict) {
    dedicatedServer.broadcastPeers(result.player.realmId, gameStore.getRealmPeers(result.player.realmId));
  }
});

// Gather signal node
app.post('/api/gather', (req, res) => {
  const { playerId, nodeId, expectedRevision, actionId } = req.body ?? {};
  const result = gameStore.gatherNode({
    playerId,
    nodeId: String(nodeId ?? ''),
    expectedRevision: typeof expectedRevision === 'number' ? expectedRevision : undefined,
    actionId: typeof actionId === 'string' ? actionId : undefined,
  });
  res.status(result.conflict ? 409 : 200).json(result);
});

// Log BT / Wi-Fi signal observation
app.post('/api/signal/log', (req, res) => {
  const { playerId, source, bluetoothCount, wifiCount, expectedRevision, actionId } = req.body ?? {};
  const result = gameStore.logSignal({
    playerId,
    source,
    bluetoothCount: Number(bluetoothCount),
    wifiCount: Number(wifiCount),
    expectedRevision: typeof expectedRevision === 'number' ? expectedRevision : undefined,
    actionId: typeof actionId === 'string' ? actionId : undefined,
  });
  res.status(result.conflict ? 409 : 200).json(result);
  if (!result.conflict && result.reward) {
    dedicatedServer.broadcastDensity(result.density);
  }
});

// Flip fixed lever
app.post('/api/lever', (req, res) => {
  const { playerId, leverId, expectedRevision, actionId } = req.body ?? {};
  const result = gameStore.flipLever({
    playerId,
    leverId: String(leverId ?? ''),
    expectedRevision: typeof expectedRevision === 'number' ? expectedRevision : undefined,
    actionId: typeof actionId === 'string' ? actionId : undefined,
  });
  res.status(result.conflict ? 409 : 200).json(result);
});

// Hazard / enemy impact
app.post('/api/hazard/hit', (req, res) => {
  const { playerId, sourceName, damage, expectedRevision } = req.body ?? {};
  const result = gameStore.applyHazardHit({
    playerId,
    sourceName: String(sourceName ?? 'Hazard').slice(0, 40),
    damage: Number(damage),
    expectedRevision: typeof expectedRevision === 'number' ? expectedRevision : undefined,
  });
  res.status(result.conflict ? 409 : 200).json(result);
});

// EMP tag / clear patrolling enemy
app.post('/api/enemy/clear', (req, res) => {
  const { playerId, enemyId, expectedRevision, actionId } = req.body ?? {};
  const result = gameStore.clearEnemy({
    playerId,
    enemyId: String(enemyId ?? ''),
    expectedRevision: typeof expectedRevision === 'number' ? expectedRevision : undefined,
    actionId: typeof actionId === 'string' ? actionId : undefined,
  });
  res.status(result.conflict ? 409 : 200).json(result);
});

// Combine / craft items
app.post('/api/craft', (req, res) => {
  const { playerId, recipeId, expectedRevision, actionId } = req.body ?? {};
  const result = gameStore.craftItem({
    playerId,
    recipeId: String(recipeId ?? ''),
    expectedRevision: typeof expectedRevision === 'number' ? expectedRevision : undefined,
    actionId: typeof actionId === 'string' ? actionId : undefined,
  });
  res.status(result.conflict ? 409 : 200).json(result);
});

// Use consumable or equip gear
app.post('/api/item/use', (req, res) => {
  const { playerId, itemId, expectedRevision } = req.body ?? {};
  const result = gameStore.useItem({
    playerId,
    itemId,
    expectedRevision: typeof expectedRevision === 'number' ? expectedRevision : undefined,
  });
  res.status(result.conflict ? 409 : 200).json(result);
});

// Start timed challenge
app.post('/api/challenge/start', (req, res) => {
  const { playerId, expectedRevision } = req.body ?? {};
  const result = gameStore.startTimedChallenge({
    playerId,
    expectedRevision: typeof expectedRevision === 'number' ? expectedRevision : undefined,
  });
  res.status(result.conflict ? 409 : 200).json(result);
});

// Claim quest reward
app.post('/api/quest/claim', (req, res) => {
  const { playerId, questId, expectedRevision } = req.body ?? {};
  const result = gameStore.claimQuest({
    playerId,
    questId: String(questId ?? ''),
    expectedRevision: typeof expectedRevision === 'number' ? expectedRevision : undefined,
  });
  res.status(result.conflict ? 409 : 200).json(result);
});

// Optional daily bonus supply preview
app.post('/api/bonus-supply', (req, res) => {
  const { playerId, expectedRevision } = req.body ?? {};
  const result = gameStore.claimBonusSupply({
    playerId,
    expectedRevision: typeof expectedRevision === 'number' ? expectedRevision : undefined,
  });
  res.status(result.conflict ? 409 : 200).json(result);
});

// Update display name
app.post('/api/player/profile', (req, res) => {
  const { playerId, displayName, expectedRevision } = req.body ?? {};
  const result = gameStore.updateProfile({
    playerId,
    displayName,
    expectedRevision: typeof expectedRevision === 'number' ? expectedRevision : undefined,
  });
  res.status(result.conflict ? 409 : 200).json(result);
});

// Clean reset for prototype testing
app.post('/api/player/reset', (req, res) => {
  const { playerId } = req.body ?? {};
  const result = gameStore.resetPlayer(playerId);
  res.json(result);
});

// Select Explorer Class/Role
app.post('/api/player/class', (req, res) => {
  const { playerId, classId, expectedRevision } = req.body ?? {};
  const result = gameStore.selectClass({
    playerId,
    classId,
    expectedRevision: typeof expectedRevision === 'number' ? expectedRevision : undefined,
  });
  res.status(result.conflict ? 409 : 200).json(result);
});

// Switch Realm cluster
app.post('/api/player/realm', (req, res) => {
  const { playerId, realmId, expectedRevision } = req.body ?? {};
  const result = gameStore.selectRealm({
    playerId,
    realmId,
    expectedRevision: typeof expectedRevision === 'number' ? expectedRevision : undefined,
  });
  res.status(result.conflict ? 409 : 200).json(result);
  if (!result.conflict) {
    dedicatedServer.updateClientRealm(result.player.playerId, result.player.realmId);
    dedicatedServer.broadcastPeers(result.player.realmId, gameStore.getRealmPeers(result.player.realmId));
  }
});

// Toggle Harbor Steed Mount
app.post('/api/player/mount', (req, res) => {
  const { playerId, expectedRevision } = req.body ?? {};
  const result = gameStore.toggleMount({
    playerId,
    expectedRevision: typeof expectedRevision === 'number' ? expectedRevision : undefined,
  });
  res.status(result.conflict ? 409 : 200).json(result);
  if (!result.conflict) {
    dedicatedServer.broadcastPeers(result.player.realmId, gameStore.getRealmPeers(result.player.realmId));
  }
});

// Realm chat & live peers
app.get('/api/chat', (req, res) => {
  const playerId = typeof req.query.playerId === 'string' ? req.query.playerId : undefined;
  res.json(gameStore.getChat(playerId));
});

app.post('/api/chat', (req, res) => {
  const { playerId, text } = req.body ?? {};
  const result = gameStore.sendChat({ playerId, text });
  res.json(result);
  dedicatedServer.broadcastChat(result.player.realmId, gameStore.getRealmChat(result.player.realmId));
});

// Global Express error handler so malformed payloads never crash the host
app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('[server] Request error:', err.message);
  res.status(400).json({ error: 'Invalid request payload.' });
});

async function startServer() {
  const distDir = path.resolve(process.cwd(), 'dist');
  const hasDist = fs.existsSync(path.join(distDir, 'index.html'));

  let usedVite = false;
  if (!isProd) {
    try {
      // Ensure HMR WebSocket server (port 24678) is disabled in middlewareMode since AI Studio proxies only port 3000
      process.env.DISABLE_HMR = 'true';
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: {
          middlewareMode: true,
          hmr: false,
          ws: false,
          watch: null,
        },
        appType: 'spa',
      });
      // Serve a WebSocket-free /@vite/client shim so @vite/client never rejects with "WebSocket closed without opened."
      app.get('/@vite/client', (_req, res) => {
        res
          .type('application/javascript')
          .set('Cache-Control', 'no-cache')
          .send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function injectQuery(url, query) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + query + (search ? '&' + search.slice(1) : '') + hash;
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    decline() {},
    on() {},
    off() {},
    send() {},
  };
}
export class ErrorOverlay extends HTMLElement {}
`);
      });
      app.use(vite.middlewares);
      usedVite = true;
    } catch (err) {
      if (!hasDist) throw err;
      console.warn('[server] Vite unavailable, falling back to static dist:', err);
    }
  }

  if (!usedVite && hasDist) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  dedicatedServer.start(
    () => gameStore.persistNow(),
    () => gameStore.getPlayerCount()
  );

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Waypoint dedicated server listening on http://0.0.0.0:${PORT}`);
  });

  const shutdown = (signal: string) => {
    console.log(`[server] Received ${signal}, flushing state and closing…`);
    dedicatedServer.stop(() => gameStore.persistNow());
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 4000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Failed to start Waypoint server:', err);
  process.exit(1);
});
