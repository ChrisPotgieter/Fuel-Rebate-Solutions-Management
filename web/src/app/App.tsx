import { useAuthListener } from '@/hooks/useAuthListener';
import Navbar from '@/components/layout/Navbar';
import Footer from '@/components/layout/Footer';
import RootRoutes from '@/app/routes/RootRoutes';
import { Toaster } from 'sonner';

function App() {
  useAuthListener();
  return (
    <div className="overflow-x-hidden">
      <Navbar />
      <RootRoutes />
      <Footer />
      <Toaster position="bottom-center" />
    </div>
  );
}

export default App;
