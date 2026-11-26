import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { MediaRejectedError, probe, processAudio, processVideo, run, videoArgs } from './video';

const hasFfmpeg = (() => {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();
const dir = mkdtempSync(path.join(tmpdir(), 'snap5-test-'));

function makeVideo(seconds: number, name: string) {
  const out = path.join(dir, name);
  execFileSync('ffmpeg', [
    '-hide_banner',
    '-loglevel',
    'error',
    '-f',
    'lavfi',
    '-i',
    `testsrc=size=640x360:rate=15:duration=${seconds}`,
    '-f',
    'lavfi',
    '-i',
    `sine=frequency=440:duration=${seconds}`,
    '-metadata',
    'location=+24.5854+073.7125/',
    '-metadata',
    'title=Secret',
    '-c:v',
    'libx264',
    '-preset',
    'ultrafast',
    '-c:a',
    'aac',
    '-shortest',
    '-y',
    out,
  ]);
  return readFileSync(out);
}

describe('ffmpeg hardening', () => {
  it('always restricts input protocols and drops metadata', () => {
    const a = videoArgs('/tmp/in', '/tmp/out.mp4', 1920);
    expect(a.slice(a.indexOf('-protocol_whitelist'), a.indexOf('-protocol_whitelist') + 2)).toEqual(
      ['-protocol_whitelist', 'file'],
    );
    expect(a).toEqual(expect.arrayContaining(['-map_metadata', '-1', '-an']));
  });
  it.skipIf(!hasFfmpeg)('refuses network inputs (no SSRF via crafted playlists)', async () => {
    const m3u8 = path.join(dir, 'evil.m3u8');
    writeFileSync(
      m3u8,
      '#EXTM3U\n#EXTINF:1,\nhttp://169.254.169.254/latest/meta-data/\n#EXT-X-ENDLIST\n',
    );
    await expect(probe(m3u8)).rejects.toThrow();
  });
  it('kills processes that overrun their time limit', async () => {
    await expect(run('sleep', ['5'], 200)).rejects.toThrow(/exited/);
  });
});

describe.skipIf(!hasFfmpeg)('processVideo', () => {
  it('produces muted 1080/720 MP4s with no metadata, plus a poster', async () => {
    const out = await processVideo(makeVideo(3, 'ok.mp4'));
    expect(out.duration).toBe(3);
    const hd = path.join(dir, 'hd-check.mp4');
    writeFileSync(hd, out.hd);
    const info = await probe(hd);
    expect(info.hasAudio).toBe(false);
    const tags = execFileSync('ffprobe', [
      '-loglevel',
      'error',
      '-show_entries',
      'format_tags',
      '-of',
      'json',
      hd,
    ]).toString();
    expect(tags).not.toMatch(/location|Secret/);
    expect(out.sd.length).toBeGreaterThan(0);
    expect(out.posterJpeg.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
  });
  it('rejects videos longer than 60 seconds', async () => {
    await expect(processVideo(makeVideo(62, 'long.mp4'))).rejects.toBeInstanceOf(
      MediaRejectedError,
    );
  });
  it('rejects audio-only files posing as video', async () => {
    const mp3 = path.join(dir, 'a.m4a');
    execFileSync('ffmpeg', [
      '-loglevel',
      'error',
      '-f',
      'lavfi',
      '-i',
      'sine=duration=2',
      '-c:a',
      'aac',
      '-y',
      mp3,
    ]);
    await expect(processVideo(readFileSync(mp3))).rejects.toBeInstanceOf(MediaRejectedError);
  });
  it('music becomes metadata-free AAC', async () => {
    const src = path.join(dir, 'song.m4a');
    execFileSync('ffmpeg', [
      '-loglevel',
      'error',
      '-f',
      'lavfi',
      '-i',
      'sine=duration=3',
      '-metadata',
      'artist=Someone',
      '-c:a',
      'aac',
      '-y',
      src,
    ]);
    const out = await processAudio(readFileSync(src));
    expect(out.duration).toBe(3);
    const f = path.join(dir, 'song-out.m4a');
    writeFileSync(f, out.m4a);
    expect(
      execFileSync('ffprobe', [
        '-loglevel',
        'error',
        '-show_entries',
        'format_tags',
        '-of',
        'json',
        f,
      ]).toString(),
    ).not.toMatch(/Someone/);
  });
});
