/**
 * TactiBraille - Client Audio Haptic Synthesizer & Speech Module
 */

const DEFAULT_SPEECH_LANG = 'en-IN';
const SPEECH_RESTART_DELAY_MS = 250;

const FATAL_SPEECH_ERROR_MESSAGES = {
  'not-allowed': 'Microphone permission denied. Allow microphone access in browser settings and try again.',
  'service-not-allowed': 'Speech recognition service is not allowed here (requires HTTPS or localhost).',
  'audio-capture': 'No microphone detected or audio capture failed. Check your microphone connection.',
  'network': 'Speech recognition network error. Check your internet connection and try again.',
  'language-not-supported': `Speech language (${DEFAULT_SPEECH_LANG}) is not supported by this browser.`
};

class TactileAudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.isMuted = false;
    this.isSpeechSilenced = false;
    this.speechSynth = typeof window !== 'undefined' ? window.speechSynthesis : null;
    this.recognition = null;
    this.wantsListening = false;
    this.isSessionActive = false;
    this.restartTimer = null;
    this.speechCallbacks = null;
    this.finalizedResultIndices = new Set();
    this.initSpeechRecognition();
  }

  isAudioSilenced() {
    return this.isMuted || this.isSpeechSilenced;
  }

  updateMasterGain() {
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(this.isAudioSilenced() ? 0 : 0.2, this.ctx.currentTime);
    }
  }

  initAudioContext() {
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.setValueAtTime(this.isAudioSilenced() ? 0 : 0.2, this.ctx.currentTime);
        this.masterGain.connect(this.ctx.destination);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  setMute(mute) {
    this.isMuted = mute;
    this.updateMasterGain();
  }

  setSpeechSilenced(silenced) {
    this.isSpeechSilenced = Boolean(silenced);
    this.updateMasterGain();
  }

  playTactilePulse(activeDots, durationMs = 300, intensity = 100) {
    if (this.isAudioSilenced() || !activeDots || activeDots.length === 0) return;
    this.initAudioContext();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const durSec = Math.max(0.05, durationMs / 1000);
    const volume = (intensity / 100) * 0.25;

    const dotFreqs = { 1: 170, 2: 185, 3: 200, 4: 215, 5: 230, 6: 245 };
    const dotPans = { 1: -0.6, 2: -0.5, 3: -0.4, 4: 0.6, 5: 0.5, 6: 0.4 };

    activeDots.forEach(dot => {
      const freq = dotFreqs[dot] || 200;
      const panVal = dotPans[dot] || 0;

      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.linearRampToValueAtTime(freq + 4, now + durSec * 0.5);
      osc.frequency.linearRampToValueAtTime(freq, now + durSec);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(450, now);

      let pannerNode;
      if (this.ctx.createStereoPanner) {
        pannerNode = this.ctx.createStereoPanner();
        pannerNode.pan.setValueAtTime(panVal, now);
      }

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(volume / Math.sqrt(activeDots.length), now + 0.02);
      gain.gain.setValueAtTime(volume / Math.sqrt(activeDots.length), now + durSec - 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + durSec);

      if (pannerNode) {
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(pannerNode);
        pannerNode.connect(this.masterGain);
      } else {
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.masterGain);
      }

      osc.start(now);
      osc.stop(now + durSec + 0.05);
    });
  }

  playClick(pitch = 600) {
    if (this.isAudioSilenced()) return;
    this.initAudioContext();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(pitch, now);
    osc.frequency.exponentialRampToValueAtTime(150, now + 0.04);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  speakText(text, onEndCallback = null) {
    if (!this.speechSynth || !text.trim()) return false;
    this.speechSynth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1.0;
    utterance.pitch = 1.0;
    utterance.lang = 'en-US';
    if (onEndCallback) {
      utterance.onend = onEndCallback;
      utterance.onerror = onEndCallback;
    }
    this.speechSynth.speak(utterance);
    return true;
  }

  initSpeechRecognition() {
    if (typeof window === 'undefined') return;
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      this.recognition = null;
      return;
    }
    this.recognition = new SpeechRecognition();
    this.recognition.continuous = true;
    this.recognition.interimResults = true;
    this.recognition.lang = DEFAULT_SPEECH_LANG;
    this.bindSpeechRecognitionEvents();
  }

  getSpeechErrorMessage(errorCode) {
    if (FATAL_SPEECH_ERROR_MESSAGES[errorCode]) {
      return FATAL_SPEECH_ERROR_MESSAGES[errorCode];
    }
    if (errorCode === 'not-supported') {
      return 'Speech recognition is not supported in this browser. Try Chrome or Edge.';
    }
    if (errorCode === 'aborted') {
      return 'Speech recognition was interrupted. Press Start Listening to try again.';
    }
    return `Speech recognition error (${errorCode}). Please try again.`;
  }

  appendSpeechPiece(existing, piece) {
    const trimmedPiece = (piece || '').trim();
    if (!trimmedPiece) return existing;
    return existing ? `${existing} ${trimmedPiece}` : trimmedPiece;
  }

  clearSpeechRestartTimer() {
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
  }

  scheduleSpeechRestart() {
    this.clearSpeechRestartTimer();
    if (!this.wantsListening || !this.recognition) return;
    this.restartTimer = setTimeout(() => {
      this.restartTimer = null;
      if (!this.wantsListening || this.isSessionActive) return;
      this.startRecognitionSession();
    }, SPEECH_RESTART_DELAY_MS);
  }

  bindSpeechRecognitionEvents() {
    if (!this.recognition) return;

    this.recognition.onstart = () => {
      this.isSessionActive = true;
      this.finalizedResultIndices.clear();
      if (!this.wantsListening) {
        try { this.recognition.stop(); } catch (e) {}
        return;
      }
      this.setSpeechSilenced(true);
      if (this.speechCallbacks?.onStatusChange) {
        this.speechCallbacks.onStatusChange('listening');
      }
    };

    this.recognition.onresult = (event) => {
      if (!this.wantsListening) return;
      let finalTranscript = '';
      let interimTranscript = '';
      const resultIndex = Math.max(0, event.resultIndex || 0);

      for (let i = 0; i < event.results.length; ++i) {
        const result = event.results[i];
        if (!result || !result[0]) continue;
        const piece = result[0].transcript || '';

        if (result.isFinal) {
          if (this.finalizedResultIndices.has(i)) continue;
          this.finalizedResultIndices.add(i);
          finalTranscript = this.appendSpeechPiece(finalTranscript, piece);
        } else if (i >= resultIndex && !this.finalizedResultIndices.has(i)) {
          interimTranscript = this.appendSpeechPiece(interimTranscript, piece);
        }
      }

      if (this.speechCallbacks?.onResult && (finalTranscript || interimTranscript)) {
        this.speechCallbacks.onResult({
          final: finalTranscript,
          interim: interimTranscript
        });
      }
    };

    this.recognition.onerror = (event) => {
      const errorCode = event?.error || 'unknown';

      if (errorCode === 'no-speech') {
        // Recover silently; onend will restart while wantsListening remains true.
        return;
      }

      if (errorCode === 'aborted' && !this.wantsListening) {
        return;
      }

      const message = this.getSpeechErrorMessage(errorCode);
      this.wantsListening = false;
      this.clearSpeechRestartTimer();
      this.setSpeechSilenced(false);

      if (this.speechCallbacks?.onStatusChange) {
        this.speechCallbacks.onStatusChange('error', { code: errorCode, message });
      }
    };

    this.recognition.onend = () => {
      this.isSessionActive = false;
      if (this.wantsListening) {
        this.scheduleSpeechRestart();
        return;
      }
      this.setSpeechSilenced(false);
      if (this.speechCallbacks?.onStatusChange) {
        this.speechCallbacks.onStatusChange('ended');
      }
    };
  }

  startRecognitionSession() {
    if (!this.recognition || !this.wantsListening || this.isSessionActive) {
      return false;
    }
    this.finalizedResultIndices.clear();
    this.isSessionActive = true;
    try {
      this.recognition.start();
      return true;
    } catch (e) {
      this.isSessionActive = false;
      this.wantsListening = false;
      this.clearSpeechRestartTimer();
      this.setSpeechSilenced(false);
      if (this.speechCallbacks?.onStatusChange) {
        this.speechCallbacks.onStatusChange('error', {
          code: e?.name || 'start-failed',
          message: 'Could not start speech recognition. Please check microphone permissions and try again.'
        });
      }
      return false;
    }
  }

  startVoiceListening(onResult, onStatusChange) {
    if (!this.recognition) {
      if (onStatusChange) {
        onStatusChange('not_supported', {
          code: 'not-supported',
          message: this.getSpeechErrorMessage('not-supported')
        });
      }
      return false;
    }

    if (this.wantsListening && (this.isSessionActive || this.restartTimer)) {
      return true;
    }

    this.speechCallbacks = { onResult, onStatusChange };
    this.wantsListening = true;
    this.clearSpeechRestartTimer();
    this.setSpeechSilenced(true);

    if (this.isSessionActive) {
      return true;
    }

    return this.startRecognitionSession();
  }

  stopVoiceListening() {
    this.wantsListening = false;
    this.clearSpeechRestartTimer();
    this.setSpeechSilenced(false);
    if (this.recognition && this.isSessionActive) {
      try {
        this.recognition.stop();
      } catch (e) {}
    }
  }
}

export const hapticsAudio = new TactileAudioEngine();
