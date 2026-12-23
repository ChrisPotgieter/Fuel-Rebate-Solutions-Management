// components/layout/Sidebar.tsx
import { Link, useLocation, useNavigate } from 'react-router-dom';
import clsx from 'clsx';
import { useAuthStore } from '@/stores/useAuthStore';
import {
  LayoutDashboard,
  User,
  Car,
  Users,
  Receipt,
  FileText,
  LogOut,
  ChevronRight,
  Captions,
} from 'lucide-react';

type SidebarProps = {
  role: 'client' | 'accountant' | 'admin';
};

const fullMenu = [
  {
    name: 'Dashboard',
    path: '/dashboard',
    roles: ['client', 'accountant'],
    icon: LayoutDashboard,
  },
  {
    name: 'My Profile',
    path: '/my-profile',
    roles: ['client', 'accountant', 'admin'],
    icon: User,
  },
  {
    name: 'Dropdown Catalogs',
    path: '/dropdowns',
    roles: ['admin'],
    icon: Captions,
  },
  {
    name: 'Vehicles',
    path: '/vehicles',
    roles: ['client'],
    icon: Car,
  },
  {
    name: 'Users/ Drivers',
    path: '/users',
    roles: ['client'],
    icon: Users,
  },
  {
    name: 'Transactions',
    path: '/transactions',
    roles: ['client'],
    icon: Receipt,
  },
  {
    name: 'Reports',
    path: '/reports',
    roles: ['client', 'accountant'],
    icon: FileText,
  },
];

export default function Sidebar({ role }: SidebarProps) {
  const location = useLocation();
  const { logout, companyName, companyId, isImpersonating, stopImpersonation } =
    useAuthStore();
  const navigate = useNavigate();

  const impersonationPrefix =
    isImpersonating && companyId ? `/impersonate/${companyId}` : '';

  const activePath =
    impersonationPrefix && location.pathname.startsWith(impersonationPrefix)
      ? location.pathname.slice(impersonationPrefix.length) || '/'
      : location.pathname;

  const showCompanyName =
    Boolean(companyName) && (role !== 'admin' || isImpersonating);

  const handleLogout = async () => {
    try {
      logout();
      navigate('/login');
    } catch (err) {
      console.error('Logout failed', err);
    }
  };

  const isAdminHome = role === 'admin' && !isImpersonating;

  const effectiveRole = role === 'admin' && isImpersonating ? 'client' : role;

  const filteredMenu = isAdminHome
    ? fullMenu.filter((item) =>
        ['/my-profile', '/dropdowns'].includes(item.path),
      )
    : fullMenu.filter((item) => item.roles.includes(effectiveRole!));
  return (
    <aside className="bg-primary text-white w-64 fixed min-h-screen left-0 top-0 hidden md:block shadow-xl overflow-y-auto z-40">
      {/* Header */}
      <div className="px-6 py-8 border-b border-white/10">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-white/20 rounded-lg flex items-center justify-center">
            <LayoutDashboard className="w-5 h-5 text-white" />
          </div>
          <div>
            <h2 className="font-semibold text-lg">FRSM Platform</h2>
            {showCompanyName ? (
              <p className="text-xs text-white/70 truncate max-w-[140px]">
                {companyName}
              </p>
            ) : null}
          </div>
        </div>
      </div>

      {/* Navigation */}
      <nav className="px-4 py-6 space-y-2">
        {isImpersonating && (
          <div className="mb-4">
            {/* Status */}
            <div className="px-3 py-2 text-xs text-white-300 uppercase tracking-wide">
              Viewing as client
            </div>

            {/* Back to admin button */}
            <button
              onClick={() => {
                navigate('/my-profile', { replace: true });
                stopImpersonation();
              }}
              className={clsx(
                'group flex items-center gap-3 px-3 py-3 rounded-lg transition-all duration-200 relative w-full',
                'text-wite-300 hover:bg-white-400/20 hover:text-white-200',
              )}
            >
              <User className="w-5 h-5 text-white-300 group-hover:text-white-200 transition-colors" />
              <span className="font-medium text-sm flex-1">
                Back to Admin Profile
              </span>

              <ChevronRight className="w-4 h-4 text-white-300/70" />

              {/* Left indicator bar */}
              <div className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-8 bg-white-300 rounded-r-full" />
            </button>
          </div>
        )}

        {filteredMenu.map((item) => {
          const Icon = item.icon;
          const isActive = activePath === item.path;

          const to = impersonationPrefix
            ? `${impersonationPrefix}${item.path}`
            : item.path;

          return (
            <Link
              key={item.name}
              to={to}
              className={clsx(
                'group flex items-center gap-3 px-3 py-3 rounded-lg transition-all duration-200 relative',
                isActive
                  ? 'bg-white/20 text-white shadow-lg'
                  : 'text-white/80 hover:bg-white/10 hover:text-white',
              )}
            >
              <Icon
                className={clsx(
                  'w-5 h-5 transition-colors',
                  isActive
                    ? 'text-white'
                    : 'text-white/70 group-hover:text-white',
                )}
              />
              <span className="font-medium text-sm flex-1">{item.name}</span>
              {isActive && <ChevronRight className="w-4 h-4 text-white/70" />}

              {/* Active indicator */}
              {isActive && (
                <div className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-8 bg-white rounded-r-full" />
              )}
            </Link>
          );
        })}
      </nav>

      {/* Logout Button */}
      <div className="absolute bottom-0 left-0 right-0 p-4 border-t border-white/10">
        <button
          onClick={handleLogout}
          className="group flex items-center gap-3 px-3 py-3 rounded-lg transition-all duration-200 text-white/80 hover:bg-red-500/20 hover:text-white w-full"
        >
          <LogOut className="w-5 h-5 text-white/70 group-hover:text-white transition-colors" />
          <span className="font-medium text-sm">Logout</span>
        </button>
      </div>
    </aside>
  );
}
