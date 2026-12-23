import { Link } from 'react-router-dom';
import { useAuthStore } from '@/stores/useAuthStore';
import { useIsLoggedIn } from '@/stores/selectors';
import Logo from '/Logo.png';
import MobileNavBar from '@/components/layout/MobileNavbar';
import clsx from 'clsx';

const Navbar = () => {
  const { uid, companyName, role, isImpersonating } = useAuthStore();
  const isLoggedIn = useIsLoggedIn();
  const showCompanyName =
    Boolean(companyName) && (role !== 'admin' || isImpersonating);
  return (
    <header
      className={clsx(
        'sticky top-0 z-50 bg-white shadow-md border-b border-gray-200',
        { 'ml-0 md:ml-64': isLoggedIn },
      )}
    >
      <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between ">
        {/* Logo */}
        <div className="flex items-center justify-center gap-20">
          <a href="/">
            <img
              src={Logo}
              alt="FRSM Logo"
              className="w-34 md:w-42 object-contain"
            />
          </a>

          <span className="hidden md:flex text-black text-3xl font-semibold">
            {isLoggedIn
              ? showCompanyName
                ? companyName
                : 'My Account'
              : 'My Account'}
          </span>
        </div>

        {/* Desktop Nav */}
        <nav className="hidden md:flex items-center gap-6">
          {!uid ? (
            <Link
              to="/register"
              className="bg-primary text-white text-xs font-semibold px-10 py-2.5 rounded-full hover:bg-black transition"
            >
              REGISTER
            </Link>
          ) : showCompanyName ? (
            <span className="text-sm text-gray-600">{companyName}</span>
          ) : null}
        </nav>

        {/* Mobile Menu Toggle */}
        <MobileNavBar role={role ?? 'client'} />
      </div>
    </header>
  );
};

export default Navbar;
