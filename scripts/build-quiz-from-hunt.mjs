/**
 * One-shot data builder: categorize hunt facts + expand the quiz MC bank.
 * Run: node scripts/build-quiz-from-hunt.mjs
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

const ID_ALIASES = {
  "united-states-of-america": "united-states",
};

/** Manual category tags for each curated hunt fact (order matches the JSON arrays). */
const HUNT_CATEGORIES = {
  "united-states": [
    "geography",
    "geography",
    "geography",
    "fun-facts",
    "fun-facts",
  ],
  china: ["fun-facts", "geography", "geography", "geography", "fun-facts"],
  russia: ["geography", "geography", "fun-facts", "geography", "geography"],
  brazil: ["geography", "geography", "geography", "geography", "fun-facts"],
  australia: ["geography", "fun-facts", "geography", "geography", "fun-facts"],
  india: ["fun-facts", "geography", "fun-facts", "fun-facts", "geography"],
  canada: ["geography", "geography", "fun-facts", "geography", "geography"],
  argentina: [
    "geography",
    "geography",
    "fun-facts",
    "pop-culture",
    "geography",
  ],
  mexico: ["world-events", "geography", "fun-facts", "geography", "world-events"],
  france: ["geography", "fun-facts", "fun-facts", "pop-culture", "fun-facts"],
  germany: ["fun-facts", "geography", "fun-facts", "fun-facts", "geography"],
  "united-kingdom": [
    "geography",
    "geography",
    "world-events",
    "fun-facts",
    "fun-facts",
  ],
  italy: ["fun-facts", "fun-facts", "geography", "geography", "world-events"],
  spain: ["fun-facts", "fun-facts", "world-events", "pop-culture", "geography"],
  japan: ["geography", "geography", "fun-facts", "fun-facts", "fun-facts"],
  "south-africa": [
    "geography",
    "world-events",
    "fun-facts",
    "fun-facts",
    "fun-facts",
  ],
  egypt: ["geography", "geography", "world-events", "geography", "geography"],
  nigeria: ["geography", "pop-culture", "geography", "fun-facts", "fun-facts"],
  turkey: ["geography", "fun-facts", "world-events", "world-events", "fun-facts"],
  indonesia: [
    "geography",
    "fun-facts",
    "fun-facts",
    "geography",
    "world-events",
  ],
  "saudi-arabia": [
    "geography",
    "fun-facts",
    "geography",
    "world-events",
    "fun-facts",
  ],
  iran: ["world-events", "pop-culture", "fun-facts", "geography", "pop-culture"],
  pakistan: [
    "geography",
    "world-events",
    "world-events",
    "geography",
    "fun-facts",
  ],
  thailand: [
    "world-events",
    "geography",
    "world-events",
    "fun-facts",
    "fun-facts",
  ],
  vietnam: ["fun-facts", "geography", "fun-facts", "geography", "fun-facts"],
  "south-korea": [
    "fun-facts",
    "pop-culture",
    "geography",
    "world-events",
    "pop-culture",
  ],
  colombia: ["fun-facts", "fun-facts", "fun-facts", "geography", "geography"],
  poland: ["fun-facts", "fun-facts", "geography", "world-events", "pop-culture"],
  ukraine: ["fun-facts", "world-events", "geography", "geography", "world-events"],
  sweden: ["geography", "world-events", "geography", "world-events", "fun-facts"],
  norway: ["geography", "fun-facts", "geography", "fun-facts", "geography"],
};

