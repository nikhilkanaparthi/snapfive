import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

/**
 * FFmpeg/ffprobe are a large attack surface for crafted media. Every call:
 *  - reads only a local temp file (-protocol_whitelist file): no http/hls/concat
 *    fetches, so a crafted playlist cannot make us request internal URLs
 *  - drops all metadata (-map_metadata -1, chapters, data/subtitle streams)
 *  - runs with a hard timeout and is killed on overrun
 * (CLAUDE.md security rule #8.)
 */
const SAFE_PROBE = ['-hide_banner', '-loglevel', 'error', '-protocol_whitelist', 'file'];
const SAFE_INPUT = ['-nostdin', ...SAFE_PROBE];
export const MAX_VIDEO_SECONDS = 60;
export const MAX_AUDIO_SECONDS = 600;

export class MediaRejectedError extends Error {}

export function run(bin: string, args: string[], timeoutMs: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const p = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    const timer = setTimeout(() => p.kill('SIGKILL'), timeoutMs);
    p.on('error', reject);
    p.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(out);
      else reject(new Error(`${bin} exited ${code}: ${err.slice(0, 500)}`));
    });
  });
}

export interface Probe {
  duration: number;
  hasVideo: boolean;
  hasAudio: boolean;
  width?: number;
  height?: number;
}

export async function probe(file: string): Promise<Probe> {
  const out = await run(
    'ffprobe',
    [...SAFE_PROBE, '-print_format', 'json', '-show_format', '-show_streams', file],
    30_000,
  );
  const j = JSON.parse(out) as {
    format?: { duration?: string };
    streams?: { codec_type: string; width?: number; height?: number }[];
  };
  const v = j.streams?.find((s) => s.codec_type === 'video');
  return {
    duration: Number(j.format?.duration ?? 0),
    hasVideo: Boolean(v),
    hasAudio: Boolean(j.streams?.some((s) => s.codec_type === 'audio')),
    width: v?.width,
    height: v?.height,
  };
}

/** Args for a muted H.264 rendition that fits inside a `box`×`box` square. */
export function videoArgs(input: string, output: string, box: 1920 | 1280): string[] {
  return [
    ...SAFE_INPUT,
    '-i',
    input,
    '-map',
    '0:v:0',
    '-an',
    '-sn',
    '-dn',
    '-map_metadata',
    '-1',
    '-map_chapters',
    '-1',
    '-t',
    String(MAX_VIDEO_SECONDS),
    '-vf',
    `scale=${box}:${box}:force_original_aspect_ratio=decrease:force_divisible_by=2`,
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '23',
    '-maxrate',
    box === 1920 ? '5M' : '2500k',
    '-bufsize',
    box === 1920 ? '10M' : '5M',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    '-y',
    output,
  ];
}

export interface ProcessedVideo {
  hd: Buffer; // 1080p
  sd: Buffer; // 720p
  posterJpeg: Buffer;
  duration: number;
  width: number;
  height: number;
}

export async function processVideo(original: Buffer): Promise<ProcessedVideo> {
  const dir = await mkdtemp(path.join(tmpdir(), 'snap5-video-'));
  try {
    const src = path.join(dir, 'in.bin');
    await writeFile(src, original);
    const info = await probe(src);
    if (!info.hasVideo) throw new MediaRejectedError('no video stream');
    if (!(info.duration > 0) || info.duration > MAX_VIDEO_SECONDS + 0.5)
      throw new MediaRejectedError('videos must be 60 seconds or shorter');
    const hd = path.join(dir, 'hd.mp4');
    const sd = path.join(dir, 'sd.mp4');
    const poster = path.join(dir, 'poster.jpg');
    await run('ffmpeg', videoArgs(src, hd, 1920), 240_000);
    await run('ffmpeg', videoArgs(src, sd, 1280), 240_000);
    await run(
      'ffmpeg',
      [
        ...SAFE_INPUT,
        '-i',
        hd,
        '-ss',
        String(Math.min(1, info.duration / 2)),
        '-frames:v',
        '1',
        '-map_metadata',
        '-1',
        '-y',
        poster,
      ],
      30_000,
    );
    const out = await probe(hd);
    return {
      hd: await readFile(hd),
      sd: await readFile(sd),
      posterJpeg: await readFile(poster),
      duration: Math.round(info.duration),
      width: out.width ?? 0,
      height: out.height ?? 0,
    };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function processAudio(original: Buffer): Promise<{ m4a: Buffer; duration: number }> {
  const dir = await mkdtemp(path.join(tmpdir(), 'snap5-audio-'));
  try {
    const src = path.join(dir, 'in.bin');
    await writeFile(src, original);
    const info = await probe(src);
    if (!info.hasAudio) throw new MediaRejectedError('no audio stream');
    if (!(info.duration > 0) || info.duration > MAX_AUDIO_SECONDS + 0.5)
      throw new MediaRejectedError('music must be 10 minutes or shorter');
    const out = path.join(dir, 'out.m4a');
    await run(
      'ffmpeg',
      [
        ...SAFE_INPUT,
        '-i',
        src,
        '-vn',
        '-sn',
        '-dn',
        '-map_metadata',
        '-1',
        '-c:a',
        'aac',
        '-b:a',
        '128k',
        '-t',
        String(MAX_AUDIO_SECONDS),
        '-movflags',
        '+faststart',
        '-y',
        out,
      ],
      180_000,
    );
    if ((await stat(out)).size <= 0) throw new MediaRejectedError('empty audio');
    return { m4a: await readFile(out), duration: Math.round(info.duration) };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
