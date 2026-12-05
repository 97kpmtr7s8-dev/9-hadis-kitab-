export type SpeechPlaybackStatus = 'idle' | 'speaking' | 'paused';

interface SpeechSnapshot {
  ownerId: string | null;
  status: SpeechPlaybackStatus;
  error: string | null;
}

type SpeechListener = (snapshot: SpeechSnapshot) => void;

let currentOwnerId: string | null = null;
let currentStatus: SpeechPlaybackStatus = 'idle';
let currentError: string | null = null;
let activeUtterance: SpeechSynthesisUtterance | null = null;
const listeners = new Set<SpeechListener>();

function emitSnapshot(): void {
  const snap: SpeechSnapshot = {
    ownerId: currentOwnerId,
    status: currentStatus,
    error: currentError,
  };
  listeners.forEach((fn) => fn(snap));
}

export function isWebSpeechSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined'
  );
}

/**
 * Expands Turkish Islamic honorific abbreviations into natural spoken prose
 * for clear Web Speech API recitation.
 */
export function prepareTurkishHadithSpeechText(raw: string): string {
  return raw
    .replace(/\(s\.a\.v\.?\)/gi, 'sallallahu aleyhi ve sellem')
    .replace(/\bs\.a\.v\.?\b/gi, 'sallallahu aleyhi ve sellem')
    .replace(/\(a\.s\.?\)/gi, 'aleyhisselam')
    .replace(/\(c\.c\.?\)/gi, 'celle celalühü')
    .replace(/\(r\.anhâ\)/gi, 'radıyallahu anha')
    .replace(/\(r\.anhümâ\)/gi, 'radıyallahu anhüma')
    .replace(/\(r\.anhüm\)/gi, 'radıyallahu anhüm')
    .replace(/\(r\.a\.?\)/gi, 'radıyallahu anh')
    .replace(/\br\.a\.?\b/gi, 'radıyallahu anh')
    .replace(/\s+/g, ' ')
    .trim();
}

function pickTurkishVoice(): SpeechSynthesisVoice | undefined {
  if (!isWebSpeechSupported()) return undefined;
  const voices = window.speechSynthesis.getVoices();
  return (
    voices.find((v) => v.lang.toLowerCase() === 'tr-tr') ??
    voices.find((v) => v.lang.toLowerCase().startsWith('tr'))
  );
}

export function subscribeSpeechCoordinator(listener: SpeechListener): () => void {
  listeners.add(listener);
  listener({
    ownerId: currentOwnerId,
    status: currentStatus,
    error: currentError,
  });
  return () => {
    listeners.delete(listener);
  };
}

export function speakTurkishHadith(ownerId: string, rawTextTr: string): void {
  if (!isWebSpeechSupported()) {
    currentOwnerId = ownerId;
    currentStatus = 'idle';
    currentError = 'Tarayıcınız sesli okuma (Web Speech API) özelliğini desteklemiyor.';
    emitSnapshot();
    return;
  }

  const spokenText = prepareTurkishHadithSpeechText(rawTextTr);
  if (!spokenText) return;

  // Resume if the same card is currently paused
  if (currentOwnerId === ownerId && currentStatus === 'paused') {
    window.speechSynthesis.resume();
    currentStatus = 'speaking';
    currentError = null;
    emitSnapshot();
    return;
  }

  // Cancel any existing utterance from this or another card
  activeUtterance = null;
  window.speechSynthesis.cancel();

  const utterance = new SpeechSynthesisUtterance(spokenText);
  utterance.lang = 'tr-TR';
  utterance.rate = 0.96;

  const turkishVoice = pickTurkishVoice();
  if (turkishVoice) {
    utterance.voice = turkishVoice;
  }

  activeUtterance = utterance;
  currentOwnerId = ownerId;
  currentStatus = 'speaking';
  currentError = null;
  emitSnapshot();

  utterance.onstart = () => {
    if (activeUtterance !== utterance) return;
    currentStatus = 'speaking';
    emitSnapshot();
  };

  utterance.onpause = () => {
    if (activeUtterance !== utterance) return;
    currentStatus = 'paused';
    emitSnapshot();
  };

  utterance.onresume = () => {
    if (activeUtterance !== utterance) return;
    currentStatus = 'speaking';
    emitSnapshot();
  };

  utterance.onend = () => {
    if (activeUtterance !== utterance) return;
    activeUtterance = null;
    currentOwnerId = null;
    currentStatus = 'idle';
    currentError = null;
    emitSnapshot();
  };

  utterance.onerror = (event) => {
    if (activeUtterance !== utterance) return;
    activeUtterance = null;
    const isCancel = event.error === 'canceled' || event.error === 'interrupted';
    currentStatus = 'idle';
    currentError = isCancel
      ? null
      : 'Sesli okuma başlatılamadı. Tarayıcı ses ayarlarını kontrol edin.';
    if (isCancel) {
      currentOwnerId = null;
    }
    emitSnapshot();
  };

  window.speechSynthesis.speak(utterance);
}

export function pauseTurkishHadith(ownerId: string): void {
  if (!isWebSpeechSupported()) return;
  if (currentOwnerId !== ownerId || currentStatus !== 'speaking') return;
  window.speechSynthesis.pause();
  currentStatus = 'paused';
  emitSnapshot();
}

export function stopTurkishHadith(ownerId?: string): void {
  if (ownerId && currentOwnerId !== ownerId) return;
  activeUtterance = null;
  if (isWebSpeechSupported()) {
    window.speechSynthesis.cancel();
  }
  currentOwnerId = null;
  currentStatus = 'idle';
  currentError = null;
  emitSnapshot();
}
