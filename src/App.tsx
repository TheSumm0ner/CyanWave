import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Disc3, Loader2, Share2 } from 'lucide-react';
import {
  loginUser,
  logoutUser,
  registerUser,
} from './lib/authClient';
import {
  buildPublicShareUrl,
  fetchOwnerPlaylists,
  fetchOwnerPlaylistTracks,
  fetchSharedPlaylist,
  STARTER_PLAYLIST,
  STARTER_TRACKS,
} from './lib/playlistService';
import { DEFAULT_ALBUM_ART } from './lib/id3';
import {
  isStaticRuntime,
  isStaticRuntimeSync,
} from './lib/runtimeMode';
import { synthesizeDemoWavBlobUrl } from './lib/demoSynth';
import { sanitizeStaticMediaUrl } from './lib/staticDb';
import {
  DEFAULT_CYAN_THEME,
  extractThemeFromAlbumArt,
  type AdaptiveTheme,
} from './lib/colorExtract';
import type {
  AppSection,
  AuthUser,
  PlaylistDoc,
  RepeatMode,
  TrackItem,
} from './types';
import { MinimalPlayer, DesktopBottomBar } from './components/MinimalPlayer';
import { AdminDashboard } from './components/AdminDashboard';
import { AmbientBackdrop } from './components/AmbientBackdrop';
import { ErrorBoundary } from './components/ErrorBoundary';

