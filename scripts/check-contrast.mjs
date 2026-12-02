import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../src/index.css", import.meta.url), "utf8");

function tokens(selector) {
  const block = css.match(new RegExp(selector + "\\s*\\{([^}]+)\\}"));
  if (!block) throw new Error(`Tema ausente: ${selector}`);
  return Object.fromEntries(Array.from(block[1].matchAll(/--([\w-]+):\s*([^;]+);/g), match => match.slice(1, 3)));
}

function luminance(hsl) {
  const match = /^(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)%\s+(\d+(?:\.\d+)?)%$/.exec(hsl);
  if (!match) throw new Error(`HSL inválido: ${hsl}`);
  const [, hue, saturation, lightness] = match.map(Number);
  const light = lightness / 100;
  const amplitude = saturation / 100 * Math.min(light, 1 - light);
  function linearChannel(offset) {
    const k = (offset + hue / 30) % 12;
    const srgb = light - amplitude * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  }
  return 0.2126 * linearChannel(0) + 0.7152 * linearChannel(8) + 0.0722 * linearChannel(4);
}

const lightTheme = tokens(":root");
console.log("Tema    | Token            | Superfície   | Razão  | Mínimo | Resultado");
for (const [name, theme] of [["claro", lightTheme], ["escuro", { ...lightTheme, ...tokens("\\.dark") }]]) {
  const stops = Array.from(theme["gradient-earth"].matchAll(/hsl\(([^)]+)\)/g), match => match[1]);
  if (stops.length !== 2) throw new Error("Esperadas duas cores no gradiente do rodapé.");
  const surfaces = { background: theme.background, card: theme.card, "rodapé 0%": stops[0], "rodapé 100%": stops[1] };
  for (const [token, minimum] of [["primary-text", 4.5], ["muted-foreground", 4.5], ["ring", 3]]) {
    for (const [surface, color] of Object.entries(surfaces)) {
      const a = luminance(theme[token]);
      const b = luminance(color);
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      const passed = ratio >= minimum;
      console.log([name.padEnd(7), token.padEnd(16), surface.padEnd(12), ratio.toFixed(2).padStart(6), minimum.toFixed(1).padStart(6), passed ? "OK" : "FALHA"].join(" | "));
      if (!passed) process.exitCode = 1;
    }
  }
}
