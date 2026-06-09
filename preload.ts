const version =
  process.env.SANTICODE_LOCAL_VERSION ??
  '0.0.1';
const packageUrl =
  process.env.SANTICODE_LOCAL_PACKAGE_URL ??
  'santicode';
const buildTime =
  process.env.SANTICODE_LOCAL_BUILD_TIME ??
  new Date().toISOString();

process.env.CLAUDE_CODE_LOCAL_SKIP_REMOTE_PREFETCH ??= '1';

Object.assign(globalThis, {
  MACRO: {
    VERSION: version,
    PACKAGE_URL: packageUrl,
    NATIVE_PACKAGE_URL: packageUrl,
    BUILD_TIME: buildTime,
    FEEDBACK_CHANNEL: 'local',
    VERSION_CHANGELOG: '',
    ISSUES_EXPLAINER: '',
  },
});
// Switch to the current workspace
if (process.env.CALLER_DIR) {
  process.chdir(process.env.CALLER_DIR);
}
