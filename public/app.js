/**
 * TactiBraille Cloud & Device Hub - Main Client Application
 * Integrates REST API endpoints, WebSockets, Audio Synthesis,
 * 6-Actuator Simulator, Haptic Studio, and Two-Way Live Messenger.
 */

import {
  translateTextToPipelineFrames,
  decodeChordToChar,
  dotsToUnicode
} from './braille-engine.js';

import { hapticsAudio } from './haptics-audio.js';

const FEED_PRESETS = {
  speech: [
    { title: "Greeting", text: "Hello, nice to meet you!" },
    { title: "Directions", text: "Turn left at the next door." },
    { title: "Question", text: "What time is dinner tonight?" },
    { title: "Weather", text: "It is warm and sunny outside." }
  ],
  books: [
    { title: "Helen Keller", text: "The best things in the world must be felt with the heart." },
    { title: "Alphabet Pangram", text: "The quick brown fox jumps over the lazy dog." }
  ],
  podcasts: [
    { title: "Tech Daily", text: "Welcome to Tech Daily. Today: wearable haptics for accessibility." }
  ],
  documents: [
    { title: "Medical Rx", text: "Rx: Take 2 tablets with water before bedtime." },
    { title: "Emergency", text: "Emergency Exit: Proceed down stairwell B to ground floor." }
  ],
  notifications: [
    { title: "Medication Alarm", text: "Reminder: Take daily vitamins at 18:00." },
    { title: "Doorbell Alert", text: "Visitor is waiting at the front door." }
  ]
};

class TactiBrailleFullstackApp {
  constructor() {
    this.ws = null;
    this.currentFeed = 'speech';
    this.frames = [];
    this.currentIndex = 0;
    this.isPlaying = false;
    this.isLooping = false;
    this.playbackTimer = null;
    this.intervalSpeedMs = 450;
    this.intensityPercent = 100;
    this.pulseDutyRatio = 0.75;

    // Reverse Chord
    this.activeChordDots = new Set();
    this.isNumberMode = false;
    this.reverseTranscriptText = '';

    // Messenger & Glove Reply
    this.messengerGloveText = '';
    this.lastIncomingHapticText = '';

    // Studio Matrix (6 rows x 8 steps)
    this.studioMatrix = [
      [0, 0, 0, 0, 0, 0, 0, 0], // M1
      [0, 0, 0, 0, 0, 0, 0, 0], // M2
      [0, 0, 0, 0, 0, 0, 0, 0], // M3
      [0, 0, 0, 0, 0, 0, 0, 0], // M4
      [0, 0, 0, 0, 0, 0, 0, 0], // M5
      [0, 0, 0, 0, 0, 0, 0, 0]  // M6
    ];

    // Waveform
    this.waveformActive = false;
    this.waveformPhase = 0;
    this.activeMotorPwm = [0, 0, 0, 0, 0, 0];

    // Speech Recognition & Queued Speech Playback
    this.isListening = false;
    this.speechQueue = [];
    this.isSpeechPlayback = false;
    this.speechSessionActive = false;
    this.speechSessionHasTranscript = false;
    this.speechHasQueuedPhrase = false;
    this.speechErrorActive = false;
    this.lastSpeechVibrateNoticeState = null;

    this.dom = {};
  }

  async init() {
    this.cacheDomElements();
    this.bindNavigationTabs();
    this.bindSimulatorEvents();
    this.bindHistoryEvents();
    this.bindDeviceHubEvents();
    this.bindStudioEvents();
    this.bindMessengerEvents();
    this.bindSettingsEvents();
    this.initWebSocket();
    this.initWaveformCanvas();
    this.loadFeedPresets('speech');
    this.rebuildPipeline();
    await this.fetchInitialData();
  }

