import { BrowserRouter, Route, Routes, useParams } from "react-router-dom";

import Footer from "./components/Footer.jsx";
import Navbar from "./components/Navbar.jsx";
import AdminHostelsPage from "./features/hostel-management/pages/AdminHostelsPage.jsx";
import AdminRoomsPage from "./features/hostel-management/pages/AdminRoomsPage.jsx";
import HostelDetailPage from "./features/hostel-management/pages/HostelDetailPage.jsx";
import HostelListPage from "./features/hostel-management/pages/HostelListPage.jsx";
import RoomListPage from "./features/hostel-management/pages/RoomListPage.jsx";
import Home from "./pages/Home.jsx";
import Login from "./pages/Login.jsx";
import Payment from "./pages/Payment.jsx";
import Register from "./pages/Register.jsx";
import "./App.css";
import "./features/hostel-management/styles/hostels.css";

function HostelDetailRoute() {
  const { hostelId } = useParams();
  return <HostelDetailPage hostelId={hostelId} />;
}

function RoomListRoute() {
  const { hostelId } = useParams();
  return <RoomListPage hostelId={hostelId} />;
}

export default function App() {
  return (
    <BrowserRouter>
      <Navbar />
      <main>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/payment" element={<Payment />} />
          <Route path="/hostels" element={<HostelListPage />} />
          <Route path="/hostels/:hostelId" element={<HostelDetailRoute />} />
          <Route
            path="/hostels/:hostelId/rooms"
            element={<RoomListRoute />}
          />
          <Route path="/admin/hostels" element={<AdminHostelsPage />} />
          <Route path="/admin/rooms" element={<AdminRoomsPage />} />
          <Route path="*" element={<HostelListPage />} />
        </Routes>
      </main>
      <Footer />
    </BrowserRouter>
  );
}
