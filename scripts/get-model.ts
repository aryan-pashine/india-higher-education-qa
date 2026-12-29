// Puts the search model in .models/ before a build, so a host can ship it with the server.
import { embed } from "../lib/embed";

await embed(["ready"]);
console.log("Search model is in .models/");
