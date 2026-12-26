# Isohyps

[Open the live demo](https://pkrstic.github.io/Isohyps/)

![Isohyps map showing labeled green elevation contours around blue lakes with shaded depth contours](docs/isohyps.png)

Isohyps generates fictional, top-down contour maps in the browser using JavaScript and HTML Canvas. Six layers of seeded gradient noise create the terrain. Marching squares traces lines of equal elevation and depth.

## Getting started

Download and extract the [v1.0 release](https://github.com/pkrstic/Isohyps/releases/tag/v1.0) or clone this repository. Open `index.html` in a modern browser. No dependencies, build step, or server are required.

Select **Generate map** for a new landscape. Drag to pan and scroll to zoom. **Export PNG** saves the current map view without the control panel.

## Controls

| Tab | What you can change |
| --- | --- |
| Terrain | Seed, terrain scale, contour interval, water level, scale bar, elevation labels, water depth, and grid |
| Noise | Strength and feature size for each of six layers, from mountains to fine detail |
| Colors | Atlas, Ink, and Night presets with eight editable colors per palette |
| Scrolling | Continuous motion in eight directions, with independent frame rate and speed controls |

To recreate a landscape, keep the seed and your terrain and noise settings. Set a layer's strength to 0% to see what it contributes. With water depth enabled, hover over water to read the depth in metres.

## License

[MIT](LICENSE)
