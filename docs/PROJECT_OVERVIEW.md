# Project overview

## What CampusStay does

CampusStay is a web platform for students at one university to find hostel rooms, reserve an available room for a date range, pay the full amount through Safaricom M-Pesa STK Push, and review their bookings and payment records. Platform administrators maintain hostel and room listings and oversee reservations and financial reporting.

## Problems and objectives

The platform replaces fragmented hostel information and manual reservation/payment tracking with a consistent listing, availability, reservation, and transaction record. Its objectives are to:

- Make hostel options, room descriptions, rates, and availability discoverable.
- Prevent overlapping reservations for the same room.
- Provide users with clear booking and payment status.
- Record provider payment callbacks safely and traceably.
- Give administrators tools for catalog and operational oversight.
- Let eight members work in parallel against one shared API and database contract.

## Main features

- Public hostel search, filtering, details, and room availability.
- Student registration, login, profile, booking history, and payment history.
- Whole-room reservation for a check-in/check-out date range.
- Full-price M-Pesa STK Push with asynchronous callback processing.
- Administrator hostel/room maintenance and booking/transaction reporting.
- Auditable payment attempts and duplicate-safe callback handling.

## User types

| User type | Capabilities |
| --- | --- |
| Visitor | Browse active hostels and rooms; register or log in |
| Student | Manage own account, create/view own bookings, initiate payment, view own transactions |
| Administrator | Maintain hostels and rooms; view reservations, payment records, and transaction reports |
| Safaricom callback client | Deliver payment result to the public callback route; it is not an application user |

Hostel-owner self-service is out of the initial scope. Administrators create and maintain listings.

## Main workflow

1. A visitor finds an active hostel and views its rooms and availability.
2. A student creates a booking for an available room and valid dates.
3. The server calculates the full amount from its trusted room rate and creates an `awaiting_payment` booking plus a pending payment record.
4. The student initiates an M-Pesa STK Push for that payment.
5. Safaricom asynchronously calls the backend. The backend correlates and validates the callback, then commits transaction, payment, and booking status changes atomically.
6. The student views the resulting booking and transaction history; administrators can review operational records.

## Technology stack

- Frontend: React, Vite, JavaScript ES modules, CSS.
- Backend: Node.js, Express, JavaScript ES modules, REST.
- Database: PostgreSQL via the native `pg` package and parameterized SQL; no ORM.
- Payments: Safaricom Daraja API, M-Pesa STK Push.
- Collaboration and verification: Git/GitHub, Postman, GitHub Actions, environment variables.

## Decisions and pending approval

Confirmed: project name CampusStay; one university; administrator-managed hostel listings; full payment; booking confirmation only after verified successful payment; whole-room reservations. Cancellation/refund policy is pending. Until approved, no cancellation/refund behavior or refund endpoint is part of the implementation contract. Currency is KES; dates are date-only check-in/check-out with checkout-exclusive availability.
