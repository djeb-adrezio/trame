/** Babel : le préréglage Expo configure expo-router et Reanimated (worklets). */
module.exports = function (api) {
  api.cache(true);
  return { presets: ["babel-preset-expo"] };
};
