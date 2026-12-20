import os from 'node:os';
import path from 'node:path';
import { mkdirSync, statfsSync } from 'node:fs';
import { Oops } from './ui.js';

export const HOME = process.env.RAWFILL_HOME || path.join(os.homedir(), '.rawfill');

export function machine() {
  const memory = os.totalmem();
  mkdirSync(HOME, { recursive: true });
  const fs = statfsSync(HOME);
  return { chip: os.cpus()[0]?.model || 'Unknown chip', memory, budget: budget(memory), disk: Number(fs.bavail) * Number(fs.bsize) };
}

// The share of memory macOS hands to the GPU by default: about two thirds, three quarters on Macs with more than 36 GB.
export const budget = memory => memory * (memory > 36 * 2 ** 30 ? 0.75 : 0.67);

// The whole file is loaded, and the conversation needs room on top of it.
const ROOM = 1.5e9;
export function fit(bytes, limit) {
  const need = bytes + ROOM;
  return need <= limit * 0.85 ? 'good' : need <= limit ? 'tight' : 'big';
}

// Local models run on llama.cpp's Apple silicon build. Hosted models (--cloud) work anywhere.
export const local = () => process.platform === 'darwin' && process.arch === 'arm64';
export function supported() {
  if (!local()) throw new Oops('Local models need a Mac with Apple silicon. Hosted models work here: rawfill run <model id> --cloud');
}
