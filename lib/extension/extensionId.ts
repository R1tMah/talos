// The Chrome extension's ID. It's fixed by the public "key" in extension/manifest.json, so an
// unpacked install gets the same ID on every machine; tests/unit/extensionConnect.test.ts derives
// it from the key. The private key is kept off the repo (the owner's ~/.talos/extension-key.pem).
export const EXTENSION_ID = "aanbpabgkpodmaeonealocdgaplomalp";
