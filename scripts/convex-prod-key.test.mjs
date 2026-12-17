// The .env.local guard must read the file exactly as the Convex CLI does
// (dotenv), or a production CONVEX_DEPLOY_KEY could slip past it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse } from 'dotenv';
import { parseDotenv } from './lib/convex-prod-key.mjs';

const SAMPLES = [
  'CONVEX_DEPLOY_KEY=prod:a|b\n',
  'export CONVEX_DEPLOY_KEY=prod:a|b\n',
  'CONVEX_DEPLOY_KEY=dev:a|b\nCONVEX_DEPLOY_KEY="prod:a|b"\n',
  'CONVEX_DEPLOY_KEY=prod:a|b\nNOTE="example\nCONVEX_DEPLOY_KEY=dev:a|b\n"\n',
  "A='single' # comment\nB=`tick`\nC=unquoted # trailing\nD=\"x\\ny\"\r\nE: colon\n",
  '  # only a comment\n\nEMPTY=\nSPACED = value  \n',
];

test('parseDotenv matches dotenv.parse', () => {
  for (const src of SAMPLES) assert.deepEqual(parseDotenv(src), parse(src), JSON.stringify(src));
});

test('a dev key inside a multiline quoted value is not an assignment', () => {
  const env = parseDotenv(SAMPLES[3]);
  assert.equal(env.CONVEX_DEPLOY_KEY, 'prod:a|b');
});
