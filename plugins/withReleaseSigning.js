/**
 * Config plugin: release signing from environment variables, with debug fallback.
 *
 * CI (GitHub Actions) decodes ANDROID_KEYSTORE_BASE64 to a file and exports
 * ANDROID_KEYSTORE_PATH + passwords. When those are absent, the release build
 * is signed with the template's debug keystore so the first build still yields
 * an installable APK.
 *
 * Never edit android/ by hand (CNG): this plugin is re-applied on every prebuild.
 */
const { withAppBuildGradle } = require('expo/config-plugins');

const MARKER = '// @pwal release-signing';

const HEADER = `${MARKER}
def pwalKeystorePath = System.getenv("ANDROID_KEYSTORE_PATH")
def pwalHasReleaseKeystore = pwalKeystorePath != null && !pwalKeystorePath.isEmpty() && new File(pwalKeystorePath).exists()
if (!pwalHasReleaseKeystore) {
    logger.warn("[pwal] ANDROID_KEYSTORE_PATH not set or missing: release APK will be signed with the DEBUG keystore.")
}
`;

const RELEASE_SIGNING_CONFIG = `
        release {
            if (pwalHasReleaseKeystore) {
                storeFile file(pwalKeystorePath)
                storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias System.getenv("ANDROID_KEY_ALIAS")
                keyPassword System.getenv("ANDROID_KEY_PASSWORD")
            }
        }`;

function applySigning(gradle) {
  if (gradle.includes(MARKER)) return gradle;

  if (!/signingConfigs\s*\{/.test(gradle)) {
    throw new Error('[withReleaseSigning] signingConfigs block not found in app/build.gradle');
  }

  let out = gradle.replace(/signingConfigs\s*\{/, (m) => `${m}${RELEASE_SIGNING_CONFIG}`);

  // Inside buildTypes.release, swap the template's debug signing for a conditional one.
  const releaseBlock = /(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?)signingConfig\s+signingConfigs\.debug/;
  if (!releaseBlock.test(out)) {
    throw new Error('[withReleaseSigning] buildTypes.release signingConfig not found in app/build.gradle');
  }
  out = out.replace(
    releaseBlock,
    '$1signingConfig pwalHasReleaseKeystore ? signingConfigs.release : signingConfigs.debug',
  );

  return `${HEADER}\n${out}`;
}

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    if (cfg.modResults.language !== 'groovy') {
      throw new Error('[withReleaseSigning] only Groovy build.gradle is supported');
    }
    cfg.modResults.contents = applySigning(cfg.modResults.contents);
    return cfg;
  });
};
