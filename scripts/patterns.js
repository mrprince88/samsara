/**
 * A pattern like /\p{L}+/u says "any letter" of every alphabet there is. React Native's own preset writes all of them out
 * at each place, and the compiler does so once more, up to 60 KB for a single pattern. The phone knows them anyway. So
 * these patterns stay as they're written, and each is made when it's first needed, and then kept.
 */
module.exports = ({ types: t }) => ({
  visitor: {
    // Before the preset gets to see them.
    Program(program) {
      program.traverse({
        RegExpLiteral(path) {
          const { pattern, flags } = path.node;
          if (!/\\p\{/i.test(pattern)) return;
          const make = t.newExpression(t.identifier('RegExp'), [t.stringLiteral(pattern), t.stringLiteral(flags)]);
          // One that's made only once anyway.
          if (!path.getFunctionParent()) return void path.replaceWith(make);
          const kept = program.scope.generateUidIdentifier('pattern');
          program.scope.push({ id: kept, kind: 'let' });
          const first = t.logicalExpression(
            '||',
            t.cloneNode(kept),
            t.assignmentExpression('=', t.cloneNode(kept), make),
          );
          // A pattern that goes on from match to match has to begin at the beginning, as a new one would.
          const fresh = t.assignmentExpression(
            '=',
            t.memberExpression(t.cloneNode(kept), t.identifier('lastIndex')),
            t.numericLiteral(0),
          );
          path.replaceWith(/[gy]/.test(flags) ? t.sequenceExpression([first, fresh, t.cloneNode(kept)]) : first);
        },
      });
    },
  },
});
