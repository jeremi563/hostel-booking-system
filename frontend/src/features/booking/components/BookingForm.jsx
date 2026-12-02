import { useState } from 'react';

export default function BookingForm({ room, onBookingSuccess }) {
    const [checkIn, setCheckIn] = useState('');
    const [checkOut, setCheckOut] = useState('');
    const [guestCount, setGuestCount] = useState(1);
    const [error, setError] = useState(null);
    const [loading, setLoading] = useState(false);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError(null);
        setLoading(true);

        try {
            // Connect to your backend route! (We will fix the URL path later when Member 5 sets up the server).
            const response = await fetch('http://localhost:3000/api/v1/bookings', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                // Notice we DO NOT send the total_amount. The backend calculates it!
                body: JSON.stringify({
                    room_id: room.id,
                    check_in: checkIn,
                    check_out: checkOut,
                    guest_count: parseInt(guestCount),
                }),
            });

            const data = await response.json();

            if (!response.ok) {
                // If the backend throws our VALIDATION_ERROR or CONFLICT (double booking)
                throw new Error(data.error?.message || 'Failed to create booking');
            }

            // Success!
            if (onBookingSuccess) {
                onBookingSuccess(data.data);
            } else {
                alert(`Booking created! Total: ${data.data.total_amount} KES. Status: ${data.data.status}`);
            }
            
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div style={{ border: '1px solid #ccc', padding: '20px', borderRadius: '8px', maxWidth: '400px' }}>
            <h3>Book Room {room.room_number}</h3>
            <p>Rate: {room.nightly_rate} KES / night</p>
            
            {error && <div style={{ color: 'red', marginBottom: '10px' }}>{error}</div>}

            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <label>
                    Check-in Date:
                    <input type="date" value={checkIn} onChange={(e) => setCheckIn(e.target.value)} required />
                </label>
                <label>
                    Check-out Date:
                    <input type="date" value={checkOut} onChange={(e) => setCheckOut(e.target.value)} required />
                </label>
                <label>
                    Number of Guests:
                    <input type="number" min="1" value={guestCount} onChange={(e) => setGuestCount(e.target.value)} required />
                </label>
                
                <button type="submit" disabled={loading} style={{ padding: '10px', background: 'blue', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>
                    {loading ? 'Processing...' : 'Book Now'}
                </button>
            </form>
        </div>
    );
}