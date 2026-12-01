# Integration guide

Member 05 provides the users table and shared database connection. Member 01 consumes safe session/profile data for UI only. Members 02, 04, 06, and 07 rely on this module's authentication/role middleware but must enforce resource ownership themselves. Collaborate with Member 05 on session persistence if sessions are stored in PostgreSQL. Do not create a second user or role model.
