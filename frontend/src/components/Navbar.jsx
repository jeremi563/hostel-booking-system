
import { NavLink, Link } from "react-router-dom";

function Navbar() {
    return (
        <nav className="navbar">
            <Link to="/" className="logo">
                <span className="logo-icon">C</span>
                CampusStay
            </Link>

            <div className="nav-links">
                <NavLink to="/" end>Home</NavLink>
                <a href="/#about">About Us</a>
                <a href="/#featured">Accommodation</a>
            </div>

            <div className="nav-actions">
                <Link to="/login" className="login-link">Login</Link>
                <Link to="/register" className="register-btn">Get Started</Link>
            </div>
        </nav>
    );
}

export default Navbar;
