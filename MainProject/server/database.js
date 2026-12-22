/**
 * TactiBraille Cloud Hub - Database & Persistence Layer
 * Provides persistent SQLite/JSON storage for users, devices,
 * translation history, custom haptic presets, and two-way messages.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'tactibraille_db.json');

// Ensure data directory exists
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

// Initial Seed Data
const DEFAULT_SEED_DATA = {
  users: [
    {
      id: 'usr_default_01',
      username: 'deafblind_user',
      name: 'Alex Rivera',
      email: 'alex.rivera@tactibraille.org',
      role: 'wearer',
      speedWpm: 27,
      intervalMs: 450,
      intensity: 100,
      theme: 'cyan',
      audioFeedback: true,
      brailleGrade: 'Grade 1',
      createdAt: new Date().toISOString()
    }
  ],
  devices: [
    {
      id: 'dev_glove_001',
      userId: 'usr_default_01',
      deviceName: 'TactiBraille Glove v2.4 (Right Hand)',
      serialNumber: 'TB-GLV-2408-0091',
      macAddress: '24:6F:28:AB:D4:12',
      firmwareVersion: 'v2.4.1-esp32',
      protocol: 'ESP-NOW / BLE 5.2',
      hapticDriver: 'DRV2605L (I2C 0x5A)',
      status: 'connected',
      batteryLevel: 94,
      batteryVoltage: 3.92,
      temperatureC: 31.4,
      calibration: {
        M1: 100, M2: 100, M3: 100,
        M4: 100, M5: 100, M6: 100
      },
      lastSeen: new Date().toISOString()
    }
  ],
  translationHistory: [
    {
      id: 'tx_log_001',
      userId: 'usr_default_01',
      deviceId: 'dev_glove_001',
      feedType: 'speech',
      inputText: 'Hello, welcome to TactiBraille!',
      charCount: 32,
      durationMs: 14400,
      brailleUnicode: '⠠⠓⠑⠇⠇⠕⠂⠀⠺⠑⠇⠉⠕⠍⠑⠀⠞⠕⠀⠠⠞⠁⠉⠞⠊⠠⠃⠗⠁⠊⠇⠇⠑⠖',
      frameData: [
        { char: 'H', dots: [1, 2, 5], glyph: '⠓', hex: '[0xAA 0x01 0x13]' },
        { char: 'e', dots: [1, 5], glyph: '⠑', hex: '[0xAA 0x01 0x11]' },
        { char: 'l', dots: [1, 2, 3], glyph: '⠇', hex: '[0xAA 0x01 0x07]' },
        { char: 'l', dots: [1, 2, 3], glyph: '⠇', hex: '[0xAA 0x01 0x07]' },
        { char: 'o', dots: [1, 3, 5], glyph: '⠕', hex: '[0xAA 0x01 0x15]' }
      ],
      createdAt: new Date(Date.now() - 3600000).toISOString()
    },
    {
      id: 'tx_log_002',
      userId: 'usr_default_01',
      deviceId: 'dev_glove_001',
      feedType: 'notifications',
      inputText: 'Alarm: Take daily vitamins at 18:00',
      charCount: 35,
      durationMs: 15750,
      brailleUnicode: '⠠⠁⠇⠁⠗⠍⠒⠀⠠⠞⠁⠅⠑⠀⠙⠁⠊⠇⠽⠀⠧⠊⠞⠁⠍⠊⠝⠎⠀⠁⠞⠀⠼⠁⠓⠒⠚⠚',
      frameData: [
        { char: 'A', dots: [1], glyph: '⠁', hex: '[0xAA 0x01 0x01]' },
        { char: 'l', dots: [1, 2, 3], glyph: '⠇', hex: '[0xAA 0x01 0x07]' }
      ],
      createdAt: new Date(Date.now() - 7200000).toISOString()
    },
    {
      id: 'tx_log_003',
      userId: 'usr_default_01',
      deviceId: 'dev_glove_001',
      feedType: 'books',
      inputText: 'The best things in the world must be felt with the heart.',
      charCount: 57,
      durationMs: 25650,
      brailleUnicode: '⠠⠞⠓⠑⠀⠃⠑⠎⠞⠀⠞⠓⠊⠝⠛⠎⠀⠔⠀⠮⠀⠺⠕⠗⠇⠙⠀⠍⠥⠎⠞⠀⠃⠑⠀⠋⠑⠇⠞⠀⠾⠀⠮⠀⠓⠑⠁⠗⠞⠲',
      frameData: [],
      createdAt: new Date(Date.now() - 86400000).toISOString()
    }
  ],
  hapticPresets: [
    {
      id: 'preset_001',
      userId: 'usr_default_01',
      title: 'Gentle Reading Pulse',
      description: 'Low-amplitude smooth ERM vibrations ideal for prolonged book reading.',
      intensity: 60,
      intervalMs: 550,
      pulseDuty: 0.7,
      isBuiltin: true,
      dotsSequence: [[1, 2], [1, 4], [1, 4, 5]],
      createdAt: new Date().toISOString()
    },
    {
      id: 'preset_002',
      userId: 'usr_default_01',
      title: 'High-Alert Emergency Buzz',
      description: 'Maximum vibration PWM duty cycle with rapid bursts for warnings.',
      intensity: 100,
      intervalMs: 220,
      pulseDuty: 0.85,
      isBuiltin: true,
      dotsSequence: [[1, 2, 3, 4, 5, 6], [], [1, 2, 3, 4, 5, 6]],
      createdAt: new Date().toISOString()
    },
    {
      id: 'preset_003',
      userId: 'usr_default_01',
      title: 'Conversational Fast Pace',
      description: 'Optimal speed setting for fluent real-time speech transcription.',
      intensity: 85,
      intervalMs: 350,
      pulseDuty: 0.75,
      isBuiltin: true,
      dotsSequence: [[1, 5], [1, 2, 4], [1, 2, 4, 5]],
      createdAt: new Date().toISOString()
    }
  ],
  messages: [
    {
      id: 'msg_001',
      sender: 'sighted_companion',
      senderName: 'Sarah (Caregiver)',
      recipient: 'deafblind_user',
      text: 'Good morning Alex! Are you ready for breakfast?',
      channel: 'live_speech',
      timestamp: new Date(Date.now() - 1800000).toISOString()
    },
    {
      id: 'msg_002',
      sender: 'deafblind_user',
      senderName: 'Alex Rivera (Glove)',
      recipient: 'sighted_companion',
      text: 'yes thank you coffee please',
      brailleChords: ['⠽', '⠑', '⠎', '⠀', '⠞', '⠓', '⠁', '⠝', '⠅', '⠀', '⠽', '⠕', '⠥'],
      channel: 'glove_input',
      timestamp: new Date(Date.now() - 1500000).toISOString()
    },
    {
      id: 'msg_003',
      sender: 'sighted_companion',
      senderName: 'Sarah (Caregiver)',
      recipient: 'deafblind_user',
      text: 'Coffee is ready. I put it on the dining table.',
      channel: 'live_speech',
      timestamp: new Date(Date.now() - 1200000).toISOString()
    }
  ]
};

class Database {
  constructor() {
    this.data = null;
    this.load();
  }

  load() {
    try {
      if (fs.existsSync(DB_FILE)) {
        const raw = fs.readFileSync(DB_FILE, 'utf-8');
        this.data = JSON.parse(raw);
      } else {
        this.data = JSON.parse(JSON.stringify(DEFAULT_SEED_DATA));
        this.save();
      }
    } catch (err) {
      console.warn('[DB] Error loading database file, initializing defaults:', err.message);
      this.data = JSON.parse(JSON.stringify(DEFAULT_SEED_DATA));
      this.save();
    }
  }

  save() {
    try {
      fs.writeFileSync(DB_FILE, JSON.stringify(this.data, null, 2), 'utf-8');
    } catch (err) {
      console.error('[DB] Failed to save database file:', err);
    }
  }

  // --- Users ---
  getUser(id = 'usr_default_01') {
    return this.data.users.find(u => u.id === id) || this.data.users[0];
  }

  updateUser(id, updates) {
    const user = this.getUser(id);
    if (user) {
      Object.assign(user, updates, { updatedAt: new Date().toISOString() });
      this.save();
      return user;
    }
    return null;
  }

  // --- Devices ---
  getDevices() {
    return this.data.devices;
  }

  getDeviceById(id) {
    return this.data.devices.find(d => d.id === id);
  }

  updateDevice(id, updates) {
    const dev = this.getDeviceById(id);
    if (dev) {
      Object.assign(dev, updates, { lastSeen: new Date().toISOString() });
      this.save();
      return dev;
    }
    return null;
  }

  // --- Translations ---
  getTranslations(filter = {}) {
    let list = [...this.data.translationHistory];
    if (filter.feedType && filter.feedType !== 'all') {
      list = list.filter(t => t.feedType === filter.feedType);
    }
    if (filter.search) {
      const q = filter.search.toLowerCase();
      list = list.filter(t => t.inputText.toLowerCase().includes(q));
    }
    return list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }

  addTranslation(entry) {
    const record = {
      id: `tx_log_${Date.now()}`,
      userId: entry.userId || 'usr_default_01',
      deviceId: entry.deviceId || 'dev_glove_001',
      feedType: entry.feedType || 'custom',
      inputText: entry.inputText || '',
      charCount: entry.inputText ? entry.inputText.length : 0,
      durationMs: entry.durationMs || 0,
      brailleUnicode: entry.brailleUnicode || '',
      frameData: entry.frameData || [],
      createdAt: new Date().toISOString()
    };
    this.data.translationHistory.unshift(record);
    if (this.data.translationHistory.length > 200) {
      this.data.translationHistory.pop();
    }
    this.save();
    return record;
  }

  deleteTranslation(id) {
    const idx = this.data.translationHistory.findIndex(t => t.id === id);
    if (idx !== -1) {
      const deleted = this.data.translationHistory.splice(idx, 1)[0];
      this.save();
      return deleted;
    }
    return null;
  }

  clearTranslations() {
    this.data.translationHistory = [];
    this.save();
    return true;
  }

  // --- Haptic Presets ---
  getPresets() {
    return this.data.hapticPresets;
  }

  addPreset(preset) {
    const record = {
      id: `preset_${Date.now()}`,
      userId: preset.userId || 'usr_default_01',
      title: preset.title || 'Custom Pattern',
      description: preset.description || 'User-designed tactile pattern.',
      intensity: preset.intensity || 100,
      intervalMs: preset.intervalMs || 450,
      pulseDuty: preset.pulseDuty || 0.75,
      isBuiltin: false,
      dotsSequence: preset.dotsSequence || [],
      createdAt: new Date().toISOString()
    };
    this.data.hapticPresets.unshift(record);
    this.save();
    return record;
  }

  deletePreset(id) {
    const idx = this.data.hapticPresets.findIndex(p => p.id === id);
    if (idx !== -1) {
      const deleted = this.data.hapticPresets.splice(idx, 1)[0];
      this.save();
      return deleted;
    }
    return null;
  }

  // --- Messages (Two-Way Chat) ---
  getMessages() {
    return this.data.messages;
  }

  addMessage(msg) {
    const record = {
      id: `msg_${Date.now()}`,
      sender: msg.sender || 'sighted_companion',
      senderName: msg.senderName || 'Companion',
      recipient: msg.recipient || 'deafblind_user',
      text: msg.text || '',
      brailleChords: msg.brailleChords || [],
      channel: msg.channel || 'web_chat',
      timestamp: new Date().toISOString()
    };
    this.data.messages.push(record);
    if (this.data.messages.length > 100) {
      this.data.messages.shift();
    }
    this.save();
    return record;
  }

  clearMessages() {
    this.data.messages = [];
    this.save();
    return true;
  }
}

export const db = new Database();
