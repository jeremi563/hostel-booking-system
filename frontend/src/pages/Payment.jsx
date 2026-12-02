
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

function Payment() {
    const [searchParams] = useSearchParams();

    const hostelName = searchParams.get("hostel") || "Student Accommodation";
    const hostelPrice = searchParams.get("price") || "KES 5,000";

    const [phone, setPhone] = useState("");

    const handlePayment = (e) => {
        e.preventDefault();

        if (!phone.trim()) {
            alert("Please enter your M-Pesa phone number.");
            return;
        }

        alert(
            `Payment for ${hostelName} is ready. M-Pesa STK Push will be connected by the backend team.`
        );
    };

    return (
        <div className="payment-page">
            <div className="payment-container">
                <Link to="/" className="payment-back">
                    ← Back to CampusStay
                </Link>

                <div className="payment-header">
                    <span className="eyebrow">SECURE BOOKING</span>
                    <h1>Complete your booking</h1>
                    <p>You're one step away from securing your student stay.</p>
                </div>

                <div className="payment-card">
                    <div className="booking-summary">
                        <div className="booking-icon">⌂</div>
                        <div>
                            <h3>{hostelName}</h3>
                            <p>Selected accommodation</p>
                        </div>
                    </div>

                    <div className="payment-divider"></div>

                    <div className="payment-total">
                        <span>Monthly accommodation price</span>
                        <h2>{hostelPrice}</h2>
                    </div>

                    <form onSubmit={handlePayment}>
                        <label htmlFor="mpesaPhone">
                            M-Pesa phone number
                        </label>

                        <div className="phone-input">
                            <span>🇰🇪 +254</span>
                            <input
                                id="mpesaPhone"
                                type="tel"
                                placeholder="7XX XXX XXX"
                                value={phone}
                                onChange={(e) => setPhone(e.target.value)}
                            />
                        </div>

                        <p className="payment-hint">
                            Enter the phone number that will receive the M-Pesa payment prompt.
                        </p>

                        <button type="submit" className="pay-button">
                            Pay with M-Pesa →
                        </button>
                    </form>

                    <div className="payment-security">
                        <span>🔒</span>
                        <p>
                            Secure payment experience.
                            <br />
                            Confirm payment on your phone when prompted.
                        </p>
                    </div>
                </div>

                <p className="payment-footer-note">
                    CampusStay · M-Pesa integration pending
                </p>
            </div>
        </div>
    );
}

export default Payment;
