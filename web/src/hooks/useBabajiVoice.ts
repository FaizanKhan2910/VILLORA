import { useCallback, useEffect, useRef, useState } from 'react';
import { getBabajiTtsUrl, type BabajiLanguage } from '../lib/babajiApi';

export type MicPermissionState = 'prompt' | 'granted' | 'denied' | 'unsupported';

interface UseBabajiVoiceReturn {
  isRecording: boolean;
  isSpeaking: boolean;
  micPermission: MicPermissionState;
  amplitudeRef: React.MutableRefObject<number>;
  startRecording: (onAutoStop?: (blob: Blob | null) => void) => Promise<boolean>;
  stopRecording: () => Promise<Blob | null>;
  speak: (text: string, lang: BabajiLanguage) => Promise<void>;
  stopSpeaking: () => void;
}

const SPEECH_RMS_THRESHOLD = 0.032;
const SILENCE_HANGOVER_MS = 1350;
const NO_SPEECH_TIMEOUT_MS = 7500;
const MAX_RECORDING_MS = 15000;

/**
 * Voice I/O hook for Babaji:
 * - Records microphone audio via `MediaRecorder` with automatic silence detection (VAD)
 *   so speaking and pausing automatically sends the request without a second tap.
 * - Plays backend neural/gTTS speech via `/api/demand/tts` with Web Audio `AnalyserNode`
 *   to drive real-time 3D Babaji lip-sync (`amplitudeRef`).
 * - Falls back to browser `speechSynthesis` if backend TTS is unavailable.
 */
