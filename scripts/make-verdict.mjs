import { createClient } from "../src/coingecko/client.js";
import { investigate } from "../src/agent/dissent.js";
import { publishVerdict } from "../src/agent/publish.js";
const client = createClient();
const v = await investigate(client, "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263");
const pub = publishVerdict(v);
console.log("published:", pub.url, "ok:", v.ok);
