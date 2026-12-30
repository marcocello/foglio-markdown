// Exercise the release steps offline. Ruby's standard library reads the workflow YAML.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

const workflow = file => JSON.parse(execFileSync('ruby', [
  '-ryaml', '-rjson', '-e', 'puts JSON.generate(YAML.safe_load(File.read(ARGV[0])))',
  '.github/workflows/' + file + '.yml',
]));
const build = workflow('build');
const release = workflow('release');
const tagPattern = 'v[0-9]+.[0-9]+.[0-9]+';
assert.deepEqual(build.on.push.branches, ['**']);
assert.deepEqual(build.on.push['tags-ignore'], [tagPattern]);
assert('pull_request' in build.on && 'workflow_call' in build.on);
assert.deepEqual(build.permissions, {contents:'read'});
assert.deepEqual(release.on, {push:{tags:[tagPattern]}});
assert.equal(release.jobs.build.uses, './.github/workflows/build.yml');
const steps = build.jobs.build.steps;
assert(steps.some(s=>s.run === 'npm ci'));
assert(steps.some(s=>s.run === 'npm run release'));
const files = ['foglio.vsix','foglio-source.zip'];
const upload = steps.find(s=>s.uses?.startsWith('actions/upload-artifact@'));
assert.deepEqual(upload.with.path.trim().split('\n'),files.map(f=>'dist/'+f));
assert.equal(upload.with.name,'${{ steps.package.outputs.artifact }}');
for (const key of ['artifact','version','vsix_sha','source_sha']) {
  assert.equal(build.on.workflow_call.outputs[key].value,'${{ jobs.build.outputs.'+key+' }}');
  assert.equal(build.jobs.build.outputs[key],'${{ steps.package.outputs.'+key+' }}');
}
const {github, marketplace} = release.jobs;
assert.equal(github.needs,'build');
assert.deepEqual(github.permissions,{contents:'write'});
assert.deepEqual(marketplace.needs,['build','github']);
assert.deepEqual(marketplace.permissions,{contents:'read','id-token':'write'});
assert.equal(marketplace.environment,'marketplace');
for (const job of [github,marketplace]) {
  const download=job.steps.find(s=>s.uses?.startsWith('actions/download-artifact@'));
  assert.equal(download.with.name,'${{ needs.build.outputs.artifact }}');
  assert.equal(download.with.path,'dist');
  assert.equal(job.steps.at(-1).env.VSIX_SHA,'${{ needs.build.outputs.vsix_sha }}');
}
const dir=mkdtempSync(join(tmpdir(),'foglio-ci-'));
const version=JSON.parse(readFileSync('package.json')).version;
const tag='v'+version;
const args=join(dir,'args');
function run(script,env,ok=true) {
  const result=spawnSync('bash',['-eo','pipefail','-c',script],{
    cwd:dir,encoding:'utf8',env:{PATH:dir+':'+process.env.PATH, ...env},
  });
  assert.equal(result.status===0,ok,result.stderr || script);
}
try {
  mkdirSync(join(dir,'dist'));
  for(const file of files) copyFileSync('dist/'+file,join(dir,'dist',file));
  mkdirSync(join(dir,'node_modules/.bin'),{recursive:true});
  for(const file of ['gh','node_modules/.bin/vsce']) {
    writeFileSync(join(dir,file),'#!/bin/bash\nprintf "%s\\n" "$@" >args\nexit "${FAIL:-0}"\n',{mode:0o755});
  }
  copyFileSync('package.json',join(dir,'package.json'));
  run(steps.find(s=>s.id==='package').run,{GITHUB_OUTPUT:'outputs',GITHUB_SHA:'abc',GITHUB_RUN_ATTEMPT:'2'});
  const outputs=Object.fromEntries(readFileSync(join(dir,'outputs'),'utf8').trim().split('\n').map(l=>l.split('=')));
  const digest=file=>createHash('sha256').update(readFileSync('dist/'+file)).digest('hex');
  assert.deepEqual(outputs,{version,artifact:'foglio-'+version+'-abc-2',
    vsix_sha:digest(files[0]),source_sha:digest(files[1])});
  const env={GITHUB_REF_NAME:tag,VERSION:outputs.version,VSIX_SHA:outputs.vsix_sha,SOURCE_SHA:outputs.source_sha};
  const create=github.steps.at(-1).run;
  const publish=marketplace.steps.at(-1).run;
  for(const invalid of ['v0.0.0',tag+'-beta','main']) run(create,{...env,GITHUB_REF_NAME:invalid},false);
  run(create,{...env,SOURCE_SHA:'0'.repeat(64)},false);
  run(create,{...env,VSIX_SHA:'0'.repeat(64)},false);
  run(publish,{...env,VSIX_SHA:'0'.repeat(64)},false);
  assert.throws(()=>readFileSync(args),{code:'ENOENT'});
  run(create,env);
  assert.deepEqual(readFileSync(args,'utf8').trim().split('\n'),
    ['release','create',tag,'--verify-tag','--generate-notes','dist/foglio.vsix','dist/foglio-source.zip']);
  run(publish,{...env,FAIL:'1'},false);
  run(publish,env);
  assert.deepEqual(readFileSync(args,'utf8').trim().split('\n'),
    ['publish','--oidc','--packagePath','dist/foglio.vsix']);
  console.log('Verified build triggers, release guards, artifact checks and offline publishing commands.');
} finally {
  rmSync(dir,{recursive:true,force:true});
}
