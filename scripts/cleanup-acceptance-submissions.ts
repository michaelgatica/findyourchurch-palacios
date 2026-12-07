import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// This operation touches only leftover submission cards, never church listings,
// users, claims, registrations, audit history, or files in Firebase Storage.
const project = "findyourchurch-24562";
const database = "findyourchurchpal";
const databaseName = `projects/${project}/databases/${database}`;
const documentsUrl = `https://firestore.googleapis.com/v1/${databaseName}/documents`;
interface Document {
  name: string;
  updateTime: string;
  fields: Record<string, { stringValue?: string; mapValue?: { fields?: Record<string, { stringValue?: string }> } }>;
}

async function main() {
  const apply = process.argv.includes("--apply");
  const token = execFileSync(process.env.ComSpec ?? "cmd.exe", ["/d", "/s", "/c", "gcloud auth print-access-token"], { encoding: "utf8", windowsHide: true, stdio: ["ignore", "pipe", "pipe"] }).trim();
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  async function read(url: string) {
    const response = await fetch(url, { headers });
    if (!response.ok) throw new Error(`Inventory request failed (${response.status}).`);
    return response.json();
  }
  const all: Document[] = [];
  let pageToken = "";
  do {
    const page = await read(`${documentsUrl}/churchSubmissions?pageSize=300&pageToken=${encodeURIComponent(pageToken)}`);
    all.push(...(page.documents ?? []));
    pageToken = page.nextPageToken ?? "";
  } while (pageToken);
  const matched = all.filter((document) => {
    const fields = document.fields;
    const name = fields.churchDraft?.mapValue?.fields?.name?.stringValue ?? "";
    const slug = fields.slug?.stringValue ?? "";
    const marker = name.match(/^Faith Harbor Acceptance Church (2026(?:07|08)\d{8})$/)?.[1];
    return marker && slug === `faith-harbor-acceptance-church-${marker}` &&
      ["approved", "denied"].includes(fields.status?.stringValue ?? "") &&
      (fields.createdAt?.stringValue ?? "").startsWith(`${marker.slice(0, 4)}-${marker.slice(4, 6)}-${marker.slice(6, 8)}T`);
  });
  console.log(JSON.stringify({ project, database, collection: "churchSubmissions", total: all.length, matched: matched.length, apply, targets: matched.map((document) => ({ id: document.name.split("/").at(-1), slug: document.fields.slug.stringValue })) }, null, 2));
  if (!apply || matched.length === 0) return;
  const expected = Number(process.argv.find((arg) => arg.startsWith("--expected-count="))?.split("=")[1]);
  if (expected !== matched.length || !process.argv.includes("--confirm=REMOVE-ACCEPTANCE-SUBMISSIONS")) throw new Error("Exact expected count and confirmation are required.");
  if (!matched.every((document) => document.name.startsWith(`${databaseName}/documents/churchSubmissions/`) && document.updateTime)) throw new Error("Unexpected document target.");
  // Stop if a corresponding real church still exists; do not orphan a listing.
  for (const document of matched) {
    const slug = document.fields.slug.stringValue!;
    const query = await fetch(`${documentsUrl}:runQuery`, { method: "POST", headers, body: JSON.stringify({ structuredQuery: { from: [{ collectionId: "churches" }], where: { fieldFilter: { field: { fieldPath: "slug" }, op: "EQUAL", value: { stringValue: slug } } }, limit: 1 } }) });
    if (!query.ok || (await query.json()).some((result: { document?: unknown }) => result.document)) throw new Error("Church presence could not be ruled out; cleanup stopped.");
  }
  const backupDirectory = join(process.env.LOCALAPPDATA!, "FindYourChurch", "cleanup-backups");
  mkdirSync(backupDirectory, { recursive: true });
  const backupPath = join(backupDirectory, `acceptance-submissions-${Date.now()}.json`);
  writeFileSync(backupPath, JSON.stringify({ project, database, documents: matched }, null, 2), { flag: "wx" });
  console.log(`Recovery copy saved: ${backupPath}`);
  const response = await fetch(`https://firestore.googleapis.com/v1/${databaseName}/documents:commit`, {
    method: "POST", headers,
    body: JSON.stringify({ writes: matched.map((document) => ({ delete: document.name, currentDocument: { updateTime: document.updateTime } })) }),
  });
  if (!response.ok) throw new Error(`Cleanup commit failed (${response.status}); recovery copy retained.`);
  for (const document of matched) {
    const remaining = await fetch(`https://firestore.googleapis.com/v1/${document.name}`, { headers });
    if (remaining.status !== 404) throw new Error("Cleanup verification failed; inspect the recovery copy.");
  }
  console.log(`Verified removal of ${matched.length} exact test submission records. Recovery copy retained.`);
}
main().catch((error) => { console.error(error instanceof Error ? error.message : "Cleanup failed."); process.exitCode = 1; });
