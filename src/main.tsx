import "@/lib/localRuntime";
import "@fontsource/plus-jakarta-sans/400.css";
import "@fontsource/plus-jakarta-sans/500.css";
import "@fontsource/plus-jakarta-sans/600.css";
import "@fontsource/plus-jakarta-sans/700.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
import "@fontsource/caveat/400.css";
import "@fontsource/caveat/600.css";
import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { setupServiceWorker } from "@/lib/pwa/register";

import { installElasticScroll } from "@/lib/elasticScroll";
import { installKeepPlace } from "@/lib/keepPlace";

installElasticScroll();
installKeepPlace();

createRoot(document.getElementById("root")!).render(<App />);

// Offline app shell — only ever registers in the real published app.
void setupServiceWorker();
