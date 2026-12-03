
import { useState } from "react";
import { NavLink, Link, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.jsx";
import { getDashboardPath } from "../auth/access.js";

function Navbar() {
    const { user, status, signOut } = useAuth();
    const navigate = useNavigate();
    const [signingOut, setSigningOut] = useState(false);
    const [error, setError] = useState("");

    async function handleSignOut() {
        setError("");
        setSigningOut(true);
        try {
            await signOut();
            navigate("/", { replace: true });
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setSigningOut(false);
        }
    }

    return (
        <nav className="navbar">
            <Link to="/" className="logo">
                <span className="logo-icon">C</span>
                CampusStay
            </Link>

            <div className="nav-links">
                <NavLink to="/" end>Home</NavLink>
                <Link to="/#about">About Us</Link>
                <NavLink to="/hostels">Accommodation</NavLink>
            </div>

            <div className="nav-actions">
                {status === "authenticated" ? (
                    <>
                        <Link to={getDashboardPath(user)} className="login-link">
                            {user.role === "admin" ? "Admin dashboard" : "My bookings"}
                        </Link>
                        <button className="login-link nav-signout" type="button" onClick={handleSignOut} disabled={signingOut}>
                            {signingOut ? "Signing out…" : "Sign out"}
                        </button>
                    </>
                ) : (
                    <>
                        <Link to="/login" className="login-link">Login</Link>
                        <Link to="/register" className="register-btn">Get Started</Link>
                    </>
                )}
            </div>
            {error && <span className="navbar-error" role="alert">{error}</span>}
        </nav>
    );
}

export default Navbar;
