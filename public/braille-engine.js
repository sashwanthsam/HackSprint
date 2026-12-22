/**
 * TactiBraille - Client Braille Translation & Reverse Engine
 */

export const BRAILLE_LETTERS = {
  'a': [1], 'b': [1, 2], 'c': [1, 4], 'd': [1, 4, 5], 'e': [1, 5],
  'f': [1, 2, 4], 'g': [1, 2, 4, 5], 'h': [1, 2, 5], 'i': [2, 4], 'j': [2, 4, 5],
  'k': [1, 3], 'l': [1, 2, 3], 'm': [1, 3, 4], 'n': [1, 3, 4, 5], 'o': [1, 3, 5],
  'p': [1, 2, 3, 4], 'q': [1, 2, 3, 4, 5], 'r': [1, 2, 3, 5], 's': [2, 3, 4],
  't': [2, 3, 4, 5], 'u': [1, 3, 6], 'v': [1, 2, 3, 6], 'w': [2, 4, 5, 6],
  'x': [1, 3, 4, 6], 'y': [1, 3, 4, 5, 6], 'z': [1, 3, 5, 6]
};

export const BRAILLE_DIGITS = {
  '1': [1], '2': [1, 2], '3': [1, 4], '4': [1, 4, 5], '5': [1, 5],
  '6': [1, 2, 4], '7': [1, 2, 4, 5], '8': [1, 2, 5], '9': [2, 4], '0': [2, 4, 5]
};

export const BRAILLE_PUNCTUATION = {
  ' ': [], '.': [2, 5, 6], ',': [2], ';': [2, 3], ':': [2, 5],
  '?': [2, 3, 6], '!': [2, 3, 5], '\'': [3], '-': [3, 6], '"': [2, 3, 6],
  '/': [3, 4], '(': [2, 3, 5, 6], ')': [2, 3, 5, 6], '@': [4], '#': [3, 4, 5, 6]
};

export const SPECIAL_PREFIXES = {
  CAPITAL: [6],
  NUMBER: [3, 4, 5, 6]
};

export function dotsToBitmask(dots) {
  let mask = 0;
  if (!Array.isArray(dots)) return mask;
  for (const d of dots) {
    if (d >= 1 && d <= 6) mask |= (1 << (d - 1));
  }
  return mask;
}

export function dotsToUnicode(dots) {
  const mask = dotsToBitmask(dots);
  return String.fromCharCode(0x2800 + mask);
}

const REVERSE_LETTER_MAP = new Map();
const REVERSE_DIGIT_MAP = new Map();
const REVERSE_PUNCT_MAP = new Map();

for (const [char, dots] of Object.entries(BRAILLE_LETTERS)) {
  REVERSE_LETTER_MAP.set(dotsToBitmask(dots), char);
}
for (const [char, dots] of Object.entries(BRAILLE_DIGITS)) {
  REVERSE_DIGIT_MAP.set(dotsToBitmask(dots), char);
}
for (const [char, dots] of Object.entries(BRAILLE_PUNCTUATION)) {
  if (char !== ' ') REVERSE_PUNCT_MAP.set(dotsToBitmask(dots), char);
}

export function decodeChordToChar(dots, isNumberMode = false) {
  const mask = dotsToBitmask(dots);
  if (mask === 0) return { char: ' ', type: 'space', description: 'Space' };
  if (mask === dotsToBitmask(SPECIAL_PREFIXES.NUMBER)) {
    return { char: '⠼', type: 'prefix', description: 'Number Mode Toggle' };
  }
  if (mask === dotsToBitmask(SPECIAL_PREFIXES.CAPITAL)) {
    return { char: '⠠', type: 'prefix', description: 'Capital Prefix' };
  }
  if (isNumberMode && REVERSE_DIGIT_MAP.has(mask)) {
    return { char: REVERSE_DIGIT_MAP.get(mask), type: 'digit', description: `Digit ${REVERSE_DIGIT_MAP.get(mask)}` };
  }
  if (REVERSE_LETTER_MAP.has(mask)) {
    return { char: REVERSE_LETTER_MAP.get(mask), type: 'letter', description: `Letter ${REVERSE_LETTER_MAP.get(mask).toUpperCase()}` };
  }
  if (REVERSE_PUNCT_MAP.has(mask)) {
    return { char: REVERSE_PUNCT_MAP.get(mask), type: 'punctuation', description: `Punctuation '${REVERSE_PUNCT_MAP.get(mask)}'` };
  }
  return { char: '?', type: 'unknown', description: 'Unmapped Chord' };
}

