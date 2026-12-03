/// <reference types="vite/client" />

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { AtlasShell } from "../atlas/AtlasShell";
import { Monsters } from "./Monsters";
import "../styles.css";
import "../atlas/atlas.css";
import "./monsters.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode><AtlasShell page="monsters"><Monsters /></AtlasShell></StrictMode>,
);
