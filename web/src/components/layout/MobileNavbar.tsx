import { Sheet, SheetContent } from '@/components/ui/primitives/sheet';
import {
  Menu,
  LayoutDashboard,
  User,
  UserPlus,
  Car,
  Users,
  Receipt,
  FileText,
  LogOut,
  Captions,
} from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/stores/useAuthStore';
import clsx from 'clsx';
import { useState } from 'react';

type MobileNavProps = {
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

export default function MobileNavBar({ role }: MobileNavProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const [isOpen, setIsOpen] = useState(false);

  const {
    uid,
    companyName,
    companyId,
    logout,
    isImpersonating,
    stopImpersonation,
  } = useAuthStore();

  const isLoggedIn = !!uid;

  const showCompanyName =
    Boolean(companyName) && (role !== 'admin' || isImpersonating);

  const isAdminHome = role === 'admin' && !isImpersonating;

  // Match Sidebar logic
  const effectiveRole = role === 'admin' && isImpersonating ? 'client' : role;

  const filteredMenu = isAdminHome
    ? fullMenu.filter((item) => item.path === '/my-profile')
    : fullMenu.filter((item) => item.roles.includes(effectiveRole));

  const impersonationPrefix =
    isImpersonating && companyId ? `/impersonate/${companyId}` : '';

  const activePath =
    impersonationPrefix && location.pathname.startsWith(impersonationPrefix)
      ? location.pathname.slice(impersonationPrefix.length) || '/'
      : location.pathname;

  const handleLogout = async () => {
    try {
      logout();
      navigate('/login');
    } catch (err) {
      console.error('Logout failed', err);
    }
  };

  return (
    <Sheet open={isOpen} onOpenChange={setIsOpen}>
      {/* Mobile trigger */}
      <button
        onClick={() => setIsOpen(true)}
        className="md:hidden p-2 rounded-lg hover:bg-gray-100 transition-colors"
      >
        <Menu className="h-6 w-6 text-gray-700" />
      </button>

      <SheetContent
        side="left"
        className="w-[280px] p-0 bg-gradient-to-b from-primary to-primary/90"
      >
        {/* Header */}
        <div className="p-6 border-b border-white/10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-white/20 rounded-lg flex items-center justify-center">
              <LayoutDashboard className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="font-semibold text-lg text-white">
                FRSM Platform
              </h2>
              {showCompanyName && (
                <p className="text-xs text-white/70 truncate max-w-[140px]">
                  {companyName}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Navigation */}
        <div className="flex flex-col h-full">
          <nav className="px-4 py-6 space-y-2 flex-1">
            {isAdminHome && (
              <div className="mb-4">
                <button
                  onClick={() => {
                    setIsOpen(false);
                    navigate('/dashboard');
                  }}
                  className={clsx(
                    'group flex items-center gap-3 px-3 py-3 rounded-lg transition-all duration-200 relative w-full',
                    'text-white/80 hover:bg-white/10 hover:text-white',
                  )}
                >
                  <LayoutDashboard className="w-5 h-5 text-white/70 group-hover:text-white transition-colors" />
                  <span className="font-medium text-sm flex-1">
                    Back to Portal
                  </span>
                  <div className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-8 bg-white rounded-r-full" />
                </button>
              </div>
            )}

            {/* Impersonation banner */}
            {isImpersonating && (
              <div className="mb-4">
                <div className="px-3 py-2 text-xs text-white/70 uppercase tracking-wide">
                  Viewing as client
                </div>

                <button
                  onClick={() => {
                    setIsOpen(false);
                    navigate('/my-profile', { replace: true });
                    stopImpersonation();
                  }}
                  className={clsx(
                    'group flex items-center gap-3 px-3 py-3 rounded-lg transition-all duration-200 relative w-full',
                    'text-white/80 hover:bg-white/20 hover:text-white',
                  )}
                >
                  <User className="w-5 h-5 text-white/70 group-hover:text-white transition-colors" />
                  <span className="font-medium text-sm flex-1">
                    Back to Admin Profile
                  </span>

                  <div className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-8 bg-white rounded-r-full" />
                </button>
              </div>
            )}

            {/* Menu items */}
            {isLoggedIn ? (
              filteredMenu.map((item) => {
                const Icon = item.icon;
                const isActive = activePath === item.path;

                const to = impersonationPrefix
                  ? `${impersonationPrefix}${item.path}`
                  : item.path;

                return (
                  <Link
                    key={item.name}
                    to={to}
                    onClick={() => setIsOpen(false)}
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
                    <span className="font-medium text-sm flex-1">
                      {item.name}
                    </span>

                    {isActive && (
                      <div className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-8 bg-white rounded-r-full" />
                    )}
                  </Link>
                );
              })
            ) : (
              <>
                <Link
                  to="/login"
                  onClick={() => setIsOpen(false)}
                  className="flex items-center gap-3 px-3 py-3 rounded-lg text-white/80 hover:bg-white/10 hover:text-white transition-all duration-200"
                >
                  <User className="w-5 h-5 text-white/70" />
                  <span className="font-medium text-sm">Login</span>
                </Link>

                <Link
                  to="/register"
                  onClick={() => setIsOpen(false)}
                  className="flex items-center gap-3 px-3 py-3 rounded-lg bg-white text-primary hover:bg-white/90 transition-all duration-200"
                >
                  <UserPlus className="w-5 h-5 text-primary" />
                  <span className="font-medium text-sm">REGISTER</span>
                </Link>
              </>
            )}
          </nav>

          {/* Logout */}
          {isLoggedIn && (
            <div className="p-4 border-t border-white/10">
              <button
                onClick={() => {
                  handleLogout();
                  setIsOpen(false);
                }}
                className="group flex items-center gap-3 px-3 py-3 rounded-lg transition-all duration-200 text-white/80 hover:bg-red-500/20 hover:text-white w-full"
              >
                <LogOut className="w-5 h-5 text-white/70 group-hover:text-white transition-colors" />
                <span className="font-medium text-sm">Logout</span>
              </button>
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
