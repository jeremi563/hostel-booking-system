
import { Link } from "react-router-dom";

function Footer() {
  return (
    <footer className="footer">
      <div className="footer-content">

        <div>
          <Link to="/" className="logo footer-logo">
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
          <Link to="/">Home</Link>
          <Link to="/login">Login</Link>
          <Link to="/register">Register</Link>
          <Link to="/#about">About Us</Link>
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
