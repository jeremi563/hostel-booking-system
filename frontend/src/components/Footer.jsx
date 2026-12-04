
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.jsx";
import { getDashboardPath } from "../auth/access.js";

function Footer() {
  const { status, user } = useAuth();
  const signedIn = status === "authenticated";
  const home = signedIn ? getDashboardPath(user) : "/";
  return (
    <footer className="footer">
      <div className="footer-content">

        <div>
          <Link to={home} className="logo footer-logo">
            <span className="logo-icon">C</span>
            CampusStay
          </Link>
          <p>
            Making student accommodation simple,
            comfortable and convenient.
          </p>
        </div>

        <div>
          <h3>Quick Links</h3>
          {signedIn ? (
            <>
              <Link to={home}>Dashboard</Link>
              <Link to="/hostels">Accommodation</Link>
            </>
          ) : (
            <>
              <Link to="/">Home</Link>
              <Link to="/login">Login</Link>
              <Link to="/register">Register</Link>
              <Link to="/#about">About Us</Link>
            </>
          )}
        </div>

        <div>
          <h3>Contact</h3>
          <p>Email: info@campusstay.com</p>
          <p>Location: Kenya</p>
        </div>

      </div>

      <div className="footer-bottom">
        © 2026 CampusStay. All rights reserved.
      </div>
    </footer>
  );
}

export default Footer;
