import { NavLink } from "react-router-dom";

export default function AdminNav() {
  return (
    <nav className="admin-management-nav" aria-label="Administrator pages">
      <NavLink to="/admin" end>Dashboard</NavLink>
      <NavLink to="/admin/hostels">Hostels</NavLink>
      <NavLink to="/admin/rooms">Rooms</NavLink>
    </nav>
  );
}
