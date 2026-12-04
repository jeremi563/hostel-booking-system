import { useState } from "react";
import { NavLink, Link, useLocation } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.jsx";
import { getDashboardPath } from "../auth/access.js";

function Navbar() {
    const { user, status, signOut } = useAuth();
    const location = useLocation();
    const [signingOut, setSigningOut] = useState(false);
    const [error, setError] = useState("");
    // The menu closes by itself whenever the route changes.
    const [openAt, setOpenAt] = useState(null);
    const open = openAt === location.key;
    const signedIn = status === "authenticated";

    async function handleSignOut() {
        setError("");
        setSigningOut(true);
        try {
            await signOut();
            // A full reload drops the previous user's page state and return path.
            window.location.replace("/");
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setSigningOut(false);
        }
    }

    return (
        <nav className={`navbar${open ? " navbar--open" : ""}`}>
            <Link to={signedIn ? getDashboardPath(user) : "/"} className="logo">
                <span className="logo-icon">C</span>
                CampusStay
            </Link>

            <button
                type="button"
                className="nav-toggle"
                aria-expanded={open}
                aria-label="Menu"
                onClick={() => setOpenAt(open ? null : location.key)}
            >
                {open ? "✕" : "☰"}
            </button>

            <div className="nav-links">
                {status === "anonymous" && (
                    <>
                        <NavLink to="/" end>Home</NavLink>
                        <Link to="/#about">About Us</Link>
                    </>
                )}
                {signedIn && (
                    <NavLink to={getDashboardPath(user)} end>Dashboard</NavLink>
                )}
                <NavLink to="/hostels">Accommodation</NavLink>
            </div>

            <div className="nav-actions">
                {signedIn ? (
                    <>
                        <span className="nav-user">Hi, {user.first_name}</span>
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
