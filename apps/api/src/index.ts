import { config } from './config.js';
import { getDb } from './db.js';
import { seedDatabase } from './seed.js';
import { createApp } from './app.js';

const db = getDb();
const count = (db.prepare('SELECT COUNT(*) AS c FROM restaurants').get() as { c: number }).c;
if (count === 0) {
  console.log('Database empty — seeding Twiggy dataset...');
  seedDatabase(db);
} else {
  console.log(`Loaded existing database with ${count} restaurants.`);
}

const app = createApp(db);

app.listen(config.port, '0.0.0.0', () => {
  console.log(`Twiggy Genie API running on http://localhost:${config.port}`);
  console.log(`MCP endpoint (Streamable HTTP): http://localhost:${config.port}/mcp`);
  console.log(`Eval token endpoint: POST http://localhost:${config.port}/api/eval/token`);
});
