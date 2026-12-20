#!/usr/bin/env node
import { main } from '../src/cli.js';
main(process.argv.slice(2)).catch(err => {
  console.error(err.friendly ? err.message : `Something went wrong: ${err.message}`);
  if (process.env.RAWFILL_DEBUG) console.error(err);
  process.exit(1);
});
