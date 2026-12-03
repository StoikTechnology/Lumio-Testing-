/**
 * Design token guard (AGENTS.md, Design system). Colours, font sizes and z-index come from
 * src/styles/variables.css. To allow a real exception, add a comment on the line before:
 *   /* stylelint-disable-next-line color-no-hex -- brand colour of a third party logo *\/
 */
export default {
  reportNeedlessDisables: true,
  rules: {
    'color-no-hex': true,
    'color-no-invalid-hex': true,
    'declaration-property-value-allowed-list': {
      'font-size': ['/^var\\(--fs-(11|12|13|14|16|18|24|28|32)\\)$/', 'inherit', '100%'],
      'z-index': ['/^var\\(--z-[a-z0-9-]+\\)$/', 'auto', '0'],
    },
    'declaration-property-value-disallowed-list': {
      // font shorthand must use the scale too
      font: ['/\\b\\d+(\\.\\d+)?px\\b/'],
    },
    'declaration-no-important': [true, { severity: 'warning' }],
    'block-no-empty': true,
    'declaration-block-no-duplicate-properties': [true, { ignore: ['consecutive-duplicates-with-different-values'] }],
  },
  overrides: [
    // Tokens live here; literal colours are the point of this file.
    { files: ['src/styles/variables.css'], rules: { 'color-no-hex': null } },
    // Staff console (internal tool): tokens for colour and z-index, !important tolerated in its dense tables.
    { files: ['src/components/console/**/*.css'], rules: { 'declaration-no-important': null } },
  ],
  ignoreFiles: ['dist/**', 'dist-app/**', 'node_modules/**'],
};
