# render/ — a partida desenhada

Dois renderizadores para a mesma cena (`TopDownScene`, em `topdownScene.ts`):

| Onde                      | O que é                                                                 |
| ------------------------- | ----------------------------------------------------------------------- |
| `stage/`                  | Estádio 3D em three.js (WebGPU, com WebGL 2 automático). É o padrão.    |
| `PixiTopDownRenderer.ts`  | Campo 2D em PixiJS. Entra quando o aparelho não consegue abrir o 3D.    |

Nenhum dos dois contém regra de jogo: recebem um resultado já decidido pelo motor e o animam.

**Não existe arquivo de imagem, modelo ou som.** Texturas, céu, estádio, torcida, atleta, poses e
áudio saem de código e de parâmetros.

## `stage/`

- `StageRenderer.ts` monta a cena; `quality.ts` diz o que cada nível (`low`, `medium`, `high`)
  liga, e `governor.ts` baixa o nível sozinho quando o aparelho não acompanha.
- `camera.ts`, `choreography.ts`, `poses.ts`, `noise.ts` e `cues.ts` são matemática pura e têm
  teste. "A bola aparece na tela?" é teste de unidade, não descoberta no celular.
- `post.ts` e `haze.ts` cuidam da imagem final: oclusão, névoa, bloom, motion blur e cor.
- `StadiumSound.ts` sintetiza torcida, chute, rede, trave e apito.

## Como olhar

```bash
npm run preview:stage              # fotografa cenas isoladas em .preview/
npm run play:match                 # joga uma partida inteira pela interface e fotografa
npm run play:match -- low          # idem, num nível fixo (2d, low, medium, high)
```

No navegador, `#stage` abre o palco isolado e `#partida&2d` força o campo 2D.
