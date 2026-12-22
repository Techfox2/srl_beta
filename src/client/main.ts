import "@fontsource-variable/archivo/standard.css";
import "@fontsource-variable/archivo/standard-italic.css";
import "@fontsource-variable/martian-mono/index.css";
import "./ui/style.css";
import { engine } from "./engine.ts";
await Promise.all([document.fonts.load('italic 900 40px "Archivo Variable"'), document.fonts.load('700 40px "Archivo Variable"'), document.fonts.load('500 20px "Martian Mono Variable"')]).catch(() => undefined);
engine.start(document.getElementById("view") as HTMLCanvasElement);
const q = new URLSearchParams(location.search);
if (q.get("dev") === "race") (await import("./devrace.ts")).devRace(q);