function cleanHuntText(text) {
  return text
    .replace(/\s*—\s*but that'?s not today'?s clue\.?/gi, ".")
    .replace(/\s*—\s*not today'?s answer though\.?/gi, ".")
    .replace(/\s*—\s*but skip the capital\.?/gi, ".")
    .replace(/\.\.+/g, ".")
    .replace(/\s+\./g, ".")
    .trim();
}

function toWhichCountryPrompt(text) {
  let cleaned = cleanHuntText(text);
  if (/^It\b/i.test(cleaned)) {
    cleaned = cleaned.replace(/^It\b/i, "Which country");
  } else if (/^Its\b/i.test(cleaned)) {
    cleaned = cleaned.replace(/^Its\b/i, "Which country's");
  } else if (/^More than\b/i.test(cleaned)) {
    cleaned = `Which country has this trait: ${cleaned.charAt(0).toLowerCase()}${cleaned.slice(1)}`;
  } else {
    cleaned = `Which country matches this: ${cleaned}`;
  }
  if (!cleaned.endsWith("?")) {
    cleaned = cleaned.replace(/\.$/, "") + "?";
  }
  return cleaned;
}

function pickDistractors(answerId, poolIds, count = 3) {
  const others = poolIds.filter((id) => id !== answerId);
  // Stable-ish shuffle from id hash
  others.sort((a, b) => {
    const ha = [...`${answerId}:${a}`].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) | 0, 7);
    const hb = [...`${answerId}:${b}`].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) | 0, 7);
    return ha - hb;
  });
  return others.slice(0, count).map((id) => nameById[id]);
}

const rawHunt = JSON.parse(
  readFileSync(join(root, "src/data/hunt-country-facts.json"), "utf8"),
);

const categorizedHunt = {};
const huntDerivedQuestions = [];
const huntCountryIds = [];

for (const [rawId, facts] of Object.entries(rawHunt)) {
  const countryId = ID_ALIASES[rawId] ?? rawId;
  if (!nameById[countryId]) {
    console.warn("skip unknown country", rawId);
    continue;
  }
  huntCountryIds.push(countryId);
  const cats = HUNT_CATEGORIES[countryId];
  if (!cats || cats.length !== facts.length) {
    throw new Error(`Missing category map for ${countryId}`);
  }

  categorizedHunt[countryId] = facts.map((text, index) => ({
    category: cats[index],
    text: cleanHuntText(text),
  }));

  facts.forEach((text, index) => {
    const answer = nameById[countryId];
    const distractors = pickDistractors(countryId, huntCountryIds.length ? Object.keys(categorizedHunt).concat(
      Object.keys(rawHunt).map((id) => ID_ALIASES[id] ?? id),
    ) : countries.map((c) => c.id).slice(0, 40));
    // Rebuild distractors with full curated pool after loop — placeholder for now
    huntDerivedQuestions.push({
      id: `hunt-${countryId}-${index + 1}`,
      category: cats[index],
      prompt: toWhichCountryPrompt(text),
      choices: [answer, "...", "...", "..."],
      answer,
      relatedCountryId: countryId,
      _pending: true,
    });
  });
}

const curatedIds = Object.keys(categorizedHunt);

// Fix choices now that we have the full curated pool
const finalizedHuntQuestions = [];
for (const [countryId, entries] of Object.entries(categorizedHunt)) {
  entries.forEach((entry, index) => {
    const answer = nameById[countryId];
    const distractors = pickDistractors(countryId, curatedIds, 3);
    if (distractors.length < 3) {
      throw new Error(`Not enough distractors for ${countryId}`);
    }
    finalizedHuntQuestions.push({
      id: `hunt-${countryId}-${index + 1}`,
      category: entry.category,
      prompt: toWhichCountryPrompt(
        rawHunt[
          countryId === "united-states" ? "united-states-of-america" : countryId
        ][index],
      ),
      choices: [answer, ...distractors],
      answer,
      relatedCountryId: countryId,
    });
  });
}

