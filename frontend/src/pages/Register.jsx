
import { Link } from "react-router-dom";

function Register() {
    const handleSubmit = (event) => {
        event.preventDefault();
        alert("Registration interface ready. Account creation will be connected later.");
    };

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
                    <label>Full Name</label>
                    <input type="text" placeholder="Enter your full name" required />

                    <label>Email Address</label>
                    <input type="email" placeholder="Enter your email" required />

                    <label>Phone Number</label>
                    <input type="tel" placeholder="e.g. 07XXXXXXXX" required />

                    <label>Password</label>
                    <input type="password" placeholder="Create a password" minLength="6" required />

                    <label>Confirm Password</label>
                    <input type="password" placeholder="Confirm your password" minLength="6" required />

                    <label className="remember-label terms-label">
                        <input type="checkbox" required />
                        I agree to the terms and conditions.
                    </label>

                    <button type="submit" className="primary-btn full-btn">
                        Create Account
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