function AppContent() {
  const urlParams = useMemo(
    () => new URLSearchParams(window.location.search),
    []
  );
  const hashParams = useMemo(
    () => new URLSearchParams(window.location.hash.replace(/^#/, '')),
    []
  );
  const initialShareId = urlParams.get('share')?.trim() || '';
  const initialHasPortableShare = Boolean(hashParams.get('s'));
  const initialPreviewFlag = urlParams.get('preview') === '1';

  const [sharePlaylistId, setSharePlaylistId] = useState<string>(initialShareId);
  const [hasPortableShare, setHasPortableShare] = useState<boolean>(
    initialHasPortableShare
  );
  const [isPreviewGuest, setIsPreviewGuest] = useState<boolean>(initialPreviewFlag);
  const [isStaticMode, setIsStaticMode] = useState<boolean>(() =>
    isStaticRuntimeSync()
  );
  const isGuestMode = Boolean(sharePlaylistId) || hasPortableShare;

  const [section, setSection] = useState<AppSection>(
    initialShareId || initialHasPortableShare ? 'player' : 'dashboard'
  );
  const [desktopPlayerExpanded, setDesktopPlayerExpanded] = useState<boolean>(false);
  const [desktopFullscreen, setDesktopFullscreen] = useState<boolean>(false);

  // Local DB Auth
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Playlists & tracks state
  const [playlists, setPlaylists] = useState<PlaylistDoc[]>([]);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string>('');
  const [sharedPlaylist, setSharedPlaylist] = useState<PlaylistDoc | null>(null);
  const [sharedLoading, setSharedLoading] = useState<boolean>(
    Boolean(initialShareId || initialHasPortableShare)
  );
  const [sharedError, setSharedError] = useState<string | null>(null);
  const [cloudTracks, setCloudTracks] = useState<TrackItem[]>([]);

  // Audio playback state
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isLoadingAudio, setIsLoadingAudio] = useState<boolean>(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(0);
  const [volume, setVolume] = useState<number>(0.85);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [shuffle, setShuffle] = useState<boolean>(false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('all');
  const [copiedQuickShare, setCopiedQuickShare] = useState(false);

  // Adaptive color palette state & broken cover tracking
  const [brokenCoverIds, setBrokenCoverIds] = useState<Record<string, boolean>>({});
  const [extractedTheme, setExtractedTheme] =
    useState<AdaptiveTheme>(DEFAULT_CYAN_THEME);

  const refreshPlaylists = useCallback(
    async (preferredId?: string) => {
      if (isGuestMode || !user) {
        if (!isGuestMode) {
          setPlaylists([]);
          setSelectedPlaylistId('');
        }
        return;
      }
      try {
        const items = await fetchOwnerPlaylists();
        setPlaylists(items);
        setSelectedPlaylistId((prev) => {
          if (preferredId && items.some((p) => p.id === preferredId)) {
            return preferredId;
          }
          if (prev && items.some((p) => p.id === prev)) return prev;
          return items[0]?.id || '';
        });
      } catch {
        setPlaylists([]);
      }
    },
    [isGuestMode, user]
  );

  const refreshTracks = useCallback(async () => {
    if (isGuestMode || !user || !selectedPlaylistId) {
      if (!isGuestMode) setCloudTracks([]);
      return;
    }
    try {
      const items = await fetchOwnerPlaylistTracks(selectedPlaylistId);
      setCloudTracks(items);
    } catch {
      setCloudTracks([]);
    }
  }, [isGuestMode, user, selectedPlaylistId]);

  // Detect whether backend API is present or running on static GitHub Pages
  useEffect(() => {
    let active = true;
    isStaticRuntime().then((staticFlag) => {
      if (active) setIsStaticMode(staticFlag);
    });
    return () => {
      active = false;
    };
  }, []);

  // Guest Shared Playlist fetch
  useEffect(() => {
    if (!sharePlaylistId && !hasPortableShare) {
      setSharedPlaylist(null);
      setSharedLoading(false);
      setSharedError(null);
      return;
    }

    let cancelled = false;
    setSharedLoading(true);
    setSharedError(null);

    fetchSharedPlaylist(sharePlaylistId)
      .then(({ playlist, tracks }) => {
        if (cancelled) return;
        setSharedLoading(false);
        setSharedPlaylist(playlist);
        setCloudTracks(tracks);
      })
      .catch((err) => {
        if (cancelled) return;
        setSharedLoading(false);
        setSharedPlaylist(null);
        setCloudTracks([]);
        setSharedError(
          err instanceof Error
            ? err.message
            : 'No se pudo acceder a la playlist compartida. Verifica el enlace.'
        );
      });

    return () => {
      cancelled = true;
    };
  }, [sharePlaylistId, hasPortableShare]);

  // Load Owner Playlists when authenticated
  useEffect(() => {
    refreshPlaylists();
  }, [refreshPlaylists]);

  // Load Owner Tracks when selected playlist changes
  useEffect(() => {
    refreshTracks();
  }, [refreshTracks]);

  const activePlaylist: PlaylistDoc = useMemo(() => {
    if (isGuestMode) {
      return sharedPlaylist || STARTER_PLAYLIST;
    }
    const found = playlists.find((p) => p.id === selectedPlaylistId);
    return found || STARTER_PLAYLIST;
  }, [isGuestMode, sharedPlaylist, playlists, selectedPlaylistId]);

  const activeTracks: TrackItem[] = useMemo(() => {
    if (isGuestMode) {
      return sharedPlaylist ? cloudTracks : [];
    }
    if (user && selectedPlaylistId) {
      return cloudTracks;
    }
    return STARTER_TRACKS;
  }, [isGuestMode, sharedPlaylist, user, selectedPlaylistId, cloudTracks]);

  useEffect(() => {
    if (activeTracks.length === 0) {
      setCurrentIndex(0);
      setIsPlaying(false);
      setDesktopPlayerExpanded(false);
      setDesktopFullscreen(false);
    } else if (currentIndex >= activeTracks.length) {
      setCurrentIndex(0);
    }
  }, [activeTracks.length, currentIndex]);

  const enterDesktopFullscreen = useCallback(() => {
    setDesktopFullscreen(true);
    const docEl = document.documentElement;
    if (docEl.requestFullscreen && !document.fullscreenElement) {
      docEl.requestFullscreen().catch(() => {});
    }
  }, []);

  const exitDesktopFullscreen = useCallback(() => {
    setDesktopFullscreen(false);
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
  }, []);

  useEffect(() => {
    const onFullscreenChange = () => {
      if (!document.fullscreenElement) {
        setDesktopFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () =>
      document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  const currentTrack =
    activeTracks.length > 0 &&
    currentIndex >= 0 &&
    currentIndex < activeTracks.length
      ? activeTracks[currentIndex]
      : null;

  const effectiveCoverForTheme =
    currentTrack &&
    currentTrack.albumArt &&
    !brokenCoverIds[currentTrack.id]
      ? currentTrack.albumArt
      : '';

  useEffect(() => {
    let cancelled = false;
    if (!effectiveCoverForTheme) {
      setExtractedTheme(DEFAULT_CYAN_THEME);
      return;
    }
    extractThemeFromAlbumArt(effectiveCoverForTheme, DEFAULT_ALBUM_ART).then(
      (palette) => {
        if (!cancelled) {
          setExtractedTheme(palette);
        }
      }
    );
    return () => {
      cancelled = true;
    };
  }, [effectiveCoverForTheme]);

  const uiTheme: AdaptiveTheme =
    section === 'dashboard' && !isGuestMode
      ? DEFAULT_CYAN_THEME
      : extractedTheme;

  const resolvePlayableUrl = useCallback(
    (track: TrackItem): string => {
      if (track.sourceType === 'demo') {
        return isStaticMode
          ? synthesizeDemoWavBlobUrl(track.sourceUrl)
          : track.sourceUrl;
      }
      if (isStaticMode) {
        return sanitizeStaticMediaUrl(track.sourceUrl, false) || '';
      }
      return `/api/proxy-audio?url=${encodeURIComponent(track.sourceUrl)}`;
    },
    [isStaticMode]
  );

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    if (!currentTrack) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      setCurrentTime(0);
      setDuration(0);
      return;
    }

    setIsLoadingAudio(true);
    setAudioError(null);
    setCurrentTime(0);
    setDuration(currentTrack.duration || 0);

    audio.src = resolvePlayableUrl(currentTrack);
    audio.volume = isMuted ? 0 : volume;
    audio.load();
    if (isPlaying) {
      audio.play().catch(() => {
        setIsPlaying(false);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTrack?.id, currentTrack?.sourceUrl, resolvePlayableUrl]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = isMuted ? 0 : volume;
    }
  }, [volume, isMuted]);

  const handleTogglePlay = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio || !currentTrack) return;

    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      setAudioError(null);
      try {
        await audio.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
        setAudioError(
          'No se pudo iniciar la reproducción para esta pista.'
        );
      }
    }
  }, [currentTrack, isPlaying]);

  const handleSelectAndPlayTrack = async (index: number) => {
    if (index < 0 || index >= activeTracks.length) return;
    if (index === currentIndex) {
      if (!isPlaying && audioRef.current) {
        setAudioError(null);
        try {
          await audioRef.current.play();
          setIsPlaying(true);
        } catch {
          setIsPlaying(false);
        }
      }
      return;
    }
    setCurrentIndex(index);
    setIsPlaying(true);
  };

  const handleNext = useCallback(() => {
    if (activeTracks.length === 0) return;
    if (shuffle && activeTracks.length > 1) {
      let nextIdx = currentIndex;
      while (nextIdx === currentIndex) {
        nextIdx = Math.floor(Math.random() * activeTracks.length);
      }
      setCurrentIndex(nextIdx);
      setIsPlaying(true);
      return;
    }

    const next = currentIndex + 1;
    if (next < activeTracks.length) {
      setCurrentIndex(next);
      setIsPlaying(true);
    } else if (repeatMode === 'all') {
      setCurrentIndex(0);
      setIsPlaying(true);
    } else {
      setIsPlaying(false);
    }
  }, [activeTracks.length, currentIndex, shuffle, repeatMode]);

  const handlePrev = useCallback(() => {
    if (activeTracks.length === 0) return;
    if (audioRef.current && audioRef.current.currentTime > 3) {
      audioRef.current.currentTime = 0;
      setCurrentTime(0);
      return;
    }
    const prev = currentIndex - 1;
    if (prev >= 0) {
      setCurrentIndex(prev);
      setIsPlaying(true);
    } else if (repeatMode === 'all') {
      setCurrentIndex(activeTracks.length - 1);
      setIsPlaying(true);
    }
  }, [activeTracks.length, currentIndex, repeatMode]);

  const handleSeek = useCallback((seconds: number) => {
    if (!audioRef.current) return;
    audioRef.current.currentTime = seconds;
    setCurrentTime(seconds);
  }, []);

  const handleTrackEnded = () => {
    if (repeatMode === 'one' && audioRef.current) {
      audioRef.current.currentTime = 0;
      audioRef.current.play().catch(() => {});
      return;
    }
    handleNext();
  };

  // Global Desktop Keyboard Shortcuts for Expanded View & Fullscreen Playback
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const target = e.target as HTMLElement | null;
      const isRangeInput =
        target?.tagName === 'INPUT' &&
        (target as HTMLInputElement).type === 'range';

      if (target) {
        const tag = target.tagName;
        if (tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) {
          return;
        }
        if (tag === 'INPUT') {
          const inputType = (target as HTMLInputElement).type;
          if (!['range', 'button', 'checkbox'].includes(inputType)) {
            return;
          }
        }
      }

      if (section !== 'player') return;
      if (isGuestMode && (sharedLoading || Boolean(sharedError))) return;

      const key = e.key;
      const lower = key.toLowerCase();

      if (key === 'Escape') {
        if (desktopFullscreen) {
          e.preventDefault();
          exitDesktopFullscreen();
          return;
        }
        if (desktopPlayerExpanded) {
          e.preventDefault();
          setDesktopPlayerExpanded(false);
          return;
        }
        return;
      }

      if (lower === 'f') {
        if (activeTracks.length === 0) return;
        e.preventDefault();
        if (desktopFullscreen) {
          exitDesktopFullscreen();
        } else {
          enterDesktopFullscreen();
        }
        return;
      }

      if (lower === 'e') {
        if (activeTracks.length === 0) return;
        e.preventDefault();
        if (desktopFullscreen) {
          exitDesktopFullscreen();
          setDesktopPlayerExpanded(true);
        } else {
          setDesktopPlayerExpanded((prev) => !prev);
        }
        return;
      }

      if (key === ' ' || lower === 'k') {
        if (activeTracks.length === 0) return;
        e.preventDefault();
        handleTogglePlay();
        return;
      }

      if (isRangeInput && key.startsWith('Arrow')) {
        return;
      }

      if (key === 'ArrowRight') {
        if (!currentTrack) return;
        e.preventDefault();
        if (e.shiftKey) {
          handleNext();
        } else {
          const maxDur = duration > 0 ? duration : currentTrack.duration || 0;
          const nextTime =
            maxDur > 0 ? Math.min(maxDur, currentTime + 5) : currentTime + 5;
          handleSeek(nextTime);
        }
        return;
      }

      if (key === 'ArrowLeft') {
        if (!currentTrack) return;
        e.preventDefault();
        if (e.shiftKey) {
          handlePrev();
        } else {
          handleSeek(Math.max(0, currentTime - 5));
        }
        return;
      }

      if (lower === 'n') {
        if (activeTracks.length === 0) return;
        e.preventDefault();
        handleNext();
        return;
      }

      if (lower === 'p' || lower === 'b') {
        if (activeTracks.length === 0) return;
        e.preventDefault();
        handlePrev();
        return;
      }

      if (key === 'ArrowUp') {
        e.preventDefault();
        const nextVol = Math.min(1, Number((volume + 0.05).toFixed(2)));
        setVolume(nextVol);
        if (nextVol > 0 && isMuted) setIsMuted(false);
        return;
      }

      if (key === 'ArrowDown') {
        e.preventDefault();
        const nextVol = Math.max(0, Number((volume - 0.05).toFixed(2)));
        setVolume(nextVol);
        return;
      }

      if (lower === 'm') {
        e.preventDefault();
        setIsMuted((m) => !m);
        return;
      }

      if (lower === 's') {
        e.preventDefault();
        setShuffle((s) => !s);
        return;
      }

      if (lower === 'r') {
        e.preventDefault();
        setRepeatMode((r) =>
          r === 'off' ? 'all' : r === 'all' ? 'one' : 'off'
        );
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    section,
    isGuestMode,
    sharedLoading,
    sharedError,
    desktopFullscreen,
    desktopPlayerExpanded,
    activeTracks.length,
    currentTrack,
    duration,
    currentTime,
    volume,
    isMuted,
    enterDesktopFullscreen,
    exitDesktopFullscreen,
    handleTogglePlay,
    handleNext,
    handlePrev,
    handleSeek,
  ]);

  const handleLogin = async (creds: { username: string; password: string }) => {
    setIsLoggingIn(true);
    setAuthError(null);
    try {
      const signedInUser = await loginUser(creds);
      setUser(signedInUser);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Error al iniciar sesión.'
      );
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleRegister = async (creds: {
    username: string;
    displayName: string;
    password: string;
  }) => {
    setIsLoggingIn(true);
    setAuthError(null);
    try {
      const newUser = await registerUser(creds);
      setUser(newUser);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Error al crear la cuenta.'
      );
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleSignOut = async () => {
    await logoutUser();
    setUser(null);
    setPlaylists([]);
    setCloudTracks([]);
    setSelectedPlaylistId('');
  };

  const handleQuickShareFromHeader = async () => {
    if (user && selectedPlaylistId && activePlaylist.isPublicShare) {
      const url = buildPublicShareUrl(activePlaylist.id, {
        playlist: activePlaylist,
        tracks: cloudTracks,
      });
      try {
        await navigator.clipboard.writeText(url);
        setCopiedQuickShare(true);
        setTimeout(() => setCopiedQuickShare(false), 2000);
      } catch {
        setSection('dashboard');
      }
    } else {
      setSection('dashboard');
    }
  };

  const handleMarkCoverBroken = useCallback((trackId: string) => {
    setBrokenCoverIds((prev) =>
      prev[trackId] ? prev : { ...prev, [trackId]: true }
    );
  }, []);

  const showDesktopBottomBar =
    Boolean(currentTrack) &&
    !desktopFullscreen &&
    ((section === 'player' && !desktopPlayerExpanded) ||
      (section === 'dashboard' && isPlaying)) &&
    !(isGuestMode && (sharedLoading || Boolean(sharedError)));

  const cssThemeVars = {
    '--player-accent': uiTheme.accent,
    '--player-accent-hover': uiTheme.accentHover,
    '--player-on-accent': uiTheme.onAccent,
    '--player-accent-soft': uiTheme.accentSoftBg,
    '--player-accent-border': uiTheme.accentBorder,
    '--player-canvas': uiTheme.canvasBg,
    '--player-surface': uiTheme.surfaceBg,
    '--player-recessed': uiTheme.recessedBg,
  } as React.CSSProperties;

  const isPlayerViewportLocked =
    section === 'player' &&
    !(isGuestMode && (sharedLoading || Boolean(sharedError)));

  const hideCyanWaveBanner = desktopPlayerExpanded || desktopFullscreen;
  const hideCyanWaveOnMobilePlayer = isPlayerViewportLocked;

  return (
    <div
      className={`relative bg-[#04060A] ${
        isPlayerViewportLocked ? 'h-[100dvh] overflow-hidden' : 'min-h-screen'
      } text-[#EEF1F5] flex flex-col transition-colors duration-300`}
      style={cssThemeVars}
    >
      {/* Global Apple Music-style blurred album art / black-cyan gradient backdrop */}
      <AmbientBackdrop
        coverSrc={effectiveCoverForTheme}
        hasCustomCover={Boolean(effectiveCoverForTheme)}
        className="fixed inset-0 z-0"
      />

      <audio
        ref={audioRef}
        preload="metadata"
        onLoadStart={() => setIsLoadingAudio(true)}
        onCanPlay={() => setIsLoadingAudio(false)}
        onLoadedMetadata={(e) => {
          const el = e.currentTarget;
          if (Number.isFinite(el.duration) && el.duration > 0) {
            setDuration(el.duration);
          }
        }}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onEnded={handleTrackEnded}
        onError={() => {
          setIsLoadingAudio(false);
          setIsPlaying(false);
          if (currentTrack) {
            setAudioError(
              'No se pudo reproducir el flujo de audio desde este enlace.'
            );
          }
        }}
      />

      {/* Top Bar (hidden on Mobile Player, Desktop Expanded View, and Desktop Fullscreen) */}
      {!hideCyanWaveBanner && (
        <header
          className={`relative z-30 border-b border-white/[0.08] sticky top-0 shrink-0 backdrop-blur-xl ${
            hideCyanWaveOnMobilePlayer ? 'hidden lg:block' : ''
          }`}
          style={{ backgroundColor: 'rgba(5, 7, 11, 0.68)' }}
        >
          <div className="max-w-[1360px] mx-auto px-4 sm:px-6 h-14 sm:h-15 flex items-center justify-between gap-4 sm:gap-6">
            {/* Zone 1: Brand Wordmark */}
            <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
              <Disc3
                className="w-5 h-5 transition-colors duration-300"
                style={{ color: uiTheme.accent }}
              />
              <span className="font-display text-base font-semibold tracking-tight text-white">
                CyanWave
              </span>
            </div>

          {/* Zone 2: Single-Line Navigation */}
          {!isGuestMode ? (
            <nav
              aria-label="Navegación principal"
              className="flex items-center gap-5 sm:gap-6 text-xs sm:text-sm font-medium"
            >
              <button
                type="button"
                onClick={() => setSection('player')}
                className={`relative py-2 transition-colors whitespace-nowrap shrink-0 ${
                  section === 'player'
                    ? 'text-white'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                Reproductor
                {section === 'player' && (
                  <span
                    className="absolute bottom-0 left-0 right-0 h-[2px]"
                    style={{ backgroundColor: uiTheme.accent }}
                  />
                )}
              </button>
              <button
                type="button"
                onClick={() => setSection('dashboard')}
                className={`relative py-2 transition-colors whitespace-nowrap shrink-0 ${
                  section === 'dashboard'
                    ? 'text-white'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                Sincronizar &amp; Admin
                {section === 'dashboard' && (
                  <span
                    className="absolute bottom-0 left-0 right-0 h-[2px]"
                    style={{ backgroundColor: uiTheme.accent }}
                  />
                )}
              </button>
            </nav>
          ) : (
            <div className="hidden sm:flex items-center text-xs text-zinc-400 whitespace-nowrap shrink-0">
              <span>Modo invitado</span>
              <span className="mx-1.5 text-zinc-600" aria-hidden="true">
                ·
              </span>
              <span>Solo lectura</span>
            </div>
          )}

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center shrink-0">
            {isGuestMode ? (
              isPreviewGuest ? (
                <button
                  type="button"
                  onClick={() => {
                    window.history.replaceState({}, '', window.location.pathname);
                    setSharePlaylistId('');
                    setHasPortableShare(false);
                    setIsPreviewGuest(false);
                    setDesktopPlayerExpanded(false);
                    setDesktopFullscreen(false);
                    setSection('dashboard');
                  }}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-md border border-white/[0.14] text-xs font-semibold text-white hover:border-white/30 transition-colors whitespace-nowrap"
                >
                  Volver al panel
                </button>
              ) : (
                <span
                  className="text-xs font-medium whitespace-nowrap"
                  style={{ color: uiTheme.accentText }}
                >
                  Escucha compartida
                </span>
              )
            ) : (
              <button
                type="button"
                onClick={handleQuickShareFromHeader}
                className="min-h-[38px] px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
                style={{
                  backgroundColor: uiTheme.accent,
                  color: uiTheme.onAccent,
                }}
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>
                  {copiedQuickShare ? 'Enlace copiado' : 'Compartir URL'}
                </span>
              </button>
            )}
          </div>
        </div>
      </header>
      )}

      <main
        className={`relative z-10 flex-1 min-h-0 ${
          isPlayerViewportLocked ? 'flex flex-col overflow-hidden' : ''
        }`}
      >
        {isGuestMode && sharedLoading ? (
          <div className="max-w-lg mx-auto px-6 py-24 text-center space-y-3">
            <Loader2
              className="w-7 h-7 animate-spin mx-auto"
              style={{ color: uiTheme.accent }}
            />
            <p className="text-sm text-zinc-400">
              Cargando playlist compartida...
            </p>
          </div>
        ) : isGuestMode && sharedError ? (
          <div className="max-w-lg mx-auto px-6 py-24">
            <div className="bg-[#0B0D12]/75 backdrop-blur-xl border border-white/[0.08] rounded-lg p-6 text-center space-y-3">
              <h1 className="font-display text-lg font-semibold text-white">
                Playlist no disponible
              </h1>
              <p className="text-sm text-zinc-400">{sharedError}</p>
            </div>
          </div>
        ) : section === 'dashboard' && !isGuestMode ? (
          <div className={showDesktopBottomBar ? 'lg:pb-24' : ''}>
            <AdminDashboard
              user={user}
              isLoggingIn={isLoggingIn}
              authError={authError}
              playlists={playlists}
              activePlaylist={
                playlists.find((p) => p.id === selectedPlaylistId) || null
              }
              tracks={cloudTracks}
              onLogin={handleLogin}
              onRegister={handleRegister}
              onSignOut={handleSignOut}
              onSelectPlaylist={(id) => setSelectedPlaylistId(id)}
              onRefreshPlaylists={refreshPlaylists}
              onRefreshTracks={refreshTracks}
              onOpenPlayer={() => setSection('player')}
              onPlayTrack={(idx) => {
                const shouldExpand = !isPlaying;
                setCurrentIndex(idx);
                setIsPlaying(true);
                if (shouldExpand) {
                  setDesktopPlayerExpanded(true);
                }
                setSection('player');
              }}
              onPreviewGuest={(playlistId) => {
                const previewUrl = `${window.location.pathname}?share=${encodeURIComponent(
                  playlistId
                )}&preview=1`;
                window.history.replaceState({}, '', previewUrl);
                setSharePlaylistId(playlistId);
                setHasPortableShare(false);
                setIsPreviewGuest(true);
                setDesktopPlayerExpanded(false);
                setSection('player');
              }}
            />
          </div>
        ) : (
          <MinimalPlayer
            playlist={activePlaylist}
            tracks={activeTracks}
            currentTrack={currentTrack}
            currentIndex={currentIndex}
            isPlaying={isPlaying}
            isLoadingAudio={isLoadingAudio}
            audioError={audioError}
            currentTime={currentTime}
            duration={duration}
            volume={volume}
            isMuted={isMuted}
            shuffle={shuffle}
            repeatMode={repeatMode}
            isGuestMode={isGuestMode}
            theme={uiTheme}
            brokenCoverIds={brokenCoverIds}
            desktopPlayerExpanded={desktopPlayerExpanded}
            desktopFullscreen={desktopFullscreen}
            onExpandDesktopPlayer={() => setDesktopPlayerExpanded(true)}
            onMinimizeDesktopPlayer={() => setDesktopPlayerExpanded(false)}
            onEnterDesktopFullscreen={enterDesktopFullscreen}
            onExitDesktopFullscreen={exitDesktopFullscreen}
            onMarkCoverBroken={handleMarkCoverBroken}
            onSelectAndPlayTrack={handleSelectAndPlayTrack}
            onTogglePlay={handleTogglePlay}
            onPrev={handlePrev}
            onNext={handleNext}
            onSeek={handleSeek}
            onVolumeChange={(v) => {
              setVolume(v);
              if (v > 0 && isMuted) setIsMuted(false);
            }}
            onToggleMute={() => setIsMuted((m) => !m)}
            onToggleShuffle={() => setShuffle((s) => !s)}
            onCycleRepeat={() =>
              setRepeatMode((r) =>
                r === 'off' ? 'all' : r === 'all' ? 'one' : 'off'
              )
            }
            onOpenDashboard={
              !isGuestMode ? () => setSection('dashboard') : undefined
            }
          />
        )}
      </main>

      {/* Spotify-style Bottom Playback Bar on Web when Player is Minimized */}
      {showDesktopBottomBar && (
        <DesktopBottomBar
          currentTrack={currentTrack}
          tracksCount={activeTracks.length}
          isPlaying={isPlaying}
          isLoadingAudio={isLoadingAudio}
          currentTime={currentTime}
          duration={duration}
          volume={volume}
          isMuted={isMuted}
          shuffle={shuffle}
          repeatMode={repeatMode}
          theme={extractedTheme}
          brokenCoverIds={brokenCoverIds}
          onMarkCoverBroken={handleMarkCoverBroken}
          onExpand={() => {
            setSection('player');
            setDesktopPlayerExpanded(true);
          }}
          onFullscreen={() => {
            setSection('player');
            enterDesktopFullscreen();
          }}
          onTogglePlay={handleTogglePlay}
          onPrev={handlePrev}
          onNext={handleNext}
          onSeek={handleSeek}
          onVolumeChange={(v) => {
            setVolume(v);
            if (v > 0 && isMuted) setIsMuted(false);
          }}
          onToggleMute={() => setIsMuted((m) => !m)}
          onToggleShuffle={() => setShuffle((s) => !s)}
          onCycleRepeat={() =>
            setRepeatMode((r) =>
              r === 'off' ? 'all' : r === 'all' ? 'one' : 'off'
            )
          }
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
