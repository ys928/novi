/**
 * Copy committed launcher mipmaps from src-tauri/icons/android into the generated
 * Android Studio project. `tauri android init` leaves default vector drawables that
 * override our PNGs on API 24+, and `tauri icon` writes to icons/ by default.
 */
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const iconRoot = join(repoRoot, 'src-tauri', 'icons', 'android');
const resDst = join(repoRoot, 'src-tauri', 'gen', 'android', 'app', 'src', 'main', 'res');

if (!existsSync(iconRoot)) {
	console.error('[sync-android-icons] missing:', iconRoot);
	process.exit(1);
}
if (!existsSync(resDst)) {
	console.error('[sync-android-icons] run `bun run tauri android init` first; missing:', resDst);
	process.exit(1);
}

for (const name of readdirSync(iconRoot)) {
	const src = join(iconRoot, name);
	if (name.startsWith('mipmap-')) {
		const dest = join(resDst, name);
		mkdirSync(dest, { recursive: true });
		for (const file of readdirSync(src)) {
			cpSync(join(src, file), join(dest, file), { force: true });
		}
		console.log('[sync-android-icons] mipmap ->', name);
	}
}

const bgSrc = join(iconRoot, 'values', 'ic_launcher_background.xml');
if (existsSync(bgSrc)) {
	mkdirSync(join(resDst, 'values'), { recursive: true });
	cpSync(bgSrc, join(resDst, 'values', 'ic_launcher_background.xml'), { force: true });
	console.log('[sync-android-icons] values/ic_launcher_background.xml');
}

const defaultVectors = [
	join(resDst, 'drawable', 'ic_launcher_background.xml'),
	join(resDst, 'drawable-v24', 'ic_launcher_foreground.xml'),
];
for (const path of defaultVectors) {
	if (existsSync(path)) {
		rmSync(path);
		console.log('[sync-android-icons] removed default', path.replace(resDst + '\\', '').replace(resDst + '/', ''));
	}
}

console.log('[sync-android-icons] done');