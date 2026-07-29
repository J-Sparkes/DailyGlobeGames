/**
 * Rebuild quiz bank: every question is "pick the country" (4 country choices).
 * Sources: Hunt facts + trivia-countries clues + curated country prompts.
 * Run: node scripts/rebuild-country-quiz.mjs
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const countries = JSON.parse(
  readFileSync(join(root, "src/data/countries.json"), "utf8"),
).countries;
const nameById = Object.fromEntries(countries.map((c) => [c.id, c.name]));
const idByName = Object.fromEntries(countries.map((c) => [c.name, c.id]));
const allIds = countries.map((c) => c.id).sort();

const trivia = JSON.parse(
  readFileSync(join(root, "src/data/trivia-countries.json"), "utf8"),
);
const huntRaw = JSON.parse(
  readFileSync(join(root, "src/data/hunt-country-facts.json"), "utf8"),
);

const GENERIC_CLUE =
  /english name|common english name|written as \d+ words|starts with a letter|contains \d+ vowel|medium length|relatively short|long one —|six letters or fewer|twelve letters or more|seven to eleven/i;

/** @type {Record<string, Array<{category: string, text: string}>>} */
const huntById = {};
for (const [id, entries] of Object.entries(huntRaw)) {
  huntById[id] = entries.map((entry) =>
    typeof entry === "string"
      ? { category: "fun-facts", text: entry }
      : entry,
  );
}

function hashSeed(seed) {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function mulberry32(seed) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickDistractors(answerId, salt, count = 3) {
  const rng = mulberry32(hashSeed(`distractors:${answerId}:${salt}`));
  const pool = allIds.filter((id) => id !== answerId);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, count).map((id) => nameById[id]);
}

