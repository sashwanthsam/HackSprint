/**
 * TactiBraille Cloud Hub - REST API Routes
 */

import express from 'express';
import { db } from '../database.js';
import { translateText } from '../braille-engine.js';

const router = express.Router();

// --- Health Check ---
router.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'TactiBraille Cloud Hub',
    timestamp: new Date().toISOString(),
    uptime: process.uptime()
  });
});

// --- User Profile & Preferences ---
router.get('/user', (req, res) => {
  const user = db.getUser();
  res.json({ success: true, user });
});

router.put('/user/settings', (req, res) => {
  const updates = req.body;
  const user = db.updateUser('usr_default_01', updates);
  if (user) {
    res.json({ success: true, user, message: 'Settings saved successfully' });
  } else {
    res.status(404).json({ success: false, error: 'User not found' });
  }
});

// --- Devices & Glove Hardware Telemetry ---
router.get('/devices', (req, res) => {
  const devices = db.getDevices();
  res.json({ success: true, devices });
});

router.get('/devices/:id', (req, res) => {
  const dev = db.getDeviceById(req.params.id);
  if (dev) {
    res.json({ success: true, device: dev });
  } else {
    res.status(404).json({ success: false, error: 'Device not found' });
  }
});

router.post('/devices/calibrate', (req, res) => {
  const { deviceId, calibration, batteryLevel } = req.body;
  const updates = {};
  if (calibration) updates.calibration = calibration;
  if (batteryLevel !== undefined) updates.batteryLevel = batteryLevel;

  const dev = db.updateDevice(deviceId || 'dev_glove_001', updates);
  res.json({ success: true, device: dev, message: 'Glove calibrated successfully' });
});

router.post('/devices/firmware-update', (req, res) => {
  const { deviceId, version } = req.body;
  const dev = db.updateDevice(deviceId || 'dev_glove_001', {
    firmwareVersion: version || 'v2.4.2-esp32'
  });
  res.json({ success: true, device: dev, message: 'Firmware updated to latest version' });
});

// --- Direct Translation Endpoint ---
router.post('/translate', (req, res) => {
  const { text, intensity, durationMs } = req.body;
  if (!text) {
    return res.status(400).json({ success: false, error: 'Text is required' });
  }
  const result = translateText(text, { intensity, durationMs });
  res.json({ success: true, result });
});

// --- Translation History CRUD ---
router.get('/translations', (req, res) => {
  const { feedType, search } = req.query;
  const list = db.getTranslations({ feedType, search });
  res.json({ success: true, count: list.length, translations: list });
});

router.post('/translations', (req, res) => {
  const { feedType, inputText, durationMs, brailleUnicode, frameData } = req.body;
  if (!inputText) {
    return res.status(400).json({ success: false, error: 'inputText is required' });
  }
  const record = db.addTranslation({
    feedType,
    inputText,
    durationMs,
    brailleUnicode,
    frameData
  });
  res.status(201).json({ success: true, translation: record });
});

router.delete('/translations/:id', (req, res) => {
  const deleted = db.deleteTranslation(req.params.id);
  if (deleted) {
    res.json({ success: true, deleted });
  } else {
    res.status(404).json({ success: false, error: 'Record not found' });
  }
});

router.delete('/translations', (req, res) => {
  db.clearTranslations();
  res.json({ success: true, message: 'All translation history cleared' });
});

// --- Haptic Presets CRUD ---
router.get('/presets', (req, res) => {
  const presets = db.getPresets();
  res.json({ success: true, count: presets.length, presets });
});

router.post('/presets', (req, res) => {
  const { title, description, intensity, intervalMs, pulseDuty, dotsSequence } = req.body;
  if (!title) {
    return res.status(400).json({ success: false, error: 'Title is required' });
  }
  const preset = db.addPreset({
    title,
    description,
    intensity,
    intervalMs,
    pulseDuty,
    dotsSequence
  });
  res.status(201).json({ success: true, preset });
});

router.delete('/presets/:id', (req, res) => {
  const deleted = db.deletePreset(req.params.id);
  if (deleted) {
    res.json({ success: true, deleted });
  } else {
    res.status(404).json({ success: false, error: 'Preset not found' });
  }
});

// --- Two-Way Live Messages (Chat) ---
router.get('/messages', (req, res) => {
  const messages = db.getMessages();
  res.json({ success: true, count: messages.length, messages });
});

router.post('/messages', (req, res) => {
  const { sender, senderName, text, brailleChords, channel } = req.body;
  if (!text) {
    return res.status(400).json({ success: false, error: 'Message text is required' });
  }
  const msg = db.addMessage({
    sender,
    senderName,
    text,
    brailleChords,
    channel
  });
  res.status(201).json({ success: true, message: msg });
});

router.delete('/messages', (req, res) => {
  db.clearMessages();
  res.json({ success: true, message: 'All chat history cleared' });
});

export default router;
