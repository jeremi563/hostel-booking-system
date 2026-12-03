import { BrowserRouter, Navigate, Route, Routes, useParams } from "react-router-dom";

import Footer from "./components/Footer.jsx";
import Navbar from "./components/Navbar.jsx";
import { AuthProvider } from "./auth/AuthContext.jsx";
import ProtectedRoute from "./auth/ProtectedRoute.jsx";
import AdminOperationsPage from "./pages/AdminOperationsPage.jsx";
import BookingDetailPage from "./pages/BookingDetailPage.jsx";
import DashboardPage from "./pages/DashboardPage.jsx";
import AdminHostelsPage from "./features/hostel-management/pages/AdminHostelsPage.jsx";
import AdminRoomsPage from "./features/hostel-management/pages/AdminRoomsPage.jsx";
import HostelDetailPage from "./features/hostel-management/pages/HostelDetailPage.jsx";
import HostelListPage from "./features/hostel-management/pages/HostelListPage.jsx";
import RoomDetailPage from "./features/hostel-management/pages/RoomDetailPage.jsx";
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

function RoomDetailRoute() {
  const { roomId } = useParams();
  return <RoomDetailPage roomId={roomId} />;
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Navbar />
        <main>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="/payment" element={<Navigate to="/hostels" replace />} />
            <Route path="/hostels" element={<HostelListPage />} />
            <Route path="/hostels/:hostelId" element={<HostelDetailRoute />} />
            <Route path="/hostels/:hostelId/rooms" element={<RoomListRoute />} />
            <Route path="/rooms/:roomId" element={<RoomDetailRoute />} />
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute roles={["student"]}>
                  <DashboardPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/bookings/:bookingId"
              element={
                <ProtectedRoute roles={["student", "admin"]}>
                  <BookingDetailPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/payments/:paymentId"
              element={
                <ProtectedRoute roles={["student"]}>
                  <Payment />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin"
              element={
                <ProtectedRoute roles={["admin"]}>
                  <AdminOperationsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/hostels"
              element={
                <ProtectedRoute roles={["admin"]}>
                  <AdminHostelsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/rooms"
              element={
                <ProtectedRoute roles={["admin"]}>
                  <AdminRoomsPage />
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<Navigate to="/hostels" replace />} />
          </Routes>
        </main>
        <Footer />
      </AuthProvider>
    </BrowserRouter>
  );
}
