import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Lore } from "./Lore";
import { campaignLore } from "./campaignLore";
import { undatedHistory } from "./loreHistory";

function navigateTo(hash: string) {
  window.history.replaceState(null, "", hash);
  fireEvent(window, new HashChangeEvent("hashchange"));
}

function spoilerControl() {
  return screen.getByLabelText<HTMLSelectElement>("Show spoilers through");
}

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

describe("Lore", () => {
  it("shows source locations in all six acts with story details hidden by default", () => {
    render(<Lore />);
    expect(screen.getByRole("heading", { name: "Oriath and the Twilight Order" })).toBeTruthy();

    const acts = within(screen.getByRole("navigation", { name: "Campaign acts" }));
    for (const chapter of campaignLore) {
      const act = acts.getByRole("link", { name: `Act ${chapter.act}` });
      expect(act.getAttribute("href")).toBe(`#act-${chapter.act}`);
      navigateTo(`#act-${chapter.act}`);
      expect(act.getAttribute("aria-current")).toBe("page");
      expect(screen.getByRole("heading", { name: chapter.title })).toBeTruthy();
      for (const source of chapter.sources) {
        const card = within(screen.getByRole("article", { name: source.name }));
        expect(card.getByText(source.where)).toBeTruthy();
        expect(card.queryByText(source.spoiler)).toBeNull();
      }
    }
  });

  it("shares a spoiler cutoff across views and gates events by where their sources are found", () => {
    render(<Lore />);
    const actFiveSource = campaignLore[4].sources.find(source => source.id === "cedrus-on-the-order")!;
    const origins = undatedHistory.find(event => event.source === "cedrus-on-the-order")!;
    const kingsmarch = campaignLore[3].sources.find(source => source.id === "lorandis-in-kingsmarch")!;

    fireEvent.change(spoilerControl(), { target: { value: "4" } });
    expect(screen.queryByText(actFiveSource.spoiler)).toBeNull();

    navigateTo("#timeline");
    expect(spoilerControl().value).toBe("4");
    expect(screen.getByText(kingsmarch.spoiler)).toBeTruthy();
    expect(screen.queryByText(origins.spoiler)).toBeNull();
    for (const chapter of campaignLore) {
      const section = within(screen.getByRole("region", { name: `Act ${chapter.act} ${chapter.title}` }));
      for (const source of chapter.sources) {
        expect(section.getByRole("link", { name: source.name }).getAttribute("href")).toBe(`#source-${source.id}`);
        expect(Boolean(section.queryByText(source.spoiler))).toBe(chapter.act <= 4);
      }
    }

    fireEvent.change(spoilerControl(), { target: { value: "5" } });
    expect(screen.getByText(origins.spoiler)).toBeTruthy();
    const history = within(screen.getByRole("region", { name: "Earlier history" }));
    const link = history.getByRole("link", { name: actFiveSource.name });
    expect(link.getAttribute("href")).toBe("#source-cedrus-on-the-order");
    navigateTo("#source-cedrus-on-the-order");

    const card = screen.getByRole("article", { name: actFiveSource.name });
    expect(document.activeElement).toBe(card);
    expect(spoilerControl().value).toBe("5");
    expect(within(card).getByText(actFiveSource.spoiler)).toBeTruthy();
    fireEvent.change(spoilerControl(), { target: { value: "0" } });
    expect(within(card).queryByText(actFiveSource.spoiler)).toBeNull();
    expect(within(card).getByText(actFiveSource.where)).toBeTruthy();
  });

  it("links to individual act sections within the same timeline", () => {
    render(<Lore />);
    navigateTo("#timeline");
    const navigation = within(screen.getByRole("navigation", { name: "Jump to timeline section" }));
    expect(navigation.getByRole("link", { name: "Act 6" }).getAttribute("href")).toBe("#timeline-act-6");
    navigateTo("#timeline-act-6");
    expect(screen.getByRole("heading", { name: "Campaign Timeline" })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Act 6 The Dreams" }));
  });

  it("shows dated evidence and labels the inferred campaign year with spoilers hidden", () => {
    render(<Lore />);
    navigateTo("#timeline");
    const history = within(screen.getByRole("region", { name: "Earlier history" }));
    expect(history.getByText("1600 I.C. · first of Verusi")).toBeTruthy();
    expect(history.getByText("Around 1620 I.C. · estimated")).toBeTruthy();
    expect(history.getByRole("link", { name: "Path of Exile 2: Everything Revealed So Far" }).getAttribute("href"))
      .toBe("https://www.pathofexile.com/forum/view-thread/3077132");
    expect(history.queryByText(/the Hooded One recalls that Innocence and Kitava awoke/)).toBeNull();

    navigateTo("#timeline-sources");
    const reading = screen.getByRole("region", { name: "Official reading" });
    expect(document.activeElement).toBe(within(reading).getByRole("heading"));
    expect(within(reading).getByRole("link", { name: "The Art of Path of Exile 2" }).getAttribute("target")).toBe("_blank");
  });

  it("follows a story link within either view and keeps a later act behind the shared cutoff", () => {
    render(<Lore />);
    fireEvent.change(spoilerControl(), { target: { value: "4" } });
    const cedrus = campaignLore[4].sources.find(source => source.id === "cedrus-on-the-order")!;

    navigateTo("#timeline-act-4");
    const timelineAct = within(screen.getByRole("region", { name: "Act 4 Kingsmarch and the Islands" }));
    const nextMoment = timelineAct.getByRole("link", { name: "Cedrus on the Twilight Order (Act 5)" });
    expect(nextMoment.getAttribute("href")).toBe("#timeline-moment-cedrus-on-the-order");
    navigateTo("#timeline-moment-cedrus-on-the-order");
    const timelineArticle = screen.getByRole("heading", { name: cedrus.moment.title }).closest("article")!;
    expect(document.activeElement).toBe(timelineArticle);
    expect(within(timelineArticle).queryByText(cedrus.spoiler)).toBeNull();

    navigateTo("#source-lorandis-on-arastas");
    const actArticle = within(screen.getByRole("article", { name: "Missionary Lorandis in Arastas" }));
    expect(actArticle.getByRole("link", { name: "Cedrus on the Twilight Order (Act 5)" }).getAttribute("href"))
      .toBe("#source-cedrus-on-the-order");
    navigateTo("#source-cedrus-on-the-order");
    expect(spoilerControl().value).toBe("4");
    expect(screen.queryByText(cedrus.spoiler)).toBeNull();
    fireEvent.change(spoilerControl(), { target: { value: "5" } });
    expect(screen.getByText(cedrus.spoiler)).toBeTruthy();
  });
});
