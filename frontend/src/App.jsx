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
import RoomListPage from "./features/hostel-management/pages/RoomListPage.jsx";
import AdminHostelsPage from "./features/hostel-management/pages/AdminHostelsPage.jsx";
import AdminRoomsPage from "./features/hostel-management/pages/AdminRoomsPage.jsx";
import "./features/hostel-management/styles/hostels.css";

const adminHostelsMatch = window.location.pathname.match(
  /^\/admin\/hostels\/?$/,
);
const adminRoomsMatch = window.location.pathname.match(/^\/admin\/rooms\/?$/);
const hostelRoomsMatch = window.location.pathname.match(
  /^\/hostels\/([^/]+)\/rooms\/?$/,
);
const hostelDetailMatch = window.location.pathname.match(
  /^\/hostels\/([^/]+)\/?$/,
);

export default function App() {
  if (adminHostelsMatch) {
    return <AdminHostelsPage />;
  }

  if (adminRoomsMatch) {
    return <AdminRoomsPage />;
  }

  if (hostelRoomsMatch) {
    return <RoomListPage hostelId={hostelRoomsMatch[1]} />;
  }

  if (hostelDetailMatch) {
    return <HostelDetailPage hostelId={hostelDetailMatch[1]} />;
  }

  return <HostelListPage />;
}
