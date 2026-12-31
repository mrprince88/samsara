/**
 * Writes src/data/pageScripts.json: what the app runs inside an article's website, as text. Run it with "npm run page" after
 * changing page.js or updating Readability.
 */
const fs = require('fs');
const path = require('path');
const { minify } = require('terser');

const read = file => fs.readFileSync(file, 'utf8');

async function build() {
  const options = { compress: { passes: 2 }, format: { comments: /copyright|licen[sc]e/i, ascii_only: true } };
  const reader = await minify(
    // It ends by exporting itself for Node, which a page doesn't have.
    `${read(require.resolve('@mozilla/readability/Readability.js'))}\nwindow.Readability = Readability;`,
    options,
  );
  const page = await minify(read(path.join(__dirname, 'page.js')), options);
  // Both are followed by "true": what a script ends with is sent back to the app, and that has to be something simple.
  return { page: `${page.code};true;`, reader: `(function(){${reader.code}})();true;` };
}

module.exports = { build };

if (require.main === module) {
  build().then(scripts => {
    fs.writeFileSync(path.join(__dirname, '../../src/data/pageScripts.json'), `${JSON.stringify(scripts)}\n`);
    console.log(`page ${scripts.page.length}, reader ${scripts.reader.length}`);
  });
}
