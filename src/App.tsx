import { lazy, Suspense } from "react";
import { Route, Routes } from "react-router-dom";
import Layout from "./components/Layout";
import Home from "./pages/Home";
import Services from "./pages/Services";
import ServiceDetail from "./pages/ServiceDetail";
import RequestPage from "./pages/RequestPage";
import Track from "./pages/Track";
import Info from "./pages/Info";
import CategoryPage from "./pages/CategoryPage";
import AccountRecovery from "./pages/AccountRecovery";
import Landing from "./pages/Landing";
import AgentApply from "./pages/AgentApply";

// Portals are split into their own bundles so the public site stays fast on slow connections.
const Account = lazy(() => import("./pages/account/Account"));
const AgentPortal = lazy(() => import("./pages/agent/AgentPortal"));
const AdminPortal = lazy(() => import("./pages/admin/AdminPortal"));
const Loading = <section className="block wrap">Loading…</section>;

export default function App() {
  return (
    <Layout>
      <Suspense fallback={Loading}>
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
          <Route path="/agents/apply" element={<AgentApply />} />
          <Route path="/account/*" element={<Account />} />
          <Route path="/agent/*" element={<AgentPortal />} />
          <Route path="/admin/*" element={<AdminPortal />} />
          <Route path="*" element={<section className="block wrap"><h2>Page not found</h2><p>Check the address, or <a href="/services">browse all services</a>.</p></section>} />
        </Routes>
      </Suspense>
    </Layout>
  );
}
