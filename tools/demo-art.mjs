// Original procedural landscapes. Numeric filenames preserve existing local demo URLs.
import sharp from "sharp";
const worlds = [
  ["1245620", "ORBIT", "10294e", "35b9b0", "f6edab"],
  ["1817070", "EMBER", "32183d", "e9544f", "ffcc78"],
  ["1145360", "VEIL", "231450", "9361e6", "f8afde"],
  ["1085660", "TIDE", "061f48", "268eda", "a7ffff"],
  ["1551360", "DUNE", "532045", "dd7841", "fff3ac"],
  ["413150", "GROVE", "0b3640", "53b383", "edff9c"],
];
for (const [i, [id, title, sky, light, sun]] of worlds.entries()) {
  for (const poster of [true, false]) {
    let seed = i + 23;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const w = poster ? 600 : 1920,
      h = poster ? 900 : 1080,
      x = w * (poster ? 0.5 : 0.7),
      y = h * 0.42,
      r = 110 + 10 * i;
    let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
      <linearGradient id="s" x2="0" y2="1"><stop stop-color="#${sky}"/><stop offset=".58" stop-color="#${light}"/><stop offset=".75" stop-color="#${sun}"/></linearGradient>
      <rect width="100%" height="100%" fill="url(#s)"/>`;
    for (let j = 0; j < 420; j++)
      svg += `<circle cx="${rand() * w}" cy="${rand() * h * 0.6}" r="${rand() * 1.7}" fill="white" opacity="${rand()}"/>`;
    svg += `<circle cx="${x}" cy="${y}" r="${r}" fill="#${sun}"/>`;
    for (let j = 1; j <= 4; j++)
      svg += `<ellipse cx="${x}" cy="${y}" rx="${r * 1.85 + j * 6}" ry="${r * 0.34 + j * 3}" transform="rotate(${i * 12 - 31} ${x} ${y})" fill="none" stroke="white" opacity=".52" stroke-width="${j === 1 ? 4 : 1}"/>`;
    for (let k = 0; k < 8; k++) {
      let points = "0," + h;
      for (let a = 0; a < w + 12; a += 10) {
        const b =
          h * (0.52 + k * 0.061) +
          Math.sin(a / 87 + k * 8) * 40 +
          Math.sin(a / 32 + i + k) * 12 -
          rand() * 14 -
          Math.abs(a - x) * 0.13;
        points += " " + a + "," + b;
      }
      svg += `<polygon points="${points} ${w},${h}" fill="${k < 4 ? "#" + sky : "#06111f"}" opacity="${0.17 + k * 0.097}"/>`;
    }
    if (poster)
      svg += `<g fill="white" font-family="Helvetica" text-anchor="middle"><text x="300" y="102" font-size="18" letter-spacing="7">GAMESCOPE / 0${i + 1}</text><text x="300" y="184" font-weight="bold" font-size="72" letter-spacing="9">${title}</text></g>`;
    await sharp(Buffer.from(svg + "</svg>"))
      .jpeg({ quality: 91 })
      .toFile(
        "apps/web/public/art/" +
          id +
          "-library_" +
          (poster ? "600x900" : "hero") +
          ".jpg",
      );
  }
}
