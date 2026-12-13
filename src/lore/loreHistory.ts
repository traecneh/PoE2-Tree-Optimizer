import type { LoreSourceId } from "./campaignLore";

export type LoreReference = {
  name: string;
  href: string;
  description: string;
};

type HistoryEvent = {
  when: string;
  title: string;
  summary: string;
  spoiler?: string;
} & ({ source: LoreSourceId; references?: readonly LoreReference[] } |
  { source?: undefined; references: readonly LoreReference[] });

const announcement = {
  name: "Path of Exile 2: Everything Revealed So Far",
  href: "https://www.pathofexile.com/forum/view-thread/3077132",
  description: "GGG announcement · the twenty-year gap after Kitava",
};

const openingCinematic = {
  name: "Path of Exile 2 opening cinematic",
  href: "https://www.youtube.com/watch?v=AOVg2aLjIiU",
  description: "GGG trailer · the return of Corruption in Ogham",
};

const kitavaStatue = {
  name: "Commemorative Kitava Statue",
  href: "https://poe2db.tw/us/Statue_of_Kitava",
  description: "PoE2 hideout inscription · game text indexed by PoE2DB",
};

const dominusStatue = {
  name: "Commemorative Dominus Statue",
  href: "https://poe2db.tw/us/Statue_of_Dominus",
  description: "PoE2 hideout inscription · game text indexed by PoE2DB",
};

const purityChronicles = {
  name: "The Purity Chronicles",
  href: "https://poedb.tw/us/The_Purity_Chronicles",
  description: "PoE1, Imperial Library · game text indexed by PoEDB",
};

const originsComic = {
  name: "Path of Exile: Origins",
  href: "https://www.pathofexile.com/forum/view-thread/1703254",
  description: "Four comics from GGG and Dynamite about the Purity Rebellion and the events leading to the Cataclysm.",
};

const oswaldNotes = {
  name: "Oswald’s journal preview",
  href: "https://x.com/pathofexile/status/1854695635850817543",
  description: "GGG preview · extracts from an explorer’s field notes",
};

export const officialReading = [
  {
    name: "The Art of Path of Exile 2",
    href: "https://www.pathofexile.com/forum/view-thread/3729248/page/1",
    description: "Selected pages from GGG’s Early Access artbook. Use it alongside the released campaign for background and concept art.",
  },
  originsComic,
  {
    name: "The Art of Path of Exile",
    href: "https://www.simonandschuster.com/books/The-Art-of-Path-of-Exile/Various-Artists/9781524102647",
    description: "Dynamite’s visual history of the original game, made with GGG.",
  },
  {
    name: "Path of Exile Lore Roundup",
    href: "https://www.pathofexile.com/forum/view-thread/3398284",
    description: "GGG’s collection of developer articles, lore Q&As, and an ExileCon talk on storytelling.",
  },
  {
    name: "Lore Q&A · Part One",
    href: "https://www.pathofexile.com/forum/view-thread/2991402",
    description: "GGG explains that the Eternal calendar has seven days and thirteen moons, including Verusi and Phreci.",
  },
  oswaldNotes,
  {
    name: "More from Oswald’s journal",
    href: "https://x.com/pathofexile/status/1856094622348652905",
    description: "A second set of field notes published by GGG.",
  },
] as const satisfies readonly LoreReference[];

export const undatedHistory = [
  {
    when: "Before the fall of the Vaal",
    title: "Jiquani prepares for disaster",
    summary: "An inscription records what the Vaal artisan thought he might have to do if Utzaal fell.",
    spoiler: "Jiquani hoped binding himself in a Soul Core might preserve his mind. Ichlotl’s example gave him reason to think some of his personality could survive.",
    source: "jiquani-rumination",
  },
  {
    when: "After the Great Fire",
    title: "Innocence’s account of founding Oriath",
    summary: "Innocence remembers leading survivors out of the mountains after an ancient catastrophe.",
    spoiler: "Innocence says they found an island relatively untouched by the fire. He later came to see his efforts to shape the new settlement as the beginning of its puritanical rule.",
    source: "innocence-on-founding-oriath",
  },
  {
    when: "The Order’s early years",
    title: "The Order’s origins",
    summary: "Cedrus looks back on the group he first joined.",
    spoiler: "In Cedrus’s account, the Twilight Order began as a dissenting group inside the Templars of Innocence. Its members opposed the gods’ rule over Wraeclast.",
    source: "cedrus-on-the-order",
  },
  {
    when: "By 1599 I.C. · inferred from Dominus’s death",
    title: "Dominus meets Elarus",
    summary: "A private journal records an encounter between the High Templar and the Order’s Shepherd.",
    spoiler: "Dominus claims he forced Elarus into a bargain by threatening the Order’s survival. The journal leaves the meeting undated. The commemorative statue dates Dominus’s death, giving the meeting its latest possible year.",
    source: "dominus-journal",
    references: [dominusStatue],
  },
] as const satisfies readonly HistoryEvent[];

