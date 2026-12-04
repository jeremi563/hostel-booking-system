import app from './app.js';
import pool from './config/database.js';
import { startMaintenanceJobs } from './jobs/maintenance.js';

const port = Number(process.env.BACKEND_PORT ?? 3000);

app.listen(port, (error) => {
  if (error) {
    console.error(`Could not start the backend: ${error.message}`);
    process.exit(1);
  }
  console.log(`CampusStay backend listening on port ${port}`);
  startMaintenanceJobs(pool);
});
