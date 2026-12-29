const SOURCE = "https://github.com/landautzou/CubeMetrics";

const WORKS: { name: string; url: string; licence: string; what: string }[] = [
  {
    name: "csTimer",
    url: "https://github.com/cs0x7f/cstimer",
    licence: "GPL-3.0",
    what: "The model for the timer, its settings and its statistics, and an icon from its icon font.",
  },
  {
    name: "DSEG",
    url: "https://github.com/keshikan/DSEG",
    licence: "SIL Open Font License 1.1",
    what: "The timer's digits, by keshikan, narrowed for CubeMetrics.",
  },
  {
    name: "Schibsted Grotesk",
    url: "https://github.com/schibsted/schibsted-grotesk",
    licence: "SIL Open Font License 1.1",
    what: "The font of all other text, unless you choose another.",
  },
  {
    name: "Atkinson Hyperlegible",
    url: "https://github.com/googlefonts/atkinson-hyperlegible",
    licence: "SIL Open Font License 1.1",
    what: "A text font to choose, by the Braille Institute.",
  },
  {
    name: "Zilla Slab",
    url: "https://github.com/mozilla/zilla-slab",
    licence: "SIL Open Font License 1.1",
    what: "A text font to choose, by Mozilla.",
  },
  {
    name: "Overpass Mono",
    url: "https://github.com/RedHatOfficial/Overpass",
    licence: "SIL Open Font License 1.1",
    what: "A text font to choose, by the Overpass Project.",
  },
  {
    name: "IcoMoon Free",
    url: "https://github.com/Keyamoon/IcoMoon-Free",
    licence: "CC BY 4.0",
    what: "The camera and film icons on the camera picture, by Keyamoon.",
  },
  {
    name: "cubing.js",
    url: "https://github.com/cubing/cubing.js",
    licence: "MPL-2.0",
    what: "The scrambles and the 3D cube.",
  },
  {
    name: "cubevision",
    url: "https://github.com/10FX/cubevision",
    licence: "Apache-2.0",
    what: "The models that find and read the cube. The reader was trained further for CubeMetrics.",
  },
  {
    name: "ONNX Runtime",
    url: "https://github.com/microsoft/onnxruntime",
    licence: "MIT",
    what: "Runs those models in the browser.",
  },
  {
    name: "J Perm",
    url: "https://jperm.net/algs",
    licence: "Moves only",
    what: "The OLL and PLL moves the trainer shows, and the pages it links to for learning them and F2L.",
  },
  {
    name: "SpeedCubeDB",
    url: "https://speedcubedb.com",
    licence: "Moves only",
    what: "The F2L moves the trainer shows.",
  },
  {
    name: "Liquid Glass JS",
    url: "https://github.com/dashersw/liquid-glass-js",
    licence: "MIT",
    what: "The model for the Glass style, by Armagan Amcalar.",
  },
  {
    name: "Island photo",
    url: "https://commons.wikimedia.org/wiki/File:Lake_island_in_the_autumn_(Unsplash).jpg",
    licence: "CC0",
    what: "One of the background pictures, from Wikimedia Commons.",
  },
  {
    name: "Sunset photo",
    url: "https://commons.wikimedia.org/wiki/File:Beautiful_mountain_reflection_(Unsplash).jpg",
    licence: "CC0",
    what: "One of the background pictures, from Wikimedia Commons.",
  },
  {
    name: "Misty lake photo",
    url: "https://commons.wikimedia.org/wiki/File:Snowy_mountain_reflection_(Unsplash).jpg",
    licence: "CC0",
    what: "One of the background pictures, from Wikimedia Commons.",
  },
  { name: "React", url: "https://github.com/facebook/react", licence: "MIT", what: "Draws the page." },
];

const Out = ({ to, children }: { to: string; children: string }) => (
  <a className="cm-link" href={to} target="_blank" rel="noreferrer">
    {children}
  </a>
);

export function Credits({ onClose }: { onClose: () => void }) {
  return (
    <div className="cm-dialog cm-dialog-credits" role="dialog" aria-modal="true" aria-label="Credits">
      <div className="cm-title">Credits</div>
      <p>
        CubeMetrics is free software under the GPL-3.0 licence. You can read, change and share its{" "}
        <Out to={SOURCE}>source code</Out>. It is built with the work of others:
      </p>
      <table className="cm-opttable">
        <tbody>
          {WORKS.map(({ name, url, licence, what }, i) => (
            <tr key={name} className={i % 2 ? "" : "cm-shade"}>
              <td>
                <Out to={url}>{name}</Out>
              </td>
              <td>{what}</td>
              <td>{licence}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="cm-buttons">
        <input type="button" value="OK" onClick={onClose} />
      </div>
    </div>
  );
}
