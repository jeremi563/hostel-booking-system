
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { imageSrc } from "../api/imageUrl.js";
import { getHostels } from "../features/hostel-management/services/hostelApi.js";

function Home() {
    const [hostels, setHostels] = useState([]);
    const [hostelState, setHostelState] = useState("loading");
    const [reloadKey, setReloadKey] = useState(0);
    const [search, setSearch] = useState("");

    useEffect(() => {
        const controller = new AbortController();
        getHostels({ page: 1, pageSize: 3, signal: controller.signal })
            .then((result) => {
                if (!controller.signal.aborted) {
                    setHostels(result.hostels);
                    setHostelState("success");
                }
            })
            .catch((error) => {
                if (!controller.signal.aborted && error.name !== "AbortError") {
                    setHostelState("error");
                }
            });
        return () => controller.abort();
    }, [reloadKey]);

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
                        <Link to="/hostels" className="primary-btn">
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
                        value={search}
                        onChange={(event) => setSearch(event.target.value)}
                    />
                </div>

                <Link to={`/hostels${search.trim() ? `?q=${encodeURIComponent(search.trim())}` : ""}`} className="search-button">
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

                    <Link to="/hostels" className="view-all">
                        View all stays →
                    </Link>
                </div>

                {hostelState === "loading" ? (
                    <p className="hostels-state" role="status">Loading available hostels…</p>
                ) : hostelState === "error" ? (
                    <div className="hostels-state hostels-state--error" role="alert">
                        <p>Hostel listings could not be loaded.</p>
                        <button className="hostels-button" type="button" onClick={() => setReloadKey((key) => key + 1)}>Try again</button>
                    </div>
                ) : hostels.length === 0 ? (
                    <p className="hostels-state">No active hostels are listed yet.</p>
                ) : (
                    <div className="room-grid">
                    {hostels.map((hostel) => (
                        <article className="room-card" key={hostel.id}>

                            <div className="room-image">
                                {hostel.image_urls?.[0] ? (
                                    <img src={imageSrc(hostel.image_urls[0])} alt={hostel.name} />
                                ) : (
                                    <div className="room-image-placeholder" aria-hidden="true">CampusStay</div>
                                )}
                                <span className="room-tag">ACTIVE</span>
                            </div>

                            <div className="room-info">
                                <span className="room-location">
                                    ⌖ {hostel.address}
                                </span>

                                <h3>{hostel.name}</h3>

                                <p>{hostel.description}</p>

                                <div className="room-price">
                                    <strong>
                                        {hostel.startingRate === null
                                            ? "Price unavailable"
                                            : `KES ${hostel.startingRate}`}
                                    </strong>
                                    {hostel.startingRate !== null && <span>/ night</span>}
                                </div>

                                <Link
                                    to={`/hostels/${encodeURIComponent(hostel.id)}/rooms`}
                                    className="room-link"
                                >
                                    <span>View rooms</span>
                                    <span>→</span>
                                </Link>

                            </div>
                        </article>
                    ))}
                    </div>
                )}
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