export const historicalChronology: readonly HistoryEvent[] = [
  {
    when: "1215 I.C. · date on the inscription",
    title: "A memorial to Lachlann’s family",
    summary: "The grave records an Ezomyte account of the family’s deaths.",
    spoiler: "The inscription blames the Eternals and says the family was laid to rest together. It records the date on the memorial, with no separate date given for their deaths.",
    source: "lachlann-family-grave",
  },
  {
    when: "1315 I.C. · third Lunaro of Phreci",
    title: "The prison’s founding plaque is dated",
    summary: "The Eternal inscription gives a date and sets out the Empire’s address to prisoners. The date belongs to the plaque.",
    spoiler: "The inscription offers the hope of redemption and tells prisoners to look to the Empire in place of their parents.",
    source: "abandoned-prison-founding-plaque",
  },
  {
    when: "1333 I.C. · third Fiero of Dirivi",
    title: "Rigwald leads the Bloody Flowers’ Rebellion",
    summary: "Garivaldi dates Rigwald’s uprising against Governor Sentari at Glarryn to 1333.",
    spoiler: "Centuries later, Renly says the Ezomytes around Ogham missed that uprising and fought the Eternals locally.",
    source: "renly-on-ogham",
    references: [purityChronicles],
  },
  {
    when: "1334 I.C. · second Sacrato of Phreci",
    title: "Voll takes the Eternal throne",
    summary: "Garivaldi dates Voll’s coronation after the Purity Rebellion. The chronicles describe the fall of Chitus’s rule; the Origins comics tell the story through Victario and his allies.",
    references: [purityChronicles, originsComic],
  },
  {
    when: "1336 I.C. · first Fiero of Eterni",
    title: "Malachai unveils the Rapture Device",
    summary: "Garivaldi dates the unveiling by Malachai and Dialla. Voll planned to take the device north to Highgate in his effort to end thaumaturgy.",
    references: [purityChronicles],
  },
  {
    when: "1599 I.C. · hideout inscriptions",
    title: "Hillock and Dominus fall",
    summary: "Two commemorative statues put the defeats of Hillock and Dominus in the same calendar year. Their inscriptions place those events in the original campaign.",
    references: [
      { name: "Commemorative Hillock Statue", href: "https://poe2db.tw/us/Statue_of_Hillock", description: "PoE2 hideout inscription · game text indexed by PoE2DB" },
      dominusStatue,
    ],
  },
  {
    when: "PoE1 Act 4 · after Dominus, before Kitava",
    title: "Malachai and the original Beast fall",
    summary: "In the Black Core, the exile kills Malachai to destroy the original Beast. The quest establishes the sequence within PoE1’s campaign.",
    references: [
      { name: "The Eternal Nightmare", href: "https://poedb.tw/us/The_Eternal_Nightmare", description: "PoE1 Act 4, the Black Core · quest text indexed by PoEDB" },
    ],
  },
  {
    when: "1600 I.C. · first of Verusi",
    title: "Kitava is defeated",
    summary: "The commemorative statue dates Kitava’s defeat and credits an alliance of the Lord of Light, the Shadowed One, and the mortal Godslayer.",
    spoiler: "In Act 5, the Hooded One recalls that Innocence and Kitava awoke after the old Beast was slain. He describes joining Innocence and the Godslayer to stop Kitava.",
    source: "hooded-one-on-oriath",
    references: [
      kitavaStatue,
      { name: "An End to Hunger", href: "https://poedb.tw/An_End_to_Hunger", description: "PoE1 Act 10, the Feeding Trough · quest text indexed by PoEDB" },
    ],
  },
  {
    when: "After Kitava · PoE1 epilogue",
    title: "Sirus devastates Oriath",
    summary: "Kirac says Sirus escaped the Atlas and struck Oriath while it was rebuilding. The Vanguard evacuated the survivors, and the Oriathans took shelter with the Karui.",
    references: [
      { name: "Commander Kirac on the Elderslayers and Oriath", href: "https://poedb.tw/us/Commander_Kirac", description: "PoE1, Karui Shores · dialogue indexed by PoEDB" },
    ],
  },
  {
    when: "Circa 1619 I.C. · date as transcribed",
    title: "Oswald records the creatures of Utzaal",
    summary: "GGG published the treasure hunter’s field notes. The community wiki transcribes the entries as dating to circa 1619 I.C., which dates the notes themselves.",
    references: [
      oswaldNotes,
      { name: "Filthy Crone field note", href: "https://www.poe2wiki.net/wiki/Filthy_Crone#Explorer's_Guide_to_Utzaal", description: "Community wiki transcription of the dated note" },
    ],
  },
  {
    when: "Around 1620 I.C. · estimated",
    title: "Path of Exile 2 opens in Ogham",
    summary: "GGG places the sequel twenty years after Kitava’s defeat. Adding that gap to the statue’s 1600 I.C. date gives an approximate year for the opening.",
    references: [announcement, kitavaStatue, openingCinematic],
  },
];
