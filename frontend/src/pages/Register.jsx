
import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.jsx";
import { getDashboardPath } from "../auth/access.js";

function normalizeOptionalPhone(value) {
    const compact = value.trim().replace(/[\s()-]/g, "");
    if (/^0[17]\d{8}$/.test(compact)) return `+254${compact.slice(1)}`;
    if (/^254[17]\d{8}$/.test(compact)) return `+${compact}`;
    if (/^[17]\d{8}$/.test(compact)) return `+254${compact}`;
    return compact;
}

function Register() {
    const { register, status, user } = useAuth();
    const navigate = useNavigate();
    const [values, setValues] = useState({
        first_name: "",
        last_name: "",
        email: "",
        phone_number: "",
        password: "",
        confirm_password: "",
    });
    const [error, setError] = useState("");
    const [submitting, setSubmitting] = useState(false);

    if (status === "authenticated") {
        return <Navigate to={getDashboardPath(user)} replace />;
    }

    function update(field, value) {
        setValues((current) => ({ ...current, [field]: value }));
    }

    async function handleSubmit(event) {
        event.preventDefault();
        setError("");
        if (values.password !== values.confirm_password) {
            setError("Passwords do not match.");
            return;
        }
        const account = { ...values };
        delete account.confirm_password;
        if (!account.phone_number.trim()) {
            delete account.phone_number;
        } else {
            account.phone_number = normalizeOptionalPhone(account.phone_number);
            if (!/^\+[1-9]\d{7,14}$/.test(account.phone_number)) {
                setError("Enter a valid phone number in international format, such as +254712345678.");
                return;
            }
        }
        setSubmitting(true);
        try {
            await register(account);
            navigate("/dashboard", { replace: true });
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setSubmitting(false);
        }
    }

    return (
        <section className="auth-section">
            <div className="auth-card register-card">
                <Link to="/" className="auth-logo">
                    <span className="logo-icon">C</span> CampusStay
                </Link>

                <h1>Create Account</h1>
                <p className="auth-description">
                    Join CampusStay and find your perfect student home.
                </p>

                <form onSubmit={handleSubmit}>
                    {error && <p className="form-message form-message--error" role="alert">{error}</p>}
                    <label htmlFor="register-first-name">First Name</label>
                    <input id="register-first-name" autoComplete="given-name" value={values.first_name} onChange={(event) => update("first_name", event.target.value)} placeholder="First name" required maxLength={100} />

                    <label htmlFor="register-last-name">Last Name</label>
                    <input id="register-last-name" autoComplete="family-name" value={values.last_name} onChange={(event) => update("last_name", event.target.value)} placeholder="Last name" required maxLength={100} />

                    <label htmlFor="register-email">Email Address</label>
                    <input id="register-email" type="email" autoComplete="email" value={values.email} onChange={(event) => update("email", event.target.value)} placeholder="Enter your email" required />

                    <label htmlFor="register-phone">Phone Number (optional)</label>
                    <input id="register-phone" type="tel" autoComplete="tel" value={values.phone_number} onChange={(event) => update("phone_number", event.target.value)} placeholder="+254712345678" />

                    <label htmlFor="register-password">Password</label>
                    <input id="register-password" type="password" autoComplete="new-password" value={values.password} onChange={(event) => update("password", event.target.value)} placeholder="Create a password" minLength={8} maxLength={128} required />

                    <label htmlFor="register-confirm-password">Confirm Password</label>
                    <input id="register-confirm-password" type="password" autoComplete="new-password" value={values.confirm_password} onChange={(event) => update("confirm_password", event.target.value)} placeholder="Confirm your password" minLength={8} maxLength={128} required />

                    <button type="submit" className="primary-btn full-btn" disabled={submitting}>
                        {submitting ? "Creating account…" : "Create Account"}
                    </button>
                </form>

                <p className="auth-switch">
                    Already have an account? <Link to="/login">Sign In</Link>
                </p>

                <Link to="/" className="back-home">← Back to Home</Link>
            </div>
        </section>
    );
}

export default Register;