  cacheDomElements() {
    // Header & Tabs
    this.dom.tabBtns = document.querySelectorAll('.tab-btn');
    this.dom.tabPanels = document.querySelectorAll('.tab-content-panel');
    this.dom.wsStatusBadge = document.getElementById('wsStatusBadge');
    this.dom.deviceStatusDot = document.getElementById('deviceStatusDot');
    this.dom.headerDeviceName = document.getElementById('headerDeviceName');
    this.dom.headerBatteryVal = document.getElementById('headerBatteryVal');
    this.dom.themeSelect = document.getElementById('themeSelect');
    this.dom.audioToggleBtn = document.getElementById('audioToggleBtn');

    // Simulator Tab
    this.dom.feedChips = document.querySelectorAll('.feed-chip-btn');
    this.dom.activeFeedBadge = document.getElementById('activeFeedBadge');
    this.dom.presetContextLabel = document.getElementById('presetContextLabel');
    this.dom.samplePresetsRow = document.getElementById('samplePresetsRow');
    this.dom.voiceInputBanner = document.getElementById('voiceInputBanner');
    this.dom.voiceStatusLabel = document.getElementById('voiceStatusLabel');
    this.dom.micToggleBtn = document.getElementById('micToggleBtn');
    this.dom.textInput = document.getElementById('textInput');
    this.dom.charCount = document.getElementById('charCount');
    this.dom.wordCount = document.getElementById('wordCount');
    this.dom.estDuration = document.getElementById('estDuration');
    this.dom.clearInputBtn = document.getElementById('clearInputBtn');
    this.dom.saveToCloudBtn = document.getElementById('saveToCloudBtn');
    this.dom.simulateBtn = document.getElementById('simulateBtn');

    // Pipeline stages
    this.dom.pipelineStatusChar = document.getElementById('pipelineStatusChar');
    this.dom.pipeStageChar = document.getElementById('pipeStageChar');
    this.dom.pipeBrailleGlyph = document.getElementById('pipeBrailleGlyph');
    this.dom.pipeDotsArray = document.getElementById('pipeDotsArray');
    this.dom.pipeBinaryByte = document.getElementById('pipeBinaryByte');
    this.dom.pipeHexFrame = document.getElementById('pipeHexFrame');
    this.dom.streamProgressLabel = document.getElementById('streamProgressLabel');
    this.dom.tokenStreamBox = document.getElementById('tokenStreamBox');

    // Actuators
    this.dom.activeGlyphDisplay = document.getElementById('activeGlyphDisplay');
    this.dom.activeDotsLabel = document.getElementById('activeDotsLabel');
    this.dom.dotNodes = {
      1: document.getElementById('dotNode1'), 2: document.getElementById('dotNode2'), 3: document.getElementById('dotNode3'),
      4: document.getElementById('dotNode4'), 5: document.getElementById('dotNode5'), 6: document.getElementById('dotNode6')
    };
    this.dom.pwmBadges = {
      1: document.getElementById('pwmBadge1'), 2: document.getElementById('pwmBadge2'), 3: document.getElementById('pwmBadge3'),
      4: document.getElementById('pwmBadge4'), 5: document.getElementById('pwmBadge5'), 6: document.getElementById('pwmBadge6')
    };
    this.dom.gloveNodes = {
      1: document.getElementById('gloveNode1'), 2: document.getElementById('gloveNode2'), 3: document.getElementById('gloveNode3'),
      4: document.getElementById('gloveNode4'), 5: document.getElementById('gloveNode5'), 6: document.getElementById('gloveNode6')
    };
    this.dom.waveformCanvas = document.getElementById('waveformCanvas');
    this.dom.waveformTelemetry = document.getElementById('waveformTelemetry');

    // Controls
    this.dom.playbackStateBadge = document.getElementById('playbackStateBadge');
    this.dom.scrubberPos = document.getElementById('scrubberPos');
    this.dom.scrubberTime = document.getElementById('scrubberTime');
    this.dom.progressTrack = document.getElementById('progressTrack');
    this.dom.progressFill = document.getElementById('progressFill');
    this.dom.btnReset = document.getElementById('btnReset');
    this.dom.btnStepBack = document.getElementById('btnStepBack');
    this.dom.btnPlayPause = document.getElementById('btnPlayPause');
    this.dom.btnStepForward = document.getElementById('btnStepForward');
    this.dom.btnLoop = document.getElementById('btnLoop');
    this.dom.speedSlider = document.getElementById('speedSlider');
    this.dom.speedValLabel = document.getElementById('speedValLabel');
    this.dom.intensitySlider = document.getElementById('intensitySlider');
    this.dom.intensityValLabel = document.getElementById('intensityValLabel');

    // Reverse Perkins Keys
    this.dom.perkinsKeys = {
      1: document.getElementById('perkinsKey1'), 2: document.getElementById('perkinsKey2'), 3: document.getElementById('perkinsKey3'),
      4: document.getElementById('perkinsKey4'), 5: document.getElementById('perkinsKey5'), 6: document.getElementById('perkinsKey6')
    };
    this.dom.perkinsSpaceBtn = document.getElementById('perkinsSpaceBtn');
    this.dom.chordGlyph = document.getElementById('chordGlyph');
    this.dom.chordDecodedChar = document.getElementById('chordDecodedChar');
    this.dom.reverseTranscript = document.getElementById('reverseTranscript');
    this.dom.btnCommitChord = document.getElementById('btnCommitChord');
    this.dom.btnReverseBackspace = document.getElementById('btnReverseBackspace');
    this.dom.btnReverseClear = document.getElementById('btnReverseClear');
    this.dom.btnSpeakReverse = document.getElementById('btnSpeakReverse');

    // History Tab
    this.dom.historyTableBody = document.getElementById('historyTableBody');
    this.dom.historySearchInput = document.getElementById('historySearchInput');
    this.dom.historyFilterBtns = document.querySelectorAll('.history-filter-btn');
    this.dom.refreshHistoryBtn = document.getElementById('refreshHistoryBtn');
    this.dom.clearAllHistoryBtn = document.getElementById('clearAllHistoryBtn');

    // Device Hub Tab
    this.dom.devBatteryMetric = document.getElementById('devBatteryMetric');
    this.dom.devTempMetric = document.getElementById('devTempMetric');
    this.dom.fwVersionLabel = document.getElementById('fwVersionLabel');
    this.dom.btnFirmwareUpdate = document.getElementById('btnFirmwareUpdate');
    this.dom.saveCalibrationBtn = document.getElementById('saveCalibrationBtn');

    // Studio Tab
    this.dom.matrixRowsContainer = document.getElementById('matrixRowsContainer');
    this.dom.btnPlayStudioPattern = document.getElementById('btnPlayStudioPattern');
    this.dom.btnSaveStudioPattern = document.getElementById('btnSaveStudioPattern');
    this.dom.studioPatternTitle = document.getElementById('studioPatternTitle');
    this.dom.studioStepTiming = document.getElementById('studioStepTiming');
    this.dom.studioPresetsGrid = document.getElementById('studioPresetsGrid');

    // Messenger Tab
    this.dom.chatHistoryBox = document.getElementById('chatHistoryBox');
    this.dom.chatTextInput = document.getElementById('chatTextInput');
    this.dom.btnSendChatMessage = document.getElementById('btnSendChatMessage');
    this.dom.messengerHapticBuffer = document.getElementById('messengerHapticBuffer');
    this.dom.btnReplayIncomingHaptic = document.getElementById('btnReplayIncomingHaptic');
    this.dom.messengerGloveReply = document.getElementById('messengerGloveReply');
    this.dom.btnSendGloveReply = document.getElementById('btnSendGloveReply');
    this.dom.btnClearGloveReply = document.getElementById('btnClearGloveReply');

    // Settings Tab
    this.dom.prefUserName = document.getElementById('prefUserName');
    this.dom.prefUserEmail = document.getElementById('prefUserEmail');
    this.dom.prefSpeedWpm = document.getElementById('prefSpeedWpm');
    this.dom.prefBrailleGrade = document.getElementById('prefBrailleGrade');
    this.dom.prefAudioToggle = document.getElementById('prefAudioToggle');
    this.dom.btnSaveUserSettings = document.getElementById('btnSaveUserSettings');
  }

