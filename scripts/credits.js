import { readFileSync, writeFileSync, existsSync } from 'node:fs'
const read = (path) => readFileSync(path, 'utf8')
const credits = ['CREDITS.md', 'VEHICLES.md', 'WORLD.md'].map(read)
for (const name of [
  'three',
  'lucide',
  '@colyseus/sdk',
  '@colyseus/schema',
  '@fontsource/inter',
  '@fontsource/barlow-condensed',
  '@fontsource/yellowtail',
  '@fontsource/anton',
]) {
  const file = ['LICENSE', 'LICENSE.md', 'LICENSE.txt']
    .map((f) => 'node_modules/' + name + '/' + f)
    .find(existsSync)
  if (file) credits.push(name + '\n' + read(file))
}
writeFileSync('public/credits.txt', credits.join('\n\n'))
