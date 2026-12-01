// Learn more https://docs.expo.dev/guides/customizing-metro
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// expo-sqlite 웹: wa-sqlite.wasm 을 에셋으로 번들
config.resolver.assetExts.push('wasm');

// expo-sqlite 웹은 SharedArrayBuffer가 필요 → 개발 서버에 교차 출처 격리 헤더
config.server.enhanceMiddleware = (middleware) => (req, res, next) => {
  res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  return middleware(req, res, next);
};

module.exports = config;
