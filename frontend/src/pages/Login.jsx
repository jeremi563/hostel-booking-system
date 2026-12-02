
import { Link } from "react-router-dom";

function Login() {
    const handleSubmit = (event) => {
        event.preventDefault();
        alert("Login interface ready. Authentication will be connected later.");
    };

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
                    <label>Email Address</label>
                    <input type="email" placeholder="Enter your email" required />

                    <label>Password</label>
                    <input type="password" placeholder="Enter your password" required />

                    <div className="form-options">
                        <label className="remember-label">
                            <input type="checkbox" /> Remember me
                        </label>
                        <a href="#forgot">Forgot password?</a>
                    </div>

                    <button type="submit" className="primary-btn full-btn">
                        Sign In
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
