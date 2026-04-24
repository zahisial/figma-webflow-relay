// figma-webflow-relay/server.js
// Bridge between Figma plugin (POST /push) and Chrome extension (GET /pull)
// Works identically on localhost:3333 and Railway/Render cloud

const express = require('express');
const cors    = require('cors');

const app  = express();
const PORT = process.env.PORT || 3333;

// ── In-memory payload store ───────────────────────────────────────────────────
// Holds the latest design payload pushed from Figma.
// Chrome extension polls /pull and receives it once, then it's cleared.
let latestPayload = null;
let payloadMeta   = null; // timestamp + source info

// ── Middleware ────────────────────────────────────────────────────────────────
app.use(express.json({ limit: '50mb' })); // Figma exports can be large
app.use(cors({
  origin: '*', // Chrome extension + Figma plugin both need access
  methods: ['GET', 'POST'],
}));

// ── Health check ──────────────────────────────────────────────────────────────
// Chrome extension pings this to confirm relay is alive
app.get('/health', (req, res) => {
  res.json({
    status:    'ok',
    version:   '1.0.0',
    hasPayload: latestPayload !== null,
    pushedAt:  payloadMeta?.pushedAt ?? null,
  });
});

// ── POST /push ────────────────────────────────────────────────────────────────
// Called by the Figma plugin when user clicks "Push to Chrome Ext"
// Stores the payload in memory until Chrome extension pulls it
app.post('/push', (req, res) => {
  const payload = req.body;

  if (!payload || !payload.tree) {
    return res.status(400).json({ error: 'Invalid payload — missing tree' });
  }

  latestPayload = payload;
  payloadMeta   = {
    pushedAt:   new Date().toISOString(),
    pageTitle:  payload.pageTitle  ?? 'Untitled',
    nodeCount:  payload.tree.length,
    rtl:        payload.rtlDetected ?? false,
  };

  console.log(`📥 Received from Figma: "${payloadMeta.pageTitle}" — ${payloadMeta.nodeCount} nodes${payloadMeta.rtl ? ' [RTL]' : ''}`);

  res.json({ ok: true, meta: payloadMeta });
});

// ── GET /pull ─────────────────────────────────────────────────────────────────
// Called by the Chrome extension (polling every 2s)
// Returns the payload once, then clears it so it's not re-applied
app.get('/pull', (req, res) => {
  if (!latestPayload) {
    return res.json({ ok: true, payload: null }); // nothing waiting
  }

  const toSend  = latestPayload;
  const meta    = payloadMeta;

  // Clear after sending — one-shot delivery
  latestPayload = null;
  payloadMeta   = null;

  console.log(`📤 Sent to Chrome extension: "${meta.pageTitle}"`);
  res.json({ ok: true, payload: toSend, meta });
});

// ── GET /peek ─────────────────────────────────────────────────────────────────
// Non-destructive check — returns metadata without clearing the payload
// Useful for debugging, doesn't consume the payload
app.get('/peek', (req, res) => {
  res.json({
    ok:         true,
    hasPayload: latestPayload !== null,
    meta:       payloadMeta,
  });
});

// ── DELETE /clear ─────────────────────────────────────────────────────────────
// Manually discard the current payload (e.g. user changed their mind)
app.delete('/clear', (req, res) => {
  latestPayload = null;
  payloadMeta   = null;
  console.log('🗑️  Payload cleared manually');
  res.json({ ok: true });
});

// ── Start ─────────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log('');
  console.log('🚀 Figma → Webflow Relay running');
  console.log(`   Local:  http://localhost:${PORT}`);
  console.log(`   Health: http://localhost:${PORT}/health`);
  console.log('');
  console.log('   Waiting for Figma plugin to push a design…');
  console.log('');
});
