/**
 * TactiBraille Cloud Hub - Express Server & WebSocket Broker
 */

import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import cors from 'cors';
import { WebSocketServer, WebSocket } from 'ws';
import apiRoutes from './routes/api.js';
import { db } from './database.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());

// Mount REST API
app.use('/api', apiRoutes);

// Serve static frontend dashboard
const publicDir = path.join(__dirname, '..', 'public');
app.use(express.static(publicDir));

// Fallback for SPA routing
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api')) return next();
  res.sendFile(path.join(publicDir, 'index.html'));
});

// Create HTTP server
const server = http.createServer(app);

// Attach WebSocket Server
const wss = new WebSocketServer({ server, path: '/ws/telemetry' });

// Broadcast helper
function broadcast(data, excludeWs = null) {
  const payload = JSON.stringify(data);
  wss.clients.forEach(client => {
    if (client !== excludeWs && client.readyState === WebSocket.OPEN) {
      client.send(payload);
    }
  });
}

wss.on('connection', (ws, req) => {
  console.log(`[WS] Client connected from ${req.socket.remoteAddress}`);

  // Send initial handshake and state
  ws.send(JSON.stringify({
    type: 'CONNECTION_ACK',
    status: 'connected',
    serverTime: new Date().toISOString(),
    device: db.getDeviceById('dev_glove_001')
  }));

  ws.on('message', (message) => {
    try {
      const data = JSON.parse(message.toString());

      switch (data.type) {
        case 'HAPTIC_FRAME_STREAM':
          // Broadcast live motor actuation frame to all monitoring clients
          broadcast({
            type: 'LIVE_ACTUATION_UPDATE',
            frame: data.frame,
            source: data.source || 'simulator',
            timestamp: new Date().toISOString()
          }, ws);
          break;

        case 'REVERSE_CHORD_INPUT':
          // Ingest chord typed on glove fingertip switches
          broadcast({
            type: 'LIVE_CHORD_RECEIVED',
            dots: data.dots,
            decodedChar: data.decodedChar,
            sender: data.sender || 'Alex (Glove)',
            timestamp: new Date().toISOString()
          });
          break;

        case 'CHAT_MESSAGE_SEND':
          // Save and broadcast two-way chat message
          const savedMsg = db.addMessage({
            sender: data.sender,
            senderName: data.senderName,
            text: data.text,
            brailleChords: data.brailleChords,
            channel: 'realtime_ws'
          });
          broadcast({
            type: 'NEW_CHAT_MESSAGE',
            message: savedMsg
          });
          break;

        case 'DEVICE_TELEMETRY_HEARTBEAT':
          // Update device state
          db.updateDevice('dev_glove_001', {
            batteryLevel: data.batteryLevel || 94,
            temperatureC: data.temperatureC || 31.5
          });
          broadcast({
            type: 'DEVICE_STATUS_UPDATE',
            device: db.getDeviceById('dev_glove_001')
          });
          break;

        default:
          console.log('[WS] Unknown message type:', data.type);
      }
    } catch (e) {
      console.error('[WS] Error processing message:', e);
    }
  });

  ws.on('close', () => {
    console.log('[WS] Client disconnected');
  });
});

// Start Server
server.listen(PORT, () => {
  console.log(`=======================================================`);
  console.log(`  TACTIBRAILLE CLOUD & DEVICE HUB`);
  console.log(`  REST API & Dashboard running at: http://localhost:${PORT}`);
  console.log(`  WebSocket Telemetry Endpoint: ws://localhost:${PORT}/ws/telemetry`);
  console.log(`=======================================================`);
});