const EXTRA_QUESTIONS = [
  {
    id: "geo-capital-japan",
    category: "geography",
    prompt: "What is the capital of Japan?",
    choices: ["Tokyo", "Osaka", "Kyoto", "Nagoya"],
    answer: "Tokyo",
    relatedCountryId: "japan",
  },
  {
    id: "geo-longest-river",
    category: "geography",
    prompt: "Which river is widely considered the longest in the world?",
    choices: ["Nile", "Amazon", "Yangtze", "Mississippi"],
    answer: "Nile",
  },
  {
    id: "geo-largest-ocean",
    category: "geography",
    prompt: "Which ocean is the largest by surface area?",
    choices: ["Pacific", "Atlantic", "Indian", "Arctic"],
    answer: "Pacific",
  },
  {
    id: "geo-sahara",
    category: "geography",
    prompt: "The Sahara Desert is mostly in which continent?",
    choices: ["Africa", "Asia", "Australia", "South America"],
    answer: "Africa",
  },
  {
    id: "geo-brazil-lang",
    category: "geography",
    prompt: "What is the main official language of Brazil?",
    choices: ["Portuguese", "Spanish", "French", "English"],
    answer: "Portuguese",
    relatedCountryId: "brazil",
  },
  {
    id: "geo-equator-countries",
    category: "geography",
    prompt: "Which of these countries does the equator pass through?",
    choices: ["Ecuador", "Chile", "Argentina", "Uruguay"],
    answer: "Ecuador",
    relatedCountryId: "ecuador",
  },
  {
    id: "geo-australia-capital",
    category: "geography",
    prompt: "What is the capital of Australia?",
    choices: ["Canberra", "Sydney", "Melbourne", "Brisbane"],
    answer: "Canberra",
    relatedCountryId: "australia",
  },
  {
    id: "geo-landlocked-europe",
    category: "geography",
    prompt: "Which European country is landlocked?",
    choices: ["Switzerland", "Portugal", "Italy", "Greece"],
    answer: "Switzerland",
    relatedCountryId: "switzerland",
  },
  {
    id: "geo-mount-everest",
    category: "geography",
    prompt: "Mount Everest sits on the border of Nepal and which other country?",
    choices: ["China", "India", "Bhutan", "Pakistan"],
    answer: "China",
    relatedCountryId: "china",
  },
  {
    id: "geo-canada-border",
    category: "geography",
    prompt: "Canada shares its longest land border with which country?",
    choices: ["United States", "Mexico", "Russia", "Greenland"],
    answer: "United States",
    relatedCountryId: "united-states",
  },
  {
    id: "geo-nile-mouth",
    category: "geography",
    prompt: "The Nile River empties into which body of water?",
    choices: ["Mediterranean Sea", "Red Sea", "Persian Gulf", "Black Sea"],
    answer: "Mediterranean Sea",
  },
  {
    id: "geo-iceland-europe",
    category: "geography",
    prompt: "Iceland is an island nation in which ocean?",
    choices: ["Atlantic", "Pacific", "Indian", "Southern"],
    answer: "Atlantic",
    relatedCountryId: "iceland",
  },
  {
    id: "geo-andes",
    category: "geography",
    prompt: "The Andes mountain range runs primarily along which continent?",
    choices: ["South America", "North America", "Africa", "Europe"],
    answer: "South America",
  },
  {
    id: "geo-turkey-continents",
    category: "geography",
    prompt: "Turkey spans which two continents?",
    choices: ["Europe and Asia", "Asia and Africa", "Europe and Africa", "Asia and Australia"],
    answer: "Europe and Asia",
    relatedCountryId: "turkey",
  },
  {
    id: "geo-capital-kenya",
    category: "geography",
    prompt: "What is the capital of Kenya?",
    choices: ["Nairobi", "Mombasa", "Kisumu", "Nakuru"],
    answer: "Nairobi",
    relatedCountryId: "kenya",
  },
  {
    id: "geo-capital-peru",
    category: "geography",
    prompt: "What is the capital of Peru?",
    choices: ["Lima", "Cusco", "Arequipa", "Trujillo"],
    answer: "Lima",
    relatedCountryId: "peru",
  },
  {
    id: "geo-capital-egypt",
    category: "geography",
    prompt: "What is the capital of Egypt?",
    choices: ["Cairo", "Alexandria", "Giza", "Luxor"],
    answer: "Cairo",
    relatedCountryId: "egypt",
  },
  {
    id: "geo-capital-poland",
    category: "geography",
    prompt: "What is the capital of Poland?",
    choices: ["Warsaw", "Kraków", "Gdańsk", "Wrocław"],
    answer: "Warsaw",
    relatedCountryId: "poland",
  },
  {
    id: "geo-gulf-mexico",
    category: "geography",
    prompt: "Which country has a long coastline on the Gulf of Mexico and the Pacific?",
    choices: ["Mexico", "Cuba", "Belize", "Honduras"],
    answer: "Mexico",
    relatedCountryId: "mexico",
  },
  {
    id: "geo-danube",
    category: "geography",
    prompt: "The Danube River empties into which sea?",
    choices: ["Black Sea", "Baltic Sea", "Adriatic Sea", "North Sea"],
    answer: "Black Sea",
  },
  {
    id: "geo-strait-gibraltar",
    category: "geography",
    prompt: "The Strait of Gibraltar separates Spain from which continent?",
    choices: ["Africa", "Asia", "South America", "Australia"],
    answer: "Africa",
  },
  {
    id: "geo-amazon-countries",
    category: "geography",
    prompt: "Which country contains the largest share of the Amazon rainforest?",
    choices: ["Brazil", "Peru", "Colombia", "Bolivia"],
    answer: "Brazil",
    relatedCountryId: "brazil",
  },
  {
    id: "geo-landlocked-asia",
    category: "geography",
    prompt: "Which of these Asian countries is landlocked?",
    choices: ["Mongolia", "Vietnam", "Japan", "Philippines"],
    answer: "Mongolia",
    relatedCountryId: "mongolia",
  },
  {
    id: "geo-scandinavia",
    category: "geography",
    prompt: "Which country is part of Scandinavia?",
    choices: ["Sweden", "Finland", "Iceland", "Estonia"],
    answer: "Sweden",
    relatedCountryId: "sweden",
  },
  {
    id: "geo-horn-africa",
    category: "geography",
    prompt: "Which country is on the Horn of Africa?",
    choices: ["Somalia", "Ghana", "Namibia", "Gabon"],
    answer: "Somalia",
    relatedCountryId: "somalia",
  },
  {
    id: "pop-harry-potter",
    category: "pop-culture",
    prompt: "In the Harry Potter books, Hogwarts is located in which country?",
    choices: ["Scotland", "England", "Wales", "Ireland"],
    answer: "Scotland",
    relatedCountryId: "united-kingdom",
  },
  {
    id: "pop-bond-actor",
    category: "pop-culture",
    prompt: "Which actor played James Bond in Casino Royale (2006)?",
    choices: ["Daniel Craig", "Pierce Brosnan", "Sean Connery", "Roger Moore"],
    answer: "Daniel Craig",
  },
  {
    id: "pop-beatles-city",
    category: "pop-culture",
    prompt: "The Beatles formed in which English city?",
    choices: ["Liverpool", "London", "Manchester", "Birmingham"],
    answer: "Liverpool",
    relatedCountryId: "united-kingdom",
  },
  {
    id: "pop-olympics-2020",
    category: "pop-culture",
    prompt: "Which city hosted the Summer Olympics that took place in 2021?",
    choices: ["Tokyo", "Paris", "Rio de Janeiro", "London"],
    answer: "Tokyo",
    relatedCountryId: "japan",
  },
  {
    id: "pop-simpsons",
    category: "pop-culture",
    prompt: "What is the name of the fictional town where The Simpsons live?",
    choices: ["Springfield", "Shelbyville", "Quahog", "South Park"],
    answer: "Springfield",
  },
  {
    id: "pop-star-wars",
    category: "pop-culture",
    prompt: "In Star Wars, what is the name of Han Solo's ship?",
    choices: ["Millennium Falcon", "X-Wing", "Star Destroyer", "TIE Fighter"],
    answer: "Millennium Falcon",
  },
  {
    id: "pop-fifa-2022",
    category: "pop-culture",
    prompt: "Which country won the 2022 FIFA World Cup?",
    choices: ["Argentina", "France", "Brazil", "Germany"],
    answer: "Argentina",
    relatedCountryId: "argentina",
  },
  {
    id: "pop-taylor-swift",
    category: "pop-culture",
    prompt: "Taylor Swift's album Folklore was released in which year?",
    choices: ["2020", "2018", "2022", "2016"],
    answer: "2020",
  },
  {
    id: "pop-marvel-wakanda",
    category: "pop-culture",
    prompt: "In the Marvel films, Wakanda is a fictional country in which continent?",
    choices: ["Africa", "Asia", "Europe", "South America"],
    answer: "Africa",
  },
  {
    id: "pop-friends",
    category: "pop-culture",
    prompt: "The sitcom Friends is set mainly in which U.S. city?",
    choices: ["New York City", "Los Angeles", "Chicago", "Boston"],
    answer: "New York City",
    relatedCountryId: "united-states",
  },
  {
    id: "pop-bollywood",
    category: "pop-culture",
    prompt: "Bollywood films are primarily associated with which Indian city?",
    choices: ["Mumbai", "Delhi", "Kolkata", "Chennai"],
    answer: "Mumbai",
    relatedCountryId: "india",
  },
  {
    id: "pop-nintendo",
    category: "pop-culture",
    prompt: "Nintendo was founded in which country?",
    choices: ["Japan", "United States", "South Korea", "China"],
    answer: "Japan",
    relatedCountryId: "japan",
  },
  {
    id: "pop-eurovision-abba",
    category: "pop-culture",
    prompt: "ABBA won Eurovision for which country?",
    choices: ["Sweden", "Norway", "Denmark", "Finland"],
    answer: "Sweden",
    relatedCountryId: "sweden",
  },
  {
    id: "pop-lotr",
    category: "pop-culture",
    prompt: "The Lord of the Rings films were shot largely in which country?",
    choices: ["New Zealand", "Australia", "Ireland", "Canada"],
    answer: "New Zealand",
    relatedCountryId: "new-zealand",
  },
  {
    id: "pop-super-bowl",
    category: "pop-culture",
    prompt: "The Super Bowl is the championship game of which sport?",
    choices: ["American football", "Baseball", "Basketball", "Ice hockey"],
    answer: "American football",
  },
  {
    id: "pop-psy-gangnam",
    category: "pop-culture",
    prompt: "The hit song Gangnam Style is from which country?",
    choices: ["South Korea", "Japan", "China", "Thailand"],
    answer: "South Korea",
    relatedCountryId: "south-korea",
  },
  {
    id: "pop-reggae",
    category: "pop-culture",
    prompt: "Reggae music originated in which country?",
    choices: ["Jamaica", "Cuba", "Trinidad and Tobago", "Bahamas"],
    answer: "Jamaica",
    relatedCountryId: "jamaica",
  },
  {
    id: "pop-samba",
    category: "pop-culture",
    prompt: "Samba is most closely associated with which country?",
    choices: ["Brazil", "Argentina", "Portugal", "Spain"],
    answer: "Brazil",
    relatedCountryId: "brazil",
  },
  {
    id: "pop-anime",
    category: "pop-culture",
    prompt: "Anime as a global entertainment style is most associated with which country?",
    choices: ["Japan", "South Korea", "China", "United States"],
    answer: "Japan",
    relatedCountryId: "japan",
  },
  {
    id: "pop-olympics-rings",
    category: "pop-culture",
    prompt: "How many interlocking rings appear on the Olympic flag?",
    choices: ["5", "4", "6", "7"],
    answer: "5",
  },
  {
    id: "pop-harry-platform",
    category: "pop-culture",
    prompt: "In Harry Potter, which platform number leads to Hogwarts?",
    choices: ["9¾", "7½", "13", "3"],
    answer: "9¾",
  },
  {
    id: "pop-beatles-album",
    category: "pop-culture",
    prompt: "Which Beatles album cover shows the band walking across a zebra crossing?",
    choices: ["Abbey Road", "Revolver", "Let It Be", "Rubber Soul"],
    answer: "Abbey Road",
  },
  {
    id: "pop-world-cup-hosts-2010",
    category: "pop-culture",
    prompt: "Which country hosted the 2010 FIFA World Cup?",
    choices: ["South Africa", "Germany", "Brazil", "Russia"],
    answer: "South Africa",
    relatedCountryId: "south-africa",
  },
  {
    id: "pop-cannes",
    category: "pop-culture",
    prompt: "The Cannes Film Festival is held in which country?",
    choices: ["France", "Italy", "Spain", "Switzerland"],
    answer: "France",
    relatedCountryId: "france",
  },
  {
    id: "event-moon-landing",
    category: "world-events",
    prompt: "In which year did humans first land on the Moon?",
    choices: ["1969", "1965", "1972", "1959"],
    answer: "1969",
  },
  {
    id: "event-berlin-wall",
    category: "world-events",
    prompt: "In which year did the Berlin Wall fall?",
    choices: ["1989", "1991", "1979", "1985"],
    answer: "1989",
    relatedCountryId: "germany",
  },
  {
    id: "event-ww2-end-europe",
    category: "world-events",
    prompt: "World War II ended in Europe in which year?",
    choices: ["1945", "1944", "1946", "1939"],
    answer: "1945",
  },
  {
    id: "event-titanic",
    category: "world-events",
    prompt: "The Titanic sank in which year?",
    choices: ["1912", "1905", "1920", "1898"],
    answer: "1912",
  },
  {
    id: "event-nelson-mandela",
    category: "world-events",
    prompt: "Nelson Mandela became president of which country in 1994?",
    choices: ["South Africa", "Kenya", "Nigeria", "Zimbabwe"],
    answer: "South Africa",
    relatedCountryId: "south-africa",
  },
  {
    id: "event-chernobyl",
    category: "world-events",
    prompt: "The Chernobyl nuclear disaster happened in which year?",
    choices: ["1986", "1979", "1991", "1982"],
    answer: "1986",
  },
  {
    id: "event-9-11",
    category: "world-events",
    prompt: "The September 11 attacks took place in which year?",
    choices: ["2001", "1999", "2003", "2005"],
    answer: "2001",
    relatedCountryId: "united-states",
  },
  {
    id: "event-pandemic-covid",
    category: "world-events",
    prompt: "COVID-19 was declared a pandemic by the WHO in which year?",
    choices: ["2020", "2019", "2021", "2018"],
    answer: "2020",
  },
  {
    id: "event-suffrage-nz",
    category: "world-events",
    prompt: "Which country was the first to grant women the right to vote in national elections?",
    choices: ["New Zealand", "United States", "United Kingdom", "Finland"],
    answer: "New Zealand",
    relatedCountryId: "new-zealand",
  },
  {
    id: "event-suez",
    category: "world-events",
    prompt: "The Suez Canal connects the Mediterranean Sea to which other sea?",
    choices: ["Red Sea", "Black Sea", "Caspian Sea", "Arabian Sea"],
    answer: "Red Sea",
    relatedCountryId: "egypt",
  },
  {
    id: "event-independence-india",
    category: "world-events",
    prompt: "India gained independence from Britain in which year?",
    choices: ["1947", "1950", "1935", "1962"],
    answer: "1947",
    relatedCountryId: "india",
  },
  {
    id: "event-apollo-13",
    category: "world-events",
    prompt: "Apollo 13's famous aborted Moon mission launched in which year?",
    choices: ["1970", "1969", "1972", "1968"],
    answer: "1970",
  },
  {
    id: "event-cold-war-end",
    category: "world-events",
    prompt: "The Soviet Union formally dissolved in which year?",
    choices: ["1991", "1989", "1993", "1985"],
    answer: "1991",
    relatedCountryId: "russia",
  },
  {
    id: "event-eu-founding",
    category: "world-events",
    prompt: "Which treaty is widely seen as founding what became the European Union?",
    choices: ["Treaty of Rome", "Treaty of Versailles", "Maastricht only", "Treaty of Paris 1783"],
    answer: "Treaty of Rome",
  },
  {
    id: "event-unesco",
    category: "world-events",
    prompt: "UNESCO is best known for protecting what?",
    choices: ["World Heritage sites", "Ocean fisheries", "Space debris", "Currency markets"],
    answer: "World Heritage sites",
  },
  {
    id: "event-ww1-start",
    category: "world-events",
    prompt: "World War I began in which year?",
    choices: ["1914", "1918", "1905", "1929"],
    answer: "1914",
  },
  {
    id: "event-magna-carta",
    category: "world-events",
    prompt: "Magna Carta was sealed in which country in 1215?",
    choices: ["England", "France", "Spain", "Italy"],
    answer: "England",
    relatedCountryId: "united-kingdom",
  },
  {
    id: "event-partition-india",
    category: "world-events",
    prompt: "The 1947 partition created India and which other country?",
    choices: ["Pakistan", "Bangladesh", "Sri Lanka", "Nepal"],
    answer: "Pakistan",
    relatedCountryId: "pakistan",
  },
  {
    id: "event-eu-euro",
    category: "world-events",
    prompt: "Euro banknotes and coins entered circulation in which year?",
    choices: ["2002", "1999", "2005", "1992"],
    answer: "2002",
  },
  {
    id: "event-rwanda",
    category: "world-events",
    prompt: "The Rwandan genocide took place mainly in which year?",
    choices: ["1994", "1984", "2004", "1974"],
    answer: "1994",
    relatedCountryId: "rwanda",
  },
  {
    id: "event-hong-kong",
    category: "world-events",
    prompt: "Hong Kong was handed over from Britain to China in which year?",
    choices: ["1997", "1984", "2000", "1992"],
    answer: "1997",
    relatedCountryId: "china",
  },
  {
    id: "fun-vatican",
    category: "fun-facts",
    prompt: "What is the world's smallest country by area?",
    choices: ["Vatican City", "Monaco", "San Marino", "Liechtenstein"],
    answer: "Vatican City",
    relatedCountryId: "vatican-city",
  },
  {
    id: "fun-time-zones-france",
    category: "fun-facts",
    prompt: "Which country spans the most time zones, counting overseas territories?",
    choices: ["France", "Russia", "United States", "China"],
    answer: "France",
    relatedCountryId: "france",
  },
  {
    id: "fun-great-wall",
    category: "fun-facts",
    prompt: "The Great Wall is primarily associated with which country?",
    choices: ["China", "Mongolia", "Japan", "Korea"],
    answer: "China",
    relatedCountryId: "china",
  },
  {
    id: "fun-kangaroo",
    category: "fun-facts",
    prompt: "Kangaroos are native to which country?",
    choices: ["Australia", "New Zealand", "South Africa", "Indonesia"],
    answer: "Australia",
    relatedCountryId: "australia",
  },
  {
    id: "fun-zero-degrees",
    category: "fun-facts",
    prompt: "The Prime Meridian runs through which city?",
    choices: ["Greenwich", "Paris", "Rome", "Berlin"],
    answer: "Greenwich",
    relatedCountryId: "united-kingdom",
  },
  {
    id: "fun-antarctica",
    category: "fun-facts",
    prompt: "Which continent has no permanent human residents?",
    choices: ["Antarctica", "Australia", "Africa", "Europe"],
    answer: "Antarctica",
  },
  {
    id: "fun-flag-canada",
    category: "fun-facts",
    prompt: "Which leaf appears on the Canadian flag?",
    choices: ["Maple", "Oak", "Palm", "Olive"],
    answer: "Maple",
    relatedCountryId: "canada",
  },
  {
    id: "fun-dead-sea",
    category: "fun-facts",
    prompt: "The Dead Sea borders Israel and which other country?",
    choices: ["Jordan", "Egypt", "Syria", "Lebanon"],
    answer: "Jordan",
    relatedCountryId: "jordan",
  },
  {
    id: "fun-iceland-energy",
    category: "fun-facts",
    prompt: "Iceland gets much of its electricity from which source?",
    choices: ["Geothermal and hydro", "Coal", "Oil", "Nuclear"],
    answer: "Geothermal and hydro",
    relatedCountryId: "iceland",
  },
  {
    id: "fun-panama-canal",
    category: "fun-facts",
    prompt: "The Panama Canal links the Atlantic Ocean to which other ocean?",
    choices: ["Pacific", "Indian", "Arctic", "Southern"],
    answer: "Pacific",
    relatedCountryId: "panama",
  },
  {
    id: "fun-double-landlocked",
    category: "fun-facts",
    prompt: "Which country is double-landlocked (surrounded only by landlocked countries)?",
    choices: ["Liechtenstein", "Austria", "Hungary", "Czechia"],
    answer: "Liechtenstein",
    relatedCountryId: "liechtenstein",
  },
  {
    id: "fun-coffee-ethiopia",
    category: "fun-facts",
    prompt: "Coffee plants are widely believed to have been first cultivated in which country?",
    choices: ["Ethiopia", "Brazil", "Colombia", "Vietnam"],
    answer: "Ethiopia",
    relatedCountryId: "ethiopia",
  },
  {
    id: "fun-maldives",
    category: "fun-facts",
    prompt: "Which country is famous for being made up of many low-lying coral atolls?",
    choices: ["Maldives", "Nepal", "Bolivia", "Mongolia"],
    answer: "Maldives",
    relatedCountryId: "maldives",
  },
  {
    id: "fun-eiffel",
    category: "fun-facts",
    prompt: "The Eiffel Tower was built for a world's fair in which city?",
    choices: ["Paris", "London", "Brussels", "Vienna"],
    answer: "Paris",
    relatedCountryId: "france",
  },
  {
    id: "fun-chile-shape",
    category: "fun-facts",
    prompt: "Which South American country is known for its long, narrow shape along the Pacific?",
    choices: ["Chile", "Peru", "Ecuador", "Uruguay"],
    answer: "Chile",
    relatedCountryId: "chile",
  },
  {
    id: "fun-fuji",
    category: "fun-facts",
    prompt: "Mount Fuji is a famous peak in which country?",
    choices: ["Japan", "China", "South Korea", "Taiwan"],
    answer: "Japan",
    relatedCountryId: "japan",
  },
  {
    id: "fun-table-mountain",
    category: "fun-facts",
    prompt: "Table Mountain overlooks which South African city?",
    choices: ["Cape Town", "Johannesburg", "Durban", "Pretoria"],
    answer: "Cape Town",
    relatedCountryId: "south-africa",
  },
  {
    id: "fun-machu-picchu",
    category: "fun-facts",
    prompt: "Machu Picchu is located in which country?",
    choices: ["Peru", "Bolivia", "Chile", "Ecuador"],
    answer: "Peru",
    relatedCountryId: "peru",
  },
  {
    id: "fun-taj-mahal",
    category: "fun-facts",
    prompt: "The Taj Mahal is in which country?",
    choices: ["India", "Pakistan", "Bangladesh", "Nepal"],
    answer: "India",
    relatedCountryId: "india",
  },
  {
    id: "fun-petra",
    category: "fun-facts",
    prompt: "The ancient rock-cut city of Petra is in which country?",
    choices: ["Jordan", "Egypt", "Syria", "Lebanon"],
    answer: "Jordan",
    relatedCountryId: "jordan",
  },
  {
    id: "fun-aurora-finland",
    category: "fun-facts",
    prompt: "Which Nordic country is especially known for Lapland aurora tourism?",
    choices: ["Finland", "Denmark", "Belgium", "Netherlands"],
    answer: "Finland",
    relatedCountryId: "finland",
  },
];

