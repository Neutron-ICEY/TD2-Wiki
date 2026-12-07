// Parse all Markdown in one process so reference definitions and nested links use GFM syntax.
const fs = require('node:fs');

async function main() {
  const { marked } = await import('marked');
  const documents = JSON.parse(fs.readFileSync(0, 'utf8'));
  process.stdout.write(JSON.stringify(documents.map(source => marked.parse(source))));
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
