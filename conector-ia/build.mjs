// Gera release/artrock-tarefas-<versão>.mcpb (o instalador do conector).

import { build } from 'esbuild';
import { packExtension } from '@anthropic-ai/mcpb';
import { cpSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui   = dirname(fileURLToPath(import.meta.url));
const raiz   = join(aqui, '..');
const pasta  = join(aqui, 'dist');
const { version } = JSON.parse(readFileSync(join(aqui, 'manifest.json'), 'utf8'));
const saida  = join(raiz, 'release', `artrock-tarefas-${version}.mcpb`);

rmSync(pasta, { recursive: true, force: true });
mkdirSync(join(raiz, 'release'), { recursive: true });

await build({
  entryPoints: [join(aqui, 'src', 'index.js')],
  outfile: join(pasta, 'server', 'index.cjs'),
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  minify: true,
  legalComments: 'none',
});
cpSync(join(aqui, 'manifest.json'), join(pasta, 'manifest.json'));
cpSync(join(raiz, 'build', 'icon.png'), join(pasta, 'icon.png'));

if (!await packExtension({ extensionPath: pasta, outputPath: saida })) process.exit(1);
