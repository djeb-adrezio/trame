/**
 * Metro dans le monorepo pnpm (node-linker=hoisted) :
 * - Expo détecte automatiquement la racine du dépôt (watchFolders, nodeModulesPaths) ;
 * - les paquets @trame/* sont lus depuis leurs sources TypeScript ;
 * - `expo-web-browser` (dépendance optionnelle du client Better Auth, utile
 *   seulement pour la connexion Google/Microsoft) est remplacé par un module
 *   de repli tant qu'il n'est pas installé.
 */
const { getDefaultConfig } = require("expo/metro-config");
const path = require("node:path");

const projectRoot = __dirname;
const config = getDefaultConfig(projectRoot);

const shims = {
  "expo-web-browser": path.resolve(projectRoot, "lib/shims/expo-web-browser.ts"),
};

function installed(name) {
  try {
    require.resolve(`${name}/package.json`, { paths: [projectRoot] });
    return true;
  } catch {
    return false;
  }
}

const upstream = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (shims[moduleName] && !installed(moduleName)) {
    return { type: "sourceFile", filePath: shims[moduleName] };
  }
  return upstream ? upstream(context, moduleName, platform) : context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
