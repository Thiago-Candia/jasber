import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Link, Outlet, useLocation, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import Avatar from "../components/Avatar";
import Brand from "../components/Brand";
import ConfirmDialog from "../components/ConfirmDialog";
import { ErrorState, LoadingState } from "../components/StatusView";
import UserButton from "../components/UserButton";
import CreateChannelModal from "../components/workspace/CreateChannelModal";
import InviteModal from "../components/workspace/InviteModal";
import MembersModal from "../components/workspace/MembersModal";
import RenameChannelModal from "../components/workspace/RenameChannelModal";
import WorkspaceSettingsModal from "../components/workspace/WorkspaceSettingsModal";
import WorkspaceSidebar from "../components/workspace/WorkspaceSidebar";
import { useTheme } from "../context/ThemeContext";
import { useWorkspaces } from "../context/WorkspaceContext";
import { useCommandShortcut } from "../hooks/useCommandShortcut";
import { useDocumentVisible } from "../hooks/useDocumentVisible";
import { useMessageNotifications } from "../hooks/useMessageNotifications";
import { usePresence } from "../hooks/usePresence";
import { useResource } from "../hooks/useResource";
import { unreadCountsOf, useUnread } from "../hooks/useUnread";
import { channelService, workspaceService } from "../services";
import { sameId } from "../utils/format";
import { activeConversationKey, conversationPath } from "../utils/notifications";
import { isWorkspaceOwner } from "../utils/permissions";

const loadCommandPalette = () => import("../components/CommandPalette");
const CommandPalette = lazy(loadCommandPalette);

const SIDEBAR_ID = "workspace-sidebar";

