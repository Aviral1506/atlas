import "@fontsource-variable/gabarito";
import "maplibre-gl/dist/maplibre-gl.css";
import "./styles.css";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { CatchAll } from "./ui/Problem.tsx";

createRoot(document.getElementById("root")!).render(<CatchAll><App /></CatchAll>);
