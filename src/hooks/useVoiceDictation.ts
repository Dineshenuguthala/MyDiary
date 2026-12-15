import { useCallback, useEffect, useRef, useState } from 'react';
import type { ScriptMode } from '../types/diary';

interface SpeechRecognitionAlternative {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResult {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternative;
}

interface SpeechRecognitionResultList {
  length: number;
  [index: number]: SpeechRecognitionResult;
}

interface SpeechRecognitionEvent extends Event {
  resultIndex: number;
  results: SpeechRecognitionResultList;
}

interface SpeechRecognitionErrorEvent extends Event {
  error: string;
}

interface BrowserSpeechRecognition extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

function getSpeechRecognitionCtor(): (new () => BrowserSpeechRecognition) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => BrowserSpeechRecognition;
    webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function useVoiceDictation(opts: {
  scriptMode: ScriptMode;
  onInterimTranscript?: (text: string) => void;
  onFinalTranscript: (text: string) => void;
  onCallEnded?: () => void;
}) {
  const [isOnCall, setIsOnCall] = useState(false);
  const [callSeconds, setCallSeconds] = useState(0);
  const [interimText, setInterimText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const isSupported = Boolean(getSpeechRecognitionCtor());
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const activeCallRef = useRef(false);
  const scriptModeRef = useRef(opts.scriptMode);
  const onInterimRef = useRef(opts.onInterimTranscript);
  const onFinalRef = useRef(opts.onFinalTranscript);
  const onCallEndedRef = useRef(opts.onCallEnded);
  const interimValueRef = useRef('');
  const lastFinalRef = useRef<{ text: string; at: number }>({ text: '', at: 0 });

  useEffect(() => {
    scriptModeRef.current = opts.scriptMode;
    onInterimRef.current = opts.onInterimTranscript;
    onFinalRef.current = opts.onFinalTranscript;
    onCallEndedRef.current = opts.onCallEnded;
  }, [opts.scriptMode, opts.onInterimTranscript, opts.onFinalTranscript, opts.onCallEnded]);

  const commitFinalSafely = useCallback((rawText: string) => {
    const clean = rawText.trim();
    if (!clean) return;
    const now = Date.now();
    // Guard against Android Chrome emitting duplicate consecutive final results
    if (lastFinalRef.current.text === clean && now - lastFinalRef.current.at < 1200) {
      return;
    }
    lastFinalRef.current = { text: clean, at: now };
    interimValueRef.current = '';
    setInterimText('');
    onInterimRef.current?.('');
    onFinalRef.current(clean);
  }, []);

  const flushPendingInterim = useCallback(() => {
    const pending = interimValueRef.current.trim();
    if (pending) {
      commitFinalSafely(pending);
    } else {
      interimValueRef.current = '';
      setInterimText('');
      onInterimRef.current?.('');
    }
  }, [commitFinalSafely]);

  const stopCall = useCallback(() => {
    const wasActive = activeCallRef.current;
    activeCallRef.current = false;
    setIsOnCall(false);
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors
      }
      recognitionRef.current = null;
    }
    flushPendingInterim();
    if (wasActive) {
      onCallEndedRef.current?.();
    }
  }, [flushPendingInterim]);

  const spawnRecognizer = useCallback(() => {
    const isAndroid = typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);

    const startLoop = () => {
      const Ctor = getSpeechRecognitionCtor();
      if (!Ctor) {
        setError('Voice-to-text requires Chrome, Edge, or Safari.');
        activeCallRef.current = false;
        setIsOnCall(false);
        return;
      }

      const rec = new Ctor();
      // Android Chrome often duplicates/stalls results when continuous=true; single-utterance loop is reliable
      rec.continuous = !isAndroid;
      rec.interimResults = true;
      rec.lang = scriptModeRef.current === 'telugu' ? 'te-IN' : 'en-IN';

      rec.onresult = (event) => {
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const res = event.results[i];
          const transcript = res[0]?.transcript ?? '';
          if (res.isFinal) {
            commitFinalSafely(transcript);
          } else {
            interim += transcript;
          }
        }
        const cleanInterim = interim.trim();
        interimValueRef.current = cleanInterim;
        setInterimText(cleanInterim);
        onInterimRef.current?.(cleanInterim);
      };

      rec.onerror = (evt) => {
        if (evt.error === 'not-allowed' || evt.error === 'service-not-allowed') {
          setError('Microphone permission denied. Please allow mic access in browser settings.');
          stopCall();
        } else if (evt.error === 'audio-capture') {
          setError('No microphone detected or mic is in use by another app.');
          stopCall();
        } else if (evt.error === 'network') {
          setError('Voice recognition needs an internet connection.');
        } else if (evt.error !== 'no-speech' && evt.error !== 'aborted') {
          setError(`Voice dictation error: ${evt.error}`);
        }
      };

      // Flush any uncommitted interim speech on pause/end, then respawn if call is still active
      rec.onend = () => {
        if (interimValueRef.current.trim()) {
          flushPendingInterim();
        }
        if (activeCallRef.current) {
          window.setTimeout(() => {
            if (activeCallRef.current) {
              startLoop();
            }
          }, isAndroid ? 90 : 120);
        }
      };

      recognitionRef.current = rec;
      try {
        rec.start();
      } catch {
        // Ignore already-started race
      }
    };

    startLoop();
  }, [commitFinalSafely, flushPendingInterim, stopCall]);

  const startCall = useCallback(() => {
    setError(null);
    if (!getSpeechRecognitionCtor()) {
      setError('Voice-to-text is not supported in this browser (use Chrome, Edge, or Safari).');
      return;
    }
    activeCallRef.current = true;
    setCallSeconds(0);
    interimValueRef.current = '';
    setInterimText('');
    setIsOnCall(true);
    spawnRecognizer();
  }, [spawnRecognizer]);

  const toggleCall = useCallback(() => {
    if (isOnCall) {
      stopCall();
    } else {
      startCall();
    }
  }, [isOnCall, startCall, stopCall]);

  // Call duration timer
  useEffect(() => {
    if (!isOnCall) return;
    const id = window.setInterval(() => {
      setCallSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [isOnCall]);

  // Restart recognizer if scriptMode switches between English & Telugu mid-call
  useEffect(() => {
    if (!isOnCall || !recognitionRef.current) return;
    try {
      recognitionRef.current.stop();
    } catch {
      // onend will respawn with updated scriptModeRef.current
    }
  }, [opts.scriptMode, isOnCall]);

  useEffect(() => {
    return () => {
      activeCallRef.current = false;
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore cleanup errors
      }
    };
  }, []);

  return {
    isSupported,
    isOnCall,
    callSeconds,
    interimText,
    error,
    startCall,
    stopCall,
    toggleCall,
  };
}
