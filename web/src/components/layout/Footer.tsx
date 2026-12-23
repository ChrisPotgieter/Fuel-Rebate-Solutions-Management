import { Link } from 'react-router-dom';
import Logo from '/Logo.png';
import { useIsLoggedIn } from '@/stores/selectors';
import clsx from 'clsx';
const Footer = () => {
  const isLoggedIn = useIsLoggedIn();
  const semver = import.meta.env.VITE_APP_SEMVER ?? 'dev';
  return (
    <footer
      className={clsx('bg-primary text-white text-sm', {
        'ml-0 md:ml-64': isLoggedIn,
      })}
    >
      <div className="w-full lg:max-w-7xl mx-auto px-4 py-10 grid grid-cols-1 md:grid-cols-3 gap-8 items-start">
        {/* Policies */}
        <div>
          <h4 className="font-semibold text-base mb-3">Policies</h4>
          <ul className="space-y-2">
            <li>
              <Link
                to="/terms"
                className="hover:underline text-sm text-gray-300"
              >
                Terms & Conditions
              </Link>
            </li>
            <li>
              <Link
                to="/privacy"
                className="hover:underline text-sm text-gray-300"
              >
                Privacy Policy
              </Link>
            </li>
            <li>
              <Link
                to="/cookies"
                className="hover:underline text-sm text-gray-300"
              >
                Cookie Policy
              </Link>
            </li>
          </ul>
        </div>

        {/* Contact */}
        <div>
          <h4 className="font-semibold text-base mb-3">Contact Us</h4>
          <ul className="space-y-2">
            <li className="text-sm text-gray-300">
              Tel:{' '}
              <a href="tel:+27635199272" className="hover:underline ">
                +27 63 519 9272
              </a>
            </li>
            <li className="text-sm text-gray-300">
              Sales:{' '}
              <a
                href="mailto:info@fuelrebatesolution.co.za"
                className="hover:underline "
              >
                 Info@fuelrebatesolution.co.za
              </a>
            </li>
            <li className="text-sm text-gray-300">
              Support:{' '}
              <a
                href="mailto:Info@fuelrebatesolution.co.za"
                className="hover:underline "
              >
              Info@fuelrebatesolution.co.za
              </a>
            </li>
          </ul>
        </div>

        {/* Logo & Brand */}
        <div className="flex md:justify-end pr-20">
          <div className="text-right md:text-left">
            <a href="/">
              <img
                src={Logo}
                alt="FRSM Logo"
                className="w-52 mx-auto md:mx-0 mb-2"
              />
            </a>
          </div>
        </div>
      </div>

      <div className="bg-black">
        <div className="w-full lg:w-7xl mx-auto text-white text-xs py-3 px-4 flex items-center justify-between gap-4">
          <p className="text-left">
            © Rebate FRSManagement {new Date().getFullYear()} – All rights
            reserved
          </p>
          <p className="text-right text-gray-300">{semver}</p>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
