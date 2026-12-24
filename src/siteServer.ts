// Server to see the website during development. The website itself is only files, from
// `bun run build:site`. Agents cannot use it.
import home from "../index.html";
import studio from "../studio.html";
import tutorial from "../tutorial.html";

const server = Bun.serve({
  routes: { "/": home, "/studio.html": studio, "/tutorial.html": tutorial },
});

console.log(`The website of Simple Studio is running at ${server.url}`);
