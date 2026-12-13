import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { AtlasShell } from "../atlas/AtlasShell";
import { PuzzleSolver } from "./PuzzleSolver";
import "../styles.css";
import "../atlas/atlas.css";
import "./puzzles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode><AtlasShell page="puzzles"><PuzzleSolver /></AtlasShell></StrictMode>,
);
