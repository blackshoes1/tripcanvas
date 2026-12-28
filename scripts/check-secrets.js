'use strict';

const fs = require('node:fs');
const { execFileSync } = require('node:child_process');

// 추적 중인 **글 파일 전부**를 본다(2026-12-28 검토). 전에는 확장자 여덟 개만 읽어 .ts·.swift·.sh·.py·.env.example·.toml에
// 붙여 넣은 비밀이 'Secret scan passed'로 지나갔다 — 서버 설정·iOS 상수·배포 스크립트가 전부 그 밖이었다.
// 글인지는 확장자가 아니라 내용으로 가린다(앞 8KB에 NUL이 있으면 바이너리). 큰 파일(이미지·음성·잠금 파일 제외)은 건너뛴다.
const files = execFileSync('git', ['ls-files'], { encoding: 'utf8' }).trim().split(/\r?\n/).filter(Boolean);
const MAX_BYTES = 5 * 1024 * 1024;

const patterns = [
  ['private key', /-----BEGIN (?:RSA |EC |OPENSSH |ENCRYPTED )?PRIVATE KEY-----\s*[A-Za-z0-9+/=]{20}/],
  ['GitHub token', /\b(?:gh[pousr]_[A-Za-z0-9_]{30,}|github_pat_[A-Za-z0-9_]{40,})\b/],
  ['Supabase secret/service key', /\bsb_secret_[A-Za-z0-9_-]{20,}\b|\bservice_role\s*[:=]\s*['"][A-Za-z0-9._-]{20,}/i],
  ['Slack token', /\bxox[abprs]-[A-Za-z0-9-]{20,}\b/],
  ['Fly token', /\b(?:FlyV1 )?fm[12]_[A-Za-z0-9+/=_-]{40,}/],
  ['Anthropic/OpenAI style key', /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{32,}\b/],
  ['AWS access key', /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/],
  // KEY=값 꼴로 적힌 서버 비밀 — 이름이 *_SECRET·*_PASSWORD·*_PRIVATE_KEY·*_API_KEY·*_TOKEN이고 값이 길고 무작위처럼 생겼을 때만.
  // 자리 표시(<…>·${…}·$VAR·change-me·example·xxx)와 주석 처리된 빈 줄은 값이 아니다.
  ['assigned secret', /^[ \t]*(?:export[ \t]+)?[A-Z][A-Z0-9_]*(?:SECRET|PASSWORD|PRIVATE_KEY|API_KEY|TOKEN)[ \t]*=[ \t]*['"]?(?![<$]|change|example|your|xxx|test|dummy|placeholder)[A-Za-z0-9+/_.-]{32,}['"]?[ \t]*$/im]
];

const failures = [];
let scanned = 0;
for (const file of files) {
  let stat;
  try { stat = fs.statSync(file); } catch (_) { continue; }   // 지워졌지만 아직 인덱스에 있는 파일
  if (!stat.isFile() || stat.size > MAX_BYTES) continue;
  const buffer = fs.readFileSync(file);
  if (buffer.subarray(0, 8192).includes(0)) continue;          // 바이너리
  scanned += 1;
  const value = buffer.toString('utf8');
  for (const [label, pattern] of patterns) if (pattern.test(value)) failures.push(`${file}: possible ${label}`);
}
const browser = fs.readFileSync('app.js', 'utf8');
if (/KAKAO_REST_API_KEY|KAKAO_REST_KEY|Authorization\s*:\s*['"`]KakaoAK/.test(browser)) failures.push('app.js: Kakao REST credential usage must remain server-only');
if (failures.length) { console.error(failures.join('\n')); process.exit(1); }
console.log(`Secret scan passed (${scanned} of ${files.length} tracked files scanned as text).`);