function cleanText(text) {
  return text
    .replace(/\s*—\s*but that'?s not today'?s clue\.?/gi, ".")
    .replace(/\s*—\s*not today'?s answer though\.?/gi, ".")
    .replace(/\s*—\s*but skip the capital\.?/gi, ".")
    .replace(/\.\.+/g, ".")
    .replace(/\s+\./g, ".")
    .trim();
}

function toWhichCountryPrompt(text) {
  let cleaned = cleanText(text);
  if (/^It\b/i.test(cleaned)) {
    cleaned = cleaned.replace(/^It\b/i, "Which country");
  } else if (/^Its\b/i.test(cleaned)) {
    cleaned = cleaned.replace(/^Its\b/i, "Which country's");
  } else if (/^The\b/i.test(cleaned) && /here|its|this country/i.test(cleaned)) {
    cleaned = `Which country matches this: ${cleaned}`;
  } else if (!/^Which country/i.test(cleaned)) {
    cleaned = `Which country matches this: ${cleaned.charAt(0).toLowerCase()}${cleaned.slice(1)}`;
  }
  if (!cleaned.endsWith("?")) cleaned = cleaned.replace(/\.$/, "") + "?";
  return cleaned;
}

function makeQuestion({ id, category, prompt, answerId, salt }) {
  const answer = nameById[answerId];
  if (!answer) throw new Error(`Unknown country ${answerId} for ${id}`);
  const distractors = pickDistractors(answerId, salt);
  const choices = [answer, ...distractors];
  return {
    id,
    category,
    prompt,
    choices,
    answer,
    relatedCountryId: answerId,
  };
}

function categorizeTriviaClue(text) {
  const t = text.toLowerCase();
  if (/capital|flag|border|landlocked|coast|ocean|sea|river|mountain|desert|continent|equator|island|located|region|asia|africa|europe|america/.test(t)) {
    return "geography";
  }
  if (/war|independence|empire|treaty|colon|revolution|founded|became|ancient|silk road|unesco/.test(t)) {
    return "world-events";
  }
  if (/music|film|movie|sport|festival|dance|cuisine|food|cheese|wine|football|olympic/.test(t)) {
    return "pop-culture";
  }
  return "fun-facts";
}

/** Hand-authored country-choice questions (answer must be a country name). */
const CURATED = [
  // geography
  ["geo-equator-ecuador", "geography", "Which of these countries does the equator pass through?", "ecuador"],
  ["geo-landlocked-switzerland", "geography", "Which of these European countries is landlocked?", "switzerland"],
  ["geo-everest-china", "geography", "Mount Everest sits on the border of Nepal and which other country?", "china"],
  ["geo-amazon-brazil", "geography", "Which country contains the largest share of the Amazon rainforest?", "brazil"],
  ["geo-landlocked-mongolia", "geography", "Which of these Asian countries is landlocked?", "mongolia"],
  ["geo-scandinavia-sweden", "geography", "Which of these countries is part of Scandinavia?", "sweden"],
  ["geo-horn-somalia", "geography", "Which of these countries is on the Horn of Africa?", "somalia"],
  ["geo-gulf-mexico", "geography", "Which country has coastlines on both the Gulf of Mexico and the Pacific Ocean?", "mexico"],
  ["geo-chile-pacific", "geography", "Which South American country is known for its long, narrow shape along the Pacific?", "chile"],
  ["geo-turkey-continents", "geography", "Which country spans both Europe and Asia across the Bosphorus?", "turkey"],
  ["geo-australia-continent", "geography", "Which country is also a continent?", "australia"],
  ["geo-vatican-smallest", "geography", "What is the world's smallest country by area?", "vatican-city"],
  ["geo-france-timezones", "geography", "Which country spans the most time zones when overseas territories are counted?", "france"],
  ["geo-canada-lakes", "geography", "Which country has more lakes than the rest of the world combined?", "canada"],
  ["geo-indonesia-archipelago", "geography", "Which country is the world's largest archipelago nation?", "indonesia"],
  ["geo-russia-timezones", "geography", "Which country crosses 11 time zones across its mainland?", "russia"],
  ["geo-egypt-nile", "geography", "In which country do more than 95% of people live along the Nile corridor?", "egypt"],
  ["geo-south-africa-capitals", "geography", "Which country has three capital cities for different branches of government?", "south-africa"],
  ["geo-panama-canal", "geography", "Which country is home to the canal linking the Atlantic and Pacific oceans?", "panama"],
  ["geo-jordan-dead-sea", "geography", "The Dead Sea borders Israel and which other country?", "jordan"],
  ["geo-liechtenstein-double", "geography", "Which country is double-landlocked (only bordered by landlocked countries)?", "liechtenstein"],
  ["geo-iceland-atlantic", "geography", "Which island country sits in the North Atlantic on the Mid-Atlantic Ridge?", "iceland"],
  ["geo-new-zealand-lotr", "geography", "Which country was the main filming location for The Lord of the Rings movies?", "new-zealand"],
  ["geo-peru-machu", "geography", "In which country is Machu Picchu?", "peru"],
  ["geo-india-taj", "geography", "In which country is the Taj Mahal?", "india"],
  ["geo-jordan-petra", "geography", "In which country is the rock-cut city of Petra?", "jordan"],
  ["geo-japan-fuji", "geography", "In which country is Mount Fuji?", "japan"],
  ["geo-china-wall", "geography", "Which country is home to the Great Wall?", "china"],
  ["geo-ethiopia-coffee", "geography", "Which country is widely credited with the earliest coffee cultivation?", "ethiopia"],
  ["geo-maldives-atolls", "geography", "Which country is made up mostly of low-lying coral atolls?", "maldives"],
  ["geo-finland-lapland", "geography", "Which Nordic country is especially known for Lapland aurora tourism?", "finland"],
  ["geo-kenya-safari", "geography", "Which East African country is famous for the Maasai Mara wildlife reserve?", "kenya"],
  ["geo-morocco-atlas", "geography", "Which North African country contains much of the Atlas Mountains?", "morocco"],
  ["geo-greece-mediterranean", "geography", "Which country has thousands of islands in the Aegean and Ionian seas?", "greece"],
  ["geo-portugal-atlantic", "geography", "Which European country sits on the Atlantic west of Spain?", "portugal"],
  ["geo-ireland-island", "geography", "Which country occupies most of an island west of Great Britain?", "ireland"],
  ["geo-cuba-caribbean", "geography", "Which Caribbean island country is the largest in the region?", "cuba"],
  ["geo-singapore-city", "geography", "Which Southeast Asian country is a city-state at the tip of the Malay Peninsula?", "singapore"],
  ["geo-nepal-himalaya", "geography", "Which country contains eight of the world's ten highest peaks?", "nepal"],
  ["geo-bangladesh-delta", "geography", "Which country sits mostly on the Ganges-Brahmaputra delta?", "bangladesh"],

  // pop culture
  ["pop-fifa-2022", "pop-culture", "Which country won the 2022 FIFA World Cup?", "argentina"],
  ["pop-nintendo", "pop-culture", "In which country was Nintendo founded?", "japan"],
  ["pop-abba", "pop-culture", "Which country did ABBA represent when they won Eurovision?", "sweden"],
  ["pop-lotr", "pop-culture", "Which country was the main filming base for The Lord of the Rings films?", "new-zealand"],
  ["pop-gangnam", "pop-culture", "Which country produced the global hit Gangnam Style?", "south-korea"],
  ["pop-reggae", "pop-culture", "In which country did reggae music originate?", "jamaica"],
  ["pop-samba", "pop-culture", "Which country is most closely associated with samba?", "brazil"],
  ["pop-anime", "pop-culture", "Which country is most associated with anime as a global entertainment style?", "japan"],
  ["pop-worldcup-2010", "pop-culture", "Which country hosted the 2010 FIFA World Cup?", "south-africa"],
  ["pop-cannes", "pop-culture", "In which country is the Cannes Film Festival held?", "france"],
  ["pop-bollywood-country", "pop-culture", "Which country is home to the Bollywood film industry?", "india"],
  ["pop-kpop", "pop-culture", "Which country is the main home of the K-pop industry?", "south-korea"],
  ["pop-nollywood", "pop-culture", "Which country is home to Nollywood, one of the world's largest film industries?", "nigeria"],
  ["pop-tango", "pop-culture", "Which country is most closely associated with the tango?", "argentina"],
  ["pop-flamenco", "pop-culture", "Which country is most closely associated with flamenco?", "spain"],
  ["pop-beatles-uk", "pop-culture", "Which country were The Beatles from?", "united-kingdom"],
  ["pop-olympics-2021", "pop-culture", "Which country hosted the Summer Olympics that took place in 2021?", "japan"],
  ["pop-harry-uk", "pop-culture", "In which country is Hogwarts said to be located in the Harry Potter books?", "united-kingdom"],
  ["pop-bond-uk", "pop-culture", "James Bond is a secret agent for which country?", "united-kingdom"],
  ["pop-eurovision-sweden", "pop-culture", "Which Nordic country has won Eurovision many times, including with ABBA?", "sweden"],
  ["pop-ibiza", "pop-culture", "The clubbing island of Ibiza is part of which country?", "spain"],
  ["pop-hollywood-italy", "pop-culture", "Which country is most associated with pizza's modern global fame?", "italy"],
  ["pop-sushi-japan", "pop-culture", "Which country is the origin of sushi as we know it today?", "japan"],
  ["pop-kimchi-korea", "pop-culture", "Which country is most associated with kimchi as an everyday dish?", "south-korea"],
  ["pop-carnival-brazil", "pop-culture", "Which country is famous for Rio's Carnival celebrations?", "brazil"],

  // world events
  ["event-moon-usa", "world-events", "Which country first landed humans on the Moon?", "united-states"],
  ["event-berlin-germany", "world-events", "In which country did the Berlin Wall stand until 1989?", "germany"],
  ["event-mandela-sa", "world-events", "Nelson Mandela became president of which country in 1994?", "south-africa"],
  ["event-suffrage-nz", "world-events", "Which country was first to grant women the right to vote in national elections?", "new-zealand"],
  ["event-suez-egypt", "world-events", "Which country controls the Suez Canal?", "egypt"],
  ["event-independence-india", "world-events", "Which country gained independence from Britain in 1947 and became the world's largest democracy?", "india"],
  ["event-ussr-russia", "world-events", "Moscow was the capital of the Soviet Union; which country is its main successor state?", "russia"],
  ["event-hongkong-china", "world-events", "Hong Kong was handed from Britain to which country in 1997?", "china"],
  ["event-partition-pakistan", "world-events", "The 1947 partition of British India created India and which other country?", "pakistan"],
  ["event-magna-uk", "world-events", "Magna Carta was sealed in 1215 in which country?", "united-kingdom"],
  ["event-rwanda", "world-events", "The 1994 genocide took place mainly in which country?", "rwanda"],
  ["event-chernobyl-ukraine", "world-events", "The Chernobyl nuclear plant is in which country?", "ukraine"],
  ["event-titanic-uk", "world-events", "The Titanic was registered to which country when it sailed?", "united-kingdom"],
  ["event-napoleon-france", "world-events", "Napoleon Bonaparte rose to power in which country?", "france"],
  ["event-columbus-spain", "world-events", "Christopher Columbus's 1492 voyage was sponsored by which country?", "spain"],
  ["event-apartheid-sa", "world-events", "Apartheid was the official policy of which country for much of the 20th century?", "south-africa"],
  ["event-meiji-japan", "world-events", "The Meiji Restoration transformed which country in the late 1800s?", "japan"],
  ["event-ottoman-turkey", "world-events", "Istanbul was the capital of the Ottoman Empire; which modern country is its main successor?", "turkey"],
  ["event-aztec-mexico", "world-events", "The Aztec Empire was centered in what is now which country?", "mexico"],
  ["event-inca-peru", "world-events", "The Inca Empire was centered in what is now which country?", "peru"],
  ["event-pharaohs-egypt", "world-events", "The pharaohs ruled which ancient country along the Nile?", "egypt"],
  ["event-vietnam-war", "world-events", "The Vietnam War was fought primarily in which country?", "vietnam"],
  ["event-korea-south", "world-events", "Seoul is the capital of which country on the Korean Peninsula?", "south-korea"],
  ["event-israel-1948", "world-events", "Which country declared independence in 1948 in the Eastern Mediterranean?", "israel"],
  ["event-vatican-city", "world-events", "Which country is the seat of the Roman Catholic Church's government?", "vatican-city"],

  // fun facts
  ["fun-kangaroo-aus", "fun-facts", "Kangaroos are native to which country?", "australia"],
  ["fun-maple-canada", "fun-facts", "Which country has a maple leaf on its flag?", "canada"],
  ["fun-vending-japan", "fun-facts", "Which country has the world's highest density of vending machines per capita?", "japan"],
  ["fun-olive-spain", "fun-facts", "Which country produces nearly half the world's olive oil?", "spain"],
  ["fun-wine-italy", "fun-facts", "Which country is often the world's largest wine producer by volume?", "italy"],
  ["fun-islands-sweden", "fun-facts", "Which country has more islands than any other — over 260,000?", "sweden"],
  ["fun-emeralds-colombia", "fun-facts", "Which country is the world's leading exporter of emeralds?", "colombia"],
  ["fun-football-pakistan", "fun-facts", "Which country produces more than half the world's footballs by hand-stitching?", "pakistan"],
  ["fun-hazelnuts-turkey", "fun-facts", "Which country is the world's largest producer of hazelnuts?", "turkey"],
  ["fun-coffee-vietnam", "fun-facts", "Which country is the world's second-largest coffee exporter?", "vietnam"],
  ["fun-internet-korea", "fun-facts", "Which country is known for some of the world's fastest average internet speeds?", "south-korea"],
  ["fun-fjords-norway", "fun-facts", "Which country is famous for fjords carved by Ice Age glaciers?", "norway"],
  ["fun-table-sa", "fun-facts", "Table Mountain overlooks a major city in which country?", "south-africa"],
  ["fun-komodo-indonesia", "fun-facts", "The Komodo dragon is found only in which country?", "indonesia"],
  ["fun-baikal-russia", "fun-facts", "Lake Baikal, the world's deepest lake, is in which country?", "russia"],
  ["fun-geothermal-iceland", "fun-facts", "Which country gets much of its electricity from geothermal and hydro power?", "iceland"],
  ["fun-polymer-australia", "fun-facts", "Which country pioneered polymer plastic banknotes?", "australia"],
  ["fun-cheese-france", "fun-facts", "Which country is famous for producing hundreds of distinct cheese varieties?", "france"],
  ["fun-sausage-germany", "fun-facts", "Which country is famous for having well over a thousand types of sausage?", "germany"],
];

const byId = new Map();

function add(question) {
  if (!idByName[question.answer]) {
    throw new Error(`Non-country answer: ${question.id} -> ${question.answer}`);
  }
  for (const choice of question.choices) {
    if (!idByName[choice]) {
      throw new Error(`Non-country choice on ${question.id}: ${choice}`);
    }
  }
  if (question.choices.length !== 4) {
    throw new Error(`Need 4 choices: ${question.id}`);
  }
  if (!question.choices.includes(question.answer)) {
    throw new Error(`Answer missing from choices: ${question.id}`);
  }
  if (!question.relatedCountryId || !nameById[question.relatedCountryId]) {
    throw new Error(`Bad relatedCountryId: ${question.id}`);
  }
  byId.set(question.id, question);
}

// 1) Curated country-choice questions
for (const [id, category, prompt, answerId] of CURATED) {
  add(makeQuestion({ id, category, prompt, answerId, salt: id }));
}

// 2) Hunt facts → which-country questions
for (const [countryId, facts] of Object.entries(huntById)) {
  facts.forEach((fact, index) => {
    add(
      makeQuestion({
        id: `hunt-${countryId}-${index + 1}`,
        category: fact.category,
        prompt: toWhichCountryPrompt(fact.text),
        answerId: countryId,
        salt: `hunt-${countryId}-${index}`,
      }),
    );
  });
}

// 3) Trivia clues → which-country (skip generic name-length fillers)
let triviaAdded = 0;
for (const countryId of allIds) {
  const clues = trivia[countryId] ?? [];
  clues.forEach((clue, index) => {
    if (GENERIC_CLUE.test(clue)) return;
    const text = cleanText(clue);
    if (text.length < 20) return;
    add(
      makeQuestion({
        id: `trivia-${countryId}-${index + 1}`,
        category: categorizeTriviaClue(text),
        prompt: toWhichCountryPrompt(text),
        answerId: countryId,
        salt: `trivia-${countryId}-${index}`,
      }),
    );
    triviaAdded += 1;
  });
}

// 4) Pad every country to at least 5 country-choice questions using map facts
function landBorderIds(countryId) {
  const country = countries.find((c) => c.id === countryId);
  return country?.land_borders ?? [];
}

function isIsland(countryId) {
  return landBorderIds(countryId).length === 0;
}

let padded = 0;
for (const countryId of allIds) {
  let existing = [...byId.values()].filter((q) => q.relatedCountryId === countryId);
  let slot = 1;

  const ensure = (builder) => {
    existing = [...byId.values()].filter((q) => q.relatedCountryId === countryId);
    if (existing.length >= 5) return;
    const question = builder(slot);
    if (!question) return;
    if (byId.has(question.id)) return;
    add(question);
    padded += 1;
    slot += 1;
  };

  // Capital extraction from trivia if present
  ensure((n) => {
    const capitalClue = (trivia[countryId] ?? []).find((c) =>
      /capital/i.test(c),
    );
    if (!capitalClue) return null;
    const match =
      capitalClue.match(/capital(?: city)? is ([^.]+)/i) ||
      capitalClue.match(/^([A-Z][^is]+) is its capital/i);
    if (!match) return null;
    const capital = match[1].replace(/\s+and largest city$/i, "").trim();
    return makeQuestion({
      id: `pad-${countryId}-capital-${n}`,
      category: "geography",
      prompt: `Which country's capital is ${capital}?`,
      answerId: countryId,
      salt: `pad-capital-${countryId}`,
    });
  });

  // Unique-ish border probe: pick a neighbor and ask which of these borders it
  ensure((n) => {
    const neighbors = landBorderIds(countryId);
    if (neighbors.length === 0) return null;
    const neighborId = neighbors[0];
    const neighborName = nameById[neighborId];
    if (!neighborName) return null;

    // Build choices: answer + 3 countries that do NOT border this neighbor
    const rng = mulberry32(hashSeed(`pad-border:${countryId}:${neighborId}`));
    const nonBordering = allIds.filter((id) => {
      if (id === countryId) return false;
      const borders = landBorderIds(id);
      return !borders.includes(neighborId);
    });
    for (let i = nonBordering.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [nonBordering[i], nonBordering[j]] = [nonBordering[j], nonBordering[i]];
    }
    const distractors = nonBordering.slice(0, 3).map((id) => nameById[id]);
    if (distractors.length < 3) return null;
    return {
      id: `pad-${countryId}-borders-${n}`,
      category: "geography",
      prompt: `Which of these countries shares a land border with ${neighborName}?`,
      choices: [nameById[countryId], ...distractors],
      answer: nameById[countryId],
      relatedCountryId: countryId,
    };
  });

  // Island / no land borders
  ensure((n) => {
    if (!isIsland(countryId)) return null;
    const rng = mulberry32(hashSeed(`pad-island:${countryId}`));
    const landlockedOrBordered = allIds.filter(
      (id) => id !== countryId && landBorderIds(id).length > 0,
    );
    for (let i = landlockedOrBordered.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [landlockedOrBordered[i], landlockedOrBordered[j]] = [
        landlockedOrBordered[j],
        landlockedOrBordered[i],
      ];
    }
    const distractors = landlockedOrBordered.slice(0, 3).map((id) => nameById[id]);
    if (distractors.length < 3) return null;
    return {
      id: `pad-${countryId}-island-${n}`,
      category: "geography",
      prompt: "Which of these countries has no land borders?",
      choices: [nameById[countryId], ...distractors],
      answer: nameById[countryId],
      relatedCountryId: countryId,
    };
  });

  // Landlocked among coastal distractors
  ensure((n) => {
    if (isIsland(countryId)) return null;
    // Only use if country is landlocked (has borders but... landlocked means no coast)
    // We approximate landlocked from trivia clue text
    const clues = (trivia[countryId] ?? []).join(" ");
    if (!/landlocked/i.test(clues)) return null;
    const rng = mulberry32(hashSeed(`pad-landlocked:${countryId}`));
    const coastal = allIds.filter((id) => {
      if (id === countryId) return false;
      const text = (trivia[id] ?? []).join(" ");
      return /coast|ocean|sea|island|maritime|no land borders|water surrounds/i.test(
        text,
      );
    });
    for (let i = coastal.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [coastal[i], coastal[j]] = [coastal[j], coastal[i]];
    }
    const distractors = coastal.slice(0, 3).map((id) => nameById[id]);
    if (distractors.length < 3) return null;
    return {
      id: `pad-${countryId}-landlocked-${n}`,
      category: "geography",
      prompt: "Which of these countries is landlocked?",
      choices: [nameById[countryId], ...distractors],
      answer: nameById[countryId],
      relatedCountryId: countryId,
    };
  });

  // Second neighbor border question
  ensure((n) => {
    const neighbors = landBorderIds(countryId);
    if (neighbors.length < 2) return null;
    const neighborId = neighbors[1];
    const neighborName = nameById[neighborId];
    if (!neighborName) return null;
    const rng = mulberry32(hashSeed(`pad-border2:${countryId}:${neighborId}`));
    const nonBordering = allIds.filter((id) => {
      if (id === countryId) return false;
      return !landBorderIds(id).includes(neighborId);
    });
    for (let i = nonBordering.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [nonBordering[i], nonBordering[j]] = [nonBordering[j], nonBordering[i]];
    }
    const distractors = nonBordering.slice(0, 3).map((id) => nameById[id]);
    if (distractors.length < 3) return null;
    return {
      id: `pad-${countryId}-borders2-${n}`,
      category: "geography",
      prompt: `Which of these countries shares a land border with ${neighborName}?`,
      choices: [nameById[countryId], ...distractors],
      answer: nameById[countryId],
      relatedCountryId: countryId,
    };
  });

  // Unique name-length among the four choices
  ensure((n) => {
    const name = nameById[countryId];
    const letters = name.replace(/[^a-z]/gi, "").length;
    const rng = mulberry32(hashSeed(`pad-letters:${countryId}`));
    const differentLength = allIds.filter((id) => {
      if (id === countryId) return false;
      const other = nameById[id].replace(/[^a-z]/gi, "").length;
      return other !== letters;
    });
    for (let i = differentLength.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [differentLength[i], differentLength[j]] = [
        differentLength[j],
        differentLength[i],
      ];
    }
    const distractors = differentLength.slice(0, 3).map((id) => nameById[id]);
    if (distractors.length < 3) return null;
    return {
      id: `pad-${countryId}-letters-${n}`,
      category: "fun-facts",
      prompt: `Which of these countries has an English name with exactly ${letters} letters (spaces ignored)?`,
      choices: [name, ...distractors],
      answer: name,
      relatedCountryId: countryId,
    };
  });
}

const bank = [...byId.values()];
const perCountry = {};
for (const q of bank) {
  perCountry[q.relatedCountryId] = (perCountry[q.relatedCountryId] || 0) + 1;
}

const counts = Object.values(perCountry);
const catCounts = {};
for (const q of bank) {
  catCounts[q.category] = (catCounts[q.category] || 0) + 1;
}

writeFileSync(
  join(root, "src/data/quiz-questions.json"),
  `${JSON.stringify(bank, null, 2)}\n`,
);

const sorted = Object.entries(perCountry).sort((a, b) => b[1] - a[1]);
console.log("total questions", bank.length);
console.log("countries covered", sorted.length, "/", allIds.length);
console.log("per-country min/median/max", Math.min(...counts), counts.sort((a,b)=>a-b)[Math.floor(counts.length/2)], Math.max(...counts));
console.log("categories", catCounts);
console.log("trivia-derived added", triviaAdded);
console.log("pad questions added", padded);
console.log("\nPer country:");
for (const [id, n] of sorted) {
  console.log(`${String(n).padStart(3)}  ${nameById[id]} (${id})`);
}
const missing = allIds.filter((id) => !perCountry[id]);
if (missing.length) {
  console.log("\nMissing countries:", missing.map((id) => nameById[id]).join(", "));
}
