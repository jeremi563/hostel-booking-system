import app from './app.js';
import dotenv from 'dotenv';

dotenv.config({
  path: new URL('../../.env', import.meta.url),
  quiet: true
});

const port = Number(process.env.BACKEND_PORT ?? 3000);

app.listen(port, () => {
  console.log(`CampusStay backend listening on port ${port}`);
});