  // ==========================================================================
  // NAVIGATION TABS
  // ==========================================================================
  bindNavigationTabs() {
    this.dom.tabBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        const targetTab = btn.dataset.tab;
        this.dom.tabBtns.forEach(b => b.classList.remove('active'));
        this.dom.tabPanels.forEach(p => p.classList.remove('active'));
        btn.classList.add('active');
        const activePanel = document.getElementById(`tab-${targetTab}`);
        if (activePanel) activePanel.classList.add('active');

        // Tab-specific refreshes
        if (targetTab === 'history') this.loadTranslationHistory();
        if (targetTab === 'studio') this.loadStudioPresets();
        if (targetTab === 'messenger') this.loadChatMessages();
        if (targetTab === 'device-hub') this.loadDeviceInfo();

        hapticsAudio.playClick(400);
      });
    });

    this.dom.themeSelect.addEventListener('change', (e) => {
      this.applyTheme(e.target.value);
    });

    this.dom.audioToggleBtn.addEventListener('click', () => {
      const isMuted = this.dom.audioToggleBtn.classList.toggle('active');
      hapticsAudio.setMute(!isMuted);
      this.dom.audioToggleBtn.textContent = isMuted ? '🔊' : '🔇';
    });
  }

  applyTheme(theme) {
    document.body.className = '';
    if (theme !== 'cyan') document.body.classList.add(`theme-${theme}`);
    localStorage.setItem('tb-theme', theme);
  }

  // ==========================================================================
  // WEBSOCKET CLIENT BROKER
  // ==========================================================================
  initWebSocket() {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = window.location.host || 'localhost:3000';
    const wsUrl = `${protocol}//${host}/ws/telemetry`;

    try {
      this.ws = new WebSocket(wsUrl);

      this.ws.onopen = () => {
        console.log('[WS] Connected to TactiBraille Cloud Broker');
        this.dom.wsStatusBadge.textContent = 'WS: LIVE';
        this.dom.wsStatusBadge.className = 'badge badge-ws';
        this.dom.deviceStatusDot.style.backgroundColor = 'var(--accent-emerald)';
      };

      this.ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          this.handleIncomingWsMessage(data);
        } catch (e) {
          console.warn('[WS] Error parsing message', e);
        }
      };

      this.ws.onclose = () => {
        this.dom.wsStatusBadge.textContent = 'WS: OFFLINE';
        this.dom.wsStatusBadge.className = 'badge badge-amber';
        // Auto-reconnect after 3 seconds
        setTimeout(() => this.initWebSocket(), 3000);
      };

      this.ws.onerror = (err) => {
        console.warn('[WS] Connection error', err);
      };
    } catch (e) {
      console.warn('[WS] Failed to connect WebSocket', e);
    }
  }

  handleIncomingWsMessage(data) {
    if (data.type === 'NEW_CHAT_MESSAGE') {
      this.appendChatBubble(data.message);
      if (data.message.sender === 'sighted_companion') {
        this.dom.messengerHapticBuffer.textContent = `"${data.message.text}"`;
        this.lastIncomingHapticText = data.message.text;
      }
    } else if (data.type === 'LIVE_CHORD_RECEIVED') {
      this.messengerGloveText += data.decodedChar;
      this.dom.messengerGloveReply.textContent = this.messengerGloveText;
    } else if (data.type === 'DEVICE_STATUS_UPDATE') {
      this.updateDeviceTelemetryUI(data.device);
    }
  }

  sendWs(payload) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  // ==========================================================================
  // SIMULATOR TAB LOGIC
  // ==========================================================================
  bindSimulatorEvents() {
    this.dom.feedChips.forEach(chip => {
      chip.addEventListener('click', () => {
        this.dom.feedChips.forEach(c => c.classList.remove('active'));
        chip.classList.add('active');
        const feed = chip.dataset.feed;
        this.currentFeed = feed;
        this.dom.activeFeedBadge.textContent = chip.querySelector('span:last-child').textContent + ' Feed';
        this.dom.presetContextLabel.textContent = chip.querySelector('span:last-child').textContent;
        this.loadFeedPresets(feed);
        this.dom.voiceInputBanner.style.display = (feed === 'speech') ? 'flex' : 'none';
        if (feed !== 'speech' && this.isListening) {
          this.stopSpeechListening();
        }
        hapticsAudio.playClick(500);
      });
    });

    this.dom.textInput.addEventListener('input', () => this.updateInputStats());
    this.dom.clearInputBtn.addEventListener('click', () => {
      this.dom.textInput.value = '';
      this.updateInputStats();
      this.rebuildPipeline();
    });

    this.dom.simulateBtn.addEventListener('click', () => {
      this.rebuildPipeline();
      this.startPlayback();
      hapticsAudio.playClick(700);
    });

    this.dom.saveToCloudBtn.addEventListener('click', () => this.saveCurrentTranslationToCloud());

    // Speech STT Mic
    this.ensureSpeechVibrationNoticeElement();
    this.dom.micToggleBtn.addEventListener('click', () => {
      if (this.isListening) {
        this.stopSpeechListening();
      } else {
        this.startSpeechListening();
      }
    });

    // Playback Transport
    this.dom.btnPlayPause.addEventListener('click', () => this.togglePlayPause());
    this.dom.btnReset.addEventListener('click', () => this.resetPlayback());
    this.dom.btnStepBack.addEventListener('click', () => this.stepRelative(-1));
    this.dom.btnStepForward.addEventListener('click', () => this.stepRelative(1));
    this.dom.btnLoop.addEventListener('click', () => {
      this.isLooping = !this.isLooping;
      this.dom.btnLoop.classList.toggle('active-toggle', this.isLooping);
    });

    this.dom.progressTrack.addEventListener('click', (e) => {
      if (this.frames.length === 0) return;
      const rect = this.dom.progressTrack.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      this.jumpToIndex(Math.floor(ratio * this.frames.length));
    });

    this.dom.speedSlider.addEventListener('input', (e) => {
      this.intervalSpeedMs = parseInt(e.target.value, 10);
      const wpm = Math.round(60000 / (this.intervalSpeedMs * 5));
      this.dom.speedValLabel.textContent = `${this.intervalSpeedMs} ms (~${wpm} WPM)`;
      this.updateInputStats();
    });

    this.dom.intensitySlider.addEventListener('input', (e) => {
      this.intensityPercent = parseInt(e.target.value, 10);
      const volts = ((this.intensityPercent / 100) * 3.3).toFixed(1);
      this.dom.intensityValLabel.textContent = `${this.intensityPercent}% (${volts}V)`;
    });

    // Reverse Chord Keys
    Object.entries(this.dom.perkinsKeys).forEach(([dotStr, btn]) => {
      const dot = parseInt(dotStr, 10);
      btn.addEventListener('click', () => this.toggleChordDot(dot));
    });

    this.dom.perkinsSpaceBtn.addEventListener('click', () => this.commitReverseChar(' '));
    this.dom.btnCommitChord.addEventListener('click', () => this.commitCurrentChord());
    this.dom.btnReverseBackspace.addEventListener('click', () => {
      if (this.reverseTranscriptText.length > 0) {
        this.reverseTranscriptText = this.reverseTranscriptText.slice(0, -1);
        this.updateReverseTranscriptUI();
      }
    });
    this.dom.btnReverseClear.addEventListener('click', () => {
      this.reverseTranscriptText = '';
      this.activeChordDots.clear();
      this.updateChordUI();
      this.updateReverseTranscriptUI();
    });
    this.dom.btnSpeakReverse.addEventListener('click', () => {
      if (this.reverseTranscriptText.trim()) {
        hapticsAudio.speakText(this.reverseTranscriptText);
      }
    });

    // Perkins Physical Keyboard Listener
    window.addEventListener('keydown', (e) => {
      if (['input', 'textarea'].includes(document.activeElement.tagName.toLowerCase())) return;
      const keyMap = { 'f': 1, 'd': 2, 's': 3, 'j': 4, 'k': 5, 'l': 6 };
      const k = e.key.toLowerCase();
      if (keyMap.hasOwnProperty(k)) {
        e.preventDefault();
        this.toggleChordDot(keyMap[k]);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        this.commitCurrentChord();
      } else if (e.key === ' ' && !e.repeat) {
        e.preventDefault();
        this.commitReverseChar(' ');
      }
    });
  }

  loadFeedPresets(feedType) {
    const presets = FEED_PRESETS[feedType] || FEED_PRESETS.speech;
    this.dom.samplePresetsRow.innerHTML = '';
    presets.forEach(item => {
      const chip = document.createElement('button');
      chip.className = 'sample-chip';
      chip.textContent = item.title;
      chip.addEventListener('click', () => {
        this.dom.textInput.value = item.text;
        this.updateInputStats();
        this.rebuildPipeline();
        this.startPlayback();
      });
      this.dom.samplePresetsRow.appendChild(chip);
    });
    this.updateInputStats();
  }

  updateInputStats() {
    const text = this.dom.textInput.value;
    this.dom.charCount.textContent = text.length;
    const words = text.trim() ? text.trim().split(/\s+/).length : 0;
    this.dom.wordCount.textContent = words;
    const sec = ((text.length * this.intervalSpeedMs) / 1000).toFixed(1);
    this.dom.estDuration.textContent = `${sec}s`;
  }

  rebuildPipeline() {
    if (this.isSpeechPlayback || this.speechQueue.length > 0) {
      this.clearSpeechPlaybackState();
    }
    const text = this.dom.textInput.value || " ";
    const res = translateTextToPipelineFrames(text, {
      intensity: this.intensityPercent,
      durationMs: Math.round(this.intervalSpeedMs * this.pulseDutyRatio)
    });
    this.frames = res.frames;
    this.renderTokenStream();
    this.currentIndex = 0;
    this.renderCurrentFrame();
    this.updateScrubber();
  }

  renderTokenStream() {
    this.dom.tokenStreamBox.innerHTML = '';
    this.frames.forEach((f, i) => {
      const span = document.createElement('span');
      span.className = 'token-char';
      span.textContent = f.displayChar;
      span.addEventListener('click', () => this.jumpToIndex(i));
      this.dom.tokenStreamBox.appendChild(span);
    });
  }

  startPlayback() {
    if (this.frames.length === 0) return;
    if (this.playbackTimer) {
      clearTimeout(this.playbackTimer);
      this.playbackTimer = null;
    }
    this.isPlaying = true;
    this.dom.btnPlayPause.innerHTML = '⏸️';
    this.dom.playbackStateBadge.textContent = 'TRANSMITTING';
    this.scheduleNextFrame();
  }

  pausePlayback() {
    this.isPlaying = false;
    if (this.playbackTimer) {
      clearTimeout(this.playbackTimer);
      this.playbackTimer = null;
    }
    if (this.isSpeechPlayback) {
      this.cancelPhoneVibration();
    }
    this.dom.btnPlayPause.innerHTML = '▶️';
    this.dom.playbackStateBadge.textContent = 'PAUSED';
    this.clearActiveActuators();
  }

  togglePlayPause() {
    if (this.isPlaying) this.pausePlayback();
    else {
      if (this.currentIndex >= this.frames.length - 1) this.currentIndex = 0;
      this.startPlayback();
    }
  }

  resetPlayback() {
    this.pausePlayback();
    this.currentIndex = 0;
    this.renderCurrentFrame();
    this.updateScrubber();
  }

  stepRelative(offset) {
    this.pausePlayback();
    const newIdx = this.currentIndex + offset;
    if (newIdx >= 0 && newIdx < this.frames.length) this.jumpToIndex(newIdx);
  }

  jumpToIndex(idx) {
    this.currentIndex = Math.max(0, Math.min(idx, this.frames.length - 1));
    this.renderCurrentFrame();
    this.updateScrubber();
  }

  scheduleNextFrame() {
    if (!this.isPlaying) return;
    if (this.playbackTimer) {
      clearTimeout(this.playbackTimer);
      this.playbackTimer = null;
    }
    this.renderCurrentFrame();
    this.updateScrubber();

    this.playbackTimer = setTimeout(() => {
      this.playbackTimer = null;
      if (!this.isPlaying) return;
      if (this.currentIndex < this.frames.length - 1) {
        this.currentIndex++;
        this.scheduleNextFrame();
      } else if (this.isSpeechPlayback) {
        if (this.speechQueue.length > 0) {
          this.playNextQueuedSpeechPhrase();
        } else {
          this.pausePlayback();
          this.isSpeechPlayback = false;
          this.dom.playbackStateBadge.textContent = 'COMPLETED';
        }
      } else {
        if (this.isLooping) {
          this.currentIndex = 0;
          this.scheduleNextFrame();
        } else {
          this.pausePlayback();
          this.dom.playbackStateBadge.textContent = 'COMPLETED';
        }
      }
    }, this.intervalSpeedMs);
  }

  renderCurrentFrame() {
    if (this.frames.length === 0) return;
    const frame = this.frames[this.currentIndex];
    if (!frame) return;

    this.dom.pipelineStatusChar.textContent = frame.displayChar;
    this.dom.pipeStageChar.textContent = frame.displayChar;
    this.dom.pipeBrailleGlyph.textContent = frame.unicodeGlyph || '⠀';
    this.dom.pipeDotsArray.textContent = frame.dots.length > 0 ? `[${frame.dots.join(', ')}]` : '[None]';
    this.dom.pipeBinaryByte.textContent = frame.binaryByte;
    this.dom.pipeHexFrame.textContent = frame.esp32HexFrame;
    this.dom.streamProgressLabel.textContent = `Frame ${this.currentIndex + 1} / ${this.frames.length}`;

    const tokens = this.dom.tokenStreamBox.querySelectorAll('.token-char');
    tokens.forEach((t, i) => {
      t.classList.remove('active-char', 'past-char');
      if (i === this.currentIndex) {
        t.classList.add('active-char');
        t.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
      } else if (i < this.currentIndex) {
        t.classList.add('past-char');
      }
    });

    this.dom.activeGlyphDisplay.textContent = frame.unicodeGlyph;
    this.dom.activeDotsLabel.textContent = frame.dots.length > 0 ? `Dots: ${frame.dots.join(', ')}` : 'Resting';

    for (let d = 1; d <= 6; d++) {
      const active = frame.dots.includes(d);
      if (active) {
        this.dom.dotNodes[d].classList.add('active-actuator');
        if (this.dom.gloveNodes[d]) this.dom.gloveNodes[d].classList.add('active');
        if (this.dom.pwmBadges[d]) this.dom.pwmBadges[d].textContent = `${this.intensityPercent}%`;
        this.activeMotorPwm[d - 1] = this.intensityPercent;
      } else {
        this.dom.dotNodes[d].classList.remove('active-actuator');
        if (this.dom.gloveNodes[d]) this.dom.gloveNodes[d].classList.remove('active');
        if (this.dom.pwmBadges[d]) this.dom.pwmBadges[d].textContent = '0%';
        this.activeMotorPwm[d - 1] = 0;
      }
    }

    const dur = Math.round(this.intervalSpeedMs * this.pulseDutyRatio);
    if (frame.dots.length > 0) {
      hapticsAudio.playTactilePulse(frame.dots, dur, this.intensityPercent);
      if (this.isSpeechPlayback) {
        this.vibratePhoneForSpeechFrame(dur);
      }
      this.waveformActive = true;
      const v = ((this.intensityPercent / 100) * 3.3).toFixed(1);
      const ma = Math.round((this.intensityPercent / 100) * 45 * frame.dots.length);
      this.dom.waveformTelemetry.textContent = `${v}V · ${ma} mA`;

      const streamPwm = (this.isSpeechPlayback && frame.intensity !== this.intensityPercent)
        ? [1, 2, 3, 4, 5, 6].map(d => (frame.dots.includes(d) ? Math.round((this.intensityPercent / 100) * 255) : 0))
        : frame.pwm;

      // Broadcast frame via WebSocket
      this.sendWs({
        type: 'HAPTIC_FRAME_STREAM',
        frame: {
          char: frame.displayChar,
          dots: frame.dots,
          pwm: streamPwm,
          hex: frame.esp32HexFrame
        }
      });
    } else {
      this.waveformActive = false;
      this.dom.waveformTelemetry.textContent = '0.0V · 0 mA';
    }
  }

  // ==========================================================================
  // SPEECH RECOGNITION & QUEUED SPEECH PLAYBACK HELPERS
  // ==========================================================================
  ensureSpeechVibrationNoticeElement() {
    if (this.dom.speechVibrateNotice || !this.dom.voiceInputBanner) return;
    this.dom.voiceInputBanner.style.flexWrap = 'wrap';
    this.dom.voiceInputBanner.style.gap = '8px';
    const notice = document.createElement('div');
    notice.id = 'speechVibrateNotice';
    notice.style.flexBasis = '100%';
    notice.style.fontSize = '0.74rem';
    notice.style.color = 'var(--text-secondary)';
    notice.style.display = 'none';
    this.dom.voiceInputBanner.appendChild(notice);
    this.dom.speechVibrateNotice = notice;
  }

  updateSpeechVibrationNotice(showActiveHint = true, failureReason = null) {
    this.ensureSpeechVibrationNoticeElement();
    const notice = this.dom.speechVibrateNotice;
    if (!notice) return;

    const supported = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
    let stateKey = 'hidden';
    if (!supported || failureReason === 'unsupported') {
      stateKey = 'unsupported';
    } else if (failureReason === 'blocked') {
      stateKey = 'blocked';
    } else if (showActiveHint) {
      stateKey = 'supported';
    }

    if (this.lastSpeechVibrateNoticeState === stateKey) return;
    this.lastSpeechVibrateNoticeState = stateKey;

    if (stateKey === 'unsupported') {
      notice.style.display = 'block';
      notice.style.color = 'var(--accent-amber)';
      notice.textContent = 'Phone vibration (navigator.vibrate) is not supported in this browser. Visual & WebSocket actuators remain active.';
    } else if (stateKey === 'blocked') {
      notice.style.display = 'block';
      notice.style.color = 'var(--accent-amber)';
      notice.textContent = 'Phone vibration was blocked or unavailable on this device.';
    } else if (stateKey === 'supported') {
      notice.style.display = 'block';
      notice.style.color = 'var(--text-secondary)';
      notice.textContent = 'Phone test vibration active: single buzz per non-empty frame (does not represent individual Braille dots).';
    } else {
      notice.style.display = 'none';
    }
  }

  vibratePhoneForSpeechFrame(pulseDuration) {
    if (!this.isSpeechPlayback || pulseDuration <= 0) return;
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
      this.updateSpeechVibrationNotice(false, 'unsupported');
      return;
    }
    try {
      const accepted = navigator.vibrate(pulseDuration);
      if (accepted === false) {
        this.updateSpeechVibrationNotice(false, 'blocked');
      }
    } catch (e) {
      this.updateSpeechVibrationNotice(false, 'unsupported');
    }
  }

  cancelPhoneVibration() {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(0);
      } catch (e) {}
    }
  }

  clearSpeechPlaybackState() {
    this.speechQueue = [];
    this.speechSessionHasTranscript = false;
    this.speechHasQueuedPhrase = false;
    if (this.isPlaying) {
      this.pausePlayback();
    } else {
      this.cancelPhoneVibration();
    }
    this.isSpeechPlayback = false;
  }

  startSpeechListening() {
    this.speechErrorActive = false;
    this.speechSessionHasTranscript = false;
    this.speechHasQueuedPhrase = false;
    this.speechQueue = [];
    this.lastSpeechVibrateNoticeState = null;
    if (this.isPlaying) {
      this.pausePlayback();
    }
    this.isSpeechPlayback = false;
    this.updateSpeechVibrationNotice(true);

    this.dom.voiceStatusLabel.style.color = '';
    this.dom.voiceStatusLabel.textContent = 'Starting microphone...';

    const started = hapticsAudio.startVoiceListening(
      (result) => this.handleSpeechResult(result),
      (status, detail) => this.handleSpeechStatus(status, detail)
    );

    if (started) {
      this.isListening = true;
      this.dom.micToggleBtn.textContent = '🛑 Stop Listening';
    }
  }

  stopSpeechListening() {
    this.isListening = false;
    this.speechSessionActive = false;
    this.speechErrorActive = false;
    this.speechQueue = [];
    this.speechSessionHasTranscript = false;
    this.speechHasQueuedPhrase = false;
    hapticsAudio.stopVoiceListening();
    this.pausePlayback();
    this.isSpeechPlayback = false;
    this.cancelPhoneVibration();
    this.dom.playbackStateBadge.textContent = 'READY';
    this.dom.micToggleBtn.textContent = '🎤 Start Listening';
    this.dom.voiceStatusLabel.style.color = '';
    this.dom.voiceStatusLabel.textContent = 'Microphone Speech-to-Text Ready';
  }

  handleSpeechStatus(status, detail) {
    if (status === 'listening') {
      this.isListening = true;
      this.speechErrorActive = false;
      this.dom.micToggleBtn.textContent = '🛑 Stop Listening';
      this.dom.voiceStatusLabel.style.color = '';
      this.dom.voiceStatusLabel.textContent = 'Listening to speech... speak clearly';
      if (!this.speechSessionActive) {
        this.speechSessionActive = true;
        this.dom.textInput.value = '';
        this.updateInputStats();
      }
      return;
    }

    if (status === 'not_supported' || status === 'error') {
      this.isListening = false;
      this.speechSessionActive = false;
      this.speechErrorActive = true;
      this.dom.micToggleBtn.textContent = '🎤 Start Listening';
      this.dom.voiceStatusLabel.style.color = 'var(--accent-amber)';
      this.dom.voiceStatusLabel.textContent = detail?.message || 'Speech recognition error occurred.';
      return;
    }

    if (status === 'ended') {
      this.isListening = false;
      this.speechSessionActive = false;
      this.dom.micToggleBtn.textContent = '🎤 Start Listening';
      if (!this.speechErrorActive) {
        this.dom.voiceStatusLabel.style.color = '';
        this.dom.voiceStatusLabel.textContent = 'Microphone Speech-to-Text Ready';
      }
    }
  }

  handleSpeechResult(result) {
    if (!this.isListening || !result) return;

    if (result.final) {
      this.enqueueSpeechPhrase(result.final);
    }

    if (result.interim) {
      this.dom.voiceStatusLabel.style.color = '';
      this.dom.voiceStatusLabel.textContent = `Hearing: "${result.interim}"`;
    } else if (result.final && this.isListening) {
      this.dom.voiceStatusLabel.style.color = '';
      this.dom.voiceStatusLabel.textContent = 'Listening to speech... speak clearly';
    }
  }

  enqueueSpeechPhrase(rawText) {
    const clean = (rawText || '').trim();
    if (!clean) return;

    this.dom.textInput.value = this.speechSessionHasTranscript
      ? `${this.dom.textInput.value} ${clean}`
      : clean;
    this.speechSessionHasTranscript = true;
    this.updateInputStats();

    const queuedPhrase = this.speechHasQueuedPhrase ? ` ${clean}` : clean;
    this.speechHasQueuedPhrase = true;
    this.speechQueue.push(queuedPhrase);

    if (!this.isPlaying && !this.isSpeechPlayback) {
      this.playNextQueuedSpeechPhrase();
    }
  }

  playNextQueuedSpeechPhrase() {
    if (this.speechQueue.length === 0) {
      this.pausePlayback();
      this.isSpeechPlayback = false;
      this.dom.playbackStateBadge.textContent = 'COMPLETED';
      return;
    }

    const nextPhrase = this.speechQueue.shift();
    const res = translateTextToPipelineFrames(nextPhrase, {
      intensity: this.intensityPercent,
      durationMs: Math.round(this.intervalSpeedMs * this.pulseDutyRatio)
    });

    if (!res || !Array.isArray(res.frames) || res.frames.length === 0) {
      this.playNextQueuedSpeechPhrase();
      return;
    }

    this.isSpeechPlayback = true;
    this.frames = res.frames;
    this.renderTokenStream();
    this.currentIndex = 0;
    this.startPlayback();
  }

  clearActiveActuators() {
    for (let d = 1; d <= 6; d++) {
      this.dom.dotNodes[d].classList.remove('active-actuator');
      if (this.dom.gloveNodes[d]) this.dom.gloveNodes[d].classList.remove('active');
      if (this.dom.pwmBadges[d]) this.dom.pwmBadges[d].textContent = '0%';
      this.activeMotorPwm[d - 1] = 0;
    }
    this.waveformActive = false;
  }

  updateScrubber() {
    if (this.frames.length === 0) return;
    const pct = (this.currentIndex / (this.frames.length - 1 || 1)) * 100;
    this.dom.progressFill.style.width = `${pct}%`;
    this.dom.scrubberPos.textContent = `Char ${this.currentIndex + 1} / ${this.frames.length}`;
    const curSec = ((this.currentIndex * this.intervalSpeedMs) / 1000).toFixed(1);
    const totSec = ((this.frames.length * this.intervalSpeedMs) / 1000).toFixed(1);
    this.dom.scrubberTime.textContent = `${curSec}s / ${totSec}s`;
  }

  async saveCurrentTranslationToCloud() {
    const text = this.dom.textInput.value;
    if (!text.trim()) return;

    try {
      const brailleRes = translateTextToPipelineFrames(text);
      const payload = {
        feedType: this.currentFeed,
        inputText: text,
        durationMs: this.frames.length * this.intervalSpeedMs,
        brailleUnicode: brailleRes.fullUnicode
      };

      const res = await fetch('/api/translations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (data.success) {
        alert('Translation saved to Cloud History!');
      }
    } catch (e) {
      console.warn('Error saving to cloud', e);
    }
  }

  // Reverse Perkins Logic
  toggleChordDot(dot) {
    if (this.activeChordDots.has(dot)) {
      this.activeChordDots.delete(dot);
      this.dom.perkinsKeys[dot].classList.remove('toggled');
    } else {
      this.activeChordDots.add(dot);
      this.dom.perkinsKeys[dot].classList.add('toggled');
    }
    hapticsAudio.playClick(200 + dot * 70);
    this.updateChordUI();
  }

  updateChordUI() {
    const arr = Array.from(this.activeChordDots).sort((a, b) => a - b);
    const decoded = decodeChordToChar(arr, this.isNumberMode);
    const glyph = dotsToUnicode(arr);
    this.dom.chordGlyph.textContent = glyph || '⠀';
    this.dom.chordDecodedChar.textContent = arr.length === 0 ? '--' : decoded.char;
  }

  commitCurrentChord() {
    const arr = Array.from(this.activeChordDots).sort((a, b) => a - b);
    if (arr.length === 0) return;
    const decoded = decodeChordToChar(arr, this.isNumberMode);
    if (decoded.type === 'prefix' && decoded.char === '⠼') {
      this.isNumberMode = !this.isNumberMode;
    } else {
      this.commitReverseChar(decoded.char);
    }
    this.activeChordDots.clear();
    Object.values(this.dom.perkinsKeys).forEach(k => k.classList.remove('toggled'));
    this.updateChordUI();
    hapticsAudio.playClick(600);
  }

  commitReverseChar(c) {
    this.reverseTranscriptText += c;
    this.updateReverseTranscriptUI();

    // Broadcast chord via WebSocket
    this.sendWs({
      type: 'REVERSE_CHORD_INPUT',
      dots: Array.from(this.activeChordDots),
      decodedChar: c
    });
  }

  updateReverseTranscriptUI() {
    this.dom.reverseTranscript.textContent = this.reverseTranscriptText || 'Your typed message will appear here...';
  }

  // ==========================================================================
  // TAB 2: TRANSLATION HISTORY
  // ==========================================================================
  bindHistoryEvents() {
    this.dom.refreshHistoryBtn.addEventListener('click', () => this.loadTranslationHistory());
    this.dom.clearAllHistoryBtn.addEventListener('click', async () => {
      if (confirm('Clear all translation history records?')) {
        await fetch('/api/translations', { method: 'DELETE' });
        this.loadTranslationHistory();
      }
    });

    this.dom.historySearchInput.addEventListener('input', () => this.loadTranslationHistory());
    this.dom.historyFilterBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        this.dom.historyFilterBtns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.loadTranslationHistory();
      });
    });
  }

  async loadTranslationHistory() {
    const search = this.dom.historySearchInput.value;
    const activeBtn = document.querySelector('.history-filter-btn.active');
    const feedType = activeBtn ? activeBtn.dataset.filter : 'all';

    const url = `/api/translations?feedType=${feedType}&search=${encodeURIComponent(search)}`;
    try {
      const res = await fetch(url);
      const data = await res.json();
      this.renderHistoryTable(data.translations || []);
    } catch (e) {
      console.warn('Failed to load history', e);
    }
  }

  renderHistoryTable(items) {
    this.dom.historyTableBody.innerHTML = '';
    if (items.length === 0) {
      this.dom.historyTableBody.innerHTML = `<tr><td colspan="7" style="text-align: center; color: var(--text-muted); padding: 20px;">No translation records found.</td></tr>`;
      return;
    }

    items.forEach(item => {
      const tr = document.createElement('tr');
      const timeStr = new Date(item.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      tr.innerHTML = `
        <td style="color: var(--text-muted);">${timeStr}</td>
        <td><span class="badge">${item.feedType}</span></td>
        <td style="font-weight: 500;">${item.inputText}</td>
        <td class="braille-preview-cell">${item.brailleUnicode || '⠠⠞⠃'}</td>
        <td>${item.charCount || item.inputText.length} chars</td>
        <td>${((item.durationMs || 10000) / 1000).toFixed(1)}s</td>
        <td>
          <button class="btn-secondary btn-replay-row" title="Load & Replay on Glove">▶️ Replay</button>
        </td>
      `;

      tr.querySelector('.btn-replay-row').addEventListener('click', () => {
        // Switch to simulator tab and play
        this.dom.textInput.value = item.inputText;
        this.updateInputStats();
        this.rebuildPipeline();
        document.querySelector('.tab-btn[data-tab="simulator"]').click();
        this.startPlayback();
      });

      this.dom.historyTableBody.appendChild(tr);
    });
  }

  // ==========================================================================
  // TAB 3: DEVICE HUB & HARDWARE CALIBRATION
  // ==========================================================================
  bindDeviceHubEvents() {
    ['calM1', 'calM2', 'calM3', 'calM4', 'calM5', 'calM6'].forEach((id, idx) => {
      const slider = document.getElementById(id);
      const valLabel = document.getElementById(`calVal${id.slice(3)}`);
      if (slider && valLabel) {
        slider.addEventListener('input', () => {
          valLabel.textContent = `${slider.value}%`;
        });
      }
    });

    this.dom.saveCalibrationBtn.addEventListener('click', async () => {
      const cal = {
        M1: parseInt(document.getElementById('calM1').value, 10),
        M2: parseInt(document.getElementById('calM2').value, 10),
        M3: parseInt(document.getElementById('calM3').value, 10),
        M4: parseInt(document.getElementById('calM4').value, 10),
        M5: parseInt(document.getElementById('calM5').value, 10),
        M6: parseInt(document.getElementById('calM6').value, 10)
      };

      try {
        const res = await fetch('/api/devices/calibrate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ deviceId: 'dev_glove_001', calibration: cal })
        });
        const data = await res.json();
        if (data.success) alert('Glove calibration saved to EEPROM & Database!');
      } catch (e) {
        console.warn('Calibration error', e);
      }
    });

    this.dom.btnFirmwareUpdate.addEventListener('click', async () => {
      this.dom.btnFirmwareUpdate.textContent = '⏳ Flashing Firmware...';
      try {
        const res = await fetch('/api/devices/firmware-update', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ deviceId: 'dev_glove_001', version: 'v2.4.2-esp32' })
        });
        const data = await res.json();
        this.dom.fwVersionLabel.textContent = 'v2.4.2-esp32 (Latest)';
        this.dom.btnFirmwareUpdate.textContent = '✅ Firmware Up to Date';
      } catch (e) {
        this.dom.btnFirmwareUpdate.textContent = '⚡ Check & Install Firmware Update';
      }
    });
  }

  async loadDeviceInfo() {
    try {
      const res = await fetch('/api/devices');
      const data = await res.json();
      if (data.devices && data.devices[0]) {
        this.updateDeviceTelemetryUI(data.devices[0]);
      }
    } catch (e) {}
  }

  updateDeviceTelemetryUI(dev) {
    if (!dev) return;
    this.dom.headerDeviceName.textContent = dev.serialNumber || 'TB-GLV-2408';
    this.dom.headerBatteryVal.textContent = `${dev.batteryLevel}% (${dev.batteryVoltage || 3.92}V)`;
    if (this.dom.devBatteryMetric) this.dom.devBatteryMetric.textContent = `${dev.batteryLevel}%`;
    if (this.dom.devTempMetric) this.dom.devTempMetric.textContent = `${dev.temperatureC || 31.4}°C`;
  }

  // ==========================================================================
  // TAB 4: HAPTIC PATTERN STUDIO
  // ==========================================================================
  bindStudioEvents() {
    this.renderStudioMatrix();

    this.dom.btnPlayStudioPattern.addEventListener('click', () => {
      this.playStudioSequencer();
    });

    this.dom.btnSaveStudioPattern.addEventListener('click', async () => {
      const title = this.dom.studioPatternTitle.value || 'Custom Pattern';
      const timing = parseInt(this.dom.studioStepTiming.value, 10);

      // Convert matrix column steps to dots sequence
      const dotsSeq = [];
      for (let col = 0; col < 8; col++) {
        const stepDots = [];
        for (let row = 0; row < 6; row++) {
          if (this.studioMatrix[row][col] === 1) {
            stepDots.push(row + 1);
          }
        }
        dotsSeq.push(stepDots);
      }

      try {
        const res = await fetch('/api/presets', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title,
            intervalMs: timing,
            dotsSequence: dotsSeq,
            intensity: 100
          })
        });
        const data = await res.json();
        if (data.success) {
          alert(`Haptic preset "${title}" saved to Cloud Database!`);
          this.loadStudioPresets();
        }
      } catch (e) {
        console.warn('Error saving studio preset', e);
      }
    });
  }

  renderStudioMatrix() {
    this.dom.matrixRowsContainer.innerHTML = '';
    const motorLabels = ['M1 (Index Tip)', 'M2 (Index Mid)', 'M3 (Index Base)', 'M4 (Middle Tip)', 'M5 (Middle Mid)', 'M6 (Middle Base)'];

    for (let r = 0; r < 6; r++) {
      const rowDiv = document.createElement('div');
      rowDiv.className = 'matrix-grid';
      rowDiv.innerHTML = `<div class="matrix-row-label">${motorLabels[r].split(' ')[0]}</div>`;

      for (let c = 0; c < 8; c++) {
        const cell = document.createElement('div');
        cell.className = 'matrix-step-cell' + (this.studioMatrix[r][c] === 1 ? ' active-dot' : '');
        cell.addEventListener('click', () => {
          this.studioMatrix[r][c] = this.studioMatrix[r][c] === 1 ? 0 : 1;
          cell.classList.toggle('active-dot', this.studioMatrix[r][c] === 1);
          if (this.studioMatrix[r][c] === 1) {
            hapticsAudio.playTactilePulse([r + 1], 150, 100);
          }
        });
        rowDiv.appendChild(cell);
      }
      this.dom.matrixRowsContainer.appendChild(rowDiv);
    }
  }

  playStudioSequencer() {
    const timing = parseInt(this.dom.studioStepTiming.value, 10);
    for (let step = 0; step < 8; step++) {
      setTimeout(() => {
        const activeDots = [];
        for (let row = 0; row < 6; row++) {
          if (this.studioMatrix[row][step] === 1) activeDots.push(row + 1);
        }
        if (activeDots.length > 0) {
          hapticsAudio.playTactilePulse(activeDots, Math.round(timing * 0.75), 100);
        }
      }, step * timing);
    }
  }

  async loadStudioPresets() {
    try {
      const res = await fetch('/api/presets');
      const data = await res.json();
      this.renderStudioPresetsList(data.presets || []);
    } catch (e) {}
  }

  renderStudioPresetsList(presets) {
    this.dom.studioPresetsGrid.innerHTML = '';
    presets.forEach(p => {
      const card = document.createElement('div');
      card.className = 'preset-card';
      card.innerHTML = `
        <div>
          <div style="font-weight: 700; color: #fff; font-size: 0.95rem;">${p.title}</div>
          <div style="font-size: 0.78rem; color: var(--text-secondary); margin-top: 4px;">${p.description || 'Custom haptic sequence.'}</div>
        </div>
        <div style="display: flex; justify-content: space-between; align-items: center;">
          <span style="font-family: var(--font-mono); font-size: 0.75rem; color: var(--tactile-active);">${p.intervalMs}ms · ${p.intensity}%</span>
          <button class="btn-secondary btn-load-preset">Load into Studio</button>
        </div>
      `;

      card.querySelector('.btn-load-preset').addEventListener('click', () => {
        // Load into matrix
        if (p.dotsSequence && p.dotsSequence.length > 0) {
          this.studioMatrix = [[0,0,0,0,0,0,0,0],[0,0,0,0,0,0,0,0],[0,0,0,0,0,0,0,0],[0,0,0,0,0,0,0,0],[0,0,0,0,0,0,0,0],[0,0,0,0,0,0,0,0]];
          p.dotsSequence.slice(0, 8).forEach((dots, col) => {
            dots.forEach(d => {
              if (d >= 1 && d <= 6) this.studioMatrix[d - 1][col] = 1;
            });
          });
          this.renderStudioMatrix();
          this.dom.studioPatternTitle.value = p.title;
          this.playStudioSequencer();
        }
      });

      this.dom.studioPresetsGrid.appendChild(card);
    });
  }

  // ==========================================================================
  // TAB 5: TWO-WAY DEAFBLIND LIVE MESSENGER
  // ==========================================================================
  bindMessengerEvents() {
    this.dom.btnSendChatMessage.addEventListener('click', () => this.sendCompanionChatMessage());
    this.dom.chatTextInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this.sendCompanionChatMessage();
    });

    this.dom.btnReplayIncomingHaptic.addEventListener('click', () => {
      if (this.lastIncomingHapticText) {
        this.dom.textInput.value = this.lastIncomingHapticText;
        this.rebuildPipeline();
        this.startPlayback();
        document.querySelector('.tab-btn[data-tab="simulator"]').click();
      }
    });

    this.dom.btnSendGloveReply.addEventListener('click', () => {
      if (!this.messengerGloveText.trim()) return;
      const text = this.messengerGloveText;

      this.sendWs({
        type: 'CHAT_MESSAGE_SEND',
        sender: 'deafblind_user',
        senderName: 'Alex (Glove)',
        text: text,
        brailleChords: []
      });

      // Also speak aloud using TTS
      hapticsAudio.speakText(text);

      this.messengerGloveText = '';
      this.dom.messengerGloveReply.textContent = 'Reply sent to chat and spoken aloud!';
    });

    this.dom.btnClearGloveReply.addEventListener('click', () => {
      this.messengerGloveText = '';
      this.dom.messengerGloveReply.textContent = 'Type using Perkins keys below or on simulator...';
    });
  }

  async loadChatMessages() {
    try {
      const res = await fetch('/api/messages');
      const data = await res.json();
      this.dom.chatHistoryBox.innerHTML = '';
      (data.messages || []).forEach(m => this.appendChatBubble(m));
    } catch (e) {}
  }

  sendCompanionChatMessage() {
    const text = this.dom.chatTextInput.value.trim();
    if (!text) return;

    this.sendWs({
      type: 'CHAT_MESSAGE_SEND',
      sender: 'sighted_companion',
      senderName: 'Sarah (Caregiver)',
      text: text
    });

    this.dom.chatTextInput.value = '';
    this.dom.messengerHapticBuffer.textContent = `"${text}"`;
    this.lastIncomingHapticText = text;

    // Trigger haptic actuation on glove
    const brailleRes = translateTextToPipelineFrames(text);
    if (brailleRes.frames.length > 0) {
      brailleRes.frames.slice(0, 10).forEach((f, idx) => {
        setTimeout(() => {
          if (f.dots.length > 0) hapticsAudio.playTactilePulse(f.dots, 250, 100);
        }, idx * 300);
      });
    }
  }

  appendChatBubble(msg) {
    const bubble = document.createElement('div');
    const isSighted = msg.sender === 'sighted_companion';
    bubble.className = `chat-bubble ${isSighted ? 'sighted' : 'glove'}`;
    const timeStr = new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    bubble.innerHTML = `
      <div class="chat-sender-name">${msg.senderName || (isSighted ? 'Sighted Companion' : 'Alex (Glove)')}</div>
      <div>${msg.text}</div>
      <div class="chat-time">${timeStr}</div>
    `;

    this.dom.chatHistoryBox.appendChild(bubble);
    this.dom.chatHistoryBox.scrollTop = this.dom.chatHistoryBox.scrollHeight;
  }

  // ==========================================================================
  // TAB 6: SETTINGS
  // ==========================================================================
  bindSettingsEvents() {
    this.dom.btnSaveUserSettings.addEventListener('click', async () => {
      const updates = {
        name: this.dom.prefUserName.value,
        email: this.dom.prefUserEmail.value,
        speedWpm: parseInt(this.dom.prefSpeedWpm.value, 10),
        brailleGrade: this.dom.prefBrailleGrade.value,
        audioFeedback: this.dom.prefAudioToggle.checked
      };

      try {
        const res = await fetch('/api/user/settings', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(updates)
        });
        const data = await res.json();
        if (data.success) alert('User settings saved successfully!');
      } catch (e) {
        console.warn('Error saving settings', e);
      }
    });
  }

  async fetchInitialData() {
    try {
      const userRes = await fetch('/api/user');
      const userData = await userRes.json();
      if (userData.user) {
        this.dom.prefUserName.value = userData.user.name || 'Alex Rivera';
        this.dom.prefUserEmail.value = userData.user.email || 'alex@tactibraille.org';
      }
      this.loadDeviceInfo();
    } catch (e) {}
  }

  // ==========================================================================
  // WAVEFORM CANVAS
  // ==========================================================================
  initWaveformCanvas() {
    const canvas = this.dom.waveformCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    const render = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#04070d';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.beginPath();
      ctx.lineWidth = 2;
      ctx.strokeStyle = getComputedStyle(document.body).getPropertyValue('--tactile-active').trim() || '#00f2fe';

      const sliceWidth = canvas.width / 100;
      let x = 0;
      const baseAmp = this.waveformActive ? (this.intensityPercent / 100) * 18 : 1;

      for (let i = 0; i <= 100; i++) {
        let sample = 0;
        if (this.waveformActive) {
          this.activeMotorPwm.forEach((pwm, idx) => {
            if (pwm > 0) sample += Math.sin(this.waveformPhase * (1 + idx * 0.25) + (i * 0.2)) * (pwm / 100);
          });
          sample += (Math.random() - 0.5) * 0.15;
        } else {
          sample = (Math.random() - 0.5) * 0.05;
        }
        const y = (canvas.height / 2) + sample * (baseAmp / 2);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
        x += sliceWidth;
      }
      ctx.stroke();

      if (this.waveformActive) this.waveformPhase += 0.4;
      requestAnimationFrame(render);
    };
    requestAnimationFrame(render);
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const app = new TactiBrailleFullstackApp();
  app.init();
});