const WorkspaceScreen = () => {
  const { workspace_id: workspaceId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { user, workspaces, status, error, reload, addWorkspace, removeWorkspace } = useWorkspaces();
  const workspace = workspaces.find((item) => sameId(item.id, workspaceId));
  const openConversation = useCallback(
    (key) => navigate(`/workspace/${workspaceId}/${conversationPath(key)}`),
    [navigate, workspaceId]
  );
  const activeKey = activeConversationKey(location.pathname);
  const isVisible = useDocumentVisible();
  const notifications = useMessageNotifications(workspaceId, activeKey, openConversation);
  const unread = useUnread(workspace ? workspaceId : null);
  const { handleEvent: handleNotification } = notifications;
  const { handleEvent: handleUnread, resync: resyncUnread } = unread;
  const handleWorkspaceEvent = useCallback(
    (event) => {
      handleNotification(event);
      handleUnread(event);
    },
    [handleNotification, handleUnread]
  );
  const presence = usePresence(workspace ? workspaceId : null, handleWorkspaceEvent, resyncUnread);
  const channels = useResource(() => channelService.getByWorkspace(workspaceId), workspaceId);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [modal, setModal] = useState(null);
  const [palette, setPalette] = useState(null);
  const { theme, toggleTheme } = useTheme();
  const { setData: setChannels, reload: reloadChannels } = channels;
  const isOwner = isWorkspaceOwner(workspace, user);
  const workspaceName = workspace?.name;
  const openModal = modal?.type ?? null;
  const setOpenModal = useCallback((type) => setModal(type ? { type } : null), []);
  const openChannelModal = useCallback((type, channel) => setModal({ type, channel }), []);
  const deletingRef = useRef(false);

  const runDeletion = useCallback(async (action) => {
    deletingRef.current = true;

    try {
      return await action();
    } catch (caught) {
      deletingRef.current = false;
      throw caught;
    }
  }, []);

  useEffect(() => {
    const ids = [
      window.setTimeout(loadCommandPalette, 1500),
      window.setTimeout(() => import("../components/EmojiPicker"), 4000)
    ];

    return () => ids.forEach((id) => window.clearTimeout(id));
  }, []);

  const openPalette = useCallback(() => setPalette("open"), []);
  useCommandShortcut(() => setPalette((current) => (current === "open" ? "closed" : "open")));

  useEffect(() => {
    setIsSidebarOpen(false);
    deletingRef.current = false;
  }, [location.pathname]);

  const handleChannelCreated = useCallback(
    (channel) => {
      setChannels((previous) => [...(previous ?? []), channel]);
      setOpenModal(null);
      toast.success(`Canal #${channel.name} creado.`);
      navigate(`/workspace/${workspaceId}/channel/${channel.id}`);
    },
    [setChannels, setOpenModal, navigate, workspaceId]
  );

  const handleChannelRenamed = useCallback(
    (channel) => {
      setChannels((previous) => (previous ?? []).map((item) => (item.id === channel.id ? channel : item)));
      setOpenModal(null);
      toast.success(`El canal ahora se llama #${channel.name}.`);
    },
    [setChannels, setOpenModal]
  );

  const handleChannelDeleted = useCallback(
    (channel) => {
      const remaining = (channels.data ?? []).filter((item) => item.id !== channel.id);

      setChannels(remaining);
      setOpenModal(null);
      toast.success(`Canal #${channel.name} borrado.`);
      navigate(remaining[0] ? `/workspace/${workspaceId}/channel/${remaining[0].id}` : `/workspace/${workspaceId}`, {
        replace: true
      });
    },
    [channels.data, setChannels, setOpenModal, navigate, workspaceId]
  );

  const handleWorkspaceSaved = useCallback(
    (saved) => {
      addWorkspace(saved);
      setOpenModal(null);
      toast.success("Espacio de trabajo actualizado.");
    },
    [addWorkspace, setOpenModal]
  );

  const leaveWorkspace = useCallback(
    (message) => {
      removeWorkspace(Number(workspaceId));
      toast.info(message);
      navigate("/home", { replace: true });
    },
    [removeWorkspace, navigate, workspaceId]
  );

  const handleMembersChange = useCallback(
    (members) => {
      if (workspace) addWorkspace({ ...workspace, members });
    },
    [workspace, addWorkspace]
  );

  const handleAccessLost = useCallback(async () => {
    if (deletingRef.current) return;

    try {
      addWorkspace(await workspaceService.get(workspaceId));
    } catch (caught) {
      if (caught?.status === 404) {
        leaveWorkspace(`Ya no tenés acceso a ${workspaceName ?? "ese espacio de trabajo"}.`);
        return;
      }
    }

    reloadChannels();
    toast.info("Esa conversación ya no está disponible.");
    navigate(`/workspace/${workspaceId}`, { replace: true });
  }, [addWorkspace, leaveWorkspace, reloadChannels, navigate, workspaceId, workspaceName]);

  if (status === "loading") {
    return (
      <div className="page page--center">
        <LoadingState>Cargando espacio de trabajo...</LoadingState>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="page page--center">
        <ErrorState error={error} onRetry={reload} />
      </div>
    );
  }

  if (!workspace) {
    return (
      <div className="page page--center">
        <div className="panel panel--compact">
          <h1 className="panel__title">Espacio de trabajo no encontrado</h1>
          <p className="panel__subtitle">No existe o no sos miembro.</p>
          <Link to="/home" className="button button--primary">
            Volver a mis espacios
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="workspace">
      <header className="workspace__topbar">
        <button
          type="button"
          className="icon-button workspace__menu"
          aria-controls={SIDEBAR_ID}
          aria-expanded={isSidebarOpen}
          aria-label={isSidebarOpen ? "Cerrar menú" : "Abrir menú"}
          onClick={() => setIsSidebarOpen((open) => !open)}
        >
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
            <path fill="currentColor" d="M3 6h18v2H3zm0 5h18v2H3zm0 5h18v2H3z" />
          </svg>
        </button>
        <Brand />
        <Link to={`/workspace/${workspace.id}`} className="workspace__name">
          <Avatar name={workspace.name} src={workspace.image_url} size="sm" shape="square" />
          <span>{workspace.name}</span>
        </Link>
        {isOwner && (
          <button
            type="button"
            className="icon-button workspace__settings"
            aria-label="Configurar el espacio de trabajo"
            onClick={() => setOpenModal("settings")}
          >
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
              <path
                fill="currentColor"
                d="M19.4 13a7.6 7.6 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.4 7.4 0 0 0-1.7-1L15 3h-4l-.4 2.9a7.4 7.4 0 0 0-1.7 1l-2.5-1-2 3.5L6.6 11a7.6 7.6 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1a7.4 7.4 0 0 0 1.7 1L11 21h4l.4-2.9a7.4 7.4 0 0 0 1.7-1l2.5 1 2-3.5L19.4 13ZM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7Z"
              />
            </svg>
          </button>
        )}
        <button type="button" className="search-trigger" onClick={openPalette}
          onPointerEnter={loadCommandPalette}
          aria-label="Buscar canales y personas (Ctrl+K)"
        >
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
            <path
              fill="currentColor"
              d="M15.5 14h-.8l-.3-.3A6.5 6.5 0 1 0 14 15.5l.3.3v.8l5 5 1.5-1.5-5-5Zm-6 0a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9Z"
            />
          </svg>
          <span className="search-trigger__text">Buscar</span>
          <kbd className="search-trigger__keys">Ctrl K</kbd>
        </button>
        <div className="workspace__topbar-actions">
          <button
            type="button"
            className="icon-button theme-toggle"
            onClick={toggleTheme}
            aria-label={theme === "dark" ? "Cambiar a tema claro" : "Cambiar a tema oscuro"}
          >
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
              {theme === "dark" ? (
                <path
                  fill="currentColor"
                  d="M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10Zm0-5h-1v3h2V2Zm0 17h-1v3h2v-3ZM2 11v2h3v-2H2Zm17 0v2h3v-2h-3ZM5.6 4.2 4.2 5.6l2.1 2.1 1.4-1.4-2.1-2.1Zm12.7 12.1-1.4 1.4 2.1 2.1 1.4-1.4-2.1-2.1ZM4.2 18.4l1.4 1.4 2.1-2.1-1.4-1.4-2.1 2.1ZM17.7 5.6l1.4-1.4-1.4-1.4-2.1 2.1 1.4 1.4 2.1-2.1Z"
                />
              ) : (
                <path fill="currentColor" d="M12.3 3a9 9 0 1 0 8.7 11.5A7 7 0 0 1 12.3 3Z" />
              )}
            </svg>
          </button>
          <Link to="/home" className="button button--ghost button--small workspace__home-link">
            Mis espacios
          </Link>
          <UserButton />
        </div>
      </header>

      <div className="workspace__body">
        <WorkspaceSidebar
          id={SIDEBAR_ID}
          workspace={workspace}
          channels={channels}
          currentUser={user}
          presence={presence}
          isOpen={isSidebarOpen}
          unreadCounts={unreadCountsOf(unread.entries, isVisible ? activeKey : null)}
          activity={notifications.activity}
          notificationPermission={notifications.permission}
          onEnableNotifications={notifications.requestPermission}
          onCreateChannel={() => setOpenModal("channel")}
          onInvite={() => setOpenModal("invite")}
          onShowMembers={() => setOpenModal("members")}
        />
        {isSidebarOpen && (
          <div className="workspace__scrim" aria-hidden="true" onClick={() => setIsSidebarOpen(false)} />
        )}
        <main className="workspace__main">
          <Outlet
            context={{
              workspace,
              channels,
              user,
              presence,
              unread,
              isOwner,
              openCreateChannel: () => setOpenModal("channel"),
              openChannelModal,
              onAccessLost: handleAccessLost
            }}
          />
        </main>
      </div>

      {openModal === "channel" && (
        <CreateChannelModal
          workspaceId={workspace.id}
          onCreated={handleChannelCreated}
          onClose={() => setOpenModal(null)}
        />
      )}
      {openModal === "invite" && (
        <InviteModal workspace={workspace} canRegenerate={isOwner} onClose={() => setOpenModal(null)} />
      )}
      {openModal === "members" && (
        <MembersModal
          workspace={workspace}
          currentUser={user}
          isOwner={isOwner}
          guard={runDeletion}
          onMembersChange={handleMembersChange}
          onLeft={() => leaveWorkspace(`Saliste de ${workspace.name}.`)}
          onClose={() => setOpenModal(null)}
        />
      )}
      {openModal === "settings" && (
        <WorkspaceSettingsModal
          workspace={workspace}
          onSaved={handleWorkspaceSaved}
          onDelete={() => setOpenModal("delete-workspace")}
          onClose={() => setOpenModal(null)}
        />
      )}
      {openModal === "delete-workspace" && (
        <ConfirmDialog
          title={`Borrar ${workspace.name}`}
          confirmLabel="Borrar espacio de trabajo"
          pendingLabel="Borrando..."
          requiredText={workspace.name}
          onConfirm={() => runDeletion(() => workspaceService.remove(workspace.id))}
          onDone={() => leaveWorkspace(`Borraste ${workspace.name}.`)}
          onClose={() => setOpenModal(null)}
        >
          <p>
            Se borran el espacio de trabajo, sus canales, mensajes y adjuntos para todos sus miembros. No se puede
            deshacer.
          </p>
        </ConfirmDialog>
      )}
      {openModal === "rename-channel" && (
        <RenameChannelModal channel={modal.channel} onRenamed={handleChannelRenamed} onClose={() => setOpenModal(null)} />
      )}
      {openModal === "delete-channel" && (
        <ConfirmDialog
          title={`Borrar #${modal.channel.name}`}
          confirmLabel="Borrar canal"
          pendingLabel="Borrando..."
          onConfirm={() => runDeletion(() => channelService.remove(modal.channel.id))}
          onDone={() => handleChannelDeleted(modal.channel)}
          onClose={() => setOpenModal(null)}
        >
          <p>Se borran el canal y todos sus mensajes para todos los miembros. No se puede deshacer.</p>
        </ConfirmDialog>
      )}
      {palette && (
        <Suspense fallback={null}>
          <CommandPalette
            open={palette === "open"}
            onOpenChange={(isOpen) => setPalette(isOpen ? "open" : "closed")}
            workspace={workspace}
            channels={channels}
            currentUser={user}
            theme={theme}
            onCreateChannel={() => setOpenModal("channel")}
            onInvite={() => setOpenModal("invite")}
            onToggleTheme={toggleTheme}
          />
        </Suspense>
      )}
    </div>
  );
};

export default WorkspaceScreen;