export function useBabajiVoice(): UseBabajiVoiceReturn {
  const [isRecording, setIsRecording] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [micPermission, setMicPermission] = useState<MicPermissionState>('prompt');

  const amplitudeRef = useRef<number>(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const vadRafRef = useRef<number | null>(null);
  const vadCtxRef = useRef<AudioContext | null>(null);
  const autoStopCbRef = useRef<((blob: Blob | null) => void) | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const animFrameRef = useRef<number | null>(null);

  const cleanupVad = useCallback(() => {
    if (vadRafRef.current !== null) {
      cancelAnimationFrame(vadRafRef.current);
      vadRafRef.current = null;
    }
    if (vadCtxRef.current) {
      vadCtxRef.current.close().catch(() => {});
      vadCtxRef.current = null;
    }
  }, []);

  const stopSpeaking = useCallback(() => {
    if (animFrameRef.current !== null) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    amplitudeRef.current = 0;
    setIsSpeaking(false);
  }, []);

  const stopRecording = useCallback(async (): Promise<Blob | null> => {
    cleanupVad();
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state === 'inactive') {
      setIsRecording(false);
      return null;
    }

    return new Promise((resolve) => {
      recorder.onstop = () => {
        const mimeType = recorder.mimeType || 'audio/webm';
        const blob = chunksRef.current.length > 0 ? new Blob(chunksRef.current, { type: mimeType }) : null;
        chunksRef.current = [];
        streamRef.current?.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        mediaRecorderRef.current = null;
        setIsRecording(false);
        resolve(blob);
      };
      recorder.stop();
    });
  }, [cleanupVad]);

  const startRecording = useCallback(
    async (onAutoStop?: (blob: Blob | null) => void): Promise<boolean> => {
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices?.getUserMedia ||
        typeof MediaRecorder === 'undefined'
      ) {
        setMicPermission('unsupported');
        return false;
      }

      stopSpeaking();
      cleanupVad();
      autoStopCbRef.current = onAutoStop ?? null;

      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        streamRef.current = stream;
        setMicPermission('granted');

        const preferredMime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find((m) =>
          MediaRecorder.isTypeSupported(m)
        );
        const recorder = preferredMime ? new MediaRecorder(stream, { mimeType: preferredMime }) : new MediaRecorder(stream);
        mediaRecorderRef.current = recorder;
        chunksRef.current = [];

        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            chunksRef.current.push(ev.data);
          }
        };

        recorder.start(250);
        setIsRecording(true);

        // Automatic Voice Activity Detection (VAD): auto-stop & send after speech + pause
        const AudioCtx =
          window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx && onAutoStop) {
          try {
            const vadCtx = new AudioCtx();
            vadCtxRef.current = vadCtx;
            const source = vadCtx.createMediaStreamSource(stream);
            const analyser = vadCtx.createAnalyser();
            analyser.fftSize = 512;
            source.connect(analyser);

            const samples = new Uint8Array(analyser.fftSize);
            const startedAt = performance.now();
            let hasSpoken = false;
            let lastSpeechAt = startedAt;
            let triggered = false;

            const monitor = () => {
              if (triggered || !mediaRecorderRef.current || mediaRecorderRef.current.state === 'inactive') {
                return;
              }
              analyser.getByteTimeDomainData(samples);
              let sumSq = 0;
              for (let i = 0; i < samples.length; i += 1) {
                const norm = (samples[i] - 128) / 128;
                sumSq += norm * norm;
              }
              const rms = Math.sqrt(sumSq / samples.length);
              const now = performance.now();

              if (rms > SPEECH_RMS_THRESHOLD) {
                hasSpoken = true;
                lastSpeechAt = now;
              }

              const silentAfterSpeech = hasSpoken && now - lastSpeechAt >= SILENCE_HANGOVER_MS;
              const noSpeechTimeout = !hasSpoken && now - startedAt >= NO_SPEECH_TIMEOUT_MS;
              const maxCapReached = now - startedAt >= MAX_RECORDING_MS;

              if (silentAfterSpeech || noSpeechTimeout || maxCapReached) {
                triggered = true;
                const cb = autoStopCbRef.current;
                autoStopCbRef.current = null;
                void stopRecording().then((blob) => {
                  cb?.(hasSpoken ? blob : null);
                });
                return;
              }

              vadRafRef.current = requestAnimationFrame(monitor);
            };

            vadRafRef.current = requestAnimationFrame(monitor);
          } catch {
            // If AudioContext fails, manual tap-to-stop still works
          }
        }

        return true;
      } catch (err) {
        const name = err instanceof DOMException ? err.name : '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setMicPermission('denied');
        } else {
          setMicPermission('unsupported');
        }
        setIsRecording(false);
        return false;
      }
    },
    [cleanupVad, stopRecording, stopSpeaking]
  );

  const speakWithBrowserFallback = useCallback((text: string, lang: BabajiLanguage) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      console.warn('[BabajiVoice] Backend male TTS unavailable and browser speechSynthesis unsupported.');
      setIsSpeaking(false);
      return;
    }

    const targetLocale = lang === 'kn' ? 'kn-IN' : lang === 'hi' ? 'hi-IN' : 'en-IN';
    const langPrefix = targetLocale.split('-')[0];
    const voices = window.speechSynthesis.getVoices();

    // Only allow explicit known male voices; never silently fall back to a female/default voice
    const KNOWN_MALE_MARKERS = [
      'prabhat',
      'madhur',
      'gagan',
      'rishi',
      'hemant',
      'daniel',
      'arthur',
      'oliver',
      'aaron',
      'guy',
      'andrew',
      'brian',
      'male',
    ];
    const maleVoice = voices.find((v) => {
      const voiceLang = v.lang.toLowerCase();
      const matchesLang =
        voiceLang === targetLocale.toLowerCase() || voiceLang.startsWith(`${langPrefix}-`) || voiceLang === langPrefix;
      if (!matchesLang) return false;
      const nameLower = v.name.toLowerCase();
      return KNOWN_MALE_MARKERS.some((marker) => nameLower.includes(marker));
    });

    if (!maleVoice) {
      console.warn(
        `[BabajiVoice] No locked male fallback voice available for ${targetLocale}; refusing to switch to a female/default voice.`
      );
      amplitudeRef.current = 0;
      setIsSpeaking(false);
      return;
    }

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.voice = maleVoice;
    utterance.lang = targetLocale;
    utterance.rate = 0.88;
    utterance.pitch = 0.78;

    let pulseId: number | null = null;
    utterance.onstart = () => {
      setIsSpeaking(true);
      const start = performance.now();
      const tick = () => {
        const elapsed = (performance.now() - start) / 1000;
        amplitudeRef.current = 0.35 + Math.abs(Math.sin(elapsed * 11)) * 0.45;
        pulseId = requestAnimationFrame(tick);
      };
      tick();
    };
    const cleanup = () => {
      if (pulseId !== null) cancelAnimationFrame(pulseId);
      amplitudeRef.current = 0;
      setIsSpeaking(false);
    };
    utterance.onend = cleanup;
    utterance.onerror = cleanup;
    window.speechSynthesis.speak(utterance);
  }, []);

  const speak = useCallback(
    async (text: string, lang: BabajiLanguage): Promise<void> => {
      const trimmed = text.trim();
      if (!trimmed) return;
      stopSpeaking();

      const url = getBabajiTtsUrl(trimmed, lang);
      try {
        const audio = new Audio(url);
        audio.crossOrigin = 'anonymous';
        audioRef.current = audio;

        const AudioCtx =
          window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          if (!audioCtxRef.current) {
            audioCtxRef.current = new AudioCtx();
          }
          const ctx = audioCtxRef.current;
          if (ctx.state === 'suspended') {
            await ctx.resume().catch(() => {});
          }
          const source = ctx.createMediaElementSource(audio);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          source.connect(analyser);
          analyser.connect(ctx.destination);

          const data = new Uint8Array(analyser.frequencyBinCount);
          const updateAmplitude = () => {
            if (!audioRef.current || audioRef.current.paused) return;
            analyser.getByteFrequencyData(data);
            let sum = 0;
            for (let i = 0; i < data.length; i += 1) {
              sum += data[i];
            }
            amplitudeRef.current = Math.min(1, (sum / data.length) / 95);
            animFrameRef.current = requestAnimationFrame(updateAmplitude);
          };

          audio.onplay = () => {
            setIsSpeaking(true);
            updateAmplitude();
          };
        } else {
          audio.onplay = () => setIsSpeaking(true);
        }

        audio.onended = () => {
          if (animFrameRef.current !== null) {
            cancelAnimationFrame(animFrameRef.current);
            animFrameRef.current = null;
          }
          amplitudeRef.current = 0;
          setIsSpeaking(false);
          audioRef.current = null;
        };

        audio.onerror = () => {
          stopSpeaking();
          speakWithBrowserFallback(trimmed, lang);
        };

        await audio.play();
      } catch {
        stopSpeaking();
        speakWithBrowserFallback(trimmed, lang);
      }
    },
    [speakWithBrowserFallback, stopSpeaking]
  );

  useEffect(() => {
    return () => {
      stopSpeaking();
      cleanupVad();
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, [cleanupVad, stopSpeaking]);

  return {
    isRecording,
    isSpeaking,
    micPermission,
    amplitudeRef,
    startRecording,
    stopRecording,
    speak,
    stopSpeaking,
  };
}
