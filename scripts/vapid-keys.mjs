// Prints a fresh VAPID key pair for push notifications, as env lines to paste into
// .env.local and Vercel. Run: npm run vapid-keys. Nothing is written anywhere.
// A new pair invalidates every device's subscription: each must be enabled again.
import webpush from "web-push";

const { publicKey, privateKey } = webpush.generateVAPIDKeys();
console.log(`VAPID_PUBLIC_KEY=${publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${privateKey}`);
console.log("VAPID_SUBJECT=mailto:you@example.com  # your own address, so push services can reach you");
