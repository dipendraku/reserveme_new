#!/usr/bin/env node
/**
 * Rewrites mobile/.env with this computer's current LAN address so Expo Go on a
 * phone can reach the local Next.js API. Keeps the existing API key.
 *
 *   npm run env:lan
 */
import { networkInterfaces } from 'node:os';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const envPath = join(here, '..', '.env');

const VIRTUAL = /vEthernet|VirtualBox|VMware|Hyper-V|WSL|Loopback|Bluetooth|Tailscale|ZeroTier/i;
const VIRTUAL_PREFIX = ['172.17.', '172.18.', '172.19.', '172.2', '172.31.', '192.168.56.'];

function candidates() {
  const found = [];
  for (const [name, addrs] of Object.entries(networkInterfaces())) {
    for (const addr of addrs ?? []) {
      if (addr.family !== 'IPv4' || addr.internal) continue;
      if (VIRTUAL.test(name)) continue;
      if (VIRTUAL_PREFIX.some((prefix) => addr.address.startsWith(prefix))) continue;
      found.push({ name, address: addr.address });
    }
  }
  // Physical Wi-Fi/Ethernet adapters first.
  return found.sort((a, b) => Number(/wi-?fi|ethernet|wlan/i.test(b.name)) - Number(/wi-?fi|ethernet|wlan/i.test(a.name)));
}

const lan = candidates()[0];
if (!lan) {
  console.error('No LAN IPv4 address found. Connect to Wi-Fi and retry.');
  process.exit(1);
}

let key = 'mob_replace_with_generated_key';
try {
  const current = readFileSync(envPath, 'utf8');
  const match = current.match(/^EXPO_PUBLIC_MOBILE_API_KEY=(.+)$/m);
  if (match?.[1]) key = match[1].trim().replace(/^"|"$/g, '');
} catch {
  /* no .env yet */
}

const content = `# ReserveMe mobile API connection — LOCAL ONLY (gitignored, never commit keys)
#
# Auto-detected LAN address (${lan.name}) — refresh with: npm run env:lan
# Emulator instead of a phone? http://10.0.2.2:3000 (Android) / http://localhost:3000 (iOS).
# Allow inbound TCP 3000 + 8081 once, in an elevated PowerShell:
#   New-NetFirewallRule -DisplayName "ReserveMe dev (3000, 8081)" -Direction Inbound \`
#     -Protocol TCP -LocalPort 3000,8081 -Action Allow -Profile Private,Domain
# After editing, restart Metro: npx expo start --clear

EXPO_PUBLIC_API_ORIGIN=http://${lan.address}:3000
EXPO_PUBLIC_MOBILE_API_KEY=${key}
`;

writeFileSync(envPath, content, 'utf8');
console.log(`mobile/.env -> http://${lan.address}:3000  (interface: ${lan.name})`);
console.log('Restart Metro with a clean cache: npx expo start --clear');
