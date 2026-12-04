// Generate frontend/build-date.json (JST build date) for the public web page.
// Run as the Cloudflare Pages build command: `npm run build:web`.
import { writeFile } from "node:fs/promises";
const date = new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
await writeFile(
  new URL("../frontend/build-date.json", import.meta.url),
  JSON.stringify({ date }) + "\n"
);
