
import { Link } from "react-router-dom";

const rooms = [
    {
        name: "Modern Student Residence",
        location: "Near campus",
        price: "KES 8,500",
        tag: "POPULAR",
        image:
            "https://images.unsplash.com/photo-1555854877-bab0e564b8d5?w=900",
        description: "Comfortable rooms with a modern living environment.",
    },
    {
        name: "Cozy Student Room",
        location: "Convenient location",
        price: "KES 6,500",
        tag: "BUDGET FRIENDLY",
        image:
            "https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?w=900",
        description: "A simple, peaceful space for your campus life.",
    },
    {
        name: "Premium Student Stay",
        location: "Student neighborhood",
        price: "KES 12,000",
        tag: "COMFORT",
        image:
            "https://images.unsplash.com/photo-1611892440504-42a792e24d32?w=900",
        description: "A stylish stay designed for comfort and convenience.",
    },
];

function Home() {
    return (
        <div className="home-page">

            {/* HERO SECTION */}
            <section className="hero">
                <div className="hero-content">
                    <div className="hero-badge">
                        <span>✦</span> STUDENT LIVING MADE SIMPLE
                    </div>

                    <h1>
                        Your next chapter
                        <br />
                        starts <span>with a home.</span>
                    </h1>

                    <p className="hero-description">
                        Find a comfortable, secure and affordable place to stay
                        while you pursue your dreams.
                    </p>

                    <div className="hero-buttons">
                        <Link to="/register" className="primary-btn">
                            Find Your Stay <span>→</span>
                        </Link>

                        <a href="#featured" className="secondary-btn">
                            Explore Rooms
                        </a>
                    </div>

                    <div className="trust-row">
                        <span>✓ Student-focused</span>
                        <span>✓ Convenient</span>
                        <span>✓ Easy to explore</span>
                    </div>
                </div>

                <div className="hero-image">
                    <img
                        src="https://images.unsplash.com/photo-1555854877-bab0e564b8d5?w=1200"
                        alt="Beautiful student accommodation interior"
                    />

                    <div className="floating-card">
                        <div className="floating-icon">⌂</div>
                        <div>
                            <strong>Find your place</strong>
                            <small>A space to study, grow and feel at home.</small>
                        </div>
                    </div>
                </div>
            </section>

            {/* SEARCH SECTION */}
            <section className="search-section">
                <div className="search-intro">
                    <span className="search-symbol">⌕</span>
                    <div>
                        <strong>Find accommodation</strong>
                        <p>Where would you like to stay?</p>
                    </div>
                </div>

                <div className="search-field">
                    <span>⌖</span>
                    <input
                        type="text"
                        placeholder="Enter campus, town or location"
                    />
                </div>

                <Link to="/register" className="search-button">
                    Explore Stays
                </Link>
            </section>

            {/* FEATURED ACCOMMODATION */}
            <section className="featured-section" id="featured">
                <div className="section-top">
                    <div>
                        <span className="eyebrow">EXPLORE ACCOMMODATION</span>
                        <h2>Places you might love</h2>
                        <p>Discover spaces designed around student living.</p>
                    </div>

                    <Link to="/register" className="view-all">
                        View all stays →
                    </Link>
                </div>

                <div className="room-grid">
                    {rooms.map((room) => (
                        <article className="room-card" key={room.name}>

                            <div className="room-image">
                                <img src={room.image} alt={room.name} />

                                <span className="room-tag">{room.tag}</span>

                                <span className="heart-icon">♡</span>
                            </div>

                            <div className="room-info">
                                <span className="room-location">
                                    ⌖ {room.location}
                                </span>

                                <h3>{room.name}</h3>

                                <p>{room.description}</p>

                                <div className="room-price">
                                    <strong>{room.price}</strong>
                                    <span>/ month</span>
                                </div>

                                {/* BOOK NOW BUTTON */}
                                <Link
                                    to={`/payment?hostel=${encodeURIComponent(
                                        room.name
                                    )}&price=${encodeURIComponent(room.price)}`}
                                    className="room-link"
                                >
                                    <span>Book Now</span>
                                    <span>→</span>
                                </Link>

                            </div>
                        </article>
                    ))}
                </div>

                <p className="sample-note">
                    * Accommodation images and prices displayed are sample UI content.
                </p>
            </section>

            {/* BENEFITS SECTION */}
            <section className="benefits-section">
                <div className="section-heading">
                    <span className="eyebrow">THE CAMPUSSTAY EXPERIENCE</span>

                    <h2>More than just a room.</h2>

                    <p>
                        We want finding your student home to be less stressful
                        and more convenient.
                    </p>
                </div>

                <div className="benefit-grid">
                    <div className="benefit-card">
                        <span className="benefit-icon">⌂</span>
                        <h3>Comfortable spaces</h3>
                        <p>
                            Explore living spaces that support your learning
                            and everyday life.
                        </p>
                    </div>

                    <div className="benefit-card">
                        <span className="benefit-icon">✓</span>
                        <h3>Simple experience</h3>
                        <p>
                            Navigate accommodation options through an
                            easy-to-use platform.
                        </p>
                    </div>

                    <div className="benefit-card">
                        <span className="benefit-icon">♡</span>
                        <h3>Student centered</h3>
                        <p>
                            Designed with students' comfort, convenience
                            and needs in mind.
                        </p>
                    </div>
                </div>
            </section>

            {/* ABOUT SECTION */}
            <section className="about-section" id="about">
                <div className="about-image">
                    <img
                        src="https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?w=1000"
                        alt="Comfortable and welcoming living space"
                    />

                    <div className="about-image-label">
                        <strong>A space to call your own</strong>
                        <span>Make campus life feel like home.</span>
                    </div>
                </div>

                <div className="about-content">
                    <span className="eyebrow">ABOUT CAMPUSSTAY</span>

                    <h2>Finding your student home should feel effortless.</h2>

                    <p>
                        Moving to campus is an exciting chapter. Finding the right
                        place to stay shouldn't make it stressful.
                    </p>

                    <p>
                        CampusStay brings a student-friendly accommodation
                        experience together in one convenient platform.
                    </p>

                    <Link to="/register" className="primary-btn">
                        Get Started →
                    </Link>
                </div>
            </section>

            {/* CALL TO ACTION */}
            <section className="cta-section">
                <div className="cta-content">
                    <span>YOUR JOURNEY STARTS HERE</span>

                    <h2>Ready to find a place to call home?</h2>

                    <p>
                        Take the next step toward a better campus living experience.
                    </p>

                    <Link to="/register" className="cta-btn">
                        Join CampusStay →
                    </Link>
                </div>
            </section>

        </div>
    );
}

export default Home;
