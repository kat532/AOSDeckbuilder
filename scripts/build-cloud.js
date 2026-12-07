#!/usr/bin/env node
'use strict';
// Inline the AOS cloud sign-in / storage module (scripts/cloud-ui.js) and the pinned official Supabase client
// (vendor/supabase-js-2.120.0.umd.js, MIT) into index.html, between their markers. Same pattern as the catalog build.
//   node scripts/build-cloud.js          write index.html
//   node scripts/build-cloud.js --check  fail if index.html is not up to date (used by the tests)
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const HTML = path.join(ROOT, 'index.html');
const VENDOR = path.join(ROOT, 'vendor', 'supabase-js-2.120.0.umd.js');
const VENDOR_SHA256 = '41d8bb734a812c41b876a55beb410fe817b5f3910effa2c0cae5199efdd1e474';
const UI = path.join(ROOT, 'scripts', 'cloud-ui.js');

const vendor = fs.readFileSync(VENDOR, 'utf8');
const sha = crypto.createHash('sha256').update(vendor).digest('hex');
if (sha !== VENDOR_SHA256) { console.error(`vendor/supabase-js changed: sha256 ${sha} (expected ${VENDOR_SHA256})`); process.exit(1); }
if (/<\/script/i.test(vendor)) { console.error('vendor file contains </script>'); process.exit(1); }
const ui = fs.readFileSync(UI, 'utf8');
if (/<\/script/i.test(ui)) { console.error('cloud-ui.js contains </script>'); process.exit(1); }

const V0 = '<!-- supabase-js:begin -->', V1 = '<!-- supabase-js:end -->';
const U0 = '/* aos-cloud-ui:begin */', U1 = '/* aos-cloud-ui:end */';
const vendorBlock = `${V0}\n<script>/*! @supabase/supabase-js 2.120.0 | MIT License | https://github.com/supabase/supabase-js | sha256 ${VENDOR_SHA256} */\n${vendor}\n</script>\n${V1}`;
const uiBlock = `${U0}\n${ui}\n${U1}`;

const html = fs.readFileSync(HTML, 'utf8');
const swap = (src, a, b, block) => {
  const i = src.indexOf(a), j = src.indexOf(b);
  if (i < 0 || j < i) throw Error(`markers ${a} … ${b} not found in index.html`);
  return src.slice(0, i) + block + src.slice(j + b.length);
};
const out = swap(swap(html, V0, V1, vendorBlock), U0, U1, uiBlock);
if (process.argv.includes('--check')) {
  if (out !== html) { console.error('index.html is out of date: run node scripts/build-cloud.js'); process.exit(1); }
  console.log('index.html cloud blocks are up to date');
} else { fs.writeFileSync(HTML, out); console.log('index.html cloud blocks written'); }