export function translateTextToPipelineFrames(text, options = {}) {
  const intensity = options.intensity !== undefined ? options.intensity : 100;
  const durationMs = options.durationMs !== undefined ? options.durationMs : 350;
  const frames = [];
  let inNumberMode = false;
  let fullUnicode = '';

  for (let i = 0; i < text.length; i++) {
    const rawChar = text[i];
    if (rawChar === ' ') {
      inNumberMode = false;
      frames.push(createFrame({ sourceChar: ' ', displayChar: '␣', dots: [], type: 'space', intensity, durationMs, charIndex: i, stepInfo: 'Inter-word pause' }));
      fullUnicode += '⠀';
      continue;
    }
    if (rawChar === '\n' || rawChar === '\t') {
      inNumberMode = false;
      frames.push(createFrame({ sourceChar: rawChar, displayChar: rawChar === '\n' ? '↵' : '⇥', dots: [], type: 'space', intensity, durationMs, charIndex: i, stepInfo: 'Line pause' }));
      fullUnicode += '⠀';
      continue;
    }
    if (/[0-9]/.test(rawChar)) {
      if (!inNumberMode) {
        frames.push(createFrame({ sourceChar: '#', displayChar: '⠼', dots: SPECIAL_PREFIXES.NUMBER, type: 'prefix', intensity, durationMs, charIndex: i, stepInfo: 'Number Prefix (⠼)' }));
        fullUnicode += '⠼';
        inNumberMode = true;
      }
      const dots = BRAILLE_DIGITS[rawChar] || [1];
      frames.push(createFrame({ sourceChar: rawChar, displayChar: rawChar, dots, type: 'digit', intensity, durationMs, charIndex: i, stepInfo: `Digit '${rawChar}'` }));
      fullUnicode += dotsToUnicode(dots);
      continue;
    } else {
      inNumberMode = false;
    }

    if (/[A-Z]/.test(rawChar)) {
      frames.push(createFrame({ sourceChar: 'CAP', displayChar: '⠠', dots: SPECIAL_PREFIXES.CAPITAL, type: 'prefix', intensity, durationMs, charIndex: i, stepInfo: 'Capital Indicator (⠠)' }));
      fullUnicode += '⠠';
      const lower = rawChar.toLowerCase();
      const dots = BRAILLE_LETTERS[lower] || [];
      frames.push(createFrame({ sourceChar: rawChar, displayChar: rawChar, dots, type: 'letter', intensity, durationMs, charIndex: i, stepInfo: `Letter '${rawChar}'` }));
      fullUnicode += dotsToUnicode(dots);
      continue;
    }

    if (/[a-z]/.test(rawChar)) {
      const dots = BRAILLE_LETTERS[rawChar] || [];
      frames.push(createFrame({ sourceChar: rawChar, displayChar: rawChar, dots, type: 'letter', intensity, durationMs, charIndex: i, stepInfo: `Letter '${rawChar}'` }));
      fullUnicode += dotsToUnicode(dots);
      continue;
    }

    if (BRAILLE_PUNCTUATION.hasOwnProperty(rawChar)) {
      const dots = BRAILLE_PUNCTUATION[rawChar];
      frames.push(createFrame({ sourceChar: rawChar, displayChar: rawChar, dots, type: 'punctuation', intensity, durationMs, charIndex: i, stepInfo: `Punctuation '${rawChar}'` }));
      fullUnicode += dotsToUnicode(dots);
      continue;
    }

    frames.push(createFrame({ sourceChar: rawChar, displayChar: rawChar, dots: [1, 2, 3, 4, 5, 6], type: 'unknown', intensity, durationMs, charIndex: i, stepInfo: `Special symbol '${rawChar}'` }));
    fullUnicode += '⠿';
  }

  return { frames, fullUnicode };
}

function createFrame({ sourceChar, displayChar, dots, type, intensity, durationMs, charIndex, stepInfo }) {
  const bitmask = dotsToBitmask(dots);
  const unicodeGlyph = dotsToUnicode(dots);
  const pwmScale = Math.round((intensity / 100) * 255);
  const pwm = [
    dots.includes(1) ? pwmScale : 0,
    dots.includes(2) ? pwmScale : 0,
    dots.includes(3) ? pwmScale : 0,
    dots.includes(4) ? pwmScale : 0,
    dots.includes(5) ? pwmScale : 0,
    dots.includes(6) ? pwmScale : 0
  ];
  const hexMask = '0x' + bitmask.toString(16).toUpperCase().padStart(2, '0');
  const binaryByte = '0b' + bitmask.toString(2).padStart(6, '0');
  const crcVal = (bitmask ^ 0xA5 ^ (durationMs & 0xFF)).toString(16).toUpperCase().padStart(2, '0');
  const esp32HexFrame = `[0xAA 0x01 ${hexMask} 0x${Math.min(255, durationMs).toString(16).padStart(2, '0').toUpperCase()} 0x${crcVal}]`;
  const esp32JsonCommand = {
    cmd: "TACTILE_ACTUATE", cell: 1, char: displayChar, dots: dots, mask: hexMask, binary: binaryByte, pwm: pwm, duration_ms: durationMs, crc: `0x${crcVal}`
  };

  return {
    sourceChar, displayChar, dots, bitmask, binaryByte, unicodeGlyph, type, intensity, durationMs, charIndex, stepInfo, pwm, esp32HexFrame, esp32JsonCommand: JSON.stringify(esp32JsonCommand)
  };
}
