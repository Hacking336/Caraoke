"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Artwork } from "./Artwork";
import { Icon } from "./Icon";
import { Badge, ConfirmDialog, Spinner } from "./ui";
import { api, errorMessage } from "@/lib/client";
import { useToast } from "./Toast";
import { formatClock } from "@/lib/time";
import type { LyricsLine, PlayerData } from "@/lib/player-types";

type MicChain = {
  stream: MediaStream;
  ctx: AudioContext;
  source: MediaStreamAudioSourceNode;
  gain: GainNode;
  analyser: AnalyserNode;
  reverbWet: GainNode;
  echoWet: GainNode;
  delay: DelayNode;
  feedback: GainNode;
  raf: number;
  data: Uint8Array;
};

function makeImpulse(ctx: AudioContext, duration: number, decay: number): AudioBuffer {
  const rate = ctx.sampleRate;
  const length = Math.floor(rate * duration);
  const impulse = ctx.createBuffer(2, length, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
    }
  }
  return impulse;
}

export function KaraokePlayer({
  data,
  onState,
  onRefresh,
  variant = "full",
  className = "",
}: {
  data: PlayerData | null;
  onState?: (state: PlayerData) => void;
  onRefresh?: () => void;
  variant?: "full" | "home";
  className?: string;
}) {
  const compact = variant === "home";
  const { toast } = useToast();

  const cur = data?.current ?? null;
  const song = cur?.song ?? null;
  const lyricsLines: LyricsLine[] = useMemo(() => {
    const lines = cur?.lyrics?.timing?.lines;
    return Array.isArray(lines) ? lines : [];
  }, [cur?.lyrics]);
  const hasAudio = Boolean(song && song.audio_status !== "unavailable" && song.audio_url);
  const guideAvailable = Boolean(song?.guide_audio_url);
  const canSkip = data?.prefs ? data.prefs.allow_customer_skip : true;

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.9);
  const [audioMuted, setAudioMuted] = useState(false);
  const [variantAudio, setVariantAudio] = useState<"instrumental" | "guide">("instrumental");
  const [keyShift, setKeyShift] = useState(0);
  const [tempo, setTempo] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [confirmSkip, setConfirmSkip] = useState(false);
  const [skipping, setSkipping] = useState(false);
  const [showMore, setShowMore] = useState(false);

  const [micBusy, setMicBusy] = useState(false);
  const [micOn, setMicOn] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [micEffect, setMicEffect] = useState<"none" | "reverb" | "echo">("none");
  const [micError, setMicError] = useState<string | null>(null);

  const audioRef = useRef<HTMLVideoElement | null>(null);
  const shellRef = useRef<HTMLDivElement | null>(null);
  const lyricsScrollRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef<(HTMLDivElement | null)[]>([]);
  const meterRef = useRef<HTMLDivElement | null>(null);

  const dataRef = useRef<PlayerData | null>(data);
  dataRef.current = data;
  const playbackWanted = useRef(false);
  const startedRef = useRef(false);
  const pendingSeek = useRef<number | null>(null);
  const shouldAutoplay = useRef(false);
  const suppressPause = useRef(false);
  const completedRef = useRef(false);
  const lastQueueId = useRef<number | null>(null);
  const serverClock = useRef<{ position: number; state: string; at: number }>({ position: 0, state: "stopped", at: Date.now() });
  const variantRef = useRef<"instrumental" | "guide">("instrumental");
  const keyRef = useRef(0);
  const tempoRef = useRef(1);
  const micRef = useRef<MicChain | null>(null);

  const activeVariant: "instrumental" | "guide" = variantAudio === "guide" && guideAvailable ? "guide" : "instrumental";
  const activeAudioUrl = activeVariant === "guide" && guideAvailable ? song?.guide_audio_url : song?.audio_url;
  const isVideoSong = /\.mp4(\?|$)/i.test(activeAudioUrl ?? "") || /drive\.google\.com/.test(activeAudioUrl ?? "");

  const applyRate = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const rate = Math.min(2, Math.max(0.5, tempoRef.current * (keyRef.current !== 0 ? Math.pow(2, keyRef.current / 12) : 1)));
    try {
      audio.playbackRate = rate;
      const a = audio as HTMLVideoElement & { preservesPitch?: boolean; webkitPreservesPitch?: boolean };
      a.preservesPitch = keyRef.current === 0;
      a.webkitPreservesPitch = keyRef.current === 0;
    } catch {
      /* ignore */
    }
  }, []);

  // Keep audio element volume in sync
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = volume;
    audio.muted = audioMuted;
  }, [volume, audioMuted]);

  // Key and tempo changes
  useEffect(() => {
    keyRef.current = keyShift;
    tempoRef.current = tempo;
    applyRate();
  }, [keyShift, tempo, applyRate]);

  // Load a new song whenever the server says a different song is playing
  useEffect(() => {
    const audio = audioRef.current;
    const id = cur?.queueId ?? null;
    if (id === lastQueueId.current) return;
    lastQueueId.current = id;
    completedRef.current = false;
    startedRef.current = false;
    setConfirmSkip(false);
    setAudioError(null);
    if (!audio) return;

    if (!id || !cur || !song) {
      suppressPause.current = false;
      playbackWanted.current = false;
      audio.pause();
      audio.removeAttribute("src");
      try {
        audio.load();
      } catch {
        /* ignore */
      }
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(0);
      setVariantAudio("instrumental");
      variantRef.current = "instrumental";
      return;
    }

    const keepGuide = variantRef.current === "guide" && Boolean(song.guide_audio_url);
    const nextVariant: "instrumental" | "guide" = keepGuide ? "guide" : "instrumental";
    variantRef.current = nextVariant;
    setVariantAudio(nextVariant);

    const dur = song.duration_seconds || 0;
    const url = nextVariant === "guide" ? song.guide_audio_url : song.audio_url;
    const pb = cur.playback;
    serverClock.current = { position: pb.position, state: pb.state, at: Date.now() };
    setDuration(dur);
    setCurrentTime(0);

    if (song.audio_status !== "unavailable" && url) {
      const startPos = pb.position > 0.5 && pb.position < dur - 1.5 ? pb.position : 0;
      pendingSeek.current = startPos;
      setCurrentTime(startPos);
      shouldAutoplay.current = playbackWanted.current;
      suppressPause.current = true;
      try {
        audio.src = url;
        audio.load();
      } catch {
        suppressPause.current = false;
      }
    } else {
      suppressPause.current = false;
      shouldAutoplay.current = false;
      audio.pause();
      audio.removeAttribute("src");
      try {
        audio.load();
      } catch {
        /* ignore */
      }
      setIsPlaying(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cur?.queueId]);

  // Track the latest server position while the customer has not started local playback
  useEffect(() => {
    if (!cur || startedRef.current) return;
    serverClock.current = { position: cur.playback.position, state: cur.playback.state, at: Date.now() };
  }, [cur?.playback.position, cur?.playback.state, cur?.queueId, cur]);

  const sendBeat = useCallback((state?: "playing" | "paused") => {
    const audio = audioRef.current;
    const current = dataRef.current?.current;
    if (!audio || !current || !current.song.audio_url || current.song.audio_status === "unavailable") return;
    const s = state ?? (audio.paused ? "paused" : "playing");
    api("/api/me/player/state", {
      method: "POST",
      body: { queueId: current.queueId, position: audio.currentTime || 0, state: s },
    }).catch(() => {});
  }, []);

  // Heartbeat so the admin dashboard sees the live position
  useEffect(() => {
    if (!cur || !hasAudio) return;
    const timer = setInterval(() => {
      const audio = audioRef.current;
      if (audio && !audio.paused && !suppressPause.current) sendBeat("playing");
    }, 2000);
    return () => clearInterval(timer);
  }, [cur?.queueId, hasAudio, sendBeat]);

  const applyServerState = useCallback(
    (res: { state?: PlayerData; prefs?: PlayerData["prefs"]; message?: string }) => {
      if (res.state) {
        onState?.({ ...res.state, prefs: res.prefs ?? res.state.prefs ?? dataRef.current?.prefs });
      }
    },
    [onState]
  );

  const handleEnded = useCallback(async () => {
    const current = dataRef.current?.current;
    if (!current || completedRef.current) return;
    completedRef.current = true;
    playbackWanted.current = true; // continue to the next song in the queue
    suppressPause.current = true;
    try {
      const res = await api<{ ok: boolean; message?: string; state?: PlayerData; prefs?: PlayerData["prefs"] }>("/api/me/player/complete", {
        method: "POST",
        body: { queueId: current.queueId, playedSeconds: current.song.duration_seconds },
      });
      applyServerState(res);
      if (res.message) toast(res.message, "success");
    } catch (err) {
      toast(errorMessage(err), "error");
      suppressPause.current = false;
    } finally {
      onRefresh?.();
    }
  }, [applyServerState, onRefresh, toast]);

  const handleLoadedMetadata = () => {
    const audio = audioRef.current;
    if (!audio) return;
    const d = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : song?.duration_seconds ?? 0;
    setDuration(d);
    if (pendingSeek.current != null) {
      const target = Math.min(Math.max(0, pendingSeek.current), Math.max(0, d - 0.3));
      try {
        audio.currentTime = target;
      } catch {
        /* ignore */
      }
      pendingSeek.current = null;
      setCurrentTime(target);
    }
    suppressPause.current = false;
    applyRate();
    if (shouldAutoplay.current) {
      shouldAutoplay.current = false;
      audio.play().catch(() => {
        /* browser blocked autoplay: the customer can press Play */
      });
    }
  };

  const togglePlay = async () => {
    const audio = audioRef.current;
    const current = dataRef.current?.current;
    if (!audio || !current || !hasAudio) return;
    setAudioError(null);
    if (audio.paused) {
      if (!startedRef.current && current.playback.state === "playing") {
        const expected = serverClock.current.position + Math.max(0, (Date.now() - serverClock.current.at) / 1000);
        const maxDur = duration || current.song.duration_seconds;
        if (expected > 0.5 && expected < maxDur - 1.5) {
          try {
            audio.currentTime = expected;
            setCurrentTime(expected);
          } catch {
            /* ignore */
          }
        }
      }
      startedRef.current = true;
      try {
        await audio.play();
      } catch {
        startedRef.current = false;
        setAudioError("Playback could not start. Tap Play again, or check that the audio file is available.");
      }
    } else {
      audio.pause();
    }
  };

  const onSeek = (value: number) => {
    const audio = audioRef.current;
    if (!audio || !hasAudio) return;
    startedRef.current = true;
    try {
      audio.currentTime = value;
    } catch {
      /* ignore */
    }
    setCurrentTime(value);
    sendBeat(audio.paused ? "paused" : "playing");
  };

  const restartSong = () => {
    const audio = audioRef.current;
    if (!audio || !hasAudio) return;
    startedRef.current = true;
    try {
      audio.currentTime = 0;
    } catch {
      /* ignore */
    }
    setCurrentTime(0);
    sendBeat(audio.paused ? "paused" : "playing");
  };

  const switchVariant = (next: "instrumental" | "guide") => {
    const audio = audioRef.current;
    if (!song || next === variantAudio) return;
    if (next === "guide" && !song.guide_audio_url) return;
    const url = next === "guide" ? song.guide_audio_url : song.audio_url;
    variantRef.current = next;
    setVariantAudio(next);
    if (!audio || !url) return;
    const wasPlaying = !audio.paused && !audio.ended;
    startedRef.current = true;
    pendingSeek.current = audio.currentTime || 0;
    shouldAutoplay.current = wasPlaying;
    suppressPause.current = true;
    try {
      audio.src = url;
      audio.load();
    } catch {
      suppressPause.current = false;
    }
  };

  const doSkip = async () => {
    const current = dataRef.current?.current;
    if (!current) return;
    setSkipping(true);
    try {
      const res = await api<{ ok: boolean; message?: string; state?: PlayerData; prefs?: PlayerData["prefs"] }>("/api/me/player/skip", {
        method: "POST",
        body: { queueId: current.queueId },
      });
      applyServerState(res);
      if (res.message) toast(res.message, "success");
      setConfirmSkip(false);
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setSkipping(false);
      onRefresh?.();
    }
  };

  // ---------------- Microphone ----------------
  const stopMicLoop = () => {
    const chain = micRef.current;
    if (!chain) return;
    cancelAnimationFrame(chain.raf);
    try {
      chain.stream.getTracks().forEach((t) => t.stop());
      chain.source.disconnect();
      chain.ctx.close();
    } catch {
      /* ignore */
    }
    micRef.current = null;
    if (meterRef.current) meterRef.current.style.transform = "scaleX(0.02)";
  };

  const disableMic = () => {
    stopMicLoop();
    setMicOn(false);
    setMicMuted(false);
    setMicEffect("none");
  };

  const enableMic = async () => {
    setMicError(null);
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setMicError("Microphone access is not supported in this browser. You can still sing along without the mic.");
      return;
    }
    setMicBusy(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false } });
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) {
        stream.getTracks().forEach((t) => t.stop());
        throw new Error("AudioContextUnavailable");
      }
      const ctx = new Ctor();
      await ctx.resume().catch(() => {});
      const source = ctx.createMediaStreamSource(stream);
      const gain = ctx.createGain();
      gain.gain.value = 1;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.7;
      const convolver = ctx.createConvolver();
      convolver.buffer = makeImpulse(ctx, 1.6, 2.2);
      const reverbWet = ctx.createGain();
      reverbWet.gain.value = 0;
      const delay = ctx.createDelay(1);
      delay.delayTime.value = 0.27;
      const feedback = ctx.createGain();
      feedback.gain.value = 0.3;
      const echoWet = ctx.createGain();
      echoWet.gain.value = 0;

      source.connect(gain);
      gain.connect(analyser); // dry monitor for the level meter
      gain.connect(convolver);
      convolver.connect(reverbWet);
      reverbWet.connect(analyser);
      gain.connect(delay);
      delay.connect(feedback);
      feedback.connect(delay);
      delay.connect(echoWet);
      echoWet.connect(analyser);

      const chain: MicChain = { stream, ctx, source, gain, analyser, reverbWet, echoWet, delay, feedback, raf: 0, data: new Uint8Array(analyser.fftSize) };
      micRef.current = chain;
      setMicOn(true);
      setMicMuted(false);
      setMicEffect("none");

      const loop = () => {
        const c = micRef.current;
        if (!c) return;
        (c.analyser as unknown as { getByteTimeDomainData: (arr: Uint8Array) => void }).getByteTimeDomainData(c.data);
        let sum = 0;
        for (let i = 0; i < c.data.length; i++) {
          const v = (c.data[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / c.data.length);
        const level = Math.min(1, Math.pow(rms * 3.4, 0.8));
        if (meterRef.current) meterRef.current.style.transform = `scaleX(${Math.max(0.02, level).toFixed(3)})`;
        c.raf = requestAnimationFrame(loop);
      };
      chain.raf = requestAnimationFrame(loop);
    } catch (err) {
      const name = (err as { name?: string })?.name ?? "";
      if (name === "NotAllowedError" || name === "SecurityError") {
        setMicError("Microphone permission was denied. Allow microphone access from the browser's address bar and try again.");
      } else if (name === "NotFoundError" || name === "DevicesNotFoundError") {
        setMicError("No microphone was found. Connect a microphone and try again.");
      } else if (name === "NotReadableError") {
        setMicError("The microphone is busy in another app. Close that app and try again.");
      } else {
        setMicError("Microphone access is unavailable right now. You can still sing along without the mic.");
      }
      stopMicLoop();
      setMicOn(false);
    } finally {
      setMicBusy(false);
    }
  };

  useEffect(() => {
    const chain = micRef.current;
    if (!chain) return;
    chain.gain.gain.setTargetAtTime(micMuted ? 0 : 1, chain.ctx.currentTime, 0.02);
  }, [micMuted]);

  useEffect(() => {
    const chain = micRef.current;
    if (!chain) return;
    chain.reverbWet.gain.setTargetAtTime(micEffect === "reverb" ? 0.55 : 0, chain.ctx.currentTime, 0.05);
    chain.echoWet.gain.setTargetAtTime(micEffect === "echo" ? 0.45 : 0, chain.ctx.currentTime, 0.05);
  }, [micEffect]);

  useEffect(() => {
    return () => {
      stopMicLoop();
    };
  }, []);

  // ---------------- Fullscreen ----------------
  useEffect(() => {
    const onChange = () => setIsFullscreen(Boolean(document.fullscreenElement && document.fullscreenElement === shellRef.current));
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const toggleFullscreen = async () => {
    const el = shellRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (el.requestFullscreen) {
        await el.requestFullscreen();
      } else {
        toast("Full-screen mode is not supported in this browser.", "info");
      }
    } catch {
      toast("Full-screen mode is not available in this browser.", "error");
    }
  };

  // ---------------- Lyrics sync ----------------
  let activeLine = -1;
  for (let i = 0; i < lyricsLines.length; i++) {
    if (currentTime + 0.05 >= lyricsLines[i].start) activeLine = i;
    else break;
  }

  useEffect(() => {
    const container = lyricsScrollRef.current;
    const el = activeLine >= 0 ? lineRefs.current[activeLine] : null;
    if (!container || !el) return;
    const top = el.offsetTop - container.clientHeight / 2 + el.clientHeight / 2;
    try {
      container.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
    } catch {
      container.scrollTop = Math.max(0, top);
    }
  }, [activeLine, isFullscreen, cur?.queueId]);

  // ---------------- Render ----------------
  if (!data) {
    return (
      <div className={`panel flex flex-col items-center justify-center gap-3 p-10 text-sm text-[#9a93c4] ${className}`}>
        <Spinner size={24} className="text-violet-300" /> Connecting…
      </div>
    );
  }

  if (!data.current) {
    return (
      <div className={`panel p-6 ${className}`}>
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-violet-400/20 px-5 py-9 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-violet-500/12 text-violet-300">
            <Icon name="mic" size={22} />
          </span>
          <h3 className="mt-3 text-base font-bold text-white">Start Singing</h3>
          <p className="mt-1 max-w-md text-xs leading-relaxed text-[#9a93c4]">
            Browse songs and select one to start your karaoke session.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Link href="/dashboard/search" className="btn btn-primary btn-sm">
              <Icon name="search" size={14} /> Browse songs
            </Link>
            <Link href="/dashboard/queue" className="btn btn-ghost btn-sm">
              <Icon name="list" size={14} /> View queue
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!cur || !song) {
    return (
      <div className={`panel p-6 ${className}`}>
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-violet-400/20 px-5 py-9 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-pink-500/12 text-pink-300">
            <Icon name="music" size={22} />
          </span>
          <h3 className="mt-3 text-base font-bold text-white">No song is playing</h3>
          <p className="mt-1 max-w-md text-xs leading-relaxed text-[#9a93c4]">
            Pick a song and press Sing. It starts right away when the queue is empty.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Link href="/dashboard/search" className="btn btn-pink btn-sm">
              <Icon name="search" size={14} /> Find a song to sing
            </Link>
            <Link href="/dashboard/queue" className="btn btn-ghost btn-sm">
              <Icon name="list" size={14} /> View queue
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const maxDur = Math.max(0.1, duration || song.duration_seconds || 1);
  const clampedTime = Math.min(currentTime, maxDur);
  const pct = Math.min(100, (clampedTime / maxDur) * 100);
  const showIntro = lyricsLines.length > 0 && activeLine === -1;
  const showVideo = isVideoSong && lyricsLines.length === 0;
  const eqMarkup = (
    <span className={`eq mr-1 ${isPlaying ? "" : "paused"}`}>
      <span />
      <span />
      <span />
      <span />
    </span>
  );
  const audioBadge =
    song.audio_status === "demo" ? (
      <Badge tone="purple">Original demo track</Badge>
    ) : song.audio_status === "licensed" ? (
      <Badge tone="green">Licensed audio</Badge>
    ) : (
      <Badge tone="slate">No licensed audio</Badge>
    );

  return (
    <div
      ref={shellRef}
      data-fullscreen={isFullscreen ? "true" : undefined}
      className={`player-shell overflow-hidden ${compact ? "panel" : "stage-shell"} ${isFullscreen ? "fixed inset-0 z-[150]" : ""} ${className}`}
    >
      <div className={`viewer-bg relative ${compact ? "p-4 sm:p-5" : "stage-inner mx-auto w-full"}`}>
        {compact ? (
        <>
        {/* Top row */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="pink">
              {eqMarkup}
              {isPlaying ? "Now singing" : "Ready to sing"}
            </Badge>
            <span className="badge badge-purple">
              <Icon name="user" size={12} /> My Karaoke
            </span>
            {lyricsLines.length > 0 && (
              <Badge tone="blue">
                <Icon name="sparkles" size={12} /> Synchronized lyrics
              </Badge>
            )}
            {showVideo && (
              <Badge tone="blue">
                <Icon name="sparkles" size={12} /> Lyrics in video
              </Badge>
            )}
            {audioBadge}
          </div>
          <button type="button" className="icon-btn" onClick={toggleFullscreen} title={isFullscreen ? "Exit full-screen" : "Full-screen karaoke mode"} aria-label={isFullscreen ? "Exit full-screen" : "Full-screen karaoke mode"}>
            <Icon name={isFullscreen ? "shrink" : "fullscreen"} size={16} />
          </button>
        </div>

        {/* Song info */}
        <div className={`mt-4 flex items-center gap-4 ${compact ? "" : "sm:gap-5"}`}>
          <Artwork song={song} size={compact ? 88 : 148} rounded="rounded-2xl" glow />
          <div className="min-w-0 flex-1">
            <h2 className={`truncate font-black tracking-tight text-white ${compact ? "text-lg sm:text-xl" : "text-xl sm:text-2xl lg:text-3xl"}`}>{song.title}</h2>
            <p className={`mt-0.5 truncate font-semibold text-pink-200 ${compact ? "text-sm" : "text-base sm:text-lg"}`}>{song.artist}</p>
            <p className="mt-1 truncate text-xs text-[#9a93c4]">
              {[song.album, song.genre, song.language].filter(Boolean).join(" · ")}
            </p>
            <p className="mt-1.5 text-[11px] text-[#8d86b8]">
              Requested by <span className="font-semibold text-[#c9c3e8]">{cur.requestedByName}</span>
              {song.audio_source ? <> · Source: {song.audio_source}</> : null}
            </p>
          </div>
        </div>
        </>
        ) : (
        <div className="flex flex-wrap items-center gap-3 sm:flex-nowrap sm:gap-4">
          <Artwork song={song} size={48} rounded="rounded-xl" glow className="sm:hidden" />
          <Artwork song={song} size={64} rounded="rounded-2xl" glow className="hidden sm:block" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone="pink">
                {eqMarkup}
                {isPlaying ? "Now singing" : "Ready to sing"}
              </Badge>
              {showVideo && (
                <Badge tone="blue">
                  <Icon name="sparkles" size={12} /> Lyrics in video
                </Badge>
              )}
              {!showVideo && lyricsLines.length > 0 && (
                <Badge tone="blue">
                  <Icon name="sparkles" size={12} /> Synchronized lyrics
                </Badge>
              )}
              {audioBadge}
            </div>
            <h2 className="mt-0.5 truncate text-lg font-black tracking-tight text-white sm:text-xl lg:text-2xl">{song.title}</h2>
            <p className="truncate text-xs font-semibold text-pink-200 sm:text-sm lg:text-base">{song.artist}</p>
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <Link href="/dashboard" className="btn btn-ghost btn-sm" title="Minimize player" aria-label="Minimize player">
              <Icon name="chevronDown" size={15} /> <span className="hidden sm:inline">Minimize</span>
            </Link>
            <button
              type="button"
              className="icon-btn"
              onClick={toggleFullscreen}
              title={isFullscreen ? "Exit full-screen" : "Full-screen karaoke mode"}
              aria-label={isFullscreen ? "Exit full-screen" : "Full-screen karaoke mode"}
            >
              <Icon name={isFullscreen ? "shrink" : "fullscreen"} size={16} />
            </button>
          </div>
        </div>
        )}

        {!hasAudio ? (
          <div className="mt-4 flex flex-col gap-3 rounded-2xl border border-amber-400/25 bg-amber-400/[0.06] px-4 py-4 sm:flex-row sm:items-center">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-400/15 text-amber-300">
              <Icon name="alert" size={20} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-amber-100">No licensed audio is available for this song</p>
              <p className="mt-0.5 text-xs leading-relaxed text-[#c9b28f]">
                &ldquo;{song.title}&rdquo; is listed as library metadata only. Nothing is playing. Ask the administrator to configure licensed karaoke audio and lyric timing, or choose a demo track from the library.
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              <Link href="/dashboard/search" className="btn btn-ghost btn-sm">
                <Icon name="search" size={14} /> Playable songs
              </Link>
              {canSkip && (
                <button type="button" className="btn btn-danger btn-sm" onClick={() => setConfirmSkip(true)}>
                  <Icon name="next" size={14} /> Skip this song
                </button>
              )}
            </div>
          </div>
        ) : (
          <div
            ref={lyricsScrollRef}
            className={
              showVideo
                ? `relative overflow-hidden rounded-2xl border border-white/5 bg-black ${compact ? "mt-4 h-44" : "stage-screen mt-3"}`
                : `fade-y scrollbar-thin relative overflow-y-auto rounded-2xl border border-white/5 bg-black/40 ${compact ? "mt-4 h-44 px-4 py-6 sm:px-8" : "stage-screen stage-lyrics mt-3 px-4 py-6 sm:px-10"}`
            }
            aria-live="off"
          >
            <video
              ref={audioRef}
              playsInline
              preload="metadata"
              className={showVideo ? "h-full w-full bg-black object-contain" : "hidden"}
              onLoadedMetadata={handleLoadedMetadata}
              onDurationChange={(e) => {
                const d = e.currentTarget.duration;
                if (Number.isFinite(d) && d > 0) setDuration(d);
              }}
              onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime || 0)}
              onPlay={() => {
                suppressPause.current = false;
                completedRef.current = false;
                setIsPlaying(true);
                playbackWanted.current = true;
                sendBeat("playing");
              }}
              onPause={() => {
                if (suppressPause.current || completedRef.current) return;
                setIsPlaying(false);
                playbackWanted.current = false;
                sendBeat("paused");
              }}
              onEnded={handleEnded}
              onError={() => {
                suppressPause.current = false;
                setIsPlaying(false);
                if (audioRef.current?.src) setAudioError("This audio file could not be loaded. Check the audio URL in the Song Library.");
              }}
            />
            {showVideo ? null : lyricsLines.length > 0 ? (
              <div className="flex flex-col items-center gap-3.5 text-center">
                {showIntro && (
                  <div className="mb-1 inline-flex items-center gap-2 rounded-full border border-violet-400/20 bg-violet-500/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-violet-200">
                    <span className="eq">
                      <span />
                      <span />
                      <span />
                      <span />
                    </span>
                    Intro · get ready
                  </div>
                )}
                {lyricsLines.map((line, i) => {
                  const isActive = i === activeLine;
                  const isPast = i < activeLine;
                  const sizeClass = compact
                    ? isActive
                      ? "text-lg sm:text-xl"
                      : "text-sm"
                    : isActive
                      ? "lyric-stage-active"
                      : "lyric-stage-next";
                  return (
                    <div
                      key={`${cur.queueId}-${i}`}
                      ref={(el) => {
                        lineRefs.current[i] = el;
                      }}
                      className={`lyric-line max-w-3xl lg:max-w-5xl ${isActive ? "lyric-active font-extrabold" : "font-semibold"} ${sizeClass} ${
                        isActive ? "" : isPast ? "text-white/20" : compact ? "text-white/45" : "text-white/65"
                      }`}
                    >
                      {isActive ? (
                        line.words && line.words.length > 0 ? (
                          <span>
                            {line.words.map((w, wi) => {
                              const done = clampedTime >= w.end;
                              const current = clampedTime >= w.start && clampedTime < w.end;
                              return (
                                <span
                                  key={wi}
                                  className={`inline-block mx-[0.16em] transition-colors duration-150 ${
                                    done ? "text-[#ff8ad8]" : current ? "text-white text-glow" : "text-white/50"
                                  }`}
                                  style={done ? { textShadow: "0 0 20px rgba(236,72,153,.45)" } : undefined}
                                >
                                  {w.text}
                                </span>
                              );
                            })}
                          </span>
                        ) : (
                          <span className="brand-text" style={{ filter: "drop-shadow(0 0 18px rgba(236,72,153,.55))" }}>
                            {line.text}
                          </span>
                        )
                      ) : (
                        line.text
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-violet-500/12 text-violet-300">
                  <Icon name="music" size={20} />
                </span>
                <p className="text-sm font-bold text-white/85">
                  {song.language === "Instrumental" ? "Instrumental track — no lyrics for this song" : "No synchronized lyrics yet"}
                </p>
                <p className="max-w-sm text-xs leading-relaxed text-[#9a93c4]">
                  {song.language === "Instrumental"
                    ? "Follow the melody and enjoy the instrumental demo."
                    : "The audio is playing. Lyric timing has not been provided for this track yet."}
                </p>
              </div>
            )}
          </div>
        )}

        {audioError && (
          <p className="mt-3 flex items-start gap-2 rounded-xl border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-100" role="alert">
            <Icon name="alert" size={14} className="mt-0.5 shrink-0" /> {audioError}
          </p>
        )}

        {compact && (
        <>
        {/* Progress */}
        <div className="mt-5 flex items-center gap-3">
          <span className="w-9 shrink-0 text-right text-[11px] font-bold tabular-nums text-white/80">{formatClock(clampedTime)}</span>
          <input
            type="range"
            className="slider flex-1"
            min={0}
            max={maxDur}
            step={0.1}
            value={clampedTime}
            onChange={(e) => onSeek(Number(e.target.value))}
            style={{ "--fill": `${pct}%` } as CSSProperties}
            disabled={!hasAudio}
            aria-label="Song progress"
          />
          <span className="w-9 shrink-0 text-[11px] font-bold tabular-nums text-white/55">{formatClock(maxDur)}</span>
        </div>

        {/* Transport */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button type="button" className="icon-btn" onClick={restartSong} disabled={!hasAudio} title="Restart song" aria-label="Restart song">
              <Icon name="prev" size={16} />
            </button>
            <button
              type="button"
              onClick={togglePlay}
              disabled={!hasAudio}
              className="flex h-14 w-14 items-center justify-center rounded-full text-white transition hover:brightness-110 active:scale-95 disabled:opacity-40 disabled:shadow-none"
              style={{ background: "linear-gradient(135deg,#ec4899,#8b5cf6)", boxShadow: "0 12px 32px -10px rgba(236,72,153,.95)" }}
              aria-label={isPlaying ? "Pause" : "Play"}
              title={hasAudio ? (isPlaying ? "Pause" : "Play") : "No licensed audio for this song"}
            >
              {isPlaying ? <Icon name="pause" size={22} /> : <Icon name="play" size={22} />}
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setConfirmSkip(true)}
              disabled={!canSkip || (!hasAudio && false)}
              title={canSkip ? "Next: skip this song" : "Skipping is disabled by the administrator"}
              aria-label="Next song"
            >
              <Icon name="next" size={16} />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {guideAvailable && (
              <div className="flex rounded-xl border border-violet-400/15 bg-black/25 p-1" role="group" aria-label="Audio version">
                <button
                  type="button"
                  onClick={() => switchVariant("instrumental")}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${activeVariant === "instrumental" ? "bg-violet-500/30 text-white" : "text-[#a79fd0] hover:text-white"}`}
                >
                  Instrumental
                </button>
                <button
                  type="button"
                  onClick={() => switchVariant("guide")}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${activeVariant === "guide" ? "bg-pink-500/30 text-white" : "text-[#a79fd0] hover:text-white"}`}
                >
                  Guide melody
                </button>
              </div>
            )}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                className="icon-btn"
                onClick={() => setAudioMuted((m) => !m)}
                title={audioMuted ? "Unmute music" : "Mute music"}
                aria-label={audioMuted ? "Unmute music" : "Mute music"}
              >
                <Icon name={audioMuted || volume === 0 ? "volumeX" : "volume"} size={16} />
              </button>
              <input
                type="range"
                className="slider slim w-20 sm:w-24"
                min={0}
                max={1}
                step={0.01}
                value={audioMuted ? 0 : volume}
                onChange={(e) => {
                  setVolume(Number(e.target.value));
                  setAudioMuted(false);
                }}
                style={{ "--fill": `${(audioMuted ? 0 : volume) * 100}%` } as CSSProperties}
                aria-label="Music volume"
              />
            </div>
          </div>
        </div>

        {/* Singing controls */}
        <div className="mt-4 grid grid-cols-1 gap-3 rounded-2xl border border-violet-400/10 bg-black/25 p-3 sm:p-4 lg:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-2">
            <div className="flex items-center gap-2">
              <span className="text-[0.68rem] font-bold uppercase tracking-[0.14em] text-[#9a93c4]">Microphone</span>
              {micOn && <Badge tone={micMuted ? "slate" : "green"}>{micMuted ? "Muted" : "Live input"}</Badge>}
            </div>
            {!micOn ? (
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" className="btn btn-ghost btn-sm" onClick={enableMic} disabled={micBusy}>
                  {micBusy ? <Spinner size={14} /> : <Icon name="mic" size={14} />}
                  {micBusy ? "Requesting permission…" : "Enable microphone"}
                </button>
                <span className="text-[11px] leading-snug text-[#8d86b8]">Uses your browser microphone. Your browser asks for permission first.</span>
              </div>
            ) : (
              <>
                <div className="flex items-center gap-2">
                  <button type="button" className={`btn btn-sm ${micMuted ? "btn-danger" : "btn-success"}`} onClick={() => setMicMuted((m) => !m)}>
                    <Icon name={micMuted ? "micOff" : "mic"} size={14} /> {micMuted ? "Unmute" : "Mute"}
                  </button>
                  <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-white/10" title="Microphone input level">
                    <div
                      ref={meterRef}
                      className="h-full w-full origin-left rounded-full"
                      style={{ transform: "scaleX(0.02)", background: "linear-gradient(90deg,#34d399,#a855f7,#f472b6)", transition: "transform 80ms linear" }}
                    />
                  </div>
                  <button type="button" className="icon-btn" onClick={disableMic} title="Turn off microphone" aria-label="Turn off microphone">
                    <Icon name="x" size={14} />
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-[#8d86b8]">Voice effect:</span>
                  {(["none", "reverb", "echo"] as const).map((fx) => (
                    <button key={fx} type="button" onClick={() => setMicEffect(fx)} className={`btn btn-sm ${micEffect === fx ? "btn-primary" : "btn-outline"}`}>
                      {fx === "none" ? "Dry" : fx === "reverb" ? "Reverb" : "Echo"}
                    </button>
                  ))}
                </div>
                <p className="text-[10px] leading-relaxed text-[#8d86b8]">
                  Effects shape the mic monitor signal used for the level meter. Mic audio is not recorded or uploaded.
                </p>
              </>
            )}
            {micError && (
              <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-amber-200" role="status">
                <Icon name="alert" size={13} className="mt-0.5 shrink-0" /> {micError}
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[0.68rem] font-bold uppercase tracking-[0.14em] text-[#9a93c4]">Key</span>
                <span className="text-xs font-bold text-white">{keyShift > 0 ? `+${keyShift}` : keyShift} st</span>
              </div>
              <div className="mt-1.5 flex items-center gap-1.5">
                <button type="button" className="icon-btn" onClick={() => setKeyShift((k) => Math.max(-6, k - 1))} disabled={keyShift <= -6} aria-label="Lower key">
                  <Icon name="chevronLeft" size={14} />
                </button>
                <div className="flex-1 text-center text-[11px] text-[#9a93c4]">{keyShift === 0 ? "Original key" : keyShift > 0 ? "Higher" : "Lower"}</div>
                <button type="button" className="icon-btn" onClick={() => setKeyShift((k) => Math.min(6, k + 1))} disabled={keyShift >= 6} aria-label="Raise key">
                  <Icon name="chevronRight" size={14} />
                </button>
              </div>
            </div>
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[0.68rem] font-bold uppercase tracking-[0.14em] text-[#9a93c4]">Tempo</span>
                <span className="text-xs font-bold text-white">{tempo.toFixed(2)}×</span>
              </div>
              <div className="mt-1.5 flex items-center gap-1.5">
                <button type="button" className="icon-btn" onClick={() => setTempo((t) => Math.max(0.75, Number((t - 0.05).toFixed(2))))} disabled={tempo <= 0.75} aria-label="Slow down">
                  <Icon name="chevronLeft" size={14} />
                </button>
                <div className="flex-1 text-center text-[11px] text-[#9a93c4]">{tempo === 1 ? "Normal" : tempo > 1 ? "Faster" : "Slower"}</div>
                <button type="button" className="icon-btn" onClick={() => setTempo((t) => Math.min(1.25, Number((t + 0.05).toFixed(2))))} disabled={tempo >= 1.25} aria-label="Speed up">
                  <Icon name="chevronRight" size={14} />
                </button>
              </div>
            </div>
            <p className="col-span-2 text-[10px] leading-relaxed text-[#8d86b8]">
              Tempo keeps the pitch on all tracks. Key shift changes pitch; on these demo tracks it also changes playback speed.{" "}
              <button
                type="button"
                className="font-semibold text-violet-300 underline-offset-2 hover:underline"
                onClick={() => {
                  setKeyShift(0);
                  setTempo(1);
                }}
              >
                Reset key &amp; tempo
              </button>
            </p>
          </div>
        </div>
        </>
        )}

        {!compact && (
          <div className="stage-dock mt-3 flex flex-col gap-2 rounded-2xl border border-violet-400/12 bg-black/40 px-3 py-2.5 sm:px-4">
            {/* Progress */}
            <div className="flex items-center gap-3">
              <span className="w-10 shrink-0 text-right text-[11px] font-bold tabular-nums text-white/85">{formatClock(clampedTime)}</span>
              <input
                type="range"
                className="slider flex-1"
                min={0}
                max={maxDur}
                step={0.1}
                value={clampedTime}
                onChange={(e) => onSeek(Number(e.target.value))}
                style={{ "--fill": `${pct}%` } as CSSProperties}
                disabled={!hasAudio}
                aria-label="Song progress"
              />
              <span className="w-10 shrink-0 text-[11px] font-bold tabular-nums text-white/60">{formatClock(maxDur)}</span>
            </div>

            {/* Transport and live controls */}
            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 lg:justify-between">
              <div className="flex items-center gap-2">
                <button type="button" className="icon-btn" onClick={restartSong} disabled={!hasAudio} title="Restart song" aria-label="Previous: restart song">
                  <Icon name="prev" size={16} />
                </button>
                <button
                  type="button"
                  onClick={togglePlay}
                  disabled={!hasAudio}
                  className="flex h-12 w-12 items-center justify-center rounded-full text-white transition hover:brightness-110 active:scale-95 disabled:opacity-40 disabled:shadow-none"
                  style={{ background: "linear-gradient(135deg,#ec4899,#8b5cf6)", boxShadow: "0 10px 28px -10px rgba(236,72,153,.95)" }}
                  aria-label={isPlaying ? "Pause" : "Play"}
                  title={hasAudio ? (isPlaying ? "Pause" : "Play") : "No licensed audio for this song"}
                >
                  {isPlaying ? <Icon name="pause" size={20} /> : <Icon name="play" size={20} />}
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setConfirmSkip(true)}
                  disabled={!canSkip}
                  title={canSkip ? "Next: skip this song" : "Skipping is disabled by the administrator"}
                  aria-label="Next song"
                >
                  <Icon name="next" size={16} />
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2">
                {guideAvailable && (
                  <div className="flex rounded-xl border border-violet-400/15 bg-black/25 p-1" role="group" aria-label="Audio version">
                    <button
                      type="button"
                      onClick={() => switchVariant("instrumental")}
                      className={`rounded-lg px-2 py-0.5 text-[11px] font-bold transition ${activeVariant === "instrumental" ? "bg-violet-500/30 text-white" : "text-[#a79fd0] hover:text-white"}`}
                    >
                      Instrumental
                    </button>
                    <button
                      type="button"
                      onClick={() => switchVariant("guide")}
                      className={`rounded-lg px-2 py-0.5 text-[11px] font-bold transition ${activeVariant === "guide" ? "bg-pink-500/30 text-white" : "text-[#a79fd0] hover:text-white"}`}
                    >
                      Guide melody
                    </button>
                  </div>
                )}

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => setAudioMuted((m) => !m)}
                    title={audioMuted ? "Unmute music" : "Mute music"}
                    aria-label={audioMuted ? "Unmute music" : "Mute music"}
                  >
                    <Icon name={audioMuted || volume === 0 ? "volumeX" : "volume"} size={16} />
                  </button>
                  <input
                    type="range"
                    className="slider slim w-16 sm:w-24"
                    min={0}
                    max={1}
                    step={0.01}
                    value={audioMuted ? 0 : volume}
                    onChange={(e) => {
                      setVolume(Number(e.target.value));
                      setAudioMuted(false);
                    }}
                    style={{ "--fill": `${(audioMuted ? 0 : volume) * 100}%` } as CSSProperties}
                    aria-label="Music volume"
                  />
                </div>

                <div className="flex items-center gap-1.5">
                  {!micOn ? (
                    <button type="button" className="btn btn-ghost btn-sm" onClick={enableMic} disabled={micBusy} title="Enable microphone">
                      {micBusy ? <Spinner size={14} /> : <Icon name="mic" size={14} />}
                      {micBusy ? "Mic…" : "Mic"}
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        className={`btn btn-sm ${micMuted ? "btn-danger" : "btn-success"}`}
                        onClick={() => setMicMuted((m) => !m)}
                        title={micMuted ? "Unmute microphone" : "Mute microphone"}
                      >
                        <Icon name={micMuted ? "micOff" : "mic"} size={14} /> {micMuted ? "Mic off" : "Mic on"}
                      </button>
                      <div className="relative h-1.5 w-12 overflow-hidden rounded-full bg-white/10" title="Microphone input level">
                        <div
                          ref={meterRef}
                          className="h-full w-full origin-left rounded-full"
                          style={{ transform: "scaleX(0.02)", background: "linear-gradient(90deg,#34d399,#a855f7,#f472b6)", transition: "transform 80ms linear" }}
                        />
                      </div>
                      <button type="button" className="icon-btn h-8 w-8" onClick={disableMic} title="Turn off microphone" aria-label="Turn off microphone">
                        <Icon name="x" size={13} />
                      </button>
                    </>
                  )}
                </div>

                <div className="flex items-center gap-1" role="group" aria-label="Key adjustment">
                  <button type="button" className="icon-btn" onClick={() => setKeyShift((k) => Math.max(-6, k - 1))} disabled={keyShift <= -6} aria-label="Lower key" title="Lower key">
                    <Icon name="chevronLeft" size={14} />
                  </button>
                  <span className="min-w-[4.4rem] text-center text-[11px] font-bold text-white" title="Key shift">
                    Key <span className="text-pink-200">{keyShift > 0 ? `+${keyShift}` : keyShift}</span>
                  </span>
                  <button type="button" className="icon-btn" onClick={() => setKeyShift((k) => Math.min(6, k + 1))} disabled={keyShift >= 6} aria-label="Raise key" title="Raise key">
                    <Icon name="chevronRight" size={14} />
                  </button>
                </div>

                <div className="flex items-center gap-1" role="group" aria-label="Tempo adjustment">
                  <button type="button" className="icon-btn" onClick={() => setTempo((t) => Math.max(0.75, Number((t - 0.05).toFixed(2))))} disabled={tempo <= 0.75} aria-label="Slow down" title="Slow down">
                    <Icon name="chevronLeft" size={14} />
                  </button>
                  <span className="min-w-[4.4rem] text-center text-[11px] font-bold text-white" title="Playback speed">
                    Tempo <span className="text-violet-200">{tempo.toFixed(2)}×</span>
                  </span>
                  <button type="button" className="icon-btn" onClick={() => setTempo((t) => Math.min(1.25, Number((t + 0.05).toFixed(2))))} disabled={tempo >= 1.25} aria-label="Speed up" title="Speed up">
                    <Icon name="chevronRight" size={14} />
                  </button>
                </div>

                <button
                  type="button"
                  className={`btn btn-sm ${showMore ? "btn-primary" : "btn-ghost"}`}
                  onClick={() => setShowMore((s) => !s)}
                  aria-expanded={showMore}
                  aria-controls="stage-more-controls"
                  title="Voice effects and reset"
                >
                  <Icon name="sliders" size={14} /> <span className="hidden sm:inline">More</span>
                </button>
              </div>
            </div>

            {showMore && (
              <div id="stage-more-controls" className="flex flex-wrap items-center gap-2 rounded-xl border border-violet-400/10 bg-white/[0.03] px-3 py-2">
                {micOn ? (
                  <>
                    <span className="text-[11px] text-[#8d86b8]">Voice effect:</span>
                    {(["none", "reverb", "echo"] as const).map((fx) => (
                      <button key={fx} type="button" onClick={() => setMicEffect(fx)} className={`btn btn-sm ${micEffect === fx ? "btn-primary" : "btn-outline"}`}>
                        {fx === "none" ? "Dry" : fx === "reverb" ? "Reverb" : "Echo"}
                      </button>
                    ))}
                  </>
                ) : (
                  <span className="text-[11px] text-[#8d86b8]">Enable the microphone to use voice effects.</span>
                )}
                <button
                  type="button"
                  className="btn btn-ghost btn-sm ml-auto"
                  onClick={() => {
                    setKeyShift(0);
                    setTempo(1);
                  }}
                >
                  Reset key &amp; tempo
                </button>
                <p className="w-full text-[10px] leading-relaxed text-[#8d86b8]">
                  Tempo keeps the pitch on all tracks. Key shift changes pitch and playback speed. Mic audio is not recorded or uploaded.
                </p>
              </div>
            )}

            {micError && (
              <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-amber-200" role="status">
                <Icon name="alert" size={13} className="mt-0.5 shrink-0" /> {micError}
              </p>
            )}
          </div>
        )}

        {compact && (
          <p className="mt-3 flex items-start gap-2 text-[11px] leading-relaxed text-[#8d86b8]">
            <Icon name="info" size={14} className="mt-0.5 shrink-0" />
            {showVideo
              ? "Lyrics are shown in the karaoke video. When a song ends, play history is saved and the next song in the queue loads automatically."
              : `Lyrics follow the real audio position (${cur.lyrics?.provider ?? "no timing data"}). When a song ends, play history is saved and the next song in the queue loads automatically.`}
          </p>
        )}
      </div>

      <ConfirmDialog
        open={confirmSkip}
        title="Skip this song?"
        message={
          <>
            <b className="text-white">{song.title}</b> will stop now and move to the next song in the queue{song ? "" : ""}. Skipped songs are not counted in play history.
          </>
        }
        confirmLabel={skipping ? "Skipping…" : "Skip song"}
        busy={skipping}
        onConfirm={doSkip}
        onClose={() => setConfirmSkip(false)}
      />
    </div>
  );
}
