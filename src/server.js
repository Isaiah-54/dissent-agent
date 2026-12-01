// Dissent web server — zero dependencies, plain node:http.
//   node src/server.js [port]
// The request handling lives in src/web/handler.js, shared with the
// Vercel serverless entry (api/app.js). The server never holds a key
// and never signs anything.
import { createServer } from "node:http";
import { handleRequest } from "./web/handler.js";

const PORT = Number(process.argv[2] || process.env.PORT || 3000);
const DEV = process.env.DISSENT_DEV === "1";

const server = createServer(handleRequest);
server.listen(PORT, () => console.log(`Dissent server on http://localhost:${PORT}${DEV ? " (dev data)" : ""}`));
