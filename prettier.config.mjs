/** @type {import("prettier").Config} */
const prettierConfig = {
  plugins: ["prettier-plugin-organize-imports", "prettier-plugin-tailwindcss"],
  tailwindStylesheet: "./src/app/globals.css",
  printWidth: 100,
  semi: true,
  singleQuote: false,
  trailingComma: "all",
};

export default prettierConfig;
