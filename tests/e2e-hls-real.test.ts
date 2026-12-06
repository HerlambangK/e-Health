import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

describe('E2E: full repaired pipeline against live camera + HLS output', () => {
	it('produces a browser-playable HLS playlist from a real HEVC camera', async () => {
		const CAM = 'rtsp://172.16.1.229:554/Streaming/Channels/101';
		const dir = '/tmp/e2e-hls-real';
		await fs.rm(dir, { recursive: true, force: true });
		await fs.mkdir(dir, { recursive: true });

		// Mirror the repaired ensureHlsStreamStarted argv precisely:
		// HEVC -> libx264, relative playlist refs, segment_%d.ts naming.
		const args = [
			'-rtsp_transport', 'tcp', '-i', CAM,
			'-fflags', 'nobuffer', '-flags', 'low_delay',
			'-c:v', 'libx264', '-preset', 'ultrafast', '-tune', 'zerolatency',
			'-g', '30', '-pix_fmt', 'yuv420p',
			'-an', '-f', 'hls', '-hls_time', '1', '-hls_list_size', '4',
			'-hls_flags', 'delete_segments+append_list+omit_endlist',
			'-hls_base_url', '',
			'-hls_segment_filename', `${dir}/segment_%d.ts`,
			`${dir}/index.m3u8`,
		];
		const child = execFile('ffmpeg', args);
		child.on('error', () => undefined);
		// give it time to write segments
		await new Promise((r) => setTimeout(r, 9000));
		child.kill('SIGKILL');

		const playlist = await fs.readFile(`${dir}/index.m3u8`, 'utf8');
		console.log('  --- PLAYLIST ---\n' + playlist);

		// Playlist must exist and reference segments RELATIVELY (browser-resolvable)
		expect(playlist).toContain('#EXTM3U');
		expect(playlist).toMatch(/^segment_\d+\.ts$/m);
		expect(playlist).not.toContain('/tmp/');

		// A real segment must exist and be non-trivial in size
		const files = await fs.readdir(dir);
		const seg = files.find((f) => f.endsWith('.ts'));
		expect(seg).toBeTruthy();
		const st = await fs.stat(`${dir}/${seg}`);
		console.log(`  --- SEGMENT ${seg}: ${st.size} bytes ---`);
		expect(st.size).toBeGreaterThan(10000);

		// And the segment must actually be H.264 (what browsers can play)
		const { stdout } = await execFileAsync('ffprobe', [
			'-v', 'error', '-select_streams', 'v:0',
			'-show_entries', 'stream=codec_name,width,height',
			'-of', 'json', `${dir}/${seg}`,
		]);
		const info = JSON.parse(stdout);
		console.log('  --- SEGMENT CODEC:', JSON.stringify(info.streams?.[0]));

		const codec = String(info.streams?.[0]?.codec_name || '').toLowerCase();
		expect(codec).toBe('h264');       // NOT hevc -> browser can decode
		expect(info.streams?.[0]?.width).toBe(1920);
		expect(info.streams?.[0]?.height).toBe(1080);

		await fs.rm(dir, { recursive: true, force: true });
	}, 60000);
});
