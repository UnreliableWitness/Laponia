import { readFileSync, writeFileSync } from "node:fs";

const read = (path) => readFileSync(path, "utf8");
const html = read("dist/index.html")
  .replace(
    /<script [^>]*src="(\/assets\/[^"]+.js)"[^>]*><\/script>/,
    (_, path) =>
      '<script type="module">' +
      read("dist" + path).replaceAll("</script", "<\\/script") +
      "</script>",
  )
  .replace(
    /<link [^>]*href="(\/assets\/[^"]+.css)"[^>]*>/,
    (_, path) => "<style>" + read("dist" + path) + "</style>",
  );
writeFileSync("dist/Laponia.html", html);
