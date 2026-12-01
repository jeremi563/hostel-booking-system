# Integration guide

Member 05 owns the `hostels`/`rooms` schema and shared SQL infrastructure; agree before changing columns or constraints. Member 03 supplies server-side admin authorization. Member 01 supplies the app shell. Member 04 consumes active room rates and availability but independently enforces reservation conflicts. Do not mark a room reserved based only on a UI availability result; availability can change before booking.
