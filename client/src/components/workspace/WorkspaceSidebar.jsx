import { useAutoAnimate } from "@formkit/auto-animate/react";
import { Link, NavLink } from "react-router-dom";
import Avatar from "../Avatar";
import PresenceDot from "../PresenceDot";
import { ErrorState, SidebarSkeleton } from "../StatusView";
import UnreadBadge from "../UnreadBadge";
import { useTheme } from "../../context/ThemeContext";
import { byRecentActivity } from "../../utils/notifications";
import SidebarSection from "./SidebarSection";

const navClass = ({ isActive }) => `sidebar-link ${isActive ? "sidebar-link--active" : ""}`;
const ANIMATION = { duration: 180 };

const WorkspaceSidebar = ({
  id,
  workspace,
  channels,
  currentUser,
  presence = {},
  isOpen,
  unreadCounts = {},
  activity = {},
  notificationPermission,
  onEnableNotifications,
  onCreateChannel,
  onInvite,
  onShowMembers
}) => {
  const [channelListRef] = useAutoAnimate(ANIMATION);
  const [memberListRef] = useAutoAnimate(ANIMATION);
  const { theme, toggleTheme } = useTheme();
  const recentFirst = byRecentActivity(activity);
  const members = [...(workspace.members ?? [])]
    .sort((a, b) => (a.id === currentUser?.id ? -1 : b.id === currentUser?.id ? 1 : 0))
    .sort((a, b) => recentFirst(`dm:${a.id}`, `dm:${b.id}`));
  const sortedChannels =
    channels.status === "ready"
      ? [...channels.data].sort((a, b) => recentFirst(`channel:${a.id}`, `channel:${b.id}`))
      : [];

  return (
    <nav id={id} className={`sidebar ${isOpen ? "sidebar--open" : ""}`} aria-label={`Navegación de ${workspace.name}`}>
      <SidebarSection title="Canales">
        {channels.status === "loading" && <SidebarSkeleton>Cargando canales...</SidebarSkeleton>}
        {channels.status === "error" && <ErrorState error={channels.error} onRetry={channels.reload} />}
        {channels.status === "ready" && channels.data.length === 0 && <p className="sidebar__empty">No hay canales todavía.</p>}
        {channels.status === "ready" && channels.data.length > 0 && (
          <ul ref={channelListRef} className="sidebar__list">
            {sortedChannels.map((channel) => (
              <li key={channel.id}>
                <NavLink to={`channel/${channel.id}`} className={navClass}>
                  <span className="sidebar-link__icon" aria-hidden="true">
                    #
                  </span>
                  <span className="sidebar-link__label">{channel.name}</span>
                  <UnreadBadge count={unreadCounts[`channel:${channel.id}`]} />
                </NavLink>
              </li>
            ))}
          </ul>
        )}
        <button type="button" className="sidebar__action" onClick={onCreateChannel}>
          + Agregar canal
        </button>
      </SidebarSection>

      <SidebarSection title="Mensajes directos">
        <ul ref={memberListRef} className="sidebar__list">
          {members.map((member) => (
            <li key={member.id}>
              <NavLink to={`dm/${member.id}`} className={navClass}>
                <Avatar name={member.name} src={member.avatar_url} size="xs" />
                <span className="sidebar-link__label">
                  {member.name}
                  {member.id === currentUser?.id && <span className="muted"> (vos)</span>}
                </span>
                <PresenceDot status={presence[member.id]} />
                <UnreadBadge count={unreadCounts[`dm:${member.id}`]} />
              </NavLink>
            </li>
          ))}
        </ul>
        <button type="button" className="sidebar__action" onClick={onInvite}>
          + Invitar personas
        </button>
        <button type="button" className="sidebar__action" onClick={onShowMembers}>
          Ver miembros
        </button>
        {notificationPermission === "default" && (
          <button type="button" className="sidebar__action" onClick={onEnableNotifications}>
            Activar notificaciones
          </button>
        )}
      </SidebarSection>

      <div className="sidebar__footer">
        <Link to="/home" className="sidebar-link">
          Mis espacios
        </Link>
        <button type="button" className="sidebar-link" onClick={toggleTheme}>
          {theme === "dark" ? "Cambiar a tema claro" : "Cambiar a tema oscuro"}
        </button>
      </div>
    </nav>
  );
};

export default WorkspaceSidebar;
