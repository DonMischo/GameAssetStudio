import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./theme.css";
import PixelStudio from "@/ui/PixelStudio";

createRoot(document.getElementById("root")!).render(<StrictMode><PixelStudio /></StrictMode>);
