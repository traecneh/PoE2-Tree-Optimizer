import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { Monsters } from "./Monsters";

afterEach(cleanup);

it("shares the capture filter with manual and automatic lineups and pauses hidden copies", () => {
  render(<Monsters />);
  const captures = screen.getByLabelText<HTMLInputElement>("Hide unverified captures");
  expect(captures.checked).toBe(true);
  fireEvent.change(screen.getByLabelText("Search spectres"), { target: { value: "Court Werewolf" } });
  fireEvent.click(screen.getByLabelText("Hide unverified locations"));
  fireEvent.click(screen.getByText("Lineup builder"));
  fireEvent.change(screen.getByLabelText("Add a Spectre"), { target: { value: "Court Werewolf" } });
  const find = () => screen.getByText<HTMLButtonElement>("Find best mixes");
  expect(find().disabled).toBe(true);
  expect(screen.queryByLabelText(/Add Court Werewolf/)).toBeNull();
  expect(screen.queryByLabelText("Court Werewolf details")).toBeNull();

  fireEvent.click(captures);
  expect(find().disabled).toBe(false);
  expect(screen.getByLabelText("Court Werewolf details")).toBeTruthy();
  fireEvent.click(screen.getByLabelText(/Add Court Werewolf/));
  const copies = () => screen.queryByLabelText<HTMLInputElement>(/Copies of Court Werewolf/);
  fireEvent.change(copies()!, { target: { value: "2" } });
  expect(screen.getByText(/499 \/ 450 Spirit/)).toBeTruthy();
  fireEvent.click(captures);
  expect(copies()).toBeNull();
  expect(screen.getByText(/429 \/ 450 Spirit/)).toBeTruthy();
  expect(screen.getByText(/Unverified captures are paused/)).toBeTruthy();
  fireEvent.click(captures);
  expect(copies()?.value).toBe("2");
  expect(screen.getByText(/499 \/ 450 Spirit/)).toBeTruthy();
});
