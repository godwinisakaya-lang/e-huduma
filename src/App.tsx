import { Route, Routes } from "react-router-dom";
import Layout from "./components/Layout";
import Home from "./pages/Home";
import Services from "./pages/Services";
import ServiceDetail from "./pages/ServiceDetail";
import RequestPage from "./pages/RequestPage";
import Track from "./pages/Track";
import Info from "./pages/Info";
import Admin from "./pages/Admin";
import CategoryPage from "./pages/CategoryPage";
import AccountRecovery from "./pages/AccountRecovery";
import Landing from "./pages/Landing";

export default function App() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/services" element={<Services />} />
        <Route path="/account-recovery" element={<AccountRecovery />} />
        <Route path="/guides/:slug" element={<Landing />} />
        <Route path="/category/:id" element={<CategoryPage />} />
        <Route path="/services/:slug" element={<ServiceDetail />} />
        <Route path="/request" element={<RequestPage />} />
        <Route path="/track" element={<Track />} />
        <Route path="/about" element={<Info />} />
        <Route path="/admin" element={<Admin />} />
        <Route path="*" element={<section className="block wrap"><h2>Page not found</h2><p>Check the address, or <a href="/services">browse all services</a>.</p></section>} />
      </Routes>
    </Layout>
  );
}
