import { useState } from "react";
import { NavLink, useLocation } from "react-router-dom";

import {
  FiTrendingUp,
  FiSettings,
  FiActivity,
  FiLayers,
  FiPhoneCall,
  FiBarChart2,
  FiChevronDown,
  FiChevronRight,
  FiChevronLeft,
  FiUploadCloud,
  FiFile,
  FiClipboard,
  FiCalendar,
  FiPackage,
  FiUsers,
  FiGitBranch,
  FiX,
  FiDatabase,
  FiUserCheck,
  FiTruck,
  FiUser,
} from "react-icons/fi";

import "./Sidebar.css";

function Sidebar({ user, collapsed, mobileOpen, onClose, onToggle }) {
  const location = useLocation();

  const isManager = user?.role === "manager";

  const [importsOpen, setImportsOpen] = useState(
    location.pathname.includes("-import"),
  );

  const [managementOpen, setManagementOpen] = useState(
    [
      "/case-status-management",
      "/model-management",
      "/users",
      "/branches",
      "/service-advisers",
      "/cxm-management",
    ].includes(location.pathname),
  );

  const menuItems = [
    {
      title: "Sales Data",
      path: "/sales-data",
      icon: <FiTrendingUp />,
      roles: ["admin", "user"],
    },
    {
      title: "Service Data",
      path: "/service-data",
      icon: <FiActivity />,
      roles: ["admin", "user"],
    },
    {
      title: "Service Action",
      path: "/service-action",
      icon: <FiSettings />,
      roles: ["admin", "user"],
    },
    {
      title: "Service Action Master",
      path: "/service-action-master",
      icon: <FiDatabase />,
      roles: ["admin", "user"],
    },
    {
      title: "Chassis Master",
      path: "/chassis-master",
      icon: <FiLayers />,
      roles: ["admin", "user", "manager"],
    },
    {
      title: "Reception Tracker",
      path: "/reception-tracker",
      icon: <FiClipboard />,
      roles: ["admin", "user", "manager"],
    },
    {
      title: "Follow-up Dashboard",
      path: "/followups",
      icon: <FiPhoneCall />,
      roles: ["admin", "user", "manager"],
    },
    {
      title: "Branch Status",
      path: "/telecaller-dashboard",
      icon: <FiBarChart2 />,
      roles: ["admin", "user", "manager"],
    },
    {
      title: "Daily Vehicle Status",
      path: "/daily-vehicle-status",
      icon: <FiTruck />,
      roles: ["admin", "manager", "user"],
    },
    {
      title: "Telecaller Performance",
      path: "/telecaller-calls",
      icon: <FiUsers />,
      roles: ["admin", "user", "manager"],
    },

    {
      title: "PSF Dashboard",
      path: "/psf-dashboard",
      icon: <FiClipboard />,
      roles: ["admin", "manager", "user"],
    },
    {
      title: "PSF Follow-ups",
      path: "/psf-followups",
      icon: <FiCalendar />,
      roles: ["admin", "manager", "user"],
    },
  ];

  const importItems = [
    {
      title: "Sales Excel Import",
      path: "/sales-import",
      icon: <FiFile />,
      roles: ["admin"],
    },
    {
      title: "Service Excel Import",
      path: "/service-import",
      icon: <FiFile />,
      roles: ["admin"],
    },
    {
      title: "Service Action Import",
      path: "/service-action-import",
      icon: <FiUploadCloud />,
      roles: ["admin"],
    },
  ];

  const managementItems = [
    {
      title: "Case Status Management",
      path: "/case-status-management",
      icon: <FiClipboard />,
      roles: ["admin"],
    },
    {
      title: "Model Management",
      path: "/model-management",
      icon: <FiPackage />,
      roles: ["admin"],
    },
    {
      title: "User Management",
      path: "/users",
      icon: <FiUsers />,
      roles: ["admin"],
    },
    {
      title: "Branch Management",
      path: "/branches",
      icon: <FiGitBranch />,
      roles: ["admin"],
    },
    {
      title: "Service Adviser Management",
      path: "/service-advisers",
      icon: <FiUserCheck />,
      roles: ["admin"],
    },
    {
      title: "CXM Management",
      path: "/cxm-management",
      icon: <FiUser />,
      roles: ["admin"],
    },
  ];

  const visibleItems = menuItems.filter((item) =>
    item.roles.includes(user?.role),
  );

  const visibleImports = importItems.filter((item) =>
    item.roles.includes(user?.role),
  );

  const visibleManagement = managementItems.filter((item) =>
    item.roles.includes(user?.role),
  );

  const sidebarClasses = [
    "rd-kit-sidebar",
    collapsed ? "rd-kit-sidebar-collapsed" : "",
    mobileOpen ? "rd-kit-sidebar-mobile-open" : "",
  ]
    .filter(Boolean)
    .join(" ");

  const renderLink = (item) => (
    <NavLink
      key={item.path}
      to={item.path}
      title={collapsed ? item.title : ""}
      onClick={onClose}
      className={({ isActive }) =>
        `rd-kit-sidebar-link ${isActive ? "active" : ""}`
      }
    >
      <span className="rd-kit-sidebar-icon">{item.icon}</span>
      <span className="rd-kit-sidebar-link-text">{item.title}</span>
    </NavLink>
  );

  const renderGroup = ({ title, icon, items, isOpen, onToggle: toggle }) => {
    if (!items.length) return null;

    return (
      <div className="rd-kit-sidebar-group">
        <button
          type="button"
          className={`rd-kit-sidebar-group-trigger ${
            items.some((item) => item.path === location.pathname)
              ? "group-active"
              : ""
          }`}
          onClick={() => {
            if (collapsed) {
              onToggle();
              return;
            }

            toggle(!isOpen);
          }}
          title={collapsed ? title : ""}
          aria-expanded={isOpen}
        >
          <span className="rd-kit-sidebar-icon">{icon}</span>
          <span className="rd-kit-sidebar-link-text">{title}</span>

          {!collapsed && (
            <span className="rd-kit-sidebar-group-arrow">
              {isOpen ? <FiChevronDown /> : <FiChevronRight />}
            </span>
          )}
        </button>

        {!collapsed && isOpen && (
          <div className="rd-kit-sidebar-submenu">{items.map(renderLink)}</div>
        )}
      </div>
    );
  };

  return (
    <aside className={sidebarClasses}>
      <div className="rd-kit-sidebar-brand">
        <div className="rd-kit-brand-icon">
          <FiDatabase />
        </div>

        <div className="rd-kit-brand-text">
          <strong>RETENTION</strong>
          <span>DATA MANAGEMENT</span>
        </div>

        <button
          type="button"
          className="rd-kit-sidebar-collapse"
          onClick={onToggle}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? <FiChevronRight /> : <FiChevronLeft />}
        </button>

        <button
          type="button"
          className="rd-kit-sidebar-close"
          onClick={onClose}
          aria-label="Close sidebar"
        >
          <FiX />
        </button>
      </div>

      <div className="rd-kit-sidebar-menu">
        <div className="rd-kit-sidebar-label">NAVIGATION</div>

        <nav className="rd-kit-sidebar-nav">
          {visibleItems.map(renderLink)}

          {renderGroup({
            title: "Excel Imports",
            icon: <FiUploadCloud />,
            items: visibleImports,
            isOpen: importsOpen,
            onToggle: setImportsOpen,
          })}

          {renderGroup({
            title: "Management",
            icon: <FiClipboard />,
            items: visibleManagement,
            isOpen: managementOpen,
            onToggle: setManagementOpen,
          })}
        </nav>
      </div>

      <div className="rd-kit-sidebar-bottom">
        <div className="rd-kit-sidebar-user">
          <div className="rd-kit-user-avatar">
            {user?.name?.charAt(0)?.toUpperCase() || "U"}
          </div>

          <div className="rd-kit-user-info">
            <strong>{user?.name || "User"}</strong>
            <span>
              {user?.role?.toUpperCase()}
              {isManager ? " · VIEW ONLY" : ""}
            </span>
          </div>
        </div>

        <div className="rd-kit-sidebar-version">RETENTION DATA SYSTEM</div>
      </div>
    </aside>
  );
}

export default Sidebar;
