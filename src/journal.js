import { pool, transaction } from "./db.js";
import { cleanGoals, cleanSuggestions, cleanTropeNames, parseBackup, readingRecord, writingRecord, exportBackup } from "./backup.js";

const tables = { reading: "reading_entries", writing: "writing_entries" };
const revisions = { reading: "reading_revision", writing: "writing_revision" };

async function ensure(client, userId) {
  await client.query("INSERT INTO journal_revisions(user_id) VALUES($1) ON CONFLICT DO NOTHING", [userId]);
}

// Suggestions are shared across years and survive edits and deletions of the original entries.
async function rememberSuggestions(client, userId, entries, { customFandoms = [], customShips = [] } = {}) {
  for (const [kind, saved] of [["fandom", customFandoms], ["ship", customShips]]) {
    const names = new Set(saved);
    for (const entry of entries) if (entry[kind]) names.add(entry[kind]);
    if (names.size) await client.query(
      `INSERT INTO journal_suggestions(user_id, kind, name)
       SELECT $1, $2, unnest($3::text[]) ON CONFLICT DO NOTHING`,
      [userId, kind, [...names]]
    );
  }
}

async function readKind(client, userId, kind, revision) {
  const cleanRecord = kind === "reading" ? readingRecord : writingRecord;
  const entries = (await client.query(`SELECT data FROM ${tables[kind]} WHERE user_id=$1 ORDER BY position, id`, [userId])).rows.map(r => cleanRecord(r.data));
  const goalRows = await client.query("SELECT year, words FROM goals WHERE user_id=$1 AND kind=$2 ORDER BY year", [userId, kind]);
  return { entries, goals: Object.fromEntries(goalRows.rows.map(r => [r.year, r.words])), revision };
}

export async function getJournal(userId) {
  return transaction(async client => {
    await ensure(client, userId);
    const row = (await client.query("SELECT * FROM journal_revisions WHERE user_id=$1 FOR SHARE", [userId])).rows[0];
    const reading = await readKind(client, userId, "reading", row.reading_revision);
    reading.theme = row.theme;
    reading.customTropes = (await client.query(
      "SELECT name FROM custom_tropes WHERE user_id=$1 ORDER BY lower(name), name",
      [userId]
    )).rows.map(r => r.name);
    const suggestions = await client.query(
      "SELECT kind, name FROM journal_suggestions WHERE user_id=$1 ORDER BY lower(name), name",
      [userId]
    );
    reading.customFandoms = suggestions.rows.filter(r => r.kind === "fandom").map(r => r.name);
    reading.customShips = suggestions.rows.filter(r => r.kind === "ship").map(r => r.name);
    return { reading, writing: await readKind(client, userId, "writing", row.writing_revision) };
  });
}

function validateState(kind, value) {
  if (!value || !Array.isArray(value.entries) || !Number.isSafeInteger(value.revision) || value.revision < 0) throw new Error("Ungültige Daten");
  if (kind === "reading" && !["light", "dark"].includes(value.theme)) throw new Error("Ungültiges Theme");
  const customTropes = kind === "reading" && Object.hasOwn(value, "customTropes")
    ? cleanTropeNames(value.customTropes, 50)
    : null;
  if (kind === "reading" && Object.hasOwn(value, "customTropes") && !customTropes) throw new Error("Ungültige eigene Tropes");
  const entries = value.entries.map(kind === "reading" ? readingRecord : writingRecord);
  if (entries.some(r => !r) || new Set(entries.map(r => r.id)).size !== entries.length) throw new Error("Ungültige oder doppelte Einträge");
  return { entries, goals: cleanGoals(value.goals), customTropes, ...cleanSuggestions(value), theme: value.theme, revision: value.revision };
}

export async function replaceKind(userId, kind, input) {
  if (!Object.hasOwn(tables, kind)) throw new Error("Ungültiger Typ");
  const state = validateState(kind, input);
  return transaction(async client => {
    await ensure(client, userId);
    const current = (await client.query("SELECT * FROM journal_revisions WHERE user_id=$1 FOR UPDATE", [userId])).rows[0];
    if (current[revisions[kind]] !== state.revision) return null;
    await client.query(`DELETE FROM ${tables[kind]} WHERE user_id=$1`, [userId]);
    for (const [position, entry] of state.entries.entries()) {
      await client.query(`INSERT INTO ${tables[kind]} (user_id,id,position,data) VALUES ($1,$2,$3,$4)`, [userId, entry.id, position, entry]);
    }
    await rememberSuggestions(client, userId, state.entries, state);
    if (kind === "reading" && state.customTropes !== null) {
      await client.query("DELETE FROM custom_tropes WHERE user_id=$1", [userId]);
      for (const name of state.customTropes) {
        await client.query("INSERT INTO custom_tropes(user_id,name) VALUES($1,$2)", [userId, name]);
      }
    }
    await client.query("DELETE FROM goals WHERE user_id=$1 AND kind=$2", [userId, kind]);
    for (const [year, words] of Object.entries(state.goals)) {
      await client.query("INSERT INTO goals(user_id,kind,year,words) VALUES($1,$2,$3,$4)", [userId, kind, year, words]);
    }
    const setTheme = kind === "reading" ? ", theme=$2" : "";
    const params = kind === "reading" ? [userId, state.theme] : [userId];
    const updated = await client.query(`UPDATE journal_revisions SET ${revisions[kind]}=${revisions[kind]}+1${setTheme} WHERE user_id=$1 RETURNING ${revisions[kind]}`, params);
    return updated.rows[0][revisions[kind]];
  });
}

export async function importBackup(userId, input) {
  const backup = parseBackup(input);
  return transaction(async client => {
    await ensure(client, userId);
    await client.query("SELECT user_id FROM journal_revisions WHERE user_id=$1 FOR UPDATE", [userId]);
    const counts = { reading: 0, writing: 0 };
    const imported = [];
    for (const [kind, data] of [["reading", backup], ["writing", backup.writing]]) {
      if (!data) continue;
      let position = Number((await client.query(`SELECT COALESCE(MAX(position),-1)+1 AS next FROM ${tables[kind]} WHERE user_id=$1`, [userId])).rows[0].next);
      for (const entry of data.entries) {
        const inserted = await client.query(`INSERT INTO ${tables[kind]}(user_id,id,position,data) VALUES($1,$2,$3,$4) ON CONFLICT (user_id,id) DO NOTHING`, [userId, entry.id, position++, entry]);
        counts[kind] += inserted.rowCount;
        if (inserted.rowCount) imported.push(entry);
      }
      for (const [year, words] of Object.entries(data.goals)) {
        await client.query("INSERT INTO goals(user_id,kind,year,words) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING", [userId, kind, year, words]);
      }
      await client.query(`UPDATE journal_revisions SET ${revisions[kind]}=${revisions[kind]}+1 WHERE user_id=$1`, [userId]);
    }
    await rememberSuggestions(client, userId, imported, backup);
    for (const name of backup.customTropes) {
      await client.query(
        "INSERT INTO custom_tropes(user_id,name) VALUES($1,$2) ON CONFLICT DO NOTHING",
        [userId, name]
      );
    }
    return counts;
  });
}

export async function getBackup(userId) {
  const { reading, writing } = await getJournal(userId);
  return exportBackup(reading, writing);
}
