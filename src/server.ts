// Development and production server for the two pages.
import home from "../index.html";
import studio from "../studio.html";

const server = Bun.serve({ routes: { "/": home, "/studio.html": studio } });

// Terminals turn a plain URL into a clickable link.
console.log(`Simple Studio is running at ${server.url}`);
