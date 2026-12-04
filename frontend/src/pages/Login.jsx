
import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.jsx";
import { getDashboardPath } from "../auth/access.js";

// Go back to the requested page only if this account is allowed to open it.
function getReturnPath(from, user) {
    const blocked = user.role === "admin" ? /^\/(dashboard|payments)/ : /^\/admin/;
    return from && from !== "/" && !blocked.test(from) ? from : getDashboardPath(user);
}

function Login() {
    const { signIn, status, user } = useAuth();
    const location = useLocation();
    const navigate = useNavigate();
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [error, setError] = useState("");
    const [submitting, setSubmitting] = useState(false);

    const from = location.state?.from?.pathname;

    if (status === "authenticated") {
        return <Navigate to={getReturnPath(from, user)} replace />;
    }

    async function handleSubmit(event) {
        event.preventDefault();
        setError("");
        setSubmitting(true);
        try {
            const user = await signIn({ email, password });
            navigate(getReturnPath(from, user), {
                replace: true,
            });
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setSubmitting(false);
        }
    }

    return (
        <section className="auth-section">
            <div className="auth-card">
                <Link to="/" className="auth-logo">
                    <span className="logo-icon">C</span> CampusStay
                </Link>

                <h1>Welcome Back!</h1>
                <p className="auth-description">
                    Sign in to continue to your CampusStay account.
                </p>

                <form onSubmit={handleSubmit}>
                    {error && <p className="form-message form-message--error" role="alert">{error}</p>}
                    <label htmlFor="login-email">Email Address</label>
                    <input id="login-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="Enter your email" required />

                    <label htmlFor="login-password">Password</label>
                    <input id="login-password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Enter your password" required />

                    <button type="submit" className="primary-btn full-btn" disabled={submitting}>
                        {submitting ? "Signing in…" : "Sign In"}
                    </button>
                </form>

                <p className="auth-switch">
                    Don't have an account? <Link to="/register">Create Account</Link>
                </p>

                <Link to="/" className="back-home">← Back to Home</Link>
            </div>
        </section>
    );
}

export default Login;
