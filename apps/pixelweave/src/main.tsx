import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./theme.css";
import PixelStudio from "@/ui/PixelStudio";
import { getTheme } from "@/shared/thema";

document.documentElement.dataset.theme = getTheme();

createRoot(document.getElementById("root")!).render(<StrictMode><PixelStudio /></StrictMode>);
