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
  onFinalTranscript: (text: string) => void;
}) {
  const [isOnCall, setIsOnCall] = useState(false);
  const [callSeconds, setCallSeconds] = useState(0);
  const [interimText, setInterimText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const isSupported = Boolean(getSpeechRecognitionCtor());
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const activeCallRef = useRef(false);
  const scriptModeRef = useRef(opts.scriptMode);
  const onFinalRef = useRef(opts.onFinalTranscript);

  useEffect(() => {
    scriptModeRef.current = opts.scriptMode;
    onFinalRef.current = opts.onFinalTranscript;
  }, [opts.scriptMode, opts.onFinalTranscript]);

  const stopCall = useCallback(() => {
    activeCallRef.current = false;
    setIsOnCall(false);
    setInterimText('');
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors
      }
      recognitionRef.current = null;
    }
  }, []);

  const spawnRecognizer = useCallback(() => {
    const startLoop = () => {
      const Ctor = getSpeechRecognitionCtor();
      if (!Ctor) {
        setError('Speech-to-text requires Chrome, Edge, or Safari.');
        activeCallRef.current = false;
        setIsOnCall(false);
        return;
      }

      const rec = new Ctor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = scriptModeRef.current === 'telugu' ? 'te-IN' : 'en-IN';

      rec.onresult = (event) => {
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const res = event.results[i];
          const transcript = res[0]?.transcript ?? '';
          if (res.isFinal) {
            const clean = transcript.trim();
            if (clean) {
              onFinalRef.current(clean);
            }
          } else {
            interim += transcript;
          }
        }
        setInterimText(interim.trim());
      };

      rec.onerror = (evt) => {
        if (evt.error === 'not-allowed' || evt.error === 'service-not-allowed') {
          setError('Microphone access was denied for speech-to-text.');
          stopCall();
        } else if (evt.error !== 'no-speech' && evt.error !== 'aborted') {
          setError(`Voice dictation error: ${evt.error}`);
        }
      };

      // Keep continuous "call" alive across browser silence timeouts
      rec.onend = () => {
        if (activeCallRef.current) {
          window.setTimeout(() => {
            if (activeCallRef.current) {
              startLoop();
            }
          }, 120);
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
  }, [stopCall]);

  const startCall = useCallback(() => {
    setError(null);
    if (!getSpeechRecognitionCtor()) {
      setError('Speech-to-text is not supported in this browser (try Chrome or Edge).');
      return;
    }
    activeCallRef.current = true;
    setCallSeconds(0);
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
