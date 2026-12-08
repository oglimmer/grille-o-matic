# Grille-O-Matic

A 3D browser game. You command a robot in a fast-food kitchen. Up to 5 guests order food. The robot gets the ingredients, cooks them, builds each meal on a tray and brings it to the guest.

**Play it:** https://grille.oglimmer.com/

Built with Three.js, TypeScript and Vite. All art, 3D models and music were made by Oli Zimpasser with AI tools.

## Controls

Click a station to send the robot there. The commands wait in a queue.

| Key | Action |
|---|---|
| Q / E | Turn the camera left / right |
| F | Free camera on / off |
| L | Show / hide the station names |
| R | Recipe book |
| M | Sound on / off |
| P or Esc | Pause |

On a phone or tablet, use the buttons on the screen.

## Run it locally

```sh
npm install
npm run dev      # dev server
npm test         # unit tests for the game logic
npm run build    # production build into dist/
```

## How the code is organized

- `src/sim/` is the game logic. It is plain TypeScript, does not use Three.js and has unit tests.
- `src/render/` draws the 3D scene. `src/ui/` holds the panels and menus.
- `data/*.json` holds the stations, ingredients, recipes, menu and difficulty settings.
- `docs/rules.md` explains the game rules.
- `pipeline/` holds the scripts that made the concept art and the 3D models (one prompt file per asset in `pipeline/prompts/`). To run them, you need API keys in `.env` (see `.env.example`).

## License

- Code: [MIT](LICENSE).
- Art (everything in `assets/` and `public/`: images, textures, 3D models, music): [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). You may share and change it for non-commercial use, if you name Oli Zimpasser.

See [LICENSE](LICENSE) for the full text.
