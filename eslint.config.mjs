import firebaseRulesPlugin from "@firebase/eslint-plugin-security-rules";

export default [
  {
    ignores: ["dist/**/*", ".next/**/*", "node_modules/**/*", "backend/**/*"],
  },
  firebaseRulesPlugin.configs["flat/recommended"],
];
