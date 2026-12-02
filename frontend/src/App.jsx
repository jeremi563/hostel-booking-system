import { BrowserRouter, Routes, Route } from "react-router-dom";

import Navbar from "./components/Navbar";
import Footer from "./components/Footer";

import Home from "./pages/Home";
import Login from "./pages/Login";
import Register from "./pages/Register";
import Payment from "./pages/Payment";

import "./App.css";

function App() {
  return (
    <BrowserRouter>
      <Navbar />

      <main>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/payment" element={<Payment />} />
        </Routes>
      </main>

      <Footer />
    </BrowserRouter>
  );
}

export default App;
import HostelDetailPage from "./features/hostel-management/pages/HostelDetailPage.jsx";
import HostelListPage from "./features/hostel-management/pages/HostelListPage.jsx";
import "./features/hostel-management/styles/hostels.css";

const hostelDetailMatch = window.location.pathname.match(
  /^\/hostels\/([^/]+)\/?$/,
);

export default function App() {
  if (hostelDetailMatch) {
    return (
      <HostelDetailPage hostelId={hostelDetailMatch[1]} />
    );
  }

  return <HostelListPage />;
}
