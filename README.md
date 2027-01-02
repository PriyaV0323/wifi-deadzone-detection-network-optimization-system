# WiFi Deadzone Detection & Network Optimization System

**[📶 Open the Live WiFi Deadzone Detection Demo](https://priyav0323.github.io/wifi-deadzone-detection-network-optimization-system/)**

A browser-based project for visualizing WiFi signal strength, identifying weak coverage areas and exploring network optimization suggestions.

## Main features
- WiFi signal strength readings (RSSI / dBm)
- Good, fair, weak and dead-zone classification
- Coverage visualization on a floor plan
- Dead-zone detection and router / extender placement suggestions

## Development
This project uses React, TypeScript, Vite and TanStack Start.

```sh
bun install
bun run dev
```

## GitHub Pages deployment
The home page is statically prerendered during the GitHub Actions build. The workflow is in `.github/workflows/pages.yml`.

**Note:** GitHub Pages serves the static demo. Any feature that requires a server runtime or external secrets will need a separate backend host.
