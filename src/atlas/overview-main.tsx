/// <reference types="vite/client" />

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { AtlasShell } from "./AtlasShell";
import { Overview } from "./Overview";
import "../styles.css";
import "./atlas.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode><AtlasShell page="overview"><Overview /></AtlasShell></StrictMode>,
);
