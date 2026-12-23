// Development and production server for the single page.
import index from "../index.html";

const server = Bun.serve({ routes: { "/*": index } });

// Terminals turn a plain URL into a clickable link.
console.log(`Simple Studio is running at ${server.url}`);
