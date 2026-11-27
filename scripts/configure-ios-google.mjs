import { readFile, writeFile } from 'node:fs/promises';
// Reads only the public native Firebase configuration; no service account.
let google;
try { google = await readFile('ios/App/App/GoogleService-Info.plist', 'utf8'); }
catch (error) { if (error.code !== 'ENOENT') throw error; console.log('iOS: GoogleService-Info.plist assente. Login Google nativo da configurare.'); process.exit(0); }
const reversed = google.match(/<key>REVERSED_CLIENT_ID<\/key>\s*<string>([^<]+)<\/string>/)?.[1];
if (!reversed || !/^com\.googleusercontent\.apps\.[A-Za-z0-9.-]+$/.test(reversed)) throw new Error('REVERSED_CLIENT_ID mancante o non valido. Scarica la configurazione iOS dopo aver attivato Google.');
const file = 'ios/App/App/Info.plist';
let plist = await readFile(file, 'utf8');
const entry = `<key>CFBundleURLTypes</key>\n<array>\n<dict>\n<key>CFBundleURLName</key><string>EasyD8Google</string>\n<key>CFBundleURLSchemes</key><array><string>${reversed}</string></array>\n</dict>\n</array>`;
if (plist.includes('<key>CFBundleURLTypes</key>')) {
  // Preserve unrelated URL registrations; update only our named entry.
  if (!plist.includes('<string>EasyD8Google</string>')) throw new Error('CFBundleURLTypes già presente: aggiungi il REVERSED_CLIENT_ID in Xcode senza rimuovere gli schemi esistenti.');
  plist = plist.replace(/(<key>CFBundleURLName<\/key>\s*<string>EasyD8Google<\/string>\s*<key>CFBundleURLSchemes<\/key>\s*<array>\s*<string>)[^<]+(<\/string>)/, (_, a, b) => `${a}${reversed}${b}`);
} else {
  plist = plist.replace(/<\/dict>\s*<\/plist>\s*$/, `${entry}\n</dict>\n</plist>\n`);
}
await writeFile(file, plist);
console.log('iOS: schema URL Google configurato. Aggiungi il plist al target App in Xcode.');
