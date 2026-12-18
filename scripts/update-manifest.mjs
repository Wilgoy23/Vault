import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dir = "src-tauri/target/release/bundle/nsis";
const tag = process.env.TAG;
if (!/^v\d+\.\d+\.\d+(-beta\.\d+)?$/.test(tag)) throw Error("Expected a version tag");
const version = tag.slice(1);
const files = readdirSync(dir).filter(f => f === `Vault_${version}_x64-setup.exe`);
if (files.length !== 1) throw Error("No matching Windows x64 installer");
const file = files[0];
const signature = readFileSync(join(dir, file + ".sig"), "utf8").trim();
if (!signature) throw Error("Missing signature");
const repo = process.env.GITHUB_REPOSITORY || "Wilgoy23/Vault";
const url = `https://github.com/${repo}/releases/download/${tag}/${file}`;
const notes = readFileSync("RELEASE_NOTES.md", "utf8").trim();
const platforms = { "windows-x86_64-nsis": {url, signature} };
if (!version.includes("-") && process.env.REQUIRE_MSI === "true") {
  const msiDir = join(dir, "..", "msi");
  const msi = readdirSync(msiDir).find(f => f.startsWith(`Vault_${version}_x64_`) && f.endsWith(".msi"));
  if (!msi) throw Error("Missing matching MSI installer");
  platforms["windows-x86_64-msi"] = {
    url: url.replace(file, msi),
    signature: readFileSync(join(msiDir, msi + ".sig"), "utf8").trim()
  };
}
const manifest = { version, notes, pub_date: new Date().toISOString(), platforms };
writeFileSync(join(dir, "latest.json"), JSON.stringify(manifest, null, 2));
