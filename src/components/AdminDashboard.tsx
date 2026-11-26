import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  AudioLines,
  Check,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FolderOpen,
  Globe,
  KeyRound,
  Library,
  Link2,
  Loader2,
  Lock,
  LogOut,
  Music,
  Play,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  UserPlus,
} from 'lucide-react';
import type {
  ArchiveInspectResponse,
  ArchiveSearchItem,
  AuthUser,
  Id3InspectResult,
  PlaylistDoc,
  TrackItem,
} from '../types';
import { ConfirmDialog } from './ConfirmDialog';
import {
  DEFAULT_ALBUM_ART,
  inspectArchiveLibrary,
  inspectAudioUrl,
  searchArchiveLibraries,
} from '../lib/id3';
import {
  addTrackToPlaylist,
  buildPublicShareUrl,
  createPlaylist,
  deletePlaylistAndTracks,
  deleteTrackFromPlaylist,
  reorderPlaylistTracks,
  syncPlaylistWithTracks,
  togglePlaylistShare,
  updatePlaylistDetails,
  updateTrackMetadata,
} from '../lib/playlistService';
import { formatTime } from './MinimalPlayer';

interface AdminDashboardProps {
  user: AuthUser | null;
  isLoggingIn: boolean;
  authError: string | null;
  playlists: PlaylistDoc[];
  activePlaylist: PlaylistDoc | null;
  tracks: TrackItem[];
  onLogin: (creds: { username: string; password: string }) => Promise<void>;
  onRegister: (creds: {
    username: string;
    displayName: string;
    password: string;
  }) => Promise<void>;
  onSignOut: () => void;
  onSelectPlaylist: (playlistId: string) => void;
  onRefreshPlaylists: (selectId?: string) => Promise<void>;
  onRefreshTracks: () => Promise<void>;
  onPlayTrack: (index: number) => void;
  onPreviewGuest: (playlistId: string) => void;
  onOpenPlayer?: () => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  user,
  isLoggingIn,
  authError,
  playlists,
  activePlaylist,
  tracks,
  onLogin,
  onRegister,
  onSignOut,
  onSelectPlaylist,
  onRefreshPlaylists,
  onRefreshTracks,
  onPlayTrack,
  onPreviewGuest,
  onOpenPlayer,
}) => {
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authUsername, setAuthUsername] = useState('');
  const [authDisplayName, setAuthDisplayName] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authConfirmPassword, setAuthConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localAuthError, setLocalAuthError] = useState<string | null>(null);

  const [syncTab, setSyncTab] = useState<'archive' | 'mp3'>('archive');

  // New playlist form
  const [showNewPlaylist, setShowNewPlaylist] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [newPlaylistDesc, setNewPlaylistDesc] = useState('');
  const [seedDemoOnCreate, setSeedDemoOnCreate] = useState(true);
  const [isCreatingPlaylist, setIsCreatingPlaylist] = useState(false);

  // Edit active playlist form
  const [editingPlaylist, setEditingPlaylist] = useState(false);
  const [editPlName, setEditPlName] = useState('');
  const [editPlDesc, setEditPlDesc] = useState('');
  const [isSavingPlaylist, setIsSavingPlaylist] = useState(false);

  // Share link state
  const [copiedShare, setCopiedShare] = useState(false);
  const [isTogglingShare, setIsTogglingShare] = useState(false);

  // Archive.org integration state
  const [archiveUrlInput, setArchiveUrlInput] = useState('');
  const [archiveSearchQuery, setArchiveSearchQuery] = useState('');
  const [archiveSearchResults, setArchiveSearchResults] = useState<
    ArchiveSearchItem[]
  >([]);
  const [isSearchingArchive, setIsSearchingArchive] = useState(false);
  const [isInspectingArchive, setIsInspectingArchive] = useState(false);
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const [archivePreview, setArchivePreview] =
    useState<ArchiveInspectResponse | null>(null);
  const [isSyncingArchive, setIsSyncingArchive] = useState(false);

  // MP3 URL integration & ID3 inspection state
  const [mp3UrlInput, setMp3UrlInput] = useState('');
  const [isInspectingUrl, setIsInspectingUrl] = useState(false);
  const [urlError, setUrlError] = useState<string | null>(null);
  const [stagedMp3, setStagedMp3] = useState<{
    url: string;
    inspected: Id3InspectResult;
  } | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftArtist, setDraftArtist] = useState('');
  const [draftAlbum, setDraftAlbum] = useState('');
  const [draftYear, setDraftYear] = useState('');
  const [draftGenre, setDraftGenre] = useState('');
  const [isAddingTrack, setIsAddingTrack] = useState(false);

  // One-click Re-Sync existing linked source
  const [isResyncing, setIsResyncing] = useState(false);

  // Track edit modal
  const [editingTrack, setEditingTrack] = useState<TrackItem | null>(null);
  const [trackTitleEdit, setTrackTitleEdit] = useState('');
  const [trackArtistEdit, setTrackArtistEdit] = useState('');
  const [trackAlbumEdit, setTrackAlbumEdit] = useState('');
  const [trackYearEdit, setTrackYearEdit] = useState('');
  const [trackGenreEdit, setTrackGenreEdit] = useState('');
  const [isSavingTrack, setIsSavingTrack] = useState(false);

  // Confirmation dialogs
  const [confirmDeleteTrack, setConfirmDeleteTrack] =
    useState<TrackItem | null>(null);
  const [confirmDeletePlaylist, setConfirmDeletePlaylist] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalAuthError(null);
    const normalizedUser = authUsername.trim().toLowerCase();
    if (!/^[a-z0-9_.-]{3,32}$/.test(normalizedUser)) {
      setLocalAuthError(
        'El usuario debe tener entre 3 y 32 caracteres (letras, números, ".", "_" o "-").'
      );
      return;
    }
    if (authPassword.length < 8 || authPassword.length > 128) {
      setLocalAuthError('La contraseña debe tener entre 8 y 128 caracteres.');
      return;
    }

    if (authMode === 'register') {
      if (authPassword !== authConfirmPassword) {
        setLocalAuthError('Las contraseñas no coinciden.');
        return;
      }
      await onRegister({
        username: normalizedUser,
        displayName: authDisplayName.trim() || normalizedUser,
        password: authPassword,
      });
    } else {
      await onLogin({
        username: normalizedUser,
        password: authPassword,
      });
    }
  };

  const handleCreatePlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !newPlaylistName.trim()) return;
    setIsCreatingPlaylist(true);
    try {
      const created = await createPlaylist(
        newPlaylistName.trim(),
        newPlaylistDesc.trim(),
        true,
        seedDemoOnCreate
      );
      setNewPlaylistName('');
      setNewPlaylistDesc('');
      setShowNewPlaylist(false);
      await onRefreshPlaylists(created.id);
      onSelectPlaylist(created.id);
      setStatusNotice('Playlist creada correctamente.');
    } catch (err) {
      setStatusNotice(
        err instanceof Error ? err.message : 'No se pudo crear la playlist.'
      );
    } finally {
      setIsCreatingPlaylist(false);
    }
  };

  const handleSavePlaylistDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePlaylist || !editPlName.trim()) return;
    setIsSavingPlaylist(true);
    try {
      await updatePlaylistDetails(activePlaylist.id, {
        name: editPlName.trim(),
        description: editPlDesc.trim(),
      });
      await onRefreshPlaylists(activePlaylist.id);
      setEditingPlaylist(false);
      setStatusNotice('Información de playlist actualizada.');
    } catch (err) {
      setStatusNotice(
        err instanceof Error ? err.message : 'No se pudo actualizar la playlist.'
      );
    } finally {
      setIsSavingPlaylist(false);
    }
  };

  const handleToggleShare = async () => {
    if (!activePlaylist) return;
    setIsTogglingShare(true);
    try {
      await togglePlaylistShare(
        activePlaylist.id,
        !activePlaylist.isPublicShare
      );
      await onRefreshPlaylists(activePlaylist.id);
      await onRefreshTracks();
    } catch (err) {
      setStatusNotice(
        err instanceof Error ? err.message : 'No se pudo cambiar la visibilidad.'
      );
    } finally {
      setIsTogglingShare(false);
    }
  };

  const shareUrl = activePlaylist
    ? buildPublicShareUrl(activePlaylist.id, {
        playlist: activePlaylist,
        tracks,
      })
    : '';

  const handleCopyShareUrl = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 2200);
    } catch {
      setStatusNotice(`Enlace para compartir: ${shareUrl}`);
    }
  };

  const handleSearchArchive = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSearchingArchive(true);
    setArchiveError(null);
    try {
      const results = await searchArchiveLibraries(archiveSearchQuery);
      setArchiveSearchResults(results);
    } catch (err) {
      setArchiveError(
        err instanceof Error ? err.message : 'Error consultando Archive.org.'
      );
    } finally {
      setIsSearchingArchive(false);
    }
  };

  const handleInspectArchive = async (targetInput: string) => {
    if (!targetInput.trim()) return;
    setIsInspectingArchive(true);
    setArchiveError(null);
    try {
      const data = await inspectArchiveLibrary(targetInput.trim());
      if (data.tracks.length === 0) {
        setArchiveError(
          'No se encontraron pistas de audio reproducibles en ese elemento de Archive.org.'
        );
        setArchivePreview(null);
      } else {
        setArchivePreview(data);
        setArchiveUrlInput(
          `https://archive.org/details/${encodeURIComponent(data.identifier)}`
        );
      }
    } catch (err) {
      setArchiveError(
        err instanceof Error
          ? err.message
          : 'No se pudo extraer la librería de Archive.org.'
      );
    } finally {
      setIsInspectingArchive(false);
    }
  };

  const handleApplyArchiveSync = async (mode: 'replace' | 'append') => {
    if (!activePlaylist || !archivePreview) return;
    setIsSyncingArchive(true);
    setArchiveError(null);
    try {
      await syncPlaylistWithTracks(activePlaylist.id, archivePreview.tracks, {
        syncSourceType: 'archive_org',
        syncSourceUrl: `https://archive.org/details/${archivePreview.identifier}`,
        mode,
      });
      await onRefreshPlaylists(activePlaylist.id);
      await onRefreshTracks();
      setStatusNotice(
        mode === 'replace'
          ? `Playlist sincronizada con "${archivePreview.libraryTitle}" (${archivePreview.tracks.length} pistas).`
          : `Se añadieron ${archivePreview.tracks.length} pistas de "${archivePreview.libraryTitle}".`
      );
      setArchivePreview(null);
    } catch (err) {
      setArchiveError(
        err instanceof Error
          ? err.message
          : 'No se pudo guardar la sincronización en la playlist.'
      );
    } finally {
      setIsSyncingArchive(false);
    }
  };

  const handleInspectMp3Url = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mp3UrlInput.trim()) return;
    setIsInspectingUrl(true);
    setUrlError(null);
    try {
      const result = await inspectAudioUrl(mp3UrlInput.trim());
      setStagedMp3({ url: mp3UrlInput.trim(), inspected: result });
      setDraftTitle(result.title);
      setDraftArtist(result.artist);
      setDraftAlbum(result.album);
      setDraftYear(result.year);
      setDraftGenre(result.genre);
    } catch (err) {
      setUrlError(
        err instanceof Error ? err.message : 'No se pudo inspeccionar la URL.'
      );
    } finally {
      setIsInspectingUrl(false);
    }
  };

  const handleSaveStagedMp3 = async (syncReplace: boolean) => {
    if (!activePlaylist || !stagedMp3) return;
    setIsAddingTrack(true);
    setUrlError(null);
    try {
      const newTrack = {
        title: draftTitle.trim() || stagedMp3.inspected.title,
        artist: draftArtist.trim() || 'Artista desconocido',
        album: draftAlbum.trim() || 'Sencillo',
        albumArt: stagedMp3.inspected.pictureDataUrl,
        year: draftYear.trim(),
        genre: draftGenre.trim(),
        codec: stagedMp3.inspected.codec,
        sourceType: 'url' as const,
        sourceUrl: stagedMp3.url,
        mimeType: stagedMp3.inspected.mimeType,
        duration: stagedMp3.inspected.duration,
        hasId3: stagedMp3.inspected.hasId3,
      };

      if (syncReplace) {
        await syncPlaylistWithTracks(activePlaylist.id, [newTrack], {
          syncSourceType: 'mp3_url',
          syncSourceUrl: stagedMp3.url,
          mode: 'replace',
        });
        setStatusNotice(
          `Playlist sincronizada con el enlace MP3 "${newTrack.title}".`
        );
      } else {
        await addTrackToPlaylist(activePlaylist.id, newTrack);
        setStatusNotice(`"${newTrack.title}" añadida a ${activePlaylist.name}.`);
      }
      await onRefreshPlaylists(activePlaylist.id);
      await onRefreshTracks();
      setStagedMp3(null);
      setMp3UrlInput('');
    } catch (err) {
      setUrlError(
        err instanceof Error ? err.message : 'No se pudo guardar la pista.'
      );
    } finally {
      setIsAddingTrack(false);
    }
  };

  const handleResyncLinkedSource = async () => {
    if (
      !activePlaylist ||
      activePlaylist.syncSourceType === 'none' ||
      !activePlaylist.syncSourceUrl
    ) {
      return;
    }
    setIsResyncing(true);
    setStatusNotice(null);
    try {
      if (activePlaylist.syncSourceType === 'archive_org') {
        const data = await inspectArchiveLibrary(activePlaylist.syncSourceUrl);
        await syncPlaylistWithTracks(activePlaylist.id, data.tracks, {
          syncSourceType: 'archive_org',
          syncSourceUrl: activePlaylist.syncSourceUrl,
          mode: 'replace',
        });
        await onRefreshPlaylists(activePlaylist.id);
        await onRefreshTracks();
        setStatusNotice(
          `Resincronización completada con Archive.org (${data.tracks.length} pistas actualizadas).`
        );
      } else if (activePlaylist.syncSourceType === 'mp3_url') {
        const res = await inspectAudioUrl(activePlaylist.syncSourceUrl);
        await syncPlaylistWithTracks(
          activePlaylist.id,
          [
            {
              title: res.title,
              artist: res.artist,
              album: res.album,
              albumArt: res.pictureDataUrl,
              year: res.year,
              genre: res.genre,
              codec: res.codec,
              sourceType: 'url',
              sourceUrl: activePlaylist.syncSourceUrl,
              mimeType: res.mimeType,
              duration: res.duration,
              hasId3: res.hasId3,
            },
          ],
          {
            syncSourceType: 'mp3_url',
            syncSourceUrl: activePlaylist.syncSourceUrl,
            mode: 'replace',
          }
        );
        await onRefreshPlaylists(activePlaylist.id);
        await onRefreshTracks();
        setStatusNotice(`Metadatos del MP3 actualizados: "${res.title}".`);
      }
    } catch (err) {
      setStatusNotice(
        err instanceof Error ? err.message : 'Error al resincronizar fuente.'
      );
    } finally {
      setIsResyncing(false);
    }
  };

  const handleMoveTrack = async (index: number, direction: -1 | 1) => {
    if (!activePlaylist) return;
    const target = index + direction;
    if (target < 0 || target >= tracks.length) return;
    const copy = [...tracks];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    await reorderPlaylistTracks(activePlaylist.id, copy);
    await onRefreshTracks();
  };

  const handleSaveTrackEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePlaylist || !editingTrack) return;
    setIsSavingTrack(true);
    try {
      await updateTrackMetadata(activePlaylist.id, editingTrack.id, {
        title: trackTitleEdit,
        artist: trackArtistEdit,
        album: trackAlbumEdit,
        year: trackYearEdit,
        genre: trackGenreEdit,
      });
      await onRefreshTracks();
      setEditingTrack(null);
      setStatusNotice('Metadatos de la canción actualizados.');
    } catch (err) {
      setStatusNotice(
        err instanceof Error ? err.message : 'Error al actualizar metadatos.'
      );
    } finally {
      setIsSavingTrack(false);
    }
  };

  const handleConfirmedDeleteTrack = async () => {
    if (!activePlaylist || !confirmDeleteTrack) return;
    setIsDeleting(true);
    try {
      await deleteTrackFromPlaylist(activePlaylist.id, confirmDeleteTrack.id);
      await onRefreshPlaylists(activePlaylist.id);
      await onRefreshTracks();
      setConfirmDeleteTrack(null);
      setStatusNotice('Pista eliminada de la playlist.');
    } catch (err) {
      setStatusNotice(
        err instanceof Error ? err.message : 'No se pudo eliminar la pista.'
      );
    } finally {
      setIsDeleting(false);
    }
  };

  const handleConfirmedDeletePlaylist = async () => {
    if (!activePlaylist) return;
    setIsDeleting(true);
    try {
      await deletePlaylistAndTracks(activePlaylist.id);
      await onRefreshPlaylists();
      setConfirmDeletePlaylist(false);
      setStatusNotice('Playlist eliminada.');
    } catch (err) {
      setStatusNotice(
        err instanceof Error ? err.message : 'No se pudo eliminar la playlist.'
      );
    } finally {
      setIsDeleting(false);
    }
  };

  if (!user) {
    const displayedAuthError = localAuthError || authError;
    return (
      <div className="w-full max-w-[560px] mx-auto px-4 sm:px-6 py-10">
        <div className="bg-[#0B0D12]/80 backdrop-blur-xl border border-white/[0.1] rounded-lg overflow-hidden">
          <div className="p-6 sm:p-8 border-b border-white/[0.08] space-y-2">
            <h1 className="font-display text-2xl font-semibold text-white tracking-tight">
              Administración y Sincronización
            </h1>
            <p className="text-sm text-zinc-400 leading-relaxed">
              Accede con tu usuario y contraseña locales o crea una cuenta para
              gestionar playlists, sincronizar Archive.org o enlaces MP3 con
              etiquetas ID3 y compartir listas de solo lectura.
            </p>
          </div>

          <div className="grid grid-cols-2 border-b border-white/[0.08] bg-[#07090D]">
            <button
              type="button"
              onClick={() => {
                setAuthMode('login');
                setLocalAuthError(null);
              }}
              className={`min-h-[44px] py-2.5 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors border-b-2 ${
                authMode === 'login'
                  ? 'border-[#22D3EE] text-white bg-[#0B0D12]'
                  : 'border-transparent text-zinc-400 hover:text-white'
              }`}
            >
              <KeyRound className="w-4 h-4 text-[#22D3EE]" />
              <span>Iniciar sesión</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('register');
                setLocalAuthError(null);
              }}
              className={`min-h-[44px] py-2.5 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors border-b-2 ${
                authMode === 'register'
                  ? 'border-[#22D3EE] text-white bg-[#0B0D12]'
                  : 'border-transparent text-zinc-400 hover:text-white'
              }`}
            >
              <UserPlus className="w-4 h-4 text-[#22D3EE]" />
              <span>Crear cuenta</span>
            </button>
          </div>

          <form onSubmit={handleAuthSubmit} className="p-6 sm:p-8 space-y-4">
            {displayedAuthError && (
              <div className="p-3.5 rounded-md bg-red-950/40 border border-red-900/50 text-xs sm:text-sm text-red-200">
                {displayedAuthError}
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="auth-username"
                className="block text-xs font-medium text-zinc-300"
              >
                Nombre de usuario
              </label>
              <input
                id="auth-username"
                type="text"
                required
                autoComplete="username"
                minLength={3}
                maxLength={32}
                value={authUsername}
                onChange={(e) => setAuthUsername(e.target.value)}
                placeholder="ej. dj_nocturno"
                className="w-full min-h-[42px] px-3.5 py-2 rounded-md bg-[#07090D] border border-white/[0.12] text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-[#22D3EE]"
              />
              <p className="text-[11px] text-zinc-500">
                3 a 32 caracteres: letras, números, ".", "_" o "-".
              </p>
            </div>

            {authMode === 'register' && (
              <div className="space-y-1.5">
                <label
                  htmlFor="auth-display-name"
                  className="block text-xs font-medium text-zinc-300"
                >
                  Nombre para mostrar (opcional)
                </label>
                <input
                  id="auth-display-name"
                  type="text"
                  maxLength={80}
                  value={authDisplayName}
                  onChange={(e) => setAuthDisplayName(e.target.value)}
                  placeholder="Ej. Estación Motion"
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-md bg-[#07090D] border border-white/[0.12] text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-[#22D3EE]"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="auth-password"
                className="block text-xs font-medium text-zinc-300"
              >
                Contraseña
              </label>
              <div className="relative">
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete={
                    authMode === 'register' ? 'new-password' : 'current-password'
                  }
                  minLength={8}
                  maxLength={128}
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  placeholder="Mínimo 8 caracteres"
                  className="w-full min-h-[42px] pl-3.5 pr-11 py-2 rounded-md bg-[#07090D] border border-white/[0.12] text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-[#22D3EE]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={
                    showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'
                  }
                  className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[34px] min-h-[34px] flex items-center justify-center text-zinc-400 hover:text-white"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {authMode === 'register' && (
              <div className="space-y-1.5">
                <label
                  htmlFor="auth-confirm-password"
                  className="block text-xs font-medium text-zinc-300"
                >
                  Confirmar contraseña
                </label>
                <input
                  id="auth-confirm-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={128}
                  value={authConfirmPassword}
                  onChange={(e) => setAuthConfirmPassword(e.target.value)}
                  placeholder="Repite la contraseña"
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-md bg-[#07090D] border border-white/[0.12] text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-[#22D3EE]"
                />
              </div>
            )}

            <div className="pt-2 flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={isLoggingIn}
                className="flex-1 min-w-[180px] min-h-[44px] px-5 py-2 rounded-md bg-[#22D3EE] text-[#06080B] text-xs sm:text-sm font-semibold hover:bg-[#45E0F7] transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {isLoggingIn ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Conectando...</span>
                  </>
                ) : authMode === 'register' ? (
                  <>
                    <UserPlus className="w-4 h-4" />
                    <span>Crear cuenta e ingresar</span>
                  </>
                ) : (
                  <>
                    <KeyRound className="w-4 h-4" />
                    <span>Iniciar sesión</span>
                  </>
                )}
              </button>

              {onOpenPlayer && (
                <button
                  type="button"
                  onClick={onOpenPlayer}
                  className="min-h-[44px] px-4 py-2 rounded-md border border-white/[0.14] text-xs sm:text-sm font-medium text-zinc-200 hover:text-white hover:border-white/30 transition-colors flex items-center gap-2 whitespace-nowrap"
                >
                  <Play className="w-4 h-4 text-[#22D3EE]" />
                  <span>Abrir reproductor</span>
                </button>
              )}
            </div>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-[1360px] mx-auto px-4 sm:px-6 py-5 sm:py-7 space-y-5">
      {/* Unified Console Container */}
      <div className="bg-[#0B0D12]/72 backdrop-blur-xl border border-white/[0.1] rounded-lg overflow-hidden">
        {/* Top Account & Action Strip */}
        <div className="px-5 sm:px-6 py-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-lg font-semibold text-white tracking-tight">
              Panel de Playlists y Sincronización
            </h1>
            <p className="text-xs text-zinc-400 truncate mt-0.5">
              <span>{user.displayName}</span>
              <span className="mx-1.5 text-zinc-600" aria-hidden="true">
                ·
              </span>
              <span>@{user.username}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setShowNewPlaylist((v) => !v)}
              className="min-h-[40px] px-4 py-2 rounded-md bg-[#22D3EE] text-[#06080B] text-xs font-semibold hover:bg-[#45E0F7] transition-colors flex items-center gap-2 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Nueva playlist</span>
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="min-h-[40px] px-3.5 py-2 rounded-md border border-white/[0.1] text-xs font-medium text-zinc-400 hover:text-white hover:bg-white/[0.04] transition-colors flex items-center gap-2 whitespace-nowrap"
            >
              <LogOut className="w-4 h-4" />
              <span>Salir</span>
            </button>
          </div>
        </div>

        {statusNotice && (
          <div className="px-5 sm:px-6 py-3 bg-[#08161C] border-b border-[#22D3EE]/30 flex items-center justify-between gap-4 text-xs sm:text-sm text-[#A5F3FC]">
            <span>{statusNotice}</span>
            <button
              type="button"
              onClick={() => setStatusNotice(null)}
              className="text-xs text-[#22D3EE] hover:underline shrink-0"
            >
              Ocultar
            </button>
          </div>
        )}

        {/* Inline New Playlist Drawer */}
        {showNewPlaylist && (
          <form
            onSubmit={handleCreatePlaylist}
            className="p-5 sm:p-6 bg-[#07090D] border-b border-white/[0.08] space-y-4"
          >
            <h2 className="font-display text-sm font-semibold text-white">
              Crear nueva playlist
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="new-pl-name"
                  className="block text-xs font-medium text-zinc-400"
                >
                  Nombre de la playlist
                </label>
                <input
                  id="new-pl-name"
                  type="text"
                  required
                  maxLength={120}
                  value={newPlaylistName}
                  onChange={(e) => setNewPlaylistName(e.target.value)}
                  placeholder="Ej. Jazz en Archive.org"
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-md bg-[#0B0D12] border border-white/[0.1] text-sm text-white focus:outline-none focus:border-[#22D3EE]"
                />
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="new-pl-desc"
                  className="block text-xs font-medium text-zinc-400"
                >
                  Descripción breve
                </label>
                <input
                  id="new-pl-desc"
                  type="text"
                  maxLength={400}
                  value={newPlaylistDesc}
                  onChange={(e) => setNewPlaylistDesc(e.target.value)}
                  placeholder="Opcional: colección, artista o notas"
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-md bg-[#0B0D12] border border-white/[0.1] text-sm text-white focus:outline-none focus:border-[#22D3EE]"
                />
              </div>
            </div>

            <label className="flex items-center gap-2.5 text-sm text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={seedDemoOnCreate}
                onChange={(e) => setSeedDemoOnCreate(e.target.checked)}
                className="w-4 h-4 accent-[#22D3EE]"
              />
              <span>Incluir las 4 pistas instrumentales iniciales</span>
            </label>

            <div className="flex items-center gap-3">
              <button
                type="submit"
                disabled={isCreatingPlaylist}
                className="min-h-[42px] px-5 py-2 rounded-md bg-[#22D3EE] text-[#06080B] text-xs font-semibold hover:bg-[#45E0F7] transition-colors disabled:opacity-50"
              >
                {isCreatingPlaylist ? 'Creando...' : 'Crear playlist'}
              </button>
              <button
                type="button"
                onClick={() => setShowNewPlaylist(false)}
                className="min-h-[42px] px-4 py-2 rounded-md border border-white/[0.1] text-xs text-zinc-400 hover:text-white"
              >
                Cancelar
              </button>
            </div>
          </form>
        )}

        {playlists.length === 0 ? (
          <div className="p-10 sm:p-14 text-center space-y-4">
            <FolderOpen className="w-9 h-9 text-[#22D3EE] mx-auto" />
            <div className="space-y-1.5 max-w-md mx-auto">
              <h2 className="font-display text-lg font-semibold text-white">
                Aún no tienes playlists en la nube
              </h2>
              <p className="text-sm text-zinc-400">
                Crea una playlist para sincronizarla con Archive.org o un enlace
                MP3 y compartirla con tus invitados.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setNewPlaylistName('Colección CyanWave');
                setShowNewPlaylist(true);
              }}
              className="min-h-[42px] px-5 py-2 rounded-md bg-[#22D3EE] text-[#06080B] text-xs font-semibold hover:bg-[#45E0F7] transition-colors inline-flex items-center gap-2"
            >
              <Plus className="w-4 h-4" />
              <span>Crear primera playlist</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-[320px_1fr] divide-y lg:divide-y-0 lg:divide-x divide-white/[0.08]">
            {/* LEFT RAIL: Playlists List & Active Playlist Controls */}
            <aside className="flex flex-col">
              <div className="px-5 py-3.5 border-b border-white/[0.06]">
                <h2 className="font-mono-tabular text-[11px] uppercase tracking-[0.08em] text-zinc-400">
                  Playlists ({playlists.length})
                </h2>
              </div>

              <div className="divide-y divide-white/[0.05]">
                {playlists.map((pl) => {
                  const selected = activePlaylist?.id === pl.id;
                  return (
                    <button
                      key={pl.id}
                      type="button"
                      onClick={() => onSelectPlaylist(pl.id)}
                      className={`relative w-full text-left px-5 py-3.5 min-h-[58px] transition-colors ${
                        selected
                          ? 'bg-[#22D3EE]/[0.08] text-white'
                          : 'hover:bg-white/[0.03] text-zinc-300'
                      }`}
                    >
                      {selected && (
                        <span
                          aria-hidden="true"
                          className="absolute left-0 top-0 bottom-0 w-[3px] bg-[#22D3EE]"
                        />
                      )}
                      <p
                        className={`text-sm font-medium truncate ${
                          selected ? 'text-[#22D3EE]' : 'text-white'
                        }`}
                      >
                        {pl.name}
                      </p>
                      <p className="text-xs text-zinc-500 mt-0.5 truncate">
                        <span className="font-mono-tabular">{pl.trackCount}</span>{' '}
                        pistas · {pl.isPublicShare ? 'Pública' : 'Privada'}
                        {pl.syncSourceType !== 'none' && ' · Sincronizada'}
                      </p>
                    </button>
                  );
                })}
              </div>

              {activePlaylist && (
                <div className="border-t border-white/[0.08] p-5 space-y-4 bg-[#07090D]/55 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="font-display text-base font-semibold text-white truncate">
                        {activePlaylist.name}
                      </h2>
                      {activePlaylist.description && (
                        <p className="text-xs text-zinc-400 mt-1">
                          {activePlaylist.description}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditPlName(activePlaylist.name);
                          setEditPlDesc(activePlaylist.description);
                          setEditingPlaylist((v) => !v);
                        }}
                        aria-label="Editar detalles"
                        className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-md text-zinc-400 hover:text-white hover:bg-white/[0.05]"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeletePlaylist(true)}
                        aria-label="Eliminar playlist"
                        className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-md text-zinc-400 hover:text-red-400 hover:bg-red-950/30"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {editingPlaylist && (
                    <form
                      onSubmit={handleSavePlaylistDetails}
                      className="space-y-3 pt-3 border-t border-white/[0.06]"
                    >
                      <input
                        type="text"
                        required
                        maxLength={120}
                        value={editPlName}
                        onChange={(e) => setEditPlName(e.target.value)}
                        className="w-full min-h-[40px] px-3 py-1.5 rounded-md bg-[#0B0D12] border border-white/[0.1] text-sm text-white focus:outline-none focus:border-[#22D3EE]"
                      />
                      <input
                        type="text"
                        maxLength={400}
                        value={editPlDesc}
                        onChange={(e) => setEditPlDesc(e.target.value)}
                        placeholder="Descripción"
                        className="w-full min-h-[40px] px-3 py-1.5 rounded-md bg-[#0B0D12] border border-white/[0.1] text-sm text-white focus:outline-none focus:border-[#22D3EE]"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="submit"
                          disabled={isSavingPlaylist}
                          className="min-h-[38px] px-3.5 py-1.5 rounded-md bg-[#22D3EE] text-[#06080B] text-xs font-semibold"
                        >
                          Guardar
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingPlaylist(false)}
                          className="min-h-[38px] px-3 py-1.5 text-xs text-zinc-400 hover:text-white"
                        >
                          Cancelar
                        </button>
                      </div>
                    </form>
                  )}

                  {activePlaylist.syncSourceType !== 'none' &&
                    activePlaylist.syncSourceUrl && (
                      <div className="pt-3 border-t border-white/[0.06] space-y-2.5">
                        <p className="text-xs text-zinc-400">
                          Fuente vinculada:{' '}
                          <span className="text-[#22D3EE] font-medium">
                            {activePlaylist.syncSourceType === 'archive_org'
                              ? 'Archive.org'
                              : 'URL MP3'}
                          </span>
                        </p>
                        <p className="text-[11px] font-mono-tabular text-zinc-500 truncate">
                          {activePlaylist.syncSourceUrl}
                        </p>
                        <button
                          type="button"
                          onClick={handleResyncLinkedSource}
                          disabled={isResyncing}
                          className="w-full min-h-[40px] px-3 py-2 rounded-md border border-[#22D3EE]/35 text-xs font-medium text-[#22D3EE] hover:bg-[#22D3EE]/10 transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
                        >
                          <RefreshCw
                            className={`w-3.5 h-3.5 ${
                              isResyncing ? 'animate-spin' : ''
                            }`}
                          />
                          <span>
                            {isResyncing
                              ? 'Sincronizando...'
                              : 'Re-sincronizar ahora'}
                          </span>
                        </button>
                      </div>
                    )}

                  <div className="pt-3 border-t border-white/[0.06] space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 text-xs text-zinc-300">
                        {activePlaylist.isPublicShare ? (
                          <Globe className="w-4 h-4 text-[#22D3EE]" />
                        ) : (
                          <Lock className="w-4 h-4 text-zinc-500" />
                        )}
                        <span>
                          {activePlaylist.isPublicShare
                            ? 'Enlace compartido activo'
                            : 'Playlist privada'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={handleToggleShare}
                        disabled={isTogglingShare}
                        className="min-h-[36px] px-3 py-1 rounded-md border border-white/[0.12] text-xs font-medium text-white hover:border-[#22D3EE]/60 transition-colors whitespace-nowrap"
                      >
                        {activePlaylist.isPublicShare ? 'Privatizar' : 'Compartir'}
                      </button>
                    </div>

                    {activePlaylist.isPublicShare && (
                      <div className="space-y-2.5">
                        <p className="text-xs text-zinc-500 leading-relaxed">
                          Cualquier invitado con este enlace podrá escuchar la
                          música sin permisos para editar ni borrar pistas.
                        </p>
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            readOnly
                            value={shareUrl}
                            onFocus={(e) => e.target.select()}
                            aria-label="URL compartida"
                            className="flex-1 min-h-[38px] px-3 py-1.5 rounded-md bg-[#0B0D12] border border-white/[0.09] text-xs font-mono-tabular text-zinc-300"
                          />
                          <button
                            type="button"
                            onClick={handleCopyShareUrl}
                            className="min-h-[38px] px-3.5 py-1.5 rounded-md bg-[#22D3EE] text-[#06080B] text-xs font-semibold hover:bg-[#45E0F7] transition-colors flex items-center gap-1.5 shrink-0"
                          >
                            {copiedShare ? (
                              <>
                                <Check className="w-3.5 h-3.5" />
                                <span>Copiado</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                <span>Copiar</span>
                              </>
                            )}
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => onPreviewGuest(activePlaylist.id)}
                          className="w-full min-h-[38px] px-3 py-2 rounded-md border border-white/[0.1] text-xs font-medium text-zinc-300 hover:text-white hover:border-white/25 transition-colors flex items-center justify-center gap-2"
                        >
                          <ExternalLink className="w-3.5 h-3.5 text-[#22D3EE]" />
                          <span>Probar vista de invitado</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </aside>

            {/* RIGHT WORKSPACE: Source Sync & Managed Tracklist */}
            {activePlaylist && (
              <div className="flex flex-col divide-y divide-white/[0.08]">
                {/* Source Integration Tabs */}
                <div>
                  <div className="px-5 sm:px-6 flex items-center gap-6 border-b border-white/[0.06]">
                    <button
                      type="button"
                      onClick={() => setSyncTab('archive')}
                      className={`relative min-h-[48px] py-3 flex items-center gap-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                        syncTab === 'archive'
                          ? 'text-white'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <Library
                        className={`w-4 h-4 ${
                          syncTab === 'archive' ? 'text-[#22D3EE]' : ''
                        }`}
                      />
                      <span>Sincronizar Archive.org</span>
                      {syncTab === 'archive' && (
                        <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#22D3EE]" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSyncTab('mp3')}
                      className={`relative min-h-[48px] py-3 flex items-center gap-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                        syncTab === 'mp3'
                          ? 'text-white'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <Link2
                        className={`w-4 h-4 ${
                          syncTab === 'mp3' ? 'text-[#22D3EE]' : ''
                        }`}
                      />
                      <span>URL de MP3 / Audio</span>
                      {syncTab === 'mp3' && (
                        <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#22D3EE]" />
                      )}
                    </button>
                  </div>

                  <div className="p-5 sm:p-6 space-y-5">
                    {syncTab === 'archive' ? (
                      <div className="space-y-5">
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            handleInspectArchive(archiveUrlInput);
                          }}
                          className="space-y-2"
                        >
                          <label
                            htmlFor="archive-url-input"
                            className="block text-xs font-medium text-zinc-400"
                          >
                            URL de álbum, ítem o colección completa de Archive.org
                          </label>
                          <div className="flex flex-wrap items-center gap-2.5">
                            <input
                              id="archive-url-input"
                              type="text"
                              required
                              value={archiveUrlInput}
                              onChange={(e) => setArchiveUrlInput(e.target.value)}
                              placeholder="https://archive.org/details/identificador"
                              className="flex-1 min-w-[240px] min-h-[42px] px-3.5 py-2 rounded-md bg-[#07090D] border border-white/[0.1] text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-[#22D3EE]"
                            />
                            <button
                              type="submit"
                              disabled={isInspectingArchive}
                              className="min-h-[42px] px-4 py-2 rounded-md bg-[#22D3EE] text-[#06080B] text-xs font-semibold hover:bg-[#45E0F7] transition-colors flex items-center gap-2 whitespace-nowrap disabled:opacity-50"
                            >
                              {isInspectingArchive ? (
                                <>
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                  <span>Extrayendo...</span>
                                </>
                              ) : (
                                <>
                                  <AudioLines className="w-4 h-4" />
                                  <span>Extraer metadatos</span>
                                </>
                              )}
                            </button>
                          </div>
                        </form>

                        {/* Archive Search */}
                        <div className="pt-4 border-t border-white/[0.06] space-y-3">
                          <form
                            onSubmit={handleSearchArchive}
                            className="flex flex-wrap items-center gap-2.5"
                          >
                            <div className="relative flex-1 min-w-[220px]">
                              <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                              <input
                                type="search"
                                value={archiveSearchQuery}
                                onChange={(e) =>
                                  setArchiveSearchQuery(e.target.value)
                                }
                                placeholder="Buscar librerías de audio en Archive.org (ej. jazz, ambient, mozart)..."
                                className="w-full min-h-[40px] pl-9 pr-3.5 py-1.5 rounded-md bg-[#07090D] border border-white/[0.09] text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-[#22D3EE]"
                              />
                            </div>
                            <button
                              type="submit"
                              disabled={isSearchingArchive}
                              className="min-h-[40px] px-4 py-2 rounded-md border border-white/[0.12] text-xs font-medium text-zinc-200 hover:border-[#22D3EE]/60 hover:text-white flex items-center gap-2 whitespace-nowrap"
                            >
                              {isSearchingArchive ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#22D3EE]" />
                              ) : (
                                <Search className="w-3.5 h-3.5 text-[#22D3EE]" />
                              )}
                              <span>Buscar en Archive.org</span>
                            </button>
                          </form>

                          {archiveSearchResults.length > 0 && (
                            <div className="max-h-[240px] overflow-y-auto rounded-md border border-white/[0.08] bg-[#07090D] divide-y divide-white/[0.05]">
                              {archiveSearchResults.map((item) => (
                                <div
                                  key={item.identifier}
                                  className="px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-white/[0.03]"
                                >
                                  <div className="flex items-center gap-3 min-w-0 flex-1">
                                    <img
                                      src={item.coverUrl}
                                      alt={item.title}
                                      referrerPolicy="no-referrer"
                                      className="w-9 h-9 rounded-[3px] object-cover border border-white/[0.08] shrink-0 bg-[#0B0D12]"
                                    />
                                    <div className="min-w-0">
                                      <p className="text-sm font-medium text-white truncate">
                                        {item.title}
                                      </p>
                                      <p className="text-xs text-zinc-400 truncate">
                                        {item.creator}
                                        {item.year && ` · ${item.year}`}
                                      </p>
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleInspectArchive(item.identifier)
                                    }
                                    disabled={isInspectingArchive}
                                    className="min-h-[36px] px-3 py-1.5 rounded-md border border-[#22D3EE]/35 text-[#22D3EE] text-xs font-medium hover:bg-[#22D3EE]/10 whitespace-nowrap shrink-0"
                                  >
                                    Inspeccionar
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        {archiveError && (
                          <div className="p-3 rounded-md bg-red-950/40 border border-red-900/50 text-xs text-red-200">
                            {archiveError}
                          </div>
                        )}

                        {archivePreview && (
                          <div className="pt-4 border-t border-[#22D3EE]/30 space-y-4">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                              <div className="flex items-center gap-3.5 min-w-0">
                                <img
                                  src={
                                    archivePreview.tracks.find((t) => t.albumArt)
                                      ?.albumArt || DEFAULT_ALBUM_ART
                                  }
                                  alt={archivePreview.libraryTitle}
                                  referrerPolicy="no-referrer"
                                  className="w-14 h-14 rounded-[4px] object-cover border border-white/[0.1] shrink-0 bg-[#07090D]"
                                />
                                <div className="min-w-0">
                                  <h3 className="text-sm font-semibold text-white truncate">
                                    {archivePreview.libraryTitle}
                                  </h3>
                                  <p className="text-xs text-[#22D3EE] truncate mt-0.5">
                                    {archivePreview.tracks.length} pistas
                                    extraídas · ID3v1/v2 y CBR/VBR/ABR leídos
                                  </p>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleApplyArchiveSync('append')
                                  }
                                  disabled={isSyncingArchive}
                                  className="min-h-[38px] px-3.5 py-2 rounded-md border border-white/[0.12] text-xs font-medium text-white hover:border-[#22D3EE]/60"
                                >
                                  Añadir a la lista
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleApplyArchiveSync('replace')
                                  }
                                  disabled={isSyncingArchive}
                                  className="min-h-[38px] px-4 py-2 rounded-md bg-[#22D3EE] text-[#06080B] text-xs font-semibold hover:bg-[#45E0F7]"
                                >
                                  {isSyncingArchive
                                    ? 'Sincronizando...'
                                    : 'Sincronizar y vincular'}
                                </button>
                              </div>
                            </div>

                            <div className="max-h-[300px] overflow-y-auto divide-y divide-white/[0.05] border border-white/[0.08] rounded-md bg-[#07090D]">
                              {archivePreview.tracks.map((t, i) => (
                                <div
                                  key={`${t.sourceUrl}-${i}`}
                                  className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                                >
                                  <div className="flex items-center gap-3 min-w-0 flex-1">
                                    <img
                                      src={t.albumArt || DEFAULT_ALBUM_ART}
                                      alt={t.title}
                                      referrerPolicy="no-referrer"
                                      className="w-9 h-9 rounded-[3px] object-cover border border-white/[0.08] shrink-0 bg-[#0B0D12]"
                                    />
                                    <div className="min-w-0 flex-1">
                                      <p className="text-white font-medium truncate">
                                        {i + 1}. {t.title}
                                      </p>
                                      <p className="text-zinc-500 truncate mt-0.5">
                                        {t.artist} · {t.album}
                                        {t.year && ` · ${t.year}`}
                                        {t.codec && ` · ${t.codec}`}
                                        {` · ${
                                          t.hasId3 ? 'ID3 leído' : 'Sin ID3'
                                        }`}
                                      </p>
                                    </div>
                                  </div>
                                  <span className="font-mono-tabular text-zinc-400 shrink-0">
                                    {t.duration > 0
                                      ? formatTime(t.duration)
                                      : '--:--'}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-4">
                        <form
                          onSubmit={handleInspectMp3Url}
                          className="space-y-2.5"
                        >
                          <label
                            htmlFor="mp3-url-input"
                            className="block text-xs font-medium text-zinc-400"
                          >
                            URL directa de archivo MP3 / audio (.mp3, .m4a,
                            .ogg, .flac, .wav)
                          </label>
                          <div className="flex flex-wrap items-center gap-2.5">
                            <input
                              id="mp3-url-input"
                              type="url"
                              required
                              value={mp3UrlInput}
                              onChange={(e) => setMp3UrlInput(e.target.value)}
                              placeholder="https://servidor.com/audio/cancion.mp3"
                              className="flex-1 min-w-[240px] min-h-[42px] px-3.5 py-2 rounded-md bg-[#07090D] border border-white/[0.1] text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-[#22D3EE]"
                            />
                            <button
                              type="submit"
                              disabled={isInspectingUrl}
                              className="min-h-[42px] px-4 py-2 rounded-md bg-[#22D3EE] text-[#06080B] text-xs font-semibold hover:bg-[#45E0F7] transition-colors flex items-center gap-2 whitespace-nowrap disabled:opacity-50"
                            >
                              {isInspectingUrl ? (
                                <>
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                  <span>Leyendo ID3...</span>
                                </>
                              ) : (
                                <>
                                  <AudioLines className="w-4 h-4" />
                                  <span>Extraer metadatos</span>
                                </>
                              )}
                            </button>
                          </div>
                        </form>

                        {urlError && (
                          <div className="p-3 rounded-md bg-red-950/40 border border-red-900/50 text-xs text-red-200">
                            {urlError}
                          </div>
                        )}

                        {stagedMp3 && (
                          <div className="pt-4 border-t border-[#22D3EE]/30 space-y-4">
                            <div className="flex items-center justify-between gap-2">
                              <h3 className="text-sm font-semibold text-white">
                                Metadatos extraídos del MP3
                              </h3>
                              <span className="font-mono-tabular text-xs text-[#22D3EE]">
                                {stagedMp3.inspected.codec} ·{' '}
                                {stagedMp3.inspected.hasId3
                                  ? 'Etiquetas ID3 detectadas'
                                  : 'Sin etiquetas ID3'}
                              </span>
                            </div>

                            <div className="flex flex-col sm:flex-row gap-4">
                              <img
                                src={
                                  stagedMp3.inspected.pictureDataUrl ||
                                  DEFAULT_ALBUM_ART
                                }
                                alt="Carátula extraída"
                                referrerPolicy="no-referrer"
                                className="w-28 h-28 rounded-[4px] object-cover border border-white/[0.1] shrink-0 bg-[#07090D]"
                              />

                              <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div className="space-y-1">
                                  <label className="text-[11px] text-zinc-400">
                                    Canción
                                  </label>
                                  <input
                                    type="text"
                                    required
                                    maxLength={200}
                                    value={draftTitle}
                                    onChange={(e) =>
                                      setDraftTitle(e.target.value)
                                    }
                                    className="w-full min-h-[38px] px-3 py-1.5 rounded-md bg-[#07090D] border border-white/[0.1] text-sm text-white focus:outline-none focus:border-[#22D3EE]"
                                  />
                                </div>
                                <div className="space-y-1">
                                  <label className="text-[11px] text-zinc-400">
                                    Artista
                                  </label>
                                  <input
                                    type="text"
                                    maxLength={200}
                                    value={draftArtist}
                                    onChange={(e) =>
                                      setDraftArtist(e.target.value)
                                    }
                                    className="w-full min-h-[38px] px-3 py-1.5 rounded-md bg-[#07090D] border border-white/[0.1] text-sm text-white focus:outline-none focus:border-[#22D3EE]"
                                  />
                                </div>
                                <div className="space-y-1">
                                  <label className="text-[11px] text-zinc-400">
                                    Álbum
                                  </label>
                                  <input
                                    type="text"
                                    maxLength={200}
                                    value={draftAlbum}
                                    onChange={(e) =>
                                      setDraftAlbum(e.target.value)
                                    }
                                    className="w-full min-h-[38px] px-3 py-1.5 rounded-md bg-[#07090D] border border-white/[0.1] text-sm text-white focus:outline-none focus:border-[#22D3EE]"
                                  />
                                </div>
                                <div className="grid grid-cols-2 gap-2">
                                  <div className="space-y-1">
                                    <label className="text-[11px] text-zinc-400">
                                      Año
                                    </label>
                                    <input
                                      type="text"
                                      maxLength={32}
                                      value={draftYear}
                                      onChange={(e) =>
                                        setDraftYear(e.target.value)
                                      }
                                      className="w-full min-h-[38px] px-3 py-1.5 rounded-md bg-[#07090D] border border-white/[0.1] text-sm text-white focus:outline-none focus:border-[#22D3EE]"
                                    />
                                  </div>
                                  <div className="space-y-1">
                                    <label className="text-[11px] text-zinc-400">
                                      Género
                                    </label>
                                    <input
                                      type="text"
                                      maxLength={100}
                                      value={draftGenre}
                                      onChange={(e) =>
                                        setDraftGenre(e.target.value)
                                      }
                                      className="w-full min-h-[38px] px-3 py-1.5 rounded-md bg-[#07090D] border border-white/[0.1] text-sm text-white focus:outline-none focus:border-[#22D3EE]"
                                    />
                                  </div>
                                </div>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                              <span className="text-xs font-mono-tabular text-zinc-400">
                                Duración:{' '}
                                {stagedMp3.inspected.duration > 0
                                  ? formatTime(stagedMp3.inspected.duration)
                                  : 'Auto al reproducir'}
                              </span>
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setStagedMp3(null)}
                                  className="min-h-[38px] px-3.5 py-2 rounded-md border border-white/[0.1] text-xs text-zinc-400 hover:text-white"
                                >
                                  Descartar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleSaveStagedMp3(true)}
                                  disabled={isAddingTrack}
                                  className="min-h-[38px] px-3.5 py-2 rounded-md border border-[#22D3EE]/40 text-xs font-medium text-[#22D3EE] hover:bg-[#22D3EE]/10"
                                >
                                  Sincronizar como única pista
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleSaveStagedMp3(false)}
                                  disabled={isAddingTrack}
                                  className="min-h-[38px] px-4 py-2 rounded-md bg-[#22D3EE] text-[#06080B] text-xs font-semibold hover:bg-[#45E0F7]"
                                >
                                  {isAddingTrack
                                    ? 'Guardando...'
                                    : 'Añadir a playlist'}
                                </button>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Managed Tracklist Table */}
                <div>
                  <div className="px-5 sm:px-6 py-3.5 border-b border-white/[0.06] flex items-center justify-between">
                    <h2 className="font-mono-tabular text-[11px] uppercase tracking-[0.08em] text-zinc-400">
                      Canciones en {activePlaylist.name} ({tracks.length})
                    </h2>
                  </div>

                  {tracks.length === 0 ? (
                    <div className="p-10 text-center space-y-2">
                      <Music className="w-8 h-8 text-zinc-600 mx-auto" />
                      <p className="text-sm text-zinc-400">
                        Esta playlist está vacía. Sincroniza una librería de
                        Archive.org o agrega una URL MP3 arriba.
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y divide-white/[0.05]">
                      {tracks.map((track, idx) => (
                        <div
                          key={track.id}
                          className="px-5 sm:px-6 py-3 flex items-center justify-between gap-3 hover:bg-white/[0.025] transition-colors"
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <span className="w-6 text-xs font-mono-tabular text-zinc-500 text-right shrink-0">
                              {String(idx + 1).padStart(2, '0')}
                            </span>
                            <img
                              src={track.albumArt || DEFAULT_ALBUM_ART}
                              alt={track.title}
                              referrerPolicy="no-referrer"
                              className="w-10 h-10 rounded-[3px] object-cover border border-white/[0.1] shrink-0 bg-[#07090D]"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-medium text-white truncate">
                                {track.title}
                              </p>
                              <p className="text-xs text-zinc-400 truncate">
                                {track.artist} · {track.album}
                                {track.year && ` · ${track.year}`}
                                {track.codec && ` · ${track.codec}`}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <span className="hidden sm:inline text-xs font-mono-tabular text-zinc-500 mr-2">
                              {track.duration > 0
                                ? formatTime(track.duration)
                                : '--:--'}
                            </span>
                            <button
                              type="button"
                              onClick={() => onPlayTrack(idx)}
                              aria-label={`Reproducir ${track.title}`}
                              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-md text-zinc-400 hover:text-[#22D3EE] hover:bg-white/[0.05]"
                            >
                              <Play className="w-4 h-4 fill-current" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveTrack(idx, -1)}
                              disabled={idx === 0}
                              aria-label="Subir pista"
                              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-md text-zinc-400 hover:text-white hover:bg-white/[0.05] disabled:opacity-30"
                            >
                              <ArrowUp className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveTrack(idx, 1)}
                              disabled={idx === tracks.length - 1}
                              aria-label="Bajar pista"
                              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-md text-zinc-400 hover:text-white hover:bg-white/[0.05] disabled:opacity-30"
                            >
                              <ArrowDown className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingTrack(track);
                                setTrackTitleEdit(track.title);
                                setTrackArtistEdit(track.artist);
                                setTrackAlbumEdit(track.album);
                                setTrackYearEdit(track.year || '');
                                setTrackGenreEdit(track.genre || '');
                              }}
                              aria-label={`Editar metadatos de ${track.title}`}
                              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-md text-zinc-400 hover:text-white hover:bg-white/[0.05]"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteTrack(track)}
                              aria-label={`Eliminar ${track.title}`}
                              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-md text-zinc-400 hover:text-red-400 hover:bg-red-950/30"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Edit Track Metadata Modal */}
      {editingTrack && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveTrackEdit}
            className="w-full max-w-md bg-[#0B0D12] border border-white/[0.14] rounded-lg overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-white/[0.08]">
              <h3 className="font-display text-sm font-semibold text-white">
                Editar metadatos de pista
              </h3>
            </div>
            <div className="p-5 space-y-3.5">
              <div className="space-y-1">
                <label className="text-xs text-zinc-400">Canción</label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={trackTitleEdit}
                  onChange={(e) => setTrackTitleEdit(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-1.5 rounded-md bg-[#07090D] border border-white/[0.1] text-sm text-white focus:outline-none focus:border-[#22D3EE]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-zinc-400">Artista</label>
                <input
                  type="text"
                  maxLength={200}
                  value={trackArtistEdit}
                  onChange={(e) => setTrackArtistEdit(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-1.5 rounded-md bg-[#07090D] border border-white/[0.1] text-sm text-white focus:outline-none focus:border-[#22D3EE]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-zinc-400">Álbum</label>
                <input
                  type="text"
                  maxLength={200}
                  value={trackAlbumEdit}
                  onChange={(e) => setTrackAlbumEdit(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-1.5 rounded-md bg-[#07090D] border border-white/[0.1] text-sm text-white focus:outline-none focus:border-[#22D3EE]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs text-zinc-400">Año</label>
                  <input
                    type="text"
                    maxLength={32}
                    value={trackYearEdit}
                    onChange={(e) => setTrackYearEdit(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-md bg-[#07090D] border border-white/[0.1] text-sm text-white focus:outline-none focus:border-[#22D3EE]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-zinc-400">Género</label>
                  <input
                    type="text"
                    maxLength={100}
                    value={trackGenreEdit}
                    onChange={(e) => setTrackGenreEdit(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-md bg-[#07090D] border border-white/[0.1] text-sm text-white focus:outline-none focus:border-[#22D3EE]"
                  />
                </div>
              </div>
            </div>
            <div className="px-5 py-3.5 bg-[#07090D] border-t border-white/[0.08] flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setEditingTrack(null)}
                className="min-h-[38px] px-4 py-1.5 rounded-md border border-white/[0.1] text-xs font-medium text-zinc-300"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSavingTrack}
                className="min-h-[38px] px-4 py-1.5 rounded-md bg-[#22D3EE] text-[#06080B] text-xs font-semibold"
              >
                {isSavingTrack ? 'Guardando...' : 'Guardar'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDeleteTrack)}
        title="Eliminar canción de la playlist"
        message={
          confirmDeleteTrack
            ? `¿Seguro que deseas eliminar "${confirmDeleteTrack.title}" de esta playlist?`
            : ''
        }
        confirmLabel="Eliminar canción"
        isBusy={isDeleting}
        onConfirm={handleConfirmedDeleteTrack}
        onCancel={() => setConfirmDeleteTrack(null)}
      />

      <ConfirmDialog
        open={confirmDeletePlaylist}
        title="Eliminar playlist completa"
        message={
          activePlaylist
            ? `¿Seguro que deseas eliminar "${activePlaylist.name}" y sus ${tracks.length} canciones?`
            : ''
        }
        confirmLabel="Eliminar playlist"
        isBusy={isDeleting}
        onConfirm={handleConfirmedDeletePlaylist}
        onCancel={() => setConfirmDeletePlaylist(false)}
      />
    </div>
  );
};
