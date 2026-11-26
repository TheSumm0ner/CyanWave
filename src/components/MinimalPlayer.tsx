import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Disc3,
  Info,
  Keyboard,
  ListMusic,
  Maximize,
  Maximize2,
  Minimize2,
  Music,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  User as UserIcon,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { LibraryViewTab, PlaylistDoc, RepeatMode, TrackItem } from '../types';
import { DEFAULT_ALBUM_ART } from '../lib/id3';
import type { AdaptiveTheme } from '../lib/colorExtract';
import { AmbientBackdrop } from './AmbientBackdrop';
import { MarqueeText } from './MarqueeText';

interface MinimalPlayerProps {
  playlist: PlaylistDoc;
  tracks: TrackItem[];
  currentTrack: TrackItem | null;
  currentIndex: number;
  isPlaying: boolean;
  isLoadingAudio: boolean;
  audioError: string | null;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  shuffle: boolean;
  repeatMode: RepeatMode;
  isGuestMode: boolean;
  theme: AdaptiveTheme;
  brokenCoverIds: Record<string, boolean>;
  desktopPlayerExpanded: boolean;
  desktopFullscreen: boolean;
  onExpandDesktopPlayer: () => void;
  onMinimizeDesktopPlayer: () => void;
  onEnterDesktopFullscreen: () => void;
  onExitDesktopFullscreen: () => void;
  onMarkCoverBroken: (trackId: string) => void;
  onSelectAndPlayTrack: (index: number) => void;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (seconds: number) => void;
  onVolumeChange: (vol: number) => void;
  onToggleMute: () => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onOpenDashboard?: () => void;
}

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

interface BottomPlaybackBarProps {
  currentTrack: TrackItem | null;
  tracksCount: number;
  isPlaying: boolean;
  isLoadingAudio: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  shuffle: boolean;
  repeatMode: RepeatMode;
  theme: AdaptiveTheme;
  brokenCoverIds: Record<string, boolean>;
  onMarkCoverBroken: (trackId: string) => void;
  onExpand: () => void;
  onFullscreen: () => void;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (seconds: number) => void;
  onVolumeChange: (vol: number) => void;
  onToggleMute: () => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
}