function validateQuestion(q) {
  if (!q.id || !q.category || !q.prompt || !q.answer) {
    throw new Error(`Invalid question: ${JSON.stringify(q)}`);
  }
  if (!Array.isArray(q.choices) || q.choices.length !== 4) {
    throw new Error(`Bad choices for ${q.id}`);
  }
  if (!q.choices.includes(q.answer)) {
    throw new Error(`Answer missing from choices: ${q.id}`);
  }
  if (q.relatedCountryId && !nameById[q.relatedCountryId]) {
    throw new Error(`Bad relatedCountryId on ${q.id}: ${q.relatedCountryId}`);
  }
}

const byId = new Map();
for (const q of [...EXTRA_QUESTIONS, ...finalizedHuntQuestions]) {
  validateQuestion(q);
  byId.set(q.id, q);
}

const quizBank = [...byId.values()];
const catCounts = {};
for (const q of quizBank) {
  catCounts[q.category] = (catCounts[q.category] || 0) + 1;
}

writeFileSync(
  join(root, "src/data/hunt-country-facts.json"),
  `${JSON.stringify(categorizedHunt, null, 2)}\n`,
);
writeFileSync(
  join(root, "src/data/quiz-questions.json"),
  `${JSON.stringify(quizBank, null, 2)}\n`,
);

console.log("Wrote categorized hunt facts for", Object.keys(categorizedHunt).length, "countries");
console.log("Wrote quiz bank:", quizBank.length, "questions");
console.log("Category counts:", catCounts);
