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