export const DesktopBottomBar: React.FC<BottomPlaybackBarProps> = ({
  currentTrack,
  tracksCount,
  isPlaying,
  isLoadingAudio,
  currentTime,
  duration,
  volume,
  isMuted,
  shuffle,
  repeatMode,
  theme,
  brokenCoverIds,
  onMarkCoverBroken,
  onExpand,
  onFullscreen,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onToggleShuffle,
  onCycleRepeat,
}) => {
  if (!currentTrack) return null;

  const effectiveDuration =
    duration > 0 ? duration : currentTrack.duration || 0;
  const progressPct =
    effectiveDuration > 0
      ? Math.min(100, Math.max(0, (currentTime / effectiveDuration) * 100))
      : 0;
  const hasCustomCover = Boolean(
    currentTrack.albumArt && !brokenCoverIds[currentTrack.id]
  );
  const coverSrc = hasCustomCover ? currentTrack.albumArt : DEFAULT_ALBUM_ART;

  return (
    <div
      role="region"
      aria-label="Barra de reproducción"
      className="hidden lg:flex fixed bottom-0 left-0 right-0 z-30 h-[84px] border-t border-white/[0.1] px-6 items-center justify-between gap-6 backdrop-blur-xl"
      style={{ backgroundColor: 'rgba(6, 8, 12, 0.78)' }}
    >
      {/* Left: Cover + Track Identity + Expand Trigger */}
      <button
        type="button"
        onClick={onExpand}
        aria-label="Abrir reproductor completo"
        className="flex items-center gap-3.5 min-w-0 w-[30%] max-w-[340px] text-left group cursor-pointer"
      >
        <div
          className="relative w-13 h-13 rounded-[4px] overflow-hidden border shrink-0 transition-colors"
          style={{
            borderColor: hasCustomCover
              ? theme.accentBorder
              : 'rgba(255, 255, 255, 0.12)',
            backgroundColor: theme.canvasBg,
          }}
        >
          <img
            src={coverSrc}
            alt={currentTrack.title}
            referrerPolicy="no-referrer"
            onError={() => {
              if (hasCustomCover) onMarkCoverBroken(currentTrack.id);
            }}
            className="w-full h-full object-cover"
          />
        </div>
        <div className="min-w-0 flex-1">
          <MarqueeText
            as="p"
            text={currentTrack.title}
            className="text-sm font-semibold text-white group-hover:underline"
          />
          <MarqueeText
            as="p"
            text={currentTrack.artist || 'Artista desconocido'}
            className="text-xs mt-0.5"
            style={{ color: theme.accentText }}
          />
        </div>
        <ChevronUp className="w-4 h-4 text-zinc-400 group-hover:text-white shrink-0" />
      </button>

      {/* Center: Transport Controls + Precision Seekbar */}
      <div className="flex-1 max-w-[540px] flex flex-col items-center gap-1.5">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onToggleShuffle}
            aria-label={shuffle ? 'Desactivar aleatorio' : 'Activar aleatorio'}
            aria-pressed={shuffle}
            className="min-h-[36px] min-w-[36px] rounded-md flex items-center justify-center transition-colors"
            style={
              shuffle
                ? { color: theme.accentText, backgroundColor: theme.accentSoftBg }
                : { color: '#9CA3AF' }
            }
          >
            <Shuffle className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onPrev}
            disabled={tracksCount === 0}
            aria-label="Canción anterior"
            className="min-h-[36px] min-w-[36px] rounded-md flex items-center justify-center text-zinc-200 hover:text-white transition-colors disabled:opacity-30"
          >
            <SkipBack className="w-4 h-4 fill-current" />
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            disabled={tracksCount === 0}
            aria-label={isPlaying ? 'Pausar' : 'Reproducir'}
            className="w-9 h-9 rounded-full flex items-center justify-center active:scale-95 transition-transform disabled:opacity-35 cursor-pointer"
            style={{
              backgroundColor: theme.accent,
              color: theme.onAccent,
            }}
          >
            {isPlaying ? (
              <Pause className="w-4 h-4 fill-current" />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" />
            )}
          </button>

          <button
            type="button"
            onClick={onNext}
            disabled={tracksCount === 0}
            aria-label="Siguiente canción"
            className="min-h-[36px] min-w-[36px] rounded-md flex items-center justify-center text-zinc-200 hover:text-white transition-colors disabled:opacity-30"
          >
            <SkipForward className="w-4 h-4 fill-current" />
          </button>

          <button
            type="button"
            onClick={onCycleRepeat}
            aria-label={`Repetir: ${repeatMode}`}
            className="min-h-[36px] min-w-[36px] rounded-md flex items-center justify-center transition-colors"
            style={
              repeatMode !== 'off'
                ? { color: theme.accentText, backgroundColor: theme.accentSoftBg }
                : { color: '#9CA3AF' }
            }
          >
            {repeatMode === 'one' ? (
              <Repeat1 className="w-3.5 h-3.5" />
            ) : (
              <Repeat className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        <div className="w-full flex items-center gap-2.5">
          <span className="text-[11px] font-mono-tabular text-zinc-400 w-10 text-right shrink-0">
            {formatTime(currentTime)}
          </span>
          <input
            type="range"
            min={0}
            max={effectiveDuration || 100}
            step={0.25}
            value={Math.min(currentTime, effectiveDuration || 100)}
            onChange={(e) => onSeek(parseFloat(e.target.value))}
            aria-label="Progreso de reproducción"
            className="player-slider flex-1"
            style={{
              background: `linear-gradient(to right, ${theme.accent} ${progressPct}%, #232834 ${progressPct}%)`,
              height: '3px',
              borderRadius: '2px',
            }}
          />
          <span className="text-[11px] font-mono-tabular text-zinc-400 w-10 shrink-0">
            {isLoadingAudio ? '...' : formatTime(effectiveDuration)}
          </span>
        </div>
      </div>

      {/* Right: Volume & Expand Button */}
      <div className="flex items-center justify-end gap-3 w-[30%] max-w-[300px]">
        <button
          type="button"
          onClick={onToggleMute}
          aria-label={isMuted ? 'Activar sonido' : 'Silenciar'}
          className="min-h-[38px] min-w-[38px] flex items-center justify-center text-zinc-400 hover:text-white transition-colors"
        >
          {isMuted || volume === 0 ? (
            <VolumeX className="w-4 h-4" />
          ) : (
            <Volume2 className="w-4 h-4" />
          )}
        </button>
        <input
          type="range"
          min={0}
          max={1}
          step={0.02}
          value={isMuted ? 0 : volume}
          onChange={(e) => onVolumeChange(parseFloat(e.target.value))}
          aria-label="Volumen"
          className="player-slider w-24"
          style={{
            background: `linear-gradient(to right, ${theme.accent} ${
              (isMuted ? 0 : volume) * 100
            }%, #232834 ${(isMuted ? 0 : volume) * 100}%)`,
            height: '3px',
            borderRadius: '2px',
          }}
        />
        <button
          type="button"
          onClick={onExpand}
          title="Expandir reproductor (E)"
          aria-label="Expandir reproductor"
          className="min-h-[38px] px-3 py-1.5 rounded-md border border-white/[0.12] text-xs font-medium text-zinc-200 hover:text-white hover:border-white/30 transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
        >
          <Maximize2 className="w-3.5 h-3.5" style={{ color: theme.accentText }} />
          <span>Expandir</span>
        </button>
        <button
          type="button"
          onClick={onFullscreen}
          title="Reproducir a pantalla completa (F)"
          aria-label="Reproducir a pantalla completa"
          className="min-h-[38px] min-w-[38px] rounded-md border border-white/[0.12] text-zinc-200 hover:text-white hover:border-white/30 transition-colors flex items-center justify-center cursor-pointer"
        >
          <Maximize className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};

export const MinimalPlayer: React.FC<MinimalPlayerProps> = ({
  playlist,
  tracks,
  currentTrack,
  currentIndex,
  isPlaying,
  isLoadingAudio,
  audioError,
  currentTime,
  duration,
  volume,
  isMuted,
  shuffle,
  repeatMode,
  isGuestMode,
  theme,
  brokenCoverIds,
  desktopPlayerExpanded,
  desktopFullscreen,
  onExpandDesktopPlayer,
  onMinimizeDesktopPlayer,
  onEnterDesktopFullscreen,
  onExitDesktopFullscreen,
  onMarkCoverBroken,
  onSelectAndPlayTrack,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onToggleShuffle,
  onCycleRepeat,
  onOpenDashboard,
}) => {
  const [libraryTab, setLibraryTab] = useState<LibraryViewTab>('queue');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedAlbumFilter, setSelectedAlbumFilter] = useState<string | null>(null);
  const [selectedArtistFilter, setSelectedArtistFilter] = useState<string | null>(null);
  const [showMetadataDrawer, setShowMetadataDrawer] = useState(false);
  const [mobilePlaylistOpen, setMobilePlaylistOpen] = useState(false);
  const [fullscreenControlsVisible, setFullscreenControlsVisible] = useState(true);
  const [showExpandedShortcutsToast, setShowExpandedShortcutsToast] =
    useState(false);
  const idleTimeoutRef = useRef<number | null>(null);

  const wakeFullscreenControls = useCallback(() => {
    setFullscreenControlsVisible(true);
    if (idleTimeoutRef.current !== null) {
      window.clearTimeout(idleTimeoutRef.current);
    }
    idleTimeoutRef.current = window.setTimeout(() => {
      setFullscreenControlsVisible(false);
    }, 3000);
  }, []);

  useEffect(() => {
    if (!desktopPlayerExpanded || desktopFullscreen) {
      setShowExpandedShortcutsToast(false);
      return;
    }
    setShowExpandedShortcutsToast(true);
    const timer = window.setTimeout(() => {
      setShowExpandedShortcutsToast(false);
    }, 6000);
    return () => window.clearTimeout(timer);
  }, [desktopPlayerExpanded, desktopFullscreen]);

  useEffect(() => {
    if (!desktopFullscreen) {
      if (idleTimeoutRef.current !== null) {
        window.clearTimeout(idleTimeoutRef.current);
        idleTimeoutRef.current = null;
      }
      setFullscreenControlsVisible(true);
      return;
    }

    wakeFullscreenControls();
    const onKeyActivity = () => wakeFullscreenControls();
    window.addEventListener('keydown', onKeyActivity);
    return () => {
      window.removeEventListener('keydown', onKeyActivity);
      if (idleTimeoutRef.current !== null) {
        window.clearTimeout(idleTimeoutRef.current);
        idleTimeoutRef.current = null;
      }
    };
  }, [desktopFullscreen, wakeFullscreenControls]);

  const effectiveDuration =
    duration > 0 ? duration : currentTrack?.duration || 0;
  const progressPct =
    effectiveDuration > 0
      ? Math.min(100, Math.max(0, (currentTime / effectiveDuration) * 100))
      : 0;

  const filteredTracks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tracks
      .map((track, idx) => ({ track, idx }))
      .filter(({ track }) => {
        if (selectedAlbumFilter && track.album !== selectedAlbumFilter) {
          return false;
        }
        if (selectedArtistFilter && track.artist !== selectedArtistFilter) {
          return false;
        }
        if (!q) return true;
        return (
          track.title.toLowerCase().includes(q) ||
          track.artist.toLowerCase().includes(q) ||
          track.album.toLowerCase().includes(q) ||
          (track.genre || '').toLowerCase().includes(q)
        );
      });
  }, [tracks, searchQuery, selectedAlbumFilter, selectedArtistFilter]);

  const albums = useMemo(() => {
    const map = new Map<
      string,
      { album: string; artist: string; cover: string; count: number; firstIdx: number }
    >();
    tracks.forEach((t, idx) => {
      const key = t.album || 'Sencillo';
      const cover =
        t.albumArt && !brokenCoverIds[t.id] ? t.albumArt : DEFAULT_ALBUM_ART;
      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          album: key,
          artist: t.artist || 'Artista desconocido',
          cover,
          count: 1,
          firstIdx: idx,
        });
      } else {
        existing.count += 1;
        if (existing.cover === DEFAULT_ALBUM_ART && cover !== DEFAULT_ALBUM_ART) {
          existing.cover = cover;
        }
      }
    });
    return Array.from(map.values());
  }, [tracks, brokenCoverIds]);

  const artists = useMemo(() => {
    const map = new Map<
      string,
      { artist: string; albums: Set<string>; count: number; firstIdx: number }
    >();
    tracks.forEach((t, idx) => {
      const key = t.artist || 'Artista desconocido';
      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          artist: key,
          albums: new Set([t.album || 'Sencillo']),
          count: 1,
          firstIdx: idx,
        });
      } else {
        existing.count += 1;
        existing.albums.add(t.album || 'Sencillo');
      }
    });
    return Array.from(map.values());
  }, [tracks]);

  const hasCustomCover = Boolean(
    currentTrack && currentTrack.albumArt && !brokenCoverIds[currentTrack.id]
  );
  const activeCoverSrc =
    hasCustomCover && currentTrack ? currentTrack.albumArt : DEFAULT_ALBUM_ART;

  const metaParts = currentTrack
    ? [currentTrack.year || null, currentTrack.genre || null].filter(Boolean)
    : [];

  // Reusable Tracklist / Library Browser body for both Web Tracklist and Mobile Playlist Drawer
  const renderLibraryBrowser = (onTrackChosen: (index: number) => void, isMobileDrawer: boolean) => (
    <div className="flex flex-col h-full min-h-0">
      {/* Header Tabs */}
      <div className="border-b border-white/[0.08] shrink-0">
        <div className="px-4 sm:px-6 flex items-center justify-between gap-4 border-b border-white/[0.06]">
          <div className="flex items-center gap-5 sm:gap-6 overflow-x-auto">
            {(
              [
                { id: 'queue', label: 'Tracklist', Icon: ListMusic },
                { id: 'albums', label: 'Álbumes', Icon: Disc3 },
                { id: 'artists', label: 'Artistas', Icon: UserIcon },
              ] as const
            ).map(({ id, label, Icon }) => {
              const active = libraryTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setLibraryTab(id)}
                  className={`relative min-h-[48px] py-3 text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                    active ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Icon
                    className="w-3.5 h-3.5"
                    style={active ? { color: theme.accentText } : undefined}
                  />
                  <span>{label}</span>
                  {active && (
                    <span
                      className="absolute bottom-0 left-0 right-0 h-[2px]"
                      style={{ backgroundColor: theme.accent }}
                    />
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!isGuestMode && onOpenDashboard && (
              <button
                type="button"
                onClick={() => {
                  if (isMobileDrawer) setMobilePlaylistOpen(false);
                  onOpenDashboard();
                }}
                className="min-h-[36px] px-3 py-1.5 rounded-md border border-white/[0.1] text-xs font-medium text-zinc-300 hover:text-white hover:border-white/25 transition-colors flex items-center gap-2 whitespace-nowrap"
              >
                <SlidersHorizontal
                  className="w-3.5 h-3.5"
                  style={{ color: theme.accentText }}
                />
                <span className="hidden sm:inline">Gestionar lista</span>
                <span className="sm:hidden">Editar</span>
              </button>
            )}

            {isMobileDrawer && (
              <button
                type="button"
                onClick={() => setMobilePlaylistOpen(false)}
                aria-label="Cerrar playlist y volver al reproductor"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-md border border-white/[0.12] text-zinc-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Filter Bar */}
        <div className="px-4 sm:px-6 py-3 flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filtrar por canción, artista, álbum o género..."
              className="w-full min-h-[40px] pl-9 pr-3 py-1.5 rounded-md border border-white/[0.09] text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-white/30"
              style={{ backgroundColor: theme.recessedBg }}
            />
          </div>

          {(selectedAlbumFilter || selectedArtistFilter) && (
            <button
              type="button"
              onClick={() => {
                setSelectedAlbumFilter(null);
                setSelectedArtistFilter(null);
              }}
              className="min-h-[40px] px-3.5 py-1.5 rounded-md border text-xs font-medium whitespace-nowrap transition-colors"
              style={{
                backgroundColor: theme.accentSoftBg,
                borderColor: theme.accentBorder,
                color: theme.accentText,
              }}
            >
              Mostrar todas ({tracks.length})
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Content */}
      <div className="flex-1 min-h-0 overflow-y-auto">
        {tracks.length === 0 ? (
          <div className="h-full min-h-[180px] flex flex-col items-center justify-center text-center p-10 space-y-3">
            <Music className="w-8 h-8 text-zinc-600" />
            <h2 className="font-display text-base font-medium text-white">
              No hay pistas en esta playlist
            </h2>
            <p className="text-sm text-zinc-400 max-w-sm">
              {isGuestMode
                ? 'El administrador todavía no ha añadido canciones a esta lista.'
                : 'Abre Sincronizar & Admin para conectar un enlace MP3 o una librería de Archive.org.'}
            </p>
          </div>
        ) : libraryTab === 'queue' ? (
          filteredTracks.length === 0 ? (
            <div className="p-10 text-center text-sm text-zinc-400">
              Sin coincidencias para tu búsqueda.
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {filteredTracks.map(({ track, idx }) => {
                const isCurrent = idx === currentIndex;
                const thumb =
                  track.albumArt && !brokenCoverIds[track.id]
                    ? track.albumArt
                    : DEFAULT_ALBUM_ART;

                return (
                  <button
                    key={track.id}
                    type="button"
                    onClick={() => onTrackChosen(idx)}
                    className="relative w-full text-left px-4 sm:px-6 py-3.5 min-h-[64px] flex items-center gap-3.5 transition-colors hover:bg-white/[0.03] cursor-pointer"
                    style={
                      isCurrent
                        ? { backgroundColor: theme.accentSoftBg }
                        : undefined
                    }
                  >
                    {isCurrent && (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-0 bottom-0 w-[3px]"
                        style={{ backgroundColor: theme.accent }}
                      />
                    )}

                    <div className="w-7 text-center shrink-0">
                      {isCurrent ? (
                        <div
                          className="inline-flex items-end gap-0.5 h-3.5"
                          aria-hidden="true"
                        >
                          <span
                            className={`w-0.5 h-2.5 ${
                              isPlaying ? 'animate-wave-1' : ''
                            }`}
                            style={{ backgroundColor: theme.accent }}
                          />
                          <span
                            className={`w-0.5 h-3.5 ${
                              isPlaying ? 'animate-wave-2' : ''
                            }`}
                            style={{ backgroundColor: theme.accent }}
                          />
                          <span
                            className={`w-0.5 h-2 ${
                              isPlaying ? 'animate-wave-3' : ''
                            }`}
                            style={{ backgroundColor: theme.accent }}
                          />
                        </div>
                      ) : (
                        <span className="text-xs font-mono-tabular text-zinc-500">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                      )}
                    </div>

                    <img
                      src={thumb}
                      alt={`Carátula de ${track.title}`}
                      referrerPolicy="no-referrer"
                      onError={() => onMarkCoverBroken(track.id)}
                      className="w-11 h-11 rounded-[3px] object-cover border border-white/[0.1] shrink-0 bg-[#07090D]"
                    />

                    <div className="min-w-0 flex-1">
                      <MarqueeText
                        as="p"
                        text={track.title}
                        className="text-sm font-medium"
                        style={{
                          color: isCurrent ? theme.accentText : '#FFFFFF',
                        }}
                      />
                      <MarqueeText
                        as="p"
                        text={[
                          track.artist || 'Artista desconocido',
                          track.album || 'Sencillo',
                          track.year || '',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                        className="text-xs text-zinc-400 mt-0.5"
                      />
                    </div>

                    <div className="shrink-0 text-right">
                      <span className="text-xs font-mono-tabular text-zinc-400 block">
                        {track.duration > 0
                          ? formatTime(track.duration)
                          : '--:--'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )
        ) : libraryTab === 'albums' ? (
          <div className="p-4 sm:p-6 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-5">
            {albums.map((alb) => (
              <button
                key={alb.album}
                type="button"
                onClick={() => {
                  setSelectedArtistFilter(null);
                  setSelectedAlbumFilter(alb.album);
                  setLibraryTab('queue');
                  onTrackChosen(alb.firstIdx);
                }}
                className="text-left group space-y-2.5 cursor-pointer"
              >
                <div className="aspect-square rounded-[4px] bg-[#07090D] border border-white/[0.09] group-hover:border-white/30 overflow-hidden transition-colors">
                  <img
                    src={alb.cover}
                    alt={alb.album}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                  />
                </div>
                <div className="min-w-0">
                  <MarqueeText
                    as="p"
                    text={alb.album}
                    className="text-sm font-medium text-white"
                  />
                  <MarqueeText
                    as="p"
                    text={`${alb.artist} · ${alb.count} ${
                      alb.count === 1 ? 'pista' : 'pistas'
                    }`}
                    className="text-xs text-zinc-400 mt-0.5"
                  />
                </div>
              </button>
            ))}
          </div>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {artists.map((art) => (
              <button
                key={art.artist}
                type="button"
                onClick={() => {
                  setSelectedAlbumFilter(null);
                  setSelectedArtistFilter(art.artist);
                  setLibraryTab('queue');
                  onTrackChosen(art.firstIdx);
                }}
                className="w-full text-left px-4 sm:px-6 py-3.5 min-h-[62px] flex items-center justify-between hover:bg-white/[0.03] transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-9 h-9 rounded-[4px] bg-white/[0.04] border border-white/[0.08] flex items-center justify-center text-zinc-300 shrink-0">
                    <UserIcon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <MarqueeText
                      as="p"
                      text={art.artist}
                      className="text-sm font-medium text-white"
                    />
                    <p className="text-xs text-zinc-400 mt-0.5">
                      {art.albums.size}{' '}
                      {art.albums.size === 1 ? 'álbum' : 'álbumes'} ·{' '}
                      {art.count}{' '}
                      {art.count === 1 ? 'canción' : 'canciones'}
                    </p>
                  </div>
                </div>
                <span
                  className="text-xs font-medium shrink-0 ml-3"
                  style={{ color: theme.accentText }}
                >
                  Reproducir
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* =================================================================== */}
      {/* MOBILE VIEW (< lg): Classic Full-Screen Handheld Music Player        */}
      {/* Edge-to-edge over ambient album art backdrop, zero CyanWave banner  */}
      {/* =================================================================== */}
      <div className="lg:hidden flex-1 min-h-0 flex flex-col overflow-hidden">
        <div className="relative flex-1 min-h-0 overflow-hidden flex flex-col justify-between bg-transparent">
          {/* Center Cover & Track Info Stage (adapts cleanly across phones & tablets) */}
          <div className="flex-1 min-h-0 px-5 sm:px-8 py-4 sm:py-6 md:py-8 flex flex-col items-center justify-center overflow-hidden">
            <div className="w-full max-w-[540px] md:max-w-[600px] mx-auto flex flex-col items-center gap-4 sm:gap-5 md:gap-6 min-h-0">
              <div
                className="relative w-[clamp(140px,36dvh,340px)] max-w-[74vw] sm:max-w-[340px] aspect-square shrink-0 rounded-[6px] overflow-hidden border transition-colors duration-300 shadow-[0_20px_56px_rgba(0,0,0,0.58)]"
                style={{
                  backgroundColor: 'rgba(6, 8, 12, 0.5)',
                  borderColor: hasCustomCover
                    ? theme.accentBorder
                    : 'rgba(255, 255, 255, 0.12)',
                }}
              >
                <img
                  src={activeCoverSrc}
                  alt={
                    currentTrack
                      ? hasCustomCover
                        ? `Carátula de ${currentTrack.album || currentTrack.title}`
                        : `CD estándar para ${currentTrack.title}`
                      : 'Disco compacto predeterminado'
                  }
                  referrerPolicy="no-referrer"
                  onError={() => {
                    if (currentTrack && hasCustomCover) {
                      onMarkCoverBroken(currentTrack.id);
                    }
                  }}
                  className="w-full h-full object-cover block"
                />
              </div>

              <div className="w-full flex items-end justify-between gap-3 min-w-0 shrink-0 drop-shadow-[0_2px_10px_rgba(0,0,0,0.65)]">
                <div className="space-y-0.5 sm:space-y-1 min-w-0 flex-1">
                  <MarqueeText
                    as="h1"
                    text={currentTrack ? currentTrack.title : 'Sin pista seleccionada'}
                    className="font-display text-lg sm:text-xl md:text-2xl font-semibold tracking-tight text-white"
                  />

                  {/* Always keep two-line Artist / Album layout on mobile & tablet */}
                  <MarqueeText
                    as="p"
                    text={
                      currentTrack
                        ? currentTrack.artist || 'Artista desconocido'
                        : 'Abre la playlist para elegir música'
                    }
                    className="text-sm sm:text-base font-medium transition-colors duration-300"
                    style={{ color: theme.accentText }}
                  />
                  <MarqueeText
                    as="p"
                    text={currentTrack ? currentTrack.album || 'Sencillo' : '—'}
                    className="text-xs sm:text-sm text-zinc-200/90"
                  />

                  {metaParts.length > 0 && (
                    <MarqueeText
                      as="p"
                      text={metaParts.join(' · ')}
                      className="font-mono-tabular text-[11px] sm:text-xs text-zinc-200/75 pt-0.5"
                    />
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {!isGuestMode && onOpenDashboard && (
                    <button
                      type="button"
                      onClick={onOpenDashboard}
                      aria-label="Gestionar playlists"
                      title="Gestionar playlists"
                      className="min-h-[40px] min-w-[40px] px-2.5 py-1.5 rounded-md border border-white/[0.14] bg-black/25 text-zinc-200 hover:text-white hover:border-white/30 transition-colors shrink-0 flex items-center justify-center"
                    >
                      <SlidersHorizontal
                        className="w-4 h-4"
                        style={{ color: theme.accentText }}
                      />
                    </button>
                  )}
                  {currentTrack && (
                    <button
                      type="button"
                      onClick={() => setShowMetadataDrawer(true)}
                      aria-label="Ver información de la canción"
                      className="min-h-[40px] min-w-[40px] px-2.5 py-1.5 rounded-md border border-white/[0.14] bg-black/25 text-zinc-200 hover:text-white hover:border-white/30 transition-colors shrink-0 flex items-center justify-center"
                    >
                      <Info className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {audioError && (
                <div
                  role="alert"
                  className="w-full px-3 py-2 rounded-md bg-red-950/50 border border-red-800/60 text-xs text-red-200 shrink-0 truncate"
                >
                  {audioError}
                </div>
              )}
            </div>
          </div>

          {/* Mobile Controls Deck + Playlist Navigation Button cleanly separated below seekbar */}
          <div
            className="shrink-0 border-t border-white/[0.08] px-4 sm:px-8 py-3 sm:py-4 backdrop-blur-xl"
            style={{ backgroundColor: 'rgba(6, 8, 12, 0.52)' }}
          >
            <div className="w-full max-w-[540px] md:max-w-[600px] mx-auto space-y-2.5 sm:space-y-3">
            {/* Seekbar / Timeline */}
            <div className="w-full min-w-0 space-y-1">
              <input
                type="range"
                min={0}
                max={effectiveDuration || 100}
                step={0.25}
                value={Math.min(currentTime, effectiveDuration || 100)}
                onChange={(e) => onSeek(parseFloat(e.target.value))}
                disabled={!currentTrack}
                aria-label="Progreso de reproducción"
                className="player-slider block w-full min-w-0 disabled:opacity-35"
                style={{
                  background: `linear-gradient(to right, ${theme.accent} ${progressPct}%, #232834 ${progressPct}%)`,
                  height: '3px',
                  borderRadius: '2px',
                }}
              />
              <div className="flex items-center justify-between text-[11px] font-mono-tabular text-zinc-400">
                <span>{formatTime(currentTime)}</span>
                <span>
                  {isLoadingAudio ? 'Cargando...' : formatTime(effectiveDuration)}
                </span>
              </div>
            </div>

            {/* Transport Row */}
            <div className="flex items-center justify-between gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={onToggleShuffle}
                aria-label={shuffle ? 'Desactivar aleatorio' : 'Activar aleatorio'}
                aria-pressed={shuffle}
                className="min-h-[42px] min-w-[42px] rounded-md flex items-center justify-center transition-colors"
                style={
                  shuffle
                    ? { color: theme.accentText, backgroundColor: theme.accentSoftBg }
                    : { color: '#9CA3AF' }
                }
              >
                <Shuffle className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={onPrev}
                disabled={tracks.length === 0}
                aria-label="Canción anterior"
                className="min-h-[42px] min-w-[42px] rounded-md flex items-center justify-center text-zinc-200 hover:text-white transition-colors disabled:opacity-30"
              >
                <SkipBack className="w-5 h-5 fill-current" />
              </button>

              <button
                type="button"
                onClick={onTogglePlay}
                disabled={tracks.length === 0}
                aria-label={isPlaying ? 'Pausar' : 'Reproducir'}
                className="w-12 h-12 sm:w-14 sm:h-14 rounded-full flex items-center justify-center active:scale-95 transition-transform disabled:opacity-35"
                style={{
                  backgroundColor: theme.accent,
                  color: theme.onAccent,
                }}
              >
                {isPlaying ? (
                  <Pause className="w-5 h-5 sm:w-6 sm:h-6 fill-current" />
                ) : (
                  <Play className="w-5 h-5 sm:w-6 sm:h-6 fill-current ml-0.5" />
                )}
              </button>

              <button
                type="button"
                onClick={onNext}
                disabled={tracks.length === 0}
                aria-label="Siguiente canción"
                className="min-h-[42px] min-w-[42px] rounded-md flex items-center justify-center text-zinc-200 hover:text-white transition-colors disabled:opacity-30"
              >
                <SkipForward className="w-5 h-5 fill-current" />
              </button>

              <button
                type="button"
                onClick={onCycleRepeat}
                aria-label={`Repetir: ${repeatMode}`}
                className="min-h-[42px] min-w-[42px] rounded-md flex items-center justify-center transition-colors"
                style={
                  repeatMode !== 'off'
                    ? { color: theme.accentText, backgroundColor: theme.accentSoftBg }
                    : { color: '#9CA3AF' }
                }
              >
                {repeatMode === 'one' ? (
                  <Repeat1 className="w-4 h-4" />
                ) : (
                  <Repeat className="w-4 h-4" />
                )}
              </button>
            </div>

            {/* Volume + Playlist Navigation Button right alongside controls */}
            <div className="flex items-center justify-between gap-2.5 pt-2 border-t border-white/[0.06]">
              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                <button
                  type="button"
                  onClick={onToggleMute}
                  aria-label={isMuted ? 'Activar sonido' : 'Silenciar'}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center text-zinc-400 hover:text-white transition-colors shrink-0"
                >
                  {isMuted || volume === 0 ? (
                    <VolumeX className="w-4 h-4" />
                  ) : (
                    <Volume2 className="w-4 h-4" />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={isMuted ? 0 : volume}
                  onChange={(e) => onVolumeChange(parseFloat(e.target.value))}
                  aria-label="Volumen"
                  className="player-slider flex-1 min-w-0 w-full max-w-[140px]"
                  style={{
                    background: `linear-gradient(to right, ${theme.accent} ${
                      (isMuted ? 0 : volume) * 100
                    }%, #232834 ${(isMuted ? 0 : volume) * 100}%)`,
                    height: '3px',
                    borderRadius: '2px',
                  }}
                />
              </div>

              <button
                type="button"
                onClick={() => setMobilePlaylistOpen(true)}
                aria-label="Abrir navegación de la playlist"
                className="min-h-[40px] sm:min-h-[44px] px-3 py-1.5 rounded-md border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                style={{
                  borderColor: theme.accentBorder,
                  backgroundColor: theme.accentSoftBg,
                  color: theme.accentText,
                }}
              >
                <ListMusic className="w-4 h-4" />
                <span>Playlist ({tracks.length})</span>
              </button>
            </div>
            </div>
          </div>

          {/* In-Card Track Info Overlay (vertical single-column stack with full line wrapping) */}
          {showMetadataDrawer && currentTrack && (
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Información de la canción"
              className="absolute inset-0 z-20 flex flex-col justify-center p-4 sm:p-6 bg-[#04060A]"
            >
              <AmbientBackdrop
                coverSrc={activeCoverSrc}
                hasCustomCover={hasCustomCover}
                className="absolute inset-0 z-0"
              />
              <div className="relative z-10 max-h-full w-full max-w-[540px] md:max-w-[600px] mx-auto flex flex-col rounded-lg p-5 border border-white/[0.1] bg-[#07090D]/78 backdrop-blur-xl shadow-[0_24px_60px_rgba(0,0,0,0.65)]">
                <div className="flex items-center justify-between gap-3 pb-3.5 border-b border-white/[0.08] shrink-0">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-[5px] overflow-hidden border border-white/[0.14] shrink-0 bg-black/40">
                      <img
                        src={activeCoverSrc}
                        alt={
                          hasCustomCover
                            ? `Carátula de ${currentTrack.album || currentTrack.title}`
                            : `CD estándar para ${currentTrack.title}`
                        }
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover block"
                      />
                    </div>
                    <p className="font-display text-base sm:text-lg font-semibold text-white truncate">
                      Información de la pista
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowMetadataDrawer(false)}
                    aria-label="Cerrar información"
                    className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-md border border-white/[0.12] text-zinc-300 hover:text-white shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <dl className="flex-1 min-h-0 py-1 divide-y divide-white/[0.07] overflow-y-auto overscroll-contain">
                  <div className="py-3 space-y-1 min-w-0">
                    <dt className="text-[13px] sm:text-sm text-zinc-400">Título</dt>
                    <dd className="text-base sm:text-[17px] text-white font-medium leading-snug whitespace-normal break-words">
                      {currentTrack.title || 'Pista sin título'}
                    </dd>
                  </div>

                  <div className="py-3 space-y-1 min-w-0">
                    <dt className="text-[13px] sm:text-sm text-zinc-400">Artista</dt>
                    <dd
                      className="text-base sm:text-[17px] font-medium leading-snug whitespace-normal break-words"
                      style={{ color: theme.accentText }}
                    >
                      {currentTrack.artist || 'Artista desconocido'}
                    </dd>
                  </div>

                  <div className="py-3 space-y-1 min-w-0">
                    <dt className="text-[13px] sm:text-sm text-zinc-400">Álbum</dt>
                    <dd className="text-base sm:text-[17px] text-zinc-100 leading-snug whitespace-normal break-words">
                      {currentTrack.album || 'Sencillo'}
                    </dd>
                  </div>

                  <div className="py-3 space-y-1 min-w-0">
                    <dt className="text-[13px] sm:text-sm text-zinc-400">Año</dt>
                    <dd className="text-base sm:text-[17px] text-zinc-100 font-mono-tabular leading-snug">
                      {currentTrack.year || 'No especificado'}
                    </dd>
                  </div>

                  <div className="py-3 space-y-1 min-w-0">
                    <dt className="text-[13px] sm:text-sm text-zinc-400">Género</dt>
                    <dd className="text-base sm:text-[17px] text-zinc-100 leading-snug whitespace-normal break-words">
                      {currentTrack.genre || 'No especificado'}
                    </dd>
                  </div>

                  <div className="py-3 space-y-1 min-w-0">
                    <dt className="text-[13px] sm:text-sm text-zinc-400">Duración</dt>
                    <dd className="text-base sm:text-[17px] text-zinc-100 font-mono-tabular leading-snug">
                      {effectiveDuration > 0 ? formatTime(effectiveDuration) : '—'}
                    </dd>
                  </div>

                  <div className="py-3 space-y-1 min-w-0">
                    <dt className="text-[13px] sm:text-sm text-zinc-400">
                      Lista de reproducción
                    </dt>
                    <dd className="text-base sm:text-[17px] text-zinc-100 leading-snug whitespace-normal break-words">
                      {playlist.name}
                      {tracks.length > 0 && currentIndex >= 0 && (
                        <span className="block text-[13px] font-mono-tabular text-zinc-400 mt-1">
                          Pista {String(currentIndex + 1).padStart(2, '0')} de{' '}
                          {String(tracks.length).padStart(2, '0')}
                        </span>
                      )}
                    </dd>
                  </div>

                  {playlist.description?.trim() && (
                    <div className="py-3 space-y-1 min-w-0">
                      <dt className="text-[13px] sm:text-sm text-zinc-400">Descripción</dt>
                      <dd className="text-sm sm:text-[15px] text-zinc-200 leading-relaxed whitespace-pre-line break-words">
                        {playlist.description.trim()}
                      </dd>
                    </div>
                  )}
                </dl>

                <div className="pt-3 border-t border-white/[0.08] shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowMetadataDrawer(false)}
                    className="min-h-[44px] w-full rounded-md border border-white/[0.14] text-sm font-semibold text-white bg-black/45 hover:bg-white/[0.08] transition-colors"
                  >
                    Volver al reproductor
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Mobile Slide-Over Playlist Navigation Overlay (scroll strictly inside playlist) */}
        {mobilePlaylistOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Navegación de la playlist"
            className="fixed inset-0 z-50 flex flex-col bg-[#04060A]"
          >
            <AmbientBackdrop
              coverSrc={activeCoverSrc}
              hasCustomCover={hasCustomCover}
              className="absolute inset-0 z-0"
            />
            <div className="relative z-10 flex-1 min-h-0 flex flex-col bg-[#06080C]/62 backdrop-blur-xl">
              <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
                <div className="min-w-0 flex-1">
                  <MarqueeText
                    as="p"
                    text={playlist.name}
                    className="font-display text-base font-semibold text-white"
                  />
                  <p className="font-mono-tabular text-xs text-zinc-400">
                    {tracks.length} {tracks.length === 1 ? 'pista' : 'pistas'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setMobilePlaylistOpen(false)}
                  className="min-h-[40px] px-3 py-1.5 rounded-md border border-white/[0.12] text-xs font-medium text-zinc-200 flex items-center gap-1.5 shrink-0"
                >
                  <ChevronDown className="w-4 h-4" />
                  <span>Reproductor</span>
                </button>
              </div>

              <div className="flex-1 min-h-0 flex flex-col">
                {renderLibraryBrowser((idx) => {
                  onSelectAndPlayTrack(idx);
                  setMobilePlaylistOpen(false);
                }, true)}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* =================================================================== */}
      {/* DESKTOP / WEB VIEW (>= lg): Tracklist First + Expandable Player     */}
      {/* Viewport-locked so only the playlist container scrolls              */}
      {/* =================================================================== */}
      <div
        className={`hidden lg:flex flex-1 min-h-0 w-full max-w-[1360px] mx-auto px-6 py-4 xl:py-6 flex-col overflow-hidden ${
          currentTrack ? 'pb-[100px] xl:pb-[104px]' : ''
        }`}
      >
        <div
          className="flex-1 min-h-0 border border-white/[0.1] rounded-lg overflow-hidden flex flex-col backdrop-blur-xl"
          style={{ backgroundColor: 'rgba(10, 12, 18, 0.66)' }}
        >
          {/* Playlist Summary Strip */}
          <div className="px-6 py-3.5 xl:py-4 border-b border-white/[0.08] flex items-center justify-between gap-4 shrink-0">
            <div className="min-w-0 flex-1">
              <MarqueeText
                as="h1"
                text={playlist.name}
                className="font-display text-xl font-semibold tracking-tight text-white"
              />
              <MarqueeText
                as="p"
                text={`${tracks.length} ${tracks.length === 1 ? 'pista' : 'pistas'}${
                  playlist.description ? ` · ${playlist.description}` : ''
                }`}
                className="font-mono-tabular text-xs text-zinc-400 mt-0.5"
              />
            </div>

            {currentTrack && (
              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={onExpandDesktopPlayer}
                  title="Abrir reproductor (E)"
                  className="min-h-[38px] px-3.5 py-1.5 rounded-md border text-xs font-semibold flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
                  style={{
                    borderColor: theme.accentBorder,
                    backgroundColor: theme.accentSoftBg,
                    color: theme.accentText,
                  }}
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span>Abrir reproductor</span>
                </button>
                <button
                  type="button"
                  onClick={onEnterDesktopFullscreen}
                  title="Pantalla completa (F)"
                  aria-label="Reproducir a pantalla completa"
                  className="min-h-[38px] px-3.5 py-1.5 rounded-md border border-white/[0.12] text-xs font-medium text-zinc-200 hover:text-white hover:border-white/30 flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
                >
                  <Maximize className="w-3.5 h-3.5" />
                  <span>Pantalla completa</span>
                </button>
              </div>
            )}
          </div>

          <div className="flex-1 min-h-0 flex flex-col">
            {renderLibraryBrowser((idx) => {
              const shouldOpenExpanded = !isPlaying;
              onSelectAndPlayTrack(idx);
              if (shouldOpenExpanded) {
                onExpandDesktopPlayer();
              }
            }, false)}
          </div>
        </div>
      </div>

      {/* DESKTOP EXPANDED PLAYER MODAL (Non-Fullscreen, fits any screen height) */}
      {desktopPlayerExpanded && !desktopFullscreen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Reproductor expandido"
          className="hidden lg:flex fixed inset-0 z-40 h-[100dvh] flex-col justify-between overflow-hidden bg-[#04060A]"
        >
          <AmbientBackdrop
            coverSrc={activeCoverSrc}
            hasCustomCover={hasCustomCover}
            variant="fullscreen"
            className="absolute inset-0 z-0"
          />

          {/* Frameless Top Bar inside Expanded Player (no CyanWave banner, no boxes) */}
          <div className="relative z-10 px-10 h-16 flex items-center justify-between gap-6 shrink-0">
            <div className="flex items-center gap-3 min-w-0 [text-shadow:0_2px_10px_rgba(0,0,0,0.85)]">
              <MarqueeText
                text={playlist.name}
                className="text-[13px] font-medium text-white/95"
              />
              <span className="text-white/55 shrink-0" aria-hidden="true">
                ·
              </span>
              <span className="font-mono-tabular text-xs text-white/90 shrink-0">
                {tracks.length > 0 && currentIndex >= 0
                  ? `${String(currentIndex + 1).padStart(2, '0')} / ${String(
                      tracks.length
                    ).padStart(2, '0')}`
                  : '00 / 00'}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0 [text-shadow:0_2px_10px_rgba(0,0,0,0.85)]">
              <button
                type="button"
                onClick={() => setShowExpandedShortcutsToast((v) => !v)}
                title="Mostrar atajos de teclado"
                aria-label="Mostrar atajos de teclado"
                className="min-h-[40px] px-3.5 py-2 rounded-md text-xs font-medium text-white/90 hover:text-white hover:bg-white/[0.12] transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <Keyboard className="w-4 h-4" />
                <span>Atajos</span>
              </button>

              <button
                type="button"
                onClick={onEnterDesktopFullscreen}
                title="Pantalla completa (F)"
                aria-label="Reproducir a pantalla completa"
                className="min-h-[40px] px-3.5 py-2 rounded-md text-xs font-medium text-white/90 hover:text-white hover:bg-white/[0.12] transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <Maximize className="w-4 h-4" />
                <span>Pantalla completa</span>
              </button>

              <button
                type="button"
                onClick={onMinimizeDesktopPlayer}
                title="Minimizar reproductor (E / Esc)"
                aria-label="Minimizar reproductor"
                className="min-h-[40px] px-3.5 py-2 rounded-md text-xs font-medium text-white/95 hover:text-white hover:bg-white/[0.12] transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <ChevronDown
                  className="w-4 h-4"
                  style={{ color: theme.accentText }}
                />
                <span>Minimizar</span>
              </button>
            </div>
          </div>

          {/* Floating Keyboard Shortcuts Notification when opening Expanded View */}
          {showExpandedShortcutsToast && (
            <div
              role="status"
              aria-live="polite"
              className="fixed top-[72px] right-6 z-50 w-[340px] max-w-[calc(100vw-3rem)] border rounded-lg p-4 shadow-2xl backdrop-blur-xl"
              style={{
                backgroundColor: 'rgba(9, 12, 18, 0.88)',
                borderColor: theme.accentBorder,
              }}
            >
              <div className="flex items-center justify-between gap-3 pb-2.5 border-b border-white/[0.08]">
                <div className="flex items-center gap-2">
                  <Keyboard
                    className="w-4 h-4"
                    style={{ color: theme.accentText }}
                  />
                  <span className="font-display text-xs font-semibold text-white">
                    Atajos de teclado
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowExpandedShortcutsToast(false)}
                  aria-label="Cerrar notificación de atajos"
                  className="w-7 h-7 rounded flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <dl className="pt-2.5 grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-zinc-400">Play / Pausa</dt>
                  <dd
                    className="font-mono-tabular font-medium"
                    style={{ color: theme.accentText }}
                  >
                    Espacio / K
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-zinc-400">Buscar ±5s</dt>
                  <dd
                    className="font-mono-tabular font-medium"
                    style={{ color: theme.accentText }}
                  >
                    ← / →
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-zinc-400">Cambiar pista</dt>
                  <dd
                    className="font-mono-tabular font-medium"
                    style={{ color: theme.accentText }}
                  >
                    Shift+← / →
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-zinc-400">Volumen</dt>
                  <dd
                    className="font-mono-tabular font-medium"
                    style={{ color: theme.accentText }}
                  >
                    ↑ / ↓
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-zinc-400">Silencio / Aleat.</dt>
                  <dd
                    className="font-mono-tabular font-medium"
                    style={{ color: theme.accentText }}
                  >
                    M / S
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-zinc-400">Repetir</dt>
                  <dd
                    className="font-mono-tabular font-medium"
                    style={{ color: theme.accentText }}
                  >
                    R
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-zinc-400">Pant. completa</dt>
                  <dd
                    className="font-mono-tabular font-medium"
                    style={{ color: theme.accentText }}
                  >
                    F
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-zinc-400">Minimizar</dt>
                  <dd
                    className="font-mono-tabular font-medium"
                    style={{ color: theme.accentText }}
                  >
                    E / Esc
                  </dd>
                </div>
              </dl>
            </div>
          )}

          {/* Center Frameless Stage: 50% Album Art + 50% Unboxed Editorial Info + Floating Controls */}
          <div className="relative z-10 flex-1 min-h-0 flex flex-col items-center justify-center px-10 pb-8 pt-2 overflow-hidden gap-6 xl:gap-8">
            <div className="w-full max-w-[1120px] flex-1 min-h-0 max-h-[460px] flex items-center justify-center">
              <div className="w-full h-full grid grid-cols-2 items-center gap-8 xl:gap-14 min-h-0">
                {/* Floating Square Album Art occupying half the interface (no enclosing frame box) */}
                <div className="flex items-center justify-center min-h-0 min-w-0">
                  <div className="aspect-square w-[min(100%,44dvh,430px)] rounded-[8px] overflow-hidden shadow-[0_28px_72px_rgba(0,0,0,0.68)] ring-1 ring-white/15">
                    <img
                      src={activeCoverSrc}
                      alt={
                        currentTrack
                          ? hasCustomCover
                            ? `Carátula de ${currentTrack.album || currentTrack.title}`
                            : `CD estándar para ${currentTrack.title}`
                          : 'Disco compacto predeterminado'
                      }
                      referrerPolicy="no-referrer"
                      onError={() => {
                        if (currentTrack && hasCustomCover) {
                          onMarkCoverBroken(currentTrack.id);
                        }
                      }}
                      className="w-full h-full object-cover block"
                    />
                  </div>
                </div>

                {/* Unboxed Editorial Typography & Track Details with high legibility on light covers */}
                <div className="flex flex-col justify-center space-y-3 xl:space-y-4 min-w-0 min-h-0 overflow-hidden [text-shadow:0_2px_14px_rgba(0,0,0,0.88)]">
                  <div className="space-y-1.5 min-w-0">
                    <MarqueeText
                      as="h2"
                      text={currentTrack ? currentTrack.title : 'Sin pista seleccionada'}
                      className="font-display text-2xl lg:text-3xl xl:text-4xl font-semibold tracking-tight text-white leading-tight"
                    />
                    <MarqueeText
                      as="p"
                      text={
                        currentTrack
                          ? currentTrack.artist || 'Artista desconocido'
                          : 'Selecciona una canción del tracklist'
                      }
                      className="text-base xl:text-lg font-medium transition-colors duration-300"
                      style={{ color: theme.accentText }}
                    />
                    <MarqueeText
                      as="p"
                      text={currentTrack ? currentTrack.album || 'Sencillo' : '—'}
                      className="text-xs xl:text-sm text-white/90"
                    />
                    {metaParts.length > 0 && (
                      <MarqueeText
                        as="p"
                        text={metaParts.join(' · ')}
                        className="font-mono-tabular text-[11px] xl:text-xs text-white/80 pt-0.5"
                      />
                    )}
                  </div>

                  {audioError && (
                    <div
                      role="alert"
                      className="px-3.5 py-2 rounded-md bg-red-950/75 text-xs text-red-100 shrink-0 truncate"
                    >
                      {audioError}
                    </div>
                  )}

                  {currentTrack && (
                    <dl className="pt-3 xl:pt-4 border-t border-white/[0.18] grid grid-cols-2 gap-x-6 gap-y-2.5 xl:gap-y-3 text-xs">
                      <div className="min-w-0">
                        <dt className="text-white/75">Artista</dt>
                        <MarqueeText
                          as="dd"
                          text={currentTrack.artist || '—'}
                          className="text-white mt-0.5 font-medium"
                        />
                      </div>
                      <div className="min-w-0">
                        <dt className="text-white/75">Álbum</dt>
                        <MarqueeText
                          as="dd"
                          text={currentTrack.album || '—'}
                          className="text-white mt-0.5 font-medium"
                        />
                      </div>
                      <div className="min-w-0">
                        <dt className="text-white/75">Año</dt>
                        <dd className="text-white font-mono-tabular mt-0.5 font-medium">
                          {currentTrack.year || '—'}
                        </dd>
                      </div>
                      <div className="min-w-0">
                        <dt className="text-white/75">Género</dt>
                        <MarqueeText
                          as="dd"
                          text={currentTrack.genre || '—'}
                          className="text-white mt-0.5 font-medium"
                        />
                      </div>
                    </dl>
                  )}
                </div>
              </div>
            </div>

            {/* Frameless Floating Transport & Seekbar Deck (no box/border; shrink-0 so never clipped) */}
            <div className="w-full max-w-[920px] space-y-3 xl:space-y-4 shrink-0 [text-shadow:0_2px_12px_rgba(0,0,0,0.85)]">
              <div className="space-y-1.5">
                <input
                  type="range"
                  min={0}
                  max={effectiveDuration || 100}
                  step={0.25}
                  value={Math.min(currentTime, effectiveDuration || 100)}
                  onChange={(e) => onSeek(parseFloat(e.target.value))}
                  disabled={!currentTrack}
                  aria-label="Progreso de reproducción"
                  className="player-slider block w-full min-w-0 disabled:opacity-35"
                  style={{
                    background: `linear-gradient(to right, ${theme.accent} ${progressPct}%, rgba(255,255,255,0.28) ${progressPct}%)`,
                    height: '3px',
                    borderRadius: '2px',
                  }}
                />
                <div className="flex items-center justify-between text-[11px] font-mono-tabular text-white/90">
                  <span>{formatTime(currentTime)}</span>
                  <span>
                    {isLoadingAudio
                      ? 'Cargando...'
                      : formatTime(effectiveDuration)}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4">
                <div aria-hidden="true" />

                <div className="flex items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={onToggleShuffle}
                    title="Aleatorio (S)"
                    aria-label={
                      shuffle ? 'Desactivar aleatorio' : 'Activar aleatorio'
                    }
                    aria-pressed={shuffle}
                    className="min-h-[42px] min-w-[42px] rounded-md flex items-center justify-center transition-colors cursor-pointer"
                    style={
                      shuffle
                        ? {
                            color: theme.accentText,
                            backgroundColor: theme.accentSoftBg,
                          }
                        : { color: '#E2E8F0' }
                    }
                  >
                    <Shuffle className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={onPrev}
                    disabled={tracks.length === 0}
                    title="Anterior (Shift+← / P)"
                    aria-label="Canción anterior"
                    className="min-h-[42px] min-w-[42px] rounded-md flex items-center justify-center text-white/90 hover:text-white hover:bg-white/[0.12] transition-colors disabled:opacity-30 cursor-pointer"
                  >
                    <SkipBack className="w-5 h-5 fill-current" />
                  </button>

                  <button
                    type="button"
                    onClick={onTogglePlay}
                    disabled={tracks.length === 0}
                    title="Reproducir / Pausar (Espacio / K)"
                    aria-label={isPlaying ? 'Pausar' : 'Reproducir'}
                    className="w-12 h-12 xl:w-[54px] xl:h-[54px] rounded-full flex items-center justify-center active:scale-95 transition-transform disabled:opacity-35 cursor-pointer shrink-0 shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
                    style={{
                      backgroundColor: theme.accent,
                      color: theme.onAccent,
                    }}
                  >
                    {isPlaying ? (
                      <Pause className="w-5 h-5 fill-current" />
                    ) : (
                      <Play className="w-5 h-5 fill-current ml-0.5" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={onNext}
                    disabled={tracks.length === 0}
                    title="Siguiente (Shift+→ / N)"
                    aria-label="Siguiente canción"
                    className="min-h-[42px] min-w-[42px] rounded-md flex items-center justify-center text-white/90 hover:text-white hover:bg-white/[0.12] transition-colors disabled:opacity-30 cursor-pointer"
                  >
                    <SkipForward className="w-5 h-5 fill-current" />
                  </button>

                  <button
                    type="button"
                    onClick={onCycleRepeat}
                    title="Repetir (R)"
                    aria-label={`Repetir: ${repeatMode}`}
                    className="min-h-[42px] min-w-[42px] rounded-md flex items-center justify-center transition-colors cursor-pointer"
                    style={
                      repeatMode !== 'off'
                        ? {
                            color: theme.accentText,
                            backgroundColor: theme.accentSoftBg,
                          }
                        : { color: '#E2E8F0' }
                    }
                  >
                    {repeatMode === 'one' ? (
                      <Repeat1 className="w-4 h-4" />
                    ) : (
                      <Repeat className="w-4 h-4" />
                    )}
                  </button>
                </div>

                <div className="flex items-center justify-end gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={onToggleMute}
                    title="Silenciar (M)"
                    aria-label={isMuted ? 'Activar sonido' : 'Silenciar'}
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center text-white/90 hover:text-white transition-colors shrink-0 cursor-pointer"
                  >
                    {isMuted || volume === 0 ? (
                      <VolumeX className="w-4 h-4" />
                    ) : (
                      <Volume2 className="w-4 h-4" />
                    )}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={isMuted ? 0 : volume}
                    onChange={(e) =>
                      onVolumeChange(parseFloat(e.target.value))
                    }
                    aria-label="Volumen"
                    className="player-slider w-28 min-w-0"
                    style={{
                      background: `linear-gradient(to right, ${theme.accent} ${
                        (isMuted ? 0 : volume) * 100
                      }%, rgba(255,255,255,0.28) ${(isMuted ? 0 : volume) * 100}%)`,
                      height: '3px',
                      borderRadius: '2px',
                    }}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DESKTOP FULLSCREEN PLAYBACK OVERLAY — Frameless & Box-Free Apple Music Elegance */}
      {desktopFullscreen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Reproductor a pantalla completa"
          onMouseMove={wakeFullscreenControls}
          onMouseDown={wakeFullscreenControls}
          onWheel={wakeFullscreenControls}
          onTouchStart={wakeFullscreenControls}
          onFocusCapture={wakeFullscreenControls}
          className={`hidden lg:flex fixed inset-0 z-50 flex-col justify-between overflow-hidden select-none bg-[#04060A] ${
            fullscreenControlsVisible ? 'cursor-default' : 'cursor-none'
          }`}
        >
          {/* Ambient Backdrop: Blurred Album Art (Apple Music style) OR Black & Cyan Gradient */}
          <AmbientBackdrop
            coverSrc={activeCoverSrc}
            hasCustomCover={hasCustomCover}
            variant="fullscreen"
            className="absolute inset-0 z-0"
          />

          {/* Frameless Top Bar inside Fullscreen (auto-hides on inactivity, no CyanWave banner, no boxes) */}
          <div
            className={`relative z-10 px-10 h-16 flex items-center justify-between gap-6 shrink-0 transition-opacity duration-300 ${
              fullscreenControlsVisible
                ? 'opacity-100'
                : 'opacity-0 pointer-events-none'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0 [text-shadow:0_2px_10px_rgba(0,0,0,0.85)]">
              <MarqueeText
                text={playlist.name}
                className="text-[13px] font-medium text-white/95"
              />
              <span className="text-white/55 shrink-0" aria-hidden="true">
                ·
              </span>
              <span className="font-mono-tabular text-xs text-white/90 shrink-0">
                {tracks.length > 0 && currentIndex >= 0
                  ? `${String(currentIndex + 1).padStart(2, '0')} / ${String(
                      tracks.length
                    ).padStart(2, '0')}`
                  : '00 / 00'}
              </span>
            </div>

            <button
              type="button"
              onClick={onExitDesktopFullscreen}
              title="Salir de pantalla completa (F / Esc)"
              aria-label="Salir de pantalla completa"
              className="min-h-[40px] px-3.5 py-2 rounded-md text-xs font-medium text-white/95 hover:text-white hover:bg-white/[0.12] transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer [text-shadow:0_2px_10px_rgba(0,0,0,0.85)]"
            >
              <Minimize2
                className="w-4 h-4"
                style={{ color: theme.accentText }}
              />
              <span>Salir de pantalla completa</span>
            </button>
          </div>

          {/* Center Frameless Stage: Pure Album Art + Unboxed Editorial Info + Floating Controls */}
          <div className="relative z-10 flex-1 min-h-0 flex flex-col items-center justify-center px-10 pb-6 pt-2 overflow-hidden gap-6 xl:gap-8">
            <div
              className={`w-full max-w-[1000px] flex-1 min-h-0 max-h-[390px] flex items-center justify-center transition-transform duration-500 ease-out ${
                fullscreenControlsVisible ? 'translate-y-0' : 'translate-y-10'
              }`}
            >
              <div className="w-full h-full grid grid-cols-[clamp(190px,30dvh,350px)_1fr] items-center gap-8 xl:gap-12 min-h-0">
                {/* Floating Square Album Art (no enclosing frame box) */}
                <div className="flex items-center justify-center min-h-0">
                  <div className="aspect-square w-[min(100%,30dvh,340px)] rounded-[8px] overflow-hidden shadow-[0_28px_72px_rgba(0,0,0,0.68)] ring-1 ring-white/15">
                    <img
                      src={activeCoverSrc}
                      alt={
                        currentTrack
                          ? hasCustomCover
                            ? `Carátula de ${currentTrack.album || currentTrack.title}`
                            : `CD estándar para ${currentTrack.title}`
                          : 'Disco compacto predeterminado'
                      }
                      referrerPolicy="no-referrer"
                      onError={() => {
                        if (currentTrack && hasCustomCover) {
                          onMarkCoverBroken(currentTrack.id);
                        }
                      }}
                      className="w-full h-full object-cover block"
                    />
                  </div>
                </div>

                {/* Unboxed Editorial Typography & Track Details with guaranteed legibility on light album art */}
                <div className="flex flex-col justify-center space-y-3 xl:space-y-4 min-w-0 min-h-0 overflow-hidden [text-shadow:0_2px_14px_rgba(0,0,0,0.88)]">
                  <div className="space-y-1.5 min-w-0">
                    <MarqueeText
                      as="h2"
                      text={currentTrack ? currentTrack.title : 'Sin pista seleccionada'}
                      className="font-display text-2xl lg:text-3xl xl:text-4xl font-semibold tracking-tight text-white leading-tight"
                    />
                    <MarqueeText
                      as="p"
                      text={
                        currentTrack
                          ? currentTrack.artist || 'Artista desconocido'
                          : 'Selecciona una canción del tracklist'
                      }
                      className="text-base xl:text-lg font-medium transition-colors duration-300"
                      style={{ color: theme.accentText }}
                    />
                    <MarqueeText
                      as="p"
                      text={currentTrack ? currentTrack.album || 'Sencillo' : '—'}
                      className="text-xs xl:text-sm text-white/90"
                    />
                    {metaParts.length > 0 && (
                      <MarqueeText
                        as="p"
                        text={metaParts.join(' · ')}
                        className="font-mono-tabular text-[11px] xl:text-xs text-white/80 pt-0.5"
                      />
                    )}
                  </div>

                  {audioError && (
                    <div
                      role="alert"
                      className="px-3.5 py-2 rounded-md bg-red-950/75 text-xs text-red-100 shrink-0 truncate"
                    >
                      {audioError}
                    </div>
                  )}

                  {currentTrack && (
                    <dl className="pt-3 xl:pt-4 border-t border-white/[0.18] grid grid-cols-2 gap-x-6 gap-y-2.5 xl:gap-y-3 text-xs">
                      <div className="min-w-0">
                        <dt className="text-white/75">Artista</dt>
                        <MarqueeText
                          as="dd"
                          text={currentTrack.artist || '—'}
                          className="text-white mt-0.5 font-medium"
                        />
                      </div>
                      <div className="min-w-0">
                        <dt className="text-white/75">Álbum</dt>
                        <MarqueeText
                          as="dd"
                          text={currentTrack.album || '—'}
                          className="text-white mt-0.5 font-medium"
                        />
                      </div>
                      <div className="min-w-0">
                        <dt className="text-white/75">Año</dt>
                        <dd className="text-white font-mono-tabular mt-0.5 font-medium">
                          {currentTrack.year || '—'}
                        </dd>
                      </div>
                      <div className="min-w-0">
                        <dt className="text-white/75">Género</dt>
                        <MarqueeText
                          as="dd"
                          text={currentTrack.genre || '—'}
                          className="text-white mt-0.5 font-medium"
                        />
                      </div>
                    </dl>
                  )}
                </div>
              </div>
            </div>

            {/* Frameless Floating Transport & Seekbar Deck (no box/border; auto-hides on inactivity) */}
            <div
              className={`w-full max-w-[920px] space-y-3 xl:space-y-4 transition-all duration-300 shrink-0 [text-shadow:0_2px_12px_rgba(0,0,0,0.85)] ${
                fullscreenControlsVisible
                  ? 'opacity-100 translate-y-0'
                  : 'opacity-0 translate-y-2 pointer-events-none'
              }`}
            >
              <div className="space-y-1.5">
                <input
                  type="range"
                  min={0}
                  max={effectiveDuration || 100}
                  step={0.25}
                  value={Math.min(currentTime, effectiveDuration || 100)}
                  onChange={(e) => onSeek(parseFloat(e.target.value))}
                  disabled={!currentTrack}
                  aria-label="Progreso de reproducción"
                  className="player-slider block w-full min-w-0 disabled:opacity-35"
                  style={{
                    background: `linear-gradient(to right, ${theme.accent} ${progressPct}%, rgba(255,255,255,0.28) ${progressPct}%)`,
                    height: '3px',
                    borderRadius: '2px',
                  }}
                />
                <div className="flex items-center justify-between text-[11px] font-mono-tabular text-white/90">
                  <span>{formatTime(currentTime)}</span>
                  <span>
                    {isLoadingAudio
                      ? 'Cargando...'
                      : formatTime(effectiveDuration)}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4">
                <div aria-hidden="true" />

                <div className="flex items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={onToggleShuffle}
                    title="Aleatorio (S)"
                    aria-label={
                      shuffle ? 'Desactivar aleatorio' : 'Activar aleatorio'
                    }
                    aria-pressed={shuffle}
                    className="min-h-[42px] min-w-[42px] rounded-md flex items-center justify-center transition-colors cursor-pointer"
                    style={
                      shuffle
                        ? {
                            color: theme.accentText,
                            backgroundColor: theme.accentSoftBg,
                          }
                        : { color: '#E2E8F0' }
                    }
                  >
                    <Shuffle className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={onPrev}
                    disabled={tracks.length === 0}
                    title="Anterior (Shift+← / P)"
                    aria-label="Canción anterior"
                    className="min-h-[42px] min-w-[42px] rounded-md flex items-center justify-center text-white/90 hover:text-white hover:bg-white/[0.12] transition-colors disabled:opacity-30 cursor-pointer"
                  >
                    <SkipBack className="w-5 h-5 fill-current" />
                  </button>

                  <button
                    type="button"
                    onClick={onTogglePlay}
                    disabled={tracks.length === 0}
                    title="Reproducir / Pausar (Espacio / K)"
                    aria-label={isPlaying ? 'Pausar' : 'Reproducir'}
                    className="w-12 h-12 xl:w-[54px] xl:h-[54px] rounded-full flex items-center justify-center active:scale-95 transition-transform disabled:opacity-35 cursor-pointer shrink-0 shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
                    style={{
                      backgroundColor: theme.accent,
                      color: theme.onAccent,
                    }}
                  >
                    {isPlaying ? (
                      <Pause className="w-5 h-5 fill-current" />
                    ) : (
                      <Play className="w-5 h-5 fill-current ml-0.5" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={onNext}
                    disabled={tracks.length === 0}
                    title="Siguiente (Shift+→ / N)"
                    aria-label="Siguiente canción"
                    className="min-h-[42px] min-w-[42px] rounded-md flex items-center justify-center text-white/90 hover:text-white hover:bg-white/[0.12] transition-colors disabled:opacity-30 cursor-pointer"
                  >
                    <SkipForward className="w-5 h-5 fill-current" />
                  </button>

                  <button
                    type="button"
                    onClick={onCycleRepeat}
                    title="Repetir (R)"
                    aria-label={`Repetir: ${repeatMode}`}
                    className="min-h-[42px] min-w-[42px] rounded-md flex items-center justify-center transition-colors cursor-pointer"
                    style={
                      repeatMode !== 'off'
                        ? {
                            color: theme.accentText,
                            backgroundColor: theme.accentSoftBg,
                          }
                        : { color: '#E2E8F0' }
                    }
                  >
                    {repeatMode === 'one' ? (
                      <Repeat1 className="w-4 h-4" />
                    ) : (
                      <Repeat className="w-4 h-4" />
                    )}
                  </button>
                </div>

                <div className="flex items-center justify-end gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={onToggleMute}
                    title="Silenciar (M)"
                    aria-label={isMuted ? 'Activar sonido' : 'Silenciar'}
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center text-white/90 hover:text-white transition-colors shrink-0 cursor-pointer"
                  >
                    {isMuted || volume === 0 ? (
                      <VolumeX className="w-4 h-4" />
                    ) : (
                      <Volume2 className="w-4 h-4" />
                    )}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={isMuted ? 0 : volume}
                    onChange={(e) =>
                      onVolumeChange(parseFloat(e.target.value))
                    }
                    aria-label="Volumen"
                    className="player-slider w-28 min-w-0"
                    style={{
                      background: `linear-gradient(to right, ${theme.accent} ${
                        (isMuted ? 0 : volume) * 100
                      }%, rgba(255,255,255,0.28) ${(isMuted ? 0 : volume) * 100}%)`,
                      height: '3px',
                      borderRadius: '2px',
                    }}
                  />
                </div>
              </div>
            </div>

            <p
              className={`font-mono-tabular text-[11px] text-white/75 text-center max-w-[920px] transition-opacity duration-300 [text-shadow:0_2px_10px_rgba(0,0,0,0.85)] ${
                fullscreenControlsVisible
                  ? 'opacity-100'
                  : 'opacity-0 pointer-events-none'
              }`}
            >
              Atajos: Espacio/K Reproducir · ←/→ ±5s · Shift+←/→ Pista · ↑/↓ Volumen · M Silencio · S Aleatorio · R Repetir · E Vista expandida · F/Esc Salir
            </p>
          </div>
        </div>
      )}
    </>
  );
};
